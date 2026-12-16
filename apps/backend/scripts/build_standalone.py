"""Build the standalone LibrePhotos binary with Nuitka.

    python scripts/build_standalone.py [--skip-frontend] [--zip] [--output-dir DIR]

Needs a virtualenv with requirements.txt and requirements.standalone.txt
installed, a C compiler Nuitka can use (MSVC on Windows; it downloads the rest
itself) and, unless --skip-frontend, Node and Yarn for the frontend build.

The result is <output-dir>/librephotos/: librephotos.exe next to everything it
loads at run time. See librephotos/standalone.py for what the binary does.
"""

import argparse
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import sysconfig
import tempfile
import time
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
FRONTEND = BACKEND.parent / "frontend"
ENTRY = BACKEND / "librephotos_standalone.py"
DIST_NAME = "librephotos"

# The sidecars import their neighbours by bare name (``from openclip.openclip import
# ...``) because api.runtime.supervisor runs them as scripts with their own directory as
# sys.path[0]. Putting those directories on the compile-time path makes Nuitka
# compile the neighbours as the same top-level modules, so the imports resolve
# identically inside the binary. Only main.py is named through its package.
SIDECAR_DIRS = [
    BACKEND / "service" / name
    for name in (
        "exif",
        "face_recognition",
        "image_captioning",
        "nature",
        "ocr",
        "tags",
        "thumbnail",
    )
] + [BACKEND / "image_similarity"]

# Packages Django and friends import by name at run time (apps, backends,
# management commands, migrations, providers), which no static import graph
# reaches. Everything else is found by following the imports.
INCLUDE_PACKAGES = [
    "api",
    "librephotos",
    "nextcloud",
    "chunked_upload",
    "django",
    "rest_framework",
    "rest_framework_simplejwt",
    "constance",
    "corsheaders",
    "allauth",
    "whitenoise",
    "uvicorn",
    "a2wsgi",
    "psycopg",
    # Named as strings in the settings (LOGGING, REST_FRAMEWORK), or loaded
    # by name inside Django (PASSWORD_HASHERS' Argon2PasswordHasher).
    "concurrent_log_handler",
    "portalocker",
    "drf_spectacular",
    "argon2",
    "geographiclib",
    # Picks its backend (pystray._win32) by name at import.
    "pystray",
    "tzdata",
]

DISTRIBUTION_METADATA = [
    "django-allauth",
    "djangorestframework_simplejwt",
]

THING_NAMES = BACKEND / "api" / "search" / "thing_names.json"
APP_TEXTS = BACKEND / "app_texts"

# Non-Python files those packages read: templates, locale, static files, data.
INCLUDE_PACKAGE_DATA = [
    "django",
    "rest_framework",
    "allauth",
    "constance",
    "tzdata",
    "certifi",
]

# Never useful in the binary, and some of them drag in whole test frameworks.
NOFOLLOW = [
    "api.tests",
    "nextcloud.tests",
    "pytest",
    "_pytest",
    "IPython",
    "jupyter",
    "notebook",
    "tkinter",
    # Development only (requirements.dev.txt), which a build venv may have.
    "silk",
    "django_extensions",
    "coverage",
    # Not installed any more: insightface, scikit-learn and hdbscan, whose
    # plotting helpers imported it, are gone (#2856, #2858). Listed so an
    # optional import never compiles it back in.
    "matplotlib",
    "mpl_toolkits",
    "pip",
    "huggingface_hub",
    "pygments",
    "prompt_toolkit",
    "ipdb",
]

LINUX_NOFOLLOW = [
    "Xlib",
    "pystray._appindicator",
    "pystray._gtk",
    "pystray._util",
    "pystray._xorg",
]

