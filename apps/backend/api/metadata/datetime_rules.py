from __future__ import annotations

import json
import logging
import os
import pathlib
import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta, timezone, tzinfo
from functools import cache
from typing import Any

from api.metadata.date_patterns import compile_date_pattern
from api.metadata.gps_time_zone import nautical_hours, time_zone_name_at
from api.metadata.tags import LOCAL_TIME_TAG_OFFSETS, Tags
from api.models.time_zones import (
    ALL_TIME_ZONES,
    TimeZoneDataMissingError,
    localize,
    time_zone,
)

logger = logging.getLogger(__name__)


@cache
def _warn_zone_data_missing(name: str, fallback: str) -> None:
    logger.warning(
        "The time zone data of %s cannot be loaded; using %s instead", name, fallback
    )


def _zone_or(name: object, fallback: tzinfo) -> tzinfo:
    try:
        return time_zone(name)
    except TimeZoneDataMissingError as error:
        _warn_zone_data_missing(str(error.args[0]), str(fallback))
        return fallback


def _no_takeout_time() -> datetime | None:
    return None


@dataclass(frozen=True)
class RuleContext:
    """What a rule may use besides the file: the photo's GPS position, the
    owner's default timezone and the capture time of its Google Takeout JSON.

    ``takeout_taken_at`` is called only when a ``takeout_json`` rule is
    reached, so a photo the EXIF rules date never has its JSON looked up.
    """

    gps_lat: float | None
    gps_lon: float | None
    user_default_tz: str
    takeout_taken_at: Callable[[], datetime | None] = _no_takeout_time


@dataclass(frozen=True)
class CaptureTime:
    """What a date rule read (#2768).

    ``local_time`` is the wall clock where the photo was taken, tagged UTC as
    every stored capture time is (``Photo.exif_timestamp``). ``utc_offset``
    is the offset of that wall clock in minutes east of UTC (-420 for
    UTC-07:00) when the rule knows it, and ``rule_id`` the id of the rule.
    """

    local_time: datetime
    utc_offset: int | None = None
    rule_id: int | None = None

    def instant(self) -> datetime:
        return self.local_time - timedelta(minutes=self.utc_offset or 0)


def _regexp_group_range(a: int, b: int) -> str:
    return "(" + "|".join(f"{i:02}" for i in range(a, b)) + ")"


_REGEXP_GROUP_YEAR = r"((?:19|20|21)\d\d)"
_REGEXP_GROUP_MONTH = _regexp_group_range(1, 13)
_REGEXP_GROUP_DAY = _regexp_group_range(1, 32)
_REGEXP_GROUP_HOUR = _regexp_group_range(0, 24)
_REGEXP_GROUP_MIN = r"([0-5]\d)"
_REGEXP_GROUP_SEC = r"([0-5]\d)"
_REGEXP_DELIM = r"[-:_\., ]*"
_NOT_A_NUMBER = r"(?<!\d)"

REGEXP_NO_TZ = re.compile(
    _NOT_A_NUMBER
    + _REGEXP_DELIM.join(
        [
            _REGEXP_GROUP_YEAR,
            _REGEXP_GROUP_MONTH,
            _REGEXP_GROUP_DAY,
            _REGEXP_GROUP_HOUR,
            _REGEXP_GROUP_MIN,
            _REGEXP_GROUP_SEC,
        ]
    )
)

# What may follow the seconds of a date tag's value: a fraction, then "Z"
# (UTC) or the UTC offset of the local time ("+02:00").
_ZONE_SUFFIX = re.compile(r"(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})")
# A UTC offset as ExifTool prints EXIF:OffsetTimeOriginal ("-07:00").
_UTC_OFFSET = re.compile(r"([+-])(\d{2}):?(\d{2})")
# UTC offsets in use run from -12:00 to +14:00.
_MAX_UTC_OFFSET_MINUTES = 14 * 60


def _zone_suffix(value: str) -> str | None:
    """The "Z" or "+HH:MM" after the time in ``value``, None without one."""
    time = REGEXP_NO_TZ.search(value)
    suffix = _ZONE_SUFFIX.match(value, time.end()) if time else None
    return suffix.group(1) if suffix else None


def _utc_offset_minutes(value: object) -> int | None:
    """``value`` ("+05:30", "-0700") in minutes east of UTC, or None."""
    match = _UTC_OFFSET.fullmatch(value.strip()) if isinstance(value, str) else None
    if match is None:
        return None
    sign, hours, minutes = match.groups()
    total = int(hours) * 60 + int(minutes)
    if int(minutes) >= 60 or total > _MAX_UTC_OFFSET_MINUTES:
        return None
    return -total if sign == "-" else total


# Photo.exif_timestamp_source is an IntegerField.
_MAX_RULE_ID = 2**31 - 1


