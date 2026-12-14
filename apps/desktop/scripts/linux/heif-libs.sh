#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
. "$here/tools.env"
. "$here/fetch.sh"

out=${1:?usage: heif-libs.sh <folder for the libraries> [cache folder]}
cache=${2:-${XDG_CACHE_HOME:-$HOME/.cache}/librephotos-viewer}
stamp="$cache/heif-$LIBDE265_VERSION-$DAV1D_VERSION-$LIBHEIF_VERSION"

build() {
  local work=$1 prefix=$2
  fetch "https://github.com/strukturag/libde265/releases/download/v$LIBDE265_VERSION/libde265-$LIBDE265_VERSION.tar.gz" "$LIBDE265_SHA256" "$cache/libde265-$LIBDE265_VERSION.tar.gz"
  fetch "https://downloads.videolan.org/pub/videolan/dav1d/$DAV1D_VERSION/dav1d-$DAV1D_VERSION.tar.xz" "$DAV1D_SHA256" "$cache/dav1d-$DAV1D_VERSION.tar.xz"
  fetch "https://github.com/strukturag/libheif/releases/download/v$LIBHEIF_VERSION/libheif-$LIBHEIF_VERSION.tar.gz" "$LIBHEIF_SHA256" "$cache/libheif-$LIBHEIF_VERSION.tar.gz"
  tar -xf "$cache/libde265-$LIBDE265_VERSION.tar.gz" -C "$work"
  tar -xf "$cache/dav1d-$DAV1D_VERSION.tar.xz" -C "$work"
  tar -xf "$cache/libheif-$LIBHEIF_VERSION.tar.gz" -C "$work"

  cmake -S "$work/libde265-$LIBDE265_VERSION" -B "$work/de265" -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX="$prefix" -DCMAKE_INSTALL_LIBDIR=lib -DBUILD_SHARED_LIBS=ON -DENABLE_SDL=OFF -DENABLE_DECODER=OFF -DENABLE_ENCODER=OFF
  cmake --build "$work/de265"
  cmake --install "$work/de265"

  meson setup "$work/dav1d" "$work/dav1d-$DAV1D_VERSION" --buildtype=release --prefix="$prefix" --libdir=lib \
    --default-library=shared -Denable_tools=false -Denable_tests=false
  ninja -C "$work/dav1d" install

  PKG_CONFIG_PATH="$prefix/lib/pkgconfig" cmake -S "$work/libheif-$LIBHEIF_VERSION" -B "$work/heif" -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_PREFIX_PATH="$prefix" -DCMAKE_INSTALL_PREFIX="$prefix" -DCMAKE_INSTALL_LIBDIR=lib -DBUILD_SHARED_LIBS=ON \
    -DENABLE_PLUGIN_LOADING=OFF -DBUILD_TESTING=OFF -DWITH_EXAMPLES=OFF -DWITH_GDK_PIXBUF=OFF -DBUILD_DOCUMENTATION=OFF \
    -DWITH_LIBDE265=ON -DWITH_DAV1D=ON -DWITH_X265=OFF -DWITH_X264=OFF -DWITH_KVAZAAR=OFF -DWITH_UVG266=OFF -DWITH_VVDEC=OFF -DWITH_VVENC=OFF \
    -DWITH_AOM_DECODER=OFF -DWITH_AOM_ENCODER=OFF -DWITH_SvtEnc=OFF -DWITH_RAV1E=OFF -DWITH_OpenH264_DECODER=OFF \
    -DWITH_JPEG_DECODER=OFF -DWITH_JPEG_ENCODER=OFF -DWITH_OpenJPEG_DECODER=OFF -DWITH_OpenJPEG_ENCODER=OFF -DWITH_OPENJPH_ENCODER=OFF \
    -DWITH_FFMPEG_DECODER=OFF -DWITH_LIBSHARPYUV=OFF -DWITH_UNCOMPRESSED_CODEC=OFF -DWITH_HEADER_COMPRESSION=OFF
  cmake --build "$work/heif"
  cmake --install "$work/heif"
}

if [ ! -f "$stamp/libheif.so.1" ]; then
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  build "$work" "$work/prefix"
  mkdir -p "$stamp.part/licenses"
  for name in libde265.so.0 libdav1d.so.7 libheif.so.1; do
    cp --dereference "$work/prefix/lib/$name" "$stamp.part/$name"
    strip --strip-unneeded "$stamp.part/$name"
    patchelf --set-rpath '$ORIGIN' "$stamp.part/$name"
  done
  cp "$work/libde265-$LIBDE265_VERSION/COPYING" "$stamp.part/licenses/libde265.txt"
  cp "$work/dav1d-$DAV1D_VERSION/COPYING" "$stamp.part/licenses/dav1d.txt"
  cp "$work/libheif-$LIBHEIF_VERSION/COPYING" "$stamp.part/licenses/libheif.txt"
  rm -rf "$stamp"
  mv "$stamp.part" "$stamp"
fi

mkdir -p "$out"
cp -r "$stamp/." "$out/"
