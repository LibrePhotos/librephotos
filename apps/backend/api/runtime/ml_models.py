from __future__ import annotations

import errno
import hashlib
import logging
import math
import os
import shutil
import tarfile
import tempfile
import time
import uuid
import zipfile
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from typing import IO, NamedTuple, TypedDict

import requests
from constance import config as site_config
from django.conf import settings
from django.utils import timezone

from api.drf.exceptions import JobAlreadyRunning, QueueBusy
from api.jobs.queue import JobStep, enqueue_job
from api.jobs.worker import checkpoint
from api.models.long_running_job import LongRunningJob
from api.models.user import User
from api.runtime.features import Feature, feature_enabled, forget_site_switches
from api.runtime.http_timeouts import MODEL_DOWNLOAD
from librephotos.env import data_models_root
from librephotos.instance_lock import try_lock

logger = logging.getLogger(__name__)


class MlTypes:
    CAPTIONING = "captioning"
    FACE_RECOGNITION = "face_recognition"
    CLIP = "clip"
    OCR = "ocr"
    NATURE = "nature"


# A dropped connection or a stalled mirror (the Hugging Face CDN times out
# now and then) is tried again, resuming where it stopped; an HTTP error is not.
DOWNLOAD_ATTEMPTS = 4
_RETRY_BACKOFF_SECONDS = 5.0
_TRANSIENT_ERRORS = (
    requests.ConnectionError,
    requests.Timeout,
    requests.exceptions.ChunkedEncodingError,
)
_LOCK_POLL_SECONDS = 0.2
# Past this a holder is taken for one whose lock never drops (a file system
# without locks); the download then goes ahead, which its own temporary file
# keeps safe.
_LOCK_WAIT_SECONDS = 30 * 60

ABANDONED_AFTER_SECONDS = 24 * 60 * 60
ABANDONED_SWEEP_FUNC = "api.runtime.ml_models.remove_abandoned_downloads"
_UNWRAP_PATTERN = ".*.unwrap"


class ModelChecksumError(Exception):
    """A downloaded file's sha256 did not match the pinned value.

    Treated exactly like any other failed download: the partial file is
    cleaned up by ``_download_file`` and nothing ever reaches the model dir.
    """


class AdditionalModelFile(TypedDict, total=False):
    url: str
    target: str
    sha256: str
    size: int


# Keys are read by the download code below; "unpack-command" and "target-dir"
# are not identifiers, hence the functional form.
MlModel = TypedDict(
    "MlModel",
    {
        "id": int,
        "name": str,
        "url": str,
        "type": str,
        "unpack-command": str | None,
        "target-dir": str,
        "sha256": str,
        "size": int,
        "additional_files": list[AdditionalModelFile],
    },
    total=False,
)


