import os

from librephotos.env import env_int, env_list, env_str
from librephotos.release_layout import current as _release_layout

from . import production as _production
from .production_noproxy import *  # noqa

# BASE_DIR is <root>/librephotos both in the source tree and inside the Nuitka
# distribution, so <root> is the backend checkout at build time and the
# directory next to librephotos.exe at run time. The frontend build and the
# collected static files live there: scripts/build_standalone.py collects into
# <root>/static before compiling, and the distribution is read-only at run
# time, so nothing writes to STATIC_ROOT once built.
_ROOT = os.path.dirname(BASE_DIR)  # noqa
STATIC_ROOT = os.path.join(_ROOT, "static")
STATICFILES_DIRS = [os.path.join(_ROOT, "frontend_build")]

# The browser talks to 127.0.0.1 and nothing rewrites Host on the way.
CSRF_TRUSTED_ORIGINS = env_list(
    "CSRF_TRUSTED_ORIGINS", ["http://localhost:8000", "http://127.0.0.1:8000"]
)

LIBRARY_ON_ANY_DRIVE = not env_str("PHOTOS")
if LIBRARY_ON_ANY_DRIVE:
    DATA_ROOT = PHOTOS = os.path.abspath(os.path.expanduser("~"))

_, _watch_help, _watch_type = _production.CONSTANCE_CONFIG["LIBRARY_WATCH"]
CONSTANCE_CONFIG = {
    **_production.CONSTANCE_CONFIG,
    "LIBRARY_WATCH": (True, _watch_help, _watch_type),
}

TASK_WORKERS = env_int("WORKER_CONCURRENCY", None)

INSTALL_TYPE = _release_layout().install_type
