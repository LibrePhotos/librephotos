import base64
import json
import sys
import zlib
from pathlib import Path
from types import SimpleNamespace

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / "apps/desktop/src-tauri/tests/ocr/fixture.json"
CHARSET = ROOT / "apps/desktop/src-tauri/data/ocr/ppocrv6_small.txt"
PACKS = ROOT / "apps/desktop/src-tauri/data/model-packs.json"
REC_SHAPE = (3, 48, 320)

sys.path.insert(0, str(ROOT / "apps/backend"))

from service.ocr.ppocr import crop, detect, engine, recognize

MAPS = [
    (160, 128, (160, 128), [((60, 30), (90, 14), 0, 0.9), ((60, 70), (100, 12), 3, 0.8), ((110, 105), (60, 16), -12, 0.7)]),
    (128, 160, (1333, 1777), [((64, 80), (110, 18), 45, 0.9), ((30, 20), (40, 10), 0, 0.6), ((100, 140), (12, 30), 0, 0.9)]),
    (192, 96, (4000, 1999), [((30, 20), (20, 20), 45, 0.9), ((90, 50), (120, 10), 8, 0.5), ((170, 20), (40, 12), 0, 0.95), ((4, 92), (40, 10), 0, 0.9)]),
    (96, 96, (640, 480), [((20, 20), (4, 4), 0, 0.9), ((60, 20), (3, 60), 20, 0.9), ((50, 70), (80, 30), -3, 0.46), ((95, 95), (20, 20), 0, 0.9)]),
    (128, 64, (128, 64), []),
]
RESIZES = [(32, 32), (100, 48), (15, 48), (45, 61), (45, 30), (17, 9)]
QUADS = [
    [[10, 10], [80, 10], [80, 30], [10, 30]],
    [[12, 20], [88, 33], [85, 52], [9, 39]],
    [[60, 5], [75, 5], [75, 80], [60, 80]],
    [[40, 12], [70, 42], [56, 56], [26, 26]],
    [[0, 70], [119, 60], [119, 88], [0, 89]],
    [[100, 2], [119, 2], [119, 4], [100, 4]],
    [[90, 80], [120, 80], [120, 90], [90, 90]],
]
SIZES = [(3000, 2000), (1600, 1200), (31, 5000), (1, 1), (4032, 3024), (640, 481), (1601, 16)]
LINES = [(300, 30), (4000, 20), (40, 40), (900, 30), (901, 30), (320, 48), (2000, 30), (100, 50), (120, 50), (60, 50), (61, 50), (62, 50), (63, 50), (64, 50)]
READS = [
    [("H", 0.9), ("H", 0.8), (None, 0.9), ("a", 0.7), ("l", 0.9), (None, 0.5), ("l", 0.6), ("o", 1.0)],
    [(" ", 0.9), ("é", 0.5), ("ß", 0.75), (" ", 0.9), ("合", 0.8), ("計", 0.9), ("€", 0.3)],
    [(None, 0.9), (None, 0.9)],
]
PAGES = [
    [(300, 10, 60, 20), (10, 14, 100, 22), (10, 60, 200, 20), (220, 55, 80, 24), (10, 34, 50, 12)],
    [(0, 0, 10, 10), (20, 5, 10, 10), (40, 10, 10, 10), (60, 15, 10, 10)],
]


def packed(array):
    return base64.b64encode(zlib.compress(np.ascontiguousarray(array, dtype=np.uint8).tobytes(), 9)).decode()


def probability_map(width, height, areas):
    out = np.zeros((height, width), dtype=np.float32)
    for centre, size, angle, value in areas:
        mask = np.zeros((height, width), dtype=np.uint8)
        cv2.fillPoly(mask, [cv2.boxPoints((centre, size, angle)).astype(np.int32)], 255)
        out = np.maximum(out, cv2.GaussianBlur(mask, (5, 5), 0).astype(np.float32) / 255 * value)
    return (out * 255).round().astype(np.uint8)


