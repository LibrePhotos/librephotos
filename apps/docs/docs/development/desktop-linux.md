---
title: "Desktop app: Linux builds"
description: "How the desktop app is built for Linux: one build on Ubuntu 22.04 packed as a deb, an rpm and an AppImage, HEIC and AVIF through libheif, the AppImage's update information, how the app fits into a desktop, and the CI proof on Ubuntu, Debian, Fedora and openSUSE."
sidebar_position: 9
---

<Since version="1.9.0" />

The [desktop app](./desktop.md) ships three ways on Linux, all from the same x86_64 build:

| | deb | rpm | AppImage |
| --- | --- | --- | --- |
| File | `librephotos-desktop-<version>-linux-x64.deb` | `librephotos-desktop-<version>-linux-x64.rpm` | `librephotos-desktop-<version>-linux-x64.AppImage` |
| For | Ubuntu 22.04, Debian 12, Mint 21 and later | Fedora, openSUSE Tumbleweed | any system with glibc 2.35 |
| WebKitGTK and GTK | the system's | the system's | its own, from Ubuntu 22.04 |
| libheif | the system's | the system's | its own, built from source |
| GStreamer plugins | the system's | the system's | 17 of its own, for WebM only |
| Updates | install the newer package | install the newer package | AppImageUpdate, Gear Lever |

Each also has a name without the version, for `releases/latest/download` links, and `SHA256SUMS-desktop-linux` lists them all. There is no package repository and no signature.

## Building

The packages are built on Ubuntu 22.04, the oldest system with WebKitGTK 4.1, because a program needs at least the glibc it was built with (2.35). On any other system, build in a container:

```bash
docker run --rm -it -v "$PWD:/src" -w /src ubuntu:22.04 bash
apps/desktop/scripts/linux/build-deps.sh
. ~/.cargo/env && rustup default stable
# Node 26 and npm, then:
(cd apps/desktop && npm ci)
apps/desktop/scripts/linux/build.sh 0.0.0 dist-linux
```

`build.sh` generates the third-party notices for Linux, runs `tauri build --bundles deb,rpm,appimage`, finishes the AppImage and names the files. Every tool and source it downloads is pinned by version and SHA-256 in `scripts/linux/tools.env`; the tools Tauri would download by itself are put into its cache (`~/.cache/tauri`) first.

`src-tauri/tauri.linux.conf.json` holds what differs on Linux. Tauri merges it into `tauri.conf.json`. The product name there is `librephotos-viewer`, since Tauri names the package, the desktop entry and the icons after it; people see the `Name` of `src-tauri/linux/librephotos-viewer.desktop`.

Finishing the AppImage (`finish_appimage`) changes four things in the folder Tauri packed:

- It adds libheif, libde265 and dav1d, built by `heif-libs.sh`, with their licenses. Ubuntu 22.04's own are years behind in security fixes.
- It adds the GStreamer plugins in `GSTREAMER_PLUGINS` (`tools.env`) with their libraries, see [Videos](#videos).
- It moves `libwayland-server.so` aside. That one has to match the graphics driver of the system, and with an older one WebKitGTK shows an empty window. The copy in `usr/lib/without-system` is used only on a system that has none (`wayland-fallback.sh`).
- It packs the folder again with `appimagetool`, which writes the update information into the file and makes the `.zsync`.

### Update information

The AppImage carries `gh-releases-zsync|LibrePhotos|librephotos|latest|librephotos-desktop-linux-x64.AppImage.zsync`; `--appimage-updateinformation` prints it. AppImageUpdate and Gear Lever read it, take the `.zsync` from the latest release and download only the blocks that changed. Nothing in the app looks for updates.

## File types and the default viewer {#default-viewer}

`tauri.linux.conf.json` gives each file association a MIME type of shared-mime-info, and the desktop entry lists them in `MimeType`, so file managers offer the app under **Open with**. Installing a package never changes a default. A test holds the list of extensions to the one of `tauri.conf.json`.

**Set as default photo viewer** runs `xdg-mime default librephotos-viewer.desktop <types>` (`freedesktop.rs`). An AppImage has no desktop entry the system knows, so it answers with a hint instead.

## Files, folders and other programs

- **Opening a file**: `%F` in the desktop entry passes paths. The [single start](./desktop.md#start-up) goes over the session bus; without a session bus every start is its own app.
- **The AppImage's folder**: its starter changes into the unpacked AppImage, where WebKitGTK looks for its helper programs by a relative path. A file given relative to the folder the person is in is found through `OWD`, or `PWD` when the AppImage unpacks itself because there is no FUSE, and a second start is in that folder only until it has handed its arguments over (`enter_start_dir`, `back_to`).
- **Show in folder** asks the file manager over D-Bus to select the file (`org.freedesktop.FileManager1.ShowItems`) and opens the folder with `xdg-open` when nobody answers.
- **Programs started from the AppImage** (`xdg-open`, `xdg-mime`) get the environment without the AppImage's own libraries, or a file manager would load them (`without_app_dir`).
- **Clipboard**: on X11 and Wayland a copied picture is gone when its owner closes the clipboard, so the app keeps its clipboard open until it exits.
- **Trash**: the freedesktop Trash, also on other drives.
- **Watching**: inotify has a limit of watched folders per user (`fs.inotify.max_user_watches`) and sees nothing that happens on the far side of a network share. So, as on Windows, the library walks each folder again every 15 minutes.
- **Sign-in**: the refresh token goes to the Secret Service (GNOME Keyring, KWallet, KeePassXC). When none runs or it stays locked, the sign-in holds until the app quits and the account page says so.

## HEIC, HEIF and AVIF

`decode/libheif.rs` loads `libheif.so.1` with `dlopen` the first time a picture needs it: the AppImage's copy (`$APPDIR/usr/lib`), else the system's. So the app starts without libheif and one build works with every libheif from 1.12 on. It takes over before the pure-Rust decoders for files whose `ftyp` box names an HEIF brand, whatever their extension.

- The rotation and mirroring in the file are applied by libheif, 10 and 12 bit become 8 bit, and an ICC profile is converted to sRGB (`colour.rs`).
- Thumbnails use the small picture inside the file when it has the same shape and at least 160 px.
- Pictures above 268 megapixels or 65,000 px on a side are refused before decoding.
- When libheif or its decoder for the file is missing, `missing_decoder` gives the viewer a sentence to show. Fedora leaves HEVC out of its libheif, openSUSE out of its FFmpeg, which libheif uses there; the codecs of RPM Fusion and Packman bring it back. openSUSE has the decoders as plugin packages of their own, which the rpm recommends.

The tests read `src-tauri/tests/heif`, small made-up pictures written by `heif-enc`, and need a libheif with both decoders.

The licenses of the HEVC and AV1 decoders are why the packages use the system's. libheif and libde265 are under the LGPL: the AppImage has them as separate files that can be replaced, and the [notices](./desktop.md#third-party-notices) say how.

## Smart search and text in pictures

As on Windows, ONNX Runtime is not part of the app but a download (`onnxruntime-linux` in `data/model-packs.json`), cut out of Microsoft's NuGet package by byte range, checked by SHA-256 and loaded at run time. It needs an x86_64 processor. Videos are not looked at on Linux, since the app has no frame of them.

## Videos {#videos}

WebKitGTK plays videos with GStreamer, which reads no address of the app's own `lpview://` scheme. So on Linux the app listens on a free port of `127.0.0.1` (`video_stream.rs`) and the webview asks there for a video's `full` and `remote` addresses (`lpVideoBase` in `ipc.ts`). Every start makes a new secret of 128 random bits, which has to be in the address; without it, or with another `Host`, the answer is 404. It hands out only files with a video extension and the connected server's media, in pieces of at most 8 MB, however long the answer is.

The decoders are the system's GStreamer plugins: the packages recommend the "good" ones and the FFmpeg one. The AppImage has only the plugins that play WebM (VP8 or VP9 with Opus or Vorbis). The usual ones for other formats are a build of FFmpeg with GPL parts and some 60 libraries.

### Through ffmpeg {#ffmpeg}

When WebKitGTK can't play a video, the app converts it while it plays, with the `ffmpeg` program on the computer. The app neither contains nor downloads ffmpeg.

1. **Noticing it** (`useVideoPlayback.ts`): the `<video>` element reports an error, or it knows the video's data and has no picture.
2. **Finding an ffmpeg** (`video_player`, `ffmpeg/mod.rs`): every `ffmpeg` on `PATH`, then `/usr/local/bin` and `/usr/bin`. Each converts the first 0.2 seconds of this very video; the first that manages it is used. That finds out that an ffmpeg lacks a decoder or an encoder, which a look at its version or its codec list does not.
3. **Asking for one**: when there is none, or none has the decoder, the viewer shows the install command for the `ID` and `ID_LIKE` of `/etc/os-release`. Systems that are not changed with a package command, such as Fedora Silverblue, get a sentence without one. **Retry** and a return to the window look again.
4. **Playing it** (`convertedVideo.ts`, `ffmpeg/convert.rs`): the page asks the stream on `127.0.0.1` for `/convert`, ffmpeg writes WebM with VP8 and Vorbis to its standard output, and the page adds the pieces to a `MediaSource`. So the player knows the whole length, and a jump to a place that is not ready starts a new request with `from=<seconds>`. When the player fails, the app looks for ffmpeg and starts over once, since WebKitGTK now and then fails at the start of a good video.

WebKit reads an answer into memory without end, however little the page takes. So the page reports how much it took (`/played`), and the app stops reading from ffmpeg 4 MB ahead of that, which makes ffmpeg wait. The page itself stops when 20 seconds are ready.

Every request has its own ffmpeg, which ends with the request: a thread waits for the end of the connection and kills it. When the app ends in any way, the kernel kills it (`PR_SET_PDEATHSIG`). The order of these steps is modelled in `verification/desktop-io/ConvertedVideo.tla` and `VideoPlayer.tla`.

ffmpeg is started without a shell. A path is passed as `file:<whole path>`, so it is neither an option nor an address, whatever the name. ffmpeg may open only files, only as one of the usual video containers, and nothing a playlist names. For a video of the connected server it gets an address on `127.0.0.1` with a secret that is good for this one video and as long as ffmpeg runs, not the secret of the app and not the sign-in.

The picture is limited to 1280 pixels on the longer edge and 30 frames per second, and VP8 is encoded on one thread: that is about twice as fast as the video plays on a busy laptop. More threads make it slower, since the encoder of libvpx 1.16 waits for its threads in a busy loop. HDR videos look paler than on a phone: their colours are not converted.

HEIC photos do not go through ffmpeg. The command for Fedora also installs the decoder for libheif, and on openSUSE the package `libheif-ffmpeg` lets libheif use the FFmpeg that `opi codecs` installs.

## WebKitGTK

Without a GPU, WebKitGTK 2.52 stops repainting after an animation: a menu is open and nobody sees it. So at start the app sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` when no render device in `/dev/dri` can be opened, or when the X server has no DRI3 (VNC, RDP, Xvfb). With a GPU it leaves WebKitGTK alone, and a value that is already set stays (`choose_renderer` in `freedesktop.rs`).

Variables that help when the window misbehaves:

| Variable | Does |
| --- | --- |
| `WEBKIT_DISABLE_DMABUF_RENDERER=1` | draws through shared memory, for NVIDIA drivers that show an empty or flickering window |
| `GDK_BACKEND=x11` | uses XWayland instead of Wayland |

## CI

`.github/workflows/desktop.yml` has four jobs for Linux:

1. **`linux-check`**, in an `ubuntu:22.04` container: clippy and the Rust tests.
2. **`linux`**, in the same container: `build.sh`. The packages are the artifact `librephotos-desktop-linux-x64`.
3. **`linux-smoke`** runs `scripts/linux/smoke.sh` in clean containers: the deb on Ubuntu 22.04, Ubuntu 26.04, Debian 12 and Debian 13, the rpm on Fedora and openSUSE Tumbleweed, the AppImage on Ubuntu 26.04 and Fedora. On a virtual screen it installs the package, checks the desktop entry, **Open with**, that no default changed and that no library is missing, opens pictures by a relative path and by a `file://` address, checks that a second start goes to the running app, that the menu, a HEIC, a turned HEIC, an AVIF and (with the deb) a video show on the screen, and that the pictures are unchanged, and removes the package again. With the AppImage and on Fedora it opens a video that needs ffmpeg, runs the install command the app shows, and checks that the video and an H.264 one then play in the same run of the app and that no ffmpeg is left. On Fedora and openSUSE the HEIC must be refused without a crash. Its screenshots are artifacts.
4. **`linux-release`**, for a release or a dispatch with `tag`: attaches the files, or opens an issue when a check, the build or a smoke test failed.

Run the smoke test yourself with the packages in `dist-linux`:

```bash
docker run --rm --shm-size=1g -v "$PWD:/work" -w /work debian:13 bash apps/desktop/scripts/linux/smoke.sh \
  dist-linux/librephotos-desktop-linux-x64.deb deploy/e2e/photos apps/desktop/src-tauri/tests/heif linux-smoke
```