def _storable_rule_id(rule_id: object) -> int | None:
    """``rule_id`` if it fits ``Photo.exif_timestamp_source``: a rule list
    saved through the API may hold any JSON as an id."""
    if isinstance(rule_id, bool) or not isinstance(rule_id, int):
        return None
    return rule_id if 0 <= rule_id <= _MAX_RULE_ID else None


def _offset_of(local: datetime) -> int | None:
    """The UTC offset of ``local`` in minutes; a naive time is the server's."""
    offset = local.utcoffset() if local.tzinfo else local.astimezone().utcoffset()
    return None if offset is None else int(offset.total_seconds()) // 60


# WhatsApp style filename - like IMG-20220101-WA0007.jpg
# Here we get year, month, day from the filename and use the number as microsecond so that
# media is ordered by that number but all of these images are grouped together separated from
# other media on that date.
REGEXP_WHATSAPP = re.compile(r"^(?:IMG|VID)[-_](\d{4})(\d{2})(\d{2})(?:[-_]WA(\d+))?")
REGEXP_WHATSAPP_GROUP_MAPPING = ["year", "month", "day", "microsecond"]

PREDEFINED_REGEXPS: dict[str, tuple[re.Pattern[str], list[str] | None]] = {
    "default": (REGEXP_NO_TZ, None),
    "whatsapp": (REGEXP_WHATSAPP, REGEXP_WHATSAPP_GROUP_MAPPING),
}

REGEXP_GROUP_MAPPINGS = {
    "year": 0,
    "month": 1,
    "day": 2,
    "hour": 3,
    "minute": 4,
    "second": 5,
    "microsecond": 6,
}


class UnusableDatePartsError(ValueError):
    pass


def _whole_numbers(parts: Sequence[int | str | None]) -> list[int | None]:
    try:
        return [None if part is None else int(part) for part in parts]
    except ValueError as error:
        raise UnusableDatePartsError(
            f"datetime arguments are not numbers: {parts}"
        ) from error


def _datetime_from_parts(parts: list[int | None]) -> datetime:
    """datetime() of the parsed parts, year first; the time parts default to zero.

    A user's custom regexp can yield fewer than three or more than seven parts,
    or leave the year, month or day unmatched. That is raised as a ValueError,
    like an out-of-range part, so the rule counts as not matching instead of
    aborting the photo's scan.
    """
    if not 3 <= len(parts) <= 7:
        raise UnusableDatePartsError(f"datetime takes 3 to 7 arguments: {parts}")
    year, month, day = parts[0], parts[1], parts[2]
    if year is None or month is None or day is None:
        raise UnusableDatePartsError(f"datetime arguments are missing: {parts}")
    time_parts = [0 if part is None else part for part in parts[3:]] + [0, 0, 0, 0]
    hour, minute, second, microsecond = time_parts[:4]
    return datetime(year, month, day, hour, minute, second, microsecond)


def _extract_no_tz_datetime_from_str(
    x: object,
    regexp: str | re.Pattern[str] = REGEXP_NO_TZ,
    group_mapping: list[str] | None = None,
) -> datetime | None:
    # exiftool can hand back non-string tag values (e.g. a numeric Rating or
    # ISO), so coerce before matching - otherwise re.search raises TypeError,
    # which is not the ValueError handled below.
    match = re.search(regexp, str(x))
    if not match:
        return None
    g = match.groups()
    datetime_args: list[int | None] | tuple[str | None, ...]
    if group_mapping is None:
        datetime_args = g
    else:
        if len(g) > len(group_mapping):
            raise ValueError(
                f"Can't have more groups than group mapping values: {x}, regexp: {regexp}, mapping: {group_mapping}"
            )
        datetime_args = [
            None,
            None,
            None,
            0,
            0,
            0,
            0,
        ]  # year, month, day, hour, minute, second, microsecond
        for value, how_to_use in zip(g, group_mapping):
            if how_to_use not in REGEXP_GROUP_MAPPINGS:
                raise ValueError(
                    f"Group mapping {how_to_use} is unknown - must be one of {list(REGEXP_GROUP_MAPPINGS.keys())}"
                )
            ind = REGEXP_GROUP_MAPPINGS[how_to_use]
            # handle case when we have less groups than expected
            if value is not None:
                datetime_args[ind] = int(value)

    try:
        parsed_datetime = _datetime_from_parts(_whole_numbers(datetime_args))
        delta = parsed_datetime - datetime.now()
        if delta.days > 30:
            # A wrong camera clock or a number in a file name: the rule skips it.
            logger.warning(
                "Error while parsing datetime from '%s': Parsed datetime is %s in the future.",
                x,
                delta.days,
            )
            return None

        return parsed_datetime
    except UnusableDatePartsError:
        logger.warning(
            "a date rule's regexp %s gives no usable date parts: %s",
            regexp,
            datetime_args,
        )
        return None
    except ValueError:
        logger.debug(
            "no date in '%s': datetime arguments %s. Regexp used: '%s'",
            x,
            datetime_args,
            regexp,
        )
        return None


