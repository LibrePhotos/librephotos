"""
Characterization tests for api/directory_watcher/file_handlers.py.

Pins the *current* behavior of:
  - ``create_new_image``  (legacy single-file Photo creation, upload path)
  - ``handle_file_group`` (phase-2 handler of the two-phase scan)

These tests are deliberately behavioral snapshots taken before a refactor.
They assert what the code does today, not what it arguably should do.
"""

import os
import shutil
import tempfile
from unittest.mock import MagicMock, patch

import pyvips
from django.test import TestCase, override_settings

from api.directory_watcher import file_handlers
from api.directory_watcher.file_handlers import create_new_image, handle_file_group
from api.models import File, LongRunningJob, Photo
from api.photos.media_files import calculate_hash, get_or_create_file, looks_like_media
from api.tests.utils import create_test_job, create_test_user

MODULE = "api.directory_watcher.file_handlers"


def _write_image(path: str, width: int = 8) -> str:
    """Write a real (tiny) image file that pyvips can open."""
    pyvips.Image.black(width, 8).write_to_file(path)
    return path


def _write_bytes(path: str, payload: bytes) -> str:
    with open(path, "wb") as fh:
        fh.write(payload)
    return path


# A JPEG start-of-image + APP0 marker followed by junk: the sniff says
# image/jpeg, but no loader can open it.
CORRUPT_JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 60
PP3_SIDECAR = b"[Version]\nAppVersion=5.8\nVersion=349\n"


