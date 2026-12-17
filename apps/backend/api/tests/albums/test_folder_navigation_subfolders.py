"""Characterization tests for api/views/album_folder.py (CRAP unit 31).

Pins the CURRENT behavior of ``FolderNavigationViewSet.subfolders``:
the default-path resolution, the admin / regular-user permission branches,
the path validation branches, folder scanning + sorting + photo-count
filtering, the pagination arithmetic and the catch-all error handler.

Everything runs against real temp directories on disk (cheap: only empty
dirs and tiny files are created).  No ML, no network, no exiftool.
"""

import os
import shutil
import tempfile
from datetime import timedelta
from unittest import mock

from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import File
from api.tests.utils import (
    api_error,
    create_test_file,
    create_test_photo,
    create_test_user,
)

URL = "/api/folders/subfolders/"


def _mkdirs(root, *names):
    for name in names:
        os.makedirs(os.path.join(root, name), exist_ok=True)


class SubfoldersTestBase(TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="lp-crap-u31-")
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.settings_ctx = override_settings(DATA_ROOT=self.root)
        self.settings_ctx.enable()
        self.addCleanup(self.settings_ctx.disable)

    def client_for(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def add_photo_in(self, owner, folder_path, filename="pic.jpg"):
        """Attach a Photo owned by ``owner`` with a File under ``folder_path``."""
        photo = create_test_photo(owner=owner)
        file = create_test_file(
            os.path.join(folder_path, filename), owner, file_type=File.IMAGE
        )
        photo.files.add(file)
        return photo


class SubfoldersAuthTests(SubfoldersTestBase):
    def test_anonymous_is_rejected(self):
        resp = APIClient().get(URL)
        self.assertIn(resp.status_code, (401, 403))

    def test_regular_user_without_scan_directory_gets_empty_listing(self):
        # A user who only sees shared albums has no folders: the album hub and
        # the Folders page asked on every visit and logged a 403 each time.
        user = create_test_user()  # scan_directory defaults to ""
        resp = self.client_for(user).get(URL)
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["results"], [])
        self.assertIsNone(body["current_path"])
        self.assertIsNone(body["parent_path"])
        self.assertEqual(body["count"], 0)
        self.assertIsNone(body["next"])

    def test_regular_user_without_scan_directory_rejected_even_with_path(self):
        # An explicit (valid) path does not help a user with no scan directory.
        user = create_test_user()
        resp = self.client_for(user).get(URL, {"path": self.root})
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(
            api_error(resp)["message"], "User scan directory not configured"
        )


