---
title: "LibrePhotos for Linux"
description: "LibrePhotos on a Linux desktop, step by step: installing with one command, the first start, the icon in the panel, quitting, your photo folder, updating, backing up and removing it. For administrators: commands, ports and files."
sidebar_position: 6.5
---

<Since version="1.9.0" /> This page is about the program for your own Linux computer. For a NAS or a server that is
always on, use [Docker](index.md#docker).

:::tip Install
Open a terminal, paste this line and press Enter:

```bash
curl -fsSL https://github.com/LibrePhotos/librephotos/releases/latest/download/install-linux.sh | sh
```

For Ubuntu 22.04, Debian 12, Fedora 36, openSUSE Tumbleweed, Arch and other systems of that age or newer, on a
computer with an Intel, AMD or ARM processor (64-bit).
:::

## What is it? {#what-it-is}

LibrePhotos keeps your photo library on your computer. It reads your photos, recognises what is in them, and lets you
search them, for example for "dog" or "beach".

You use LibrePhotos in your web browser. Your photos stay on your computer, and LibrePhotos does not upload them. When
you close the browser, LibrePhotos goes on running, see [Where is LibrePhotos?](#panel-icon)

If you only want to look at the pictures in your folders, and not search them by what is in them, [LibrePhotos
Viewer](../user-guide/desktop/index.md) is enough. [Which program do I need?](/download) helps you choose.

## How do I install it? {#installing}

Use the command above, as yourself and without `sudo`. It downloads LibrePhotos (about 200 MB), checks the download, puts it into
`.local/opt/librephotos` in your home folder and adds **LibrePhotos** to your app menu. Then it opens LibrePhotos.

Nothing outside your home folder changes. Other people with an account on this computer install it for themselves.

You can [read the script](https://github.com/LibrePhotos/librephotos/blob/dev/apps/backend/linux/install.sh) first, or
[install it by hand](#by-hand).

## What happens when I open it the first time? {#running-it}

LibrePhotos opens by itself. The first start takes a minute or two. The page says **LibrePhotos is
getting ready** and turns into LibrePhotos when it is done.

![The page LibrePhotos shows at its first start: LibrePhotos is getting ready. This is the first start. It takes a minute or two. LibrePhotos then opens here by itself.](/img/guide/first-start-getting-ready.webp)

If the page says something else, see [What if it does not start?](#if-it-does-not-start)

Then LibrePhotos asks three short questions:

1. What you would like to do with your photos.
2. Your name and a password. You sign in with them.
3. Where your photos are, see [Which folder do I choose?](#photo-folder)

LibrePhotos then reads your photos. The first ones appear after a few seconds, and the others follow by themselves.
[First steps](../user-guide/first-steps.md#first-time-setup-wizard) has more about the questions.

To recognise what is in your photos, LibrePhotos downloads about 1 GB once. After that you can type what you are
looking for into the search box at the top.

## Where is LibrePhotos? I see no window. {#panel-icon}

LibrePhotos runs in the background and shows its pages in your browser. Its icon, the LibrePhotos logo, is in the panel,
next to the clock. Click it with the right mouse button to see its menu:

- At the top, in grey, what LibrePhotos is doing, for example **LibrePhotos is running**.
- **Open my photos** opens LibrePhotos in your browser.
- **Start when the computer starts**, see [Should LibrePhotos start with my computer?](#start-at-login)
- **Help** opens this page.
- **More** has **Check for updates**, **Open data folder** and **Open logs**.
- **Quit LibrePhotos**.

KDE Plasma, Xfce, Cinnamon, MATE, LXQt and Ubuntu show the icon. GNOME on Fedora, Debian and Arch has no place for
such icons unless you install the extension [AppIndicator and KStatusNotifierItem
Support](https://extensions.gnome.org/extension/615/appindicator-support/). You do not need the icon: LibrePhotos itself
has everything that is in its menu.

## How do I quit LibrePhotos? {#quitting}

Click the round button with your initials at the top right of LibrePhotos and choose **Quit LibrePhotos**, or choose
it in the menu of the icon in the panel.

The page then says **LibrePhotos is closed** and how to open it again. LibrePhotos asks first when it is still
working on your photos or when photos are still being uploaded. Only admins, such as the person who set up
LibrePhotos, see the item, and only in a browser on this computer.

Closing the browser does not quit LibrePhotos. Logging out of your computer does.

## How do I open it again? {#opening-again}

Click **LibrePhotos** in your app menu. This also works while LibrePhotos is already open. Or type `librephotos` in a
terminal.

When you open a bookmark of LibrePhotos while it is closed, the page says **LibrePhotos is closed** and how to open it.
It goes on by itself once LibrePhotos runs again.

## Which folder do I choose? {#photo-folder}

The list shows your Pictures folder, every connected drive with its name, your Desktop, Documents and Downloads folders,
and the other folders of your home folder. Click the folder with your photos. The folders inside it are included.

You can choose another folder later in **Admin area > Users**.

### My photos are on an external drive {#external-drive}

Plug the drive in and open it once in your file manager, so that Linux connects it. It appears in the list after a few
seconds. Click the folder with your photos on it.

You can unplug the drive afterwards. You can still look through your photos and search them, because LibrePhotos
keeps smaller copies of them on your computer. See [Photos on an external
drive](../user-guide/library.md#external-drive).

## Should LibrePhotos start with my computer? {#start-at-login}

That is up to you. It is off unless you turn it on. When you open LibrePhotos for the second time and it has photos, it
asks you once: **Open LibrePhotos by itself when the computer starts?**

You can change it at any time:

- in the menu of the icon in the panel, with **Start when the computer starts**, or
- in the **Admin area** under **Site settings**, with **Open LibrePhotos by itself when this computer starts**.

When it starts with your computer, it does not open your browser.

## What if it does not start? {#if-it-does-not-start}

The page in your browser says what happened. Your photos are safe in all of these cases.

| The page says | What to do |
| --- | --- |
| **LibrePhotos could not start** | Open **LibrePhotos** again. The same page then goes on by itself. If it says this again, restart the computer and try once more. |
| **LibrePhotos is not open any more** | It was closed, or it stopped by itself. Open **LibrePhotos** again. |
| **There is not enough free space on this computer** | Delete things you no longer need and open **LibrePhotos** again. |
| **Another program is in the way** | Restart the computer and open **LibrePhotos** before other programs. If it stays, see [Using another port](#using-another-port). |

If it still does not start, the reason is near the end of the file `console.log` in the folder
`~/.local/share/LibrePhotos/logs`. If you have opened LibrePhotos again since then, it is in `console.previous.log`.

To ask for help, send the end of that file with your question. Read it first: it can hold names of
your photos and folders.

## Can I see my photos on my phone? {#other-devices}

LibrePhotos only opens on this computer until you let others in. For a phone, a tablet or another computer in your home
network:

1. Click the phone icon (**Phone and family**) at the top right on this computer.
2. Click **Open it for other devices**.
3. Point the camera of your phone at the code on the page, and sign in with your name and password. The page
   also says how to [back up the phone](../user-guide/other-devices.md#back-up-your-phone).

If the phone finds nothing, a firewall may be in the way. Open the port of LibrePhotos in it:

```bash
sudo ufw allow 8000/tcp                                             # Ubuntu
sudo firewall-cmd --permanent --add-port=8000/tcp && sudo firewall-cmd --reload   # Fedora, openSUSE
```

[Phone and other devices](../user-guide/other-devices.md) says how to close it again.

## I forgot my password {#forgotten-password}

Open a terminal, type this with the name you sign in with, and choose a new one:

```bash
librephotos manage changepassword heinz
```

## How do I update? {#updating}

An update replaces the program and keeps your library: your photos, albums, people, users and settings are all still
there afterwards.

### Updating from LibrePhotos {#update-from-the-app}

When a newer version is out, the **Admin area** shows an **Update available** card, and the menu of the icon in the panel
has an update item.

1. Click **Download update** on the card. LibrePhotos downloads the new version while it keeps running.
2. When it is ready, click **Restart to update**. If LibrePhotos is still working on your photos, it asks first. That
   work goes on after the restart.
3. LibrePhotos quits, puts the new version in place and opens again. The page in your browser reloads by itself.

### Updating with the command {#update-by-hand}

Quit LibrePhotos and run the [install command](#installing) again.

### Going back to the previous version {#going-back}

1. Quit LibrePhotos.
2. Swap the two program folders:

   ```bash
   cd ~/.local/opt
   mv librephotos librephotos-new
   mv librephotos-old librephotos
   ```

3. If the new version updated the database, put the copy from before the update back: the newest
   one in `db/backups` in the data folder, as [Restoring a backup](upgrading.md#restore) shows.
4. Open **LibrePhotos**.

## How do I back up my library? {#backing-up}

Your photos stay in your own folders: back them up as you always do. What LibrePhotos knows about them, such as
albums, names of people and favorites, is in its data folder.

1. Quit LibrePhotos.
2. Copy the folder `~/.local/share/LibrePhotos`, for example to an external drive. In your file manager, press
   **Ctrl+H** in your home folder to see `.local`.

The `db` folder and `protected_media/secret.key` in it are the parts you cannot get back by reading your photos
again.

## How do I remove LibrePhotos? {#uninstalling}

```bash
~/.local/opt/librephotos/uninstall.sh
```

This quits LibrePhotos and removes the program, its entry in the app menu and its start with the computer.

Your photos in your own folders are not touched. Your library stays in `~/.local/share/LibrePhotos`, so LibrePhotos finds
it again when you install it later. To delete the library too, add `--delete-data`.

## For administrators {#administrators}

The rest of this page is technical. You do not need it to use LibrePhotos.

### What is in the program {#inside-the-program}

It is the same program as the [Windows](windows-standalone.md) and [Mac](macos.md) apps: the API server, the web
frontend, the job workers, every machine learning service, ExifTool and ffmpeg, compiled with
[Nuitka](https://nuitka.net/), so no Python, Docker or database server has to be installed. The database is SQLite.
It answers at `http://127.0.0.1:8000/`, or at [another address](#using-another-port) when another program uses that one.

It needs glibc 2.35 or newer, so it does not run on Alpine, and Perl, which ExifTool is written in. Almost every Linux
desktop has Perl, and the install script checks it. ffmpeg is LibrePhotos' own minimal build, licensed under the GPL
(version 2 or later).

The notifications, the menu in the panel and the pages LibrePhotos shows while it starts use the language of your
computer, in English, German or French so far. `LIBREPHOTOS_LANGUAGE=en`, `=de` or `=fr` overrides it.

### Where things go {#where-things-go}

| What | Where |
| --- | --- |
| The program | `~/.local/opt/librephotos` |
| The database, thumbnails, models, secret key | `~/.local/share/LibrePhotos` |
| Logs (`console.log`, `update.log`, ...) | `~/.local/share/LibrePhotos/logs` |
| The port it uses when 8000 is taken | `web-port.json` in the data folder |
| The app menu entry and its icons | `~/.local/share/applications/com.librephotos.server.desktop`, `~/.local/share/icons/hicolor` |
| The command | `~/.local/bin/librephotos` |
| Start when the computer starts | `~/.config/autostart/com.librephotos.server.desktop` |
| Your photos | where they are; LibrePhotos does not move or copy them |

`XDG_DATA_HOME` and `XDG_CONFIG_HOME` move these folders.

### Installing by hand {#by-hand}

Every release has `librephotos-linux-x64.zip` and `librephotos-linux-arm64.zip`, each also with the version in its name,
and their checksums in `SHA256SUMS-linux-x64` and `SHA256SUMS-linux-arm64`:

```bash
sha256sum -c SHA256SUMS-linux-x64 --ignore-missing
unzip librephotos-linux-x64.zip -d ~/.local/opt
~/.local/opt/librephotos/librephotos app-menu on
```

`app-menu on` adds the app menu entry and the command `librephotos`, and `app-menu off` removes them.

The install script takes `--version=1.9.0` for a certain release and `--no-start`. `LIBREPHOTOS_FOLDER` chooses another
folder:

```bash
curl -fsSL https://github.com/LibrePhotos/librephotos/releases/latest/download/install-linux.sh | LIBREPHOTOS_FOLDER=/opt/photos/librephotos sh
```

### Running a command {#running-a-command}

```bash
librephotos --help
librephotos manage createadmin admin admin@example.com
librephotos --data-dir /mnt/photos/LibrePhotos run
librephotos start-at-login on
```

Quit LibrePhotos first when you start it by hand, or use another data folder. `manage <command>` runs any `manage.py`
command against the same data folder; options such as `--data-dir` come before `manage`. If your shell does not find
`librephotos`, log out and in again, or use `~/.local/bin/librephotos`.

Without a desktop, for example over SSH, LibrePhotos starts without an icon and without opening a browser. For a
computer that is always on, [Docker](index.md#docker) is the better choice.

### Using another port {#using-another-port}

LibrePhotos shows its pages on port 8000. When another program uses that port, LibrePhotos takes a free one by itself,
opens the right address, and keeps that port for the next time. [How the port is
chosen](windows-administrators.md#using-another-port) is the same as on Windows.

To choose the port yourself, for example for a bookmark that must never change:

```bash
librephotos run --port 8080
```

LibrePhotos never replaces a port you gave: when it is taken, LibrePhotos says so and does not start. The services have
ports of their own, from 8001 up; the `SIDECAR_PORT_*` variables in [Environment variables](environment-variables.md)
move them.

### The files of an update {#update-files}

LibrePhotos downloads the release from GitHub and checks it against the release's checksums. Next to the program folder:

- The download goes into `librephotos-1.9.1.partial` and is unpacked into `librephotos-1.9.1`.
- On **Restart to update**, `librephotos` is renamed to `librephotos-old` and the new folder to `librephotos`. The app
  menu, the command and the start with the computer keep starting the same path.
- `librephotos-old` stays as the way [back to the previous version](#going-back). Each update writes `update.log` in the
  logs folder.

The card links the steps by hand instead when LibrePhotos cannot write next to its folder, or when the data folder or a
photo folder is inside it.

### Coming from Docker {#coming-from-docker}

There is no import from a Docker installation: the database stores the photo paths as the container sees them
(`/data/...`). You can start with an empty library and scan the same folders again. Photos, dates, places, things and
faces come back from the files, but albums, face names, favorites and other edits made in LibrePhotos do not.

### Building it yourself {#building-it-yourself}

[The Linux app](../development/contribution/backend/linux-app.md) has the steps.