ML_MODELS: list[MlModel] = [
    {
        # OpenCLIP ViT-B/32 trained by LAION on DataComp-XL (MIT licence):
        # the one image-text model, for tags, semantic search and similar
        # photos alike. Exported to ONNX by scripts/build_openclip_onnx.py
        # (image tower fp32, text tower as its README says) and mirrored to
        # the LibrePhotos Hugging Face repository; preprocess.json carries the
        # preprocessing and logit scale the runtime reads.
        "id": 19,
        "name": "openclip_vitb32",
        "url": "https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/visual.onnx",
        "type": MlTypes.CLIP,
        "unpack-command": None,
        "target-dir": "openclip_vitb32/visual.onnx",
        "sha256": "c9d49b8b6977dfae6a8fb1a97737ef1584438d3c35a1dbde639cbfc4c7d49041",
        "size": 351781180,
        "additional_files": [
            {
                "url": "https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/textual.onnx",
                "target": "openclip_vitb32/textual.onnx",
                "sha256": "4cfa3147fdae9f0b5254fe54e85e523f91650059f04f5236ddd1449f3632e306",
                "size": 254342952,
            },
            {
                "url": "https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/tokenizer.json",
                "target": "openclip_vitb32/tokenizer.json",
                "sha256": "d8b124290bc4bcd18cd3f72747f525e2a1d8c266cf3089e52da38ee417564ac5",
                "size": 2224053,
            },
            {
                "url": "https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/preprocess.json",
                "target": "openclip_vitb32/preprocess.json",
                "sha256": "7e9f33c6d9036d44b4642ea97ca172a681a01e34dbbb48f3bcda9b94b4b3c2cc",
                "size": 396,
            },
            {
                "url": "https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/LICENSE",
                "target": "openclip_vitb32/LICENSE",
                "sha256": "a1e0d3617ef5ee0da38a319f086f8c8a3a9e919a0d0e4a061226b4858bb10029",
                "size": 2615,
            },
        ],
    },
    {
        # InsightFace buffalo_* and antelopev2 bundles are licensed for
        # NON-COMMERCIAL RESEARCH USE ONLY, so they deliberately stay on their
        # upstream github.com/deepinsight release URLs and are NOT mirrored to
        # the LibrePhotos Hugging Face mirror.
        "id": 5,
        "name": "buffalo_sc",
        "url": "https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_sc.zip",
        "type": MlTypes.FACE_RECOGNITION,
        "unpack-command": "zip",
        "target-dir": "face_recognition/models/buffalo_sc",
        "sha256": "57d31b56b6ffa911c8a73cfc1707c73cab76efe7f13b675a05223bf42de47c72",
        "size": 14969382,
    },
    {
        "id": 7,
        "name": "buffalo_s",
        "url": "https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_s.zip",
        "type": MlTypes.FACE_RECOGNITION,
        "unpack-command": "zip",
        "target-dir": "face_recognition/models/buffalo_s",
        "sha256": "d85a87f503f691807cd8bb97128bdf7a0660326cd9cd02657127fa978bab8b5e",
        "size": 127607557,
    },
    {
        # Liquid AI's LFM2.5-VL-450M (ONNX export by onnx-community, 4-bit
        # weights, fp32 activations): the captioner. A vision-language model,
        # so the caption prompt can carry a person's name and the place. About
        # 0.9 GB of RAM while it captions. Always kept available, so turning
        # captioning on never waits for a download. The .onnx_data files are
        # the weights the small .onnx graphs point at and must keep their
        # names. Not the q4f16 export: its FastGelu nodes run in float16,
        # and not every ONNX Runtime CPU build has a float16 kernel for that
        # (NOT_IMPLEMENTED at session creation; seen on an ARM64 host).
        "id": 18,
        "name": "lfm2_vl_450m",
        "url": "https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/vision_encoder_q4.onnx",
        "type": MlTypes.CAPTIONING,
        "unpack-command": None,
        "target-dir": "lfm2_vl_450m/vision_encoder_q4.onnx",
        "sha256": "3457fe118939ecd52183660abafbbd32c810f41a0e8d1119a1f07ca2d4d9dcfc",
        "size": 184713,
        "additional_files": [
            {
                "url": "https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/vision_encoder_q4.onnx_data",
                "target": "lfm2_vl_450m/vision_encoder_q4.onnx_data",
                "sha256": "03171ff302af006d2e5f55f9c09531d7938565626334809c94e6de54afc840b5",
                "size": 61450240,
            },
            {
                "url": "https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/embed_tokens_q4.onnx",
                "target": "lfm2_vl_450m/embed_tokens_q4.onnx",
                "sha256": "f0d663cbf75fc6a0c7b9669177335139b0c5a63575c6413037d48501eea0c4a5",
                "size": 853,
            },
            {
                "url": "https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/embed_tokens_q4.onnx_data",
                "target": "lfm2_vl_450m/embed_tokens_q4.onnx_data",
                "sha256": "255994cbb7269ea24b43d3d57a7e64dcb54da69c77ea612f9c32af3dbb95158e",
                "size": 42991616,
            },
            {
                "url": "https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/decoder_model_merged_q4.onnx",
                "target": "lfm2_vl_450m/decoder_model_merged_q4.onnx",
                "sha256": "00b4c0ed1008194b6ed813e5d17724db122ef71e963197424022aaf93966515a",
                "size": 187425,
            },
            {
                "url": "https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/decoder_model_merged_q4.onnx_data",
                "target": "lfm2_vl_450m/decoder_model_merged_q4.onnx_data",
                "sha256": "0440e6e97953a70705ef1901cb1267bc80cb69ae7d4ca25010891c5770e989d5",
                "size": 260075520,
            },
            {
                "url": "https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/tokenizer.json",
                "target": "lfm2_vl_450m/tokenizer.json",
                "sha256": "d3f7877aa8c9ce603604f2cf78c280c24d8b6087c24669610f3391bcd3f703cf",
                "size": 3297554,
            },
        ],
    },
    {
        "id": 10,
        "name": "buffalo_m",
        "url": "https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_m.zip",
        "type": MlTypes.FACE_RECOGNITION,
        "unpack-command": "zip",
        "target-dir": "face_recognition/models/buffalo_m",
        "sha256": "d98264bd8f2dc75cbc2ddce2a14e636e02bb857b3051c234b737bf3b614edca9",
        "size": 275951529,
    },
    {
        "id": 12,
        "name": "buffalo_l",
        "url": "https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_l.zip",
        "type": MlTypes.FACE_RECOGNITION,
        "unpack-command": "zip",
        "target-dir": "face_recognition/models/buffalo_l",
        "sha256": "80ffe37d8a5940d59a7384c201a2a38d4741f2f3c51eef46ebb28218a7b0ca2f",
        "size": 288621354,
    },
    {
        "id": 13,
        "name": "antelopev2",
        "url": "https://github.com/deepinsight/insightface/releases/download/v0.7/antelopev2.zip",
        "type": MlTypes.FACE_RECOGNITION,
        "unpack-command": "zip",
        "target-dir": "face_recognition/models/antelopev2",
        "sha256": "8e182f14fc6e80b3bfa375b33eb6cff7ee05d8ef7633e738d1c89021dcf0c5c5",
        "size": 360662982,
    },
    {
        "id": 14,
        "name": "ppocrv6_tiny",
        "url": "https://huggingface.co/derneuere/librephotos_models/resolve/main/ppocrv6_tiny.tar.gz?download=true",
        "type": MlTypes.OCR,
        "unpack-command": "tar -zxC",
        "target-dir": "ocr/ppocrv6_tiny",
        "sha256": "7e534d86a0cb6335c769993f6fd9a29f752b6ed98e93f60808649870baa5440b",
        "size": 5713290,
    },
    {
        "id": 15,
        "name": "ppocrv6_small",
        "url": "https://huggingface.co/derneuere/librephotos_models/resolve/main/ppocrv6_small.tar.gz?download=true",
        "type": MlTypes.OCR,
        "unpack-command": "tar -zxC",
        "target-dir": "ocr/ppocrv6_small",
        "sha256": "241769eb7750b4a43141a509bee8ac6893517c8b41ec3b5e5c45bdd4fde47c21",
        "size": 26056538,
    },
    {
        "id": 16,
        "name": "ppocrv6_medium",
        "url": "https://huggingface.co/derneuere/librephotos_models/resolve/main/ppocrv6_medium.tar.gz?download=true",
        "type": MlTypes.OCR,
        "unpack-command": "tar -zxC",
        "target-dir": "ocr/ppocrv6_medium",
        "sha256": "21232b79847cd56d5cae801d3364f95e508b40bb0ce159f31687e63c63959a0b",
        "size": 100035886,
    },
    {
        "id": 20,
        "name": "bioclip2_nature",
        "url": "https://huggingface.co/derneuere/librephotos_models/resolve/main/bioclip2_nature/visual_int8.onnx",
        "type": MlTypes.NATURE,
        "unpack-command": None,
        "target-dir": "bioclip2_nature/visual_int8.onnx",
        "sha256": "90d1664b4adcf760723e09503e707d6444d952a1eb0c70f119a6358dc3540677",
        "size": 309117964,
        "additional_files": [
            {
                "url": "https://huggingface.co/derneuere/librephotos_models/resolve/main/bioclip2_nature/preprocess.json",
                "target": "bioclip2_nature/preprocess.json",
                "sha256": "b086d5441b52ecf57bff7f85cb67092ae391f87de2177792be297901a4dec0b3",
                "size": 555,
            },
            {
                "url": "https://huggingface.co/derneuere/librephotos_models/resolve/main/bioclip2_nature/LICENSE",
                "target": "bioclip2_nature/LICENSE",
                "sha256": "a8d48c87f39b50f070f727fe73641d8d9f62f9e8fd9b114f786aaf50cef12265",
                "size": 1372,
            },
        ],
    },
]


