import os
import shutil
import tempfile
import uuid
from contextlib import nullcontext
from unittest.mock import patch

import pyvips
from django.test import SimpleTestCase, TestCase

from api.directory_watcher import live_photos
from api.directory_watcher.file_handlers import create_new_image, handle_file_group
from api.directory_watcher.live_photos import moves_with, split_group
from api.directory_watcher.repair_jobs import repair_live_photos
from api.jobs.upload_followups import FollowupRun, join_live_photos
from api.metadata.reader import MetadataReadError
from api.models import File, FileCopy, LongRunningJob, Photo
from api.tests.utils import (
    create_test_album_user,
    create_test_photo,
    create_test_user,
)

HANDLERS = "api.directory_watcher.file_handlers"
CLIP = 2.8
FILM = 60.0


class FakeFiles:
    def __init__(self) -> None:
        self.seconds: dict[str, object] = {}
        self.ids: dict[str, str] = {}
        self.unreadable: set[str] = set()

    def read(self, path, tags, try_sidecar=True):
        name = os.path.basename(path)
        if name in self.unreadable:
            raise MetadataReadError(name)
        if len(tags) == 1:
            return [self.ids.get(name)]
        return [self.seconds.get(name), self.ids.get(name)]


class MovesWithTest(SimpleTestCase):
    def setUp(self) -> None:
        self.files = FakeFiles()
        patcher = patch.object(live_photos, "get_metadata", self.files.read)
        patcher.start()
        self.addCleanup(patcher.stop)

    def verdict(self, video="IMG_1.MOV", seconds: object = CLIP, **ids):
        self.files.seconds[video] = seconds
        if "video" in ids:
            self.files.ids[video] = ids["video"]
        if "still" in ids:
            self.files.ids["IMG_1.HEIC"] = ids["still"]
        return moves_with(video, "IMG_1.HEIC")

    def test_a_short_clip_moves_with_its_photo(self) -> None:
        self.assertIs(True, self.verdict())
        self.assertIs(True, self.verdict(seconds="2.8"))

    def test_a_film_does_not(self) -> None:
        self.assertIs(False, self.verdict(seconds=FILM))

    def test_the_mp4_of_a_google_export_does(self) -> None:
        self.assertIs(True, self.verdict(video="IMG_1.MP4"))

    def test_another_container_or_an_unknown_length_does_not(self) -> None:
        self.assertIs(False, self.verdict(video="IMG_1.AVI"))
        self.assertIs(False, self.verdict(seconds=None))
        self.assertIs(False, self.verdict(seconds="unknown"))

    def test_apples_identifiers_decide_between_two_short_clips(self) -> None:
        self.assertIs(True, self.verdict(video="IMG_1.MOV", still="A"))
        self.files.ids["IMG_1.MOV"] = "A"
        self.assertIs(True, moves_with("IMG_1.MOV", "IMG_1.HEIC"))
        self.files.ids["IMG_1.MOV"] = "B"
        self.assertIs(False, moves_with("IMG_1.MOV", "IMG_1.HEIC"))

    def test_a_file_that_cannot_be_read_is_not_judged(self) -> None:
        self.files.unreadable = {"IMG_1.MOV"}
        self.assertIsNone(self.verdict())


class SplitGroupTest(SimpleTestCase):
    def split(self, names, own):
        with patch.object(
            live_photos, "moves_with", lambda video, still: video not in own
        ):
            return split_group(names)

    def test_a_live_photo_stays_whole(self) -> None:
        names = ["a.MOV", "a.HEIC", "a.xmp"]
        split = self.split(names, own=[])
        self.assertEqual(([names], {"a.MOV": True}), tuple(split))

    def test_a_film_leaves_with_the_sidecar_named_after_it(self) -> None:
        names = ["a.JPG", "a.MP4", "a.xmp", "a.MP4.xmp"]
        split = self.split(names, own=["a.MP4"])
        self.assertEqual(
            [["a.JPG", "a.xmp"], ["a.MP4", "a.MP4.xmp"]],
            split.groups,
        )

    def test_a_raw_is_a_still(self) -> None:
        split = self.split(["a.CR3", "a.MP4"], own=["a.MP4"])
        self.assertEqual([["a.CR3"], ["a.MP4"]], split.groups)

    def test_nothing_is_read_without_a_still_and_a_video(self) -> None:
        with patch.object(live_photos, "moves_with", side_effect=AssertionError):
            for names in (["a.MOV", "a.MP4"], ["a.JPG", "a.CR2"], ["a.xmp"]):
                self.assertEqual([names], split_group(names).groups)


