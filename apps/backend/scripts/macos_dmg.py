from __future__ import annotations

import argparse
import sys
import time
from collections.abc import Mapping, Sequence
from pathlib import Path

BACKGROUND = (
    Path(__file__).resolve().parents[1] / "macos" / "disk-image" / "background.png"
)
APPLICATIONS = "Applications"
WINDOW_SIZE = (680, 440)
TITLE_BAR_HEIGHT = 28
WINDOW_PLACE = (240, 180)
APP_PLACE = (160, 230)
APPLICATIONS_PLACE = (520, 230)
ICON_SIZE = 128
TEXT_SIZE = 14
ATTEMPTS = 5
PAUSE_SECONDS = 5.0


def layout(app: Path) -> dict[str, object]:
    width, height = WINDOW_SIZE
    return {
        "format": "UDZO",
        "filesystem": "HFS+",
        "files": [str(app)],
        "symlinks": {APPLICATIONS: f"/{APPLICATIONS}"},
        "background": str(BACKGROUND),
        "default_view": "icon-view",
        "window_rect": (WINDOW_PLACE, (width, height + TITLE_BAR_HEIGHT)),
        "icon_locations": {app.name: APP_PLACE, APPLICATIONS: APPLICATIONS_PLACE},
        "icon_size": ICON_SIZE,
        "text_size": TEXT_SIZE,
        "show_toolbar": False,
        "show_sidebar": False,
        "show_status_bar": False,
        "show_tab_view": False,
        "show_pathbar": False,
    }


def build(target: Path, volume: str, settings: Mapping[str, object]) -> None:
    import dmgbuild

    for attempt in range(1, ATTEMPTS + 1):
        target.unlink(missing_ok=True)
        try:
            dmgbuild.build_dmg(str(target), volume, settings=dict(settings))
            return
        except dmgbuild.DMGError as error:
            if attempt == ATTEMPTS:
                raise
            print(f"dmgbuild: {error}; trying again", flush=True)
            time.sleep(PAUSE_SECONDS)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="A disk image that shows where to drag the app"
    )
    parser.add_argument("app", type=Path)
    parser.add_argument("target", type=Path)
    args = parser.parse_args(argv)
    app = args.app.resolve()
    build(args.target, app.stem, layout(app))
    return 0


if __name__ == "__main__":
    sys.exit(main())
