"""Tags, search embeddings and query embeddings: OpenCLIP ViT-B/32.

LibrePhotos runs one image-text model, so one sidecar serves all of it: the
image tower tags a photo and gives its semantic-search embedding in the same
run (``/generate-tags`` with ``with_embedding``), re-embeds photos in batches
(``/clip-embeddings``, optionally with their tags) and the text tower turns a
search query into an embedding (``/query-embeddings``).
"""

import functools
import os
import threading

import numpy as np
from openclip.openclip import (
    DEFAULT_MAX_TAGS,
    DEFAULT_MIN_PROBABILITY,
    MODEL_NAME,
    OpenCLIP,
)

from service._common import (
    BackgroundLoad,
    create_app,
    json_fields,
    logger,
    serve_forever,
)
from service._web import ResponseReturnValue

MAX_TAGS = DEFAULT_MAX_TAGS
MIN_PROBABILITY = DEFAULT_MIN_PROBABILITY

tagger_instances: dict[str, OpenCLIP] = {}
query_encoders: dict[str, OpenCLIP] = {}
query_encoder_lock = threading.Lock()
QUERY_CACHE_SIZE = 256
log = logger("tags")


def unload_tagger() -> None:
    tagger_instances.clear()


def build_tag_embeddings() -> None:
    OpenCLIP().build_tag_embeddings()


tag_embeddings_build = BackgroundLoad(build_tag_embeddings, log)
TAG_EMBEDDINGS_LOADING = (
    "The Things model is still building its tag embeddings (first run only)"
)

app = create_app(
    "tags",
    unload=unload_tagger,
    is_loaded=lambda: bool(tagger_instances),
    loading=tag_embeddings_build.running,
)


def parse_tag_request() -> tuple[object, object, bool]:
    image_path, _confidence, tagging_model, with_embedding = json_fields(
        "image_path", confidence=0.4, tagging_model=None, with_embedding=False
    )
    return image_path, tagging_model or MODEL_NAME, bool(with_embedding)


def image_exists(image_path: object) -> bool:
    return isinstance(image_path, str) and os.path.isfile(image_path)


def get_tagger() -> OpenCLIP:
    """The model, built on first use and kept until /unload-model."""
    if MODEL_NAME not in tagger_instances:
        tagger_instances[MODEL_NAME] = OpenCLIP()
    return tagger_instances[MODEL_NAME]


def tag_embeddings_ready(tagger: OpenCLIP) -> bool:
    if tagger.is_loaded:
        return True
    if not tag_embeddings_build.running() and tagger.load_cached():
        return True
    tag_embeddings_build.start()
    return False


@app.route("/generate-tags", methods=["POST"])
def generate_tags() -> ResponseReturnValue:
    image_path, tagging_model, with_embedding = parse_tag_request()

    if tagging_model != MODEL_NAME:
        return {"error": f"Unknown tagging model {tagging_model!r}"}, 400

    # A missing file is bad input, not a broken model: answered before the
    # handler below, which drops the model and makes the next photo reload
    # it after any failure.
    if not image_exists(image_path):
        log.warning("image not found: %s", image_path)
        return {"error": "Image not found"}, 400

    tagger = get_tagger()
    if not tag_embeddings_ready(tagger):
        return {"error": TAG_EMBEDDINGS_LOADING, "code": "loading"}, 503
    try:
        return {
            "tags": tagger.predict(
                image_path,
                threshold=MIN_PROBABILITY,
                max_tags=MAX_TAGS,
                with_embedding=with_embedding,
            )
        }, 200
    except Exception as e:
        # A model that failed half-way through loading must not be reused.
        tagger_instances.pop(MODEL_NAME, None)
        log.error("Error processing image %s: %s", image_path, e)
        return {"error": "Failed to process image"}, 500


@app.route("/clip-embeddings", methods=["POST"])
def image_embeddings() -> ResponseReturnValue:
    """``{"imgs": [paths], "with_tags": bool}`` -> ``{"imgs_emb", "magnitudes"}``
    (and ``"tags"``), raw, one slot per path and ``null`` where the image
    cannot be read. The tags come from the same image-tower run."""
    imgs, with_tags = json_fields("imgs", with_tags=False)
    tagger = get_tagger()
    with_tags = bool(with_tags) and tag_embeddings_ready(tagger)
    embeddings = tagger.embed_images_raw(imgs)
    body: dict[str, object] = {
        "imgs_emb": [None if e is None else e.tolist() for e in embeddings],
        "magnitudes": [
            None if e is None else float(np.linalg.norm(e)) for e in embeddings
        ],
    }
    if with_tags:
        body["tags"] = [
            None
            if e is None
            else tagger.tags_for(e, threshold=MIN_PROBABILITY, max_tags=MAX_TAGS)
            for e in embeddings
        ]
    return body, 200


def get_query_encoder() -> OpenCLIP:
    with query_encoder_lock:
        if MODEL_NAME not in query_encoders:
            query_encoders[MODEL_NAME] = OpenCLIP()
        return query_encoders[MODEL_NAME]


@functools.lru_cache(maxsize=QUERY_CACHE_SIZE)
def query_embedding(query: str) -> tuple[tuple[float, ...], float]:
    embedding = get_query_encoder().embed_query(query)
    return tuple(embedding.tolist()), float(np.linalg.norm(embedding))


@app.route("/query-embeddings", methods=["POST"])
def query_embeddings() -> ResponseReturnValue:
    (query,) = json_fields("query")
    embedding, magnitude = query_embedding(str(query))
    return {"emb": list(embedding), "magnitude": magnitude}


def warm_up_queries() -> None:
    try:
        get_query_encoder().embed_query("photo")
    except Exception as error:
        log.warning("tags: the text tower is not loaded yet: %s", error)


def serve() -> None:
    warm_up_queries()
    serve_forever(app, "tags")


if __name__ == "__main__":
    serve()
