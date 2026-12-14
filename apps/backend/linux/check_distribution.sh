#!/bin/sh
set -eu

check() {
  echo "check: $1"
}

install_tools() {
  if command -v apt-get >/dev/null; then
    apt-get update -qq
    apt-get install -y -qq --no-install-recommends ca-certificates curl unzip >/dev/null
  elif command -v dnf >/dev/null; then
    dnf install -y -q unzip perl-interpreter util-linux >/dev/null
  elif command -v zypper >/dev/null; then
    zypper --quiet install -y unzip perl curl
  elif command -v pacman >/dev/null; then
    pacman -Syu --noconfirm --quiet unzip perl >/dev/null
  fi
}

serve_release() {
  version=$(sed -n 's/^\(.*\)  librephotos-\(.*\)-linux-x64.zip$/\2/p' /release/SHA256SUMS-linux-x64 | head -n 1)
  mkdir -p /feed/latest
  ln -s /release /feed/latest/download
  echo "release ${version:-0.0.0}"
}

wait_until_ready() {
  waited=0
  until curl -fs http://127.0.0.1:8000/api/healthz/ready/ >/dev/null; do
    sleep 2
    waited=$((waited + 2))
    if [ "$waited" -gt 300 ]; then
      cat "$HOME/.local/share/LibrePhotos/logs/console.log" || true
      return 1
    fi
  done
}

main() {
  check "$(sed -n 's/^PRETTY_NAME=//p' /etc/os-release)"
  install_tools
  serve_release
  useradd --create-home ada
  cp /linux/check_distribution.sh /tmp/check_distribution.sh
  chmod 755 /tmp/check_distribution.sh
  su ada -c 'sh /tmp/check_distribution.sh as-ada'
}

as_ada() {
  cd "$HOME"
  program="$HOME/.local/opt/librephotos"
  check "the install script"
  LIBREPHOTOS_RELEASES=file:///feed sh /linux/install.sh --no-start
  check "the programs it brings along"
  "$program/librephotos" manage shell -c '
import subprocess
for tool in (["ffmpeg", "-version"], ["ffprobe", "-version"], ["exiftool", "-ver"]):
    print(subprocess.run(tool, capture_output=True, text=True, check=True).stdout.splitlines()[0])
'
  check "a start"
  "$HOME/.local/bin/librephotos" run >"$HOME/run.log" 2>&1 &
  started=$!
  wait_until_ready || { cat "$HOME/run.log"; exit 1; }
  curl -fs http://127.0.0.1:8000/ | grep -q '<title>LibrePhotos'
  kill -TERM "$started"
  wait "$started" || true
  check "the uninstall script"
  "$program/uninstall.sh" --delete-data
  [ ! -e "$program" ]
}

case "${1:-}" in
  as-ada) as_ada ;;
  *) main ;;
esac