class LibraryCase(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.directory = tempfile.mkdtemp(prefix="lp-live-")
        self.addCleanup(shutil.rmtree, self.directory, True)
        self.files = FakeFiles()
        for target, value in (
            (f"{HANDLERS}._process_photo", lambda *a, **k: None),
            (f"{HANDLERS}.has_embedded_motion_video", lambda path: False),
            (f"{HANDLERS}.update_scan_counter", lambda *a, **k: None),
            ("api.directory_watcher.live_photos.get_metadata", self.files.read),
            (
                "api.photos.media_files.is_video",
                lambda path: path.lower().endswith((".mov", ".mp4")),
            ),
            (
                f"{HANDLERS}.is_video",
                lambda path: path.lower().endswith((".mov", ".mp4")),
            ),
        ):
            patcher = patch(target, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def image(self, name="IMG_1.jpg") -> str:
        path = os.path.join(self.directory, name)
        pyvips.Image.black(8, 8).write_to_file(path)
        return path

    def video(self, seconds, name="IMG_1.MOV") -> str:
        self.files.seconds[name] = seconds
        path = os.path.join(self.directory, name)
        with open(path, "wb") as handle:
            handle.write(name.encode())
        return path

    def scan(self, *paths: str) -> None:
        handle_file_group(self.user, list(paths), uuid.uuid4())

    def repair(self) -> None:
        repair_live_photos(self.user, uuid.uuid4(), lambda: None)

    def library(self) -> list[list[str]]:
        return sorted(
            [
                os.path.basename(photo.main_file.path),
                *sorted(
                    os.path.basename(file.path)
                    for file in photo.files.all()
                    if file.pk != photo.main_file_id
                ),
            ]
            for photo in Photo.objects.owned_by(self.user)
        )

    def as_before(self, still: str, video: str) -> Photo:
        with patch(f"{HANDLERS}.split_group", lambda *args: ([list(args[0])], {})):
            with patch.object(live_photos, "moves_with", return_value=True):
                photo = create_new_image(self.user, still)
                photo.files.add(
                    File.create(video, f"{os.path.basename(video)}-hash", File.VIDEO)
                )
        return photo


class ScanTest(LibraryCase):
    def test_a_live_photo_is_one_photo(self) -> None:
        self.scan(self.image(), self.video(CLIP))
        self.assertEqual([["IMG_1.jpg", "IMG_1.MOV"]], self.library())
        self.assertTrue(File.objects.get(type=File.VIDEO).motion_checked)

    def test_a_film_is_an_item_of_its_own(self) -> None:
        self.scan(self.image(), self.video(FILM, "IMG_1.MP4"))
        self.assertEqual([["IMG_1.MP4"], ["IMG_1.jpg"]], self.library())
        self.assertTrue(Photo.objects.get(main_file__type=File.VIDEO).video)

    def test_a_rescan_shows_a_film_hidden_before(self) -> None:
        still, film = self.image(), self.video(FILM)
        self.as_before(still, film)
        self.scan(still, film)
        self.scan(still, film)
        self.assertEqual([["IMG_1.MOV"], ["IMG_1.jpg"]], self.library())

    def test_a_video_that_cannot_be_read_is_looked_at_again(self) -> None:
        still, clip = self.image(), self.video(CLIP)
        self.files.unreadable = {"IMG_1.MOV"}
        self.scan(still, clip)
        self.assertFalse(File.objects.get(type=File.VIDEO).motion_checked)
        self.files.unreadable = set()
        self.repair()
        self.assertEqual([["IMG_1.jpg", "IMG_1.MOV"]], self.library())


class RepairTest(LibraryCase):
    def test_a_hidden_film_is_shown_again(self) -> None:
        self.as_before(self.image(), self.video(FILM))
        self.repair()
        self.assertEqual([["IMG_1.MOV"], ["IMG_1.jpg"]], self.library())

    def test_also_one_whose_photo_is_in_the_trash(self) -> None:
        photo = self.as_before(self.image(), self.video(FILM))
        Photo.objects.filter(pk=photo.pk).update(in_trashcan=True)
        self.repair()
        film = Photo.objects.get(main_file__type=File.VIDEO)
        self.assertFalse(film.in_trashcan)

    def test_what_a_hidden_photo_held_stays_hidden(self) -> None:
        photo = self.as_before(self.image(), self.video(FILM))
        Photo.objects.filter(pk=photo.pk).update(hidden=True)
        self.repair()
        self.assertTrue(Photo.objects.get(main_file__type=File.VIDEO).hidden)

    def test_the_video_of_a_live_photo_stays(self) -> None:
        self.as_before(self.image(), self.video(CLIP))
        self.repair()
        self.assertEqual([["IMG_1.jpg", "IMG_1.MOV"]], self.library())

    def test_nothing_is_read_twice(self) -> None:
        self.as_before(self.image(), self.video(CLIP))
        self.scan(self.image("IMG_2.jpg"), self.video(FILM, "IMG_2.MOV"))
        self.repair()
        with patch.object(live_photos, "get_metadata", side_effect=AssertionError):
            self.repair()

    def test_a_video_away_from_its_drive_is_left_alone(self) -> None:
        self.as_before(self.image(), self.video(FILM))
        with patch(
            "api.directory_watcher.repair_jobs.on_wrong_drive", return_value=True
        ):
            self.repair()
        self.assertEqual([["IMG_1.jpg", "IMG_1.MOV"]], self.library())

    def test_the_clip_inside_a_motion_photo_is_no_sibling(self) -> None:
        photo = create_new_image(self.user, self.image())
        inside = os.path.join(self.directory, "embedded", "x_motion.mp4")
        clip = File.create(inside, "inside", File.VIDEO)
        photo.main_file.embedded_media.add(clip)
        photo.files.add(clip)
        self.repair()
        self.assertEqual([["IMG_1.jpg", "x_motion.mp4"]], self.library())

    def test_a_film_both_users_of_a_folder_have_is_shown_to_both(self) -> None:
        photo = self.as_before(self.image(), self.video(FILM))
        other = create_test_user()
        theirs = create_test_photo(owner=other, main_file=photo.main_file)
        theirs.files.set(photo.files.all())
        self.repair()
        repair_live_photos(other, uuid.uuid4(), lambda: None)
        for user in (self.user, other):
            self.assertEqual(2, Photo.objects.owned_by(user).count())
        self.assertTrue(File.objects.get(type=File.VIDEO).motion_checked)

    def test_a_film_that_could_not_be_shown_is_shown_next_time(self) -> None:
        self.as_before(self.image(), self.video(FILM))
        for broken in (
            patch(f"{HANDLERS}.calculate_hash", side_effect=OSError),
            patch("api.photos.media_files.feature_enabled", return_value=False),
            patch(f"{HANDLERS}.group_files_into_photo", side_effect=OSError),
            patch(f"{HANDLERS}.group_files_into_photo", return_value=None),
        ):
            with broken:
                self.repair()
            self.assertEqual([["IMG_1.jpg", "IMG_1.MOV"]], self.library())
        self.repair()
        self.assertEqual([["IMG_1.MOV"], ["IMG_1.jpg"]], self.library())

    def test_one_failed_read_leaves_a_live_photo_whole(self) -> None:
        still, clip = self.image(), self.video(CLIP)
        self.scan(still, clip)
        self.files.unreadable = {"IMG_1.MOV"}
        self.scan(still, clip)
        self.assertEqual([["IMG_1.jpg", "IMG_1.MOV"]], self.library())

    def test_a_failed_read_for_the_second_user_is_made_up_for(self) -> None:
        still, clip = self.image(), self.video(CLIP)
        self.scan(still, clip)
        other = create_test_user()
        self.files.unreadable = {"IMG_1.MOV"}
        handle_file_group(other, [still, clip], uuid.uuid4())
        self.assertEqual(2, Photo.objects.owned_by(other).count())
        self.files.unreadable = set()
        repair_live_photos(other, uuid.uuid4(), lambda: None)
        self.assertEqual(1, Photo.objects.owned_by(other).count())

    def test_a_film_beside_a_copy_of_the_photo_is_shown(self) -> None:
        still = self.image()
        photo = create_new_image(self.user, still)
        os.mkdir(os.path.join(self.directory, "copy"))
        copy = os.path.join(self.directory, "copy", "IMG_1.jpg")
        shutil.copy(still, copy)
        FileCopy.objects.create(path=copy, file=photo.main_file)
        film = self.video(FILM, os.path.join("copy", "IMG_1.MOV"))
        self.files.seconds["IMG_1.MOV"] = FILM
        photo.files.add(File.create(film, "film-hash", File.VIDEO))
        self.repair()
        self.assertEqual([["IMG_1.MOV"], ["IMG_1.jpg"]], self.library())


class UploadTest(LibraryCase):
    def followups(self, photos_added=True) -> None:
        join_live_photos(
            FollowupRun(
                user=self.user, photos_added=photos_added, heartbeat=nullcontext
            )
        )

    def test_a_clip_after_its_photo_joins_it_at_once(self) -> None:
        create_new_image(self.user, self.image())
        create_new_image(self.user, self.video(CLIP))
        self.assertEqual([["IMG_1.jpg", "IMG_1.MOV"]], self.library())

    def test_a_film_after_the_photo_does_not(self) -> None:
        create_new_image(self.user, self.image())
        create_new_image(self.user, self.video(FILM))
        self.followups()
        self.assertEqual([["IMG_1.MOV"], ["IMG_1.jpg"]], self.library())

    def test_a_clip_before_its_photo_joins_it_afterwards(self) -> None:
        create_new_image(self.user, self.video(CLIP))
        self.followups()
        create_new_image(self.user, self.image())
        self.assertEqual([["IMG_1.MOV"], ["IMG_1.jpg"]], self.library())
        self.followups()
        self.assertEqual([["IMG_1.jpg", "IMG_1.MOV"]], self.library())

    def test_a_clip_the_user_put_in_an_album_stays(self) -> None:
        clip = create_new_image(self.user, self.video(CLIP))
        create_new_image(self.user, self.image())
        album = create_test_album_user(self.user)
        album.photos.add(clip)
        self.followups()
        self.assertEqual([["IMG_1.MOV"], ["IMG_1.jpg"]], self.library())

    def test_a_rescan_joins_what_an_older_upload_left(self) -> None:
        clip, still = self.video(CLIP), self.image()
        create_new_image(self.user, clip)
        create_new_image(self.user, still)
        self.scan(still, clip)
        self.repair()
        self.assertEqual([["IMG_1.jpg", "IMG_1.MOV"]], self.library())

    def test_no_look_when_nothing_was_added(self) -> None:
        create_new_image(self.user, self.video(CLIP))
        create_new_image(self.user, self.image())
        self.followups(photos_added=False)
        self.assertEqual(2, Photo.objects.count())
        self.assertFalse(LongRunningJob.objects.exists())
