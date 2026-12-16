#!/usr/bin/env bash
set -euo pipefail

fetch() {
  local url=$1 sha256=$2 out=$3
  if [ -f "$out" ] && echo "$sha256  $out" | sha256sum --check --status; then
    return
  fi
  mkdir -p "$(dirname "$out")"
  curl --fail --silent --show-error --location --retry 5 --retry-all-errors --output "$out.part" "$url"
  if ! echo "$sha256  $out.part" | sha256sum --check --status; then
    echo "$url is not the file that was pinned: $(sha256sum < "$out.part")" >&2
    rm -f "$out.part"
    return 1
  fi
  mv "$out.part" "$out"
}
