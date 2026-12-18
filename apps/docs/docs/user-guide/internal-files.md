---
title: "Internal files"
description: "Which folders and files LibrePhotos creates on disk"
sidebar_position: 19
---

## /logs {#logs}

There are a lot of log files in this folder. The most important one is `librephotos.log`, with its older parts in `librephotos.log.1`, `librephotos.log.2` and so on. Here should be possible error traces you can report to the GitHub repository.

LibrePhotos 1.3.0 and older call it `ownphotos.log`. The first start of a newer release renames it and its older parts; see [Upgrading](../installation/upgrading.md#log-file-renamed).

LibrePhotos 1.3.0 and older also keep `secret.key` here, so do not zip this whole folder for a bug report; see [secret.key](#secretkey) below.

## /protected_media {#protected_media}

### secret.key {#secretkey}

⚠ Do not delete this file, and do not share it.

Django signs every session, login token and password-reset link with a secret key, and encrypts the SMTP password stored in the **Admin area** with it. On the first start LibrePhotos generates the key and keeps it in this file, which is then used every time you start it: `/protected_media/secret.key` inside the backend container, which the shipped Docker Compose file maps to `${data}/protected_media/secret.key` on the host (`%LOCALAPPDATA%\LibrePhotos\protected_media\secret.key` for the [Windows standalone build](../installation/windows-standalone.md)). Back it up together with the rest of this folder.

If you delete it, a new key is generated: every user is logged out and the SMTP password has to be entered again. Anyone who has a copy of the file can forge a login to your instance.

<Since version="1.8.0" /> The first start of 1.8.0 encrypts the stored SMTP password and the Nextcloud app passwords in a new format, with a key derived from the same secret key. 1.7.0 reads that format. 1.6.0 and older cannot read it, and every account holds such a value, even an empty one. So when you update from 1.6.0 or older straight to 1.8.0 on a host that starts the new container before it stops the old one (Coolify, Kubernetes), every request or task the old container handles after the upgrade's first start that loads an account fails with an error, logins and the signed-in pages included, until it stops. Update through 1.7.0, or stop the old container before you start 1.8.0. To go back to an older release, restore the backup made before the upgrade (see [Going back to an older release](../installation/upgrading.md#downgrade)). If the upgrade stops because a stored password does not decrypt with the secret key (the key was changed since it was saved), start with the old key again, or run the command the message shows, which empties that one password, and enter it again in LibrePhotos after the upgrade.

If you set `shhhhKey` in your `.env` file (`SECRET_KEY` for the backend container), that value is used as the secret key instead and this file is never created or read.

LibrePhotos 1.3.0 and older keep the file in `/logs` instead. The first start of a newer release moves it here and logs a warning saying so. If both files exist, the one in `/protected_media` is used. An old file holding the same key is the rest of an unfinished move and is removed; one holding a different key is left untouched with a warning in the log: delete it once you have checked that you can log in.

### /avatars {#avatars}

When you upload an avatar for a user, you can find it in this folder.

### /square_thumbnails_small {#square_thumbnails_small}

<Since version="1.7.0" /> No longer made or shown: the photo grid shows a blurred placeholder computed from the thumbnail while it loads. The **Remove the small thumbnails** task on the [Finish the upgrade](../installation/upgrading.md#finish-the-upgrade) card deletes this folder's files. Up to 1.6.0 these were very small thumbnails, not actually square, static or animated, shown as a blurred preview while the bigger ones loaded.

### /square_thumbnails {#square_thumbnails}

The thumbnails and not actually square. You see them in the overview, when you scroll through your timeline. Can be animated or static.

### /thumbnails_big {#thumbnails_big}

In order to make all files viewable, we create thumbnails for them. These are only static, as they are also used for all ML algorithms and face recognition to have a consistent format. These are the files you actually see in the lightbox.

### /edits {#edits}

<Since version="1.7.0" />

The edited pictures of photos you edited in LibrePhotos: `<hash>.jpg` is the edited photo at full size, which the photo view, downloads of one photo and shares show, and `<hash>.preview.jpg` a smaller render the thumbnails are made from while the full size is being made. Your original files are never changed. A photo's files here go when you undo its edit or delete the photo. The edits themselves are in the database: if you delete this folder, the thumbnails are rendered again when they are next made, but the full-size view shows the original until the photo is saved again in the editor. <Since version="1.10.0" /> `<hash>.trim<number>.mp4` is the trimmed copy of a [video you trimmed](./editing-videos.md#trim-a-video); it goes when you revert the trim.

### /movies {#movies}

<Since version="1.10.0" />

One folder for each of your [movies](./editing-videos.md#make-a-movie), with its music and, while its video is being made, the parts of that video. A folder goes when you delete its movie. The finished videos are in your library, not here.

### /chunked_uploads {#chunked_uploads}

When you upload a file, it gets uploaded in chunks. While the upload is incomplete, the files are saved in that folder.

### /faces {#faces}

Here we save the thumbnails of all the faces, so that viewing them is faster.

### /data_models {#data_models}

All the machine learning models live here: the LFM2.5-VL captioning model, OpenCLIP ViT-B/32 for tags and semantic search, the InsightFace face recognition models and the PP-OCRv6 text recognition models. Rather than being baked into the image, they are downloaded by the "Download models" job, or when you pick a new model in the **Admin area** (for example the **Captioning model** setting). Because of that, this folder only grows as you enable features, but it is usually by far the largest folder in `/protected_media`: about 650 MB with the standard models, and 370 MB more once somebody asked for a caption.

Deleting it is safe: the models are simply downloaded again the next time they are needed. If your server has no Internet access, see [Offline Usage](./offline-setup.md) for how to place the files by hand.

<Since version="1.8.0" /> A download that is cut off by a restart or a crash leaves an unfinished file or folder whose name starts with a dot. A daily task deletes the ones nothing has written to for a day, except those of a model that is being downloaded right then. If the computer sleeps in the middle of a download and the file is not complete afterwards, the download starts over, so a half-finished model is never installed. Up to 1.7.0 they stayed, several hundred megabytes each; you can delete them by hand too.

### /embedded_media {#embedded_media}

Some phones store a short video inside the JPEG of a motion photo (Google and Samsung both do this). When such a file is scanned, LibrePhotos extracts that video and saves it here as `<hash>_motion.mp4` — this is what plays when you view the motion photo, while the original JPEG still keeps its embedded copy. This is controlled by the `FEATURE_PROCESS_EMBEDDED_MEDIA` setting, which is on by default.

### /zip {#zip}

When you download several photos at once, LibrePhotos builds the archive here and serves it back to you. Each archive is deleted automatically about a day after it is created, so this folder normally stays small and needs no manual cleanup.

### /matplotlib {#matplotlib}

<Since version="1.5.0" /> No longer used: it held a font cache for matplotlib, which came along with the face recognition code up to 1.4.0. Safe to delete.

## /db {#db}

This is the folder of the Postgres database. You should not move it, if you want to migrate, but login into the database and do a pgdump instead and imported it when mounting to a different location. Postgres does not like moving folders.