class SubfoldersPathValidationTests(SubfoldersTestBase):
    def test_missing_path_returns_400(self):
        admin = create_test_user(is_admin=True)
        missing = os.path.join(self.root, "nope")
        resp = self.client_for(admin).get(URL, {"path": missing})
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(api_error(resp)["message"], "Path does not exist")

    def test_file_path_returns_400(self):
        admin = create_test_user(is_admin=True)
        file_path = os.path.join(self.root, "a-file.txt")
        with open(file_path, "w") as fh:
            fh.write("x")
        resp = self.client_for(admin).get(URL, {"path": file_path})
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(api_error(resp)["message"], "Path is not a directory")

    def test_admin_outside_data_root_returns_403(self):
        admin = create_test_user(is_admin=True)
        outside = tempfile.mkdtemp(prefix="lp-crap-u31-outside-")
        self.addCleanup(shutil.rmtree, outside, ignore_errors=True)
        resp = self.client_for(admin).get(URL, {"path": outside})
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(api_error(resp)["message"], "Access denied")

    def test_user_outside_scan_directory_returns_403(self):
        scan_dir = os.path.join(self.root, "scan")
        other = os.path.join(self.root, "other")
        _mkdirs(self.root, "scan", "other")
        user = create_test_user(scan_directory=scan_dir)
        resp = self.client_for(user).get(URL, {"path": other})
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(
            api_error(resp)["message"],
            "Access denied - can only access folders within your scan directory",
        )

    def test_user_with_nonexistent_scan_directory_returns_403(self):
        # ``path`` exists so validation gets as far as the scan-directory check.
        user = create_test_user(scan_directory=os.path.join(self.root, "gone"))
        resp = self.client_for(user).get(URL, {"path": self.root})
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(api_error(resp)["message"], "Scan directory does not exist")

    def test_sibling_sharing_the_scan_directory_prefix_is_refused(self):
        """The guard compares path components, not strings: a sibling whose
        name merely *starts with* the scan directory name is outside it."""
        _mkdirs(self.root, "scan", "scan-evil")
        user = create_test_user(scan_directory=os.path.join(self.root, "scan"))
        resp = self.client_for(user).get(
            URL, {"path": os.path.join(self.root, "scan-evil")}
        )
        self.assertEqual(resp.status_code, 403)

    def test_dot_dot_out_of_the_scan_directory_is_refused(self):
        _mkdirs(self.root, "scan", "other")
        scan_dir = os.path.join(self.root, "scan")
        user = create_test_user(scan_directory=scan_dir)
        resp = self.client_for(user).get(
            URL, {"path": os.path.join(scan_dir, "..", "other")}
        )
        self.assertEqual(resp.status_code, 403)

    def test_subfolder_and_scan_directory_itself_are_still_allowed(self):
        _mkdirs(self.root, os.path.join("scan", "inner"))
        scan_dir = os.path.join(self.root, "scan")
        user = create_test_user(scan_directory=scan_dir)
        client = self.client_for(user)
        self.assertEqual(client.get(URL, {"path": scan_dir}).status_code, 200)
        self.assertEqual(
            client.get(URL, {"path": os.path.join(scan_dir, "inner")}).status_code,
            200,
        )

    def test_scan_directory_at_the_filesystem_root_admits_its_subfolders(self):
        # "/" (or a drive root such as D:\ in the Windows standalone build)
        # already ends in a separator; it must not become "//" and refuse
        # every child.
        fs_root = os.path.splitdrive(self.root)[0] + os.sep
        user = create_test_user(scan_directory=fs_root)
        resp = self.client_for(user).get(URL, {"path": self.root})
        self.assertEqual(resp.status_code, 200)

    def test_data_root_at_the_filesystem_root_admits_admin_subfolders(self):
        fs_root = os.path.splitdrive(self.root)[0] + os.sep
        admin = create_test_user(is_admin=True)
        with override_settings(DATA_ROOT=fs_root):
            resp = self.client_for(admin).get(URL, {"path": self.root})
        self.assertEqual(resp.status_code, 200)

    def test_admin_sibling_sharing_the_data_root_prefix_is_refused(self):
        sibling = self.root + "-evil"
        os.makedirs(sibling)
        self.addCleanup(shutil.rmtree, sibling, ignore_errors=True)
        admin = create_test_user(is_admin=True)
        resp = self.client_for(admin).get(URL, {"path": sibling})
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(api_error(resp)["message"], "Access denied")