class RuleTypes:
    EXIF = "exif"
    PATH = "path"
    FILESYSTEM = "filesystem"
    # The old "Timestamp set by user" rule (id 14). A date set by hand now
    # overrides every rule (``photo_datetime.extract_date_time``, #2254), so
    # the rule matches nothing; a list saved by an older client still loads.
    USER_DEFINED = "user_defined"
    # The capture time (UTC) in a Google Takeout JSON next to the file (#2270).
    TAKEOUT_JSON = "takeout_json"


FILE_TIMES: dict[str, Callable[[str], float]] = {
    "mtime": os.path.getmtime,
    "ctime": os.path.getctime,
}


class TimeExtractionRule:
    """The goal is to help extract local time, but for historical reason it is expected the returned
    datetime will have timezone to be set to UTC (so local time + timezone equal to UTC)..
    ``apply`` returns it as a ``CaptureTime``, with the UTC offset of that local time where the
    rule knows it.

    Some sources of data might give us very rich information, e.g. timestamp + timezone,
    but others only allow to get local time (without knowing real timestamp).

    The logic for extracting local time is described as a list of rules that should be applied
    one after another until one rule is able to extract date time (or until all rules are tried
    without success).

    Currently supported rule types:
      - "exif" - local time is taken using exif tag params["exif_tag"] as obtained with exiftool
        - a tag that holds local time by its spec (``LOCAL_TIME_TAG_OFFSETS``) but is written in
          UTC ("...Z") is turned into local time with its offset tag, the GPS zone or the user
          default timezone, in that order, unless the rule has "transform_tz" (#2767).
      - "path" - time is taken from the filename using a regular expression matching
        - if params["path_part"] is set to "full_path" then full path (as seen by backend container)
          is used for regexp matching instead of just fileanme.
        - if params["date_pattern"] is specified ("YYYY-MM-DD HH.mm.ss", ``api.metadata.date_patterns``)
          the date is read where that pattern matches. Custom rules made in the settings use it (#2272).
        - else if params["custom_regexp"] is specified - that regexp is used instead of default one
          (it is still expecting 6 groups to be matched: year, month, day, hour, minute, second).
          New and changed rules cannot set it any more (``api.metadata.date_rule_checks``).
      - "fs" - time is taken from file property. Since these are unix timestamps without timezones
        they are always translated to local time using UTC.
        - params["file_property"] must be specified and equal to one of the following:
          - "mtime" - for file modifided time
          - "ctime" - for file created time
      - "takeout_json" - the UTC capture time (``photoTakenTime``) in the Google Takeout JSON
        next to the file (``api.metadata.takeout``). Like "fs" it is a timestamp, so it is
        reported in UTC unless the rule transforms it.
    If a rule can't fetch the time (e.g. the exif tag value is not present or path doesn't match
    a regexp) then that rule is considered to be not applicable.

    In some cases it is known that the local time the rule would obtain is not in the desired
    timezone. E.g. video datetime tag QuickTime:CreateDate is by standard written in UTC rather
    than local time. For such cases each rule can optionally have setting "transform_tz" set to "1"
    - in that case this rule should also specify "source_tz" and "report_tz" settings where
    "source_tz" is describing the timezone that the rule is getting and "report_tz" is describing
    the timezone of the location where the photo/video was taken. Both "source_tz" and "report_tz"
    should be one of the following:
      - "utc" - UTC timezone
      - "gps_timezonefinder" - the timezone of the GPS location associated with the photo/video
      - "server_local" - the timezone of the librephotos server - not very useful since we run docker containers in UTC timezone.
      - "user_default" - user default timezone
      - "name:<timezone_name>" - the timezone with the name <timezone_name>
    If either "source_tz" or "report_tz" could not be obtained the rule is considered to be not applicable.

    Additionally each rule can have condition specifications that limits the rule application
    to only the photos/videos that meet the condition's requirement. Supported conditions:
      - "condition_path": "<regexp>" - rule only applied to files with full path (as seen by backend)
                                       matching the regexp
      - "condition_filename": "<regexp>" - rule only applied to files with filename matching the regexp
      - "condition_exif": "<tag_name>//<regexp>" - first "//" is considered end of tag name and the rule is only
                                          applied if value of tag <tag_name> exists and matches the regexp.

    If multiple conditions are provided the rule is considered applicable only if all of them are met.

    Examples of the rules:
      - Take local time from exif tag "EXIF:DateTimeOriginal" if it is available:

            {
                "rule_type": "exif",
                "exif_tag": "EXIF:DateTimeOriginal",
            }

      - Take UTC time using tag "QuickTime:CreateDate" and convert it from UTC
        to timezone associated with the GPS coordinates (only applies if both
        tag value and GPS coordinates are available):

            {
                "rule_type": "exif",
                "exif_tag": "QuickTime:CreateDate",
                "transform_tz": 1,
                "source_tz": "utc",
                "report_tz": "gps_timezonefinder",
            }

      - Look at the filename and try to extract time from it - treat it as local time
        (it is known that some devices are not using local time here - e.g. some phones
        might use UTC time for video filenames):

            {
                "rule_type": "path",
            }

      - Take UTC time time using tag "QuickTime:CreateDate" and convert it from UTC
        to a fixed timezone "Europe/Moscow" to get local time. Only apply to files
        which path contains "Moscow_Visit" or "FromMoscow":

            {
                "rule_type": "exif",
                "exif_tag": "QuickTime:CreateDate",
                "transform_tz": 1,
                "source_tz": "utc",
                "report_tz": "name:Europe/Moscow",
                "condition_path": "(Moscow_Visit|FromMoscow)",
            }

      - Take modified time of the file and get local time using timezone associated
        with the GPS location. Only apply to files with "EXIF:Model" exif tag
        containing "FooBar":

            {
                "rule_type": "filesystem",
                "file_property": "mtime",
                "transform_tz": 1,
                "source_tz": "utc",
                "report_tz": "gps_timezonefinder",
                "condition_exif": "EXIF:Model//FooBar"
            }
    """

    def __init__(self, params: dict[str, Any]) -> None:
        self.rule_type = params["rule_type"]
        self.params = params

    def get_required_exif_tags(self) -> set[str]:
        condition_tag, pattern = self._get_condition_exif()
        res: set[str] = set()
        if condition_tag is not None:
            res.add(condition_tag)
        if self.rule_type == RuleTypes.EXIF:
            res.add(self.params["exif_tag"])
            offset_tag = self._paired_offset_tag()
            if offset_tag is not None:
                res.add(offset_tag)
        return res

    def _reads_local_time(self) -> bool:
        """Whether this is an ``exif`` rule on a tag that holds local time by
        its spec (``LOCAL_TIME_TAG_OFFSETS``), read as it is: a rule with
        ``transform_tz`` says itself which zone the value is in."""
        return (
            self.rule_type == RuleTypes.EXIF
            and not self.params.get("transform_tz")
            and self.params["exif_tag"] in LOCAL_TIME_TAG_OFFSETS
        )

    def _paired_offset_tag(self) -> str | None:
        """The tag holding the UTC offset of this rule's local time, if any."""
        if not self._reads_local_time():
            return None
        return LOCAL_TIME_TAG_OFFSETS[self.params["exif_tag"]]

    def _get_no_tz_dt_from_tag(
        self, tag_name: str, exif_tags: dict[str, object]
    ) -> datetime | None:
        tag_val = exif_tags.get(tag_name)
        if not tag_val:
            return None
        dt = _extract_no_tz_datetime_from_str(tag_val)
        return dt

    def _check_condition_path(self, path: str) -> bool:
        if "condition_path" in self.params:
            return re.search(self.params["condition_path"], path) is not None
        else:
            return True

    def _check_condition_filename(self, path: str) -> bool:
        if "condition_filename" in self.params:
            return (
                re.search(self.params["condition_filename"], pathlib.Path(path).name)
                is not None
            )
        else:
            return True

    def _get_condition_exif(self) -> tuple[str | None, str | None]:
        val = self.params.get("condition_exif")
        if val is None:
            return None, None
        tag_and_pattern = val.split("//", maxsplit=1)
        if len(tag_and_pattern) != 2:
            raise ValueError(
                f"Value of condition_exif must contain '//' delimiter between tag name and pattern: '{val}'"
            )
        tag, pattern = tag_and_pattern
        return tag, pattern

    def _check_condition_exif(self, exif_tags: dict[str, object]) -> bool:
        tag, pattern = self._get_condition_exif()
        if tag and pattern is not None:
            tag_value = exif_tags.get(tag)
            if not tag_value:
                return False
            # tag_value may be numeric (see _extract_no_tz_datetime_from_str).
            return re.search(pattern, str(tag_value)) is not None
        else:
            return True

    def _check_conditions(
        self,
        path: str,
        exif_tags: dict[str, object],
        gps_lat: float | None,
        gps_lon: float | None,
    ) -> bool:
        return (
            self._check_condition_exif(exif_tags)
            and self._check_condition_path(path)
            and self._check_condition_filename(path)
        )

    def apply(
        self, path: str, exif_tags: dict[str, object], context: RuleContext
    ) -> CaptureTime | None:
        """The capture time this rule reads, with its id, or None when the
        rule does not apply to the file."""
        if not self._check_conditions(
            path, exif_tags, context.gps_lat, context.gps_lon
        ):
            return None
        found = self._apply_by_type(path, exif_tags, context)
        if found is None:
            return None
        return self._signed(found)

    def _signed(self, found: CaptureTime) -> CaptureTime:
        return replace(found, rule_id=_storable_rule_id(self.params.get("id")))

    def file_time(self, at: datetime, context: RuleContext) -> CaptureTime | None:
        found = self._transform_tz(
            at, context.gps_lat, context.gps_lon, context.user_default_tz
        )
        return None if found is None else self._signed(found)

    def _apply_by_type(
        self, path: str, exif_tags: dict[str, object], context: RuleContext
    ) -> CaptureTime | None:
        gps_lat, gps_lon = context.gps_lat, context.gps_lon
        user_default_tz = context.user_default_tz
        if self.rule_type == RuleTypes.EXIF:
            return self._apply_exif(exif_tags, context)
        elif self.rule_type == RuleTypes.PATH:
            return self._apply_path(path, gps_lat, gps_lon, user_default_tz)
        elif self.rule_type == RuleTypes.FILESYSTEM:
            return self._apply_filesystem(path, gps_lat, gps_lon, user_default_tz)
        elif self.rule_type == RuleTypes.TAKEOUT_JSON:
            return self._apply_takeout_json(context)
        elif self.rule_type == RuleTypes.USER_DEFINED:
            return None
        else:
            raise ValueError(f"Unknown rule type {self.rule_type}")

    def _get_tz(
        self,
        description: str,
        gps_lat: float | None,
        gps_lon: float | None,
        user_default_tz: str,
    ) -> tuple[bool, tzinfo | None]:
        """None is a valid timezone returned here (meaning that we want to use server local time).
        This is why this function returns a tuple with the first element specifying success of
        determining the timezone, and the second element - the timezone itself.
        """
        if description == "gps_timezonefinder":
            return _get_gps_tz(gps_lat, gps_lon)
        if description == "user_default":
            return (True, _zone_or(user_default_tz, UTC))
        if description == "server_local":
            return (True, None)
        if description.lower() == "utc":
            return (True, UTC)
        if description.startswith("name:"):
            return (True, _zone_or(description[5:], UTC))
        raise ValueError(f"Unknown tz description {description}")

    def _transform_tz(
        self,
        dt: datetime | None,
        gps_lat: float | None,
        gps_lon: float | None,
        user_default_tz: str,
    ) -> CaptureTime | None:
        """``dt`` as the rule reports it. Without ``transform_tz`` that is
        ``dt`` as it is, in a zone the rule does not know; with it, ``dt``
        read in ``source_tz`` and reported in ``report_tz``, at the offset
        ``report_tz`` has at that instant."""
        if not dt:
            return None
        if not self.params.get("transform_tz"):
            return CaptureTime(dt.replace(tzinfo=UTC))
        has_source_tz, source_tz = self._get_tz(
            self.params["source_tz"], gps_lat, gps_lon, user_default_tz
        )
        if not has_source_tz:
            return None
        has_report_tz, report_tz = self._get_tz(
            self.params["report_tz"], gps_lat, gps_lon, user_default_tz
        )
        if not has_report_tz:
            return None
        # Either of source_tz or report_tz might be None - meaning that we want to use
        # server local timezone. dt's wall clock (also an aware one: a file
        # time, in UTC) is read in source_tz at the offset of that date.
        wall_clock = dt.replace(tzinfo=None)
        source = localize(wall_clock, source_tz) if source_tz else wall_clock
        local = datetime.fromtimestamp(source.timestamp(), report_tz)
        # fold=0: the wall clock is all that is kept, tagged UTC.
        return CaptureTime(local.replace(tzinfo=UTC, fold=0), _offset_of(local))

    def _apply_exif(
        self, exif_tags: dict[str, object], context: RuleContext
    ) -> CaptureTime | None:
        tag = self.params["exif_tag"]
        dt = self._get_no_tz_dt_from_tag(tag, exif_tags)
        if dt is not None and self._reads_local_time():
            offset_tag = self._paired_offset_tag()
            stated_offset = exif_tags.get(offset_tag) if offset_tag else None
            return _local_time(dt, str(exif_tags[tag]), stated_offset, context)
        return self._transform_tz(
            dt, context.gps_lat, context.gps_lon, context.user_default_tz
        )

    def _apply_path(
        self,
        path: str,
        gps_lat: float | None,
        gps_lon: float | None,
        user_default_tz: str,
    ) -> CaptureTime | None:
        path_part = self.params.get("path_part")
        if path_part is None or path_part == "filename":
            source = pathlib.Path(path).name
        elif path_part == "full_path":
            source = path
        else:
            raise ValueError(f"Unknown path_part {path_part}")

        regexp, group_mapping = self._path_regexp()
        dt = _extract_no_tz_datetime_from_str(source, regexp, group_mapping)
        return self._transform_tz(dt, gps_lat, gps_lon, user_default_tz)

    def _path_regexp(self) -> tuple[str | re.Pattern[str], list[str] | None]:
        """What a ``path`` rule matches the name against, and the date part of
        each group: its ``date_pattern`` (a custom rule, #2272), else its
        ``custom_regexp`` (older rules saved through the API), else a
        predefined expression."""
        date_pattern = self.params.get("date_pattern")
        if date_pattern:
            compiled = compile_date_pattern(date_pattern)
            return compiled.regexp, compiled.group_mapping
        regexp = self.params.get("custom_regexp")
        if regexp:
            return regexp, None
        predefined_regexp_type = self.params.get("predefined_regexp", "default")
        if predefined_regexp_type not in PREDEFINED_REGEXPS:
            raise ValueError(f"Unknown predefined regexp type {predefined_regexp_type}")
        return PREDEFINED_REGEXPS[predefined_regexp_type]

    def _apply_filesystem(
        self,
        path: str,
        gps_lat: float | None,
        gps_lon: float | None,
        user_default_tz: str,
    ) -> CaptureTime | None:
        file_property = str(self.params.get("file_property"))
        if file_property not in FILE_TIMES:
            raise ValueError(f"Unknown file_property {file_property}")
        try:
            dt = datetime.fromtimestamp(FILE_TIMES[file_property](path), UTC)
        except OSError:
            return None
        return self._transform_tz(dt, gps_lat, gps_lon, user_default_tz)

    def _apply_takeout_json(self, context: RuleContext) -> CaptureTime | None:
        taken_at = context.takeout_taken_at()
        if taken_at is None:
            return None
        # _transform_tz reads a naive time in source_tz; this one is UTC.
        utc = datetime.fromtimestamp(taken_at.timestamp(), UTC)
        return self._transform_tz(
            utc.replace(tzinfo=None),
            context.gps_lat,
            context.gps_lon,
            context.user_default_tz,
        )