def _is_model_not_selected(value: object) -> bool:
    return not value or str(value).strip().lower() == "none"


def captioning_model_selected(value: object | None = None) -> bool:
    """Whether an admin picked a captioning model; "None" turns captioning off.

    ``value`` is a ``CAPTIONING_MODEL`` the caller has read already; without
    it the setting is read here.
    """
    if value is None:
        value = site_config.CAPTIONING_MODEL
    return not _is_model_not_selected(value)


def _is_model_selected(model: MlModel) -> bool:
    """Whether the deployment needs the model on disk (#2218).

    A feature that is turned off (environment flag or site setting) needs no
    model, so a small or offline install never fetches it. Turning it back on
    fetches it then: saving the site settings and the caption endpoint start
    the download, and the next scan chains it. Files already on disk stay.
    """
    model_type = model["type"]
    if model_type == MlTypes.CAPTIONING:
        return (
            feature_enabled("IMAGE_CAPTIONING")
            and captioning_model_selected()
            and (bool(site_config.CAPTIONS_ASKED_FOR) or captioning_model_exists())
        )
    if model_type == MlTypes.CLIP:
        # Tags, semantic search and similar photos: always needed.
        return True
    if model_type == MlTypes.FACE_RECOGNITION:
        return (
            feature_enabled("FACE_DETECTION")
            and model["name"] == site_config.FACE_RECOGNITION_MODEL
        )
    if model_type == MlTypes.OCR:
        return not _is_model_not_selected(site_config.OCR_MODEL) and (
            model["name"] == site_config.OCR_MODEL
        )
    if model_type == MlTypes.NATURE:
        return feature_enabled("NATURE_PACK")
    return True


def _iter_required_models() -> Iterator[MlModel]:
    for model in ML_MODELS:
        if _is_model_selected(model):
            yield model


def _get_download_target(model_folder: Path, model: MlModel) -> Path:
    if model["unpack-command"] == "tar -zxC":
        return model_folder / (model["target-dir"] + ".tar.gz")
    if model["unpack-command"] == "tar -xvf":
        return model_folder / (model["target-dir"] + ".tar")
    if model["unpack-command"] == "zip":
        return model_folder / (model["target-dir"] + ".zip")
    return model_folder / model["target-dir"]