class SubfoldersListingTests(SubfoldersTestBase):
    def test_empty_directory_response_shape(self):
        admin = create_test_user(is_admin=True)
        resp = self.client_for(admin).get(URL)
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(
            resp.json(),
            {
                # The shared page envelope (api/drf/pagination.py, #2327)
                "count": 0,
                "next": None,
                "previous": None,
                "results": [],
                "page": 1,
                "page_size": 100,
                "num_pages": 1,
                "current_path": self.root,
                "parent_path": None,  # base_path == DATA_ROOT
            },
        )

    def test_empty_directory_below_data_root_has_parent_path(self):
        admin = create_test_user(is_admin=True)
        _mkdirs(self.root, "sub")
        sub = os.path.join(self.root, "sub")
        resp = self.client_for(admin).get(URL, {"path": sub})
        body = resp.json()
        self.assertEqual(body["parent_path"], self.root)
        self.assertEqual(body["page"], 1)
        self.assertIsNone(body["previous"])
        self.assertIsNone(body["next"])

    def test_only_folders_with_photos_are_listed_and_sorted(self):
        admin = create_test_user(is_admin=True)
        _mkdirs(self.root, "Beta", "alpha", "Gamma", "empty")
        for name in ("Beta", "alpha", "Gamma"):
            self.add_photo_in(admin, os.path.join(self.root, name))

        resp = self.client_for(admin).get(URL)
        body = resp.json()
        self.assertEqual(
            [f["name"] for f in body["results"]], ["alpha", "Beta", "Gamma"]
        )
        # "empty" is scanned (counted in total_folders) but filtered out of the
        # subfolders list because its photo_count is 0.
        self.assertEqual(body["count"], 4)
        self.assertEqual(body["num_pages"], 1)
        entry = body["results"][0]
        self.assertEqual(
            sorted(entry.keys()),
            ["cover_photo", "modified", "name", "path", "photo_count"],
        )
        self.assertEqual(entry["path"], os.path.join(self.root, "alpha"))
        self.assertEqual(entry["photo_count"], 1)
        self.assertIsInstance(entry["modified"], float)

    def test_hidden_and_trashed_photos_are_not_counted(self):
        admin = create_test_user(is_admin=True)
        _mkdirs(self.root, "a", "b")
        self.add_photo_in(admin, os.path.join(self.root, "a"))
        trashed = self.add_photo_in(admin, os.path.join(self.root, "a"), "t.jpg")
        trashed.in_trashcan = True
        trashed.save(update_fields=["in_trashcan"])
        hidden = self.add_photo_in(admin, os.path.join(self.root, "b"))
        hidden.hidden = True
        hidden.save(update_fields=["hidden"])

        body = self.client_for(admin).get(URL).json()
        self.assertEqual(
            [(f["name"], f["photo_count"]) for f in body["results"]], [("a", 1)]
        )
        self.assertEqual(body["count"], 2)

    def test_hidden_folders_and_files_are_ignored(self):
        admin = create_test_user(is_admin=True)
        _mkdirs(self.root, ".hidden", "visible")
        self.add_photo_in(admin, os.path.join(self.root, ".hidden"))
        self.add_photo_in(admin, os.path.join(self.root, "visible"))
        with open(os.path.join(self.root, "loose.jpg"), "w") as fh:
            fh.write("x")

        body = self.client_for(admin).get(URL).json()
        self.assertEqual([f["name"] for f in body["results"]], ["visible"])
        self.assertEqual(body["count"], 1)

    def test_photos_of_other_users_are_not_counted(self):
        admin = create_test_user(is_admin=True)
        stranger = create_test_user()
        _mkdirs(self.root, "shared")
        self.add_photo_in(stranger, os.path.join(self.root, "shared"))

        body = self.client_for(admin).get(URL).json()
        self.assertEqual(body["results"], [])
        self.assertEqual(body["count"], 1)

    def test_multiple_files_in_one_folder_count_photos_distinctly(self):
        admin = create_test_user(is_admin=True)
        _mkdirs(self.root, "trip")
        folder = os.path.join(self.root, "trip")
        photo = self.add_photo_in(admin, folder, "a.jpg")
        # A second file of the SAME photo must not inflate the count
        # (the aggregate is distinct on the photo pk).
        photo.files.add(
            create_test_file(
                os.path.join(folder, "a.xmp"), admin, file_type=File.METADATA_FILE
            )
        )
        self.add_photo_in(admin, folder, "b.jpg")

        body = self.client_for(admin).get(URL).json()
        self.assertEqual(body["results"][0]["photo_count"], 2)

    def test_regular_user_at_scan_directory_root_has_no_parent(self):
        scan_dir = os.path.join(self.root, "scan")
        _mkdirs(self.root, "scan")
        _mkdirs(scan_dir, "holiday")
        user = create_test_user(scan_directory=scan_dir)
        self.add_photo_in(user, os.path.join(scan_dir, "holiday"))

        body = self.client_for(user).get(URL).json()
        self.assertEqual(body["current_path"], scan_dir)
        self.assertIsNone(body["parent_path"])
        self.assertEqual([f["name"] for f in body["results"]], ["holiday"])

    def test_regular_user_below_scan_directory_has_parent(self):
        scan_dir = os.path.join(self.root, "scan")
        _mkdirs(self.root, "scan")
        _mkdirs(scan_dir, "holiday")
        user = create_test_user(scan_directory=scan_dir)
        body = (
            self.client_for(user)
            .get(URL, {"path": os.path.join(scan_dir, "holiday")})
            .json()
        )
        self.assertEqual(body["parent_path"], scan_dir)


