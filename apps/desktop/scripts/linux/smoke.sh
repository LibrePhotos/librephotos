#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "usage: smoke.sh <package .deb, .rpm or .AppImage> <folder with e2e_*.jpg> <folder with plain.heic and plain.avif> <out folder>" >&2
  echo "environment: LIBHEIF=none|avif|all (what the system's libheif reads, default all)" >&2
  exit 64
}

[ $# -eq 4 ] || usage
package=$(realpath "$1")
photos=$(realpath "$2")
heif=$(realpath "$3")
mkdir -p "$4"
out=$(realpath "$4")
kind=${package##*.}
libheif=${LIBHEIF:-all}
name=librephotos-viewer
title="LibrePhotos Viewer"
desktop_file=/usr/share/applications/$name.desktop
startup_seconds=90
. /etc/os-release
tag="$kind-$ID-${VERSION_ID:-rolling}"

if [ -z "${LPV_SMOKE_SESSION:-}" ]; then
  if command -v apt-get > /dev/null; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq
    apt-get install -y -qq --no-install-recommends dbus dbus-x11 desktop-file-utils imagemagick libglib2.0-bin libgl1-mesa-dri libegl1 openbox procps xauth xdg-utils xdotool xvfb > /dev/null
    if [ "$kind" = AppImage ]; then
      apt-get install -y -qq --no-install-recommends libgl1 libgles2 libgbm1 fontconfig fonts-dejavu-core file > /dev/null
    fi
  elif command -v dnf > /dev/null; then
    dnf install -y -q dbus-daemon desktop-file-utils ImageMagick glib2 mesa-dri-drivers mesa-libEGL openbox procps-ng xdotool xorg-x11-server-Xvfb shared-mime-info xdg-utils > /dev/null
  else
    zypper --non-interactive --quiet install dbus-1-daemon dejavu-fonts desktop-file-utils ImageMagick glib2-tools Mesa-dri Mesa-libEGL1 openbox procps xdotool xorg-x11-server-Xvfb xdg-utils > /dev/null
  fi
  export LPV_SMOKE_SESSION=1 XDG_RUNTIME_DIR=/tmp/lpv-runtime DISPLAY=:97
  mkdir -p -m 700 "$XDG_RUNTIME_DIR"
  exec dbus-run-session -- bash "$0" "$@"
fi

work=$(mktemp -d /tmp/lpv-smoke.XXXXXX)
pictures="$work/my pictures"
log="$work/app.log"
data="${XDG_DATA_HOME:-$HOME/.local/share}/com.librephotos.viewer"
export PATH="$work/bin:$PATH"
thumbs="${XDG_CACHE_HOME:-$HOME/.cache}/com.librephotos.viewer/thumbs"
convert=$(command -v magick || command -v convert)

step() { echo "- $*"; }

fail() {
  echo "::error::$tag smoke test failed: $*" >&2
  echo "windows:" >&2
  xdotool search --name . getwindowname %@ >&2 2>/dev/null || true
  echo "processes:" >&2
  pgrep -af "$name|WebKit" >&2 || true
  echo "log:" >&2
  tail -n 60 "$log" >&2 2>/dev/null || true
  echo "ffmpeg calls:" >&2
  cat "$work/ffmpeg.log" >&2 2>/dev/null || true
  pgrep -af ffmpeg >&2 || true
  screenshot failure || true
  exit 1
}

wait_for() {
  local what=$1 seconds=$2 deadline
  shift 2
  deadline=$((SECONDS + seconds))
  while [ $SECONDS -lt $deadline ]; do
    if "$@" > /dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  fail "timed out after ${seconds}s waiting for $what"
}

shows() { xdotool search --name "^$1 - $title\$"; }

wait_title() {
  wait_for "the window title \"$1 - $title\"" "$startup_seconds" shows "${1//./\\.}"
  step "the window says \"$1 - $title\""
}

screenshot() { "$convert" "x:root" "$out/$tag-$1.png" 2> /dev/null || import -window root "$out/$tag-$1.png"; }

viewers() { pgrep -x "${name:0:15}" | wc -l; }

colour_at() {
  "$convert" "$out/$tag-$1.png" -gravity Center -crop "1x1$2" +repage -depth 8 -format '%[fx:int(255*r)] %[fx:int(255*g)] %[fx:int(255*b)]' info:
}

red_then_blue() {
  local r g b
  screenshot "$1"
  read -r r g b <<< "$(colour_at "$1" "$2")"
  [ "$r" -gt 180 ] && [ "$g" -lt 80 ] && [ "$b" -lt 80 ] || return 1
  read -r r g b <<< "$(colour_at "$1" "$3")"
  [ "$b" -gt 180 ] && [ "$r" -lt 80 ]
}

red_and_blue() { red_then_blue "$1" -60+0 +60+0; }
red_over_blue() { red_then_blue "$1" +0-60 +0+60; }

another_picture() {
  open_picture e2e_01.jpg
  wait_title e2e_01.jpg
  wait_for "another picture on the screen" 30 orange
}

orange() {
  local r g b
  screenshot between
  read -r r g b <<< "$(colour_at between +0+120)"
  [ "$r" -gt 180 ] && [ "$g" -gt 100 ] && [ "$b" -lt 80 ]
}

blue() {
  local r g b
  screenshot "$1"
  read -r r g b <<< "$(colour_at "$1" +0+0)"
  [ "$b" -gt 180 ] && [ "$r" -lt 80 ] && [ "$g" -lt 80 ]
}

beside_the_picture() {
  screenshot menu
  "$convert" "$out/$tag-menu.png" -crop 180x160+1060+90 +repage -scale 1x1 -depth 8 -format '%[fx:int(255*(r+g+b)/3)]' info:
}

menu_open() { [ "$(beside_the_picture)" -gt 15 ]; }
menu_closed() { [ "$(beside_the_picture)" -le 15 ]; }

check_menu() {
  wait_for "an empty place for the menu" 20 menu_closed
  xdotool mousemove 1254 44 sleep 1 mousedown 1 sleep 0.2 mouseup 1
  wait_for "the menu on the screen" 20 menu_open
  xdotool key Escape mousemove 640 400
  wait_for "the menu to go away" 20 menu_closed
  step "the menu opens and closes on the screen"
}

check_video() {
  apt-get install -y -qq --no-install-recommends gstreamer1.0-tools > /dev/null
  gst-launch-1.0 -q videotestsrc pattern=blue num-buffers=60 ! video/x-raw,width=640,height=480,framerate=30/1 ! vp8enc ! webmmux ! filesink "location=$work/videos/blue.webm"
  open_picture "$work/videos/blue.webm"
  wait_title blue.webm
  wait_for "the video on the screen" 30 blue video
  step "a video plays"
}

watch_ffmpeg() {
  local real
  real=$(command -v ffmpeg)
  mkdir -p "$work/bin"
  printf '#!/bin/sh\necho "$@" >> "%s"\nexec "%s" "$@"\n' "$work/ffmpeg.log" "$real" > "$work/watched-ffmpeg"
  chmod +x "$work/watched-ffmpeg"
  mv "$work/watched-ffmpeg" "$work/bin/ffmpeg"
}

look_again() {
  local window
  window=$(xdotool search --name " - $title\$" | tail -n 1)
  xdotool windowminimize "$window"
  sleep 1
  xdotool windowactivate "$window"
}

converted() { grep -q -- '-f webm' "$work/ffmpeg.log"; }
no_ffmpeg() { ! pgrep -x ffmpeg; }

check_ffmpeg() {
  local video=$1 install=$2
  command -v ffmpeg > /dev/null && fail "there is an ffmpeg already"
  open_picture "$work/videos/$video"
  wait_title "$video"
  sleep 6
  ! blue needs-ffmpeg || fail "$video plays without ffmpeg"
  step "without ffmpeg, $video shows a message"
  "$install" > "$work/ffmpeg-install.log" 2>&1 || { tail -n 30 "$work/ffmpeg-install.log"; fail "ffmpeg could not be installed"; }
  watch_ffmpeg
  look_again
  wait_for "$video on the screen" 60 blue ffmpeg
  converted || fail "$video did not come from ffmpeg"
  step "with ffmpeg installed, $video plays in the same run of the app"
  open_picture "$work/videos/h264-blue.mp4"
  wait_title h264-blue.mp4
  wait_for "the H.264 video on the screen" 60 blue h264
  step "an H.264 video plays"
  another_picture
  wait_for "ffmpeg to end" 10 no_ffmpeg
  step "no ffmpeg is left when the video is gone"
}

install_ffmpeg_ubuntu() { apt-get install -y -qq ffmpeg; }

install_ffmpeg_fedora() {
  dnf install -y -q "https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm" \
    && dnf install -y -q --allowerasing ffmpeg libheif-freeworld
}

types=(image/jpeg image/png image/heif image/avif image/x-canon-cr3)

choose_another_viewer() {
  local applications="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  mkdir -p "$applications" "${XDG_CONFIG_HOME:-$HOME/.config}"
  {
    printf '[Desktop Entry]\nType=Application\nName=Another Viewer\nExec=sleep 1 %%f\nMimeType='
    printf '%s;' "${types[@]}"
    echo
  } > "$applications/another-viewer.desktop"
  xdg-mime default another-viewer.desktop "${types[@]}"
}

default_viewers() {
  local type
  for type in "${types[@]}"; do
    echo "$type $(xdg-mime query default "$type" 2> /dev/null || true)"
  done
}

install_package() {
  case "$kind" in
    deb) apt-get install -y -qq "$package" > "$work/install.log" 2>&1 ;;
    rpm)
      if command -v dnf > /dev/null; then
        dnf install -y -q "$package" > "$work/install.log" 2>&1
      else
        zypper --non-interactive install --recommends --allow-unsigned-rpm "$package" > "$work/install.log" 2>&1
      fi
      ;;
  esac || { cat "$work/install.log"; fail "the package does not install"; }
}

