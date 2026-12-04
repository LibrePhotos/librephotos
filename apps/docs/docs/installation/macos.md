---
title: "Mac app (no Docker)"
description: "LibrePhotos Server as a Mac app for Apple silicon: a disk image with the server, the frontend and the machine learning services, a menu bar icon and the built-in updater. Installing, updating, backing up and uninstalling, step by step."
sidebar_position: 6
---

:::tip Download
<Since version="1.7.0" /> [**LibrePhotos-Server-macos-arm64.dmg**](https://github.com/LibrePhotos/librephotos/releases/latest/download/LibrePhotos-Server-macos-arm64.dmg)
from the latest release, for Macs with Apple silicon (M1 and newer) on macOS 14 Sonoma or newer.
Every release also carries it as `LibrePhotos-Server-<version>-macos-arm64.dmg`, the zip the
built-in updater downloads (`librephotos-macos-arm64.zip`) and `SHA256SUMS-macos-arm64` to [check
your download](#checking-your-download).
:::

## What it is

`LibrePhotos Server.app` is the same program as the [Windows app](windows-standalone.md): the API
server, the web frontend, the job workers, every machine learning service, ExifTool and ffmpeg,
compiled with [Nuitka](https://nuitka.net/), so no Python, Docker or database server has to be
installed. The database is SQLite, as in the [single container deployment](unified-deployment.md).
You use LibrePhotos in your browser at `http://localhost:8000/` (or at [another
address](#using-another-port) when another program uses that one); the app itself is an icon in the
menu bar and has no window and no Dock icon of its own.

It is a server: other devices on your network, such as a phone with a [mobile
app](../user-guide/mobile/index.md), can use it too once you [let them in](#other-devices). If you only
want to look at the pictures on your Mac, without a server, [LibrePhotos
Viewer](../user-guide/desktop/index.md) is the app for that.

ExifTool runs on the Perl that macOS ships. ffmpeg is LibrePhotos' own minimal build, licensed
under the GPL (version 2 or later), the same build the [Windows app](windows-standalone.md) has.

## Installing {#installing}

1. Download `LibrePhotos-Server-macos-arm64.dmg` and open it.
2. Drag **LibrePhotos Server** onto the **Applications** folder in the window that opens.
3. Eject the disk image (the eject button next to **LibrePhotos Server** in the Finder sidebar).
4. Open **LibrePhotos Server** from Applications or Launchpad. The first time, see [Opening it the
   first time](#first-start).

To find it again quickly, drag **LibrePhotos Server** from the Applications folder into the Dock. A click on it opens
your photos, also when LibrePhotos is open already.

The app lives in `/Applications`. If you are not an administrator of your Mac, drag it into the
`Applications` folder in your home folder (`~/Applications`) instead: the built-in updater needs to
write next to the app, which a standard user cannot do in `/Applications`.

### Opening it the first time {#first-start}

The app is signed with the project's Apple Developer ID and notarized by Apple, so macOS opens it like
any other downloaded app: the first time, it asks whether you want to open an app from the internet.
Click **Open**. Updates through the [built-in updater](#update-from-the-app) do not ask again.

### With Homebrew {#homebrew}

The repository has a Homebrew cask, `deploy/homebrew/librephotos-server.rb`. It installs the disk
image into `/Applications`, and `brew uninstall --cask librephotos-server` removes the app, its older
copy and the login item, while `--zap` also deletes the library. It is not published in a
tap yet, so install it from the file. The cask
says `auto_updates true`: the app [updates itself](#update-from-the-app), and `brew upgrade` leaves it
alone.

## Running it {#running-it}

Opening **LibrePhotos Server** starts the server and opens `http://localhost:8000/` in your
browser. The first start sets up the database, which takes a minute or two. The page says
"LibrePhotos is getting ready" and turns into LibrePhotos by itself (<Since version="1.8.0" /> up to
1.7.0 it said "LibrePhotos is updating"). If it says something else, see [If it does not
start](#if-it-does-not-start). Then:

1. Say what you would like to do, type your name and choose a password, see
   [The first questions](../user-guide/first-steps.md#first-time-setup-wizard).
2. Choose the folder with your photos, for example **Pictures** or a folder on an external drive, see
   [Choosing your photo folder](#photo-folder). LibrePhotos starts to read it right away. The machine learning models are downloaded once, into the data folder.
   <Since version="1.8.0" /> Your photos show up while the download runs.

The menu bar icon (the LibrePhotos logo, top right) has everything else: the status (greyed out),
**Open my photos**, the update items, **Start when the computer starts**, **Help**, **More** with **Check for
updates**, **Open data folder** and **Open logs**, and **Quit LibrePhotos**. <Since version="1.8.0" /> Up to 1.7.0 **Open my
photos** was called **Open LibrePhotos**, **Start when the computer starts** was called **Open at Login**, there
was no **Help**, and the items of **More** were in the menu itself.

<Since version="1.8.0" /> You can also quit it in the browser: click your picture at the top right of LibrePhotos and choose
**Quit LibrePhotos**. The page then says **LibrePhotos is closed** and how to open it again, and goes on by itself
as soon as LibrePhotos runs again. LibrePhotos asks first when it is still working on your photos or when photos
are still being uploaded. Only an admin sees the item, and only in a browser on this Mac. Closing the browser does
not quit LibrePhotos.

<Since version="1.8.0" /> When you open a bookmark of LibrePhotos while it is not open, the page says **LibrePhotos is closed** and
how to open it, and goes on by itself once LibrePhotos runs. This works in a browser on this Mac in which an admin has
opened LibrePhotos before; any other browser shows its own error page, as all of them did up to 1.7.0.

Quitting stops the server, the workers and every
service; so does logging out. <Since version="1.8.0" /> The workers finish the photo they are on first, which can take up
to half a minute while a job runs; the job goes on at the next start. The menu bar icon says **Closing...** until
the last process has ended; up to 1.7.0 it disappeared at once.

<Since version="1.8.0" /> The menu bar, the notifications, the message boxes and the pages LibrePhotos shows while it starts
or after a failed start use the language of the Mac, in English or German so far; any other language gets English.
`LIBREPHOTOS_LANGUAGE=en` or `=de` overrides it. The language of LibrePhotos itself is in **Settings**, and the logs
stay in English. Up to 1.7.0 all of these were only in English. How to add a language:
[Texts outside the web app](../development/contribution/app-texts.md).

<Since version="1.8.0" /> Opening **LibrePhotos Server** again while it runs, from Applications,
Launchpad or Spotlight, opens LibrePhotos in your browser. That also works while it starts, and when
[it started by itself](#open-at-login) without a browser. When you open it while it quits, it
finishes quitting and then starts again. Up to 1.7.0 nothing happened when you opened the running
app again.

The services that need no model choice run from the start, as on Windows: metadata (ExifTool),
thumbnails, similar photos and the tags, search and similarity model. Faces and captions are on by
default too. Text recognition starts once you choose a model for it in the **Admin area**.

### If it does not start {#if-it-does-not-start}

<Since version="1.8.0" /> The page in your browser says what happened. Your photos are safe in all of
these cases.

| The page says | What to do |
| --- | --- |
| **LibrePhotos could not start** | Open **LibrePhotos Server** again. The same page then goes on by itself. If it says this again, restart the Mac and try once more. |
| **LibrePhotos is not open any more** | It was closed, or it stopped by itself. Open **LibrePhotos Server** again. |
| **There is not enough free space on this computer** | Delete things you no longer need, empty the Trash, and open **LibrePhotos Server** again. |
| **Another program is in the way** | Restart the Mac and open **LibrePhotos Server** before other programs. If it stays, see [Using another port](#using-another-port). |

If no page is open, a message says the same.

If it still does not start, the reason is in a file named `console.log`:

1. In the Finder, choose **Go > Go to Folder...** in the menu bar at the top.
2. Paste `~/Library/Application Support/LibrePhotos/logs` and press Return.
3. Open `console.log`. The reason is near the end. If you have opened LibrePhotos again since then,
   it is in `console.previous.log`.

To ask for help, send the end of that file with your question. Read it first: it can hold names of
your photos and folders.

### Choosing your photo folder {#photo-folder}

<Since version="1.8.0" /> The list shows your Pictures folder, every connected drive with its name, your Desktop,
Documents and Downloads folders, and below them the other folders of your home folder. Click the
folder with your photos; the folders inside it are included. A drive you plug in appears in the list
after a few seconds.

You can choose another folder later in **Admin area > Users**. That also works while the drive with
the old folder is not connected. Up to 1.7.0 only folders in your home folder could be chosen, unless
you started the app with `--photos`.

Not offered are the folders of macOS, `~/Library` and the data folder of LibrePhotos itself. A folder
in `~/Library` can still be typed, for example a cloud drive in `~/Library/CloudStorage`. To allow only one folder and what is in it, start
the app with `--photos` (see [Running a command](#running-a-command)), for example
`--photos "/Volumes/Photos"`.

### Privacy prompts {#privacy-prompts}

macOS asks before an app reads your Desktop, Documents and Downloads folders, external drives or
network drives. <Since version="1.8.0" /> It asks when you open or choose such a folder in the list, not when the list
appears; up to 1.7.0 the first scan made it ask. Click **Allow**. Another folder, such as
**Pictures**, needs no prompt.

If you did not allow it, LibrePhotos says that macOS does not let it read the folder. Open **System
Settings > Privacy & Security > Files and Folders** and turn the folder on for **LibrePhotos Server**.

### Other devices {#other-devices}

LibrePhotos only answers on this Mac unless you start it with another address. A phone, a tablet or
another computer in your home network needs that:

1. Finish the first-time setup in the browser on this Mac first. Until there is an admin account,
   whoever opens LibrePhotos first creates it.
2. In the menu bar menu, turn off **Start when the computer starts** if it is on: that start does not use the new
   address. Then choose **Quit LibrePhotos**. While LibrePhotos runs, the next step does nothing.
3. Open **Terminal**, paste this line, press Return and leave the window open:

   ```bash
   "/Applications/LibrePhotos Server.app/Contents/MacOS/LibrePhotos Server" run --host 0.0.0.0
   ```

   If macOS asks whether **LibrePhotos Server** may accept incoming network connections, click
   **Allow**. Start LibrePhotos this way from now on.
4. On the phone, open `http://<IP address>:8000/` in the browser and sign in with your name and
   password. The IP address is in **System Settings > Network**, in the **Details** of your connection.
   If it stops working later, look the address up again: it can change. `http://<your-mac-name>.local:8000/`
   works on many devices too.

Give every family member [an account](../user-guide/managing-users.md) and [share your photos with
them](../user-guide/sharing.md#sharing-photos-in-a-family). This is for your home network only:
LibrePhotos answers over plain HTTP, so do not open the port to the internet.

### Where things go {#where-things-go}

| What | Where |
| --- | --- |
| The app | `/Applications/LibrePhotos Server.app` |
| The database, thumbnails, models, secret key | `~/Library/Application Support/LibrePhotos` |
| Logs (`console.log`, `update.log`, ...) | `~/Library/Application Support/LibrePhotos/logs` |
| <Since version="1.8.0" /> The port it uses when 8000 is taken | `web-port.json` in the data folder (see [Using another port](#using-another-port)) |
| Start when the computer starts | `~/Library/LaunchAgents/com.librephotos.server.plist` |
| Your photos | where they are; LibrePhotos does not move or copy them |

The app never writes into its own bundle, so its code signature stays valid. `--data-dir` chooses
another data folder, for example on an external drive (see [Running a command](#running-a-command)).

### Start when the computer starts {#open-at-login}

Off unless you turn it on. <Since version="1.8.0" /> When LibrePhotos is opened for the second time and has photos, it asks
once: **Open LibrePhotos by itself when the computer starts?** You can change it at any time in the **Admin area** under
**Site settings** (**Open LibrePhotos by itself when this computer starts**), or with **Start when the computer starts**
in the menu bar menu (up to 1.7.0 it was called **Open at Login** and was the only way). The question and the switch are
only shown to an admin, in a browser on this Mac. In Terminal it is

```bash
"/Applications/LibrePhotos Server.app/Contents/MacOS/LibrePhotos Server" start-at-login on
```

(`off` turns it off, `status` says which). LibrePhotos then starts without opening the browser when
you log in; open **LibrePhotos Server** when you want to see your photos. If LibrePhotos is already open when the login
item runs, macOS counts that as opening it again, so the browser may open. It is a launch agent, `~/Library/LaunchAgents/com.librephotos.server.plist`, which macOS
lists under **System Settings > General > Login Items & Extensions** as **LibrePhotos Server**; it
starts the app with the data folder it runs with.

### Running a command {#running-a-command}

The program inside the app takes the same options as `librephotos.exe` on Windows:

```bash
cd "/Applications/LibrePhotos Server.app/Contents/MacOS"
./"LibrePhotos Server" --help
./"LibrePhotos Server" manage createadmin admin admin@example.com
./"LibrePhotos Server" --data-dir "/Volumes/Photos/LibrePhotos" run
```

Quit the app from the menu bar first when you start it by hand, or use another data folder.
`manage <command>` runs any `manage.py` command against the same data folder; options such as
`--data-dir` come before `manage`.

### Using another port {#using-another-port}

LibrePhotos shows its pages on port 8000. <Since version="1.8.0" /> When another program uses that
port, LibrePhotos takes a free one by itself, opens the right address, and keeps that port for the
next time. Once port 8000 is free again, LibrePhotos answers on both, so every bookmark you saved
works. [How the port is chosen](windows-standalone.md#using-another-port) is the same as on Windows. Up to 1.7.0
LibrePhotos did not start while another program used port 8000.

To choose the port yourself, for example for a bookmark that must never change:

```bash
"/Applications/LibrePhotos Server.app/Contents/MacOS/LibrePhotos Server" run --port 8080
```

LibrePhotos never replaces a port you gave: when it is taken, LibrePhotos says so and does not start.
With `--host 0.0.0.0` (for the [phone app](#other-devices)) and no `--port`, it always uses 8000, because
the other devices have that address.

The services have ports of their own on this Mac, from 8001 up; the `SIDECAR_PORT_*` variables in
[Environment variables](environment-variables.md) move them.

## Updating {#updating}

An update replaces the app and keeps the data folder: your photos, albums, people, users and
settings are all still there afterwards.

### Updating from LibrePhotos {#update-from-the-app}

When a newer release is out, the **Admin area** shows an **Update available** card and the menu bar
menu an update item.

1. Click **Download update** on the card, or choose **Download LibrePhotos 1.8.0** in the menu bar
   menu. LibrePhotos downloads the release from GitHub while it keeps running and checks it against
   the release's `SHA256SUMS-macos-arm64`.
2. When it is ready, click **Restart to update** (or choose it in the menu). If a job such as a scan
   runs, LibrePhotos asks first; the job goes on after the restart.
3. LibrePhotos quits, puts the new app in place and opens it again. The browser page reloads by
   itself once the new release answers.

What happens next to the app (in `/Applications`, or wherever you put it):

- The download goes into `LibrePhotos Server.app-1.8.0.partial` and is unpacked into
  `LibrePhotos Server.app-1.8.0`, with a small `LibrePhotos Server.app-1.8.0.librephotos-update.json`
  next to it that says it was checked. Neither is an app to macOS, so neither shows up in Launchpad.
  <Since version="1.8.0" /> The `.librephotos-update.json` file is written before the unpacked app gets its
  name, so quitting LibrePhotos at that moment no longer leaves a `LibrePhotos Server.app-1.8.0` that every
  later try refused as "in the way" until you deleted it by hand (up to 1.7.0).
- On **Restart to update**, `LibrePhotos Server.app` is renamed to `LibrePhotos Server.app-old` and
  the new copy to `LibrePhotos Server.app`. The Dock, Launchpad and the login item keep starting
  the same path.
- `LibrePhotos Server.app-old` stays as the way [back to the previous release](#going-back). The one
  from the update before is deleted once the new release answers, but only when it holds nothing
  but that release. Each update writes `update.log` in the logs folder.

The update is not possible, and the card links these steps instead, when LibrePhotos cannot write
next to the app (a standard user and `/Applications`), or when the data folder or a photo folder is
inside the app.

### Updating by hand {#update-by-hand}

1. Quit LibrePhotos (menu bar: **Quit LibrePhotos**).
2. Download the new disk image and drag **LibrePhotos Server** onto **Applications** again; choose
   **Replace**.
3. Open it. A release that updates the database backs it up into `db/backups` in the data folder
   first.

### Going back to the previous release {#going-back}

1. Quit LibrePhotos.
2. In `/Applications`, rename `LibrePhotos Server.app` to `LibrePhotos Server new.app` and
   `LibrePhotos Server.app-old` to `LibrePhotos Server.app`.
3. If the new release updated the database, put the copy from before the update back: the newest
   one in `db/backups` in the data folder, as [Restoring a backup](upgrading.md#restore) shows.
4. Open **LibrePhotos Server**.

## Backing up {#backing-up}

Everything LibrePhotos knows about your library is in `~/Library/Application Support/LibrePhotos`.
Time Machine backs it up with the rest of your home folder. For a copy of your own, quit LibrePhotos
first and copy the whole folder; the `db` folder and `protected_media/secret.key` are the parts you
cannot get back by scanning again.

## Uninstalling {#uninstalling}

The app has an uninstaller that quits LibrePhotos, removes the app, its older copies next to it and
the login item, and keeps your library:

```bash
"/Applications/LibrePhotos Server.app/Contents/Resources/uninstall.sh"
```

Add `--delete-data` to delete the library in `~/Library/Application Support/LibrePhotos` too. By
hand:

1. Quit LibrePhotos (menu bar: **Quit LibrePhotos**).
2. Turn off **Start when the computer starts** if it is on, or delete
   `~/Library/LaunchAgents/com.librephotos.server.plist`.
3. Move `LibrePhotos Server.app` and `LibrePhotos Server.app-old` from Applications to the Trash.
4. Only if you do not want to keep your library: move `~/Library/Application Support/LibrePhotos`
   to the Trash. A later install picks up a library you kept where you left it.

Your photos in your own folders are not touched.

## Checking your download {#checking-your-download}

In Terminal, in the folder with the download and `SHA256SUMS-macos-arm64` from the same release:

```bash
shasum -a 256 -c SHA256SUMS-macos-arm64 --ignore-missing
```

`OK` after the file name means it is the file the release has.

## Coming from Docker {#coming-from-docker}

There is no import from a Docker installation. The standard Docker setup keeps its library in
PostgreSQL, the Mac app in SQLite, and the database stores the photo paths as the container sees
them (`/data/...`), not as your Mac does. You can keep running LibrePhotos in Docker Desktop, or
start with an empty library in the Mac app and scan the same folders again: photos, dates, places,
things and faces come back from the files, but albums, face names, favorites and other edits made
in LibrePhotos do not.

## Intel Macs and the Mac App Store {#limits}

There is no build for Intel Macs: ONNX Runtime, which runs the machine learning models, and the RAW
decoder and cryptography packages LibrePhotos uses no longer publish packages for them.

LibrePhotos Server is not in the Mac App Store, and is not planned to be. Apps there must run in
Apple's sandbox, which only lets an app read folders you pick in its own dialog each time, cannot
update themselves, and may not download the machine learning models after installing. The ffmpeg
build LibrePhotos ships is licensed under the GPL, which the App Store's terms do not allow.

## Building it yourself

See [the developer page](../development/contribution/backend/macos-app.md).
