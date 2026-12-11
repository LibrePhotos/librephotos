import logging
import os
import uuid
from collections.abc import Callable, Iterable
from typing import NamedTuple

from django.db import transaction
from django.db.models import Q, QuerySet
from django.utils import timezone

from api.jobs.queue import enqueue_followup, enqueue_task
from api.jobs.worker import LeaseLostError, WorkerStoppingError, checkpoint
from api.models.long_running_job import (
    JobCancelledError,
    JobSupersededError,
    LongRunningJob,
)
from api.models.photo import Photo
from api.models.user import User
from api.runtime.ml_models import SEARCH_MODEL_MISSING, search_model_exists
from api.search.semantic import (
    OPENCLIP,
    create_clip_embeddings,
    produced_by_openclip,
    semantic_shares_tagger,
)
from api.search.similarity import SimilarityIndexError, build_image_similarity_index
from api.smart_tags.apply import apply_smart_tags, has_automatic_smart_tags

logger = logging.getLogger(__name__)

# While a run re-embeds photos of an earlier model, the similarity index is
# rebuilt as it goes, so search covers the converted photos: first after this
# many, then each time the converted count has doubled. Every rebuild reads
# all the photos converted so far, so a fixed interval made the rebuilds of
# a large library cost the square of its size; doubling keeps their total
# under twice one full rebuild, and search always covers at least half of
# what is converted.
INDEX_REBUILD_EVERY = 2000

# Photos per sidecar request.
BATCH_SIZE = 64


def photos_missing_clip_embeddings(user: User) -> QuerySet[Photo]:
    """The user's photos without an OpenCLIP embedding.

    That includes photos embedded by an earlier model: they are re-embedded in
    place, never cleared first. One that cannot be converted loses its earlier
    embedding instead (``_drop_earlier_embeddings``).
    """
    return Photo.objects.owned_by(user).filter(needs_search_embedding())


def needs_search_embedding() -> Q:
    """``photos_missing_clip_embeddings`` as a ``Q`` (no relations, #2741)."""
    return Q(clip_embeddings__isnull=True) | ~produced_by_openclip()


def photos_with_existing_thumbnail(objs: Iterable[Photo]) -> list[Photo]:
    # Thumbnail could have been deleted, or never made (no Thumbnail row)
    return [
        obj
        for obj in objs
        if (thumbnail := getattr(obj, "thumbnail", None))
        and thumbnail.thumbnail_big
        and os.path.exists(thumbnail.thumbnail_big.path)
    ]


def _store_tags_if_missing(photo: Photo, tags: Iterable[str]) -> None:
    """File the tags of the embedding run for a photo the tagger has not done.

    Re-embedding after an upgrade re-tags the library in the same image-tower
    run; a photo that already carries OpenCLIP tags keeps them.
    """
    from api.models.photo_caption import PhotoCaption

    caption, _ = PhotoCaption.objects.get_or_create(photo=photo)
    if (caption.captions_json or {}).get(OPENCLIP) is not None:
        return
    caption.store_tags(tags)


def store_clip_embeddings(objs: list[Photo], with_tags: bool = False) -> list[Photo]:
    """Embed ``objs`` and store what comes back. Returns the unreadable ones."""
    imgs = [obj.thumbnail.thumbnail_big.path for obj in objs]
    imgs_emb, magnitudes, tags = create_clip_embeddings(imgs, with_tags=with_tags)
    tags = tags or [None] * len(objs)
    unreadable: list[Photo] = []

    for obj, img_emb, magnitude, photo_tags in zip(objs, imgs_emb, magnitudes, tags):
        if img_emb is None:
            # The sidecar could not read this thumbnail; leave the photo for
            # a later run rather than storing somebody else's embedding.
            logger.warning(
                "No CLIP embedding for %s: unreadable thumbnail", obj.image_hash
            )
            unreadable.append(obj)
            continue
        if not _store_results(obj, img_emb.tolist(), magnitude, photo_tags):
            logger.info(
                "Embedding of %s dropped: its picture was replaced meanwhile",
                obj.image_hash,
            )
    return unreadable


def _store_results(
    photo: Photo,
    embedding: list[float],
    magnitude: float | None,
    tags: Iterable[str] | None,
) -> bool:
    with transaction.atomic():
        if not _store_embedding(photo, embedding, magnitude):
            return False
        if tags is None:
            return True
        try:
            with transaction.atomic():
                _store_tags_if_missing(photo, tags)
        except Exception:
            logger.exception("Could not store the tags of %s", photo.image_hash)
    return True