def _local_time(
    wall_clock: datetime, value: str, stated_offset: object, context: RuleContext
) -> CaptureTime:
    """A local-time tag's ``value``, read as ``wall_clock``.

    Its UTC offset is the one written after the time, else the one in the
    paired offset tag (``stated_offset``). A value written in UTC ("...Z",
    #2767) is turned into local time first (``_utc_to_local``).
    """
    suffix = _zone_suffix(value)
    if suffix == "Z":
        return _utc_to_local(wall_clock, _utc_offset_minutes(stated_offset), context)
    offset = _utc_offset_minutes(suffix)
    if offset is None:
        offset = _utc_offset_minutes(stated_offset)
    return CaptureTime(wall_clock.replace(tzinfo=UTC), offset)


def _utc_to_local(
    utc_time: datetime, stated_offset: int | None, context: RuleContext
) -> CaptureTime:
    """``utc_time`` at the offset the file states, else in the zone of the
    photo's GPS position, else in the owner's default zone."""
    zone: tzinfo
    if stated_offset is not None:
        zone = timezone(timedelta(minutes=stated_offset))
    else:
        has_gps_tz, gps_tz = _get_gps_tz(context.gps_lat, context.gps_lon)
        zone = (
            gps_tz if has_gps_tz and gps_tz else _zone_or(context.user_default_tz, UTC)
        )
    local = utc_time.replace(tzinfo=UTC).astimezone(zone)
    return CaptureTime(local.replace(tzinfo=UTC, fold=0), _offset_of(local))