class FileHandlerTestBase(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.tmpdir = tempfile.mkdtemp(prefix="lp-crap-u4-")
        self.addCleanup(shutil.rmtree, self.tmpdir, True)
        # Embedded-motion-video detection reads the file with mmap; keep it
        # deterministic and off unless a test explicitly turns it on.
        patcher = patch(f"{MODULE}.has_embedded_motion_video", return_value=False)
        self.mock_has_embedded = patcher.start()
        self.addCleanup(patcher.stop)

    def p(self, name: str) -> str:
        return os.path.join(self.tmpdir, name)


class CreateNewImageTests(FileHandlerTestBase):
    # --- guard clauses -------------------------------------------------

    def test_invalid_media_returns_none_and_creates_nothing(self):
        path = self.p("not-an-image.txt")
        _write_bytes(path, b"hello")

        self.assertIsNone(create_new_image(self.user, path))
        self.assertEqual(0, Photo.objects.count())
        self.assertFalse(File.objects.filter(path=path).exists())

    def test_embedded_media_file_is_skipped(self):
        parent_path = _write_image(self.p("parent.png"), width=8)
        child_path = _write_image(self.p("child.png"), width=9)
        parent = get_or_create_file(parent_path, self.user)
        child = get_or_create_file(child_path, self.user)
        parent.embedded_media.add(child)

        with patch(f"{MODULE}.logger") as logger:
            self.assertIsNone(create_new_image(self.user, child_path))

        self.assertEqual(0, Photo.objects.count())
        logger.warning.assert_called_once()
        self.assertIn("embedded content file found", logger.warning.call_args[0][0])

    # --- metadata (XMP sidecar) branch ----------------------------------

    def test_metadata_file_attaches_to_matching_photo_and_returns_none(self):
        image_path = _write_image(self.p("IMG_100.png"), width=10)
        photo = create_new_image(self.user, image_path)
        self.assertIsNotNone(photo)

        xmp_path = _write_bytes(self.p("IMG_100.xmp"), b"<x:xmpmeta/>")
        result = create_new_image(self.user, xmp_path)

        # The sidecar is attached but the function reports None (no new Photo).
        self.assertIsNone(result)
        photo.refresh_from_db()
        self.assertTrue(photo.files.filter(path=xmp_path).exists())
        self.assertEqual(1, Photo.objects.count())

    def test_metadata_file_without_matching_photo_creates_no_file(self):
        xmp_path = _write_bytes(self.p("orphan.xmp"), b"<x:xmpmeta/>")

        with patch(f"{MODULE}.logger") as logger:
            self.assertIsNone(create_new_image(self.user, xmp_path))

        self.assertEqual(0, Photo.objects.count())
        self.assertFalse(File.objects.filter(path=xmp_path).exists())
        logger.warning.assert_called_once()
        self.assertIn("no photo to metadata file found", logger.warning.call_args[0][0])

    def test_metadata_file_does_not_attach_to_another_users_photo(self):
        other_user = create_test_user()
        image_path = _write_image(self.p("IMG_200.png"), width=11)
        other_photo = create_new_image(other_user, image_path)
        self.assertIsNotNone(other_photo)

        xmp_path = _write_bytes(self.p("IMG_200.xmp"), b"<x:xmpmeta/>")
        with patch(f"{MODULE}.logger") as logger:
            self.assertIsNone(create_new_image(self.user, xmp_path))

        self.assertFalse(other_photo.files.filter(path=xmp_path).exists())
        self.assertIn("no photo to metadata file found", logger.warning.call_args[0][0])

    def test_metadata_file_does_not_attach_to_photo_sharing_a_name_prefix(self):
        """``IMG_1.xmp`` describes ``IMG_1.*``, never ``IMG_10.png``."""
        prefixed = create_new_image(self.user, _write_image(self.p("IMG_10.png"), 12))
        self.assertIsNotNone(prefixed)

        xmp_path = _write_bytes(self.p("IMG_1.xmp"), b"<x:xmpmeta/>")
        with patch(f"{MODULE}.logger") as logger:
            self.assertIsNone(create_new_image(self.user, xmp_path))

        self.assertFalse(prefixed.files.filter(path=xmp_path).exists())
        self.assertIn("no photo to metadata file found", logger.warning.call_args[0][0])

    def test_metadata_file_prefers_exact_stem_over_prefix_match(self):
        create_new_image(self.user, _write_image(self.p("IMG_10.png"), 13))
        exact = create_new_image(self.user, _write_image(self.p("IMG_1.png"), 14))

        xmp_path = _write_bytes(self.p("IMG_1.xmp"), b"<x:xmpmeta/>")
        create_new_image(self.user, xmp_path)

        self.assertEqual(
            [exact.pk],
            list(
                Photo.objects.filter(files__path=xmp_path).values_list("pk", flat=True)
            ),
        )

    def test_extension_qualified_sidecar_attaches_to_its_photo(self):
        """``IMG_300.png.xmp`` is the darktable-style name for ``IMG_300.png``."""
        photo = create_new_image(self.user, _write_image(self.p("IMG_300.png"), 15))

        xmp_path = _write_bytes(self.p("IMG_300.png.xmp"), b"<x:xmpmeta/>")
        self.assertIsNone(create_new_image(self.user, xmp_path))

        self.assertTrue(photo.files.filter(path=xmp_path).exists())

    # --- RAW branch ------------------------------------------------------

    def test_raw_attaches_to_existing_jpeg_photo(self):
        jpeg_path = _write_image(self.p("IMG_200.jpg"), width=11)
        photo = create_new_image(self.user, jpeg_path)
        raw_path = _write_bytes(self.p("IMG_200.CR2"), b"raw-bytes-200")

        result = create_new_image(self.user, raw_path)

        self.assertEqual(photo.pk, result.pk)
        self.assertEqual(1, Photo.objects.count())
        self.assertTrue(result.files.filter(path=raw_path).exists())
        # main_file stays the JPEG - the RAW is only a variant.
        self.assertEqual(jpeg_path, result.main_file.path)
        self.assertEqual(File.RAW_FILE, File.objects.get(path=raw_path).type)

    def test_raw_already_attached_is_not_added_twice(self):
        jpeg_path = _write_image(self.p("IMG_201.jpg"), width=12)
        photo = create_new_image(self.user, jpeg_path)
        raw_path = _write_bytes(self.p("IMG_201.CR2"), b"raw-bytes-201")
        create_new_image(self.user, raw_path)
        count_before = photo.files.count()

        result = create_new_image(self.user, raw_path)

        self.assertEqual(photo.pk, result.pk)
        self.assertEqual(count_before, result.files.count())

    def test_raw_without_matching_jpeg_creates_its_own_photo(self):
        raw_path = _write_bytes(self.p("LONE.CR2"), b"raw-bytes-lone")

        photo = create_new_image(self.user, raw_path)

        self.assertIsNotNone(photo)
        self.assertEqual(calculate_hash(self.user, raw_path), photo.image_hash)
        self.assertEqual(raw_path, photo.main_file.path)
        self.assertFalse(photo.video)

    # --- video / Live Photo branch ---------------------------------------

    def _patch_is_video_by_extension(self):
        def fake_is_video(path):
            return str(path).lower().endswith(".mov")

        p1 = patch("api.photos.media_files.is_video", side_effect=fake_is_video)
        p2 = patch(f"{MODULE}.is_video", side_effect=fake_is_video)
        p1.start()
        p2.start()
        self.addCleanup(p1.stop)
        self.addCleanup(p2.stop)
        moves = patch(f"{MODULE}.moves_with", return_value=True)
        moves.start()
        self.addCleanup(moves.stop)

    @override_settings(FEATURE_VIDEO=True)
    def test_live_photo_video_attaches_to_matching_image_photo(self):
        image_path = _write_image(self.p("IMG_300.jpg"), width=13)
        photo = create_new_image(self.user, image_path)
        photo.video = True  # prove the handler forces this back to False
        photo.save()

        self._patch_is_video_by_extension()
        mov_path = _write_bytes(self.p("IMG_300.mov"), b"mov-bytes-300")

        result = create_new_image(self.user, mov_path)

        self.assertEqual(photo.pk, result.pk)
        self.assertEqual(1, Photo.objects.count())
        self.assertTrue(result.files.filter(path=mov_path).exists())
        self.assertFalse(result.video)
        self.assertEqual(image_path, result.main_file.path)

    @override_settings(FEATURE_VIDEO=True)
    def test_live_photo_video_already_attached_is_not_added_twice(self):
        image_path = _write_image(self.p("IMG_301.jpg"), width=14)
        photo = create_new_image(self.user, image_path)
        self._patch_is_video_by_extension()
        mov_path = _write_bytes(self.p("IMG_301.mov"), b"mov-bytes-301")
        create_new_image(self.user, mov_path)
        count_before = photo.files.count()

        result = create_new_image(self.user, mov_path)

        self.assertEqual(photo.pk, result.pk)
        self.assertEqual(count_before, result.files.count())

    @override_settings(FEATURE_VIDEO=True)
    def test_standalone_video_creates_photo_with_video_flag(self):
        self._patch_is_video_by_extension()
        mov_path = _write_bytes(self.p("CLIP.mov"), b"mov-bytes-standalone")

        photo = create_new_image(self.user, mov_path)

        self.assertIsNotNone(photo)
        self.assertTrue(photo.video)
        self.assertEqual(mov_path, photo.main_file.path)

    @override_settings(FEATURE_VIDEO=False)
    def test_video_is_rejected_when_video_feature_disabled(self):
        self._patch_is_video_by_extension()
        mov_path = _write_bytes(self.p("DISABLED.mov"), b"mov-bytes-disabled")

        self.assertIsNone(create_new_image(self.user, mov_path))
        self.assertEqual(0, Photo.objects.count())

    # --- standard creation ------------------------------------------------

    def test_standard_image_creates_photo_with_hash_and_main_file(self):
        path = _write_image(self.p("plain.png"), width=15)

        photo = create_new_image(self.user, path)

        self.assertIsNotNone(photo)
        self.assertEqual(calculate_hash(self.user, path), photo.image_hash)
        self.assertEqual(self.user, photo.owner)
        self.assertEqual({}, photo.geolocation_json)
        self.assertFalse(photo.video)
        self.assertIsNotNone(photo.added_on)
        self.assertEqual(path, photo.main_file.path)
        self.assertEqual([path], [f.path for f in photo.files.all()])
        self.assertEqual(File.IMAGE, photo.main_file.type)

    def test_rescanning_same_path_returns_the_existing_photo(self):
        """#2257: the Nextcloud scan hands every file to create_new_image on
        every run, so a second call for an indexed path must not build a
        second Photo on the same File."""
        path = _write_image(self.p("dup.png"), width=16)

        first = create_new_image(self.user, path)
        second = create_new_image(self.user, path)

        self.assertEqual(first.pk, second.pk)
        self.assertEqual(1, Photo.objects.count())
        self.assertEqual(1, File.objects.filter(path=path).count())

    def test_another_users_photo_on_the_same_path_is_not_returned(self):
        path = _write_image(self.p("shared.png"), width=18)
        other = create_test_user()
        theirs = create_new_image(other, path)

        mine = create_new_image(self.user, path)

        self.assertNotEqual(theirs.pk, mine.pk)
        self.assertEqual(self.user, mine.owner)

    @override_settings(FEATURE_PROCESS_EMBEDDED_MEDIA=True, FEATURE_VIDEO=True)
    def test_embedded_motion_video_is_extracted_and_linked(self):
        path = _write_image(self.p("motion.png"), width=17)
        em_path = _write_bytes(self.p("motion_embedded.mp4"), b"embedded-video")
        self.mock_has_embedded.return_value = True

        with patch(f"{MODULE}.extract_embedded_motion_video", return_value=em_path):
            photo = create_new_image(self.user, path)

        paths = sorted(f.path for f in photo.files.all())
        self.assertEqual(sorted([path, em_path]), paths)
        self.assertEqual(path, photo.main_file.path)
        self.assertTrue(photo.main_file.embedded_media.filter(path=em_path).exists())

    @override_settings(FEATURE_PROCESS_EMBEDDED_MEDIA=True, FEATURE_VIDEO=True)
    def test_embedded_motion_video_extraction_failure_is_tolerated(self):
        path = _write_image(self.p("motion2.png"), width=18)
        self.mock_has_embedded.return_value = True

        with patch(f"{MODULE}.extract_embedded_motion_video", return_value=None):
            photo = create_new_image(self.user, path)

        self.assertEqual([path], [f.path for f in photo.files.all()])
        self.assertEqual(0, photo.main_file.embedded_media.count())

    @override_settings(FEATURE_PROCESS_EMBEDDED_MEDIA=False, FEATURE_VIDEO=True)
    def test_embedded_motion_video_skipped_when_feature_disabled(self):
        path = _write_image(self.p("motion3.png"), width=19)
        self.mock_has_embedded.return_value = True

        with patch(f"{MODULE}.extract_embedded_motion_video") as extract:
            photo = create_new_image(self.user, path)

        extract.assert_not_called()
        self.assertEqual([path], [f.path for f in photo.files.all()])


class HandleFileGroupTests(FileHandlerTestBase):
    def setUp(self):
        super().setUp()
        self.job_id = "u4-job"
        patcher = patch(f"{MODULE}._process_photo")
        self.mock_process = patcher.start()
        self.addCleanup(patcher.stop)

    def test_groups_jpeg_and_raw_into_single_photo_and_processes_main_file(self):
        jpeg_path = _write_image(self.p("G_1.jpg"), width=20)
        raw_path = _write_bytes(self.p("G_1.CR2"), b"raw-bytes-g1")

        handle_file_group(self.user, [raw_path, jpeg_path], self.job_id)

        self.assertEqual(1, Photo.objects.count())
        photo = Photo.objects.first()
        self.assertEqual(jpeg_path, photo.main_file.path)
        self.assertEqual(
            sorted([jpeg_path, raw_path]), sorted(f.path for f in photo.files.all())
        )
        self.mock_process.assert_called_once()
        args = self.mock_process.call_args[0]
        self.assertEqual(photo.pk, args[0].pk)
        self.assertEqual(jpeg_path, args[1])
        self.assertEqual(self.job_id, args[2])

    def test_single_image_group_creates_photo(self):
        path = _write_image(self.p("G_2.png"), width=21)

        handle_file_group(self.user, [path], self.job_id)

        self.assertEqual(1, Photo.objects.count())
        self.assertEqual(path, Photo.objects.first().main_file.path)
        self.mock_process.assert_called_once()

    def _assert_ignored(self, path):
        job = create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=1,
        )

        with patch(f"{MODULE}.logger") as logger:
            handle_file_group(self.user, [path], self.job_id)

        self.assertEqual(0, Photo.objects.count())
        self.assertFalse(File.objects.filter(path=path).exists())
        self.mock_process.assert_not_called()
        logger.warning.assert_not_called()
        self.assertIn("ignoring non-media files", logger.info.call_args[0][0])
        job.refresh_from_db()
        # Counted as processed, so the job still reaches its target.
        self.assertEqual(1, job.progress_current)
        self.assertTrue(job.finished)
        self.assertFalse(job.failed)
        self.assertNotIn("error_count", job.result or {})
        self.assertNotIn("errors", job.result or {})

    def test_rawtherapee_sidecar_group_is_ignored_not_failed(self):
        self._assert_ignored(_write_bytes(self.p("IMG_3398.CR2.pp3"), PP3_SIDECAR))

    def test_text_file_group_is_ignored_not_failed(self):
        self._assert_ignored(_write_bytes(self.p("garbage.txt"), b"nope"))

    def test_notes_starting_with_numbers_are_ignored_not_failed(self):
        """#2913: libvips reads a text file whose first line is two numbers as
        a matrix image, so film-roll notes beside the scans failed the scan."""
        notes = b"13 20\nKodak Gold 200, shot at the lake\n"
        self._assert_ignored(_write_bytes(self.p("030887 (13-20).txt"), notes))

    def test_csv_file_group_is_ignored_not_failed(self):
        # libvips' CSV loader opens any .csv as an image.
        self._assert_ignored(_write_bytes(self.p("exposures.csv"), b"1,2,3\n4,5,6\n"))

    def test_corrupt_jpeg_group_is_still_an_error(self):
        bad_path = _write_bytes(self.p("broken.jpg"), b"not really a jpeg")
        create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=2,
        )

        with patch(f"{MODULE}.logger") as logger:
            handle_file_group(self.user, [bad_path], self.job_id)

        self.assertEqual(0, Photo.objects.count())
        self.mock_process.assert_not_called()
        args = logger.warning.call_args.args
        self.assertIn("No valid files in group", args[0] % args[1:])
        job = LongRunningJob.objects.get(job_id=self.job_id)
        self.assertEqual(1, (job.result or {}).get("error_count"))
        self.assertIn("broken.jpg", job.result["errors"][0])

    def test_extensionless_file_with_jpeg_magic_is_still_media(self):
        bad_path = _write_bytes(self.p("IMG_0001"), CORRUPT_JPEG)
        create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=2,
        )

        handle_file_group(self.user, [bad_path], self.job_id)

        job = LongRunningJob.objects.get(job_id=self.job_id)
        self.assertEqual(1, (job.result or {}).get("error_count"))

    def test_unloadable_photo_in_a_group_with_a_sidecar_is_still_an_error(self):
        """A non-media file in the group does not hide the photo's error."""
        notes_path = _write_bytes(self.p("IMG_2.txt"), b"notes")
        bad_path = _write_bytes(self.p("IMG_2.jpg"), b"truncated")
        create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=2,
        )

        handle_file_group(self.user, [notes_path, bad_path], self.job_id)

        job = LongRunningJob.objects.get(job_id=self.job_id)
        self.assertEqual(1, (job.result or {}).get("error_count"))

    def test_many_sidecar_groups_do_not_fail_the_job(self):
        """The reported scan: 205 .pp3 groups failed a job whose photos all
        imported. More ignored groups than FAILURE_ERROR_FLOOR must not."""
        sidecars = [
            _write_bytes(self.p(f"IMG_{n}.CR2.pp3"), PP3_SIDECAR) for n in range(12)
        ]
        image_path = _write_image(self.p("IMG_99.png"), width=30)
        job = create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=len(sidecars) + 1,
        )

        for path in sidecars:
            handle_file_group(self.user, [path], self.job_id)
        handle_file_group(self.user, [image_path], self.job_id)

        job.refresh_from_db()
        self.assertEqual(len(sidecars) + 1, job.progress_current)
        self.assertTrue(job.finished)
        self.assertFalse(job.failed)
        self.assertNotIn("error_count", job.result or {})
        self.assertEqual(1, Photo.objects.count())

    def test_many_corrupt_jpeg_groups_still_fail_the_job(self):
        broken = [_write_bytes(self.p(f"BAD_{n}.jpg"), b"truncated") for n in range(12)]
        job = create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=len(broken),
        )

        for path in broken:
            handle_file_group(self.user, [path], self.job_id)

        job.refresh_from_db()
        self.assertTrue(job.failed)
        self.assertEqual(len(broken), job.result["error_count"])

    def test_metadata_only_group_creates_no_photo(self):
        xmp_path = _write_bytes(self.p("only.xmp"), b"<x:xmpmeta/>")
        create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=2,
        )

        with patch(f"{MODULE}.logger") as logger:
            handle_file_group(self.user, [xmp_path], self.job_id)

        self.assertEqual(0, Photo.objects.count())
        self.mock_process.assert_not_called()
        warnings = [c.args[0] % c.args[1:] for c in logger.warning.call_args_list]
        self.assertTrue(any("Could not create photo for files" in w for w in warnings))
        job = LongRunningJob.objects.get(job_id=self.job_id)
        self.assertEqual(1, (job.result or {}).get("error_count"))
        # The File record for the sidecar IS created even though no Photo is.
        self.assertTrue(File.objects.filter(path=xmp_path).exists())

    def test_group_sidecar_is_attached_to_the_new_photo(self):
        image_path = _write_image(self.p("S_1.png"), width=23)
        xmp_path = _write_bytes(self.p("S_1.xmp"), b"<x:xmpmeta>s1</x:xmpmeta>")
        create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=1,
        )

        handle_file_group(self.user, [image_path, xmp_path], self.job_id)

        photo = Photo.objects.get()
        self.assertEqual(image_path, photo.main_file.path)
        self.assertTrue(photo.files.filter(path=xmp_path).exists())

    def test_byte_identical_sidecars_do_not_merge_their_photos(self):
        """Sidecar Files are keyed by content hash, so identical XMPs share one
        row; that shared row must not make the second image join the first
        image's Photo."""
        first = _write_image(self.p("S_2.png"), width=24)
        second = _write_image(self.p("S_3.png"), width=25)
        _write_bytes(self.p("S_2.xmp"), b"<x:xmpmeta/>")
        _write_bytes(self.p("S_3.xmp"), b"<x:xmpmeta/>")
        create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=2,
        )

        handle_file_group(self.user, [first, self.p("S_2.xmp")], self.job_id)
        handle_file_group(self.user, [second, self.p("S_3.xmp")], self.job_id)

        self.assertEqual(
            {first, second},
            set(Photo.objects.values_list("main_file__path", flat=True)),
        )

    def test_photo_without_main_file_is_not_processed(self):
        path = _write_image(self.p("G_3.png"), width=22)
        fake_photo = MagicMock()
        fake_photo.main_file = None

        with patch(f"{MODULE}.group_files_into_photo", return_value=fake_photo):
            handle_file_group(self.user, [path], self.job_id)

        self.mock_process.assert_not_called()

    def test_exception_is_swallowed_and_logged(self):
        path = _write_image(self.p("G_4.png"), width=23)

        with (
            patch(f"{MODULE}.group_files_into_photo", side_effect=RuntimeError("boom")),
            patch(f"{MODULE}.logger") as logger,
        ):
            handle_file_group(self.user, [path], self.job_id)  # must not raise

        logger.exception.assert_called_once()
        args = logger.exception.call_args.args
        self.assertIn("could not process file group", args[0] % args[1:])
        self.assertIn("boom", args[0] % args[1:])

    def test_scan_counter_is_incremented_on_success(self):
        job = create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=2,
        )
        path = _write_image(self.p("G_5.png"), width=24)

        handle_file_group(self.user, [path], self.job_id)

        job.refresh_from_db()
        self.assertEqual(1, job.progress_current)
        self.assertFalse(job.finished)

    def test_scan_counter_is_incremented_even_when_processing_raises(self):
        job = create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=2,
        )
        path = _write_image(self.p("G_6.png"), width=25)
        self.mock_process.side_effect = RuntimeError("boom")

        handle_file_group(self.user, [path], self.job_id)

        job.refresh_from_db()
        self.assertEqual(1, job.progress_current)
        # The error is recorded on the job result, but one failure is below
        # FAILURE_ERROR_FLOOR so the sticky failed flag stays off.
        self.assertFalse(job.failed)
        self.assertEqual(1, (job.result or {}).get("error_count"))

    def test_scan_counter_is_incremented_when_group_has_no_valid_files(self):
        job = create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=2,
        )
        bad_path = _write_bytes(self.p("garbage2.txt"), b"nope")

        handle_file_group(self.user, [bad_path], self.job_id)

        job.refresh_from_db()
        self.assertEqual(1, job.progress_current)

    def test_empty_path_list_is_a_no_op_but_still_counts(self):
        job = create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_current=0,
            progress_target=1,
        )

        handle_file_group(self.user, [], self.job_id)

        self.assertEqual(0, Photo.objects.count())
        self.mock_process.assert_not_called()
        job.refresh_from_db()
        self.assertEqual(1, job.progress_current)

    def test_rerunning_group_reuses_existing_photo(self):
        jpeg_path = _write_image(self.p("G_7.jpg"), width=26)
        raw_path = _write_bytes(self.p("G_7.CR2"), b"raw-bytes-g7")

        handle_file_group(self.user, [jpeg_path], self.job_id)
        handle_file_group(self.user, [jpeg_path, raw_path], self.job_id)

        self.assertEqual(1, Photo.objects.count())
        photo = Photo.objects.first()
        self.assertEqual(
            sorted([jpeg_path, raw_path]), sorted(f.path for f in photo.files.all())
        )
        self.assertEqual(jpeg_path, photo.main_file.path)

    def test_main_file_is_upgraded_when_higher_priority_file_appears(self):
        raw_path = _write_bytes(self.p("G_8.CR2"), b"raw-bytes-g8")
        jpeg_path = _write_image(self.p("G_8.jpg"), width=27)

        handle_file_group(self.user, [raw_path], self.job_id)
        photo = Photo.objects.get()
        self.assertEqual(raw_path, photo.main_file.path)

        handle_file_group(self.user, [raw_path, jpeg_path], self.job_id)

        self.assertEqual(1, Photo.objects.count())
        photo.refresh_from_db()
        self.assertEqual(jpeg_path, photo.main_file.path)


