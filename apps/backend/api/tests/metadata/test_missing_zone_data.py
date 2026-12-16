from unittest.mock import patch
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.test import SimpleTestCase

from api.metadata.datetime_rules import (
    RuleContext,
    RuleTypes,
    TimeExtractionRule,
    extract_local_date_time,
)

CORDOBA = "America/Argentina/Cordoba"


def _zone_without_nested_packages(key: str) -> ZoneInfo:
    if key.count("/") > 1:
        raise ZoneInfoNotFoundError(f"No time zone found with key {key}")
    return ZoneInfo(key)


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
