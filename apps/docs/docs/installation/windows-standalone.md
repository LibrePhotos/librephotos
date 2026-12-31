---
title: "LibrePhotos for Windows"
description: "LibrePhotos for Windows, step by step: installing, the first start, where the program is, quitting, your photo folder, updating, backing up and removing it. For administrators: the zip, commands, ports and files."
sidebar_position: 5
---

:::tip Download
<Since version="1.7.0" /> [**Download LibrePhotos for Windows**](https://github.com/LibrePhotos/librephotos/releases/latest/download/LibrePhotos-Setup.exe)
(`LibrePhotos-Setup.exe`, for 64-bit Windows 10 and 11). It needs no administrator rights.

There is also a zip without an installer, see [Running it from the zip](windows-administrators.md#running-it).
:::

## What is it? {#what-is-it}

LibrePhotos for Windows is a program for your own PC. It reads your photos, recognises what is in them, and lets
you search them, for example for "dog" or "beach".

You use LibrePhotos in a window of its own. The window shows LibrePhotos the way a web browser does: your photos stay
on your PC, and LibrePhotos does not upload them. When you close the window, LibrePhotos goes on running in the
background with a small icon in the tray, at the bottom right of the screen, see [Where is LibrePhotos?](#tray)

If you only want to look at the pictures in your folders, and not search them by what is in them, [LibrePhotos
Viewer](../user-guide/desktop/index.md) is enough. [Which program do I need?](/download) helps you choose.

## How do I install it? {#installing}

<Since version="1.7.0" /> The installer puts LibrePhotos into your own user account. It needs no administrator
rights and changes nothing for the other users of the PC.

1. Download `LibrePhotos-Setup.exe` (see above). It is about 110 MB.
2. Double-click it. Windows may show **Windows protected your PC**, because the installer is not
   signed yet: click **More info**, then **Run anyway**.
3. Choose how you want to open LibrePhotos. **Put a LibrePhotos icon on the desktop** is ticked,
   **Open LibrePhotos by itself when the computer starts** is not. Click **Install**.
4. Leave **Open LibrePhotos now** ticked and click **Finish**. LibrePhotos opens in its window, see [What happens
   when I open it the first time?](#first-start)

The installer speaks the language of Windows, in English, German or French so far.

## What happens when I open it the first time? {#first-start}

LibrePhotos opens by itself. The first start takes a minute or two. The page says **LibrePhotos is
getting ready** and turns into LibrePhotos when it is done.

![The page LibrePhotos shows at its first start: LibrePhotos is getting ready. This is the first start. It takes a minute or two. LibrePhotos then opens here by itself.](/img/guide/first-start-getting-ready.webp)

If the page says something else, see [What if it does not start?](#if-it-does-not-start)

<Since version="1.8.0" /> Then LibrePhotos asks three short questions:

1. What you would like to do with your photos.
2. Your name. On your own PC you need no password, see [Do I need a
   password?](../user-guide/other-devices.md#without-a-password)

   ![The second question: What is your name? LibrePhotos opens your photos on this computer without a password. A field with the name Anna, the link Let Windows ask who I am each time, and the buttons Back and Continue.](/img/guide/first-start-name.webp)

3. Where your photos are, see [Which folder do I choose?](#photo-folder)

<Since version="1.8.0" /> LibrePhotos then reads your photos. The first ones appear after a few seconds, and the
others follow by themselves. You can look at them while it reads. [First
steps](../user-guide/first-steps.md#first-time-setup-wizard) has more about the questions.

To recognise what is in your photos, LibrePhotos downloads about 650 MB once. That needs an internet connection.
After that you can type what you are looking for into the search box at the top:

<Screenshot id="search-results" />

## Where is LibrePhotos? I see no window. {#tray}

LibrePhotos runs in the background. Its icon is in the tray, at the bottom right of the screen next to the clock.
Windows 11 may hide a new icon behind the **^** arrow (**Show hidden icons**). Drag it from there onto the taskbar
to keep it in view.

Click the icon to open your photos. Right-click it for its menu:

| Menu item | What it does |
|---|---|
| The greyed first line | What LibrePhotos is doing |
| **Open my photos** (also a plain click) | Opens the [window of LibrePhotos](#app-window), or brings it to the front |
| <Since version="1.8.0" /> **Open in browser** | Opens LibrePhotos in a tab of your web browser instead |
| An update, when there is one | [Updates from LibrePhotos](#update-from-the-app) |
| **Start when the computer starts** | Ticked when LibrePhotos starts by itself after you sign in to Windows |
| **Help** | Opens this page |
| **More** | **Check for updates** (see [How do I know there is an update?](#update-notifications)), **Open data folder** and **Open logs** |
| **Quit LibrePhotos** | See [How do I quit LibrePhotos?](#quitting) |

<Since version="1.4.0" /> The icon appears as soon as LibrePhotos starts. While it starts, the first line of its
menu says what it is doing: **Starting...**, **Updating the database (3 of 7)** after an update, **Starting
services...**, and finally **LibrePhotos is running**. The first start after an update also shows a notification,
because updating the database can take a few minutes.

## Why a window of its own? {#app-window}

<Since version="1.8.0" /> LibrePhotos opens in a window of its own, with the LibrePhotos icon in the taskbar and without
the address bar, tabs and bookmarks of a browser. The window is an app window of Microsoft Edge, which comes with
Windows. Without Edge, LibrePhotos uses Google Chrome or Brave, and without any of them a tab of your web browser.

The window keeps its own sign-in and settings, apart from your browser. It does not change your browser, its
bookmarks or its history, and it does not become your default browser. Closing the window does not quit LibrePhotos:
click the tray icon to open it again. Quitting LibrePhotos closes the window too.

To use LibrePhotos in a tab of your browser once, choose **Open in browser** in the [menu of the tray icon](#tray).
To always get a tab, start `librephotos.exe run --browser-tab`, or set the environment variable
`LIBREPHOTOS_OPEN_IN` to `browser`, see [Options](windows-administrators.md#options).

## How do I quit LibrePhotos? {#quitting}

<Since version="1.8.0" /> Click the round button with your initials at the top right of LibrePhotos and choose
**Quit LibrePhotos**:

<Screenshot id="account-menu" />

The page then says **LibrePhotos is closed** and how to open it again. Leave it open if you like: it goes on by
itself as soon as LibrePhotos runs again. LibrePhotos asks first when it is still working on your photos or when
photos are still being uploaded. Only admins, such as the person who set up LibrePhotos, see the item, and only in
a browser on this PC.

**Quit LibrePhotos** in the [menu of the tray icon](#tray) does the same. Closing the window or the browser does not quit LibrePhotos.

Quitting can take up to half a minute while LibrePhotos is working on a photo. The tray icon says **Closing...**
until it is done, and LibrePhotos goes on with that work at the next start.

## How do I open it again? {#opening-again}

Double-click the LibrePhotos icon on your desktop, or open the Start menu, type `LibrePhotos` and press Enter. It
opens the window with your photos, or brings it to the front. This also works while LibrePhotos is open already. Opening it while it closes
waits for that and then starts it.

### What if I open a bookmark while LibrePhotos is closed? {#bookmark}

<Since version="1.8.0" /> When you open a bookmark of LibrePhotos while it is not open, the page says **LibrePhotos is closed** and
how to open it. Open LibrePhotos, and the page goes on by itself. If Windows asks who you are each time, confirm it in the window that opens; the old page goes on after that. This works in a browser on this PC in which an admin
has opened LibrePhotos before; any other browser shows its own error page.

If another program uses the address later, the browser shows that program, and the page of LibrePhotos is gone for good. After
you uninstall LibrePhotos, the browser still says **LibrePhotos is closed** at the old address as long as nothing else uses
it. Delete the bookmark, or the site data of `127.0.0.1` in the browser's settings, to get rid of it.

## Should LibrePhotos start with my computer? {#open-at-start}

<Since version="1.8.0" /> LibrePhotos does not open by itself unless you want it to. When it is opened for the second time and
has photos, it asks once: **Open LibrePhotos by itself when the computer starts?** Choose **Yes** and LibrePhotos
is ready as soon as you open it. It stays in the background and opens no window, so Windows asks nothing either
until you open LibrePhotos yourself. It does not ask again,
and not at all if you turned it on in the installer.

You can change it at any time, in the **Admin area** under **Site settings** (**Open LibrePhotos by itself when this
computer starts**), in the [menu of the tray icon](#tray), or in **Settings > Apps > Startup** of Windows. The question
and the switch are only shown to an admin, in a browser on the PC LibrePhotos runs on.

## Which folder do I choose? {#photo-folder}

<Since version="1.8.0" /> The list shows your Pictures folder, every connected drive with its name, such as
**Photos (E:)**, your Desktop, Documents and Downloads folders, and below them the other folders of your user
folder under **Other folders of** and your name. Click the folder with your photos. The folders inside it are
included. Click the arrow in front of a folder to see the folders inside it.

<Since version="1.10.0" /> Last in the list is the drive Windows is on, such as **Windows (C:)**. Click it to see its
folders, and then the one with your photos, such as `C:\Photos`.

![Question 3 of 3, Where are your photos? The list shows Pictures, the drives Data (D:) and Photos (E:), Desktop, Documents, Downloads, Other folders of Anna and Windows (C:), with the hint: Are your photos on an external drive? Plug it in. It appears here.](/img/guide/choose-photo-folder.webp)

You can choose another folder later: click the round button with your initials, choose **Settings**, and under
**Account and photo folder** click **Choose another folder**. It shows the same list. That also works while the
drive with the old folder is not connected.

A network drive appears once it has a drive letter (File Explorer → **This PC** → **Map network drive**). The
folders of Windows and of your programs, and `AppData`, are not offered, see
[Folders LibrePhotos does not offer](windows-administrators.md#photos-option).

### My photos are on an external drive {#external-drive}

<Since version="1.8.0" /> Plug the drive in. It appears in the list after a few seconds. Click the folder with your
photos on it.

You can unplug the drive afterwards. You can still look through your photos and search them, because LibrePhotos
keeps smaller copies of them on your PC. Nothing is deleted. When you plug the drive in again, LibrePhotos notices
it and adds your new photos by itself. When the drive got another letter, such as F: instead of E:, LibrePhotos
switches to it by itself or asks you once: **Your photos are now on F:**, with **Use this folder**. See [Photos on
an external drive](../user-guide/library.md#external-drive).

## What if it does not start? {#if-it-does-not-start}

<Since version="1.8.0" /> The page in your browser says what happened. Your photos are safe in all of
these cases. LibrePhotos marks its own JavaScript files correctly even when Windows records another type for
them, so such a Windows entry no longer leaves a blank page. You do not need to change the registry.

| The page says | What to do |
|---|---|
| **LibrePhotos could not start** | Open LibrePhotos again, the way you opened it before. The same page then goes on by itself. If it says this again, restart the computer and try once more. |
| **LibrePhotos is not open any more** | It was closed, or it stopped by itself. Open LibrePhotos again. |
| **There is not enough free space on this computer** | Delete things you no longer need, empty the Recycle Bin, and open LibrePhotos again. |
| **Another program is in the way** | Restart the computer and open LibrePhotos before other programs. If it stays, see [Using another port](windows-administrators.md#using-another-port). |

If no page is open, a message box says the same. You can open LibrePhotos again without closing the
box first.

If it still does not start, the reason is in a file named `console.log`:

1. Press **Windows key + R**.
2. Paste `%LOCALAPPDATA%\LibrePhotos\logs` and press Enter. A folder opens.
3. Open `console.log`. The reason is near the end. If you have opened LibrePhotos again since then,
   it is in `console.previous.log`.

To ask for help, send the end of that file with your question. Read it first: it can hold names of
your photos and folders.

### My videos have no thumbnails {#videos-without-thumbnails}

<Since version="1.9.0" /> If Windows blocks ffmpeg, the program LibrePhotos makes video thumbnails with, the log says
so once: "Windows does not let ffmpeg run". Smart App Control, a company policy or a virus scanner did that.
Allow `ffmpeg_bin\ffmpeg.exe` in the LibrePhotos folder there, then scan your photos again.

## Can I see my photos on my phone? {#other-devices}

<Since version="1.8.0" /> LibrePhotos only opens on this PC until you let others in. For a phone, a
tablet or another computer in your home network:

1. <Since version="1.9.0" /> Click the phone icon (**Phone and family**) at the top right on this PC. Up to 1.8.0, open **Account menu > Admin
   area** and click **Show how** under **Phone and other devices**.
2. Choose a password if you have none, and click **Open it for other devices**. When Windows asks about
   the network, click **Allow**; it may want an administrator password.
3. Point the camera of your phone at the code on the page, and sign in with your name and password. The page
   also says how to [back up the phone](../user-guide/other-devices.md#back-up-your-phone).

It stays that way, also when LibrePhotos starts with Windows. If the phone cannot connect, the network
is often set to **Public network** in Windows; [Phone and other devices](../user-guide/other-devices.md)
says how to change that, how to close LibrePhotos for other devices again and what to do when you forgot
your password.

## Which language does it speak? {#language}

<Since version="1.8.0" /> The tray menu, the notifications, the message boxes and the pages LibrePhotos shows while it starts or
after a failed start use the display language of Windows, in English, German or French so far; any other language gets
English. `LIBREPHOTOS_LANGUAGE=en`, `=de` or `=fr` overrides it. The language of LibrePhotos itself is in **Settings**.
The logs stay in English. How to add a language:
[Texts outside the web app](../development/contribution/app-texts.md).

## How do I update? {#updating}

An update replaces the program folder and keeps the data folder: your photos, albums, people, users
and settings are all still there afterwards. LibrePhotos can do it itself ([Updating from
LibrePhotos](#update-from-the-app)); [by hand](windows-administrators.md#update-by-hand) works for every release.

### How does LibrePhotos update itself? {#update-from-the-app}

<Since version="1.5.0" /> When a newer release is out (see [Knowing when there is an
update](#update-notifications)), LibrePhotos downloads it and restarts into it. The first release
that can do this is 1.5.0: to get from 1.4.0 or older to 1.5.0, update [by hand](windows-administrators.md#update-by-hand)
once.

1. [Back up](#backing-up) the database if you want a copy on another drive. LibrePhotos makes a copy
   in `db\backups` itself before it updates the database.
2. In the browser, open **Admin area** and click **Download update** on the **Update available**
   card. Or right-click the LibrePhotos icon in the tray and choose **Download LibrePhotos 1.5.0**.
3. LibrePhotos downloads the release from GitHub while it keeps running. The card
   shows how far it got, and the tray menu says **Downloading 1.5.0 (42 %)**. An interrupted download
   continues where it stopped when you try again.
4. When the card says the update is downloaded and checked (and a notification says "LibrePhotos 1.5.0
   is ready"), click **Restart to update** on the card, or choose **Restart to update to 1.5.0** in
   the tray menu. If a job such as a scan is running, LibrePhotos asks first; the job goes on
   after the restart.
5. LibrePhotos quits, puts the new release in place and starts it. After a minute or two (longer
   when the release updates the database) the browser page reloads by itself on the new release.

If the new release does not start, nothing is deleted and a message box says where the old release
is; [Going back](#going-back) has the steps.

What an update does on your disk, how LibrePhotos checks the download, and when it cannot update itself: [What
an update does](windows-administrators.md#update-on-disk).

### How do I know there is an update? {#update-notifications}

<Since version="1.5.0" /> LibrePhotos asks GitHub once a day whether a newer release is out (see
[Checking for new releases](environment-variables.md#update-check) for what that sends). When one
is, and its `librephotos-windows-x64.zip` can be downloaded:

- a Windows notification says "LibrePhotos 1.5.0 is available" once for that release;
- the tray menu has **Download LibrePhotos 1.5.0**, which [updates from LibrePhotos](#update-from-the-app)
  (where LibrePhotos cannot update itself: **Update to 1.5.0 available...**, which opens these steps);
- admins see an **Update available** card at the top of the Admin area, with **Download update**
  (or **How to update the Windows app**), **Release notes** and **Skip this release**.

**More** > **Check for updates** in the tray menu asks at once and answers with a notification, also when
LibrePhotos is up to date. A release skipped on the Admin page is not announced again; the next
one is. To turn the check off, switch off **Check for new releases** in **Admin area > Site
Settings**.

## How do I back up my library? {#backing-up}

The most complete backup is a copy of the whole data folder, `%LOCALAPPDATA%\LibrePhotos`. It can
be many GB, mostly thumbnails and machine learning models, which LibrePhotos makes again by a
rescan or downloads again. If that is too much, back up at least these two, which nothing can make
again:

| What | Why |
|---|---|
| The `db` folder | The database: users, albums, people and face names, favourites, ratings, captions, settings. |
| `protected_media\secret.key` (1.3.0 and older: `logs\secret.key`) | Encrypts the saved email server password and Nextcloud app passwords, and signs every login. Without it, everyone has to log in again and those passwords have to be entered again. |

Two small folders in `protected_media` are worth copying too: `faces` (the face pictures shown
under People) and `avatars` (profile pictures).

### Making a backup {#making-a-backup}

1. Right-click the LibrePhotos icon in the tray and choose **More** > **Open data folder**. (Without the icon:
   type `%LOCALAPPDATA%\LibrePhotos` into the address bar of File Explorer and press Enter.)
2. Right-click the icon again and choose **Quit LibrePhotos**. Wait until it disappears: a copy of
   the database made while LibrePhotos runs can be incomplete.
3. Copy the `db` folder, with everything in it, to a safe place, for example an external drive:
   right-click `db`, choose **Copy**, open the target folder and press Ctrl+V. If there are files
   named `librephotos.sqlite3-wal` or `librephotos.sqlite3-shm` in it, they belong to the database
   and have to be copied too.
4. Open `protected_media` and copy `secret.key` to the same safe place, and the `faces` and
   `avatars` folders if you want them. With 1.3.0 or older, `secret.key` is in `logs` instead.
5. Start LibrePhotos again.

For the complete backup, copy the whole `LibrePhotos` folder in step 3 instead, and skip step 4.

<Since version="1.4.0" /> The automatic copies in `db\backups` are made on the same drive as the database,
so they help after a failed update, but not when the drive fails. See [Automatic
backups](upgrading.md#sqlite-backups).

### How do I restore a backup? {#restoring}

1. Quit LibrePhotos (tray: **Quit LibrePhotos**).
2. Open the data folder (`%LOCALAPPDATA%\LibrePhotos`) and rename the `db` folder to `db-broken`.
3. Copy the `db` folder from your backup into the data folder.
4. Copy `secret.key` from your backup into `protected_media`, replacing the one there, and the
   `faces` and `avatars` folders if you backed them up. When you go back to 1.3.0 or older, copy
   `secret.key` into `logs` instead, as `logs\secret.key`: those releases look for it there.
5. Start the release you made the backup with (or a newer one, which updates the database again).
   Releases after 1.3.0 refuse to start on a database a newer release has updated, see [Going back
   to an older release](upgrading.md#downgrade).
6. When everything works, delete `db-broken`.

To restore a complete backup, quit LibrePhotos, rename the `LibrePhotos` data folder to
`LibrePhotos-broken`, and copy your backup in its place.

To restore one of the automatic copies from `db\backups` instead, see [Restoring a
backup](upgrading.md#restore) on the Upgrading page.

### How do I go back to the previous release? {#going-back}

The previous release is in `librephotos-old` next to the program folder, whether you updated [from
LibrePhotos](#update-from-the-app) or [by hand](windows-administrators.md#update-by-hand).

1. Quit LibrePhotos.
2. In `C:\Users\<you>\LibrePhotos-app` (the installed version: `%LOCALAPPDATA%\Programs\LibrePhotos`),
   rename the new `librephotos` folder to `librephotos-new`, and `librephotos-old` back to
   `librephotos`. <Since version="1.7.0" /> **Settings > Apps > Installed apps** shows the version you went
   back to once it has started.
3. If the new release updated the database, put the database from before the update back:
   [your own backup](#restoring), or the newest automatic copy in `db\backups`, the one named after
   the new release ([Restoring a backup](upgrading.md#restore)). An older release cannot run on the database a
   newer one has updated: releases after 1.3.0 refuse to start and say so, 1.3.0 and older start
   but fail later.
4. When you go back to 1.3.0 or older and the new release moved the secret key, copy
   `protected_media\secret.key` to `logs\secret.key`.
5. Start `librephotos.exe` in the `librephotos` folder.

Changes made with the newer release (faces named, albums edited) are not in the old database. The
next scan finds photos added since.

## How do I remove LibrePhotos? {#uninstalling}

<Since version="1.7.0" /> The installed version:

1. Quit LibrePhotos (tray: **Quit LibrePhotos**).
2. Open **Settings > Apps > Installed apps**, click **...** next to **LibrePhotos** and choose
   **Uninstall** (Windows 10: **Settings > Apps**, click **LibrePhotos**, then **Uninstall**).
3. The uninstaller removes the program folder `%LOCALAPPDATA%\Programs\LibrePhotos` (with
   `librephotos-old` and any downloaded update in it), the Start menu and desktop shortcuts and the
   start at sign-in. Then it asks whether to delete your library in `%LOCALAPPDATA%\LibrePhotos`
   too; it keeps it unless you click **Yes**, and it never deletes a data folder of your own
   (`--data-dir`): delete that yourself if you do not want it any more, as in step 3 below.

The zip installs nothing outside its folder: no Start menu entry, no service and no registry
settings. To remove it:

1. Quit LibrePhotos (tray: **Quit LibrePhotos**).
2. Delete the program folder, for example `C:\Users\<you>\LibrePhotos-app` (with `librephotos`
   and any `librephotos-old` in it), and the shortcuts you made to it.
3. Only if you do not want to keep your library: delete the data folder, `%LOCALAPPDATA%\LibrePhotos`
   (or the folder you gave with `--data-dir`). It holds the database, thumbnails, models and logs
   and can be many GB. [Back it up](#backing-up) first if you might want your albums, people and
   settings back: if you keep it, a later install picks up the library where you left it.

Your photos in your own folders are not touched by any of this.

## For administrators {#administrators}

How LibrePhotos for Windows works, running it from the zip, updating by hand, the files and processes, options and
ports: [LibrePhotos for Windows: for administrators](windows-administrators.md).

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [What is it?](#what-is-it): LibrePhotos opened in a tab of your web browser.
- [How do I install it?](#installing): The desktop icon was off unless you ticked it, the two choices were called **Create a desktop shortcut** and **Start LibrePhotos when I sign in to Windows**, and the installer was only in English.
- [What happens when I open it the first time?](#first-start): The page said "LibrePhotos is updating" during the first start.
- [Where is LibrePhotos? I see no window.](#tray): The menu had no **Start when the computer starts** and no **Help**, **Open my photos** was called **Open LibrePhotos**, and the items of **More** were in the menu itself.
- [How do I quit LibrePhotos?](#quitting): **Quit LibrePhotos** in the tray menu was the only way to quit.
- [How do I quit LibrePhotos?](#quitting): The icon disappeared at once, while LibrePhotos was still closing.
- [Which folder do I choose?](#photo-folder): Only folders in your user folder could be chosen, unless you started LibrePhotos with `--photos`.
- [What if it does not start?](#if-it-does-not-start): A page that was already open kept saying "LibrePhotos is starting" when the start failed or LibrePhotos was closed.
- [Can I see my photos on my phone?](#other-devices): Other devices needed a shortcut with `run --host 0.0.0.0`, and the start with Windows ignored it. Such a shortcut still works.
- [Which language does it speak?](#language): The tray menu, the notifications, the message boxes and the start-up pages were only in English.
- [How does LibrePhotos update itself?](#update-from-the-app): A long job could fail when LibrePhotos was closed for the third time while it ran.
