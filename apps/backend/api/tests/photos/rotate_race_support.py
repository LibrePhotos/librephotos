import os
import tempfile
from unittest import mock

from django.test import override_settings

from api.metadata import photo_writer
from api.models import Photo
from api.thumbnails import render

FOLDERS = ("thumbnails_big", "square_thumbnails")


def fresh(photo):
    return Photo.objects.select_related("thumbnail", "main_file", "metadata").get(
        pk=photo.pk
    )


class FakeThumbnails:
    def __init__(self):
        self.after_big = None
        self.atomic_depths = []

    def create(self, input_path, hash, output_paths, local_orientation=1):
        from django.db import connection

        self.atomic_depths.append(len(connection.atomic_blocks))
        big_path = render._media_path("thumbnails_big", hash, ".webp")
        if "thumbnails_big" in output_paths:
            with open(big_path, "w", encoding="utf-8") as handle:
                handle.write(f"orientation {local_orientation}")
            if self.after_big is not None:
                run, self.after_big = self.after_big, None
                run()
        with open(big_path, encoding="utf-8") as handle:
            big = handle.read()
        for output_path in output_paths:
            if output_path != "thumbnails_big":
                path = render._media_path(output_path, hash, ".webp")
                with open(path, "w", encoding="utf-8") as handle:
                    handle.write(big)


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


def fake_rendering(test):
    media = tempfile.TemporaryDirectory()
    test.addCleanup(media.cleanup)
    for folder in FOLDERS:
        os.makedirs(os.path.join(media.name, folder))
    settings = override_settings(MEDIA_ROOT=media.name)
    settings.enable()
    test.addCleanup(settings.disable)
    thumbnails = FakeThumbnails()
    for target, replacement in (
        ("create_static_thumbnails", thumbnails.create),
        ("does_static_thumbnail_exist", _exists),
        ("refresh_thumbhash", _nothing),
        ("calculate_aspect_ratio", _nothing),
        ("refresh_perceptual_hash", _nothing),
        ("place_after_regeneration", _nothing),
    ):
        patcher = mock.patch.object(render, target, replacement)
        patcher.start()
        test.addCleanup(patcher.stop)
    patcher = mock.patch.object(photo_writer, "write_orientation_to_disk", _nothing)
    patcher.start()
    test.addCleanup(patcher.stop)
    return thumbnails


def _exists(output_path, hash):
    return os.path.exists(render._media_path(output_path, hash, ".webp"))


def _nothing(*args, **kwargs):
    return None
