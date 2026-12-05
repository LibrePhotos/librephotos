from PIL import Image


def placeholder_writer(size=(4, 3)):
    def write(input_path, targets, big_source, local_orientation):
        for path in targets.values():
            Image.new("RGB", size).save(path, "WEBP")

    return write
