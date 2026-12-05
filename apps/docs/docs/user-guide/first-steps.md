---
title: "First steps"
description: "First steps after setting up"
sidebar_position: 1
---

## The first questions {#first-time-setup-wizard}

<Since version="1.8.0" /> LibrePhotos asks three questions the first time you open it. Nothing else is needed: the rest has settings that fit most people and can be changed in the **Admin area** at any time.

You can stop at any point. After a reload, in a new tab, after a restart and after an update, LibrePhotos goes on at the question you have not answered yet. Only the first admin is asked, and once everything is answered the questions do not come back.

### What would you like to do with your photos? {#goal}

Choose **Find my photos again**, **See them on my phone too** or **Share them with my family**. The answer stays in this browser and only changes what the next pages tell you, for example how to open LibrePhotos on your phone. You can do all three later, whatever you choose.

### What is your name? {#name}

Type your name as you would write it, for example **Heinz Müller**, and choose a password with at least 3 characters.

In the Windows and Mac apps you need no password if you chose **Find my photos again**. LibrePhotos then only opens on this computer, and shows your photos right away. Anyone who uses your account on this computer can see them. Give other people their own account in Windows or on your Mac. If you want to be asked all the same, click **Let Windows ask who I am each time** or **Let my Mac ask who I am each time**: you then use the PIN or password of your computer, and need none for LibrePhotos. For the other two answers a password is asked for, because other devices will open LibrePhotos. You can add one at any time, see [Phone and other devices](./other-devices.md).

