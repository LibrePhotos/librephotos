import hashlib
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
DATA = ROOT / "apps/desktop/src-tauri/data"
OUT = DATA / "thing-vectors.bin"
MODEL_FILES = ("textual.onnx", "tokenizer.json", "preprocess.json")


def pinned_hashes():
    packs = json.loads((DATA / "model-packs.json").read_text(encoding="utf-8"))["packs"]
    files = next(p["files"] for p in packs if p["id"] == "smart-search")
    by_name = {f["name"]: f["sha256"] for f in files}
    return {name: by_name[name] for name in MODEL_FILES}


def main(folder):
    sys.path.insert(0, str(ROOT / "apps/backend"))
    import numpy as np

    from service.tags.openclip import openclip

    hashes = pinned_hashes()
    for name, expected in hashes.items():
        found = hashlib.sha256((folder / name).read_bytes()).hexdigest()
        if found != expected:
            sys.exit(f"{name} is not the file pinned in model-packs.json: {found}")
    openclip.TEXTUAL_PATH = str(folder / "textual.onnx")
    openclip.TOKENIZER_PATH = str(folder / "tokenizer.json")
    openclip.PREPROCESS_PATH = str(folder / "preprocess.json")
    entries = openclip.read_tag_file(openclip.TAGS_FILE).entries
    server = openclip.OpenCLIP()
    with tempfile.TemporaryDirectory() as cache:
        openclip.EMBEDDINGS_CACHE = str(Path(cache) / "tag_embeddings.npy")
        server._build_tag_embeddings(entries)
    made_from = [*hashes.values(), openclip.tag_list_hash(entries)]
    key = hashlib.sha256("\n".join(made_from).encode()).digest()
    OUT.write_bytes(key + server.tag_embeddings.astype("<f2").tobytes())
    print(f"{len(entries)} things, {OUT.stat().st_size} bytes -> {OUT}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage, in the backend's environment: generate.py <folder with openclip_vitb32>")
    main(Path(sys.argv[1]))
