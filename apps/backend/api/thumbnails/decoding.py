"""Decode an image to a pyvips thumbnail; Pillow fills in what the bundled libvips lacks.

pyvips-binary ships libvips without HEVC (HEIC), JPEG XL, BMP or JPEG 2000 loaders.
pillow-heif and pillow-jxl-plugin bring those to Pillow, so anything libvips
rejects is decoded there, EXIF-rotated, and handed to pyvips as an array.
"""

import threading
from collections.abc import Iterator
from contextlib import contextmanager

import numpy as np
import pillow_heif
import pillow_jxl  # noqa: F401  registers the JPEG XL plugin on import
import pyvips
import rawpy
from PIL import EpsImagePlugin, ExifTags, Image, ImageFile, ImageOps

from api.thumbnails.unreadable import UnreadableImageError

pillow_heif.register_heif_opener()
pyvips.cache_set_max(0)
# The Pillow path decodes the whole image into memory, so a crafted JPEG XL or BMP
# declaring absurd dimensions must be refused from its header, before any allocation:
# Pillow warns above this many pixels and raises DecompressionBombError above twice
# it. 250 MP keeps every real camera (200 MP phones, medium format) well inside.
Image.MAX_IMAGE_PIXELS = 250_000_000


_SIDEWAYS_ORIENTATIONS = (5, 6, 7, 8)


def _shrink_to_height(image: Image.Image, height: int) -> None:
    orientation = image.getexif().get(ExifTags.Base.Orientation, 1)
    if orientation in _SIDEWAYS_ORIENTATIONS:
        image.thumbnail((height, _ANY))
    else:
        image.thumbnail((_ANY, height))


def _pillow_decode(path: str, height: int | None = None) -> pyvips.Image:
    with Image.open(path) as image:
        if height is not None:
            _shrink_to_height(image, height)
        rgb = ImageOps.exif_transpose(image).convert("RGB")
        return pyvips.Image.new_from_array(np.asarray(rgb))


# Pillow's switch for decoding a truncated file is module-wide.
_TRUNCATED_LOADS = threading.Lock()


@contextmanager
def _truncated_images_allowed() -> Iterator[None]:
    with _TRUNCATED_LOADS:
        previous = ImageFile.LOAD_TRUNCATED_IMAGES
        ImageFile.LOAD_TRUNCATED_IMAGES = True
        try:
            yield
        finally:
            ImageFile.LOAD_TRUNCATED_IMAGES = previous


def _pillow_to_vips(path: str, height: int | None = None) -> pyvips.Image:
    """The file decoded by Pillow; one a few bytes short renders what is there.

    Phones and cameras leave such files, and libvips renders a truncated JPEG
    with its missing rows grey, as other photo apps do. Pillow refuses one
    unless its module-wide switch is on, so the switch is on only for a
    second try at a file that failed.
    """
    try:
        try:
            return _pillow_decode(path, height)
        except OSError:
            with _truncated_images_allowed():
                return _pillow_decode(path, height)
    except (OSError, ValueError, Image.DecompressionBombError) as error:
        if isinstance(error, OSError) and error.errno is not None:
            raise
        raise UnreadableImageError(f"no loader can decode {path}: {error}") from error


def thumbnail(path: str, height: int) -> pyvips.Image:
    """A pyvips image of at most `height` pixels high, auto-rotated, from any supported file."""
    try:
        # libvips caches loads by file name and hands back the pixels this
        # process read the first time, so a file rewritten in place (exiftool
        # writing an orientation or a rating, an original replaced on disk)
        # would render as it was. The scan compares that render against the
        # stored perceptual hash, and a second rotate renders the file the
        # first one has just rewritten.
        image = pyvips.Image.thumbnail(
            f"{path}[revalidate]", 10000, height=height, size=pyvips.enums.Size.DOWN
        )
        return image.copy_memory()  # decode now, so an unsupported codec fails here
    except pyvips.Error:
        return _pillow_to_vips(path, height).thumbnail_image(
            10000, height=height, size=pyvips.enums.Size.DOWN
        )


def full_size(path: str) -> pyvips.Image:
    """The whole picture at its own size, auto-rotated, from any supported file.

    ``thumbnail`` boxes the width at 10,000 pixels, which shrinks a panorama;
    this boxes nothing (#2731: the full-size copy of a shared photo).
    """
    try:
        image = pyvips.Image.thumbnail(
            f"{path}[revalidate]", _ANY, height=_ANY, size=pyvips.enums.Size.DOWN
        )
        return image.copy_memory()
    except pyvips.Error:
        return _pillow_to_vips(path)


