from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any

from django.db import models
from django.db.models.signals import m2m_changed

from api.models.photo import Photo
from api.models.tag import Tag

DEFAULT_THRESHOLD = 0.95
MIN_THRESHOLD = 0.5
MAX_THRESHOLD = 0.99

_automatic: ContextVar[bool] = ContextVar("smart_tag_automatic", default=False)


class SmartTag(models.Model):
    tag = models.OneToOneField(
        Tag, on_delete=models.CASCADE, primary_key=True, related_name="smart"
    )
    embedding_model = models.CharField(max_length=32, blank=True, default="")
    direction = models.JSONField(blank=True, null=True)
    scale = models.FloatField(default=1.0)
    bias = models.FloatField(default=0.0)
    calibrated = models.BooleanField(default=False)
    trained_examples = models.IntegerField(default=0)
    trained_rejections = models.IntegerField(default=0)
    trained_at = models.DateTimeField(blank=True, null=True)
    revision = models.IntegerField(default=1)
    trained_revision = models.IntegerField(default=0)
    auto_apply = models.BooleanField(default=False)
    threshold = models.FloatField(default=DEFAULT_THRESHOLD)

    def __str__(self) -> str:
        return f"smart {self.tag_id}"


class SmartTagPhoto(models.Model):
    REJECTED = "rejected"
    AUTO = "auto"
    VERDICTS = ((REJECTED, "Rejected"), (AUTO, "Added automatically"))

    smart_tag = models.ForeignKey(
        SmartTag, on_delete=models.CASCADE, related_name="verdicts"
    )
    photo = models.ForeignKey(Photo, on_delete=models.CASCADE, related_name="+")
    verdict = models.CharField(max_length=16, choices=VERDICTS)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["smart_tag", "photo"], name="unique smart tag photo"
            )
        ]

    def __str__(self) -> str:
        return f"{self.smart_tag_id} {self.verdict} {self.photo_id}"


def mark_stale(
    sender: type[models.Model],
    instance: Tag | Photo,
    action: str,
    reverse: bool,
    pk_set: set[int] | None,
    **kwargs: Any,
) -> None:
    if action not in ("post_add", "post_remove", "post_clear") or _automatic.get():
        return
    if reverse:
        bump_revision(list(pk_set or ()))
    elif isinstance(instance, Tag):
        bump_revision([instance.pk])


def bump_revision(tag_ids: list[int]) -> None:
    SmartTag.objects.filter(tag_id__in=tag_ids).update(
        revision=models.F("revision") + 1
    )


@contextmanager
def automatic_changes() -> Iterator[None]:
    token = _automatic.set(True)
    try:
        yield
    finally:
        _automatic.reset(token)


def register() -> None:
    m2m_changed.connect(
        mark_stale,
        sender=Tag.photos.through,
        dispatch_uid="api.models.smart_tag.mark_stale",
    )