def _get_gps_tz(lat: float | None, lon: float | None) -> tuple[bool, tzinfo | None]:
    if lat is None or lon is None or not _check_gps_ok(lat, lon):
        return (False, None)
    nautical = timezone(timedelta(hours=nautical_hours(lon)))
    return (True, _zone_or(time_zone_name_at(lat, lon), nautical))


def _check_gps_ok(lat: float | None, lon: float | None) -> bool:
    return (
        lat is not None
        and lon is not None
        and -90.0 <= lat <= 90.0
        and -180.0 <= lon <= 180.0
        and (lat != 0.0 or lon != 0.0)
    )


# Id 14 was "Timestamp set by user"; migration 0167 removed it from saved
# lists. Do not reuse it.
DEFAULT_RULES_PARAMS: list[dict[str, Any]] = [
    {
        "id": 16,
        "name": f"Local time from {Tags.DATE_CREATED} tag (set by LibrePhotos or other photo managers)",
        "rule_type": RuleTypes.EXIF,
        "exif_tag": Tags.DATE_CREATED,
    },
    {
        "id": 1,
        "name": f"Local time from {Tags.DATE_TIME_ORIGINAL} exif tag",
        "rule_type": RuleTypes.EXIF,
        "exif_tag": Tags.DATE_TIME_ORIGINAL,
    },
    {
        "id": 15,
        "name": f"Local time from {Tags.DATE_TIME} exif tag",
        "rule_type": RuleTypes.EXIF,
        "exif_tag": Tags.DATE_TIME,
    },
    {
        "id": 17,
        "name": f"Local time from the video's {Tags.QUICKTIME_CREATION_DATE} tag (phones)",
        "rule_type": RuleTypes.EXIF,
        # The value carries its UTC offset ("2024:04:03 03:00:00-07:00"): the
        # time in front of it is the local time the video was shot at, and
        # the offset is stored next to it (#2768).
        "exif_tag": Tags.QUICKTIME_CREATION_DATE,
    },
    {
        "id": 2,
        "name": "Get Video creation tag in UTC + figure out timezone using GPS coordinates",
        "rule_type": RuleTypes.EXIF,
        "exif_tag": Tags.QUICKTIME_CREATE_DATE,
        "transform_tz": 1,
        "source_tz": "utc",
        "report_tz": "gps_timezonefinder",
    },
    {
        "id": 18,
        "name": "Get MKV/WebM creation date in UTC + figure out timezone using GPS coordinates",
        "rule_type": RuleTypes.EXIF,
        "exif_tag": Tags.MATROSKA_DATE,
        "transform_tz": 1,
        "source_tz": "utc",
        "report_tz": "gps_timezonefinder",
    },
    {
        "id": 11,
        "name": f"Use {Tags.GPS_DATE_TIME} tag + figure out timezone using GPS coordinates",
        "rule_type": RuleTypes.EXIF,
        "exif_tag": Tags.GPS_DATE_TIME,
        "transform_tz": 1,
        "source_tz": "utc",
        "report_tz": "gps_timezonefinder",
    },
    # Before the file name, which a Takeout export keeps from the phone or
    # replaces, after every tag of the file itself (#2270).
    {
        "id": 20,
        "name": "Google Takeout JSON capture time in UTC + figure out timezone using GPS coordinates",
        "rule_type": RuleTypes.TAKEOUT_JSON,
        "transform_tz": 1,
        "source_tz": "utc",
        "report_tz": "gps_timezonefinder",
    },
    {
        "id": 21,
        "name": "Google Takeout JSON capture time in user default timezone (can't find out actual timezone)",
        "rule_type": RuleTypes.TAKEOUT_JSON,
        "transform_tz": 1,
        "source_tz": "utc",
        "report_tz": "user_default",
    },
    {
        "id": 3,
        "name": "Using filename assuming time is local (most of filenames auto generated by smartphones etc)",
        "rule_type": RuleTypes.PATH,
    },
    {
        "id": 4,
        "name": "Video creation datetime in user default timezone (can't find out actual timezone)",
        "rule_type": RuleTypes.EXIF,
        "exif_tag": Tags.QUICKTIME_CREATE_DATE,
        "transform_tz": 1,
        "source_tz": "utc",
        "report_tz": "user_default",
    },
    {
        "id": 19,
        "name": "MKV/WebM creation date in user default timezone (can't find out actual timezone)",
        "rule_type": RuleTypes.EXIF,
        "exif_tag": Tags.MATROSKA_DATE,
        "transform_tz": 1,
        "source_tz": "utc",
        "report_tz": "user_default",
    },
    {
        "id": 5,
        "name": "Extract date using WhatsApp file name",
        "rule_type": RuleTypes.PATH,
        "predefined_regexp": "whatsapp",
    },
    {
        "id": 7,
        "name": "File modified time in user default timezone",
        "rule_type": RuleTypes.FILESYSTEM,
        "file_property": "mtime",
        "transform_tz": 1,
        "source_tz": "utc",
        "report_tz": "user_default",
    },
]