def picture(width, height):
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    waves = [np.sin(x / 7 + y / 11), np.sin(x / 3 - y / 5), np.cos(x * y / 400)]
    out = np.stack([(w * 100 + 128).clip(0, 255) for w in waves], axis=-1).astype(np.uint8)
    cv2.putText(out, "Text 42", (8, height // 2), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
    return out


def rules():
    pack = next(p for p in json.loads(PACKS.read_text(encoding="utf-8"))["packs"] if p["id"] == "text-in-pictures")
    s = pack["settings"]
    return SimpleNamespace(
        det_thresh=s["thresh"],
        det_box_thresh=s["boxThresh"],
        det_unclip_ratio=s["unclipRatio"],
        det_max_candidates=s["maxCandidates"],
    )


def found_boxes(config):
    for width, height, (to_width, to_height), areas in MAPS:
        values = probability_map(width, height, areas)
        boxes = detect.boxes_from_bitmap(values.astype(np.float32) / 255, config, to_width, to_height)
        yield {
            "width": width,
            "height": height,
            "values": packed(values),
            "to": [to_width, to_height],
            "boxes": [b.tolist() for b in boxes],
            "area": engine.text_area_fraction(boxes, to_height, to_width),
        }


def decoded(charset):
    for steps in READS:
        probs = np.zeros((len(steps), len(charset)), dtype=np.float32)
        classes = [0 if char is None else charset.index(char) for char, _ in steps]
        for row, cls, (_, value) in zip(probs, classes, steps, strict=True):
            row[cls] = value
        text, confidence = recognize.ctc_greedy_decode(probs, charset)
        yield {"steps": [[c, v] for c, (_, v) in zip(classes, steps, strict=True)], "text": text, "confidence": confidence}


def ordered(page):
    blocks = [
        {"text": f"block {i}", "box": [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], "confidence": 1.0}
        for i, (x, y, w, h) in enumerate(page)
    ]
    return {"blocks": page, "order": [int(b["text"].split()[1]) for b in engine.reading_order_sort(blocks)]}


def main():
    source = picture(45, 30)
    page = picture(120, 90)
    charset = ["", *CHARSET.read_text(encoding="utf-8").split("\n")[:-1], " "]
    lines = [np.zeros((h, w, 3), dtype=np.uint8) for w, h in LINES]
    by_aspect = sorted(range(len(lines)), key=lambda i: lines[i].shape[1] / lines[i].shape[0])
    crops = [crop.get_rotate_crop_image(page, quad) for quad in QUADS]
    fixture = {
        "maps": list(found_boxes(rules())),
        "source": {"width": 45, "height": 30, "data": packed(source)},
        "resizes": [{"width": w, "height": h, "data": packed(cv2.resize(source, (w, h)))} for w, h in RESIZES],
        "page": {"width": 120, "height": 90, "data": packed(page)},
        "crops": [
            {"quad": quad, "width": c.shape[1], "height": c.shape[0], "data": packed(c)}
            for quad, c in zip(QUADS, crops, strict=True)
        ],
        "sizes": [{"from": [w, h], "to": list(detect.compute_resize(h, w, 1600, 32))[::-1]} for w, h in SIZES],
        "lines": LINES,
        "batches": list(recognize.batches(by_aspect, lines, REC_SHAPE, recognize.DEFAULT_REC_BATCH_SIZE)),
        "widths": [recognize.line_width([line], REC_SHAPE) for line in lines],
        "classes": len(charset),
        "reads": list(decoded(charset)),
        "pages": [ordered(page) for page in PAGES],
    }
    body = ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in fixture.items())
    OUT.write_text(f"{{\n{body}\n}}\n", encoding="utf-8", newline="\n")
    print(f"{OUT}: {OUT.stat().st_size} bytes, {[len(m['boxes']) for m in fixture['maps']]} boxes")


if __name__ == "__main__":
    main()
