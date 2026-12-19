from __future__ import annotations

import json
import logging
import os
from collections.abc import Sequence

import numpy as np
import numpy.typing as npt
import onnxruntime as ort
from PIL import Image

from librephotos.env import data_models_root
from service.onnx_session import inference_session
from service.tags.openclip.openclip import Preprocess, PreprocessError, prepare_image

logger = logging.getLogger("nature")

MODEL_NAME = "bioclip2_nature"
MODEL_DIR = os.path.join(data_models_root(), MODEL_NAME)
VISUAL_PATH = os.path.join(MODEL_DIR, "visual_int8.onnx")
PREPROCESS_PATH = os.path.join(MODEL_DIR, "preprocess.json")
IMAGE_BATCH_SIZE = 16
EMBEDDING_DIM = 768


def _square_size(size: object) -> int:
    if isinstance(size, (list, tuple)):
        if len(size) != 2 or size[0] != size[1]:
            raise PreprocessError(f"only square crops are supported, not {size}")
        size = size[0]
    if not isinstance(size, int):
        raise PreprocessError(f"the crop size must be a number, not {size!r}")
    return size


def preprocess_from_config(config: dict[str, object]) -> Preprocess:
    mode = config.get("mode", "RGB")
    if mode != "RGB":
        raise PreprocessError(f"unsupported mode {mode!r}")
    mean = config["mean"]
    std = config["std"]
    if not isinstance(mean, list) or not isinstance(std, list):
        raise PreprocessError("mean and std must be lists")
    return Preprocess(
        size=_square_size(config["size"]),
        mean=[float(value) for value in mean],
        std=[float(value) for value in std],
        interpolation=str(config.get("interpolation", "bicubic")),
        resize_mode=str(config.get("resize_mode", "shortest")),
    )


def read_preprocess(path: str | None = None) -> Preprocess:
    path = path or PREPROCESS_PATH
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    config = data.get("preprocess_cfg") if isinstance(data, dict) else None
    if not isinstance(config, dict):
        raise PreprocessError(f"{path} has no preprocess_cfg")
    return preprocess_from_config(config)


class NatureEncoder:
    def __init__(self) -> None:
        self.session: ort.InferenceSession | None = None
        self.preprocess: Preprocess | None = None

    def _load_preprocess(self) -> Preprocess:
        if self.preprocess is None:
            self.preprocess = read_preprocess()
        return self.preprocess

    def _load_session(self) -> ort.InferenceSession:
        if self.session is None:
            self.session = inference_session(VISUAL_PATH)
        return self.session

    def _run(self, pixel_values: npt.NDArray[np.float32]) -> npt.NDArray[np.float32]:
        session = self._load_session()
        input_name = session.get_inputs()[0].name
        (raw,) = session.run(None, {input_name: pixel_values})
        return np.asarray(raw, dtype=np.float32)

    def _prepared(
        self, path: object, preprocess: Preprocess
    ) -> npt.NDArray[np.float32] | None:
        if not isinstance(path, str):
            logger.warning("%s: skipping a path that is not text: %r", MODEL_NAME, path)
            return None
        try:
            with Image.open(path) as image:
                return prepare_image(image, preprocess)
        except (OSError, ValueError) as error:
            logger.warning(
                "%s: skipping unreadable image %s: %s", MODEL_NAME, path, error
            )
            return None

    def embed_images_raw(
        self, image_paths: Sequence[object]
    ) -> list[npt.NDArray[np.float32] | None]:
        preprocess = self._load_preprocess()
        results: list[npt.NDArray[np.float32] | None] = [None] * len(image_paths)
        pending: list[tuple[int, npt.NDArray[np.float32]]] = []
        for index, path in enumerate(image_paths):
            pixels = self._prepared(path, preprocess)
            if pixels is not None:
                pending.append((index, pixels))

        for start in range(0, len(pending), IMAGE_BATCH_SIZE):
            batch = pending[start : start + IMAGE_BATCH_SIZE]
            raw = self._run(np.concatenate([pixels for _, pixels in batch]))
            for (index, _), embedding in zip(batch, raw, strict=True):
                results[index] = embedding
        return results
