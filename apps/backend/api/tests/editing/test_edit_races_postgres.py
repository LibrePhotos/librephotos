from __future__ import annotations

import os
import shutil
import tempfile
import threading
import time
from collections.abc import Callable
from unittest.mock import patch

import numpy as np
import numpy.typing as npt
from django.db import connection
from django.test import TransactionTestCase, override_settings

from api.editing import files, renditions
from api.editing.recipe import Recipe, recipe_from_json
from api.models import Photo, PhotoEdit
from api.tests.editing.edited_photo import CROP, EXPOSURE
from api.tests.utils import create_test_photo, create_test_photo_edit, create_test_user

WAIT_SECONDS = 60
HOLDER = "holder"
WAITER = "waiter"


def blockers_of(pid: int) -> list[int]:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_blocking_pids(%s)", [pid])
        return list(cursor.fetchone()[0])


def backend_pid() -> int:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_backend_pid()")
        return int(cursor.fetchone()[0])


def in_thread(
    name: str,
    work: Callable[[], object],
    answers: dict[str, object],
    pids: dict[str, int],
) -> threading.Thread:
    connected = threading.Event()

    def run() -> None:
        try:
            pids[name] = backend_pid()
            connected.set()
            answers[name] = work()
        finally:
            connected.set()
            connection.close()

    thread = threading.Thread(target=run, name=name)
    thread.start()
    connected.wait(WAIT_SECONDS)
    return thread


def small_picture() -> npt.NDArray[np.uint8]:
    return np.full((4, 6, 3), 128, dtype=np.uint8)


class EditRacesPostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the two transactions")
        media = tempfile.mkdtemp(prefix="librephotos-edit-races")
        self.addCleanup(shutil.rmtree, media, True)
        overridden = override_settings(MEDIA_ROOT=media)
        overridden.enable()
        self.addCleanup(overridden.disable)
        self.photo = create_test_photo(owner=create_test_user())
        self.paused = threading.Event()
        self.release = threading.Event()

    def hold_once(self) -> None:
        if threading.current_thread().name == HOLDER and not self.paused.is_set():
            self.paused.set()
            if not self.release.wait(WAIT_SECONDS):
                raise TimeoutError("the test never let the holder commit")

    def wait_until_blocked_by(self, waiter: int, holder: int) -> bool:
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            if holder in blockers_of(waiter):
                return True
            time.sleep(0.05)
        return False

    def race(
        self, hold: Callable[[], object], wait: Callable[[], object]
    ) -> dict[str, object]:
        answers: dict[str, object] = {}
        pids: dict[str, int] = {}
        holder = in_thread(HOLDER, hold, answers, pids)
        try:
            self.assertTrue(self.paused.wait(WAIT_SECONDS))
            waiter = in_thread(WAITER, wait, answers, pids)
            try:
                self.assertTrue(self.wait_until_blocked_by(pids[WAITER], pids[HOLDER]))
            finally:
                self.release.set()
                waiter.join(WAIT_SECONDS)
        finally:
            self.release.set()
            holder.join(WAIT_SECONDS)
        self.assertEqual({HOLDER, WAITER}, set(answers))
        return answers

    def test_an_older_saves_cleanup_waits_for_the_ready_rendition_and_keeps_it(
        self,
    ) -> None:
        create_test_photo_edit(
            self.photo, version=2, rendition=PhotoEdit.Rendition.PENDING, settings=CROP
        )
        real_move = files.move_into_place

        def move_then_hold(part: str, final: str) -> None:
            real_move(part, final)
            self.hold_once()

        older = renditions._Replaced(
            self.photo.pk, self.photo.image_hash, 1, True, False
        )
        with (
            patch.object(renditions, "_render_full", return_value=small_picture()),
            patch.object(renditions, "_after_rendition"),
            patch.object(files, "move_into_place", move_then_hold),
        ):
            self.race(
                lambda: renditions.render_rendition(self.photo.pk, 2),
                lambda: renditions._after_store(older),
            )

        edit = PhotoEdit.objects.get(pk=self.photo.pk)
        self.assertEqual((edit.version, edit.rendition), (2, "ready"))
        self.assertTrue(os.path.exists(files.rendition_path(self.photo.image_hash)))

    def test_render_again_waits_for_a_save_and_renders_the_saved_recipe(
        self,
    ) -> None:
        create_test_photo_edit(
            self.photo, version=1, rendition=PhotoEdit.Rendition.PENDING, settings=CROP
        )
        real_touch = renditions._touch

        def render(photo: Photo, path: str, recipe: Recipe) -> renditions._Preview:
            part = files.write_part(
                small_picture(),
                files.preview_path(photo.image_hash),
                files.PREVIEW_JPEG,
            )
            return renditions._Preview(part, 6, 4, 6, 4)

        def touch_then_hold(photo: Photo) -> None:
            real_touch(photo)
            self.hold_once()

        step = {"action": "set", "at": "2026-11-30T09:00:00Z", "settings": EXPOSURE}
        with (
            patch.object(renditions, "editable_file", return_value="picture.jpg"),
            patch.object(renditions, "_render_preview", render),
            patch.object(renditions, "_show"),
            patch.object(renditions, "_touch", touch_then_hold),
        ):
            answers = self.race(
                lambda: renditions.save_edit(
                    self.photo, recipe_from_json(EXPOSURE), [step], 0
                ),
                lambda: renditions.render_again(Photo.objects.get(pk=self.photo.pk)),
            )

        self.assertIs(answers[WAITER], True)
        edit = PhotoEdit.objects.get(pk=self.photo.pk)
        self.assertEqual(edit.settings, EXPOSURE)
        self.assertEqual(edit.history, [step])
        self.assertEqual((edit.version, edit.rendition), (3, "pending"))
