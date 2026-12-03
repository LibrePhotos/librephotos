"""OCR sidecar: a lazily-created singleton engine behind the shared sidecar app
(service._common), which stamps the idle clock at the start of each request and
unloads the engine when the watchdog finds the sidecar idle.

Importing this module never starts the server or loads the model, so the engine
is fully testable via ppocr.* without touching Flask or the server.
"""

import os

from ppocr.config import (
    DEFAULT_MODEL,
    MODELS,
    is_installed,
    selected_model_dir,
)
from ppocr.detect import OCRDecodeError
from ppocr.engine import PictureChangedError, PPOCREngine

from service._common import (
    MalformedRequest,
    create_app,
    json_fields,
    logger,
    serve_forever,
)
from service._web import ResponseReturnValue

ocr_engine: PPOCREngine | None = None
ocr_engine_dir: str | None = None

DEFAULT_MIN_CONFIDENCE = 0.6

log = logger("ocr")


def _unload_engine() -> None:
    global ocr_engine
    ocr_engine = None


app = create_app("ocr", unload=_unload_engine, is_loaded=lambda: ocr_engine is not None)


class ModelMissingError(RuntimeError):
    pass


def _model_dir(model: object) -> str:
    if model not in MODELS:
        raise MalformedRequest(f"unknown model {model!r}")
    return selected_model_dir(str(model))


def _get_engine(model_dir: str) -> PPOCREngine:
    global ocr_engine, ocr_engine_dir
    if ocr_engine is None or ocr_engine_dir != model_dir:
        ocr_engine = None
        if not is_installed(model_dir):
            name = os.path.basename(model_dir)
            raise ModelMissingError(f"The model {name} is not downloaded yet")
        ocr_engine = PPOCREngine(model_dir)
        ocr_engine_dir = model_dir
    return ocr_engine


@app.route("/ocr", methods=["POST"])
def ocr() -> ResponseReturnValue:
    image_path, min_confidence, max_side, det_only, model, resume = json_fields(
        "image_path",
        min_confidence=DEFAULT_MIN_CONFIDENCE,
        max_side=None,
        det_only=False,
        model=DEFAULT_MODEL,
        resume=None,
    )
    try:
        min_confidence = float(min_confidence)
        if max_side is not None:
            max_side = int(max_side)
        det_only = bool(det_only)
    except (TypeError, ValueError) as e:
        log.warning("%s", e)
        return "", 400

    model_dir = _model_dir(model)

    # Validate the input path BEFORE touching the engine: a missing/unreadable
    # file is bad input (400), and checking here means we never pay the model
    # load just to reject it.
    if not isinstance(image_path, str) or not os.path.isfile(image_path):
        log.warning("image not found: %s", image_path)
        return {"error": "Image not found"}, 400

    try:
        engine = _get_engine(model_dir)
        result = engine.predict(
            image_path,
            min_confidence=min_confidence,
            max_side=max_side,
            det_only=det_only,
            resume=resume,
        )
        return result, 200
    except (ModelMissingError, PictureChangedError) as e:
        log.warning("%s: %s", image_path, e)
        return {"error": str(e)}, 424 if isinstance(e, ModelMissingError) else 409
    except OCRDecodeError as e:
        # Bad/undecodable input image -> client error, mirroring how the other
        # services treat unusable input.
        log.warning("could not decode image %s: %s", image_path, e)
        return {"error": "Failed to decode image"}, 400
    except Exception as e:
        log.error("Error processing image %s: %s", image_path, e)
        return {"error": f"Failed to process image: {type(e).__name__}: {e}"}, 500


def serve() -> None:
    serve_forever(app, "ocr")


if __name__ == "__main__":
    serve()