OTHER_RULES_PARAMS: list[dict[str, Any]] = [
    {
        "id": 6,
        "name": "Video creation datetime in UTC timezone (can't find out actual timezone)",
        "rule_type": RuleTypes.EXIF,
        "exif_tag": Tags.QUICKTIME_CREATE_DATE,
    },
    {
        "id": 8,
        "name": "File modified time in UTC timezone",
        "rule_type": RuleTypes.FILESYSTEM,
        "file_property": "mtime",
    },
    {
        "id": 9,
        "name": "File created time in user default timezone",
        "rule_type": RuleTypes.FILESYSTEM,
        "file_property": "ctime",
        "transform_tz": 1,
        "source_tz": "utc",
        "report_tz": "user_default",
    },
    {
        "id": 10,
        "name": "File created time in UTC timezone",
        "rule_type": RuleTypes.FILESYSTEM,
        "file_property": "ctime",
    },
    {
        "id": 12,
        "name": f"Use {Tags.GPS_DATE_TIME} tag in user default timezone (can't find out actual timezone)",
        "rule_type": RuleTypes.EXIF,
        "exif_tag": Tags.GPS_DATE_TIME,
        "transform_tz": 1,
        "source_tz": "utc",
        "report_tz": "user_default",
    },
    {
        "id": 13,
        "name": f"Use {Tags.GPS_DATE_TIME} tag in UTC timezone (can't find out actual timezone)",
        "rule_type": RuleTypes.EXIF,
        "exif_tag": Tags.GPS_DATE_TIME,
    },
]