def _model_target_exists(model_folder: Path, model: MlModel) -> bool:
    target_dir = model_folder / model["target-dir"]
    if not target_dir.exists():
        return False

    if model["type"] == MlTypes.FACE_RECOGNITION and (
        not any(target_dir.glob("*.onnx")) or any(target_dir.glob(_UNWRAP_PATTERN))
    ):
        return False

    # A tar bundle is unpacked file-by-file, so a crash mid-extraction can leave
    # target_dir present but incomplete. Require the four core OCR members so a
    # half-extracted bundle is not mistaken for a finished install.
    if model["type"] == MlTypes.OCR:
        required_files = ("det.onnx", "rec.onnx", "charset.txt", "config.json")
        if not all((target_dir / name).exists() for name in required_files):
            return False

    if model.get("additional_files"):
        for additional_file in model["additional_files"]:
            additional_target = model_folder / additional_file["target"]
            if not additional_target.exists():
                return False
    return True


def _unpack_archive(archive_path: Path, model_folder: Path, model: MlModel) -> None:
    """Unpack the archive so that ``model_folder / target-dir`` holds the model.

    ``model_folder`` is a staging directory (see download_model): a tar
    bundle names its members from the models root down, a zip holds the
    target directory's own files.
    """
    unpack_command = model["unpack-command"]
    if unpack_command == "tar -zxC":
        with tarfile.open(archive_path, mode="r:gz") as tar:
            tar.extractall(path=model_folder)
    elif unpack_command == "tar -xvf":
        with tarfile.open(archive_path, mode="r:") as tar:
            tar.extractall(path=model_folder)
    elif unpack_command == "zip":
        target_dir = model_folder / model["target-dir"]
        target_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(archive_path) as archive:
            archive.extractall(path=target_dir)
        _flatten_wrapper_dir(target_dir)


def _install_archive(model_folder: Path, model: MlModel) -> None:
    """Download, unpack and move the model's archive into place in one rename.

    Everything happens in a staging directory of its own next to the models,
    so two downloads of one model never share a file, and the target
    directory only ever appears whole: a crash mid-extraction leaves a
    staging directory, never a target that ``_model_target_exists`` takes
    for an installed model.
    """
    model_folder.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(dir=model_folder, prefix=f".{model['name']}."))
    try:
        archive_path = _get_download_target(staging / "archive", model)
        _download_file(model["url"], archive_path, model["name"], model.get("sha256"))
        unpacked = staging / "unpacked"
        _unpack_archive(archive_path, unpacked, model)
        staged = unpacked / model["target-dir"]
        if not staged.is_dir():
            raise OSError(
                f"the archive of {model['name']} holds no {model['target-dir']}"
            )
        _replace_dir(staged, model_folder / model["target-dir"])
    finally:
        shutil.rmtree(staging, ignore_errors=True)


def _replace_dir(staged: Path, target: Path) -> None:
    """Move ``staged`` to ``target``, setting aside what is there first.

    Not one ``os.replace``: a directory cannot replace a non-empty one. The
    target is only missing between the two renames.
    """
    target.parent.mkdir(parents=True, exist_ok=True)
    aside: Path | None = None
    if target.exists():
        aside = target.with_name(f".{target.name}.{uuid.uuid4().hex}.old")
        target.rename(aside)
    try:
        staged.rename(target)
    except OSError:
        # Another download of the same model got there between the renames.
        if not target.is_dir():
            raise
    finally:
        if aside is not None:
            shutil.rmtree(aside, ignore_errors=True)


def _flatten_wrapper_dir(target_dir: Path | str) -> None:
    """Lift the files out of a zip's lone top-level folder into target_dir.

    Most InsightFace bundles are flat, but antelopev2.zip and buffalo_m.zip
    wrap their .onnx files in a folder named after the model, so they land in
    face_recognition/models/<name>/<name>/ where FaceAnalysis never looks.
    """
    target_dir = Path(target_dir)
    if not target_dir.is_dir():
        return
    wrapper = next(target_dir.glob(_UNWRAP_PATTERN), None)
    if wrapper is None:
        entries = list(target_dir.iterdir())
        if len(entries) != 1 or not entries[0].is_dir():
            return
        wrapper = entries[0].rename(target_dir / f".{entries[0].name}.unwrap")
    for child in list(wrapper.iterdir()):
        child.rename(target_dir / child.name)
    wrapper.rmdir()


def _models_folder() -> Path:
    """Where every model is downloaded; the sidecars load them from the same place.

    Read from ``settings.MEDIA_ROOT`` on each call, so an overridden media root
    moves the models with it.
    """
    return Path(data_models_root(settings.MEDIA_ROOT))


