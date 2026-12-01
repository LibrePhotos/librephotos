import os
import tempfile
from unittest import mock

from django.db import connection
from django.test import override_settings

from api.metadata import photo_writer
from api.models import Photo
from api.models.thumbnail import STAGED_THUMBNAIL_DIR
from api.tests.queue_recorder import queued_calls
from api.thumbnails import render

FOLDERS = ("thumbnails_big", "square_thumbnails")


def fresh(photo):
    return Photo.objects.select_related("thumbnail", "main_file", "metadata").get(
        pk=photo.pk
    )


class FakeThumbnails:
    def __init__(self):
        self.after_big = None
        self.fail = False
        self.atomic_depths = []

    def write(self, input_path, targets, big_source, local_orientation):
        self.atomic_depths.append(len(connection.atomic_blocks))
        if self.fail:
            raise OSError("the picture could not be decoded")
        picture = f"orientation {local_orientation}"
        with open(targets["thumbnails_big"], "w", encoding="utf-8") as handle:
            handle.write(picture)
        if self.after_big is not None:
            run, self.after_big = self.after_big, None
            run()
        for output_path, path in targets.items():
            if output_path != "thumbnails_big":
                with open(path, "w", encoding="utf-8") as handle:
                    handle.write(picture)


def on_disk(photo):
    shown = {}
    for folder in FOLDERS:
        path = render._media_path(folder, photo.image_hash, ".webp")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as handle:
                shown[folder] = handle.read()
        else:
            shown[folder] = None
    return shown


def staged_files(photo):
    folder = os.path.dirname(render._media_path(STAGED_THUMBNAIL_DIR, "x", ""))
    if not os.path.isdir(folder):
        return []
    return [name for name in os.listdir(folder) if name.startswith(photo.image_hash)]


def run_repairs():
    for call in queued_calls():
        if call.func == "api.thumbnails.render.repair_thumbnails":
            render.repair_thumbnails(*call.args)


def fake_rendering(test, write_back=False):
    media = tempfile.TemporaryDirectory()
    test.addCleanup(media.cleanup)
    for folder in FOLDERS:
        os.makedirs(os.path.join(media.name, folder))
    settings = override_settings(MEDIA_ROOT=media.name)
    settings.enable()
    test.addCleanup(settings.disable)
    thumbnails = FakeThumbnails()
    for target, replacement in (
        ("_write_static_thumbnails", thumbnails.write),
        ("refresh_thumbhash", _nothing),
        ("calculate_aspect_ratio", _nothing),
        ("refresh_perceptual_hash", _nothing),
        ("place_after_regeneration", _nothing),
    ):
        patcher = mock.patch.object(render, target, replacement)
        patcher.start()
        test.addCleanup(patcher.stop)
    if not write_back:
        patcher = mock.patch.object(photo_writer, "write_orientation_to_disk", _nothing)
        patcher.start()
        test.addCleanup(patcher.stop)
    return thumbnails


def _nothing(*args, **kwargs):
    return None
