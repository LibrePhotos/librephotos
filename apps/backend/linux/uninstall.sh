#!/bin/sh
set -eu

main() {
  folder=$(cd "$(dirname "$0")" && pwd -P)
  data="${XDG_DATA_HOME:-$HOME/.local/share}/LibrePhotos"
  delete_data=0

  for argument in "$@"; do
    case "$argument" in
      --delete-data) delete_data=1 ;;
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

  if [ ! -x "$folder/librephotos" ] || [ ! -f "$folder/build_info.json" ]; then
    echo "uninstall.sh: $folder is not LibrePhotos" >&2
    exit 2
  fi

  quit_it
  cd /
  "$folder/librephotos" start-at-login off >/dev/null
  "$folder/librephotos" app-menu off
  rm -rf "$folder" "$folder-old"
  echo "Removed $folder"

  if [ "$delete_data" = 1 ]; then
    rm -rf "$data"
    echo "Deleted the library in $data"
  else
    echo "Kept the library in $data"
  fi
}

usage() {
  echo "usage: uninstall.sh [--delete-data]"
  echo "Removes LibrePhotos from $folder and from the app menu."
  echo "The library in $data stays unless --delete-data is given."
}

running() {
  for process in /proc/[0-9]*; do
    case "$(readlink "$process/exe" 2>/dev/null || true)" in
      "$folder"/*) echo "${process#/proc/}" ;;
    esac
  done
}

signal() {
  for pid in $(running); do
    kill "$1" "$pid" 2>/dev/null || true
  done
}

quit_it() {
  [ -n "$(running)" ] || return 0
  echo "Quitting LibrePhotos"
  signal -TERM
  waited=0
  while [ -n "$(running)" ] && [ "$waited" -lt 60 ]; do
    sleep 1
    waited=$((waited + 1))
  done
  signal -KILL
}

main "$@"