class LooksLikeMediaTests(FileHandlerTestBase):
    """The rule deciding whether an unloadable file is a failure or ignored."""

    def test_known_extensions_count_whatever_the_content(self):
        for name in (
            "a.jpg",
            "b.JPEG",
            "c.heic",
            "d.jxl",
            "e.mp4",
            "f.MOV",
            "g.mts",
            "h.CR2",
            "i.nef",
            "j.xmp",
        ):
            with self.subTest(name=name):
                path = _write_bytes(self.p(name), b"garbage")
                self.assertTrue(looks_like_media(path))

    def test_sniffed_image_or_video_without_known_extension_counts(self):
        jpeg = _write_bytes(self.p("photo"), CORRUPT_JPEG)
        # AVCHD M2TS: a 4-byte timestamp, then the 0x47 sync byte.
        packet = b"\x00" * 4 + b"\x47" + b"\x00" * 187
        m2ts = _write_bytes(self.p("clip.bin"), packet * 3)
        self.assertTrue(looks_like_media(jpeg))
        self.assertFalse(looks_like_media(_write_bytes(self.p("x.bin"), b"\x00" * 600)))
        self.assertTrue(looks_like_media(m2ts))

    def test_stray_library_files_do_not_count(self):
        for name, payload in (
            ("IMG_3398.CR2.pp3", PP3_SIDECAR),
            ("IMG_0001.AAE", b'<?xml version="1.0"?><plist/>'),
            ("IMG_0001.jpg.json", b'{"title": "IMG_0001.jpg"}'),
            ("notes.txt", b"hello"),
            ("Thumbs.db", b"\x00" * 64),
            ("archive.zip", b"PK\x03\x04" + b"\x00" * 60),
            ("empty", b""),
        ):
            with self.subTest(name=name):
                self.assertFalse(looks_like_media(_write_bytes(self.p(name), payload)))

    def test_missing_file_with_unknown_extension_does_not_count(self):
        self.assertFalse(looks_like_media(self.p("gone.pp3")))


class ModuleContractTests(TestCase):
    """Sanity checks a refactor must keep true."""

    def test_public_names_exist(self):
        for name in (
            "create_file_record",
            "group_files_into_photo",
            "create_new_image",
            "handle_new_image",
            "handle_file_group",
        ):
            self.assertTrue(hasattr(file_handlers, name), name)
