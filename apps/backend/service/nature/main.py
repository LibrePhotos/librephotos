from service._common import (
    MalformedRequest,
    create_app,
    json_fields,
    logger,
    serve_forever,
)
from service._web import ResponseReturnValue
from service.nature.bioclip.bioclip import MODEL_NAME, NatureEncoder

encoders: dict[str, NatureEncoder] = {}
log = logger("nature")


def unload_encoder() -> None:
    encoders.clear()


app = create_app(
    "nature",
    unload=unload_encoder,
    is_loaded=lambda: any(e.session is not None for e in encoders.values()),
)


def get_encoder() -> NatureEncoder:
    if MODEL_NAME not in encoders:
        encoders[MODEL_NAME] = NatureEncoder()
    return encoders[MODEL_NAME]


@app.route("/embed", methods=["POST"])
def embed() -> ResponseReturnValue:
    (imgs,) = json_fields("imgs")
    if not isinstance(imgs, list):
        raise MalformedRequest("imgs is not a list")
    embeddings = get_encoder().embed_images_raw(imgs)
    return {"imgs_emb": [None if e is None else e.tolist() for e in embeddings]}, 200


def serve() -> None:
    serve_forever(app, "nature")


if __name__ == "__main__":
    serve()
