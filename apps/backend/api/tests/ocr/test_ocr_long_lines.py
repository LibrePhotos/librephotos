from unittest import mock

import numpy as np
from django.test import SimpleTestCase

from service.ocr.ppocr.recognize import (
    MAX_BATCH_WIDTH,
    MAX_LINE_WIDTH,
    READ_SECONDS,
    Recognizer,
    line_width,
)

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


class BatchTest(SimpleTestCase):
    def setUp(self):
        self.session = FakeSession()
        self.recognizer = Recognizer(self.session, "x", list("-abcd"), SHAPE)

    def test_a_batch_of_short_lines_is_full(self):
        self.recognizer.recognize([line(100)] * 20)

        self.assertEqual([8, 8, 4], [shape[0] for shape in self.session.shapes])

    def test_wide_lines_go_in_smaller_batches(self):
        self.recognizer.recognize([line(3200)] * 2 + [line(1200)] * 4 + [line(100)] * 3)

        self.assertEqual(
            [(3, 320), (2, 1216), (2, 1216), (1, 3200), (1, 3200)],
            [(shape[0], shape[3]) for shape in self.session.shapes],
        )
        for count, _, _, width in self.session.shapes:
            self.assertTrue(count == 1 or count * width <= MAX_BATCH_WIDTH)

    def test_reading_stops_after_a_batch_when_the_time_is_over(self):
        lines = [line(3200), line(100), line(3200)]
        ticks = [0.0, READ_SECONDS / 2, READ_SECONDS]
        with mock.patch(
            "service.ocr.ppocr.recognize.time.monotonic", side_effect=ticks
        ):
            results = self.recognizer.recognize(lines)

        self.assertEqual([("", 0.0), ("", 0.0), None], results)

    def test_at_least_one_batch_is_read(self):
        with mock.patch("service.ocr.ppocr.recognize.READ_SECONDS", 0):
            results = self.recognizer.recognize([line(3200), line(3200)])

        self.assertEqual([("", 0.0), None], results)