LibrePhotos makes a username from the name: the first name in lower case, without spaces, with `ä`, `ö`, `ü` and `ß` written as `ae`, `oe`, `ue` and `ss`. Heinz Müller gets `heinz`. If that is taken, the next one is `heinz.mueller`, then `heinz2`. The last page shows it, and so does **Account menu > Profile**. You can sign in with either, see [Signing in with your name](./managing-users.md#sign-in-name).

This account is the admin of this LibrePhotos. On a server, the first person to open the page gets it, so answer the questions right after the installation.

### Where are your photos? {#photo-folder}

The list shows the folders LibrePhotos may use. Click the one with your photos. The folders inside it are included, and your photos stay where they are. You can also type the path.

- In the Windows and Mac apps the list starts with your Pictures folder and every connected drive, see [Windows](../installation/windows-standalone.md#photo-folder) and [Mac](../installation/macos.md#photo-folder).
- In Docker your photos are under `/data`, unless you changed the default `docker-compose.yml`. That is the folder you set as `scanDirectory` in your `.env` file.
- If other people get an account too, choose a folder that is only for you, for example `/data/heinz` (create it on the host first). The folders of two people cannot overlap: once your account uses `/data` itself, nobody else can get a folder under it. See [Managing users](./managing-users.md).

When a folder cannot be used, the line under the field says why: it does not exist, its drive is not connected, LibrePhotos may not read it, or it is not one of the folders LibrePhotos may use.

Click **Continue** and LibrePhotos starts to read your photos. **Continue without a folder** ends the questions; the first page then offers **Choose my photo folder**.

### The last page {#done}

It says how to search, how to open LibrePhotos next time and how to sign in. Without a password it says that you need none on this computer. Depending on your first answer it also says how to open LibrePhotos on other devices and where to create accounts for your family. On a server it links to the **Admin area**:

| What | Default | Where to change it |
|---|---|---|
| Uploads in the browser | as set by [`allowUpload`](../installation/environment-variables.md) | **Site settings > Allow uploads** |
| People can sign up by themselves | off | **Site settings** |
| How hard LibrePhotos may work | **Balanced**: half the cores, at most four workers | **Site settings > Parallel workers**, see [Limiting CPU and memory usage](../installation/environment-variables.md#limiting-cpu-and-memory-usage) |
| Error reports | kept on your computer or server, nothing is sent | **Error reporting**, see [Error reporting](./error-reporting.md) |

Up to 1.7.0 the wizard had five steps (**Account**, **Settings**, **Errors**, **Library** and **Workers**), asked for a username, an email address and the name, and ended when the page was reloaded after the account was created. If you update while it is open, LibrePhotos asks for the folder next, or offers **Choose my photo folder** on the first page.

### While your photos are being prepared

<Since version="1.8.0" /> The timeline shows what is going on from the first second, and the photos appear by themselves:

- **Getting your photos ready**: the scan has not read a photo yet. If LibrePhotos is still downloading the models it needs to recognize what is in your photos (about 1 GB, once), the page shows how much of it is done.
- **Reading your photos**: how many photos of how many are read. The first photos appear while the scan goes on, with the same count above them during the first scan.
- **The drive with your photos is not connected**: plug it in and click **Try again**. A network drive that does not answer says the same after about 15 seconds.
- **Your photo folder cannot be opened**: LibrePhotos may not read it. The text below says what to allow, on a Mac for example in **System Settings** > **Privacy & Security** > **Files and Folders**.
- **Your photo folder was not found**: there is no such folder, for example because it was renamed, or in Docker because the drive is not mounted.
- **Your photos could not be read**: the scan failed. **Try again** starts it once more.

Videos, Photos only, Screenshots, Documents, Recently added, the album pages and the page for faces say the same while the first scan runs, instead of asking for a scan. The photo pages fill by themselves; come back to the others when the scan is done.

The scan does not wait for the models: photos show up first, and tags, people, text and search by description follow once the models are there. Until then the search page says that your photos are still being prepared and how far it is. If the models cannot be downloaded, for example without an internet connection, the search page says so and offers **Try again**; your photos are in the timeline either way. With **Parallel workers** set to **Gentle** there is only one worker, so your photos can have to wait until the download is through; the page shows the download then.

Up to 1.7.0 the scan waited for the download, the timeline said "No photos yet" meanwhile, and new photos only showed after a reload.

If you shoot RAW+JPEG, the scan keeps the two files of a shot together as one photo with a RAW variant when they are in the same folder and have the same name. See [Stacks & file variants](./stacks-and-file-variants.md#rawjpeg-pairs).

---

## After Setup

### Understanding Scan Directories

The basic idea is this:

- For scanning photos that reside in the local file system
  - Only the admin user can change the "scan directory" of the users, including that of the admin themselves.
  - Normal users cannot change their own "scan directory"
  - Each user needs a scan directory of their own: it cannot be the same as, inside, or above another user's scan directory. To show the same photos to several users, [share them](./sharing.md) instead.
  - Only the admin can find the page to control this: **Account menu > Admin area**. <Since version="1.8.0" /> Admins can change their own folder under **Settings > Account and photo folder**, too.
  - <Since version="1.8.0" /> In the folder list, the arrow keys move between the folders. <kbd>Enter</kbd> chooses the marked one.
- For scanning photos that reside in external Nextcloud instances
  - Any user can change their own Nextcloud endpoint, and choose a top level directory in the Nextcloud account.

### Staying Signed In
<Since version="1.5.0" />

The login page has a **Remember me** checkbox under the password. Leave it off and you are signed out when you close the browser, or after 7 days at the latest. Tick it and this browser keeps you signed in for 30 days, also after a restart; when you tick it, the page says for how many days. Only tick it on your own device, not on a shared computer.

- **Log out** (in the menu under your avatar) ends a remembered sign-in on that browser right away.
- A remembered sign-in does not get longer by using it: after the 30 days you sign in again.
- Some browsers restore your last session when they start, and keep you signed in even without **Remember me**. That is a browser setting.
- Single sign-on (the buttons under "or") always works like a sign-in without **Remember me**.
- An admin can change both lifetimes, or remove the checkbox, with `REFRESH_TOKEN_DAYS` and `REMEMBER_ME_DAYS` (see [Sign-in sessions](../installation/environment-variables.md#sign-in-sessions)).

### How to Change Your Scan Directory

Open **Account menu > Admin area**. On this page, it will show a list of users. Manually set the `Scan directory` for the desired user. Only an admin can do this.

### How to Start a Scan

Open **Account menu > Library**. Under **Scan library**, click the **Scan** button. The chevron next to it opens a menu with **Rescan**, which reprocesses your entire library. <Since version="1.8.0" /> After the first scan, new photos [appear by themselves](./auto-scan.md#by-themselves). For more details on the Library page and all available actions, see [Library Management](./library.md).

### How to Import Photos from an External Nextcloud Instance

If you have a Nextcloud instance, you can also input login details for it on the `Library` page (**Account menu > Library**).
The Nextcloud section is hidden until an admin enables it in `Admin area` > `Site settings` > `Enable Nextcloud integration` (see [Library Management](./library.md#enabling-the-integration)).
Fill out the server address, username and app password for the Nextcloud section. Once the connection succeeds, the **Status** badge at the top of the Nextcloud section turns green and reads *Connected*. You can then click **Browse** next to **Nextcloud scan directory** to pick a top level directory in your Nextcloud account. Once this has been configured, you can click the blue **Scan** button at the bottom of the Nextcloud section (the one with the Nextcloud icon). This will copy the contents of the specified Nextcloud directory — images, videos, RAW files and XMP sidecars — to the local filesystem, and then index them the same way a regular file system scan does.

### How to Change Your Avatar

Open **Account menu > Profile**. Click **Change photo** next to your picture and choose **Upload image** to pick a file from your computer, or **Choose from a face** to start from the cover face of one of your people. A face you pick shows in the editor like a file would, so you can still move and zoom it. Click **Upload** to save it.

<Since version="1.4.0" /> Up to 1.3.0, an avatar could only come from a file on your computer.