class SubfoldersPaginationTests(SubfoldersTestBase):
    def _make_folders(self, count):
        names = [f"f{i:03d}" for i in range(count)]
        _mkdirs(self.root, *names)
        return names

    def test_non_numeric_page_is_a_400(self):
        admin = create_test_user(is_admin=True)
        response = self.client_for(admin).get(URL, {"page": "abc"})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["errors"][0]["field"], "page")

    def test_page_zero_and_negative_clamp_to_one(self):
        admin = create_test_user(is_admin=True)
        for value in ("0", "-5"):
            body = self.client_for(admin).get(URL, {"page": value}).json()
            self.assertEqual(body["page"], 1)

    def test_page_size_defaults_to_100_and_slices_entries(self):
        admin = create_test_user(is_admin=True)
        names = self._make_folders(101)
        for name in names:
            self.add_photo_in(admin, os.path.join(self.root, name))

        page1 = self.client_for(admin).get(URL).json()
        self.assertEqual(len(page1["results"]), 100)
        self.assertEqual(page1["results"][0]["name"], "f000")
        self.assertEqual(page1["count"], 101)
        self.assertEqual(page1["num_pages"], 2)
        self.assertIsNone(page1["previous"])
        self.assertIn("page=2", page1["next"])

        page2 = self.client_for(admin).get(URL, {"page": 2}).json()
        self.assertEqual([f["name"] for f in page2["results"]], ["f100"])
        self.assertIsNotNone(page2["previous"])
        self.assertIsNone(page2["next"])

    def test_page_size_is_read_like_every_list(self):
        admin = create_test_user(is_admin=True)
        for name in self._make_folders(3):
            self.add_photo_in(admin, os.path.join(self.root, name))

        body = self.client_for(admin).get(URL, {"page_size": 2, "page": 2}).json()

        self.assertEqual([f["name"] for f in body["results"]], ["f002"])
        self.assertEqual((body["count"], body["num_pages"]), (3, 2))

    def test_page_beyond_last_is_a_404(self):
        """As on every paginated list; a client following ``next`` never asks."""
        admin = create_test_user(is_admin=True)
        self._make_folders(2)
        response = self.client_for(admin).get(URL, {"page": 9})
        self.assertEqual(response.status_code, 404)


