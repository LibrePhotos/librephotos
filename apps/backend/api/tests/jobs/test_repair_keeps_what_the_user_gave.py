import os
import shutil
import tempfile
import uuid
from collections.abc import Callable
from unittest.mock import patch

from django.db.models import ForeignObjectRel
from django.test import TestCase
from django.utils import timezone

from api.directory_watcher.repair_jobs import repair_ungrouped_file_variants
from api.metadata.waiting_writes import write_when_back
from api.models import (
    AlbumUser,
    Duplicate,
    Person,
    Photo,
    PhotoCaption,
    PhotoMetadata,
    PhotoShare,
    PhotoStack,
    User,
)
from api.models.pending_move import PendingMove
from api.models.photo import CategorySource, LocationSource
from api.photos.media_files import get_or_create_file
from api.tests.utils import (
    create_test_album_auto,
    create_test_album_comment,
    create_test_album_like,
    create_test_album_user,
    create_test_duplicate,
    create_test_face,
    create_test_metadata_edit,
    create_test_person,
    create_test_person_share_photo,
    create_test_photo,
    create_test_photo_edit,
    create_test_stack,
    create_test_tag,
    create_test_user,
)


def _in_an_album(photo: Photo) -> None:
    create_test_album_user(photo.owner).photos.add(photo)


def _album_with_both(photo: Photo) -> AlbumUser:
    album: AlbumUser = create_test_album_user(photo.owner)
    album.photos.add(*Photo.objects.owned_by(photo.owner))
    return album


def _album_cover(photo: Photo) -> None:
    album = _album_with_both(photo)
    album.cover_photo = photo
    album.save()


def _event_cover(photo: Photo) -> None:
    event = create_test_album_auto(photo.owner)
    event.photos.add(*Photo.objects.owned_by(photo.owner))
    event.cover_photo = photo
    event.save()


def _person_cover(photo: Photo) -> None:
    person = create_test_person(cluster_owner=photo.owner)
    Person.objects.filter(pk=person.pk).update(cover_photo=photo)


def _tagged(photo: Photo) -> None:
    create_test_tag(photo.owner).photos.add(photo)


def _captioned(photo: Photo) -> None:
    caption, _ = PhotoCaption.objects.get_or_create(photo=photo)
    caption.captions_json = {"user_caption": "Us at the sea"}
    caption.save()


def _face_named(photo: Photo) -> None:
    create_test_face(photo, person=create_test_person(cluster_owner=photo.owner))


def _keywords_edited(photo: Photo) -> None:
    metadata, _ = PhotoMetadata.objects.get_or_create(photo=photo)
    metadata.edited_keywords = ["sea"]
    metadata.save()


def _with(**values: object) -> Callable[[Photo], None]:
    def give(photo: Photo) -> None:
        Photo.objects.filter(pk=photo.pk).update(**values)

    return give


def _duplicate(photo: Photo, **kwargs: object) -> Duplicate:
    return create_test_duplicate(photo.owner, **kwargs)


GIFTS: dict[str, Callable[[Photo], None]] = {
    "albumuser_set": _in_an_album,
    "album_user_links": _in_an_album,
    "album_user": _album_cover,
    "album_auto_cover": _event_cover,
    "album_comments": lambda photo: create_test_album_comment(
        _album_with_both(photo), photo, photo.owner
    ),
    "album_likes": lambda photo: create_test_album_like(
        _album_with_both(photo), photo, photo.owner
    ),
    "person": _person_cover,
    "person_share_photos": lambda photo: create_test_person_share_photo(
        create_test_person(cluster_owner=photo.owner), photo
    ),
    "faces": _face_named,
    "tags": _tagged,
    "stacks": lambda photo: create_test_stack(photo.owner).photos.add(photo),
    "duplicates": lambda photo: _duplicate(
        photo, review_status=Duplicate.ReviewStatus.DISMISSED
    ).photos.add(photo),
    "kept_in_duplicates": lambda photo: _duplicate(photo, kept_photo=photo),
    "trashed_by_duplicates": lambda photo: _duplicate(photo).trashed_photos.add(photo),
    "shared_to": lambda photo: photo.shared_to.add(create_test_user()),
    "share": lambda photo: PhotoShare.objects.create(photo=photo),
    "edit": create_test_photo_edit,
    "pending_move": lambda photo: PendingMove.objects.create(
        photo=photo, holder=uuid.uuid4(), held_until=timezone.now()
    ),
    "metadata_edits": lambda photo: create_test_metadata_edit(
        photo, "timestamp", new_value="2020"
    ),
    "waiting_writes": lambda photo: write_when_back(photo, "caption"),
    "metadata": _keywords_edited,
    "caption_instance": _captioned,
    "rating": _with(rating=5),
    "color_label": _with(color_label="red"),
    "pick": _with(pick="rejected"),
    "in_trashcan": _with(in_trashcan=True, trashed_at=timezone.now()),
    "removed": _with(removed=True),
    "hidden": _with(hidden=True),
    "archived": _with(archived=True),
    "public": _with(public=True),
    "local_orientation": _with(local_orientation=6),
    "unwritten_keywords": _with(unwritten_keywords=["sea"]),
    "is_document": _with(is_document=True, category_source=CategorySource.USER),
    "is_screenshot": _with(is_screenshot=True, category_source=CategorySource.USER),
    "category_source": _with(category_source=CategorySource.USER),
    "location_source": _with(location_source=LocationSource.USER),
    "exif_gps_lat": _with(location_source=LocationSource.USER, exif_gps_lat=1.5),
    "exif_gps_lon": _with(location_source=LocationSource.USER, exif_gps_lon=1.5),
}

