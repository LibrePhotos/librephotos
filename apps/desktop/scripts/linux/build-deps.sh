#!/usr/bin/env bash
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive
here=$(cd "$(dirname "$0")" && pwd)
. "$here/tools.env"
. "$here/fetch.sh"

apt-get update
apt-get install --yes --no-install-recommends \
  build-essential ca-certificates clang cmake curl dbus dbus-x11 desktop-file-utils ffmpeg file git jq meson nasm ninja-build \
  patchelf pkg-config rpm squashfs-tools xdg-utils xvfb zsync \
  gstreamer1.0-plugins-bad gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-pulseaudio \
  libayatana-appindicator3-dev libdbus-1-dev libgtk-3-dev libheif1 librsvg2-dev libssl-dev libwebkit2gtk-4.1-dev libxdo-dev

if ! command -v rustup > /dev/null; then
  fetch "https://static.rust-lang.org/rustup/archive/$RUSTUP_VERSION/x86_64-unknown-linux-gnu/rustup-init" "$RUSTUP_SHA256" /tmp/rustup-init
  chmod +x /tmp/rustup-init
  /tmp/rustup-init -y --profile minimal --default-toolchain none
  rm /tmp/rustup-init
fi
