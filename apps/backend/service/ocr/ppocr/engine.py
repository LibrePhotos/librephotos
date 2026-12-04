"""PP-OCRv6 engine: lazy singleton loaded once, like the other model wrappers.

``load`` / ``unload`` / ``predict`` match the other sidecar model wrappers so
main.py can hold a single lazily-created instance.  ``predict`` is the whole
pipeline: read image -> detect -> (optionally) recognize -> assemble blocks in
reading order.

The reading-order and text-area helpers are pure functions, unit-tested without
any model.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import TYPE_CHECKING, TypedDict

import numpy as np
import numpy.typing as npt

from service.onnx_session import inference_session

from .config import OCRConfig
from .crop import get_rotate_crop_image
from .detect import detect, picture_stamp, polygon_area, read_image
from .recognize import Recognizer

if TYPE_CHECKING:
    import onnxruntime as ort

# A block is kept only if the recognizer is at least this confident AND it has
# at least this many characters (junk suppression).  Both are overridable per
# request via min_confidence; MIN_BLOCK_CHARS is fixed policy.
MIN_BLOCK_CHARS = 2
MAX_RESTARTS = 3


class PictureChangedError(RuntimeError):
    pass


class TextBlock(TypedDict):
    """One recognized line: its text, its quad in image pixels, its confidence."""

    text: str
    box: list[list[int]]
    confidence: float


class Unfinished(TypedDict):
    blocks: list[TextBlock]
    unread: list[list[list[int]]]
    text_area_fraction: float
    picture: list[int]
    restarts: int


def _still_to_read(resume: Unfinished, picture: list[int]) -> Unfinished | None:
    if resume["picture"] == picture:
        return resume
    if resume["restarts"] >= MAX_RESTARTS:
        raise PictureChangedError(
            f"The picture changed {MAX_RESTARTS + 1} times while its text was read"
        )
    return None


class _Placed(TypedDict):
    """A block placed on the page for reading-order sorting."""

    block: TextBlock
    cy: float
    left: float
    height: float


class _Row(TypedDict):
    """A reading-order row: the running centre height and the blocks in it."""

    cy: float
    items: list[_Placed]


def box_area(box: npt.ArrayLike) -> float:
    """Area of a (4, 2) quad."""
    return float(polygon_area(box))


def text_area_fraction(
    boxes: Sequence[npt.NDArray[np.int32]], image_height: int, image_width: int
) -> float:
    """Sum of detected box areas over image area, clamped to [0, 1].

    Computed from ALL detected boxes, before any confidence/length filtering -
    it is a "how much text-like area is present" signal, not a quality signal.
    """
    image_area = float(image_height) * float(image_width)
    if image_area <= 0:
        return 0.0
    total = sum(box_area(box) for box in boxes)
    return float(min(1.0, total / image_area))


def build_blocks(
    boxes: Sequence[npt.NDArray[np.int32]],
    recognized: Sequence[tuple[str, float]],
    min_confidence: float,
) -> list[TextBlock]:
    """Pair boxes with their recognition results, dropping low-quality ones.

    A block survives only if the recognizer was confident enough and the text
    still has at least ``MIN_BLOCK_CHARS`` characters once stripped.
    """
    blocks: list[TextBlock] = []
    for box, (text, confidence) in zip(boxes, recognized):
        stripped = text.strip()
        if confidence < min_confidence or len(stripped) < MIN_BLOCK_CHARS:
            continue
        blocks.append(
            {
                "text": stripped,
                "box": box.tolist(),
                "confidence": confidence,
            }
        )
    return blocks


def mean_confidence(blocks: Sequence[TextBlock]) -> float:
    """Average recognition confidence over ``blocks``, 0.0 when there are none."""
    if not blocks:
        return 0.0
    return float(np.mean([block["confidence"] for block in blocks]))


def reading_order_sort(
    blocks: Sequence[TextBlock], row_tolerance: float | None = None
) -> list[TextBlock]:
    """Order blocks top-to-bottom, then left-to-right within a row.

    Blocks whose vertical centers fall within ``row_tolerance`` of a running row
    center are grouped into the same row; rows are emitted top-down and each
    row's blocks left-to-right.  ``row_tolerance`` defaults to half the median
    block height, which adapts to the text size in the image.
    """
    if not blocks:
        return []

    items: list[_Placed] = []
    for block in blocks:
        box = np.asarray(block["box"], dtype=np.float64)
        ys = box[:, 1]
        xs = box[:, 0]
        items.append(
            {
                "block": block,
                "cy": float(ys.mean()),
                "left": float(xs.min()),
                "height": float(ys.max() - ys.min()),
            }
        )

    if row_tolerance is None:
        median_height = float(np.median([it["height"] for it in items]))
        row_tolerance = max(1.0, median_height * 0.5)

    items.sort(key=lambda it: it["cy"])

    rows: list[_Row] = []
    for item in items:
        placed = False
        for row in rows:
            if abs(item["cy"] - row["cy"]) <= row_tolerance:
                row["items"].append(item)
                row["cy"] = float(np.mean([it["cy"] for it in row["items"]]))
                placed = True
                break
        if not placed:
            rows.append({"cy": item["cy"], "items": [item]})

    rows.sort(key=lambda row: row["cy"])
    ordered: list[TextBlock] = []
    for row in rows:
        row["items"].sort(key=lambda it: it["left"])
        ordered.extend(it["block"] for it in row["items"])
    return ordered


class PPOCREngine:
    """Lazily-loaded detection + recognition pipeline."""

    def __init__(self, model_dir: str | None = None) -> None:
        self._model_dir = model_dir
        self.config: OCRConfig | None = None
        self.det_session: ort.InferenceSession | None = None
        self.rec_session: ort.InferenceSession | None = None
        self.recognizer: Recognizer | None = None
        self.det_input_name: str | None = None
        self.is_loaded = False

    def load(self) -> None:
        config = OCRConfig(self._model_dir)
        self.config = config
        # Every photo and every text line is a different input size.
        det_session = inference_session(config.det_model_path, variable_shapes=True)
        self.det_session = det_session
        rec_session = inference_session(config.rec_model_path, variable_shapes=True)
        self.rec_session = rec_session

        self.det_input_name = det_session.get_inputs()[0].name
        rec_input_name = rec_session.get_inputs()[0].name

        # Validate the charset against the model's recognition width before we
        # ever decode: a mismatch shifts every character by one.  This raises
        # OCRConfigError and refuses to finish loading on mismatch.
        rec_output_dim = rec_session.get_outputs()[0].shape[-1]
        decode_charset = config.build_decode_charset(rec_output_dim)

        self.recognizer = Recognizer(
            rec_session,
            rec_input_name,
            decode_charset,
            config.rec_input_shape,
        )
        self.is_loaded = True

    def unload(self) -> None:
        del self.det_session
        del self.rec_session
        del self.recognizer
        self.det_session = None
        self.rec_session = None
        self.recognizer = None
        self.config = None
        self.det_input_name = None
        self.is_loaded = False

    def predict(
        self,
        image_path: str,
        min_confidence: float = 0.6,
        max_side: int | None = None,
        det_only: bool = False,
        resume: Unfinished | None = None,
    ) -> dict[str, object]:
        """Run the pipeline on one image.

        Returns a dict following the /ocr endpoint contract.  In ``det_only``
        mode recognition is skipped and only the detection-derived signals are
        returned.
        """
        if not self.is_loaded:
            self.load()
        # load() sets all three; is_loaded is only ever True after it.
        assert (
            self.config is not None
            and self.det_input_name is not None
            and self.recognizer is not None
        )

        if max_side is None:
            max_side = self.config.det_max_side

        picture = picture_stamp(image_path)
        image = read_image(image_path)
        height, width = image.shape[:2]

        blocks: list[TextBlock] = []
        restarts = 0
        rest = None
        if resume is not None:
            rest = _still_to_read(resume, picture_stamp(image_path))
            restarts = resume["restarts"] + (rest is None)
        if rest is not None:
            boxes = [np.array(box, dtype=np.int32) for box in rest["unread"]]
            blocks = rest["blocks"]
            area_fraction = rest["text_area_fraction"]
            picture = rest["picture"]
        else:
            boxes, _ = detect(
                self.det_session, self.det_input_name, image, self.config, max_side
            )
            area_fraction = text_area_fraction(boxes, height, width)

        if det_only:
            return {
                "text_area_fraction": area_fraction,
                "box_count": len(boxes),
                "image_width": width,
                "image_height": height,
            }

        crops = [get_rotate_crop_image(image, box) for box in boxes]
        recognized = list(zip(boxes, self.recognizer.recognize(crops)))
        read = [(box, result) for box, result in recognized if result is not None]
        blocks = blocks + build_blocks(
            [box for box, _ in read], [result for _, result in read], min_confidence
        )
        unread = [box.tolist() for box, result in recognized if result is None]
        if unread:
            unfinished: Unfinished = {
                "blocks": blocks,
                "unread": unread,
                "text_area_fraction": area_fraction,
                "picture": picture,
                "restarts": restarts,
            }
            return {"resume": unfinished}

        ordered = reading_order_sort(blocks)

        return {
            "text": "\n".join(block["text"] for block in ordered),
            "blocks": ordered,
            "text_area_fraction": area_fraction,
            "mean_confidence": mean_confidence(ordered),
            # Dimensions of the image the boxes are expressed in, so callers can
            # normalize block geometry without re-reading the file.
            "image_width": width,
            "image_height": height,
        }
