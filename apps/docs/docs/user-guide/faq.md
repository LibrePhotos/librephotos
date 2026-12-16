---
title: "Questions and answers"
description: "Answers in plain words: why you do not see your photos, photos on an external drive, search finds nothing, a forgotten password, where LibrePhotos is, how to quit it, and what goes on the internet."
sidebar_position: 1.2
---

Most answers here are for LibrePhotos for [Windows](../installation/windows-standalone.md), [Mac](../installation/macos.md) and
[Linux](../installation/linux.md). Answers for Docker and servers are under [For administrators](#administrators).

## Why don't I see my photos? {#no-photos}

<Since version="1.8.0" /> The **Photos** page says what is going on. Look for one of these messages:

**Getting your photos ready**, **Looking for your photos** or **Reading your photos.** LibrePhotos is still reading
your photos. They appear by themselves. You do not have to wait on this page. The first time, LibrePhotos also
downloads what it needs to recognise what is in your photos. The page shows how far that is.

![The Photos page while LibrePhotos reads the photos: Reading your photos. 21 of 38 photos are read. The others appear here by themselves. Below it, the first days of photos that are already read.](/img/guide/reading-your-photos.webp)

**The drive with your photos is not connected.** Plug the drive in and click **Try again**. See [My photos are on an
external drive](#external-drive).

![The Photos page when the drive is not connected: The drive with your photos is not connected. Plug it in, or choose another folder. Your photo folder is E:\Photos. A Try again button.](/img/guide/drive-not-connected.webp)

**Your photo folder cannot be opened.** LibrePhotos is not allowed to read the folder. The text below the message
says why. Then click **Try again**.

- **Windows**: if the text says to check the permissions, right-click the folder in File Explorer, choose
  **Properties**, and check on the **Security** tab that your Windows account may read it. If it says that
  LibrePhotos cannot open the folder, [choose another folder](#change-folder): one of yours or one on another
  drive.
- **Mac**: open **System Settings > Privacy & Security > Files and Folders** and turn the folder on for
  **LibrePhotos Server**.

**Your photo folder was not found.** The folder is not there any more, for example because you renamed or moved
it. [Choose the folder again](#change-folder).

**Welcome to LibrePhotos** with the button **Choose my photo folder.** You have not chosen a folder yet. Click the
button and click the folder with your photos.

**No photos yet**, and an administrator set up LibrePhotos for you. Ask that person to choose a photo folder for
you. Photos that others share with you are under **Sharing**.

**You see some photos, but not all.** Perhaps they are in another folder. LibrePhotos only shows the photos in
your photo folder and the folders inside it. [Choose the folder](#change-folder) that holds all of them. Or the
timeline does not show every kind: open **View options** at the top right of the page and look at
**In my timeline**.

Up to 1.7.0 the page said **No photos yet** in all of these cases. [Missing photos](missing-photos.md) explains
photos whose files are gone.

## How do I choose another photo folder? {#change-folder}

1. Click the round button with your initials at the top right and choose **Settings**.
2. Under **Account and photo folder**, click **Choose another folder**.
3. Click the folder with your photos.

The photos LibrePhotos already shows stay. Only an admin, such as the person who set up LibrePhotos, can choose a
folder. See [Settings](settings/index.md#account-and-photo-folder).

## My photos are on an external drive {#external-drive}

<Since version="1.8.0" /> That works well. Choose the folder on the drive once. You can unplug the drive
afterwards: LibrePhotos keeps smaller copies of your photos on your computer, so you can still look through them
and search them. Nothing is deleted.

When you plug the drive in again, LibrePhotos notices it and adds your new photos by itself. It also finds the
drive when it gets another letter or name, such as F: instead of E:, or "Photos 1".

Without the drive you cannot play a video, edit a photo or zoom into the original. LibrePhotos then says that the
drive is not connected. Plug it in and try again.

More: [Photos on an external drive](library.md#external-drive) and [The drive with your photos is not
connected](photo-viewer.md#drive-not-connected).

## Why does search find nothing? {#search-finds-nothing}

<Since version="1.8.0" /> **LibrePhotos is not done yet.** Search can only find the photos LibrePhotos has read
and looked at. Until then, the search page says **Your photos are still being prepared** and how far it is. The
results fill in by themselves.

![Search results for mountain while LibrePhotos is not done yet: Your photos are still being prepared. LibrePhotos has looked at 21 of 38 photos. Search cannot find all of them yet. Below it, the three photos with mountains found so far.](/img/guide/search-still-preparing.webp)

**LibrePhotos cannot recognize your photos yet.** LibrePhotos has to download something once for this, and that
needs the internet. Click **Download now** or **Try again** on the search page.

**Try other words.** Simple words work best, such as *dog*, *beach*, *birthday* or *snow*. You can also search for
the name of a person you named, a place or a year, such as *2019* or *Paris*. Words in your own language work
for the things LibrePhotos recognises. More: [Search](search.md).

## I forgot my password {#forgotten-password}

On your own computer you may not need one: as long as LibrePhotos only opens on this computer, it opens without a
password.

If you set a password and forgot it, open LibrePhotos on the computer where it runs. On the sign-in page, click
**Choose a new one on this computer**. Windows or your Mac asks if it is you, with your PIN, your fingerprint or
the password of your computer. Then you type a new password. See [If you forgot your
password](other-devices.md#forgotten-password).

If someone else set up LibrePhotos for you, ask that person for a new password. They can set one in **Admin area >
Users**. For Docker, see [How to change the admin password](managing-users.md#change-admin-password).

## Where is LibrePhotos? I see no window. {#where-is-it}

LibrePhotos shows your photos in a window of its own. When you close the window, LibrePhotos keeps running in the
background.

- **Windows**: LibrePhotos has an icon in the tray, at the bottom right of the screen next to the clock. It may
  be hidden behind the small arrow there. Click the icon to open your photos.
- **Mac**: LibrePhotos has an icon in the menu bar at the top right of the screen. Click it and choose **Open my
  photos**.

You can also open LibrePhotos again like any other program, from the Start menu or from Applications. Its
window then comes back.

## How do I quit LibrePhotos? {#quit}

<Since version="1.8.0" /> Click the round button with your initials at the top right of LibrePhotos and choose
**Quit LibrePhotos**. The page then says **LibrePhotos is closed**. Only an admin sees this, and only in a browser
on the computer where LibrePhotos runs.

You can also click the LibrePhotos icon in the tray (Windows) or in the menu bar (Mac) and choose **Quit
LibrePhotos**. Closing the window does not quit LibrePhotos. See [Windows](../installation/windows-standalone.md#quitting)
and [Mac](../installation/macos.md#quitting).

## Are my photos on the internet? {#internet}

No. LibrePhotos reads your photos where they are. It does not upload, copy or move them, and it needs no account
with any company.

<Since version="1.8.0" /> LibrePhotos for Windows and for Mac only open on your own computer, until you [let your
phone in](other-devices.md).

LibrePhotos uses the internet for a few things, and none of them sends your photos:

- It downloads what it needs to recognise what is in your photos, once, about 650 MB.
- It asks GitHub once a day whether there is a new version. Nothing about you is sent.
- Maps load their background from the internet when you look at a map.
- Error reports stay on your computer unless you choose to share them. See [Error
  reporting](error-reporting.md).

[Offline usage](offline-setup.md) shows how to turn these off.

## Does LibrePhotos change my photos? {#changes-files}

No, not unless you ask it to. LibrePhotos keeps your ratings, names, captions and other edits in its own
database, not in your photo files.

- Editing a photo (brightness, cropping and so on) makes a copy in LibrePhotos' own folder. See [Does editing a
  photo change my original file?](#does-editing-a-photo-change-my-original-file)
- If you want your edits in the photo files, so that other programs see them, turn on **Write edits to files** in
  the settings. It is off unless you turn it on. See [Settings](settings/index.md#photos).
- Moving and renaming photos in LibrePhotos change your files, and so does emptying the **Trash**: that deletes
  the files. A photo you delete goes to the Trash first.

## Is LibrePhotos still maintained? {#is-librephotos-still-maintained}

Yes. Version 1.0.0 came out in June 2026, and new versions have followed every few weeks since. Each release is described in the [blog](/blog) and on the [GitHub releases page](https://github.com/LibrePhotos/librephotos/releases). Reviews and comparison articles written before 2026 often describe an older LibrePhotos; the [feature comparison](features.md) shows what it does today.

## Is there a mobile app? {#is-there-a-mobile-app}

Not an official one yet. The official app, [LibrePhotos Mobile](mobile/librephotos-mobile.md), is being developed and can be tried by running it from the source code. Until it is released, [UhuruPhotos](https://uhuru.photos/) is a third-party Android app for LibrePhotos. See [Mobile Apps](mobile/index.md). You can also open LibrePhotos in the browser of your phone, see [Phone and other devices](other-devices.md).

## Does editing a photo change my original file? {#does-editing-a-photo-change-my-original-file}

<Since version="1.7.0" />

No. The [photo editor](editing-photos.md) stores your edit as a list of settings and shows an edited copy that LibrePhotos makes in its own folder. The original file stays as it was, you can download it with **Download original**, and **Revert to original...** removes the edit.

## Which font does LibrePhotos use? {#font}

On Windows, Mac and Android it uses the font of your system. <Since version="1.9.0" /> On Linux it uses
[Inter](https://rsms.me/inter/), which comes with LibrePhotos, so text looks the same on every Linux desktop. Before,
most Linux desktops showed an old stand-in for Helvetica with uneven gaps between the letters. Nothing is loaded from
the internet for it, and languages Inter has no letters for, such as Chinese, Arabic or Hindi, use a font of your system.
If you see boxes instead of letters, install one: the Noto fonts (`fonts-noto-core` and `fonts-noto-cjk` on Debian and
Ubuntu) cover them all.

## For administrators {#administrators}

The answers below are for Docker, servers and other technical setups.

### Proxmox - Scan always fails after importing few images {#proxmox---scan-always-fails-after-importing-few-images}

#### Symptom {#symptom}

Your scan crashes with a `Fatal Python error: Illegal instruction` on a Proxmox guest, usually after only a few images have been imported.

The traceback below is an example from an older LibrePhotos release, which used dlib / `face_recognition` on Python 3.9. On current builds the frames differ - face detection runs in a separate process now - so what identifies this problem is the `Illegal instruction` crash during a scan, not the specific frames shown here.

```
Thread 0x00007fc8dcf3f640 (most recent call first):
  File "/usr/lib/python3.9/threading.py", line 316 in wait
  File "/usr/lib/python3.9/threading.py", line 574 in wait
  File "/usr/local/lib/python3.9/dist-packages/tqdm/_monitor.py", line 59 in run
  File "/usr/lib/python3.9/threading.py", line 954 in _bootstrap_inner
  File "/usr/lib/python3.9/threading.py", line 912 in _bootstrap

Current thread 0x00007fc998cf8640 (most recent call first):
  File "/usr/local/lib/python3.9/dist-packages/face_recognition/api.py", line 162 in <listcomp>
  File "/usr/local/lib/python3.9/dist-packages/face_recognition/api.py", line 162 in _raw_face_landmarks
  File "/usr/local/lib/python3.9/dist-packages/face_recognition/api.py", line 209 in face_encodings
  File "/code/api/models/photo.py", line 507 in _extract_faces
  File "/code/api/directory_watcher.py", line 168 in handle_new_image
  File "/code/api/directory_watcher.py", line 261 in photo_scanner
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 51 in starmapstar
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 125 in worker
  File "/usr/lib/python3.9/multiprocessing/process.py", line 108 in run
  File "/usr/lib/python3.9/multiprocessing/process.py", line 315 in _bootstrap
  File "/usr/lib/python3.9/multiprocessing/popen_fork.py", line 71 in _launch
  File "/usr/lib/python3.9/multiprocessing/popen_fork.py", line 19 in __init__
  File "/usr/lib/python3.9/multiprocessing/context.py", line 277 in _Popen
  File "/usr/lib/python3.9/multiprocessing/process.py", line 121 in start
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 326 in _repopulate_pool_static
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 337 in _maintain_pool
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 513 in _handle_workers
  File "/usr/lib/python3.9/threading.py", line 892 in run
  File "/usr/lib/python3.9/threading.py", line 954 in _bootstrap_inner
  File "/usr/lib/python3.9/threading.py", line 912 in _bootstrap
```

#### Solution: {#solution}

This is a problem with proxmox, More specifically with the way the CPU was emulated. By default, QEMU in Proxmox uses its own CPU type kvm64, which has a reduced CPU flags set, to guaranteed that it works everywhere. This means that necessary flags like SSE and AVX are absent, which causes the Fatal Python error: Illegal instruction error.

To fix this, one must either manually edit the .conf file and add the flags needed to the kvm64 CPU type, or pick a different method of CPU emulation.

To add the flags, edit the xxx.conf file located in /etc/pve/qemu-server/ where xxx is the ID of the VM. The manual can be found here: https://pve.proxmox.com/wiki/Manual:_qm.conf

If you don't care about live migration and moving VMs between nodes, the much easier option is to just change the CPU type to Host. With the Host option, the VM will match the CPU type of the host machine.

#### Steps for Proxmox 6.4: {#steps-for-proxmox-64}

Select your VM and then Hardware tab.

![Select your VM and then Hardware tab](/img/135711616-14903f44-2bdc-4830-82e9-a29562f75762.png)

Then double-click on Processors or select it and click Edit:

![Then double-click on Processors or select it and click Edit](/img/135711657-3cdc2600-2368-440c-af75-00313c8c8997.png)

### error decoding 'Volumes[0]': invalid spec: :/data: empty section between colons / "The "scanDirectory" variable is not set. Defaulting to a blank string." {#error-decoding-volumes0-invalid-spec-data-empty-section-between-colons--the-scandirectory-variable-is-not-set-defaulting-to-a-blank-string}

This error usually means, that you forgot to rename the librephotos.env to .env

### Why is the scan directory not mounted read-only? {#why-is-the-scan-directory-not-mounted-read-only}

You can set the scan directory as read-only, but then a couple of features will not be available. List of impacted features are:

- Writing back metadata to media files
- Uploading images
- Deleting images

This is not yet handled gracefully for uploads and deletions, which means, you will probably just get non-descriptive errors there. A metadata write that fails keeps your edit in LibrePhotos and is reported instead: see [Writes that fail](exif-data.md#writes-that-fail).

### Can two users share one photo folder? {#can-two-users-share-one-photo-folder}

No. Every photo belongs to exactly one user, so LibrePhotos refuses a scan directory that overlaps another user's. To share photos within a household, keep them in one library and share albums or photos from there, or let each person [share their whole library](sharing.md#sharing-your-whole-library) read-only with the others; [Sharing photos in a family](sharing.md#sharing-photos-in-a-family) compares the setups.

### "could not resize shared memory segment ... No space left on device" {#could-not-resize-shared-memory-segment--no-space-left-on-device}

A page fails now and then with "Something went wrong on the server", most often the Admin area, the statistics or the Things and Places lists, and the backend log shows:

```
psycopg.errors.DiskFull: could not resize shared memory segment "/PostgreSQL.…" to … bytes: No space left on device
```

Your disk is not full. Postgres keeps the shared memory of parallel queries in `/dev/shm`, and Docker gives every container only 64 MB there. On a large library a few such queries at once need more, and the one that asks last fails. The same page usually works again a moment later.

<Since version="1.5.0" /> The bundled Compose files give the `db` service `shm_size: 256mb`, and the Kubernetes manifest mounts a memory-backed `emptyDir` at `/dev/shm`. Both are ceilings: memory is used only for what Postgres actually allocates, so a small library pays nothing. 1.5.0 also stopped the pages above from needing that much shared memory in the first place.

<Since version="1.7.0" /> A scan could fail single files with the same message ("could not process file group ... could not resize shared memory segment" in the scan job's errors): looking up the photo a file belongs to joined every photo of the library to every file. Each file is now looked up on its own index, which needs no shared memory. Files that failed this way are read again by the next scan.

If you run your own Compose file, or a release up to 1.4.0, add the setting to the `db` service and recreate it with `docker compose up -d db`:

```yaml
services:
  db:
    shm_size: 256mb
```

To check it took effect, `docker exec db df -h /dev/shm` should show 256M.

### Videos are not playing and showing a 404 error {#videos-are-not-playing-and-showing-a-404-error}

#### Reason 1: {#reason-1}
The video may be in a format your browser cannot decode, most often H.265 (HEVC) in Firefox, or in Chrome on a machine without a hardware decoder for it. LibrePhotos converts such a video for your browser as it plays, without any setting (see [Videos your browser cannot play](photo-viewer.md#videos-your-browser-cannot-play)). On 1.2.1 and older, enable "Always transcode videos" under Experimental Settings instead; it converts every video, so it is quite CPU heavy.

#### Reason 2: {#reason-2}
The issue could be caused by incorrect file permissions. You can resolve this by adjusting the permissions using the following commands:

```
find . -type d -exec chmod 755 {} +
find . -type f -exec chmod 644 {} +
```

These commands will ensure that directories have permissions set to 755 and files have permissions set to 644, which should resolve any permission-related issues causing the 404 error.
