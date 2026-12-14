"""
Stack detection module for grouping related photos organizationally.

Handles organizational stack types:
- BURST_SEQUENCE: Photos taken in rapid succession
- EXPOSURE_BRACKET: Bracketed exposures for HDR
- MANUAL: User-created stacks (not detected, created by user)

NOTE: RAW+JPEG pairs and Live Photos are NO LONGER handled as stacks.
They now use the Photo.files ManyToMany field for file variants
(PhotoPrism-like model). This is handled during scan, not detection.

NOTE: Duplicate detection (exact copies and visual duplicates) is now
handled separately by api/duplicates/detection.py. This module focuses
on organizational grouping, not storage cleanup.

Burst detection uses a rules-based system with two categories:
- Hard criteria: Deterministic (EXIF tags, filename patterns)
- Soft criteria: Estimation (timestamp proximity, visual similarity)
"""

from __future__ import annotations

import json
import logging
import re
from collections import defaultdict
from collections.abc import Callable
from typing import TypedDict

from django.db import transaction
from django.db.models import Q

from api.metadata.reader import (
    MetadataReadError,
    get_metadata,
    sidecar_files_for_photo,
)
from api.models import Photo
from api.models.long_running_job import JobCancelledError, LongRunningJob
from api.models.photo import BurstState
from api.models.photo_stack import PhotoStack
from api.models.stack_locks import lock_stacks
from api.models.user import User
from api.photos.right_drive import on_wrong_drive
from api.stacks.burst_rules import (
    BurstDetectionRule,
    BurstRuleTypes,
    as_rules,
    capture_time,
    frame_order,
    get_enabled_rules,
    get_hard_rules,
    get_soft_rules,
    group_photos_by_timestamp,
    group_photos_by_visual_similarity,
)

logger = logging.getLogger(__name__)

# Called with (current, total, found) as the detection goes.
ProgressCallback = Callable[[int, int, int], None]


class StackDetectionOptions(TypedDict, total=False):
    detect_bursts: bool


def clear_stacks_of_type(user: User, stack_type: str) -> int:
    """
    Clear all stacks of a specific type for a user before re-detection.
    This ensures we start fresh and don't create duplicate stacks.

    Args:
        user: The user whose stacks to clear
        stack_type: The stack type to clear (e.g., PhotoStack.StackType.BURST_SEQUENCE)

    Returns:
        Number of stacks deleted
    """
    of_type = PhotoStack.objects.owned_by(user).filter(stack_type=stack_type)
    count = 0
    for pk in list(of_type.values_list("pk", flat=True)):
        with transaction.atomic():
            for stack in lock_stacks(of_type.filter(pk=pk)):
                stack.delete()
                count += 1

    if count > 0:
        logger.info("Cleared %s %s stacks for %s", count, stack_type, user.username)

    return count


def rules_of(user: User) -> list[BurstDetectionRule]:
    config = user.burst_detection_rules
    return as_rules(json.loads(config) if isinstance(config, str) else config)


def detect_burst_sequences(
    user: User,
    interval_ms: int = 2000,
    use_visual_similarity: bool = True,
    progress_callback: ProgressCallback | None = None,
) -> int:
    """
    Detect burst sequences using user's configured rules.

    This function now uses a rules-based system with two categories:
    - Hard criteria: EXIF tags, filename patterns (deterministic)
    - Soft criteria: Timestamp proximity, visual similarity (estimation)

    By default, only hard criteria rules are enabled.

    Args:
        user: The user whose photos to analyze
        interval_ms: Default milliseconds between burst photos (for soft rules without config)
        use_visual_similarity: Default for visual similarity (for soft rules without config)
        progress_callback: Optional callback(current, total, found)

    Returns:
        Number of stacks created
    """
    # Clear existing burst stacks before re-detection
    clear_stacks_of_type(user, PhotoStack.StackType.BURST_SEQUENCE)
    Photo.objects.owned_by(user).filter(burst_state=BurstState.KEPT_APART).update(
        burst_state=None
    )

    rules = rules_of(user)
    enabled_rules = get_enabled_rules(rules)

    if not enabled_rules:
        logger.info("No burst detection rules enabled for %s", user.username)
        return 0

    hard_rules = get_hard_rules(rules)
    soft_rules = get_soft_rules(rules)

    stacks_created = 0

    # === Phase 1: Hard criteria detection ===
    if hard_rules:
        stacks_created += _detect_bursts_hard_criteria(
            user, hard_rules, progress_callback
        )

    # === Phase 2: Soft criteria detection ===
    if soft_rules:
        stacks_created += _detect_bursts_soft_criteria(
            user, soft_rules, interval_ms, use_visual_similarity, progress_callback
        )

    logger.info(
        "Burst detection for %s: found %s sequences", user.username, stacks_created
    )
    return stacks_created