def download_model(model: MlModel) -> None:
    model = model.copy()
    if not _is_model_selected(model):
        logger.info("Skipping unselected model %s", model["name"])
        return

    model_folder = _models_folder()
    with _model_download_lock(model_folder, model["name"]):
        _install_model(model_folder, model)


def _open_download_lock(model_folder: Path, model_name: str) -> IO[bytes]:
    lock_dir = model_folder / ".locks"
    lock_dir.mkdir(parents=True, exist_ok=True)
    return open(lock_dir / f"{model_name}.lock", "a+b")


@contextmanager
def _model_download_lock(model_folder: Path, model_name: str) -> Iterator[None]:
    """Hold the model's download lock, waiting while another download holds it.

    The startup download, a chained Download Models and a second worker can
    fetch one model at once. The second now waits for the first and then
    finds the model installed. An OS file lock, so a holder that dies drops it.
    """
    deadline = time.monotonic() + _LOCK_WAIT_SECONDS
    with _open_download_lock(model_folder, model_name) as handle:
        while not try_lock(handle) and time.monotonic() < deadline:
            time.sleep(_LOCK_POLL_SECONDS)
        yield


def _install_model(model_folder: Path, model: MlModel) -> None:
    if model["unpack-command"] == "zip":
        # Repairs installs unpacked before the wrapper folder was flattened,
        # which would otherwise fail the .onnx check and download again.
        _flatten_wrapper_dir(model_folder / model["target-dir"])

    if _model_target_exists(model_folder, model):
        logger.info("Model %s already downloaded", model["name"])
        return

    logger.info("Downloading model %s", model["name"])
    if model["unpack-command"]:
        _install_archive(model_folder, model)
    else:
        _download_file(
            model["url"],
            _get_download_target(model_folder, model),
            model["name"],
            model.get("sha256"),
        )

    _download_missing_additional_files(model_folder, model)


def _download_missing_additional_files(model_folder: Path, model: MlModel) -> None:
    for additional_file in model.get("additional_files") or []:
        additional_target = model_folder / additional_file["target"]
        if additional_target.exists():
            continue
        _download_file(
            additional_file["url"],
            additional_target,
            f"{model['name']} ({additional_file['target']})",
            additional_file.get("sha256"),
        )


def _log_download_progress(
    model_name: str, current_progress: int, total_size: int, previous_percentage: int
) -> int:
    if total_size <= 0:
        return previous_percentage
    percentage = math.floor((current_progress / total_size) * 100)
    if percentage != previous_percentage:
        logger.info(
            "Downloading %s: %s/%s (%s%%)",
            model_name,
            current_progress,
            total_size,
            percentage,
        )
    return percentage


@dataclass
class _Transfer:
    """What one file's download has received so far, across its attempts."""

    partial_path: Path
    hasher: hashlib._Hash | None
    received: int = 0
    total_size: int = 0
    is_decoded: bool = False

    def size_on_disk(self) -> int:
        try:
            return self.partial_path.stat().st_size
        except FileNotFoundError:
            return 0

    def restart(self) -> None:
        self.received = 0
        if self.hasher is not None:
            self.hasher = hashlib.sha256()


def _stream_to_partial(
    response: requests.Response, transfer: _Transfer, model_name: str
) -> None:
    block_size = 1024
    previous_percentage = -1

    with open(transfer.partial_path, "ab" if transfer.received else "wb") as target:
        for chunk in response.iter_content(chunk_size=block_size):
            if not chunk:
                continue
            checkpoint()
            target.write(chunk)
            if transfer.hasher is not None:
                transfer.hasher.update(chunk)
            transfer.received += len(chunk)
            previous_percentage = _log_download_progress(
                model_name, transfer.received, transfer.total_size, previous_percentage
            )


def _resume_headers(transfer: _Transfer) -> dict[str, str]:
    """Ask for the bytes after those received, unencoded so the offsets match.

    A body requests decompressed cannot be resumed: its offsets are not the
    server's. It is fetched again from the start.
    """
    if not transfer.received or transfer.is_decoded:
        return {}
    return {"Range": f"bytes={transfer.received}-", "Accept-Encoding": "identity"}


def _fetch_attempt(url: str, transfer: _Transfer, model_name: str) -> None:
    """Stream ``url`` into the partial file, from where the last attempt stopped."""
    if transfer.received != transfer.size_on_disk():
        transfer.restart()
    with requests.get(
        url,
        stream=True,
        allow_redirects=True,
        timeout=MODEL_DOWNLOAD,
        headers=_resume_headers(transfer),
    ) as response:
        # Error responses have a body too. Without this check a "404: Entry
        # not found" page gets written out as if it were the model.
        response.raise_for_status()
        if response.status_code != 206:
            # A whole body: the first attempt, or a server that ignores ranges.
            transfer.restart()
        content_length = int(response.headers.get("content-length", 0))
        transfer.total_size = (
            transfer.received + content_length if content_length else 0
        )
        # content-length describes the encoded body, so it only bounds the
        # bytes we wrote when requests did not decompress on the fly.
        content_encoding = response.headers.get("content-encoding", "identity").lower()
        transfer.is_decoded = content_encoding not in ("", "identity")
        _stream_to_partial(response, transfer, model_name)


