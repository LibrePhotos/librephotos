import PIL.Image


class UnreadableImageError(OSError):
    pass


def undecodable(error: Exception) -> bool:
    if isinstance(error, (UnreadableImageError, PIL.Image.DecompressionBombError)):
        return True
    return isinstance(error, OSError) and error.errno is None
