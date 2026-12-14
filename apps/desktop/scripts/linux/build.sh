#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "usage: build.sh <version X.Y.Z> <out folder>" >&2
  exit 64
}

[ $# -eq 2 ] || usage
version=$1
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || usage
mkdir -p "$2"
out=$(cd "$2" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
desktop=$(cd "$here/../.." && pwd)
. "$here/tools.env"
. "$here/fetch.sh"

cache="${XDG_CACHE_HOME:-$HOME/.cache}"
tauri_tools="$cache/tauri"
tools="$cache/librephotos-viewer"
bundle="${CARGO_TARGET_DIR:-$desktop/src-tauri/target}/release/bundle"
stable=librephotos-desktop-linux-x64
versioned=librephotos-desktop-$version-linux-x64

only() {
  if [ $# -ne 1 ] || [ ! -f "$1" ]; then
    echo "expected one file, found: $*" >&2
    exit 1
  fi
  echo "$1"
}

seed_tools() {
  local tauri_binaries=https://github.com/tauri-apps/binary-releases/releases/download
  fetch "$tauri_binaries/apprun-old/AppRun-x86_64" "$APPRUN_SHA256" "$tools/AppRun-x86_64"
  fetch "$tauri_binaries/linuxdeploy-$LINUXDEPLOY_COMMIT/linuxdeploy-x86_64.AppImage" "$LINUXDEPLOY_SHA256" "$tools/linuxdeploy-$LINUXDEPLOY_COMMIT-x86_64.AppImage"
  fetch "https://github.com/linuxdeploy/linuxdeploy-plugin-appimage/releases/download/$APPIMAGE_PLUGIN_VERSION/linuxdeploy-plugin-appimage-x86_64.AppImage" "$APPIMAGE_PLUGIN_SHA256" "$tools/linuxdeploy-plugin-appimage.AppImage"
  fetch "https://github.com/AppImage/appimagetool/releases/download/$APPIMAGETOOL_VERSION/appimagetool-x86_64.AppImage" "$APPIMAGETOOL_SHA256" "$tools/appimagetool-$APPIMAGETOOL_VERSION.AppImage"
  fetch "https://github.com/AppImage/type2-runtime/releases/download/$APPIMAGE_RUNTIME_VERSION/runtime-x86_64" "$APPIMAGE_RUNTIME_SHA256" "$tools/runtime-$APPIMAGE_RUNTIME_VERSION"
  mkdir -p "$tauri_tools"
  install -m 755 "$tools/AppRun-x86_64" "$tools/linuxdeploy-$LINUXDEPLOY_COMMIT-x86_64.AppImage" "$tools/linuxdeploy-plugin-appimage.AppImage" "$tauri_tools/"
  chmod 755 "$tools/appimagetool-$APPIMAGETOOL_VERSION.AppImage"
}

add_media_plugins() {
  local app_dir=$1 plugins="$1/usr/lib/gstreamer-1.0" name
  mkdir -p "$plugins"
  for name in $GSTREAMER_PLUGINS; do
    install -m 644 "/usr/lib/x86_64-linux-gnu/gstreamer-1.0/libgst$name.so" "$plugins/"
    patchelf --set-rpath '$ORIGIN/..' "$plugins/libgst$name.so"
  done
  for name in plugins-bad plugins-base plugins-good pulseaudio; do
    install -D -m 644 "/usr/share/doc/gstreamer1.0-$name/copyright" "$app_dir/usr/share/doc/gstreamer1.0-$name/copyright"
  done
  NO_STRIP=true "$tauri_tools/linuxdeploy-$LINUXDEPLOY_COMMIT-x86_64.AppImage" --appimage-extract-and-run \
    --appdir "$app_dir" --deploy-deps-only "$plugins"
}

finish_appimage() {
  local app_dir=$1 work name
  add_media_plugins "$app_dir"
  work=$(mktemp -d)
  bash "$here/heif-libs.sh" "$work" "$tools"
  install -m 644 "$work"/*.so.* "$app_dir/usr/lib/"
  for name in libde265 dav1d libheif; do
    install -D -m 644 "$work/licenses/$name.txt" "$app_dir/usr/share/doc/$name/copyright"
  done
  {
    echo "libde265 $LIBDE265_VERSION: https://github.com/strukturag/libde265/releases/tag/v$LIBDE265_VERSION"
    echo "dav1d $DAV1D_VERSION: https://downloads.videolan.org/pub/videolan/dav1d/$DAV1D_VERSION/"
    echo "libheif $LIBHEIF_VERSION: https://github.com/strukturag/libheif/releases/tag/v$LIBHEIF_VERSION"
    echo "Built with https://github.com/LibrePhotos/librephotos/blob/$version/apps/desktop/scripts/linux/heif-libs.sh"
    echo "Every other library in usr/lib comes from the packages of Ubuntu 22.04: https://launchpad.net/ubuntu/jammy"
  } > "$app_dir/usr/share/doc/SOURCES.txt"
  rm -rf "$work"
  mkdir -p "$app_dir/usr/lib/without-system"
  mv "$app_dir"/usr/lib/libwayland-server.so.* "$app_dir/usr/lib/without-system/"
  cat "$here/wayland-fallback.sh" "$here/media-plugins.sh" >> "$app_dir/apprun-hooks/linuxdeploy-plugin-gtk.sh"
  ARCH=x86_64 "$tools/appimagetool-$APPIMAGETOOL_VERSION.AppImage" --appimage-extract-and-run --no-appstream \
    --runtime-file "$tools/runtime-$APPIMAGE_RUNTIME_VERSION" \
    --updateinformation "gh-releases-zsync|LibrePhotos|librephotos|latest|$stable.AppImage.zsync" \
    "$app_dir" "$out/$stable.AppImage"
}

rm -f "$out"/librephotos-desktop-* "$out/SHA256SUMS-desktop-linux"
rm -rf "$bundle"
seed_tools
node "$here/../notices/generate.mjs" --target x86_64-unknown-linux-gnu

cd "$desktop"
LDAI_RUNTIME_FILE="$tools/runtime-$APPIMAGE_RUNTIME_VERSION" NO_STRIP=true \
  npx tauri build --bundles deb,rpm,appimage --config "{\"version\":\"$version\"}"

cd "$out"
finish_appimage "$bundle/appimage/librephotos-viewer.AppDir"
cp "$(only "$bundle"/deb/*.deb)" "$stable.deb"
cp "$(only "$bundle"/rpm/*.rpm)" "$stable.rpm"
for kind in deb rpm AppImage; do
  cp "$stable.$kind" "$versioned.$kind"
done
[ -f "$stable.AppImage.zsync" ] || zsyncmake -u "$stable.AppImage" "$stable.AppImage"
sha256sum librephotos-desktop-* > SHA256SUMS-desktop-linux
cat SHA256SUMS-desktop-linux
