import os

from django.conf import settings
from PIL import Image

from api.thumbnails import render


def create_static_thumbnails(input_path, hash, output_paths, local_orientation=1):
    render._write_static_thumbnails(
        input_path,
        {path: render._media_path(path, hash, ".webp") for path in output_paths},
        render._media_path("thumbnails_big", hash, ".webp"),
        local_orientation,
    )


def _output(output_path, hash, extension):
    folder = os.path.join(settings.MEDIA_ROOT, output_path)
    os.makedirs(folder, exist_ok=True)
    return os.path.join(folder, hash + extension)


def fake_clip(output_path, hash, **kwargs):
    with open(_output(output_path, hash, ".mp4"), "wb") as handle:
        handle.write(b"clip")


def fake_frame(output_path, hash, **kwargs):
    Image.new("RGB", (4, 3)).save(_output(output_path, hash, ".webp"), "WEBP")