class SubfoldersSiblingPrefixTests(SubfoldersTestBase):
    """Regression tests for #2065.

    A folder's photo count was built from ``path__startswith=<folder>``, which
    also matches a sibling whose name merely starts with it, so ``test`` was
    credited with everything under ``test2`` as well.
    """

    def test_sibling_with_shared_prefix_is_not_counted(self):
        admin = create_test_user(is_admin=True)
        _mkdirs(self.root, "test", "test2", "Karneval")
        for i in range(3):
            self.add_photo_in(admin, os.path.join(self.root, "test"), f"a{i}.jpg")
        for i in range(2):
            self.add_photo_in(admin, os.path.join(self.root, "test2"), f"b{i}.jpg")
        self.add_photo_in(admin, os.path.join(self.root, "Karneval"), "c.jpg")

        body = self.client_for(admin).get(URL).json()
        counts = {f["name"]: f["photo_count"] for f in body["results"]}

        self.assertEqual(counts, {"test": 3, "test2": 2, "Karneval": 1})

    def test_nested_photos_still_counted(self):
        """The prefix must still match photos in deeper subdirectories."""
        admin = create_test_user(is_admin=True)
        _mkdirs(self.root, os.path.join("test", "inner"), "test2")
        self.add_photo_in(admin, os.path.join(self.root, "test"), "top.jpg")
        self.add_photo_in(admin, os.path.join(self.root, "test", "inner"), "deep.jpg")
        self.add_photo_in(admin, os.path.join(self.root, "test2"), "other.jpg")

        body = self.client_for(admin).get(URL).json()
        counts = {f["name"]: f["photo_count"] for f in body["results"]}

        self.assertEqual(counts["test"], 2)
        self.assertEqual(counts["test2"], 1)

    def test_prefix_helper_uses_the_separator_of_the_stored_path(self):
        from api.photos.paths import folder_path_prefixes

        # POSIX paths, as a Linux scan records them.
        self.assertEqual(folder_path_prefixes("/photos/test"), ("/photos/test/",))
        self.assertEqual(folder_path_prefixes("/photos/test/"), ("/photos/test/",))
        # A backslash inside a POSIX file name is not a separator.
        odd = r"/photos/we\ird"
        self.assertEqual(folder_path_prefixes(odd), (odd + "/",))
        # Windows paths, as a Windows scan records them. A child can follow
        # either separator, so both are matched.
        win = r"C:\photos\test"
        win_both = (win + "\\", win + "/", "C:/photos/test\\", "C:/photos/test/")
        self.assertEqual(folder_path_prefixes(win), win_both)
        self.assertEqual(folder_path_prefixes(win + "\\"), win_both)
        # A root configured with forward slashes, joined by os.path.join (#2066).
        mixed = r"C:/data\test"
        self.assertEqual(
            folder_path_prefixes(mixed),
            (
                mixed + "\\",
                mixed + "/",
                "C:\\data\\test\\",
                "C:\\data\\test/",
                "C:/data/test\\",
                "C:/data/test/",
            ),
        )
        self.assertEqual(
            folder_path_prefixes("C:/data/test"),
            ("C:/data/test\\", "C:/data/test/", "C:\\data\\test\\", "C:\\data\\test/"),
        )
        # UNC shares are Windows paths too.
        unc = r"\\nas\photos"
        self.assertEqual(
            folder_path_prefixes(unc),
            (unc + "\\", unc + "/", "//nas/photos\\", "//nas/photos/"),
        )

    def test_windows_paths_with_mixed_separators_are_counted(self):
        r"""``C:/data\test`` must count its own files and not ``test2``'s (#2066).

        The rows are written directly, because the endpoint builds its folder
        paths with the separator of the host running the tests.
        """
        from api.models import Photo
        from api.photos.paths import folder_path_q

        admin = create_test_user(is_admin=True)
        for path in (
            r"C:/data\test\a.jpg",
            r"C:/data\test\inner\b.jpg",
            r"C:/data\test/c.jpg",
            r"C:/data\test2\d.jpg",
        ):
            photo = create_test_photo(owner=admin)
            photo.files.add(create_test_file(path, admin, file_type=File.IMAGE))

        def count(folder):
            return (
                Photo.objects.filter(folder_path_q("files__path", folder))
                .distinct()
                .count()
            )

        self.assertEqual(count(r"C:/data\test"), 3)
        self.assertEqual(count("C:/data\\test\\"), 3)
        self.assertEqual(count(r"C:/data\test2"), 1)
        self.assertEqual(count("C:/data"), 4)

    def test_a_root_spelled_with_the_other_separator_counts_its_files(self):
        from api.models import Photo
        from api.photos.paths import folder_path_q

        admin = create_test_user(is_admin=True)
        for path in (r"C:\data\test\a.jpg", r"C:\data\test\inner\b.jpg"):
            photo = create_test_photo(owner=admin)
            photo.files.add(create_test_file(path, admin, file_type=File.IMAGE))

        def count(folder):
            return (
                Photo.objects.filter(folder_path_q("files__path", folder))
                .distinct()
                .count()
            )

        self.assertEqual(count(r"C:/data\test"), 2)
        self.assertEqual(count("C:/data/test/inner"), 1)
        self.assertEqual(count("C:/data/test2"), 0)