# Packages shipped as bytecode instead of compiled C. The C compile is most of
# the build (5,713 files took 1 h 51 min on a 4-core GitHub runner) and its
# cache does not carry over between CI runs, so every module of C costs every
# build. These are pure Python that runs as fast as bytecode for a single-user
# server (it is what the Docker images run), and Nuitka's own configuration
# for them only decides what is included, which applies to bytecode too.
# Module counts from --generate-c-only.
BYTECODE_MODULES = [
    "django",  # 907
    "allauth",  # 838, mostly one module per login provider
    "psycopg",  # 83, the PostgreSQL driver (the standalone build runs SQLite)
    "rest_framework",  # 73
    "drf_spectacular",  # 36
    "numpy",
    "sentry_sdk",
    "PIL",
    "cryptography",
    "uvicorn",
    "oauthlib",
    "urllib3",
    "click",
    "geopy",
    "watchdog",
    "yaml",
    "requests",
    "sqlparse",
    "cffi",
    "pyvips",
    "constance",
    "rest_framework_simplejwt",
    "jsonschema",
    "attr",
    "portalocker",
    "jwt",
    "geographiclib",
    "h11",
    "whitenoise",
    "charset_normalizer",
    "referencing",
    "a2wsgi",
    "idna",
    "asgiref",
    "uritemplate",
    "corsheaders",
    "argon2",
    "concurrent_log_handler",
    "pillow_heif",
    "tokenizers",
    "six",
]
MIGRATION_BYTECODE_MODULES = ["api.migrations", "chunked_upload.migrations"]
MACOS_BYTECODE_MODULES = [
    "AppKit",
    "Foundation",
    "CoreFoundation",
    "LocalAuthentication",
    "Security",
    "WebKit",
    "objc",
    "PyObjCTools",
]

# Wheels whose executables the binary puts on PATH (librephotos.standalone).
BUNDLED_BINARY_DIRS = {
    "exiftool_bin": Path("exiftool_bin"),
    "ffmpeg_bin": Path("ffmpeg_bin"),
}

# Source files that must exist on disk next to their compiled module: simplejwt's
# 0011_linearizes_history migration lists its own directory for "000*.py" and
# resolves __file__ strictly. Nuitka refuses .py files as data, so they are
# copied in afterwards; the compiled modules still take precedence on import.
SOURCE_FILES_ON_DISK = [
    Path("rest_framework_simplejwt") / "token_blacklist" / "migrations",
]


def run(command, **kwargs):
    print("+", " ".join(str(part) for part in command), flush=True)
    subprocess.run(command, check=True, **kwargs)


def build_frontend():
    yarn = shutil.which("yarn") or shutil.which("yarn.cmd")
    if yarn is None:
        sys.exit("yarn not found; install Node and Yarn or pass --skip-frontend")
    run(
        [yarn, "install", "--frozen-lockfile", "--network-timeout", "600000"],
        cwd=FRONTEND,
    )
    run([yarn, "build"], cwd=FRONTEND)


def stage_frontend():
    dist = FRONTEND / "dist"
    if not (dist / "index.html").exists():
        sys.exit(f"no frontend build at {dist}; run without --skip-frontend")
    target = BACKEND / "frontend_build"
    shutil.rmtree(target, ignore_errors=True)
    shutil.copytree(dist, target)
    return target


def collect_static():
    """collectstatic into <backend>/static, where the settings look at run time.

    The settings module creates the data and log directories and a secret key
    on import, so point it at a scratch directory rather than the developer's
    real one.
    """
    scratch = Path(tempfile.mkdtemp(prefix="librephotos-build-"))
    env = {
        **os.environ,
        "DJANGO_SETTINGS_MODULE": "librephotos.settings.standalone",
        "BASE_DATA": str(scratch),
        "BASE_LOGS": str(scratch / "logs"),
        "SECRET_KEY": "build",
    }
    shutil.rmtree(BACKEND / "static", ignore_errors=True)
    run(
        [sys.executable, "manage.py", "collectstatic", "--noinput", "--clear"],
        cwd=BACKEND,
        env=env,
    )
    shutil.rmtree(scratch, ignore_errors=True)
    return BACKEND / "static"


# `name = LazyModule("pkg")` (api/lazy_import.py) imports pkg by a string on
# first use, which Nuitka's import analysis never sees: imagehash was missing
# from every build until 1.5.0, so the Windows binary computed no perceptual
# hashes and found no duplicates. Each target is named to Nuitka explicitly.
_LAZY_MODULE = re.compile(r"""\bLazyModule\(\s*["']([A-Za-z0-9_.]+)["']""")
_LAZY_SOURCE_DIRS = ("api", "librephotos", "service", "image_similarity", "nextcloud")


def lazy_module_targets():
    """The modules the backend imports through LazyModule, sorted."""
    targets = set()
    for top in _LAZY_SOURCE_DIRS:
        for path in (BACKEND / top).rglob("*.py"):
            if "tests" in path.relative_to(BACKEND).parts:
                continue
            targets.update(_LAZY_MODULE.findall(path.read_text(encoding="utf-8")))
    return sorted(targets)


