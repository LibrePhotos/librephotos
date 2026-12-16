import datetime
from datetime import UTC
from unittest.mock import patch
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.test import SimpleTestCase

from api.metadata.datetime_rules import (
    RuleContext,
    RuleTypes,
    TimeExtractionRule,
    _warn_zone_data_missing,
    extract_local_date_time,
)
from api.models.time_zones import (
    TimeZoneDataMissingError,
    time_zone,
    unloadable_time_zones,
)

CORDOBA = "America/Argentina/Cordoba"
CORDOBA_LAT, CORDOBA_LON = -31.42, -64.18


def _zone_without_nested_packages(key: str) -> ZoneInfo:
    if key.startswith("America/Argentina/"):
        raise ZoneInfoNotFoundError(f"No time zone found with key {key}")
    return ZoneInfo(key)


class MissingZoneDataTest(SimpleTestCase):
    def setUp(self):
        patcher = patch(
            "api.models.time_zones.ZoneInfo", side_effect=_zone_without_nested_packages
        )
        patcher.start()
        self.addCleanup(patcher.stop)
        _warn_zone_data_missing.cache_clear()

    def _scan(self, rule_params, user_default_tz="UTC", lat=None, lon=None):
        rule = TimeExtractionRule({"rule_type": RuleTypes.EXIF, **rule_params})
        tags = {"EXIF:DateTimeOriginal": "2024:03:10 12:00:00"}
        context = RuleContext(lat, lon, user_default_tz)
        return extract_local_date_time(
            "photo.jpg", [rule], lambda names: [tags.get(n) for n in names], context
        )

    def test_a_known_name_whose_data_cannot_load_is_told_apart(self):
        with self.assertRaises(TimeZoneDataMissingError) as caught:
            time_zone(CORDOBA)
        self.assertIsInstance(caught.exception, ZoneInfoNotFoundError)
        with self.assertRaises(ZoneInfoNotFoundError) as unknown:
            time_zone("Mars/Olympus_Mons")
        self.assertNotIsInstance(unknown.exception, TimeZoneDataMissingError)

    def test_the_gps_zone_falls_back_to_the_nautical_offset(self):
        with (
            patch(
                "api.metadata.datetime_rules.time_zone_name_at", return_value=CORDOBA
            ),
            self.assertLogs("api.metadata.datetime_rules", "WARNING") as logs,
        ):
            found = self._scan(
                {
                    "exif_tag": "EXIF:DateTimeOriginal",
                    "transform_tz": 1,
                    "source_tz": "utc",
                    "report_tz": "gps_timezonefinder",
                },
                lat=CORDOBA_LAT,
                lon=CORDOBA_LON,
            )
        self.assertEqual(
            found.local_time, datetime.datetime(2024, 3, 10, 8, 0, tzinfo=UTC)
        )
        self.assertEqual(found.utc_offset, -240)
        self.assertIn(CORDOBA, logs.output[0])

    def test_the_default_zone_falls_back_to_utc(self):
        found = self._scan(
            {
                "exif_tag": "EXIF:DateTimeOriginal",
                "transform_tz": 1,
                "source_tz": "user_default",
                "report_tz": "utc",
            },
            user_default_tz=CORDOBA,
        )
        self.assertEqual(
            found.local_time, datetime.datetime(2024, 3, 10, 12, 0, tzinfo=UTC)
        )

    def test_the_warning_is_logged_once_per_zone(self):
        rule = TimeExtractionRule({"rule_type": RuleTypes.EXIF})
        with patch("api.metadata.datetime_rules.logger") as logger:
            for _ in range(3):
                ok, zone = rule._get_tz(
                    "name:America/Argentina/Salta", None, None, "UTC"
                )
                self.assertEqual((ok, zone), (True, UTC))
        self.assertEqual(logger.warning.call_count, 1)

    def test_the_zones_without_data_are_listed(self):
        unloadable = unloadable_time_zones()
        self.assertIn(CORDOBA, unloadable)
        self.assertTrue(all(n.startswith("America/Argentina/") for n in unloadable))

    def test_a_zone_that_loads_is_unchanged(self):
        rule = TimeExtractionRule({"rule_type": RuleTypes.EXIF})
        self.assertEqual(
            rule._get_tz("name:Europe/Berlin", None, None, "UTC"),
            (True, ZoneInfo("Europe/Berlin")),
        )
