---
title: "Upload"
description: "How to upload photos to LibrePhotos"
sidebar_position: 13
---

On a phone or tablet, tap the upload icon at the top right and pick your photos and videos. You can select multiple files.

On a computer, drag photos and videos onto any page of the app. <Since version="1.4.0" /> Up to 1.3.0 only the upload button took dropped files. While you drag, the whole window shows where the files will go: *Drop photos and videos to upload*, or *Add to the running upload* when an upload is already in progress, in which case the new files join the end of the queue. On the profile page, dropping an image on your avatar still sets your avatar instead.

<Screenshot id="upload-drop" />

### Backing up your phone {#backing-up-your-phone}

<Since version="1.9.0" /> On a computer, click the phone icon (**Phone and family**) at the top right. The page shows a code to scan with your phone, the app that backs up an Android phone by itself, and what to do on an iPhone. See [Phone and other devices](./other-devices.md#back-up-your-phone). Up to 1.8.0 the upload icon was there on a computer too.

### Uploading into an album {#uploading-into-an-album}

<Since version="1.4.0" /> You can upload straight into one of your own albums, so new photos land in the album without being added to it afterwards:

- On the album's page, open the **⋮** at the right of its header and choose **Upload to this album…**, then pick the files.
- Or drag files onto the album's page. The overlay then says *Drop to add to* and the album's name.
- An empty album shows a drop zone with an **Upload photos** button. Use **New album** on **My albums** to make an empty album to upload into (see [Albums](./albums.md#creating-user-albums)).

The files go to your upload folder and your library as usual, and are added to the album as soon as each one is imported. The upload card names the album (*Adding to Porto 2025*) and, when it is done, says how many files were added, with an **Open album** link. A file that is already in your library is not uploaded again but is added to the album; its row says *Already in your library: added to the album*.

A locked album takes no uploads: its menu item says why, and files dropped on its page go to your library only. If an album is locked or deleted while its upload runs, the remaining files go to your library only and their rows say so. Only your own albums take uploads, not albums others share with you.

### What kinds of files are supported? {#what-kinds-of-files-are-supported}

We accept all files that have a mime type of image or video, plus HEIC, HEIF, JPEG XL, AVIF and camera RAW files (`.arw`, `.cr3`, `.dng`, `.nef`, ...), which some browsers hand over without a mime type. If you drag other files along (a PDF, for example), the overlay says *Only photos and videos can be uploaded*, and only the photos and videos are uploaded.

### Following, cancelling and leaving an upload {#following-cancelling-and-leaving-an-upload}

While files upload, a card in the bottom right corner lists them with their status. Uploads run one file at a time, and the card stays while you browse other pages.

<Since version="1.4.0" />

- **Cancel** in the card stops the upload. The file being sent stops after its current 1 MB chunk, and every file that was not uploaded yet is marked *Cancelled*. Files that already finished stay in your library. **Retry** in the card uploads the cancelled and failed files again, as long as the tab is open.
- Closing or reloading the tab while an upload runs asks first, with your browser's own *Leave site?* dialog. Moving to another page inside LibrePhotos does not stop the upload.
- Logging out while an upload runs asks first too: **Stop and log out** cancels the upload, **Keep uploading** keeps it going.
- <Since version="1.8.0" /> Both also hold after you opened a page outside the app, such as your public photos, while files upload: the upload goes on, the card shows it again when you come back, and closing the tab or logging out still asks first. Up to 1.7.0 the card was gone after such a page and nothing asked.
- <Since version="1.8.0" /> Logging out, or a session that runs out, cancels the upload and clears the card, also when you stay on the page. Whoever signs in next in that tab starts with an empty card.
- <Since version="1.8.0" /> Signing in as someone else, or signing out, in another tab of the same browser stops this tab's uploads: every open LibrePhotos tab clears its card and loads again, showing the login page or the account that is signed in now. Text you typed into a form in those tabs and did not save is lost. Files that were not sent yet are not uploaded to the other account. Up to 1.7.0 the tab went on uploading, and the files landed in the account signed in last. Signing in again as the same user, or changing your password, keeps the upload going and reloads nothing.
- A cancelled or abandoned upload leaves a partial file on the server. A daily cleanup on the server deletes it once it got no new data for a day. `python manage.py delete_expired_uploads` does the same by hand. <Since version="1.7.0" /> Up to 1.6.0 the day counted from the start of the upload, so a very long upload could be deleted while it was still running.
- <Since version="1.8.0" /> A server that is stopped while it saves an upload can leave a hidden `.upload-*.part` file, or an empty file with the photo's name, in the upload folder. An hourly cleanup on the server removes them once they are six hours old, and never while an upload into that folder is still being saved.

### After the upload: processing on the server {#after-the-upload-processing-on-the-server}

<Since version="1.5.0" /> Sending the files is only the first half: the server then makes their thumbnails, reads their dates and looks for things, places and faces. The card follows that too, so it no longer says *Upload complete* before your photos are in the timeline:

- **Processing your uploads** with *12/40 ready*: the bar turns two-tone, green for the photos that are ready and blue for those uploaded and still being processed. Each file's row goes from *Uploading* to *Processing* to *Ready*, and a ready row shows the photo's thumbnail. The count includes uploads from the mobile app made at the same time, since the server imports them together. The timeline fills in as photos become ready; you do not have to reload.
- **Updating search and faces**: every photo is in the timeline, and the server is now making them searchable by content and grouping their faces.
- **38 photos ready**, with how many files were uploaded and how many were already in your library.

A file the server could not read (an unsupported RAW format, a damaged file) says *Not imported* on its own row, with the reason and a link to **My jobs**. A photo that is in your library but one of the later steps failed for (finding faces, for example) is *Ready* with a note naming the step. If the server makes no progress for two minutes, for example because a scan is running, the card says so; your files are safe and are processed once the server gets to them.

You can close the card while the server works. As long as uploads are being imported, from this browser or from the mobile app, the ring around your avatar shows it and the account menu has an **Importing your uploads** section with the same count. It runs next to other jobs, so **Scan** stays available, and it cannot be cancelled. An empty timeline says *Importing your uploads* instead of asking you to scan. Up to 1.4.0 the card said *Upload complete* as soon as the files were sent, and the timeline was refreshed before the photos had thumbnails.

### How does it work? {#how-does-it-work}

The upload process works in the following way:

- Check if file is on the server by comparing the hash `md5 + user_id`
- If it is, don't upload it (when uploading into an album, the photo you already have is added to the album instead)
- If it isn't, upload it
- We upload files in 1MB chunks
- When each file finishes uploading, the backend registers that one photo, counts it in your **Import uploads** job and queues its processing (metadata and thumbnails, then adding it to the album it was uploaded into, caption, geolocation, album dates, face extraction). No directory scan is triggered.
- <Since version="1.5.0" /> When the last file is sent, the web app tells the server the upload is over (`POST /api/upload/seal/`), and follows the import with `GET /api/upload/status/` (see [the upload API](../development/contribution/backend/upload.md)).
- An upload into an album sends the album's id with the last request (`album_id` on `/api/upload/complete/`). The server checks that the album is yours and not locked before it saves the file; otherwise it answers 400 with the code `album_not_found` or `album_locked`, and the web app completes the same upload again without the album.

### Where are the files saved? {#where-are-the-files-saved}

The upload behavior depends on whether the user has a scan directory configured:

#### When scan directory is properly configured: {#when-scan-directory-is-properly-configured}
- Files are saved to: `{scan_directory}/uploads/web/{filename}`, also when the mobile app backs them up
- This is the normal and expected behavior
- Files are stored in the mounted host directory and are persistent
- An admin can point a user's uploads at a different folder with the **Upload folder** field in the user edit dialog (see [Managing users](./managing-users.md#upload-folder)). Files then go to `{upload folder}/web/{filename}` instead.

#### When scan directory is NOT configured: {#when-scan-directory-is-not-configured}
Uploads are blocked and nothing is written to disk.

- If your account has no scan directory set, the upload icon on your phone is disabled, and **Back up your phone** shows *"Scan directory not configured - contact administrator"*. Files dragged onto the app are not uploaded; the overlay says *Uploading is not set up yet*.
- If a scan directory is set but the path does not exist on the server, the upload icon stays active, but the upload is rejected once the final chunk is submitted.
- In both cases the API responds with HTTP 400 and says what to do. No file is saved. When the folder is on a drive that is not connected, the message is *"The drive with your photos is not connected. Plug it in and try again."* <Since version="1.8.0" />

### Prerequisites for upload {#prerequisites-for-upload}

To use the upload feature properly, you **must** have:

1. **Upload feature enabled**: <Since version="1.9.0" /> It is on in a new installation. An admin can turn **Allow uploads** off and on in the admin area. Docker Compose users can start with uploads off by adding `allowUpload=false` to their `.env` before the first start. Compose passes it to the backend as `ALLOW_UPLOAD` (note the variable in `.env` is `allowUpload`, not `ALLOW_UPLOAD`)
2. **Scan directory configured**: Every user must have a scan directory set up by an admin

### How to configure scan directory {#how-to-configure-scan-directory}

1. **Admin users only**: Only admins can set scan directories for users
2. **Access admin panel**: Click on your avatar (top right) → **Admin area**
3. **Choose the folder**: open the user under Users and choose their **Photo folder**
4. **Verify path**: The directory must exist and be accessible to the container

### Activate / Deactivate the upload feature {#activate--deactivate-the-upload-feature}

<Screenshot id="admin-site-settings" />

You can activate / deactivate by navigating as an admin to the admin area and clicking on the **Allow uploads** switch. This switch is the authoritative setting. The `ALLOW_UPLOAD` environment variable (set through `allowUpload` in your `.env` for the Docker Compose deployment) only supplies the initial default: once a value has been saved to the database (by toggling the switch, or by the first-time setup wizard), the stored setting wins and the environment variable is ignored.

### Scanning uploaded photos {#scanning-uploaded-photos}

After upload, you can scan the uploaded photos in two ways:

1. **Automatic scanning**: The upload process automatically triggers processing for the uploaded photo
2. **Manual scanning**: You can manually scan all uploaded photos by going to the Library page and clicking the scan button. That scan covers your scan directory, so it does not reach an upload folder an admin set outside it.

### Troubleshooting {#troubleshooting}

#### Upload icon is greyed out {#upload-button-is-greyed-out}
**Cause**: Your account has no scan directory configured.
**Solution**: Ask an admin to set your scan directory (see [How to configure scan directory](#how-to-configure-scan-directory)).

#### Upload fails with "Scan directory does not exist" {#upload-fails-with-scan-directory-does-not-exist}
**Cause**: The configured scan directory path is not present inside the backend container.
**Solution**: Check that the path matches the `${scanDirectory}:/data` bind mount in your compose file, and that the directory exists on the host.

#### Uploaded files disappear after container restart {#uploaded-files-disappear-after-container-restart}
**Cause**: The data root is not backed by a host directory. A scan directory has to live inside the backend's data root (`/data` by default) — anything outside it is rejected with *"Scan directory must be inside the data root."* — so the upload itself succeeds, but if `/data` is not bind-mounted, everything written there lives only in the container's filesystem and is lost when the container is recreated.
**Solution**: Make sure your compose file mounts a host directory at `/data` (the `${scanDirectory}:/data` line on the `backend` service) and that `scanDirectory` in your `.env` points at a real, persistent path on the host.

#### Upload fails with permission errors {#upload-fails-with-permission-errors}
**Cause**: The container doesn't have write permissions to the scan directory.
**Solution**: Check the directory permissions and ensure the container can write to the mounted directory.

#### Upload icon or phone icon not visible {#upload-button-not-visible}
**Cause**: Upload feature is disabled. On a computer, admins still see the phone icon, and its page says *Uploads are turned off*.
**Solution**: Toggle **Allow uploads** on in the admin area. Note that the `allowUpload` environment variable only supplies the *default* value: once the setting has been saved from the admin area (or, up to 1.7.0, the first-time setup), the value lives in the database and changing the env var has no effect.
