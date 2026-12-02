import numpy as np
from django.test import SimpleTestCase

from service.ocr.ppocr.recognize import MAX_LINE_WIDTH, Recognizer, line_width

SHAPE = (3, 48, 320)


def line(width, height=48):
    return np.zeros((height, width, 3), dtype=np.uint8)


class FakeSession:
    def __init__(self):
        self.shapes = []

    def run(self, _outputs, inputs):
        batch = inputs["x"]
        self.shapes.append(batch.shape)
        return [np.zeros((batch.shape[0], batch.shape[3] // 8, 5), dtype=np.float32)]


class LineWidthTest(SimpleTestCase):
    def test_a_short_line_keeps_the_models_width(self):
        self.assertEqual(320, line_width([line(100)], SHAPE))

    def test_a_long_line_is_not_squeezed(self):
        self.assertEqual(1216, line_width([line(100), line(1200)], SHAPE))
        self.assertEqual(1216, line_width([line(2400, height=96)], SHAPE))

    def test_there_is_a_longest_line(self):
        self.assertEqual(MAX_LINE_WIDTH, line_width([line(20000)], SHAPE))

    def test_lines_are_read_in_batches_as_wide_as_their_longest(self):
        session = FakeSession()
        recognizer = Recognizer(session, "x", list("-abcd"), SHAPE, batch_size=2)

        recognizer.recognize([line(1200), line(100), line(640), line(50)])

        self.assertEqual([(2, 3, 48, 320), (2, 3, 48, 1216)], session.shapes)
