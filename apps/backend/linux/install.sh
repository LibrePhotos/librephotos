#!/bin/sh
set -eu

releases=${LIBREPHOTOS_RELEASES:-https://github.com/LibrePhotos/librephotos/releases}
folder=${LIBREPHOTOS_FOLDER:-$HOME/.local/opt/librephotos}
version=""
start=1
work=""

usage() {
  echo "usage: install.sh [--version=1.9.0] [--no-start]"
  echo "Installs LibrePhotos for you alone in $folder, or updates it."
  echo "Your library in ${XDG_DATA_HOME:-$HOME/.local/share}/LibrePhotos stays as it is."
}

fail() {
  echo "LibrePhotos: $1" >&2
  exit 1
}

clean_up() {
  if [ ! -e "$folder" ] && [ -f "$folder-old/build_info.json" ]; then
    mv "$folder-old" "$folder"
  fi
  if [ -n "$work" ]; then
    rm -rf "$work"
  fi
}

architecture() {
  case "$(uname -m)" in
    x86_64 | amd64) echo x64 ;;
    aarch64 | arm64) echo arm64 ;;
    *) fail "there is no build for a $(uname -m) processor. Use Docker instead: https://docs.librephotos.com/docs/installation/standard-install" ;;
  esac
}

check_computer() {
  [ "$(uname -s)" = Linux ] || fail "this script is for Linux"
  [ "$(id -u)" != 0 ] || [ -n "${LIBREPHOTOS_ALLOW_ROOT:-}" ] || fail "run this without sudo: LibrePhotos is installed for you alone"
  libc=$(getconf GNU_LIBC_VERSION 2>/dev/null) || true
  libc=${libc##* }
  [ -n "$libc" ] || fail "this system has no glibc. Use Docker instead"
  oldest=$(printf '%s\n2.35\n' "$libc" | sort -V | head -n 1)
  [ "$oldest" = 2.35 ] || fail "this system is too old: LibrePhotos needs glibc 2.35 (Ubuntu 22.04, Debian 12, Fedora 36 or newer), and this is $libc"
  command -v perl >/dev/null 2>&1 || fail "install the package perl first. LibrePhotos needs it to read your photos"
}

download() {
  if command -v curl >/dev/null 2>&1; then
    curl -fL --retry 3 --progress-bar -o "$2" "$1"
  elif command -v wget >/dev/null 2>&1; then
    wget -q --show-progress -O "$2" "$1"
  else
    fail "install curl or wget first"
  fi
}

unpack() {
  if command -v unzip >/dev/null 2>&1; then
    unzip -q "$1" -d "$2"
  elif command -v bsdtar >/dev/null 2>&1; then
    bsdtar -xf "$1" -C "$2"
  elif command -v python3 >/dev/null 2>&1; then
    python3 - "$1" "$2" <<'PYTHON'
import os
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1]) as archive:
    for entry in archive.infolist():
        path = archive.extract(entry, sys.argv[2])
        mode = entry.external_attr >> 16
        if mode and not entry.is_dir():
            os.chmod(path, mode)
PYTHON
  else
    fail "install unzip first"
  fi
}

running() {
  for process in /proc/[0-9]*; do
    case "$(readlink "$process/exe" 2>/dev/null || true)" in
      "$folder"/*) return 0 ;;
    esac
  done
  return 1
}

check_folder() {
  for place in "$folder" "$folder-old"; do
    if [ -e "$place" ] && [ ! -f "$place/build_info.json" ]; then
      fail "$place is not a LibrePhotos program folder. Move it away first"
    fi
  done
}

put_in_place() {
  if [ -e "$folder" ]; then
    rm -rf "$folder-old"
    mv "$folder" "$folder-old"
  fi
  mv "$work/unpacked/librephotos" "$folder" || fail "could not put it in $folder. Nothing changed"
}

start_it() {
  if [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    echo "Start it with: $folder/librephotos"
    return
  fi
  cd "$HOME"
  setsid "$folder/librephotos" >/dev/null 2>&1 </dev/null &
  echo "LibrePhotos opens in your browser in a moment."
}

main() {
  for argument in "$@"; do
    case "$argument" in
      --version=*) version=${argument#--version=} ;;
      --no-start) start=0 ;;
      -h | --help)
        usage
        exit 0
        ;;
      *)
        usage >&2
        exit 2
        ;;
    esac
  done

  check_computer
  check_folder
  if running; then
    fail "LibrePhotos is open. Quit it first, then run this again."
  fi

  machine=$(architecture)
  archive="librephotos-linux-$machine.zip"
  sums="SHA256SUMS-linux-$machine"
  if [ -n "$version" ]; then
    from="$releases/download/$version"
  else
    from="$releases/latest/download"
  fi

  trap clean_up EXIT
  trap 'exit 1' HUP INT TERM
  mkdir -p "$(dirname "$folder")"
  work=$(mktemp -d "$(dirname "$folder")/.librephotos-install.XXXXXX")

  echo "Downloading LibrePhotos"
  download "$from/$archive" "$work/$archive"
  download "$from/$sums" "$work/$sums"
  (cd "$work" && grep "  $archive\$" "$sums" | sha256sum -c --quiet -) || fail "the download is damaged. Run this again"

  echo "Installing it in $folder"
  mkdir "$work/unpacked"
  unpack "$work/$archive" "$work/unpacked"
  [ -x "$work/unpacked/librephotos/librephotos" ] || fail "the download is not LibrePhotos"
  put_in_place
  "$folder/librephotos" app-menu on
  clean_up
  work=""

  echo
  echo "Done. LibrePhotos is in your app menu."
  echo "To remove it: $folder/uninstall.sh"
  if [ "$start" = 1 ]; then
    start_it
  fi
}

main "$@"
