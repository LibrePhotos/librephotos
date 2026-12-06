import PIL.Image


class UnreadableImageError(OSError):
    pass


_DECODE_ERRORS = (
    UnreadableImageError,
    PIL.UnidentifiedImageError,
    PIL.Image.DecompressionBombError,
)


def undecodable(error: Exception) -> bool:
    if isinstance(error, _DECODE_ERRORS):
        return True
    if not isinstance(error, (OSError, ValueError)):
        return False
    if isinstance(error, OSError) and error.errno is not None:
        return False
    return _raised_by_pillow(error)


def _raised_by_pillow(error: Exception) -> bool:
    module = ""
    frame = error.__traceback__
    while frame is not None:
        module = str(frame.tb_frame.f_globals.get("__name__", ""))
        frame = frame.tb_next
    return module == "PIL" or module.startswith("PIL.")
