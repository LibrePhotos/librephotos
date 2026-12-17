---
title: "Desktop app"
description: "The LibrePhotos desktop app (preview): a fast picture viewer for Windows, macOS and Linux, a library of your own folders, local search, and backup to your LibrePhotos server."
sidebar_position: 26
---

:::note Preview
<Since version="1.7.0" /> The desktop app is a preview: what it does and how it looks can still change. Its Windows installer and macOS disk image come with every LibrePhotos release from 1.7.0 on, <Since version="1.9.0" /> its Linux packages from 1.9.0 on.
:::

The **LibrePhotos desktop app** (its window is called *LibrePhotos Viewer*) is two things in one:

- a **picture viewer** that opens JPEG, HEIC, AVIF, JPEG XL, PNG, WebP, TIFF and camera RAW files at once when you double-click them in Explorer, Finder or your Linux file manager, and lets you rate, caption and tag them, and
- a **library** of the folders you choose, with search, that can back them up to your LibrePhotos server.

For an overview with screenshots and the downloads, see the [LibrePhotos Viewer page](/viewer).

It works without a server. Then it searches by file name, folder, date, camera, caption and keyword, and with [smart search](./library.md#smart-search) turned on also by what a picture shows, such as a dog or a beach. Finding a person takes a LibrePhotos server (see [Searching](./library.md#searching)). The app speaks English, German and French; see [Language](./settings.md#language).

Everything you do to your own pictures stays on your computer and in the pictures' own files, so other photo apps (and the LibrePhotos server, if it scans the same folders) see it too. When you connect a server, the app also shows what the server knows about a picture, such as the people in it and its albums.

| Page | What it covers |
| --- | --- |
| [Viewing pictures](./viewer.md) | Opening pictures, moving through a folder, zoom, rotate, delete, slideshow, the info panel, keyboard shortcuts |
| [Editing photos](./photo-editor.md) | Cropping and adjusting photos without changing the file, exporting an edited copy |
| [Editing a picture's details](./editing.md) | Favourites, star ratings, captions, keywords and the date taken, and where those changes are saved |
| [Library and search](./library.md) | Adding folders, the timeline, searching your pictures |
| [Connecting a server and backup](./server.md) | Signing in, backing up folders, uploading one picture, what the server adds to the viewer |
| [Settings](./settings.md) | Where edits are saved, maps, changes waiting for the server |
| [Privacy policy](./privacy.md) | What the app stores, what it sends and to whom |

## Installing it {#installing-it}

<Since version="1.7.0" />

On Windows, the simplest way is to get [LibrePhotos Viewer from the Microsoft Store](https://apps.microsoft.com/detail/9PPB50KW4X52): Windows installs and updates it, and it needs no administrator rights (see [The Microsoft Store build](#the-microsoft-store-build)). To use the installer from GitHub instead:

1. Download [**librephotos-desktop-windows-x64-setup.exe**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-windows-x64-setup.exe) from the latest release (64-bit Windows 10 or 11). The same file is there as `librephotos-desktop-<version>-windows-x64-setup.exe`, next to `SHA256SUMS-desktop` to check the download: in PowerShell, `Get-FileHash .\librephotos-desktop-windows-x64-setup.exe` must print the SHA-256 listed for it.
2. Run it. Windows may show **Windows protected your PC**, because the installer is not signed yet: click **More info**, then **Run anyway**.
3. Choose who the app is for. **Install just for me** needs no administrator rights and installs into `%LOCALAPPDATA%\Programs\LibrePhotos Viewer`. **Install for anyone using this computer** asks an administrator and installs into `C:\Program Files\LibrePhotos Viewer`. Either way **LibrePhotos Viewer** is added to the Start menu.

<Since version="1.8.0" /> The icon of the Viewer has black lines on white. LibrePhotos itself, the program that shows your photos in the browser, has white lines on black. Up to 1.7.0 both had the same icon.

Started without a picture, the app opens the library. Started with a file (or with a picture double-clicked once the app is your default viewer), it opens that picture.

The installer never changes which app opens your pictures; you choose. To make LibrePhotos Viewer the viewer Windows opens pictures with:

- **Installed for anyone using this computer:** click **Choose LibrePhotos Viewer as your photo viewer** on the installer's last page, or later choose **Set as default photo viewer** in the **⋮** menu of the viewer. Both open Windows' **Default apps** settings at the app's page, which lists every picture and RAW format it reads with the app that opens it now. Click a format and pick **LibrePhotos Viewer**; Windows asks once per format.
- **Installed just for you:** Windows may not show the app's page in **Default apps** until you sign out and back in. Until then, right-click a picture, choose **Open with** → **Choose another app** → **Choose an app on your PC**, select `%LOCALAPPDATA%\Programs\LibrePhotos Viewer\librephotos-viewer.exe` and click **Always**, once per format.

To update, run the installer of the newer release; your library, settings and edits stay. To remove the app, use **Settings** → **Apps** → **Installed apps** → **LibrePhotos Viewer** → **Uninstall**; tick **Delete the application data** to remove the library, caches and settings too (see below). Your pictures and their sidecars are never removed.

For the other systems, see [On a Mac](#on-a-mac) and [On Linux](#on-linux). To build the app yourself, see [Development: Desktop app](../../development/desktop.md).

### The Microsoft Store build {#the-microsoft-store-build}

<Since version="1.7.0" /> Get it from the [Microsoft Store](https://apps.microsoft.com/detail/9PPB50KW4X52), or search for **LibrePhotos Viewer** in the Store app. The Store build is the same app; Windows installs, updates and removes it, and it needs no administrator rights.

- **Making it your photo viewer:** the Store build never changes which app opens your pictures either. Choose **Set as default photo viewer** in the **⋮** menu of the viewer, or go to **Settings** → **Apps** → **Default apps** → **LibrePhotos Viewer**, and pick it for the formats you want. It is also listed under **Open with**.
- **Switching from the installer:** keep the installer build installed until you have started the Store build once. On its first start the Store build copies your library, search index and settings from the installer build (once; caches are rebuilt), and you stay signed in to your server. Then uninstall the installer build. Leave **Delete the application data** unticked to keep its copy of the library, or tick it to remove that copy. From then on the two copies are separate.
- **Both installed:** this works, but **Open with** lists LibrePhotos Viewer twice and only one of them runs at a time: a picture you open with the other one shows up in the one already running.
- **Removing it** from **Settings** → **Apps** → **Installed apps** deletes the Store build's library, caches and settings with it. Your pictures and their sidecars stay.

### On a Mac {#on-a-mac}

<Since version="1.7.0" />

1. Download [**librephotos-desktop-macos-universal.dmg**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-macos-universal.dmg) from the latest release (macOS 12 or later, Apple silicon and Intel). The same file is there as `librephotos-desktop-<version>-macos-universal.dmg`, next to `SHA256SUMS-desktop-macos`: in Terminal, `shasum -a 256 ~/Downloads/librephotos-desktop-macos-universal.dmg` must print the SHA-256 listed for it.
2. Open it and drag **LibrePhotos Viewer** onto **Applications**, then eject the disk image. <Since version="1.9.0" /> The window that opens shows the app, an arrow and the Applications folder.
3. Start LibrePhotos Viewer from Applications or Launchpad. The app is signed with the project's Apple Developer ID and notarized by Apple, so macOS only asks, the first time, whether you want to open an app from the internet: click **Open**.

Installing never changes which app opens your pictures. To open a picture with the viewer, right-click it in Finder and choose **Open With** → **LibrePhotos Viewer**; dropping a picture on the app's Dock icon works too. To make it the app for a format, select a picture, choose **File** → **Get Info**, pick **LibrePhotos Viewer** under **Open with** and click **Change All**; macOS asks once per format. A picture you open while the app runs goes to the same window.

The first time you open a picture from your Desktop, Documents or Downloads folder, or from a memory card or network drive, macOS asks whether LibrePhotos Viewer may access it. Allow it, or the app can't show the picture.

To update, install the newer disk image the same way and replace the app. To remove the app, drag **LibrePhotos Viewer** from Applications to the Trash. macOS keeps the app's data; to remove it too, delete these folders (in Finder, **Go** → **Go to Folder**): `~/Library/Application Support/com.librephotos.viewer`, `~/Library/Caches/com.librephotos.viewer`, `~/Library/WebKit/com.librephotos.viewer`, `~/Library/HTTPStorages/com.librephotos.viewer`, `~/Library/Saved Application State/com.librephotos.viewer.savedState` and the file `~/Library/Preferences/com.librephotos.viewer.plist`. Your pictures and their sidecars are never in them.

### The Mac App Store build {#the-mac-app-store-build}

<Since version="1.7.0" /> The app is being prepared for the Mac App Store and is not listed there yet. The App Store build is the same app in Apple's App Sandbox: the App Store installs and updates it, and it can only read the pictures and folders you give it.

- **A picture you open from Finder** shows on its own at first, because the sandbox gives the app only that file. Click **Show the whole folder** and choose the folder (it is already selected) to see the other pictures in it; the app remembers the folder from then on. Pictures in your Pictures folder show their folder right away.
- **Library folders** you add are remembered the same way.
- <Since version="1.8.0" /> **A folder the app cannot open** at a start, for example on a drive that is not plugged in, stays remembered and is opened again at the next start. Leaving a drive or a network share that macOS shows under `/Volumes` disconnected does not make the app forget its folders. Any other folder that cannot be opened, also one on a drive mounted somewhere else, is forgotten after at least 10 starts and 30 days; all you have to do then is choose the folder again.
- **Its data is separate** from the downloaded build's: it lives in `~/Library/Containers/com.librephotos.viewer`, and it starts with an empty library and signed out. Add your folders and sign in again; your edits are in the pictures' sidecars, so both builds see them. With both installed, Finder can open a picture with either; keep one.
- **Removing it**: drag it from Applications to the Trash (or hold it in Launchpad and click the cross). Delete `~/Library/Containers/com.librephotos.viewer` to remove its data too.

### On Linux {#on-linux}

<Since version="1.9.0" /> The app runs on 64-bit Intel and AMD computers (x86_64). Choose one file from the latest release:

| Your system | File |
| --- | --- |
| Ubuntu 22.04 or later, Debian 12 or later, Linux Mint 21 or later, and systems based on them | [**librephotos-desktop-linux-x64.deb**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-linux-x64.deb) |
| Fedora, openSUSE Tumbleweed | [**librephotos-desktop-linux-x64.rpm**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-linux-x64.rpm) |
| Any other one with glibc 2.35 or later, or when you don't want to install anything | [**librephotos-desktop-linux-x64.AppImage**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-linux-x64.AppImage) |

The same files are there as `librephotos-desktop-<version>-linux-x64.deb`, `.rpm` and `.AppImage`. To check a download, put `SHA256SUMS-desktop-linux` from the release next to it and run `sha256sum --check --ignore-missing SHA256SUMS-desktop-linux`.

**Installing.** Open a terminal in the folder of the download:

- Ubuntu, Debian, Mint: `sudo apt install ./librephotos-desktop-linux-x64.deb`
- Fedora: `sudo dnf install ./librephotos-desktop-linux-x64.rpm`
- openSUSE: `sudo zypper install --allow-unsigned-rpm ./librephotos-desktop-linux-x64.rpm`
- AppImage: make it executable (`chmod +x librephotos-desktop-linux-x64.AppImage`) and start it. To get it into the menu of your desktop, use a tool such as [Gear Lever](https://flathub.org/apps/it.mijorus.gearlever).

**LibrePhotos Viewer** is then in the menu of your desktop, and your file manager offers it under **Open with**. `librephotos-viewer picture.jpg` opens a picture from a terminal. A picture you open while the app runs goes to the same window.

**Making it your photo viewer.** Installing never changes which app opens your pictures. Choose **Set as default photo viewer** in the **⋮** menu of the viewer to make it the default for every picture and RAW format it reads, or pick it for one format in your file manager's **Open with** settings. The AppImage can't do that itself; use your file manager.

**HEIC and AVIF.** The app opens them with the library libheif. Ubuntu, Debian and Mint install it along with the app, and the AppImage brings its own copy. Fedora and openSUSE open AVIF but not HEIC, the format of iPhone photos, because of patents; [add the codecs](#codecs) there or use the AppImage. The app tells you when a decoder is missing.

**Videos** play with the GStreamer plugins of your system, which Ubuntu, Debian and Mint install along with the app. Fedora and openSUSE leave out formats of phone videos such as HEVC, and the AppImage itself plays only WebM. For every other video the app uses the program [ffmpeg](https://ffmpeg.org) on your computer. When it is missing, or can't read the video, the app shows the command that installs the right one for your system: copy it, run it in a terminal and go back to the app. The video then plays; you don't have to restart anything. This also works for the videos on your LibrePhotos server. If a video played with ffmpeg doesn't start within 10 seconds, the app starts it once more, and if that fails too, it says it can't play the video. Videos played with ffmpeg are shown at most 1280 pixels wide and with at most 30 frames per second, so that they play smoothly on slower computers too.

**Updating.** Install the newer `.deb` or `.rpm` the same way; your library, settings and edits stay. The AppImage knows where its updates are: Gear Lever and [AppImageUpdate](https://github.com/AppImageCommunity/AppImageUpdate) download only what changed.

**Removing it.** `sudo apt remove librephotos-viewer`, `sudo dnf remove librephotos-viewer` or `sudo zypper remove librephotos-viewer`; delete the AppImage file. The app's data stays; to remove it too, delete the folders `~/.local/share/com.librephotos.viewer` and `~/.cache/com.librephotos.viewer`. Your pictures and their sidecars are never in them.

**If the window stays empty** or flickers, usually with an NVIDIA graphics card, start the app with `WEBKIT_DISABLE_DMABUF_RENDERER=1 librephotos-viewer`.

#### Codecs for Fedora and openSUSE {#codecs}

These are the commands the app shows for videos, and what HEIC photos need. For HEIC, start the app again afterwards.

On Fedora, the first command turns on [RPM Fusion](https://rpmfusion.org/Configuration). The ffmpeg of Fedora itself (`ffmpeg-free`) can't read HEVC, so the second one replaces it. It also adds HEIC:

```bash
sudo dnf install https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm
sudo dnf install --allowerasing ffmpeg libheif-freeworld
```

On openSUSE, `opi` takes them from the Packman repository:

```bash
sudo zypper install opi
opi codecs
```

For HEIC photos, install one more package after that:

```bash
sudo zypper install libheif-ffmpeg
```

## Where the app keeps its data {#where-the-app-keeps-its-data}

| What | Where |
| --- | --- |
| The library, search index and settings | `%LOCALAPPDATA%\com.librephotos.viewer\local.db`; for the [Microsoft Store build](#the-microsoft-store-build) `%LOCALAPPDATA%\Packages\<LibrePhotos Viewer's package>\LocalCache\Local\com.librephotos.viewer\local.db` |
| Thumbnails and zoom tiles | `%LOCALAPPDATA%\com.librephotos.viewer\cache` and `tiles` |
| Your server sign-in | the server address and user in `settings.json` next to the database; the sign-in token in the Windows Credential Manager, on a Mac in the login Keychain, on Linux in the keyring of your desktop (GNOME Keyring, KWallet or another Secret Service) |
| Ratings, captions, keywords and dates you edit | next to each picture in an XMP sidecar by default, see [Where edits are saved](./editing.md#where-edits-are-saved) |

On a Mac the library and settings are in `~/Library/Application Support/com.librephotos.viewer` and the thumbnails and tiles in `~/Library/Caches/com.librephotos.viewer` (for the [Mac App Store build](#the-mac-app-store-build) both inside `~/Library/Containers/com.librephotos.viewer/Data`), on Linux in `~/.local/share/com.librephotos.viewer` and `~/.cache/com.librephotos.viewer` (or under `$XDG_DATA_HOME` and `$XDG_CACHE_HOME`). Deleting the folder resets the app; your pictures and their sidecars are not in it. The program itself lives in a separate folder (`%LOCALAPPDATA%\Programs\LibrePhotos Viewer` when installed just for you, `C:\Program Files\LibrePhotos Viewer` when installed for everyone), so an update or an uninstall never touches the data unless you ask for it.