def rules_json(configs: object) -> str:
    """A rule list as JSON for the API: the date/time and burst rule settings.

    A value the encoder does not know (a rule object) is written as its
    attributes. ``api.stacks.burst_rules`` uses it for the burst rules.
    """
    return json.dumps(configs, default=lambda x: x.__dict__)


def set_as_default_rule(rule: dict[str, Any]) -> dict[str, Any]:
    rule["is_default"] = True
    return rule


def set_as_other_rule(rule: dict[str, Any]) -> dict[str, Any]:
    rule["is_default"] = False
    return rule


PREDEFINED_RULES_PARAMS = list(map(set_as_default_rule, DEFAULT_RULES_PARAMS)) + list(
    map(set_as_other_rule, OTHER_RULES_PARAMS)
)


DEFAULT_RULES_JSON = rules_json(DEFAULT_RULES_PARAMS)
PREDEFINED_RULES_JSON = rules_json(PREDEFINED_RULES_PARAMS)
ALL_TIME_ZONES_JSON = rules_json(list(ALL_TIME_ZONES))


def as_rules(configs: list[dict[str, Any]]) -> list[TimeExtractionRule]:
    return list(map(TimeExtractionRule, configs))


def file_time_rule(
    rules: list[TimeExtractionRule], rule_id: int | None
) -> TimeExtractionRule | None:
    file_times = (rule for rule in rules if rule.rule_type == RuleTypes.FILESYSTEM)
    if rule_id is None:
        return None
    return next((rule for rule in file_times if rule.params.get("id") == rule_id), None)