SAME_FOR_BOTH_OR_MADE_BY_A_JOB = {
    "added_on",
    "album_thing_cover_photos",
    "albumauto_set",
    "albumplace_set",
    "albumthing_set",
    "clip_embeddings",
    "clip_embeddings_magnitude",
    "clip_embeddings_model",
    "burst_state",
    "exif_json",
    "exif_timestamp_subsec",
    "faces_scanned_at",
    "files",
    "geocoded_lat",
    "geocoded_lon",
    "geolocation_json",
    "id",
    "image_hash",
    "image_sequence_number",
    "last_modified",
    "main_file",
    "metadata_read_at",
    "nature",
    "ocr",
    "ocr_failures",
    "owner",
    "perceptual_hash",
    "primary_in_stack",
    "projection_type",
    "search_instance",
    "shares_main_file",
    "size",
    "thumbnail",
    "town",
    "user_places",
    "video",
    "video_codec",
    "video_color_transfer",
    "video_container",
    "video_length",
    "video_pixel_format",
}

GOES_WITH_ANOTHER_FIELD = {
    "exif_timestamp": "metadata_edits",
    "exif_timestamp_offset": "metadata_edits",
    "exif_timestamp_source": "metadata_edits",
    "timestamp": "metadata_edits",
    "file_writer": "rating",
    "file_writer_until": "rating",
    "keyword_edits": "unwritten_keywords",
    "keyword_write_failures": "unwritten_keywords",
    "rating_edits": "rating",
    "rating_edits_written": "rating",
    "rating_write_failures": "rating",
    "removed_at": "removed",
    "trashed_at": "in_trashcan",
}


def _fields_of_a_photo() -> set[str]:
    names = set()
    for field in Photo._meta.get_fields():
        related = isinstance(field, ForeignObjectRel)
        names.add(field.get_accessor_name() if related else field.name)
    return {name for name in names if name is not None}


class RepairKeepsWhatTheUserGaveTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.tmpdir = tempfile.mkdtemp(prefix="lp-repair-")
        self.addCleanup(shutil.rmtree, self.tmpdir, ignore_errors=True)

    def _photo(self, name: str) -> Photo:
        path = os.path.join(self.tmpdir, name)
        with open(path, "wb") as handle:
            handle.write(name.encode())
        file = get_or_create_file(path, self.user)
        photo: Photo = create_test_photo(owner=self.user)
        photo.main_file = file
        photo.save()
        photo.files.add(file)
        return photo

    def _repair(self) -> None:
        repair_ungrouped_file_variants(self.user, uuid.uuid4())

    def test_every_field_and_relation_of_a_photo_is_known_here(self) -> None:
        known = (
            GIFTS.keys()
            | SAME_FOR_BOTH_OR_MADE_BY_A_JOB
            | GOES_WITH_ANOTHER_FIELD.keys()
        )

        self.assertEqual(
            _fields_of_a_photo(),
            known,
            "The repair deletes the RAW photo's row. Can a user set the new"
            " field? Then check it in _has_what_the_jpeg_lacks, and list it here.",
        )

    def test_the_rest_of_a_burst_stays_shown(self) -> None:
        raw = self._photo("IMG_1.CR2")
        self._photo("IMG_1.jpg")
        others = [self._photo(f"IMG_{number}.jpg") for number in (2, 3)]
        burst = create_test_stack(
            self.user, stack_type=PhotoStack.StackType.BURST_SEQUENCE, primary_photo=raw
        )
        burst.photos.add(raw, *others)

        self._repair()

        self.assertFalse(Photo.objects.filter(pk=raw.pk).exists())
        burst.refresh_from_db()
        self.assertIn(burst.primary_photo, others)

    def test_a_raw_photo_the_user_worked_on_stays(self) -> None:
        for number, (gift, give) in enumerate(GIFTS.items()):
            with self.subTest(gift=gift):
                raw = self._photo(f"IMG_{number}.CR2")
                jpeg = self._photo(f"IMG_{number}.jpg")
                give(raw)

                self._repair()

                self.assertTrue(Photo.objects.filter(pk=raw.pk).exists())
                self.assertEqual(jpeg.files.count(), 1)

    def test_a_shown_raw_photo_does_not_vanish_into_a_trashed_one(self) -> None:
        raw = self._photo("IMG_1.CR2")
        jpeg = self._photo("IMG_1.jpg")
        Photo.objects.filter(pk=jpeg.pk).update(
            in_trashcan=True, trashed_at=timezone.now()
        )

        self._repair()

        self.assertTrue(Photo.objects.filter(pk=raw.pk).exists())

    def test_merges_when_the_jpeg_has_all_the_raw_photo_has(self) -> None:
        raw = self._photo("IMG_1.CR2")
        jpeg = self._photo("IMG_1.jpg")
        album = create_test_album_user(self.user)
        album.photos.add(raw, jpeg)
        tag = create_test_tag(self.user)
        tag.photos.add(raw, jpeg)
        for photo in (raw, jpeg):
            Photo.objects.filter(pk=photo.pk).update(
                rating=5, color_label="red", pick="picked"
            )

        self._repair()

        self.assertFalse(Photo.objects.filter(pk=raw.pk).exists())
        self.assertEqual(jpeg.files.count(), 2)

    def test_a_rating_given_while_the_job_runs_is_kept(self) -> None:
        raw = self._photo("IMG_1.CR2")
        jpeg = self._photo("IMG_1.jpg")

        def rate_then_find(path: str, user: User) -> Photo:
            Photo.objects.filter(pk=raw.pk).update(rating=5)
            return jpeg

        with patch(
            "api.directory_watcher.repair_jobs.find_matching_jpeg_photo",
            side_effect=rate_then_find,
        ):
            self._repair()

        self.assertTrue(Photo.objects.filter(pk=raw.pk).exists())