def nuitka_command(output_dir, jobs, version, cache=True, report=None):
    command = [
        sys.executable,
        "-m",
        "nuitka",
        "--mode=app" if sys.platform == "darwin" else "--standalone",
        "--assume-yes-for-downloads",
        f"--output-dir={output_dir}",
        f"--output-filename={DIST_NAME}",
        "--python-flag=-u",
        # `manage shell -c` passes -c through argv, which Nuitka's guard against
        # a program re-running itself otherwise refuses.
        "--no-deployment-flag=self-execution",
        "--lto=no",
    ]
    command += platform_options(version)
    if jobs:
        command.append(f"--jobs={jobs}")
    if not cache:
        command.append("--disable-cache=all")
    if report:
        command.append(f"--report={report}")
    icon = BACKEND / "installer" / "librephotos.ico"
    if sys.platform == "win32" and icon.exists():
        command.append(f"--windows-icon-from-ico={icon}")
    command += [f"--include-package={name}" for name in INCLUDE_PACKAGES]
    command += [f"--include-package-data={name}" for name in INCLUDE_PACKAGE_DATA]
    command += [
        f"--include-distribution-metadata={name}" for name in DISTRIBUTION_METADATA
    ]
    command += [f"--nofollow-import-to={name}" for name in NOFOLLOW]
    if sys.platform == "linux":
        command += [f"--nofollow-import-to={name}" for name in LINUX_NOFOLLOW]
    bytecode = (
        BYTECODE_MODULES
        + MIGRATION_BYTECODE_MODULES
        + (MACOS_BYTECODE_MODULES if sys.platform == "darwin" else [])
    )
    command += [f"--noinclude-custom-mode={name}:bytecode" for name in bytecode]
    for directory in SIDECAR_DIRS:
        module = directory.relative_to(BACKEND).as_posix().replace("/", ".")
        command.append(f"--include-module={module}.main")
    command.append("--include-module=service.onnx_session")
    command.append("--include-module=service._common")
    command += [f"--include-module={name}" for name in lazy_module_targets()]
    # The tag vocabulary is looked up two directories above the tagger
    # modules, which compile as top-level packages: that is the distribution root.
    command.append(
        f"--include-data-files={BACKEND / 'service' / 'tags' / 'tags.txt'}=tags.txt"
    )
    command.append(f"--include-data-files={THING_NAMES}=api/search/thing_names.json")
    command.append(f"--include-data-dir={APP_TEXTS}={APP_TEXTS.name}")
    command.append(str(ENTRY))
    return command


def platform_options(version):
    if sys.platform != "win32":
        return []
    return [
        "--company-name=LibrePhotos",
        "--product-name=LibrePhotos",
        f"--product-version={version}",
        "--file-description=LibrePhotos",
        "--windows-console-mode=attach",
    ]


def built_folder(output_dir):
    if sys.platform != "darwin":
        return output_dir / f"{ENTRY.stem}.dist"
    bundles = sorted(
        bundle
        for bundle in output_dir.glob("*.app")
        if bundle.name != "LibrePhotos Server.app"
    )
    if len(bundles) != 1:
        sys.exit(
            f"expected one app bundle from Nuitka in {output_dir}, found {bundles}"
        )
    return bundles[0] / "Contents" / "MacOS"


def compile_binary(output_dir, jobs, version, cache=True, report=None):
    env = {
        **os.environ,
        "PYTHONPATH": os.pathsep.join(
            [str(directory) for directory in SIDECAR_DIRS]
            + [p for p in os.environ.get("PYTHONPATH", "").split(os.pathsep) if p]
        ),
    }
    run(nuitka_command(output_dir, jobs, version, cache, report), cwd=BACKEND, env=env)
    built = built_folder(output_dir)
    dist = output_dir / DIST_NAME
    shutil.rmtree(dist, ignore_errors=True)
    # Right after linking, the virus scanner still holds the new binary open
    # for a moment and the rename is refused; it goes through a few seconds later.
    for attempt in range(10):
        try:
            built.rename(dist)
            break
        except PermissionError:
            if attempt == 9:
                raise
            time.sleep(3)
    if sys.platform == "darwin":
        shutil.rmtree(built.parents[1])
    return dist


def copy_tree(source, target):
    shutil.copytree(
        source,
        target,
        dirs_exist_ok=True,
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc"),
    )


def build_info(version):
    """The release and commit librephotos/standalone.py reports at run time.

    The default 0.0.0 is a build nobody versioned; it says "dev", as an
    untagged image does, rather than pass for a release.
    """
    git_hash = ""
    try:
        completed = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=BACKEND,
            capture_output=True,
            text=True,
        )
        if completed.returncode == 0:
            git_hash = completed.stdout.strip()
    except OSError:
        pass
    return {
        "version": "" if version == "0.0.0" else version,
        "git_hash": git_hash or os.environ.get("GITHUB_SHA", "")[:9],
    }