# LibRaw's flip value as the EXIF orientation pyvips' autorot understands
# (4 and 7 are the mirrored quarter turns, orientations 5 and 7).
_FLIP_TO_ORIENTATION = {3: 3, 4: 5, 5: 8, 6: 6, 7: 7}
# Unconstrained side of a thumbnail box (vips wants a number).
_ANY = 100_000
# libvips loaders that take text files (matrixload_source, csvload_source too).
_TEXT_LOADERS = ("matrixload", "csvload")


def _same_shape(width: int, height: int, other_width: int, other_height: int) -> bool:
    return abs(width / height - other_width / other_height) <= 0.02 * (
        other_width / other_height
    )


def raw_preview(path: str, height: int) -> pyvips.Image | None:
    """The camera's own JPEG preview of a RAW file, `height` pixels high, or None.

    Rendering the sensor data (the thumbnail service) takes ~0.6 s a photo, and
    the service renders one RAW at a time for every worker. Almost every camera
    also stores a JPEG it rendered itself at full aspect, which decodes in a
    fraction of that. It is only used when it shows the whole picture (same
    shape as the sensor image, not letterboxed) and is at least as tall as the
    render would be; otherwise the caller renders the RAW as before. LibRaw's
    rotation is applied, as the render does.
    """
    try:
        with rawpy.imread(path) as raw:
            sizes = raw.sizes
            thumb = raw.extract_thumb()
        if thumb.format != rawpy.ThumbFormat.JPEG:
            return None
        header = pyvips.Image.new_from_buffer(thumb.data, "")
    except rawpy.LibRawError, rawpy.NotSupportedError, pyvips.Error, OSError:
        # No readable preview: unsupported or damaged file, no thumbnail in it,
        # or a JPEG libvips cannot open. The caller renders the RAW instead.
        return None
    if not (header.width and header.height and sizes.width and sizes.height):
        return None
    if not _same_shape(header.width, header.height, sizes.width, sizes.height):
        return None

    orientation = _FLIP_TO_ORIENTATION.get(sizes.flip, 1)
    sideways = orientation in (5, 6, 7, 8)
    preview_height = header.width if sideways else header.height
    render_height = sizes.width if sideways else sizes.height
    if preview_height < min(height, render_height):
        return None

    # Shrink before rotating, so a sideways picture is boxed by its width.
    image = pyvips.Image.thumbnail_buffer(
        thumb.data,
        height if sideways else _ANY,
        height=_ANY if sideways else height,
        size=pyvips.enums.Size.DOWN,
        no_rotate=True,
    ).copy_memory()
    # The preview's own EXIF may disagree with LibRaw, and it must not reach the
    # thumbnail, where a browser would rotate the picture a second time.
    for field in image.get_fields():
        if field == "orientation" or field.startswith(("exif-", "xmp-")):
            image.remove(field)
    if orientation != 1:
        image.set_type(pyvips.GValue.gint_type, "orientation", orientation)
        image = image.autorot()
    return image


def libraw_opens(path: str) -> bool:
    """Whether LibRaw recognises the file as a camera RAW, from its header (no unpack).

    libvips and Pillow read the TIFF-based RAWs (NEF, CR2, DNG) but not the
    others (CR3, RAF, ORF, RW2), so ``can_decode`` alone cannot vouch for those.
    """
    try:
        with rawpy.imread(path):
            return True
    except rawpy.LibRawError, rawpy.NotSupportedError, OSError:
        return False


def can_decode(path: str) -> bool:
    """Whether some loader recognises the file, from its header alone (no pixel decode)."""
    try:
        loader = pyvips.Image.new_from_file(path).get("vips-loader")
        # libvips reads plain text as a matrix (first line "13 20") or a CSV;
        # notes beside the photos are not photos, and Pillow cannot read them
        # either (#2913).
        return not loader.startswith(_TEXT_LOADERS)
    except pyvips.Error:
        pass
    try:
        with Image.open(path) as image:
            return _pillow_can_load(image)
    except OSError, ValueError, Image.DecompressionBombError:
        # UnidentifiedImageError is an OSError; a bomb is refused from the header.
        return False


def _pillow_can_load(image: Image.Image) -> bool:
    if isinstance(image, ImageFile.StubImageFile):
        return image._handler is not None
    return image.format != "EPS" or EpsImagePlugin.has_ghostscript()
