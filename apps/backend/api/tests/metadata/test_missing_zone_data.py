from importlib.resources import files
from unittest.mock import patch
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.test import SimpleTestCase

from api.metadata.datetime_rules import (
    RuleContext,
    RuleTypes,
    TimeExtractionRule,
    extract_local_date_time,
)
from api.models.time_zones import (
    ALL_TIME_ZONES,
    loads_from_tzdata,
    zones_missing_from_tzdata,
)

CORDOBA = "America/Argentina/Cordoba"


def _without_nested_zone_packages(package: str):
    if package.count(".") > 2:
        raise ModuleNotFoundError(f"No module named '{package}'")
    return files(package)


def _zone_without_nested_packages(key: str) -> ZoneInfo:
    if key.count("/") > 1:
        raise ZoneInfoNotFoundError(f"No time zone found with key {key}")
    return ZoneInfo(key)


class BundledTzdataTest(SimpleTestCase):
    def test_every_zone_loads_from_the_installed_tzdata(self):
        self.assertEqual(zones_missing_from_tzdata(), [])

    def test_a_build_without_the_nested_zone_packages_is_caught(self):
        with patch(
            "api.models.time_zones.files", side_effect=_without_nested_zone_packages
        ):
            missing = zones_missing_from_tzdata()

        self.assertIn(CORDOBA, missing)
        self.assertEqual(
            missing, [name for name in ALL_TIME_ZONES if name.count("/") > 1]
        )
        self.assertNotIn("Europe/Berlin", missing)

    def test_a_name_without_a_file_does_not_load(self):
        self.assertTrue(loads_from_tzdata(CORDOBA))
        self.assertFalse(loads_from_tzdata("America/Argentina/Atlantis"))


class ScanWithoutZoneDataTest(SimpleTestCase):
    def test_the_file_fails_rather_than_being_dated_in_another_zone(self):
        rule = TimeExtractionRule(
            {
                "rule_type": RuleTypes.EXIF,
                "exif_tag": "EXIF:DateTimeOriginal",
                "transform_tz": 1,
                "source_tz": "user_default",
                "report_tz": "utc",
            }
        )
        tags = {"EXIF:DateTimeOriginal": "2024:03:10 12:00:00"}

        with (
            patch(
                "api.models.time_zones.ZoneInfo",
                side_effect=_zone_without_nested_packages,
            ),
            self.assertRaises(ZoneInfoNotFoundError),
        ):
            extract_local_date_time(
                "photo.jpg",
                [rule],
                lambda names: [tags.get(n) for n in names],
                RuleContext(None, None, CORDOBA),
            )
