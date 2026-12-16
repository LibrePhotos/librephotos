"""
PhotoStack model for organizational photo grouping.

Stacks represent related photos that should be kept together for organization:
- Burst sequences (rapid succession shots)
- Exposure brackets (HDR sequences)
- Manual user groupings

NOTE: RAW+JPEG pairs and Live Photos are NO LONGER handled as stacks.
Instead, they use the Photo.files ManyToMany field to store multiple file
variants of the same capture (PhotoPrism-like model). This allows:
- A single Photo entity for RAW+JPEG (same capture, different formats)
- A single Photo entity for Live Photos (image + video variant)
- Photo stacks for DIFFERENT captures that are logically related

Legacy RAW_JPEG_PAIR and LIVE_PHOTO stack types are kept for migration
compatibility but are deprecated and will be converted to file variants.

Inspired by PhotoPrism's file variant model and Immich's stacking system.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from datetime import datetime
from typing import TYPE_CHECKING

from django.db import models, transaction
from django.db.models import Model

from api.models.scopes import OwnedQuerySet
from api.models.user import User, get_deleted_user

if TYPE_CHECKING:
    from django.db.models.fields.related_descriptors import ManyRelatedManager

    from api.models.photo import Photo

# The frames of a sequence in the order they were taken, as
# api.stacks.burst_rules.frame_order sorts them. exif_timestamp has whole
# seconds; the SubSecTimeOriginal digits sort as text the way the fractions
# they stand for do ("15" < "2").
FRAME_ORDER = (
    models.F("exif_timestamp").asc(nulls_first=True),
    models.F("exif_timestamp_subsec").asc(nulls_first=True),
    models.F("image_sequence_number").asc(nulls_first=True),
    "main_file__path",
)


class PhotoStackQuerySet(OwnedQuerySet["PhotoStack"]):
    """Scoped to its owner through ``owner``."""


class PhotoStack(models.Model):
    """
    Represents a group of related but DISTINCT photos that should be kept together.
    Only the primary photo is shown in the timeline, with others accessible via expansion.

    NOTE: This is for grouping DIFFERENT captures (bursts, brackets, manual).
    For same-capture file variants (RAW+JPEG, Live Photos), use Photo.files instead.

    Stacks are informational groupings - they help organize related photos
    but don't imply that any should be deleted (unlike Duplicates).
    """

    class StackType(models.TextChoices):
        # === ACTIVE STACK TYPES (for different captures) ===

        # Photos taken in rapid succession (burst/continuous mode)
        # User may want to browse all or pick the best
        BURST_SEQUENCE = "burst", "Burst Sequence"
        # Exposure bracketed shots (for HDR)
        # HDR processing may need all exposures
        EXPOSURE_BRACKET = "bracket", "Exposure Bracket"
        # User manually grouped photos
        # User explicitly created the grouping
        MANUAL = "manual", "Manual Stack"

        # === DEPRECATED STACK TYPES (migrated to Photo.files) ===
        # Kept for backwards compatibility during migration

        # DEPRECATED: Use Photo.files for RAW+JPEG variants
        RAW_JPEG_PAIR = "raw_jpeg", "RAW + JPEG Pair (Deprecated)"
        # DEPRECATED: Use Photo.files for Live Photo variants
        LIVE_PHOTO = "live_photo", "Live Photo (Deprecated)"

    # Valid stack types for new stacks (excludes deprecated types)
    VALID_STACK_TYPES = [
        StackType.BURST_SEQUENCE,
        StackType.EXPOSURE_BRACKET,
        StackType.MANUAL,
    ]

    # Reverse side of Photo.stacks (related_name="photos"). Annotation only:
    # Django installs the manager at class creation; this tells mypy its type.
    photos: ManyRelatedManager[Photo, Model]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    owner = models.ForeignKey(
        User,
        on_delete=models.SET(get_deleted_user),
        related_name="photo_stacks",
    )

    stack_type = models.CharField(
        max_length=20,
        choices=StackType.choices,
        default=StackType.MANUAL,
        db_index=True,
    )

    # The photo shown in the timeline (cover photo)
    primary_photo = models.ForeignKey(
        "Photo",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="primary_in_stack",
    )

    # Detection metadata
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # For bursts: time span of the sequence
    sequence_start = models.DateTimeField(null=True, blank=True)
    sequence_end = models.DateTimeField(null=True, blank=True)

    objects = PhotoStackQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Photo Stack"
        verbose_name_plural = "Photo Stacks"
        indexes = [
            models.Index(fields=["owner", "stack_type"]),
        ]

    def __str__(self) -> str:
        return f"PhotoStack {self.id} - {self.stack_type} - {self.owner.username}"

    @property
    def photo_count(self) -> int:
        """Number of photos in this stack."""
        return self.photos.count()

    def auto_select_primary(self) -> Photo | None:
        """
        Automatically selects the best photo as primary based on stack type.

        For BURST_SEQUENCE: Middle of sequence by timestamp
        For EXPOSURE_BRACKET: Middle exposure
        For MANUAL: Highest resolution

        For deprecated types (RAW_JPEG_PAIR, LIVE_PHOTO):
        These should be migrated to Photo.files, but for compatibility:
        - RAW_JPEG_PAIR: Prefer JPEG (non-RAW)
        - LIVE_PHOTO: Prefer still image (non-video)
        """
        candidates = self.photos.filter(removed=False)
        live = candidates.filter(in_trashcan=False)
        shown = live.filter(hidden=False, archived=False)
        photos = next((some for some in (shown, live) if some.exists()), candidates)
        if not photos.exists():
            return None

        if self.stack_type == self.StackType.BURST_SEQUENCE:
            # Pick middle of sequence by timestamp
            ordered = photos.order_by(*FRAME_ORDER)
            count = ordered.count()
            best = ordered[count // 2] if count > 0 else None
        elif self.stack_type == self.StackType.EXPOSURE_BRACKET:
            # Pick middle exposure (usually the "correct" exposure)
            ordered = photos.order_by(*FRAME_ORDER)
            count = ordered.count()
            best = ordered[count // 2] if count > 0 else None
        elif self.stack_type == self.StackType.RAW_JPEG_PAIR:
            # DEPRECATED: Prefer JPEG for display (RAW files have type=4)
            jpeg_photos = photos.exclude(main_file__type=4)
            best = jpeg_photos.first() if jpeg_photos.exists() else photos.first()
        elif self.stack_type == self.StackType.LIVE_PHOTO:
            # DEPRECATED: Prefer still image over video (VIDEO = 2)
            still_photos = photos.exclude(main_file__type=2)
            best = still_photos.first() if still_photos.exists() else photos.first()
        else:
            # MANUAL and default: highest resolution. api.models.photo
            # imports this module.
            from api.models.photo import highest_resolution_first

            best = highest_resolution_first(photos).first()

        if best:
            self.primary_photo = best
            self.save(update_fields=["primary_photo", "updated_at"])

        return best

    @transaction.atomic
    def merge_with(self, other_stack: PhotoStack) -> None:
        """
        Merge another stack into this one.
        All photos from the other stack are moved to this stack,
        and the other stack is deleted.
        """
        from api.models.stack_locks import lock_stacks

        if other_stack.pk == self.pk:
            return
        lock_stacks(PhotoStack.objects.filter(pk__in=[self.pk, other_stack.pk]))

        # Move all photos from other stack to this one (ManyToMany)
        # Convert to list first to avoid modifying queryset while iterating
        photos_to_move = list(other_stack.photos.all())
        for photo in photos_to_move:
            photo.stacks.add(self)
            photo.stacks.remove(other_stack)

        # Recalculate primary if needed
        if not self.primary_photo:
            self.auto_select_primary()

        # Delete the now-empty stack
        other_stack.delete()

    @classmethod
    @transaction.atomic
    def create_or_merge(
        cls,
        owner: User,
        stack_type: str,
        photos: Iterable[Photo],
        sequence_start: datetime | None = None,
        sequence_end: datetime | None = None,
    ) -> PhotoStack | None:
        """
        Create a new stack or merge into existing if any photo is already stacked.

        Args:
            owner: User who owns the photos
            stack_type: Type of stack to create
            photos: Queryset or list of Photo objects to group
            sequence_start: Optional start timestamp for burst/bracket sequences
            sequence_end: Optional end timestamp for burst/bracket sequences

        Returns:
            The PhotoStack instance (new or existing)
        """
        from api.models.photo import Photo
        from api.models.stack_locks import lock_stacks

        photo_list = list(photos)
        if len(photo_list) < 2:
            return None

        there = Photo.objects.filter(pk__in=[photo.pk for photo in photo_list])
        # Check if any photo is already in a stack of the same type
        existing_stacks = lock_stacks(
            cls.objects.filter(
                photos__in=photo_list,
                stack_type=stack_type,
                owner=owner,
            ),
            there,
        )
        kept = set(there.values_list("pk", flat=True))
        photo_list = [photo for photo in photo_list if photo.pk in kept]
        if len(photo_list) < 2:
            return None

        if existing_stacks:
            # Merge all into the first existing stack
            target_stack = existing_stacks[0]
            for stack in existing_stacks[1:]:
                target_stack.merge_with(stack)

            # Add any new photos to the stack (ManyToMany)
            for photo in photo_list:
                if not photo.stacks.filter(pk=target_stack.pk).exists():
                    photo.stacks.add(target_stack)

            # Update sequence timestamps if provided and this is a burst/bracket stack
            if sequence_start is not None and sequence_end is not None:
                if (
                    target_stack.sequence_start is None
                    or target_stack.sequence_start > sequence_start
                ):
                    target_stack.sequence_start = sequence_start
                if (
                    target_stack.sequence_end is None
                    or target_stack.sequence_end < sequence_end
                ):
                    target_stack.sequence_end = sequence_end
                target_stack.save(
                    update_fields=["sequence_start", "sequence_end", "updated_at"]
                )

            target_stack.auto_select_primary()
            return target_stack
        else:
            # Create new stack
            stack = cls.objects.create(
                owner=owner,
                stack_type=stack_type,
                sequence_start=sequence_start,
                sequence_end=sequence_end,
            )

            # Associate photos (ManyToMany - add each photo to the stack)
            for photo in photo_list:
                photo.stacks.add(stack)

            stack.auto_select_primary()
            return stack