WINDOWS_DOCS_URL = "https://docs.librephotos.com/docs/installation/windows-standalone"
WINDOWS_ADMIN_DOCS_URL = (
    "https://docs.librephotos.com/docs/installation/windows-administrators"
)

# For people who open the zip and look for what to do (#2320). It follows
# apps/docs/docs/installation/windows-standalone.md.
START_HERE_TEXT = f"""\
LibrePhotos for Windows

Starting
  Double-click librephotos.exe. LibrePhotos runs in the background with an
  icon in the notification area (bottom right, maybe behind the ^ arrow)
  and opens in a window of its own (an app window of Microsoft Edge, Chrome
  or Brave; a tab of your browser if none of them is installed).
  On the first start, create the admin account on the setup screen, then
  set the scan directory of your user to the folder with your photos and
  start a scan. The machine learning models are downloaded on the first
  scan. Step by step: {WINDOWS_ADMIN_DOCS_URL}#running-it

Where your library is
  Your photos stay where they are. The database, thumbnails, models and
  logs are in %LOCALAPPDATA%\\LibrePhotos (tray menu: More, Open data folder;
  --data-dir chooses another place), not in this program folder.

Updating, backing up, uninstalling
  LibrePhotos updates itself: when a new release is out, right-click its
  tray icon and choose Download LibrePhotos <version>, then Restart to update.
  By hand, and for the steps below, quit it first: choose Quit LibrePhotos in
  the account menu (top right) or in the tray menu.
  Updating:     {WINDOWS_DOCS_URL}#updating
  Backing up:   {WINDOWS_DOCS_URL}#backing-up
  Uninstalling: {WINDOWS_DOCS_URL}#uninstalling

Commands
  librephotos.exe --help lists the options. librephotos.exe manage <cmd>
  runs any manage.py command, e.g. manage createadmin; options such as
  --data-dir come before manage. See
  {WINDOWS_ADMIN_DOCS_URL}#running-a-command
"""


LINUX_DOCS_URL = "https://docs.librephotos.com/docs/installation/linux"
LINUX_START_HERE_TEXT = f"""\
LibrePhotos for Linux

Starting
  ./librephotos starts it and opens it in your browser.
  ./librephotos app-menu on puts it in your app menu and makes the command
  librephotos. The install script does that by itself.

Where your library is
  Your photos stay where they are. The database, thumbnails, models and logs
  are in ~/.local/share/LibrePhotos (--data-dir chooses another place), not
  in this folder.

Updating, backing up, uninstalling
  LibrePhotos tells you when a new release is out, and updates itself.
  Updating:     {LINUX_DOCS_URL}#updating
  Backing up:   {LINUX_DOCS_URL}#backing-up
  Uninstalling: ./uninstall.sh, see {LINUX_DOCS_URL}#uninstalling

Commands
  ./librephotos --help lists the options. ./librephotos manage <cmd> runs any
  manage.py command, e.g. manage changepassword.
"""


def stage_start_here(dist):
    if sys.platform == "darwin":
        return
    text = START_HERE_TEXT
    if sys.platform == "linux":
        text = LINUX_START_HERE_TEXT
        shutil.copy(BACKEND / "linux" / "uninstall.sh", dist / "uninstall.sh")
        (dist / "uninstall.sh").chmod(0o755)
    (dist / "START_HERE.txt").write_text(text, encoding="utf-8")


def release_files(dist):
    """The distribution's top-level entries, build_info.json included."""
    return sorted({entry.name for entry in dist.iterdir()} | {"build_info.json"})


def copy_bundled_binaries(site_packages, dist):
    for source, target in BUNDLED_BINARY_DIRS.items():
        source_dir = site_packages / Path(source)
        if not source_dir.is_dir():
            sys.exit(f"{source_dir} is missing; is requirements.txt installed?")
        copy_tree(source_dir, dist / target)


def copy_source_files(site_packages, dist):
    for directory in SOURCE_FILES_ON_DISK:
        (dist / directory).mkdir(parents=True, exist_ok=True)
        for source in (site_packages / directory).glob("*.py"):
            shutil.copy(source, dist / directory / source.name)