ExifGetter = Callable[[list[str]], Sequence[object]]


def _read_tags(
    rules: list[TimeExtractionRule], exif_getter: ExifGetter
) -> dict[str, object]:
    """Every tag any of ``rules`` reads, in one read."""
    required_tags: set[str] = set()
    for rule in rules:
        required_tags.update(rule.get_required_exif_tags())
    tag_names = list(required_tags)
    exif_values = exif_getter(tag_names)
    return {k: v for k, v in zip(tag_names, exif_values)}


def extract_local_date_time(
    path: str,
    rules: list[TimeExtractionRule],
    exif_getter: ExifGetter,
    context: RuleContext,
) -> CaptureTime | None:
    """The capture time the first rule that applies reads, or None."""
    exif_tags = _read_tags(rules, exif_getter)
    for rule in rules:
        res = rule.apply(path, exif_tags, context)
        if res:
            return res
    return None


@dataclass(frozen=True)
class RuleOutcome:
    """What one rule reads from a file: ``found`` when the rule applies,
    ``error`` when it cannot run at all (a time zone it names is unknown, the
    file is gone), else neither."""

    params: dict[str, Any]
    found: CaptureTime | None = None
    error: str | None = None


# What a rule saved through the API can raise while it runs: an unknown time
# zone (ZoneInfoNotFoundError is a KeyError), a broken expression, a
# missing file for a file time rule.
_RULE_ERRORS = (ValueError, KeyError, re.error, OSError)


def evaluate_rules(
    path: str,
    rules: list[TimeExtractionRule],
    exif_getter: ExifGetter,
    context: RuleContext,
) -> list[RuleOutcome]:
    """What each of ``rules`` reads from the file, from one read of its tags:
    the "Why this date?" view (#2272). The first one with ``found`` is the one
    a scan uses (``extract_local_date_time``)."""
    exif_tags = _read_tags(rules, exif_getter)
    outcomes: list[RuleOutcome] = []
    for rule in rules:
        try:
            found = rule.apply(path, exif_tags, context)
        except _RULE_ERRORS as error:
            outcomes.append(RuleOutcome(rule.params, error=str(error)))
            continue
        outcomes.append(RuleOutcome(rule.params, found))
    return outcomes
