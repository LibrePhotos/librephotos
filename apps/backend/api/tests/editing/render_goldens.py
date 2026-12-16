import base64
import json
import math
from dataclasses import dataclass
from typing import Final

import numpy as np
import numpy.typing as npt

from api.editing.goldens import GOLDEN_PATH as GOLDENS
from api.editing.pipeline import render
from api.editing.recipe import Json, recipe_from_json
from api.editing.source import Source, SourceKind

GOLDEN_PATH: Final = GOLDENS.with_name("render_goldens.json")
FORMAT: Final = 1
MAX_SAMPLES: Final = 600


@dataclass(frozen=True)
class Scene:
    kind: SourceKind
    width: int
    height: int
    max: float


SCENES: Final = {
    "photo": Scene("srgb8", 160, 120, 1.0),
    "wide": Scene("srgb8", 2048, 24, 1.0),
    "wider": Scene("srgb8", 4000, 24, 1.0),
    "raw": Scene("linear16", 160, 120, 1.4),
    "raw_wide": Scene("linear16", 2048, 24, 1.4),
}

type Case = tuple[str, str, dict[str, Json], int | None]

CASES: Final[tuple[Case, ...]] = (
    ("default", "photo", {}, None),
    ("smaller", "photo", {}, 57),
    (
        "turned and flipped",
        "photo",
        {"geometry": {"orientation": 90, "flip_h": True}},
        None,
    ),
    (
        "straightened",
        "photo",
        {"geometry": {"straighten": 7.5, "flip_v": True}},
        100,
    ),
    (
        "cropped",
        "photo",
        {
            "geometry": {
                "orientation": 270,
                "straighten": -12,
                "crop": {"cx": 0.45, "cy": 0.55, "w": 0.5, "h": 0.4},
            }
        },
        None,
    ),
    (
        "mirrored, straightened and cropped beside the centre",
        "photo",
        {
            "geometry": {
                "flip_h": True,
                "straighten": 6,
                "crop": {"cx": 0.35, "cy": 0.6, "w": 0.4, "h": 0.5},
            }
        },
        None,
    ),
    (
        "light and colour",
        "photo",
        {
            "wb": {"temp": 25, "tint": -10},
            "light": {
                "exposure": 0.4,
                "contrast": 30,
                "highlights": -60,
                "shadows": 45,
                "blacks": -10,
            },
            "curve": {"master": [[0, 0.05], [0.4, 0.35], [1, 1]]},
            "color": {"vibrance": 40, "saturation": -10},
            "mixer": {"blue": {"hue": 30, "sat": 20, "lum": -25}},
            "grading": {"shadows": {"hue": 220, "sat": 40, "lum": 10}},
        },
        None,
    ),
    (
        "black and white",
        "photo",
        {
            "color": {"treatment": "bw"},
            "bw_mix": {"red": 40, "blue": -50},
            "vignette": {"amount": -60, "roundness": -40},
        },
        None,
    ),
    (
        "effects",
        "photo",
        {"effects": {"texture": 50, "clarity": 40, "dehaze": 35}},
        None,
    ),
    (
        "haze and grain",
        "photo",
        {
            "effects": {"dehaze": -40, "clarity": -60},
            "grain": {"amount": 70, "size": 40, "seed": 99},
            "vignette": {"amount": 50, "roundness": 60},
        },
        None,
    ),
    ("sharpened", "wide", {"detail": {"sharpen_amount": 90}}, None),
    (
        "sharpened and smaller",
        "wide",
        {"detail": {"sharpen_amount": 120, "sharpen_radius": 2.5}},
        1300,
    ),
    (
        "sharpened under a vignette and grain",
        "wide",
        {
            "detail": {"sharpen_amount": 140, "sharpen_radius": 2},
            "vignette": {"amount": -90, "midpoint": 20},
            "grain": {"amount": 60, "seed": 7},
        },
        None,
    ),
    (
        "less noise and sharpened above the preview's size",
        "wider",
        {"detail": {"nr_luminance": 70, "nr_color": 50, "sharpen_amount": 100}},
        None,
    ),
    ("less noise", "wide", {"detail": {"nr_luminance": 60}}, None),
    ("less colour noise", "wide", {"detail": {"nr_color": 80}}, None),
    ("raw", "raw", {"light": {"exposure": -0.5, "highlights": -70}}, None),
    (
        "raw detail",
        "raw_wide",
        {
            "light": {"exposure": 0.7},
            "effects": {"texture": 40},
            "detail": {"nr_luminance": 30, "nr_color": 40, "sharpen_amount": 40},
        },
        None,
    ),
)


def make_source(scene: Scene) -> Source:
    y, x, c = np.meshgrid(
        np.arange(scene.height, dtype=np.int64),
        np.arange(scene.width, dtype=np.int64),
        np.arange(3, dtype=np.int64),
        indexing="ij",
    )
    noise = (((x * 73856093) ^ (y * 19349663) ^ (c * 83492791)) >> 8) % 13 - 6
    ramps = np.where(
        c == 0,
        20 + x * 220 // scene.width,
        np.where(
            c == 1,
            30 + y * 200 // scene.height,
            40 + (x // 9 + y // 7) % 2 * 120,
        ),
    )
    codes = np.clip(ramps + noise, 0, 255)
    pixels = (
        codes.astype(np.uint8)
        if scene.kind == "srgb8"
        else (codes * 257).astype(np.uint16)
    )
    return Source(
        pixels=pixels,
        kind=scene.kind,
        max=scene.max,
        full_width=scene.width,
        full_height=scene.height,
    )


def sample_steps(width: int, height: int) -> tuple[int, int]:
    down = max(1, math.ceil(height / 24))
    across = max(1, math.ceil(width * math.ceil(height / down) / MAX_SAMPLES))
    return across, down


def sampled(picture: npt.NDArray[np.uint8]) -> npt.NDArray[np.uint8]:
    across, down = sample_steps(picture.shape[1], picture.shape[0])
    return np.ascontiguousarray(picture[::down, ::across])


def render_case(case: Case) -> npt.NDArray[np.uint8]:
    _, scene, recipe, long_edge = case
    return render(make_source(SCENES[scene]), recipe_from_json(recipe), long_edge)


def generate() -> dict[str, Json]:
    cases: list[Json] = []
    for case in CASES:
        name, scene, recipe, long_edge = case
        picture = render_case(case)
        height, width = picture.shape[:2]
        across, down = sample_steps(width, height)
        cases.append(
            {
                "name": name,
                "scene": scene,
                "recipe": {"version": 1, **recipe},
                "long_edge": long_edge,
                "width": width,
                "height": height,
                "across": across,
                "down": down,
                "pixels": base64.b64encode(sampled(picture).tobytes()).decode("ascii"),
            }
        )
    scenes: dict[str, Json] = {
        name: {"kind": s.kind, "width": s.width, "height": s.height, "max": s.max}
        for name, s in SCENES.items()
    }
    return {"format": FORMAT, "scenes": scenes, "cases": cases}


def golden_text() -> str:
    return json.dumps(generate(), indent=1) + "\n"