def stage_runtime_files(dist, frontend_build, static, version):
    copy_tree(frontend_build, dist / "frontend_build")
    copy_tree(static, dist / "static")
    site_packages = Path(sysconfig.get_paths()["purelib"])
    copy_bundled_binaries(site_packages, dist)
    copy_source_files(site_packages, dist)
    for name in ("LICENSE", "README.md"):
        shutil.copy(BACKEND / name, dist / name)
    stage_start_here(dist)
    # Read back by librephotos/standalone.py (BUILD_INFO_NAME). Last, so its
    # list of the release's top-level entries is complete: the updater deletes
    # an old program folder only when it holds exactly those (#2788).
    info = {**build_info(version), "files": release_files(dist)}
    (dist / "build_info.json").write_text(json.dumps(info), encoding="utf-8")


# Written next to the zips and attached to the release with them (#2317).
CHECKSUMS_NAME = "SHA256SUMS"


def checksums_name():
    if sys.platform == "win32":
        return CHECKSUMS_NAME
    return f"{CHECKSUMS_NAME}-{platform_suffix()}"


def platform_suffix():
    machine = platform.machine().lower()
    arch = {"amd64": "x64", "x86_64": "x64", "arm64": "arm64", "aarch64": "arm64"}.get(
        machine, machine
    )
    system = {"win32": "windows", "darwin": "macos"}.get(sys.platform, sys.platform)
    return f"{system}-{arch}"


def archive_names(version, suffix):
    """The zip's file names without .zip: the versioned one first, which says
    which release a downloaded file is, then the stable alias that the docs'
    and the landing page's releases/latest/download link names (#2318). A
    build nobody versioned (0.0.0) only gets the alias."""
    stable = f"{DIST_NAME}-{suffix}"
    if version == "0.0.0":
        return [stable]
    return [f"{DIST_NAME}-{version}-{suffix}", stable]


def sha256_of(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(2**20), b""):
            digest.update(block)
    return digest.hexdigest()


def write_checksums(paths, target):
    """SHA256SUMS in sha256sum's format, which `sha256sum -c` reads back and
    Get-FileHash's output can be compared with (#2317)."""
    lines = [f"{sha256_of(path)}  {Path(path).name}\n" for path in paths]
    target.write_text("".join(lines), encoding="utf-8", newline="\n")
    return target


def archive(dist, output_dir, version):
    """Zip the distribution once and copy it under the alias; write SHA256SUMS
    for both next to them. Returns the zips, the versioned one first."""
    first, *aliases = archive_names(version, platform_suffix())
    path = Path(
        shutil.make_archive(
            str(output_dir / first), "zip", root_dir=output_dir, base_dir=dist.name
        )
    )
    paths = [path]
    for alias in aliases:
        paths.append(Path(shutil.copyfile(path, output_dir / f"{alias}.zip")))
    checksums = write_checksums(paths, output_dir / checksums_name())
    for written in (*paths, checksums):
        print(f"archive: {written} ({os.path.getsize(written) / 2**20:.0f} MB)")
    return paths


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "--skip-frontend", action="store_true", help="reuse apps/frontend/dist"
    )
    parser.add_argument(
        "--zip", action="store_true", help="also write a zip next to the build"
    )
    parser.add_argument(
        "--output-dir", type=Path, default=BACKEND / "build" / "standalone"
    )
    parser.add_argument(
        "--jobs", type=int, help="parallel C compilations (default: all cores)"
    )
    parser.add_argument(
        "--version", default="0.0.0", help="numeric X.Y.Z stamped into the executable"
    )
    parser.add_argument(
        "--no-cache",
        action="store_true",
        help="build without Nuitka's caches; CI uses it, see standalone-windows.yml",
    )
    parser.add_argument(
        "--report", type=Path, help="write Nuitka's compilation report (XML) here"
    )
    args = parser.parse_args()

    if not args.skip_frontend:
        build_frontend()
    frontend_build = stage_frontend()
    static = collect_static()
    output_dir = args.output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    dist = compile_binary(
        output_dir,
        args.jobs,
        args.version,
        cache=not args.no_cache,
        report=args.report.resolve() if args.report else None,
    )
    stage_runtime_files(dist, frontend_build, static, args.version)
    if sys.platform == "darwin":
        package_macos(dist, output_dir, args.version)
        return
    from windows_signing import sign_folder

    sign_folder(dist)
    print(f"built: {dist}")
    if args.zip:
        archive(dist, output_dir, args.version)


def package_macos(dist, output_dir, version):
    from macos_bundle import package

    suffix = platform_suffix()
    assets = package(dist, output_dir, version, archive_names(version, suffix), suffix)
    checksums = write_checksums(assets, output_dir / checksums_name())
    for written in (*assets, checksums):
        print(f"archive: {written} ({os.path.getsize(written) / 2**20:.0f} MB)")


if __name__ == "__main__":
    main()
