---
title: "First steps"
description: "The three questions LibrePhotos asks the first time you open it, what happens while it reads your photos, and how new photos get in"
sidebar_position: 1
---

This page is for the first hour with LibrePhotos. Most people use the program for
[Windows](../installation/windows-standalone.md), [Mac](../installation/macos.md) or
[Linux](../installation/linux.md) from the
[download page](/download). Running LibrePhotos on a server with Docker? The questions are the
same; what is different is in [For administrators](#administrators).

## What does LibrePhotos ask the first time? {#first-time-setup-wizard}

<Since version="1.8.0" /> Three questions. Nothing else is needed: everything else is already set in a way that fits
most people.

![The first question: What would you like to do with your photos? Find my photos again, See them on my phone too, or Share them with my family](/img/guide/first-start-question.webp)

You can stop at any point. When you open LibrePhotos again, also after a restart of your computer or an update, it
goes on at the question you have not answered yet. Once you have answered all three, the questions do not come back.

### What would you like to do with your photos? {#goal}

Choose **Find my photos again**, **See them on my phone too** or **Share them with my family**. The answer only
changes what the next pages tell you, for example how to open LibrePhotos on your phone. Whatever you choose, you can
do all three later.

### What is your name? {#name}

Type your name as you would write it, for example **Heinz Müller**, and click **Continue**.

![Question 2 of 3: What is your name? LibrePhotos opens your photos on this computer without a password. A field for your name, the note that anyone who uses your account on this computer can see your photos, and the link Let Windows ask who I am each time.](/img/guide/first-start-name.webp)

**Do I need a password?** Not in the Windows and Mac programs, when you chose **Find my photos again**. LibrePhotos
then only opens on this computer and shows your photos right away. Anyone who uses your account on this computer can
see them, so give other people their own account in Windows or on your Mac.

- Want to be asked all the same? Click **Let Windows ask who I am each time** or **Let my Mac ask who I am each
  time**. You then use the PIN, Touch ID or password of your computer, and need no password for LibrePhotos.
- For **See them on my phone too** and **Share them with my family** you choose a password, with at least 3
  characters, because other devices will open LibrePhotos.
- Chose **Find my photos again** and want your phone later? Add a password then: see
  [Phone and other devices](./other-devices.md).

**What is my name for signing in?** LibrePhotos makes a short name from what you typed: the first name in lower case,
with `ä`, `ö`, `ü` and `ß` written as `ae`, `oe`, `ue` and `ss`. Heinz Müller gets `heinz`. If that is taken, it
is `heinz.mueller`, then `heinz2`. The last page shows it, and so does **Profile** in the menu behind the round button
with your initials. You can sign in with either, see [Signing in with your name](./managing-users.md#sign-in-name).

**Why am I the admin?** The account you create here is the one that looks after this LibrePhotos: it can change
every setting, choose the photo folders and create accounts for others. In the Windows and Mac programs that is you,
because LibrePhotos only opens on your computer. The **Admin area** in the same menu has those settings. You do not
need it to look at and search your photos.

### Where are your photos? {#photo-folder}

Click the folder with your photos. The folders inside it are included. Your photos stay where they are: LibrePhotos
does not move or copy them.

![Question 3 of 3, Where are your photos? The list shows Pictures, the drives Data (D:) and Photos (E:), Desktop, Documents, Downloads and Other folders of Anna, with the hint: Are your photos on an external drive? Plug it in. It appears here.](/img/guide/choose-photo-folder.webp)

- The list starts with your Pictures folder and every connected drive with its name. Below them are your Desktop,
  Documents and Downloads folders, and the other folders of your user folder. Click the arrow in front of a folder to
  see the folders inside it. The arrow keys move through the list too, and <kbd>Enter</kbd> chooses the marked
  folder.
- **Are your photos on an external drive?** Plug it in. It appears in the list. You can unplug it later: LibrePhotos
  waits for it and keeps your photos. See [Windows](../installation/windows-standalone.md#photo-folder),
  [Mac](../installation/macos.md#photo-folder) and [Linux](../installation/linux.md#photo-folder).
- On a Mac, your Mac may ask whether LibrePhotos may open the folder. Click **Allow**.
- When a folder cannot be used, the line under the field says why: it does not exist, its drive is not connected,
  LibrePhotos may not read it, or it is not one of the folders LibrePhotos may use.

Click **Continue** and LibrePhotos starts to read your photos. Not sure yet? **Continue without a folder** ends the
questions, and the first page then offers **Choose my photo folder**. You can also choose another folder later in
**Settings** under **Account and photo folder** ([Settings](./settings/index.md#account-and-photo-folder)).

### What does the last page say? {#done}

How to find a photo, how to open LibrePhotos next time and how to sign in. Without a password it says that you need
none on this computer. Depending on your first answer it also says how to open LibrePhotos on your phone, or where to
create accounts for your family. **See my photos** opens your photos.

![The last page, Done: LibrePhotos is reading your photos. Find a photo: type what you remember, for example dog on the beach. Open LibrePhotos again: double-click the LibrePhotos icon on your desktop. Sign in: you need no password on this computer. A button See my photos.](/img/guide/setup-done.webp)

## What do I see while my photos are read? {#while-your-photos-are-being-prepared}

<Since version="1.8.0" /> Your photos page says what is going on from the first second, and the photos appear by
themselves while LibrePhotos reads them. You can close the window: LibrePhotos goes on reading.

![The Photos page while LibrePhotos reads the photos: Reading your photos. 21 of 38 photos are read. The others appear here by themselves.](/img/guide/reading-your-photos.webp)

- **Getting your photos ready**: LibrePhotos has not read a photo yet. The first time, it also downloads what it
  needs to recognise what is in your photos (about 650 MB, once), and the page shows how much of it is done.
- **Reading your photos**: how many photos of how many are read. The first ones appear while it goes on.
- **The drive with your photos is not connected**: plug it in and click **Try again**. A network drive that does not
  answer says the same after about 15 seconds.
- **Your photo folder cannot be opened**: LibrePhotos may not read it. The text below says what to allow, on a Mac
  for example in **System Settings** > **Privacy & Security** > **Files and Folders**.
- **Your photo folder was not found**: there is no such folder, for example because it was renamed.
- **Your photos could not be read**: something went wrong. **Try again** starts once more.

![The Photos page when the drive is not connected: The drive with your photos is not connected. Plug it in, or choose another folder. A Try again button.](/img/guide/drive-not-connected.webp)

**When can I search?** Your photos show up first. Searching for what is in them, such as "dog on the beach", and
for people follows once LibrePhotos has the download it needs. The text in photos is read last, a little at a time
(see [text recognition](./text-recognition.md)). Until then the search page says that your
photos are still being prepared, and how far it is. Without an internet connection the search page says so and offers
**Try again**; your photos are on the photos page either way.

The other pages, such as Videos, Albums and the page for people, say the same while the first photos are read. Come
back to them when it is done.

Up to 1.7.0, reading the photos waited for the download, the photos page said "No photos yet" meanwhile, and new
photos only showed after a reload.

If you shoot RAW+JPEG, LibrePhotos keeps the two files of a shot together as one photo when they are in the same
folder and have the same name. See [Stacks & file variants](./stacks-and-file-variants.md#rawjpeg-pairs).

## What can I do after the questions? {#after-setup}

### How do new photos get in? {#how-to-start-a-scan}

<Since version="1.8.0" /> Copy them into your photo folder. After about half a minute they appear by themselves. You
do not have to click anything. On a network drive it can take some hours, see
[How fast it is](./auto-scan.md#by-themselves-places). This is on in the Windows and Mac programs. Photos you move, rename or delete in your
folder are noticed by themselves too. A photo you delete from your folder is marked
[missing](./missing-photos.md): it stays in LibrePhotos, with its albums and people, until you remove it.
See [New photos by themselves](./auto-scan.md#by-themselves).

Do not want to wait? Open **Library** in the menu behind the round button with your initials. In the **Scan library**
row, click **Look for new photos now**. If an admin switched off that new photos appear by themselves, the button is
called **Scan**, and you click it after you add photos. The arrow next to it opens **Rescan**, which reads every photo
again and takes much longer. More on that page: [Library](./library.md).

### How do I stay signed in? {#staying-signed-in}

<Since version="1.5.0" /> This is for you when you sign in with a password. The sign-in page has a **Remember me**
checkbox under the password.

- <Since version="1.9.0" /> It is ticked: this browser keeps you signed in for 30 days, also after a restart. The page says for how many
  days.
- Untick it on a shared computer. You are then signed out when you close the browser, or after 7 days at the latest.
- The questions after the installation sign you in as if it was ticked.
- **Log out** in the menu behind the round button with your initials ends a remembered sign-in on that browser right
  away.
- A remembered sign-in does not get longer by using it: after the 30 days you sign in again.
- Some browsers restore your last session when they start, and keep you signed in even without **Remember me**. That
  is a browser setting.
- Single sign-on (the buttons under "or") always works like a sign-in without **Remember me**.

### How do I change my picture? {#how-to-change-your-avatar}

Open **Profile** in the menu behind the round button with your initials. Click **Change photo** next to your picture
and choose **Upload image** to pick a file from your computer, or **Choose from a face** to start from the face of one
of your people. You can still move and zoom it. Click **Upload** to save it.

<Since version="1.4.0" /> Up to 1.3.0, a picture could only come from a file on your computer.

## For administrators {#administrators}

### The photo folder in Docker {#docker-photo-folder}

In Docker your photos are under `/data`, unless you changed the default `docker-compose.yml`. That is the folder you
set as `scanDirectory` in your `.env` file.

<Since version="1.8.0" /> In Docker, new photos appear by themselves in a new installation. After an update from
1.7.0 or older, switch on **New photos appear by themselves** in **Admin area > Site settings**.

On a server, the first person to open the page becomes the admin, so answer the questions right after the
installation.

### Photo folders of several people {#understanding-scan-directories}

- Only an admin can choose or change the photo folder of a user, the admin's own included. Other users cannot change
  their own.
- Each user needs a folder of their own: it cannot be the same as, inside, or above another user's folder. To show
  the same photos to several users, [share them](./sharing.md) instead.
- If other people get an account too, choose a folder that is only for you, for example `/data/heinz` (create it on
  the host first). Once your account uses `/data` itself, nobody else can get a folder under it. See
  [Managing users](./managing-users.md).
- Any user can connect their own Nextcloud account, see [below](#how-to-import-photos-from-an-external-nextcloud-instance).

### Changing someone's photo folder {#how-to-change-your-scan-directory}

Open **Admin area > Users**, click **Modify** next to the user and set the photo folder. <Since version="1.8.0" />
Admins can change their own folder under **Settings > Account and photo folder** too.

### What the last page links to on a server {#server-defaults}

| What | Default | Where to change it |
|---|---|---|
| Uploads in the browser | on <Since version="1.9.0" />, unless [`allowUpload`](../installation/environment-variables.md) says otherwise | **Site settings > Allow uploads** |
| People can sign up by themselves | off | **Site settings** |
| How hard LibrePhotos may work | **Balanced**: half the cores, at most four workers | **Site settings > Parallel workers**, see [Limiting CPU and memory usage](../installation/cpu-and-memory.md) |
| Time zone of the first account <Since version="1.9.0" /> | the one of your browser | **Settings > Photos**, see [Time zone](./settings/index.md#metadata-options) |
| Error reports | kept on your computer or server, nothing is sent | **Error reporting**, see [Error reporting](./error-reporting.md) |

With **Parallel workers** set to **Gentle** there is only one worker, so the photos can wait until the first download
is through; the page shows the download then.

### How long a sign-in lasts {#sign-in-lifetimes}

An admin can change both lifetimes of [Remember me](#staying-signed-in), or remove the checkbox, with
`REFRESH_TOKEN_DAYS` and `REMEMBER_ME_DAYS` (see [Sign-in sessions](../installation/sign-in-and-security.md#sign-in-sessions)).

### Photos from a Nextcloud server {#how-to-import-photos-from-an-external-nextcloud-instance}

The Nextcloud section of the **Library** page is hidden until an admin turns on **Admin area** > **Site settings** >
**Enable Nextcloud integration** (see [Library Management](./library.md#enabling-the-integration)).

Fill in the server address, username and app password. Once the connection works, the **Status** badge at the top of
the section turns green and reads *Connected*. Click **Browse** next to **Nextcloud scan directory** to pick a folder
in your Nextcloud account, then the blue **Scan** button at the bottom of the section (the one with the Nextcloud
icon). LibrePhotos copies the photos, videos, RAW files and XMP sidecars of that folder to its own disk and reads them
like the photos in a folder.

### Up to 1.7.0 {#before-1-8-0}

The questions were five steps (**Account**, **Settings**, **Errors**, **Library** and **Workers**), asked for a
username, an email address and the name, and ended when the page was reloaded after the account was created. If you
update while they are open, LibrePhotos asks for the folder next, or offers **Choose my photo folder** on the first
page.