def _store_embedding(
    photo: Photo, embedding: list[float], magnitude: float | None
) -> bool:
    stored = Photo.objects.filter(pk=photo.pk, image_hash=photo.image_hash).update(
        clip_embeddings=embedding,
        clip_embeddings_magnitude=magnitude,
        clip_embeddings_model=OPENCLIP,
        last_modified=timezone.now(),
    )
    if stored:
        photo.clip_embeddings = embedding
        photo.clip_embeddings_magnitude = magnitude
        photo.clip_embeddings_model = OPENCLIP
    return bool(stored)


def _drop_earlier_embeddings(objs: Iterable[Photo]) -> None:
    """Clear the earlier model's embedding of photos this run cannot convert.

    Nothing reads it any more: search and the similarity index take OpenCLIP
    embeddings only. Kept, it would hold the semantic search conversion open
    for good (``photos_with_earlier_embeddings`` is its check), with every later
    run rebuilding the index for a conversion it cannot finish. Cleared, the
    photo is one without an embedding, which every run tries again. An OpenCLIP
    embedding is never touched.
    """
    pks = [obj.pk for obj in objs]
    if not pks:
        return
    earlier = photos_with_earlier_embeddings().filter(pk__in=pks)
    hashes = list(earlier.values_list("image_hash", flat=True))
    if not hashes:
        return
    earlier.update(
        clip_embeddings=None,
        clip_embeddings_magnitude=None,
        clip_embeddings_model=None,
    )
    logger.warning(
        "Dropped the earlier model's search embedding of %s: could not convert it",
        ", ".join(hashes),
    )


class _EmbedOptions(NamedTuple):
    """How one run embeds its batches."""

    # Re-embedding photos of an earlier model: rebuild the index as it goes.
    converting: bool
    # Store the tags of the same image-tower run for photos without any.
    with_tags: bool
    # Called after every batch (the upload follow-ups renew their lease).
    heartbeat: Callable[[], object] | None = None


def _rebuild_index_while_converting(
    user: User, heartbeat: Callable[[], object] | None
) -> None:
    try:
        build_image_similarity_index(user, heartbeat=heartbeat)
    except SimilarityIndexError as e:
        # The run goes on; the index is rebuilt again at its end.
        logger.error("Error rebuilding the similarity index mid-run: %s", e)


def batch_calculate_clip_embedding(
    user: User,
    wait_for_tags: bool = False,
    job_id: str | None = None,
    heartbeat: Callable[[], object] | None = None,
) -> None:
    """Embed the user's photos that lack an OpenCLIP embedding.

    With ``wait_for_tags`` (the scan's follow-up, when the tags job stores the
    embeddings itself, see ``semantic_shares_tagger``) photos the tagger has
    not reached yet are left to it; the tags job queues this job again when it
    finishes, to fill the gaps and rebuild the index. When tagging is on, the
    photos embedded here get the tags of the same run if they have none, so
    re-embedding a library after an upgrade re-tags it too. ``heartbeat`` is
    called after every batch: the upload follow-ups renew their lease with it.
    """
    lrj = LongRunningJob.claim(
        user, LongRunningJob.JOB_CALCULATE_CLIP_EMBEDDINGS, job_id
    )
    if lrj is None:
        return

    with_tags = semantic_shares_tagger()
    missing = photos_missing_clip_embeddings(user)
    if wait_for_tags and with_tags:
        missing = missing.filter(caption_instance__captions_json__has_key=OPENCLIP)
    missing = missing.select_related("thumbnail").order_by("pk")
    count = missing.count()
    lrj.update_progress(current=0, target=count)
    if count and not search_model_exists():
        lrj.fail(error=SEARCH_MODEL_MISSING)
        return

    # Converting from an earlier model: the live index still holds its
    # embeddings, which OpenCLIP's queries cannot be compared with. Rebuild it
    # now (the converted photos, none at first) and as the run goes, so search
    # answers from OpenCLIP throughout.
    converting = missing.filter(clip_embeddings__isnull=False).exists()
    try:
        if converting:
            logger.info("re-embedding photos of user %s with %s", user.id, OPENCLIP)
            _rebuild_index_while_converting(user, heartbeat)
        _embed_batches(
            user, lrj, missing, _EmbedOptions(converting, with_tags, heartbeat)
        )
    except JobCancelledError:
        # What was embedded so far is stored; the next run picks up the rest
        # and rebuilds the index then. Mid-conversion the index only answers
        # from the photos converted so far, so it takes those in now.
        logger.info("Search embeddings job %s was cancelled", lrj.job_id)
        if converting:
            _rebuild_index_while_converting(user, heartbeat)
        return
    except JobSupersededError:
        lrj.cancel()
        raise
    except WorkerStoppingError, LeaseLostError:
        if job_id is None:
            lrj.cancel()
        raise
    except Exception as error:
        lrj.fail(error)
        raise

    try:
        build_image_similarity_index(user, heartbeat=heartbeat)
    except Exception as e:
        # The embeddings are stored; only the index is stale. Say so rather
        # than report a job that left similar-photo search behind as done.
        logger.error("Error building the similarity index: %s", e)
        lrj.fail(e)
        raise
    lrj.complete()
    _after_search_embeddings(user)