def _fetch(url: str, transfer: _Transfer, model_name: str) -> None:
    for attempt in range(1, DOWNLOAD_ATTEMPTS + 1):
        try:
            _fetch_attempt(url, transfer, model_name)
            return
        except _TRANSIENT_ERRORS as error:
            if attempt == DOWNLOAD_ATTEMPTS:
                raise
            logger.warning(
                "Download of %s stopped after %s bytes (%s); attempt %s of %s next",
                model_name,
                transfer.received,
                type(error).__name__,
                attempt + 1,
                DOWNLOAD_ATTEMPTS,
            )
            time.sleep(_RETRY_BACKOFF_SECONDS * attempt)


def _check_size(transfer: _Transfer, model_name: str, url: str) -> None:
    if transfer.size_on_disk() != transfer.received:
        raise OSError(
            f"Incomplete download for {model_name}: {transfer.size_on_disk()} of "
            f"{transfer.received} bytes from {url} are on disk"
        )
    if transfer.total_size == 0:
        logger.info(
            "Downloaded %s: %s bytes (size unknown during transfer)",
            model_name,
            transfer.received,
        )
        return
    if not transfer.is_decoded and transfer.received != transfer.total_size:
        raise OSError(
            f"Incomplete download for {model_name}: got {transfer.received} of "
            f"{transfer.total_size} bytes from {url}"
        )


def _verify_checksum(
    hasher: hashlib._Hash | None,
    expected_sha256: str | None,
    model_name: str,
    url: str,
) -> None:
    if hasher is None:
        logger.debug("No sha256 pin for %s; skipping verification", model_name)
        return
    # A hasher only exists when a digest is pinned (see _download_file).
    assert expected_sha256 is not None

    actual_sha256 = hasher.hexdigest()
    expected = expected_sha256.lower()
    if actual_sha256 == expected:
        return

    # Named file plus both digests so the operator can tell a corrupted
    # download from a stale pin at a glance.
    message = (
        f"Checksum mismatch for {model_name} from {url}: "
        f"expected sha256 {expected}, got {actual_sha256}"
    )
    logger.error(message)
    raise ModelChecksumError(message)


def _download_file(
    url: str,
    target_path: Path | str,
    model_name: str,
    expected_sha256: str | None = None,
) -> None:
    """Download a single file with progress tracking.

    The download is streamed to a temporary sibling of its own (two downloads
    of one file never write the same one) and only moved into place once it
    completed successfully. Nothing that is not a fully downloaded file ever
    reaches ``target_path``, so a failed transfer cannot leave behind a
    corrupt archive or - worse, for models that are stored unpacked - a file
    that later checks happily accept as an installed model. A transfer cut by
    a network error is retried up to ``DOWNLOAD_ATTEMPTS`` times, asking for
    the rest of the file with a ``Range`` header.

    When ``expected_sha256`` is given, the digest is computed over the streamed
    bytes and compared before the file is moved into place (so archives are
    verified before they are unpacked and plain files before they land at their
    final path). A mismatch is treated exactly like any other failed download:
    the partial file is removed and nothing reaches ``target_path``. Entries
    without a pin skip verification so a future hashless entry cannot crash the
    download.
    """
    target_path = Path(target_path)
    target_path.parent.mkdir(parents=True, exist_ok=True)
    handle, partial_name = tempfile.mkstemp(
        dir=target_path.parent, prefix=f".{target_path.name}.", suffix=".part"
    )
    os.close(handle)
    transfer = _Transfer(
        Path(partial_name), hashlib.sha256() if expected_sha256 else None
    )

    try:
        _fetch(url, transfer, model_name)
        _check_size(transfer, model_name, url)
        _verify_checksum(transfer.hasher, expected_sha256, model_name, url)
        os.replace(transfer.partial_path, target_path)
    except Exception:
        transfer.partial_path.unlink(missing_ok=True)
        raise
    # What an older version left of a download cut short.
    target_path.with_name(target_path.name + ".part").unlink(missing_ok=True)


def _temporary_paths(model_folder: Path, model: MlModel) -> set[Path]:
    target = model_folder / model["target-dir"]
    additional = model.get("additional_files") or []
    return {
        *model_folder.glob(f".{model['name']}.*"),
        *target.parent.glob(f".{target.name}.*.old"),
        *(
            part
            for file in (
                target,
                *(model_folder / each["target"] for each in additional),
            )
            for part in file.parent.glob(f".{file.name}.*.part")
        ),
    }


def _last_written(path: Path) -> float:
    inside = path.rglob("*") if path.is_dir() else ()
    return max(entry.lstat().st_mtime for entry in (path, *inside))