check_package() {
  desktop-file-validate "$desktop_file" || fail "$desktop_file is not valid"
  grep -qx "Name=$title" "$desktop_file" || fail "the desktop entry is not called $title"
  grep -q "^Exec=$name %F\$" "$desktop_file" || fail "the desktop entry takes no files"
  grep -q '^Categories=Graphics;' "$desktop_file" || fail "the desktop entry is not under Graphics"
  local type offered
  for type in image/jpeg image/heif image/avif image/jxl image/x-adobe-dng image/x-canon-cr3 image/x-nikon-nef image/x-sony-arw; do
    offered=$(gio mime "$type" 2>&1 || true)
    [[ "$offered" == *"$name.desktop"* ]] || fail "Open with does not offer the app for $type: $offered"
  done
  step "the desktop entry is valid and Open with offers the app"
  [ "$(default_viewers)" = "$defaults_before" ] || fail "installing changed the default viewer: $defaults_before -> $(default_viewers)"
  step "installing left the default viewers alone"
  local missing
  missing=$(ldd "/usr/bin/$name" | grep 'not found' || true)
  [ -z "$missing" ] || fail "libraries are missing: $missing"
  step "every library the app links is installed"
}

remove_package() {
  if command -v apt-get > /dev/null; then
    apt-get purge -y -qq "$name" > /dev/null 2>&1
  elif command -v dnf > /dev/null; then
    dnf remove -y -q "$name" > /dev/null 2>&1
  else
    zypper --non-interactive --quiet remove "$name" > /dev/null 2>&1
  fi
  local left
  left=$(find /usr /etc /opt -iname "*$name*" -not -path '*/doc/*' 2> /dev/null || true)
  [ -z "$left" ] || fail "removing the package left $left"
  step "the package is gone"
}

