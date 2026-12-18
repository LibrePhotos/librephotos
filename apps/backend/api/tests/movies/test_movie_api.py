from __future__ import annotations

import os
from datetime import UTC, datetime
from typing import Any
from unittest import mock

import numpy as np
from django.core.files.uploadedfile import SimpleUploadedFile

from api.models import Movie, Photo, PhotoEdit
from api.movies import files, music, store
from api.runtime import binaries
from api.tests.movies.fixtures import (
    MovieTestCase,
    image_photo,
    make_video,
    png,
    video_photo,
)
from api.tests.utils import create_test_job, create_test_user


def title(clip_id: str, title_id: str = "t1") -> dict[str, Any]:
    return {
        "id": title_id,
        "clip_id": clip_id,
        "offset": 0.2,
        "duration": 1,
        "text": "Summer",
        "size": "large",
        "position": "center",
    }


def code(response: Any) -> str:
    errors = response.json()["errors"]
    return str(errors[0]["code"])


def field(response: Any) -> str:
    errors = response.json()["errors"]
    return str(errors[0]["field"])


class MovieCrudTest(MovieTestCase):
    def test_create_seeds_clips_from_the_photos(self):
        movie = self.create([self.red, self.still])
        clips = movie["document"]["clips"]
        self.assertEqual(movie["version"], 1)
        self.assertEqual([clip["kind"] for clip in clips], ["video", "photo"])
        self.assertEqual((clips[0]["start"], clips[0]["end"]), (0, 2))
        self.assertEqual(clips[1]["duration"], 3)
        self.assertEqual(movie["duration"], 5)
        self.assertEqual(movie["clip_count"], 2)
        self.assertEqual(movie["export"]["state"], "none")
        media = movie["media"][str(self.red.pk)]
        self.assertEqual(media["type"], "video")
        self.assertEqual(media["duration"], 2.0)
        self.assertTrue(media["available"])
        self.assertTrue(media["has_audio"])
        self.assertIsNone(media["trim_start"])
        self.assertEqual(movie["media"][str(self.still.pk)]["type"], "image")

    def test_media_names_each_clip_by_its_file_and_capture_time(self):
        taken = datetime(2026, 7, 4, 10, 30, tzinfo=UTC)
        Photo.objects.filter(pk=self.red.pk).update(exif_timestamp=taken)
        movie = self.create([self.red, self.still])
        red = movie["media"][str(self.red.pk)]
        stem = os.path.splitext(os.path.basename(self.red.main_file.path))[0]
        self.assertEqual(red["name"], stem)
        self.assertEqual(red["taken_at"], "2026-07-04T10:30:00Z")
        self.assertIsNone(movie["media"][str(self.still.pk)]["taken_at"])

    def test_a_trimmed_video_starts_with_its_trim(self):
        PhotoEdit.objects.create(photo=self.red, trim_start=0.5, trim_end=1.5)
        movie = self.create([self.red])
        clip = movie["document"]["clips"][0]
        self.assertEqual((clip["start"], clip["end"]), (0.5, 1.5))
        media = movie["media"][str(self.red.pk)]
        self.assertEqual((media["trim_start"], media["trim_end"]), (0.5, 1.5))
        self.assertEqual(media["duration"], 2.0)

    def test_an_empty_movie_has_no_clips(self):
        response = self.client.post("/api/movies/", {"title": "Empty"}, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["document"]["clips"], [])
        self.assertEqual(response.json()["aspect"], "16:9")

    def test_another_users_photo_is_unknown(self):
        theirs = image_photo(self.other, (1, 2, 3), self.library)
        response = self.client.post(
            "/api/movies/", {"title": "x", "photo_ids": [str(theirs.pk)]}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(code(response), "unknown_photo")

    def test_list_and_get_only_show_the_owners_movies(self):
        mine = self.create([self.red])
        Movie.objects.create(owner=self.other, title="Theirs")
        listed = self.client.get("/api/movies/").json()
        self.assertEqual([movie["id"] for movie in listed], [mine["id"]])
        self.assertEqual(listed[0]["covers"][0]["image_hash"], self.red.image_hash)
        theirs = Movie.objects.get(owner=self.other)
        self.assertEqual(self.client.get(f"/api/movies/{theirs.pk}/").status_code, 404)
        self.assertEqual(
            self.client.delete(f"/api/movies/{theirs.pk}/").status_code, 404
        )

    def test_save_bumps_the_version_and_refuses_a_stale_one(self):
        movie = self.create([self.red, self.blue])
        document = movie["document"]
        document["clips"][0]["dissolve"] = 1
        saved = self.save(movie, document, title="Renamed")
        self.assertEqual(saved.status_code, 200, saved.content)
        self.assertEqual(saved.json()["version"], 2)
        self.assertEqual(saved.json()["title"], "Renamed")
        self.assertEqual(saved.json()["duration"], 3)
        stale = self.save(movie, document)
        self.assertEqual(stale.status_code, 409)
        self.assertEqual(code(stale), "movie_moved_on")
        self.assertEqual(stale.json()["errors"][0]["version"], "2")

    def test_save_refuses_malformed_documents(self):
        movie = self.create([self.red])
        document = movie["document"]
        document["clips"][0]["speed"] = 3
        response = self.save(movie, document)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(field(response), "document.clips.0.speed")
        self.assertEqual(Movie.objects.get().version, 1)

    def test_save_refuses_photos_that_are_not_the_owners_or_of_another_kind(self):
        movie = self.create([self.red])
        theirs = video_photo(self.other, self.red_clip, 2.0, self.library)
        document = movie["document"]
        document["clips"][0]["photo_id"] = str(theirs.pk)
        self.assertEqual(code(self.save(movie, document)), "unknown_photo")
        document["clips"][0]["photo_id"] = str(self.still.pk)
        response = self.save(movie, document)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(field(response), "document.clips.0.kind")

    def test_delete_removes_the_files(self):
        movie = self.create([self.red])
        folder = files.movie_dir(movie["id"])
        os.makedirs(folder)
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.delete(f"/api/movies/{movie['id']}/")
        self.assertEqual(response.status_code, 204)
        self.assertFalse(os.path.exists(folder))
        self.assertFalse(Movie.objects.exists())

    def test_deleting_the_owner_removes_the_movie(self):
        owner = create_test_user()
        Movie.objects.create(owner=owner, title="Gone")
        owner.delete()
        self.assertFalse(Movie.objects.filter(title="Gone").exists())

    def test_media_answers_only_the_owners_photos(self):
        theirs = image_photo(self.other, (1, 2, 3), self.library)
        response = self.client.post(
            "/api/movies/media/",
            {"photo_ids": [str(self.blue.pk), str(theirs.pk)]},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(list(response.json()["media"]), [str(self.blue.pk)])

    def test_a_missing_file_is_not_available(self):
        os.remove(self.blue.main_file.path)
        response = self.client.post(
            "/api/movies/media/", {"photo_ids": [str(self.blue.pk)]}, format="json"
        )
        self.assertFalse(response.json()["media"][str(self.blue.pk)]["available"])


class MovieMusicTest(MovieTestCase):
    def upload(self, movie_id: str, content: bytes, name: str = "song.m4a") -> Any:
        upload = SimpleUploadedFile(name, content, content_type="audio/mp4")
        return self.client.put(
            f"/api/movies/{movie_id}/music/", {"file": upload}, format="multipart"
        )

    def test_music_is_converted_served_and_removed(self):
        movie = self.create([self.red])
        with open(self.song, "rb") as handle:
            response = self.upload(movie["id"], handle.read())
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["music_file"]["name"], "song.m4a")
        self.assertAlmostEqual(response.json()["music_file"]["duration"], 6, delta=0.1)
        served = self.client.get(f"/api/movies/{movie['id']}/music/")
        self.assertEqual(served.status_code, 200)
        self.assertEqual(served["Content-Type"], "audio/mp4")
        self.assertGreater(len(b"".join(served.streaming_content)), 1000)
        served.close()
        ranged = self.client.get(
            f"/api/movies/{movie['id']}/music/", HTTP_RANGE="bytes=0-9"
        )
        self.assertEqual(ranged.status_code, 206)
        self.assertEqual(len(b"".join(ranged.streaming_content)), 10)
        ranged.close()
        stored = Movie.objects.get().music_file
        with self.captureOnCommitCallbacks(execute=True):
            removed = self.client.delete(f"/api/movies/{movie['id']}/music/")
        self.assertEqual(removed.status_code, 204)
        self.assertFalse(
            os.path.exists(os.path.join(files.movie_dir(movie["id"]), stored))
        )
        self.assertEqual(
            self.client.get(f"/api/movies/{movie['id']}/music/").status_code, 404
        )

    def test_a_file_that_is_not_sound_is_refused(self):
        movie = self.create([self.red])
        response = self.upload(
            movie["id"], b"#EXTM3U\nfile:///etc/passwd\n", "list.m3u8"
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(code(response), "not_audio")
        self.assertEqual(os.listdir(files.movie_dir(movie["id"])), [])

    def test_a_conversion_that_takes_too_long_is_refused(self):
        movie = self.create([self.red])
        real = binaries.run_tool
        timeouts: list[float] = []

        def slow_ffmpeg(name: str, args: list[str], **kwargs: Any) -> Any:
            if name != "ffmpeg":
                return real(name, args, **kwargs)
            timeouts.append(kwargs["timeout"])
            raise binaries.ToolFailedError(name, None, "", timeout=kwargs["timeout"])

        with (
            open(self.song, "rb") as handle,
            mock.patch.object(binaries, "run_tool", side_effect=slow_ffmpeg),
        ):
            response = self.upload(movie["id"], handle.read())
        self.assertEqual(response.status_code, 400)
        self.assertEqual(code(response), "convert_timeout")
        self.assertEqual(timeouts, [music.CONVERT_TIMEOUT])
        self.assertLessEqual(music.CONVERT_TIMEOUT, 50)
        self.assertEqual(os.listdir(files.movie_dir(movie["id"])), [])
        self.assertIsNone(Movie.objects.get().music_duration)

    def test_a_video_without_sound_is_refused(self):
        movie = self.create([self.red])
        silent = make_video(
            os.path.join(self.media, "silent.mp4"), 1, (9, 9, 9), tone=None
        )
        with open(silent, "rb") as handle:
            response = self.upload(movie["id"], handle.read(), "silent.mp4")
        self.assertEqual(code(response), "not_audio")


class MovieDuplicateTest(MovieTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.movie = self.create([self.red, self.still])
        document = self.movie["document"]
        document["aspect"] = "9:16"
        document["music"] = {"volume": 0.5, "start": 1, "fade_out": False}
        saved = self.save(self.movie, document, title="Summer")
        self.assertEqual(saved.status_code, 200, saved.content)
        with open(self.song, "rb") as handle:
            upload = SimpleUploadedFile("song.m4a", handle.read(), "audio/mp4")
        self.client.put(
            f"/api/movies/{self.movie['id']}/music/",
            {"file": upload},
            format="multipart",
        )
        self.source = Movie.objects.get(pk=self.movie["id"])

    def duplicate(self, movie_id: str, body: dict[str, Any] | None = None) -> Any:
        return self.client.post(
            f"/api/movies/{movie_id}/duplicate/", body or {}, format="json"
        )

    def test_a_copy_keeps_the_document_and_the_music(self):
        response = self.duplicate(self.movie["id"], {"title": "Summer again"})
        self.assertEqual(response.status_code, 201, response.content)
        copy = response.json()
        self.assertNotEqual(copy["id"], self.movie["id"])
        self.assertEqual(copy["title"], "Summer again")
        self.assertEqual(copy["aspect"], "9:16")
        self.assertEqual(
            copy["document"], Movie.objects.get(pk=self.movie["id"]).document
        )
        self.assertEqual(copy["version"], 1)
        self.assertEqual(copy["export"]["state"], "none")
        self.assertEqual(copy["music_file"]["name"], "song.m4a")
        stored = Movie.objects.get(pk=copy["id"])
        self.assertNotEqual(stored.music_file, self.source.music_file)
        copied = files.music_path(stored.pk, stored.music_file)
        original = files.music_path(self.source.pk, self.source.music_file)
        assert copied is not None and original is not None
        with open(copied, "rb") as mine, open(original, "rb") as theirs:
            self.assertEqual(mine.read(), theirs.read())
        served = self.client.get(f"/api/movies/{copy['id']}/music/")
        self.assertEqual(served.status_code, 200)
        served.close()

    def test_a_copy_without_a_title_keeps_the_movies(self):
        response = self.duplicate(self.movie["id"])
        self.assertEqual(response.json()["title"], "Summer")

    def test_only_the_owner_copies(self):
        theirs = Movie.objects.create(owner=self.other, title="Theirs")
        self.assertEqual(self.duplicate(str(theirs.pk)).status_code, 404)
        self.assertEqual(Movie.objects.count(), 2)

    def test_a_failed_copy_leaves_nothing_behind(self):
        def half_copy(source: str, target: str) -> None:
            with open(target, "wb") as out:
                out.write(b"half")
            raise OSError("disk full")

        before = set(os.listdir(files.movies_root()))
        with (
            mock.patch.object(files, "link_or_copy", side_effect=half_copy),
            self.assertRaises(OSError),
        ):
            store.duplicate_movie(self.source.pk, self.user, None)
        self.assertEqual(Movie.objects.count(), 1)
        self.assertEqual(set(os.listdir(files.movies_root())), before)


class MovieExportApiTest(MovieTestCase):
    def setUp(self) -> None:
        super().setUp()
        patcher = mock.patch("api.movies.exports.enqueue_job", wraps=self.fake_enqueue)
        self.enqueued = patcher.start()
        self.addCleanup(patcher.stop)

    def fake_enqueue(self, user: Any, job_type: int, *args: Any, **kwargs: Any) -> Any:
        return create_test_job(user, job_type)

    def export(self, movie: dict[str, Any], **titles: bytes) -> Any:
        body: dict[str, Any] = {"base_version": movie["version"]}
        for title_id, data in titles.items():
            body[f"title-{title_id}"] = SimpleUploadedFile(
                f"{title_id}.png", data, "image/png"
            )
        return self.client.post(
            f"/api/movies/{movie['id']}/export/", body, format="multipart"
        )

    def frame(self) -> np.ndarray:
        pixels = np.zeros((1080, 1920, 4), dtype=np.uint8)
        pixels[500:580, 900:1020] = (255, 255, 255, 255)
        return pixels

    def test_an_export_is_queued_once(self):
        movie = self.create([self.red])
        response = self.export(movie)
        self.assertEqual(response.status_code, 202, response.content)
        self.assertEqual(response.json()["state"], "queued")
        self.assertEqual(response.json()["version"], 1)
        job_id = response.json()["job_id"]
        self.assertTrue(
            os.path.isfile(
                os.path.join(files.export_dir(movie["id"], job_id), "document.json")
            )
        )
        again = self.export(movie)
        self.assertEqual(again.status_code, 409)
        self.assertEqual(code(again), "export_running")
        detail = self.client.get(f"/api/movies/{movie['id']}/").json()
        self.assertEqual(detail["export"]["state"], "queued")

    def test_cancel_stops_the_export(self):
        movie = self.create([self.red])
        self.export(movie)
        response = self.client.delete(f"/api/movies/{movie['id']}/export/")
        self.assertEqual(response.status_code, 204)
        detail = self.client.get(f"/api/movies/{movie['id']}/").json()
        self.assertEqual(detail["export"]["state"], "cancelled")
        self.assertEqual(
            self.client.delete(f"/api/movies/{movie['id']}/export/").status_code, 204
        )
        self.assertEqual(self.export(movie).status_code, 202)

    def test_an_empty_movie_or_a_stale_version_is_refused(self):
        response = self.client.post("/api/movies/", {"title": "Empty"}, format="json")
        self.assertEqual(code(self.export(response.json())), "empty_movie")
        movie = self.create([self.red])
        movie["version"] = 7
        stale = self.export(movie)
        self.assertEqual(stale.status_code, 409)
        self.assertEqual(code(stale), "movie_moved_on")

    def test_a_user_without_a_library_gets_the_upload_error(self):
        movie = self.create([self.red])
        self.user.scan_directory = ""
        self.user.save(update_fields=["scan_directory"])
        response = self.export(movie)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(code(response), "no_library_folder")
        self.enqueued.assert_not_called()

    def test_a_missing_clip_is_named(self):
        movie = self.create([self.red, self.blue])
        os.remove(self.blue.main_file.path)
        response = self.export(movie)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(code(response), "clips_missing")
        self.assertEqual(
            response.json()["errors"][0]["clip_ids"],
            movie["document"]["clips"][1]["id"],
        )

    def test_title_pictures_are_checked(self):
        movie = self.create([self.red])
        document = movie["document"]
        document["titles"] = [title(document["clips"][0]["id"])]
        movie = self.save(movie, document).json()
        self.assertEqual(code(self.export(movie)), "invalid_title")
        small = np.zeros((10, 10, 4), dtype=np.uint8)
        self.assertEqual(code(self.export(movie, t1=png(small))), "invalid_title")
        self.assertEqual(
            code(self.export(movie, t1=b"\x89PNG\r\n\x1a\nnope")), "invalid_title"
        )
        stray = self.export(movie, t1=png(self.frame()), t9=png(self.frame()))
        self.assertEqual(code(stray), "invalid_title")
        accepted = self.export(movie, t1=png(self.frame()))
        self.assertEqual(accepted.status_code, 202, accepted.content)
        folder = files.export_dir(movie["id"], accepted.json()["job_id"])
        self.assertTrue(os.path.isfile(os.path.join(folder, "title-t1.png")))

    def test_another_users_movie_cannot_be_exported(self):
        theirs = Movie.objects.create(owner=self.other, title="Theirs")
        response = self.client.post(
            f"/api/movies/{theirs.pk}/export/", {"base_version": 1}, format="multipart"
        )
        self.assertEqual(response.status_code, 404)
