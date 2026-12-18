from __future__ import annotations

import os
import shutil
import tempfile
from collections.abc import Callable
from typing import Any
from unittest import mock

from django.test import override_settings
from rest_framework.test import APIClient

from api.editing import trims
from api.models import User
from api.models.album_user_share import AlbumUserShare
from api.models.user import get_default_public_sharing_settings
from api.tests.editing.trimmed_video import SECONDS, TrimmedVideoTestCase
from api.tests.utils import (
    create_test_album_user,
    create_test_library_share,
    create_test_user,
)
from api.thumbnails import render
from api.video import transcode_cache

ALL_PUBLIC_SWITCHES = dict.fromkeys(get_default_public_sharing_settings(), True)
CUT = 4.0
FIRST_CUT = 2.0


def _content(response: Any) -> bytes:
    content = (
        b"".join(response.streaming_content) if response.streaming else response.content
    )
    if hasattr(response, "close"):
        response.close()
    return content


class TrimmedVideoAudienceTest(TrimmedVideoTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.media_url = f"/media/photos/{self.photo.image_hash}"

    def length(self, response: Any) -> float:
        self.assertEqual(response.status_code, 200)
        handle, path = tempfile.mkstemp(suffix=".mp4")
        with os.fdopen(handle, "wb") as out:
            out.write(_content(response))
        self.addCleanup(os.remove, path)
        probed = trims.probe(path)
        assert probed is not None
        return probed.duration

    def status(self, client: APIClient, path: str) -> int:
        response = client.get(path)
        _content(response)
        return int(response.status_code)

    def _client(self, user: User | None) -> APIClient:
        client = APIClient()
        if user is not None:
            client.force_authenticate(user=user)
        return client

    def direct_share(self) -> APIClient:
        recipient = create_test_user()
        self.photo.shared_to.add(recipient)
        return self._client(recipient)

    def album_member(self) -> APIClient:
        member = create_test_user()
        album = create_test_album_user(owner=self.owner)
        album.photos.add(self.photo)
        album.shared_to.add(member)
        return self._client(member)

    def library_share(self) -> APIClient:
        recipient = create_test_user()
        create_test_library_share(self.owner, recipient)
        return self._client(recipient)

    def library_share_with_originals(self) -> APIClient:
        recipient = create_test_user()
        create_test_library_share(self.owner, recipient, share_originals=True)
        return self._client(recipient)

    def _public_album(self) -> None:
        album = create_test_album_user(owner=self.owner)
        album.photos.add(self.photo)
        AlbumUserShare.objects.create(album=album, enabled=True)

    def public_link(self) -> APIClient:
        self._public_album()
        return self._client(None)

    def public_link_with_originals(self) -> APIClient:
        self.owner.public_sharing_defaults = ALL_PUBLIC_SWITCHES
        self.owner.save()
        self._public_album()
        return self._client(None)

    def audiences(self) -> dict[str, Callable[[], APIClient]]:
        return {
            "direct share": self.direct_share,
            "album member": self.album_member,
            "library share": self.library_share,
            "library share with originals": self.library_share_with_originals,
            "public link": self.public_link,
            "public link with originals": self.public_link_with_originals,
        }

    def ready(self) -> None:
        self.trim(2.5, 6.0)
        self.run_queued()

    def pending_first(self) -> None:
        self.trim(2.5, 6.0)

    def failed_first(self) -> None:
        self.trim(2.5, 6.0)
        with mock.patch.object(trims, "_run", return_value=False):
            self.run_queued()

    def pending_after_ready(self) -> None:
        self.trim(5.5, 7.0)
        self.run_queued()
        self.trim(2.5, 6.0)

    def check(self, state: Callable[[], None], expected: float | None) -> None:
        clients = {name: make() for name, make in self.audiences().items()}
        state()
        for name, client in clients.items():
            for query in ("", "?untrimmed=1", "?original=1", "?untrimmed=1&original=1"):
                with self.subTest(audience=name, query=query):
                    response = client.get(self.media_url + query)
                    if expected is None:
                        self.assertEqual(response.status_code, 404)
                        _content(response)
                    else:
                        self.assertAlmostEqual(
                            self.length(response), expected, delta=0.3
                        )

    def test_ready_everyone_else_gets_the_cut(self):
        self.check(self.ready, CUT)

    def test_pending_first_trim_nobody_else_gets_footage(self):
        self.check(self.pending_first, None)

    def test_failed_first_trim_nobody_else_gets_footage(self):
        self.check(self.failed_first, None)

    def test_pending_after_ready_everyone_else_gets_the_earlier_cut(self):
        self.check(self.pending_after_ready, FIRST_CUT)

    def test_the_owner(self):
        client = self._client(self.owner)
        for name, state, plain in (
            ("pending", self.pending_first, SECONDS),
            ("ready", self.ready, CUT),
        ):
            with self.subTest(state=name):
                state()
                self.assertAlmostEqual(
                    self.length(client.get(self.media_url)), plain, delta=0.3
                )
                for query in ("?untrimmed=1", "?original=1"):
                    self.assertAlmostEqual(
                        self.length(client.get(self.media_url + query)),
                        SECONDS,
                        delta=0.3,
                    )

    def test_the_cut_is_served_with_its_type_and_ranges(self):
        self.ready()
        response = self.direct_share().get(self.media_url, HTTP_RANGE="bytes=0-99")
        self.assertEqual(response.status_code, 206)
        self.assertEqual(response["Content-Type"], "video/mp4")
        self.assertEqual(len(_content(response)), 100)

    def test_a_download_is_named_after_the_video(self):
        self.ready()
        for client, name in (
            (self._client(self.owner), "clip-trimmed.mp4"),
            (self.direct_share(), "clip.mp4"),
        ):
            response = client.get(self.media_url)
            _content(response)
            self.assertIn(f'filename="{name}"', response["Content-Disposition"])

    def test_the_legacy_video_path_serves_the_cut(self):
        client = self.direct_share()
        self.ready()
        response = client.get(f"/media/video/{self.photo.image_hash}")
        self.assertAlmostEqual(self.length(response), CUT, delta=0.3)

    def test_anonymous_is_refused(self):
        self.ready()
        response = self._client(None).get(self.media_url)
        self.assertEqual(response.status_code, 403)

    def test_thumbnails_hide_footage_until_the_first_cut(self):
        clients = {name: make() for name, make in self.audiences().items()}
        owner = self._client(self.owner)
        self.pending_first()
        paths = (
            f"/media/thumbnails_big/{self.photo.image_hash}",
            f"/media/square_thumbnails/{self.photo.image_hash}",
            f"/media/square_thumbnails/{self.photo.image_hash}.webp",
        )
        for path in paths:
            with self.subTest(path=path):
                self.assertEqual(self.status(owner, path), 200)
                for name, client in clients.items():
                    with self.subTest(audience=name):
                        self.assertEqual(self.status(client, path), 404)
        self.run_queued()
        for path in paths:
            for name, client in clients.items():
                with self.subTest(path=path, audience=name, ready=True):
                    self.assertEqual(self.status(client, path), 200)

    def test_thumbnails_of_the_cut_away_footage_stay_hidden(self):
        clients = {name: make() for name, make in self.audiences().items()}
        owner = self._client(self.owner)
        path = f"/media/thumbnails_big/{self.photo.image_hash}"
        failing = mock.patch.object(
            render, "regenerate_thumbnails", side_effect=OSError("disk full")
        )
        for start, end in ((2.5, 6.0), (5.5, 7.0)):
            self.trim(start, end)
            with failing:
                self.run_queued()
            self.assertEqual(self.status(owner, path), 200)
            for name, client in clients.items():
                with self.subTest(audience=name):
                    self.assertEqual(self.status(client, path), 404)
                    self.assertEqual(self.status(client, self.media_url), 200)
            self.photo.thumbnail.refresh_from_db()
            render.regenerate_thumbnails(self.photo.thumbnail)
            for name, client in clients.items():
                with self.subTest(audience=name, regenerated=True):
                    self.assertEqual(self.status(client, path), 200)

    def test_the_thumbnails_show_the_cut(self):
        big = os.path.join(
            self.media, "thumbnails_big", self.photo.image_hash + ".webp"
        )
        with open(big, "rb") as handle:
            before = handle.read()
        self.ready()
        with open(big, "rb") as handle:
            self.assertNotEqual(handle.read(), before)
        self.revert()
        with open(big, "rb") as handle:
            self.assertEqual(handle.read(), before)

    def test_conversions_convert_the_cut(self):
        client = self._client(self.owner)
        self.ready()
        self.assertAlmostEqual(
            self.length(client.get(self.media_url + "?transcode=1")), CUT, delta=0.3
        )
        self.assertAlmostEqual(
            self.length(client.get(self.media_url + "?transcode=1&untrimmed=1")),
            SECONDS,
            delta=0.3,
        )
        self.assertAlmostEqual(
            self.length(self.direct_share().get(self.media_url + "?transcode=1")),
            CUT,
            delta=0.3,
        )


class TrimmedVideoTranscodeCacheTest(TrimmedVideoTestCase):
    def test_each_cut_is_cached_apart(self):
        root = tempfile.mkdtemp(prefix="librephotos-transcodes")
        with override_settings(TRANSCODE_CACHE_ROOT=root, TRANSCODE_CACHE_MAX_GB=1):
            self.trim(2.5, 6.0)
            self.run_queued()
            source = trims.video_source(self.photo, owner=False, untrimmed=False)
            started: list[list[str]] = []
            transcode_cache.ensure_cached(
                self.photo,
                start=lambda command, part, final, root: started.append(
                    [command[command.index("-i") + 1], final]
                ),
                source=source,
            )
            self.assertEqual(started[0][0], source.path)
            self.assertTrue(started[0][1].endswith(".trim1.mp4"))
            for name in (".trim1.mp4", ".trim2.mp4", ".mp4"):
                with open(os.path.join(root, self.photo.image_hash + name), "wb"):
                    pass
            transcode_cache.discard_cuts(self.photo.image_hash, below=2)
            names = set(os.listdir(root))
            stem = self.photo.image_hash
            self.assertNotIn(f"{stem}.trim1.mp4", names)
            self.assertNotIn(f"{stem}.trim1.mp4.claim", names)
            self.assertLessEqual({f"{stem}.trim2.mp4", f"{stem}.mp4"}, names)


class TrimmedVideoProxyTest(TrimmedVideoTestCase):
    def test_the_proxy_is_pointed_at_the_cut(self):
        self.trim(2.5, 6.0)
        self.run_queued()
        recipient = create_test_user()
        self.photo.shared_to.add(recipient)
        client = APIClient()
        client.force_authenticate(user=recipient)
        with override_settings(SERVE_FRONTEND=False):
            response = client.get(f"/media/photos/{self.photo.image_hash}")
            owner = self.client.get(
                f"/media/photos/{self.photo.image_hash}?untrimmed=1"
            )
        self.assertEqual(response["Content-Type"], "video/mp4")
        self.assertEqual(
            response["X-Accel-Redirect"],
            f"/protected_media/edits/{self.photo.image_hash}.trim1.mp4",
        )
        self.assertIn('filename="clip.mp4"', response["Content-Disposition"])
        self.assertNotIn("protected_media/edits", owner["X-Accel-Redirect"])


class TrimmedVideoRevalidationTest(TrimmedVideoTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.trim(2.5, 6.0)
        self.run_queued()
        recipient = create_test_user()
        self.photo.shared_to.add(recipient)
        self.recipient = APIClient()
        self.recipient.force_authenticate(user=recipient)
        self.url = f"/media/photos/{self.photo.image_hash}"

    def get(self, client: APIClient, url: str, **headers: str) -> Any:
        response = client.get(url, headers=headers)
        _content(response)
        return response

    def test_served_videos_are_revalidated_and_ranged(self):
        for name, client, query in (
            ("recipient", self.recipient, ""),
            ("owner", self.client, ""),
            ("owner untrimmed", self.client, "?untrimmed=1"),
            ("owner original", self.client, "?original=1"),
        ):
            with self.subTest(name):
                whole = self.get(client, self.url + query)
                self.assertEqual(whole["Cache-Control"], "private, no-cache")
                ranged = self.get(client, self.url + query, Range="bytes=0-99")
                self.assertEqual(ranged.status_code, 206)
                self.assertEqual(ranged["Cache-Control"], "private, no-cache")
                again = self.get(
                    client, self.url + query, **{"If-None-Match": whole["ETag"]}
                )
                self.assertEqual(again.status_code, 304)

    def test_the_proxy_is_told_to_revalidate(self):
        with override_settings(SERVE_FRONTEND=False):
            for client, query in (
                (self.recipient, ""),
                (self.client, "?untrimmed=1"),
                (self.client, "?original=1"),
            ):
                with self.subTest(query=query):
                    response = self.get(client, self.url + query)
                    self.assertIn("X-Accel-Redirect", response)
                    self.assertEqual(response["Cache-Control"], "private, no-cache")

    def test_a_cached_conversion_is_revalidated(self):
        root = tempfile.mkdtemp(prefix="librephotos-transcodes")
        self.addCleanup(shutil.rmtree, root, True)
        with override_settings(TRANSCODE_CACHE_ROOT=root, TRANSCODE_CACHE_MAX_GB=1):
            source = trims.video_source(self.photo, owner=False, untrimmed=False)
            with open(os.path.join(root, source.key + ".mp4"), "wb") as out:
                out.write(b"\0" * 64)
            response = self.get(self.recipient, self.url + "?transcode=1")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "private, no-cache")