def _detect_bursts_hard_criteria(
    user: User,
    hard_rules: list[BurstDetectionRule],
    progress_callback: ProgressCallback | None = None,
) -> int:
    """
    Detect bursts using hard criteria (EXIF tags, filename patterns).

    These are deterministic rules that identify burst photos based on
    camera metadata or filename conventions.
    """
    # Get all photos that could be in bursts
    photos = (
        Photo.objects.owned_by(user)
        .filter(Q(hidden=False) & Q(in_trashcan=False))
        .select_related("main_file", "metadata")
    )

    total = photos.count()
    if total == 0:
        return 0

    tags = required_tags(hard_rules)

    def tags_of(photo: Photo) -> dict[str, object]:
        try:
            return read_burst_tags(photo, tags)
        except MetadataReadError as e:
            logger.debug("Could not read EXIF for photo %s: %s", photo.pk, e)
            return {}

    frames = BurstFrames(hard_rules)
    for i, photo in enumerate(photos):
        if photo.main_file:
            frames.add(photo, tags_of(photo))
        if progress_callback and i % 100 == 0:
            progress_callback(i, total, len(frames.groups))

    stacks_created = 0
    for burst in frames.bursts():
        if _create_burst_stack(user, burst):
            stacks_created += 1

    logger.info(
        "Hard criteria burst detection: found %s stacks from %s groups",
        stacks_created,
        len(frames.groups),
    )
    return stacks_created


def required_tags(rules: list[BurstDetectionRule]) -> list[str]:
    return sorted({tag for rule in rules for tag in rule.get_required_exif_tags()})


def read_burst_tags(photo: Photo, tags: list[str]) -> dict[str, object]:
    """The tags of the photo's main file; raises ``MetadataReadError``."""
    if photo.main_file is None or not tags:
        return {}
    if on_wrong_drive(photo.owner_id, photo.main_file.path):
        raise MetadataReadError("the drive with this photo is not connected")
    values = get_metadata(
        photo.main_file.path, tags, sidecar_files=sidecar_files_for_photo(photo)
    )
    return dict(zip(tags, values))


class BurstFrames:
    """Photos sorted into bursts by the hard rules."""

    def __init__(self, rules: list[BurstDetectionRule]) -> None:
        self.rules = rules
        self.groups: defaultdict[str, list[Photo]] = defaultdict(list)
        self._rule_of: dict[str, BurstDetectionRule] = {}
        self._positions: dict[object, int | None] = {}

    def add(self, photo: Photo, exif_tags: dict[str, object]) -> None:
        match = _first_matching_rule(photo, self.rules, exif_tags)
        if match is None:
            return
        rule, group_key = match
        self.groups[group_key].append(photo)
        self._rule_of[group_key] = rule
        self._positions[photo.pk] = rule.frame_number(photo, exif_tags)

    def bursts(self) -> list[list[Photo]]:
        return [
            burst
            for group_key, photos in self.groups.items()
            for burst in self._rule_of[group_key].split_bursts(
                photos, lambda photo: self._positions.get(photo.pk)
            )
            if len(burst) >= 2
        ]


def _first_matching_rule(
    photo: Photo, hard_rules: list[BurstDetectionRule], exif_tags: dict[str, object]
) -> tuple[BurstDetectionRule, str] | None:
    """The first rule that puts ``photo`` in a burst, with its group key.

    A rule that fails on an odd value skips this photo, not the whole job.
    """
    for rule in hard_rules:
        try:
            is_burst, group_key = rule.is_burst_photo(photo, exif_tags)
        except AttributeError, KeyError, TypeError, ValueError, re.error:
            logger.warning(
                "Burst rule %s failed on photo %s; skipping the photo",
                rule.id,
                photo.image_hash,
                exc_info=True,
            )
            return None
        if is_burst and group_key:
            return rule, group_key
    return None