def remove_abandoned_downloads() -> int:
    model_folder = _models_folder()
    removed = 0
    for model in ML_MODELS:
        if not _temporary_paths(model_folder, model):
            continue
        with _open_download_lock(model_folder, model["name"]) as handle:
            if try_lock(handle):
                removed += _remove_old(_temporary_paths(model_folder, model))
    if removed:
        logger.info("Removed %s abandoned model downloads", removed)
    return removed


def _remove_old(paths: set[Path]) -> int:
    cutoff = time.time() - ABANDONED_AFTER_SECONDS
    removed = 0
    for path in paths:
        try:
            if _last_written(path) > cutoff:
                continue
            if path.is_dir():
                shutil.rmtree(path)
            else:
                path.unlink()
        except OSError as error:
            logger.warning("Could not remove an abandoned model download: %s", error)
            continue
        removed += 1
    return removed


def _next_selected(tried: set[str]) -> MlModel | None:
    forget_site_switches()
    for model in ML_MODELS:
        if model["name"] not in tried and _is_model_selected(model):
            return model
    return None


def _try_download(model: MlModel, failures: list[str]) -> None:
    try:
        download_model(model)
    except _TRANSIENT_ERRORS as error:
        logger.warning(
            "Could not download model %s: the server did not answer after %s attempts (%s)",
            model["name"],
            DOWNLOAD_ATTEMPTS,
            type(error).__name__,
        )
        failures.append(f"{model['name']}: {error}")
    except OSError as error:
        if error.errno == errno.ENOSPC:
            logger.warning(
                "Could not download model %s: the disk is full", model["name"]
            )
        else:
            logger.exception("Failed to download model %s", model["name"])
        failures.append(f"{model['name']}: {error}")
    except Exception as error:
        logger.exception("Failed to download model %s", model["name"])
        failures.append(f"{model['name']}: {error}")


def _resume_recognition() -> None:
    from api.jobs.preparation import resume_recognition

    try:
        resume_recognition()
    except Exception:
        logger.exception("Could not queue the recognition the search model was for")


def _start_nature_embedding() -> None:
    from api.nature.embed import embed_nature_photos_for_everyone

    try:
        embed_nature_photos_for_everyone()
    except Exception:
        logger.exception("Could not queue the nature embedding")


def download_models(user: User, job_id: str | None = None) -> None:
    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_DOWNLOAD_MODELS, job_id)
    if lrj is None:
        return
    lrj.update_progress(current=0, target=len(ML_MODELS))

    model_folder = _models_folder()
    model_folder.mkdir(parents=True, exist_ok=True)

    failures: list[str] = []
    tried: set[str] = set()
    passed = 0
    while (model := _next_selected(tried)) is not None:
        tried.add(model["name"])
        _try_download(model, failures)
        passed = max(passed, ML_MODELS.index(model) + 1)
        lrj.update_progress(current=passed)
    lrj.update_progress(current=len(ML_MODELS))
    if search_model_exists():
        _resume_recognition()
    if nature_model_exists() and feature_enabled("NATURE_PACK"):
        _start_nature_embedding()

    if failures:
        ended = lrj.fail("Failed to download " + ", ".join(failures))
    else:
        ended = lrj.complete()
    if ended and _next_selected(tried) is not None:
        start_model_download(user)


def do_all_models_exist() -> bool:
    model_folder = _models_folder()
    for model in _iter_required_models():
        if not _model_target_exists(model_folder, model):
            return False
    return True


class DownloadProgress(NamedTuple):
    received_bytes: int
    total_bytes: int


def _newest_size(files: Iterable[Path]) -> int:
    found = []
    for path in files:
        try:
            if path.is_file():
                stat = path.stat()
                found.append((stat.st_mtime, stat.st_size))
        except FileNotFoundError:
            continue
    return max(found, default=(0.0, 0))[1]


def _files_received(model_folder: Path, model: MlModel) -> Iterator[tuple[int, int]]:
    if model["unpack-command"]:
        size = model["size"]
        staged = model_folder.glob(f".{model['name']}.*/archive/**/*")
        installed = _model_target_exists(model_folder, model)
        yield size if installed else min(_newest_size(staged), size), size
        return
    additional = model.get("additional_files") or []
    for target, size in (
        (model["target-dir"], model["size"]),
        *((each["target"], each["size"]) for each in additional),
    ):
        path = model_folder / target
        partial = path.parent.glob(f".{path.name}.*.part")
        yield size if path.exists() else min(_newest_size(partial), size), size


def download_progress() -> DownloadProgress:
    model_folder = _models_folder()
    files = [
        each
        for model in _iter_required_models()
        for each in _files_received(model_folder, model)
    ]
    return DownloadProgress(
        sum(received for received, _ in files), sum(size for _, size in files)
    )


def _models_of_type_exist(model_type: str) -> bool:
    model_folder = _models_folder()
    return all(
        _model_target_exists(model_folder, model)
        for model in ML_MODELS
        if model["type"] == model_type
    )