class SubfolderCoverTests(SubfoldersTestBase):
    """Each folder's newest visible photo of the caller is its cover (#2233)."""

    def setUp(self):
        super().setUp()
        self.admin = create_test_user(is_admin=True)
        self.now = timezone.now()

    def photo_in(self, name, hours_ago, filename="pic.jpg", owner=None, **fields):
        folder = os.path.join(self.root, name)
        os.makedirs(folder, exist_ok=True)
        photo = self.add_photo_in(owner or self.admin, folder, filename)
        photo.exif_timestamp = (
            None if hours_ago is None else self.now - timedelta(hours=hours_ago)
        )
        for field, value in fields.items():
            setattr(photo, field, value)
        photo.save()
        return photo

    def covers(self):
        body = self.client_for(self.admin).get(URL).json()
        return {f["name"]: f["cover_photo"] for f in body["results"]}

    def test_the_newest_photo_in_or_below_the_folder_is_the_cover(self):
        self.photo_in("trip", 5, "old.jpg")
        newest = self.photo_in(os.path.join("trip", "day2"), 1, "new.jpg", video=True)

        self.assertEqual(
            self.covers()["trip"], {"image_hash": newest.image_hash, "video": True}
        )

    def test_a_photo_without_a_date_is_the_cover_only_without_dated_ones(self):
        self.photo_in("mixed", None, "undated.jpg")
        dated = self.photo_in("mixed", 100, "dated.jpg")
        undated_only = self.photo_in("undated", None, "x.jpg")

        covers = self.covers()
        self.assertEqual(covers["mixed"]["image_hash"], dated.image_hash)
        self.assertEqual(covers["undated"]["image_hash"], undated_only.image_hash)

    def test_hidden_trashed_and_other_users_photos_are_never_the_cover(self):
        stranger = create_test_user()
        kept = self.photo_in("trip", 10, "kept.jpg")
        self.photo_in("trip", 1, "hidden.jpg", hidden=True)
        self.photo_in("trip", 2, "trashed.jpg", in_trashcan=True)
        self.photo_in("trip", 0, "theirs.jpg", owner=stranger)

        self.assertEqual(self.covers()["trip"]["image_hash"], kept.image_hash)

    def test_a_sibling_sharing_the_names_start_does_not_lend_its_cover(self):
        own = self.photo_in("test", 10, "a.jpg")
        sibling = self.photo_in("test2", 1, "b.jpg")

        covers = self.covers()
        self.assertEqual(covers["test"]["image_hash"], own.image_hash)
        self.assertEqual(covers["test2"]["image_hash"], sibling.image_hash)

    def test_covers_cost_one_query_for_any_number_of_folders(self):
        def count():
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(self.client_for(self.admin).get(URL).status_code, 200)
            return len(ctx.captured_queries)

        for idx in range(2):
            self.photo_in(f"f{idx}", idx)
        count()
        small = count()
        for idx in range(2, 8):
            self.photo_in(f"f{idx}", idx)
        large = count()

        self.assertEqual(len(self.covers()), 8)
        self.assertEqual(small, large)


class SubfoldersErrorHandlingTests(SubfoldersTestBase):
    def test_scandir_failure_returns_500(self):
        admin = create_test_user(is_admin=True)
        with _patch_scandir_to_raise():
            resp = self.client_for(admin).get(URL)
        self.assertEqual(resp.status_code, 500)
        self.assertEqual(api_error(resp)["message"], "Error scanning directory")


def _patch_scandir_to_raise():
    from unittest import mock

    return mock.patch("api.views.album_folder.os.scandir", side_effect=OSError("boom"))


class UnreadableSubfolderTests(SubfoldersTestBase):
    def test_a_folder_the_server_cannot_read_is_left_out(self):
        admin = create_test_user(is_admin=True)
        _mkdirs(self.root, "My Documents", "Pictures")
        for name in ("My Documents", "Pictures"):
            self.add_photo_in(admin, os.path.join(self.root, name))
        unreadable = os.path.join(self.root, "My Documents")
        getmtime = os.path.getmtime

        def denied(path):
            if os.fspath(path) == unreadable:
                raise PermissionError(13, "Access is denied", unreadable)
            return getmtime(path)

        with mock.patch("api.views.album_folder.os.path.getmtime", side_effect=denied):
            resp = self.client_for(admin).get(URL)

        self.assertEqual(resp.status_code, 200)
        self.assertEqual([f["name"] for f in resp.json()["results"]], ["Pictures"])
