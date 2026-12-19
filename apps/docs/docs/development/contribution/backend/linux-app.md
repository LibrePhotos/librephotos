---
title: "The Linux app"
description: "How the LibrePhotos program for Linux desktops is built against an old glibc, what the install script does, how the tray icon speaks D-Bus without a toolkit, and how CI proves it on real distributions."
sidebar_position: 9.5
---

<Since version="1.9.0" /> The same Nuitka build as the [Windows app](windows-installer.md) and the [Mac
app](macos-app.md), as a folder in a zip ([LibrePhotos for Linux](../../../installation/linux.md) has the user's side).
`.github/workflows/standalone-linux.yml` builds it for x64 and arm64, proves it and, for a release, attaches it. It never
marks a release Latest; `standalone-windows.yml` does that.

## Building it

Build on the oldest system that should run it: the program needs at least the glibc it was linked with. The workflow
uses an `ubuntu:22.04` container (glibc 2.35).

```bash
cd apps/backend
python3.14 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt -r requirements.standalone.txt
pip install --no-deps -r requirements.nodeps.txt
python scripts/build_standalone.py --zip
```

`gcc`, `strip` and the frontend's Node are needed too. The `strip` and the `patchelf` of Ubuntu 22.04 are too old for
the libvips in the `pyvips-binary` wheel: the first gives up on it, the second leaves a library that crashes. That is why
`requirements.standalone.txt` brings a newer `patchelf` and the workflow puts `llvm-strip` in the place of `strip`. `build/standalone/` then has:

| File | What |
| --- | --- |
| `librephotos/` | the program folder |
| `librephotos-<version>-linux-x64.zip`, `librephotos-linux-x64.zip` | the folder zipped, what the install script and the updater download |
| `SHA256SUMS-linux-x64` | the checksums of both |

The release also gets `install-linux.sh`, a copy of `apps/backend/linux/install.sh`. The names are in
`librephotos/release_layout.py`, and the checksums have a file of their own per system so that the workflows never upload
the same asset.

There is no `.deb`, `.rpm` or AppImage of the server. Packages install as root into folders the program may not write,
so it could not [update itself](../../../installation/linux.md#updating), and an AppImage is one
read-only file, which the updater's change of folders does not fit. LibrePhotos Viewer, which has no update of its own,
uses those formats.

## The install script

`linux/install.sh` is POSIX `sh`, checked by `shellcheck`. It downloads into a folder next to the program folder, checks
the checksum, and only then renames the old program to `librephotos-old` and the new one into its place. When something
interrupts it between the two renames, its `EXIT` trap puts the old one back;
[`LinuxInstall.tla`](https://github.com/LibrePhotos/librephotos/blob/dev/verification/platform/README.md#linuxinstall)
checks that. It refuses `sudo`, an older glibc, a program folder that is not LibrePhotos, and a LibrePhotos that runs.

`LIBREPHOTOS_RELEASES` points it at another release page, which the tests use. `linux/uninstall.sh` lies in the program
folder.

## On the desktop

`librephotos/linux_desktop.py` has what differs between desktops, and writes only to the folders of the freedesktop
specifications:

- **App menu**: `app-menu on` writes `com.librephotos.server.desktop`, two icons and the link `~/.local/bin/librephotos`.
- **Start with the computer**: the same entry in `~/.config/autostart`. GNOME's and Plasma's settings can switch it off
  by a key in that file, so LibrePhotos reads the key back.
- **Notifications** go to `org.freedesktop.Notifications`, and **Show in folder** asks `org.freedesktop.FileManager1`.
  Without one, `xdg-open` opens the folder.
- **Questions and errors** before there is a page use `zenity` or `kdialog`, whichever is installed.

### The tray icon

`pystray` needs GTK or X11 libraries of the system on Linux, which a compiled program cannot count on.
`librephotos/linux_tray.py` therefore speaks the protocol of the panels itself: `org.kde.StatusNotifierItem` for the
icon and `com.canonical.dbusmenu` for its menu, with [jeepney](https://jeepney.readthedocs.io/), a D-Bus library in pure
Python. It takes the same `pystray.Menu` as the other systems. Its one thread answers the panel, and a click runs on a
thread of its own.

The icon listens for a panel that starts later before it registers with the one that runs, so a panel that starts or
restarts at any moment gets it
([`LinuxTray.tla`](https://github.com/LibrePhotos/librephotos/blob/dev/verification/platform/README.md#linuxtray)).
Nothing depends on the icon: GNOME without the AppIndicator extension shows none.

### Quitting

SIGTERM, for example from a logout, goes through `librephotos/quit_signals.py`, as on the Mac. The children watch the
root process (`librephotos/root_watch.py`) and end with it, also after `kill -9`.

## Two sockets on one port

[Phone and other devices](without-password.md) opens `0.0.0.0` next to `127.0.0.1` on the same port. Linux refuses that
for sockets without `SO_REUSEPORT`. `web_port.py` claims the port without it, so that a second LibrePhotos does not get
the same port, and sets it on the socket once the port is its own
([`PortShare.tla`](https://github.com/LibrePhotos/librephotos/blob/dev/verification/platform/README.md#portshare)).
`scripts/smoke_home_network.py` tries it on real sockets.

## What CI proves

| Job | What |
| --- | --- |
| `build` | the zip in the `ubuntu:22.04` container, for both processors. It downloads the Python for Ubuntu 22.04, because the one in the runner's tool cache needs the runner's newer glibc |
| `smoke` | `scripts/smoke_linux.py` installs the zip with the install script into a home folder of its own and checks the first start, the tray icon over D-Bus, the update to a second release, the start with the computer, a taken port, a failed start, quitting and uninstalling |
| `distributions` | `linux/check_distribution.sh` installs, starts and removes it on Ubuntu 22.04, Debian 12, Fedora, openSUSE Tumbleweed and Arch |
| `release` | attaches the files to the release |

<Since version="1.9.0" /> A pull request builds the C with `CCFLAGS=-O0`, which gcc compiles several times faster than
the `-O3` of `dev` and releases; the smoke and distribution jobs test that build. Nuitka's compilation report is uploaded
as `nuitka-report-linux-<processor>`.

To run the smoke test yourself, with a D-Bus session and the packages of `requirements.standalone.txt`:

```bash
DISPLAY=:99 dbus-run-session -- python scripts/smoke_linux.py build/standalone/librephotos-linux-x64.zip
```

## What is missing

- **A window of its own** as on Windows and the Mac: LibrePhotos opens in a tab of the browser.
- **Asking who you are** without a password (`owner_check.py`): there is no one way to ask on every desktop, so Linux
  needs a password from the start.