open_picture() { (cd "$pictures" && exec "$app" "$1" >> "$log" 2>&1); }

Xvfb "$DISPLAY" -screen 0 1280x800x24 > "$work/xvfb.log" 2>&1 &
wait_for "the X server" 20 xdotool getdisplaygeometry
openbox > /dev/null 2>&1 &

mkdir -p "$pictures" "$work/videos"
cp "$heif"/../video/* "$work/videos/"
cp "$photos"/e2e_01.jpg "$photos"/e2e_02.jpg "$photos"/e2e_03.jpg "$heif"/plain.heic "$heif"/plain.avif "$heif"/turned.heic "$pictures/"
before=$(cd "$pictures" && sha256sum -- *)
choose_another_viewer
defaults_before=$(default_viewers)
[[ "$defaults_before" == *"image/jpeg another-viewer.desktop"* ]] || fail "no other viewer could be chosen: $defaults_before"
[ ! -e "$data" ] || fail "$data exists before the test; run this on a clean machine"

if [ "$kind" = AppImage ]; then
  app="$work/$(basename "$package")"
  cp "$package" "$app"
  chmod +x "$app"
  information=$("$app" --appimage-updateinformation)
  [ "$information" = "gh-releases-zsync|LibrePhotos|librephotos|latest|librephotos-desktop-linux-x64.AppImage.zsync" ] || fail "the update information is \"$information\""
  step "update information: $information"
  if [ ! -e /dev/fuse ]; then
    export APPIMAGE_EXTRACT_AND_RUN=1
    step "no /dev/fuse here, so the AppImage unpacks itself to run"
  fi
else
  install_package
  step "installed $(basename "$package") on ${PRETTY_NAME:-$ID}"
  check_package
  app=/usr/bin/$name
fi

open_picture e2e_01.jpg &
wait_title e2e_01.jpg
sleep 4
screenshot viewer
[ "$("$convert" "$out/$tag-viewer.png" -format %k info:)" -gt 2000 ] || fail "the picture is not on the screen"
step "the picture is on the screen"

open_picture "./e2e_02.jpg"
wait_title e2e_02.jpg
open_picture "file://${pictures// /%20}/e2e_03.jpg"
wait_title e2e_03.jpg
[ "$(viewers)" = 1 ] || fail "$(viewers) viewers are running"
step "a second start hands its picture to the running app"
check_menu

if [ "$libheif" != none ]; then
  open_picture plain.avif
  wait_title plain.avif
  wait_for "the AVIF on the screen" 30 red_and_blue avif
  step "AVIF opens"
fi
another_picture
open_picture plain.heic
wait_title plain.heic
if [ "$libheif" = all ]; then
  wait_for "the HEIC on the screen" 30 red_and_blue heic
  step "HEIC opens"
  open_picture turned.heic
  wait_title turned.heic
  wait_for "the turned HEIC upright on the screen" 30 red_over_blue turned
  step "a turned HEIC is upright"
else
  sleep 5
  if red_and_blue heic-refused; then
    fail "the HEIC opened although no decoder was expected; set LIBHEIF=all"
  fi
  step "without a HEIC decoder the app stays up and says so"
fi

case "$kind-$ID" in
  deb-*) check_video ;;
  AppImage-ubuntu) check_ffmpeg h264-blue.mp4 install_ffmpeg_ubuntu ;;
  *-fedora) check_ffmpeg hevc-blue.mov install_ffmpeg_fedora ;;
esac

wait_for "$data/local.db" 30 test -f "$data/local.db"
wait_for "thumbnails in $thumbs" 30 compgen -G "$thumbs/*"
step "the library is in $data, thumbnails are in $thumbs"
[ "$(cd "$pictures" && sha256sum -- *)" = "$before" ] || fail "viewing changed the pictures"
step "the pictures are unchanged"

pkill -TERM -x "${name:0:15}" || true
gone() { [ "$(viewers)" = 0 ]; }
wait_for "the app to close" 30 gone
if grep -qi "panicked" "$log"; then
  fail "the app panicked"
fi
if [ "$kind" != AppImage ]; then
  remove_package
fi
rm -rf "$work"
step "$tag smoke test passed"
