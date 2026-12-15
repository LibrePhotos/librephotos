from __future__ import annotations

import logging
from collections.abc import Callable, Iterable, Sequence
from datetime import timedelta
from itertools import batched, pairwise
from typing import NamedTuple
from uuid import UUID

from django.db import transaction
from django.db.models import Q

from api.metadata.reader import MetadataReadError
from api.models import LongRunningJob, Photo, PhotoStack, User
from api.models.long_running_job import JobCancelledError
from api.models.photo import BurstState, PhotoQuerySet
from api.models.stack_locks import lock_stacks
from api.stacks.burst_rules import (
    DEFAULT_BURST_INTERVAL_MS,
    BurstDetectionRule,
    BurstRuleTypes,
    capture_time,
    frame_order,
    get_enabled_rules,
    get_hard_rules,
    group_photos_by_timestamp,
)
from api.stacks.detection import (
    BurstFrames,
    read_burst_tags,
    required_tags,
    rules_of,
)

logger = logging.getLogger(__name__)

BATCH = 1000
RANGES = 100
BEAT_EVERY = 100
WHOLE_SECOND = timedelta(seconds=1)


def _shown(user: User) -> PhotoQuerySet:
    return Photo.objects.owned_by(user).filter(
        hidden=False, in_trashcan=False, removed=False, archived=False
    )


def _free(user: User) -> PhotoQuerySet:
    return (
        _shown(user)
        .exclude(burst_state=BurstState.KEPT_APART)
        .exclude(stacks__stack_type=PhotoStack.StackType.MANUAL)
    )


def _new(user: User) -> PhotoQuerySet:
    return _shown(user).filter(
        burst_state=BurstState.NEW, metadata_read_at__isnull=False
    )


def _rules(user: User) -> list[BurstDetectionRule]:
    return [
        rule
        for rule in get_enabled_rules(rules_of(user))
        if rule.rule_type != BurstRuleTypes.VISUAL_SIMILARITY
    ]


def has_new_photos(user: User) -> bool:
    return bool(_rules(user)) and _new(user).exists()


def stack_new_bursts(user: User, beat: Callable[[], object]) -> int:
    rules = _rules(user)
    if not rules:
        return 0
    pause = max(_pause(rule) for rule in rules) + WHOLE_SECOND
    ids = list(_new(user).order_by("exif_timestamp", "pk").values_list("pk", flat=True))
    stacked = 0
    for some in batched(ids, BATCH):
        beat()
        unread: set[UUID] = set()
        photos = _with_neighbours(user, some, pause)
        new = set(some)
        for burst in _bursts(photos, rules, pause, unread, beat):
            if any(photo.pk in new for photo in burst.photos):
                stacked += _join(user, burst)
        looked_at = [pk for pk in some if pk not in unread]
        Photo.objects.filter(pk__in=looked_at, burst_state=BurstState.NEW).update(
            burst_state=None
        )
    return stacked


def _pause(rule: BurstDetectionRule) -> timedelta:
    return timedelta(
        milliseconds=rule.params.get("interval_ms", DEFAULT_BURST_INTERVAL_MS)
    )


def _with_neighbours(user: User, ids: Sequence[UUID], pause: timedelta) -> list[Photo]:
    rows = _free(user).select_related("main_file", "metadata").defer("clip_embeddings")
    photos = {photo.pk: photo for photo in rows.filter(pk__in=ids)}
    times = sorted(
        {photo.exif_timestamp for photo in photos.values() if photo.exif_timestamp}
    )
    for some in batched(times, RANGES):
        around = Q()
        for time in some:
            around |= Q(exif_timestamp__range=(time - pause, time + pause))
        for photo in rows.filter(around):
            photos.setdefault(photo.pk, photo)
    for some_ids in batched(list(photos), BATCH):
        stacks = PhotoStack.objects.owned_by(user).filter(
            stack_type=PhotoStack.StackType.BURST_SEQUENCE, photos__in=some_ids
        )
        for photo in rows.filter(stacks__in=stacks.values("pk")):
            photos.setdefault(photo.pk, photo)
    return sorted(photos.values(), key=frame_order)


class Burst(NamedTuple):
    photos: list[Photo]
    marked: frozenset[UUID]