def captioning_model_exists() -> bool:
    return _models_of_type_exist(MlTypes.CAPTIONING)


SEARCH_MODEL_MISSING = "The search model is not downloaded."


def search_model_exists() -> bool:
    return _models_of_type_exist(MlTypes.CLIP)


def nature_model_exists() -> bool:
    return _models_of_type_exist(MlTypes.NATURE)


def nature_model_size() -> int:
    return sum(
        model.get("size", 0)
        + sum(extra.get("size", 0) for extra in model.get("additional_files", []))
        for model in ML_MODELS
        if model["type"] == MlTypes.NATURE
    )


def ocr_model_exists(name: str) -> bool:
    model_folder = _models_folder()
    return any(
        _model_target_exists(model_folder, model)
        for model in ML_MODELS
        if model["type"] == MlTypes.OCR and model["name"] == name
    )


# The features that run on a downloaded model, and that model's type. Face
# clustering, reverse geocoding and video import need none.
FEATURE_MODEL_TYPES: dict[Feature, str] = {
    "FACE_DETECTION": MlTypes.FACE_RECOGNITION,
    "IMAGE_CAPTIONING": MlTypes.CAPTIONING,
    "SCENE_CLASSIFICATION": MlTypes.CLIP,
    "NATURE_PACK": MlTypes.NATURE,
}


def feature_model_ready(
    feature: Feature, face_recognition_model: str, captioning_model: str
) -> bool | None:
    """Whether the model a feature runs on is on disk; None when it needs none.

    The two model settings are read by the caller with the others: of the
    face models only the selected one counts, and captioning with the model
    "None" runs on no model.
    """
    model_type = FEATURE_MODEL_TYPES.get(feature)
    if model_type is None:
        return None
    if model_type == MlTypes.CAPTIONING and _is_model_not_selected(captioning_model):
        return None
    model_folder = _models_folder()
    return all(
        _model_target_exists(model_folder, model)
        for model in ML_MODELS
        if model["type"] == model_type
        and (
            model_type != MlTypes.FACE_RECOGNITION
            or model["name"] == face_recognition_model
        )
    )


FETCHED_FOR_THEIR_OWN_JOB = frozenset({MlTypes.OCR, MlTypes.CAPTIONING})
MODEL_DOWNLOAD_PAUSE = timedelta(hours=6)


def latest_model_download() -> LongRunningJob | None:
    """The newest Download Models job, finished or not."""
    return (
        LongRunningJob.objects.filter(job_type=LongRunningJob.JOB_DOWNLOAD_MODELS)
        .order_by("-queued_at")
        .first()
    )


def _download_step(user: User) -> JobStep:
    return JobStep(LongRunningJob.JOB_DOWNLOAD_MODELS, download_models, (user,))


def missing_models_prerequisites(user: User) -> list[JobStep]:
    folder = _models_folder()
    missing = any(
        not _model_target_exists(folder, model)
        for model in _iter_required_models()
        if model["type"] not in FETCHED_FOR_THEIR_OWN_JOB
    )
    return [_download_step(user)] if missing else []


def model_download_failed_lately() -> bool:
    newest = latest_model_download()
    return (
        newest is not None
        and newest.failed
        and newest.finished_at is not None
        and newest.finished_at > timezone.now() - MODEL_DOWNLOAD_PAUSE
    )


def ocr_model_out_of_reach() -> bool:
    model = str(site_config.OCR_MODEL)
    return not ocr_model_exists(model) and model_download_failed_lately()


def download_missing_models(user: User) -> None:
    if not do_all_models_exist():
        start_model_download(user)


def ask_for_captioning_model() -> None:
    if not site_config.CAPTIONS_ASKED_FOR:
        site_config.CAPTIONS_ASKED_FOR = True


def ocr_model_prerequisites(user: User) -> list[JobStep]:
    model = site_config.OCR_MODEL
    if _is_model_not_selected(model) or ocr_model_exists(str(model)):
        return []
    return [_download_step(user)]


def captioning_model_prerequisites(user: User) -> list[JobStep]:
    """The model download to chain in front of a caption job, when it is needed.

    A fresh install, or captioning turned on again after #2218 skipped the
    files, has no captioner on disk yet.
    """
    return [] if captioning_model_exists() else [_download_step(user)]


def model_download_running() -> bool:
    return (
        LongRunningJob.objects.running()
        .filter(job_type=LongRunningJob.JOB_DOWNLOAD_MODELS)
        .exists()
    )


def start_model_download(user: User) -> bool:
    """Queue a Download Models job unless one is already queued or running.

    Returns True when a download is now running (just queued or already
    underway), False when it could not be queued.
    """
    if model_download_running():
        return True
    try:
        enqueue_job(user, LongRunningJob.JOB_DOWNLOAD_MODELS, download_models, user)
        return True
    except JobAlreadyRunning, QueueBusy:
        return True
    except Exception:
        logger.exception("Failed to queue the model download")
        return False