def _detect_bursts_soft_criteria(
    user: User,
    soft_rules: list[BurstDetectionRule],
    default_interval_ms: int = 2000,
    default_use_visual: bool = True,
    progress_callback: ProgressCallback | None = None,
) -> int:
    """
    Detect bursts using soft criteria (timestamp proximity, visual similarity).

    These are estimation-based rules that group photos based on timing
    and/or visual similarity.
    """
    # Get photos ordered by timestamp (needed for proximity detection)
    photos = (
        Photo.objects.owned_by(user)
        .filter(
            Q(exif_timestamp__isnull=False) & Q(hidden=False) & Q(in_trashcan=False)
        )
        .order_by("exif_timestamp")
        .select_related("main_file", "metadata")
    )

    total = photos.count()
    if total < 2:
        return 0

    stacks_created = 0
    # Frames of one second in the order the camera took them.
    photos_list = sorted(photos, key=frame_order)

    # Process each soft rule
    for rule in soft_rules:
        if rule.rule_type == BurstRuleTypes.TIMESTAMP_PROXIMITY:
            # Get rule-specific parameters or use defaults
            interval_ms = rule.params.get("interval_ms", default_interval_ms)
            require_same_camera = rule.params.get("require_same_camera", True)
            groups = group_photos_by_timestamp(
                photos_list, interval_ms, require_same_camera
            )
        elif rule.rule_type == BurstRuleTypes.VISUAL_SIMILARITY:
            similarity_threshold = rule.params.get("similarity_threshold", 15)
            groups = group_photos_by_visual_similarity(
                photos_list, similarity_threshold
            )
        else:
            continue

        for index, group in enumerate(groups):
            # The grouping itself is in memory; the stacks are written here,
            # which is where a cancelled job stops.
            if progress_callback and index % 100 == 0:
                progress_callback(index, len(groups), stacks_created)
            # Filter out photos already in burst stacks
            photos_to_stack = [
                p
                for p in group
                if not p.stacks.filter(
                    stack_type=PhotoStack.StackType.BURST_SEQUENCE
                ).exists()
            ]
            if len(photos_to_stack) >= 2:
                stack = _create_burst_stack(user, photos_to_stack)
                if stack:
                    stacks_created += 1

    logger.info("Soft criteria burst detection: found %s stacks", stacks_created)
    return stacks_created


def _create_burst_stack(user: User, photos: list[Photo]) -> PhotoStack | None:
    """Helper to create a burst stack from a list of photos."""
    if len(photos) < 2:
        return None

    # Filter out photos that are already in a burst stack to prevent duplicates
    # A photo should only be in one burst stack at a time
    photos_to_stack = [
        photo
        for photo in photos
        if not photo.stacks.filter(
            stack_type=PhotoStack.StackType.BURST_SEQUENCE
        ).exists()
    ]

    # If all photos are already stacked, skip
    if len(photos_to_stack) < 2:
        return None

    # Use create_or_merge to ensure photos aren't in multiple stacks of the same type
    # Pass sequence timestamps for burst stacks
    stack = PhotoStack.create_or_merge(
        owner=user,
        stack_type=PhotoStack.StackType.BURST_SEQUENCE,
        photos=photos_to_stack,
        sequence_start=capture_time(photos_to_stack[0]),
        sequence_end=capture_time(photos_to_stack[-1]),
    )

    logger.info(
        "Created/merged BURST_SEQUENCE stack with %s photos", len(photos_to_stack)
    )
    return stack


def batch_detect_stacks(
    user: User,
    options: StackDetectionOptions | None = None,
    job_id: str | None = None,
) -> None:
    """
    Run batch stack detection for a user.

    NOTE: RAW+JPEG pairs and Live Photos are now handled as file variants
    during scan (PhotoPrism-like model), not as stacks here.

    Burst detection uses the user's configured burst_detection_rules from their profile.

    Args:
        user: The user whose photos to analyze
        options: Dict with detection options:
            - detect_bursts: bool (default: True) - uses user's burst_detection_rules
    """
    if options is None:
        options = {}

    detect_bursts = options.get("detect_bursts", True)

    # The row queued with the task (api.jobs.queue); None when it was
    # cancelled while it waited.
    job = LongRunningJob.claim(user, LongRunningJob.JOB_DETECT_STACKS, job_id)
    if job is None:
        return

    try:
        total_found = 0

        # Detect burst sequences (uses user's burst_detection_rules)
        if detect_bursts:

            def progress_burst(current: int, total: int, found: int) -> None:
                job.set_result(
                    {
                        "stage": "burst_sequences",
                        "current": current,
                        "total": total,
                        "found": found,
                    }
                )
                job.stop_if_cancelled()

            burst_count = detect_burst_sequences(user, progress_callback=progress_burst)
            total_found += burst_count

        job.complete(result={"status": "completed", "stacks_found": total_found})

        logger.info(
            "Stack detection completed for %s: %s stacks found",
            user.username,
            total_found,
        )

    except JobCancelledError:
        logger.info("Stack detection job %s was cancelled", job.job_id)
    except Exception as e:
        logger.error("Stack detection failed for %s: %s", user.username, e)
        job.fail(error=e)
        raise
