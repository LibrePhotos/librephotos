import argparse
import io
import re
import sys
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables.ttProgram import Program
from fontTools.varLib.instancer import instantiateVariableFont

FONT_DIR = Path(__file__).resolve().parents[2] / "packages/photo-editor/src/font"
STYLESHEET = FONT_DIR / "interfaceFont.css"
AXES = {"wght": (400, 700), "opsz": 14}
FEATURES = ["ccmp", "kern", "locl", "mark", "mkmk", "tnum"]
NO_HINTING = [
    "PUSHW[ ]",
    "511",
    "SCANCTRL[ ]",
    "PUSHB[ ]",
    "4",
    "SCANTYPE[ ]",
    "PUSHB[ ]",
    "0",
    "POP[ ]",
]
SMOOTH_AT_EVERY_SIZE = {0xFFFF: 0b1111}
FACE = re.compile(
    r'url\("\./([\w-]+\.woff2)[^"]*"\).*?unicode-range:([^;]+);', re.DOTALL
)


def code_points(ranges: str) -> set[int]:
    points: set[int] = set()
    for part in ranges.split(","):
        first, _, last = part.strip().removeprefix("U+").partition("-")
        points.update(range(int(first, 16), int(last or first, 16) + 1))
    return points


def interface_weights(source: Path) -> bytes:
    font = instantiateVariableFont(TTFont(source, recalcTimestamp=False), AXES)
    buffer = io.BytesIO()
    font.save(buffer)
    return buffer.getvalue()


def keep_shapes_unhinted(font: TTFont) -> None:
    font["prep"] = newTable("prep")
    font["prep"].program = Program()
    font["prep"].program.fromAssembly(NO_HINTING)
    font["maxp"].maxStackElements = max(font["maxp"].maxStackElements, 1)
    font["gasp"] = newTable("gasp")
    font["gasp"].version = 1
    font["gasp"].gaspRange = SMOOTH_AT_EVERY_SIZE


def write_subset(base: bytes, target: Path, points: set[int]) -> None:
    options = Options()
    options.layout_features = FEATURES
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.notdef_outline = True
    options.recalc_timestamp = False
    font = TTFont(io.BytesIO(base), recalcTimestamp=False)
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=points)
    subsetter.subset(font)
    keep_shapes_unhinted(font)
    font.flavor = "woff2"
    font.save(target)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Cut InterVariable.ttf into the woff2 files named in interfaceFont.css"
    )
    parser.add_argument(
        "source", type=Path, help="InterVariable.ttf from an Inter release"
    )
    base = interface_weights(parser.parse_args().source)
    for name, ranges in FACE.findall(STYLESHEET.read_text(encoding="utf-8")):
        write_subset(base, FONT_DIR / name, code_points(ranges))
        sys.stdout.write(f"{name}: {(FONT_DIR / name).stat().st_size} bytes\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