def _after_search_embeddings(user: User) -> None:
    from api.nature.embed import embed_nature_photos, pack_ready

    if pack_ready():
        enqueue_task(embed_nature_photos, user)
    elif has_automatic_smart_tags(user):
        enqueue_task(apply_smart_tags, user)


def _embed_batches(
    user: User,
    lrj: LongRunningJob,
    missing: QuerySet[Photo],
    options: _EmbedOptions,
) -> None:
    """Embed ``missing`` in batches, reporting progress on ``lrj``.

    Raises ``JobCancelledError`` between batches once the job was cancelled.
    """
    count = lrj.progress_target
    since_rebuild = 0
    rebuild_after = INDEX_REBUILD_EVERY
    done_count = 0
    last_pk: uuid.UUID | None = None
    while done_count < count:
        lrj.stop_if_cancelled()
        batch = missing if last_pk is None else missing.filter(pk__gt=last_pk)
        objs = list(batch[:BATCH_SIZE])
        if not objs:
            break
        # Page past this batch whatever happens to it. A photo that gets no
        # embedding (no thumbnail, unreadable for the sidecar, a failed call)
        # still matches the filter, and taking the first BATCH_SIZE again
        # would hand it the head of every batch until the run ended.
        last_pk = objs[-1].pk
        done_count += len(objs)

        try:
            valid_objs = photos_with_existing_thumbnail(objs)
            valid_pks = {obj.pk for obj in valid_objs}
            unconvertible = [obj for obj in objs if obj.pk not in valid_pks]
            if valid_objs:
                unconvertible += store_clip_embeddings(
                    valid_objs, with_tags=options.with_tags
                )
            _drop_earlier_embeddings(unconvertible)
        except Exception:
            # One failed batch (the sidecar down, a bad reply) must not end
            # the run; its photos stay missing and the next run retries them.
            logger.exception("Error calculating clip embeddings")

        lrj.update_progress(current=done_count, target=count)
        if options.heartbeat is not None:
            options.heartbeat()
        if done_count < count:
            checkpoint()
        since_rebuild += len(objs)
        if options.converting and since_rebuild >= rebuild_after and done_count < count:
            _rebuild_index_while_converting(user, options.heartbeat)
            since_rebuild = 0
            rebuild_after = max(INDEX_REBUILD_EVERY, done_count)


def photos_with_earlier_embeddings() -> QuerySet[Photo]:
    """Every user's photos whose search embedding comes from an earlier model.

    The semantic search conversion re-embeds them (migration 0152).
    """
    return Photo.objects.filter(clip_embeddings__isnull=False).exclude(
        produced_by_openclip()
    )


def queue_semantic_search_conversion() -> list[int]:
    """Queue the embedding job for every user with an earlier model's embeddings.

    After an upgrade from a release with another search model (migration
    0152), the job re-embeds (and re-tags) those photos in place and rebuilds
    the index as it goes. Returns the ids of the users queued.
    """
    user_ids: list[int] = list(
        photos_with_earlier_embeddings().values_list("owner_id", flat=True).distinct()
    )
    for user in User.objects.filter(pk__in=user_ids):
        enqueue_followup(
            user,
            LongRunningJob.JOB_CALCULATE_CLIP_EMBEDDINGS,
            batch_calculate_clip_embedding,
            user,
        )
    return user_ids