def _bursts(
    photos: list[Photo],
    rules: list[BurstDetectionRule],
    pause: timedelta,
    unread: set[UUID],
    beat: Callable[[], object],
) -> Iterable[Burst]:
    taken: set[UUID] = set()
    hard = get_hard_rules(rules)
    if hard:
        tags = required_tags(hard)
        to_read = _close_together(photos, pause)
        if any(rule.params.get("condition_exif") for rule in hard):
            to_read = {photo.pk for photo in photos}
        frames = BurstFrames(hard)
        for number, photo in enumerate(photos):
            if number % BEAT_EVERY == 0:
                beat()
            try:
                values = read_burst_tags(photo, tags) if photo.pk in to_read else {}
            except MetadataReadError as error:
                logger.warning("could not read a photo to find bursts: %s", error)
                unread.add(photo.pk)
                continue
            frames.add(photo, values)
        for burst in frames.bursts():
            taken.update(photo.pk for photo in burst)
            yield Burst(burst, marked=frozenset())
    marked = frozenset(taken)
    for rule in rules:
        if rule.rule_type != BurstRuleTypes.TIMESTAMP_PROXIMITY:
            continue
        for group in group_photos_by_timestamp(
            photos,
            rule.params.get("interval_ms", DEFAULT_BURST_INTERVAL_MS),
            rule.params.get("require_same_camera", True),
        ):
            loose = [photo for photo in group if photo.pk not in taken]
            if len(loose) >= 2:
                taken.update(photo.pk for photo in loose)
                yield Burst(loose, marked=marked)


def _close_together(photos: list[Photo], pause: timedelta) -> set[UUID]:
    close: set[UUID] = set()
    timed = [(capture_time(photo), photo.pk) for photo in photos]
    for (before, first), (after, second) in pairwise(timed):
        if before is not None and after is not None and after - before <= pause:
            close |= {first, second}
    return close


@transaction.atomic
def _join(user: User, burst: Burst) -> bool:
    rows = _free(user).filter(pk__in=[photo.pk for photo in burst.photos])
    of_burst = PhotoStack.objects.owned_by(user).filter(
        stack_type=PhotoStack.StackType.BURST_SEQUENCE
    )
    stacks = lock_stacks(of_burst.filter(photos__in=rows.values("pk")).distinct(), rows)
    there = set(rows.values_list("pk", flat=True))
    frames = [photo for photo in burst.photos if photo.pk in there]
    if len(stacks) > 1 and _holds(stacks, burst.marked):
        return False
    covers = [stack.primary_photo_id for stack in stacks if stack.primary_photo_id]
    cover = _shown(user).filter(pk__in=covers).first()
    if len(stacks) == 1:
        there -= set(stacks[0].photos.values_list("pk", flat=True))
    if len(frames) < 2 or not there:
        return False
    stack = PhotoStack.create_or_merge(
        owner=user,
        stack_type=PhotoStack.StackType.BURST_SEQUENCE,
        photos=frames,
        sequence_start=capture_time(frames[0]),
        sequence_end=capture_time(frames[-1]),
    )
    if stack is not None and cover is not None:
        stack.primary_photo = cover
        stack.save(update_fields=["primary_photo", "updated_at"])
    return stack is not None


def _holds(stacks: list[PhotoStack], photos: frozenset[UUID]) -> bool:
    members = Photo.stacks.through.objects.filter(photostack__in=stacks)
    return members.filter(photo__in=photos).exists()


def keep_apart(stack: PhotoStack, photo: Photo | None = None) -> None:
    if stack.stack_type != PhotoStack.StackType.BURST_SEQUENCE:
        return
    photos = Photo.objects.filter(stacks=stack)
    if photo is not None:
        photos = photos.filter(pk=photo.pk)
    photos.update(burst_state=BurstState.KEPT_APART)


def stack_new_bursts_job(user: User, job_id: UUID | str) -> None:
    job = LongRunningJob.claim(user, LongRunningJob.JOB_DETECT_STACKS, job_id)
    if job is None:
        return
    try:
        found = stack_new_bursts(user, job.stop_if_cancelled)
    except JobCancelledError:
        logger.info("job %s: stacking new bursts was cancelled", job_id)
    except Exception as error:
        logger.exception("job %s: could not stack new bursts", job_id)
        job.fail(error=error)
    else:
        job.complete(result={"status": "completed", "stacks_found": found})
