---
title: "Library management"
description: "Scanning, Nextcloud integration, services, and server management"
sidebar_position: 11
---

The **Library** page is your central hub for managing your photo library. Open it with **Account menu > Library** (on a phone, tap your picture at the right end of the bottom bar), or via the spotlight search (`Ctrl+K` → "Library"). **View statistics** at the top right of the page opens the [Statistics](./statistics.md) charts.

## Overview Stats {#overview-stats}

At the top of the Library page, you'll see quick stats about your library:

- **Photos** — Total number of photos and the number of distinct days they were taken on (undated photos are grouped into a single extra bucket)
- **People** — Number of recognized people and of all faces detected; hover for a breakdown of suggestions, named faces and faces not recognised yet
- **Events** — Number of events (photos grouped by when they were taken)
- **Places** — Number of places your photos were taken in

## Processing status {#processing-status}

<Since version="1.5.0" />

After a scan or an upload, LibrePhotos keeps working on the new photos for a while: it makes their thumbnails, finds the things in them, gets them ready for search, looks up their places and finds the faces. The **Processing status** card under the overview stats says how far it got, one row per stage that is turned on. Photos in the trash and [missing photos](./missing-photos.md) are not counted.

| Stage | What is left |
| --- | --- |
| **Thumbnails** | Photos without a thumbnail, or whose thumbnail has no size yet; such photos show a grey square or are missing from the timeline. **Run now** reads their files again (as a [rescan](#rescan-some-photos)), and so does the next **Scan**. <Since version="1.7.0" /> A thumbnail file deleted from disk before the photo got its size is made again the same way; up to 1.6.0 every scan also logged it as an error. |
| **Things** | Photos not checked for things yet (only while [Things](./feature-toggles.md) are on). |
| **Search** | Photos without search data for the current search model. |
| **Places** | Photos with a GPS position whose place name was not looked up yet (only while reverse geocoding is on). |
| **Face detection** | Photos not checked for faces yet (only while face detection is on). |
| **Face recognition data** | Faces that cannot be grouped into people yet. **Run now** prepares them and, while face grouping is on, groups them. |
| **Text in photos** | Photos the selected [text recognition](./text-recognition.md) model has not read yet. A photo it failed on three times is left out; **Extract** on the Library page tries it again. |
| **Captions** | Photos without a generated caption (only while [captions](./image-captioning.md) are on). |

The header says how many stages are done. **Run now** starts the job that does what is left of that stage, for your photos only: the same job the scan runs afterwards, never one that starts over. While the stage's job runs, its row shows the progress and a **View job** link instead. When the last run of a stage could not process some photos, the row says how many and links to the [job list](./job-system.md), where the job lists them. Like every job button, **Run now** waits while another job runs.

When every stage is done, the card is a single line, "All N photos are processed"; **Show details** opens the rows again. A library without photos has no card.

<Since version="1.5.1" /> A face region imported from your files where the face model finds no face (or a box you drew around something it does not see as a face) stays a person tag without recognition data, so it is never grouped with a stranger. **Face recognition data** does not count such regions as left to do: the row says "N face regions have no face match (kept as person tags)", also on the single line when everything else is done. LibrePhotos does not ask the face model about them again until an admin picks another **Face recognition model** in the site settings or you press **Try again** next to that line, which asks once more and then runs the stage. Up to 1.5.0 they counted as left to do forever, every run asked again, and with enough of them the job showed as failed.

If your photos only come from uploads (you have no scan directory), photos uploaded before LibrePhotos 1.4.0 that have no faces count as not checked for faces until a face scan has looked at them once: press **Run now** on **Face detection**. The row says so.

For scripts: the card reads `GET /api/library/processing-status/`, and **Run now** is `POST /api/library/processing-status/run/` with the stage's key, for example `{"stage": "places"}` (keys: `thumbnails`, `things`, `search`, `places`, `face_detection`, `face_recognition`, `text`, `captions`). A stage that is off is a 403; its job already running is a 409 that names the job.

## Scanning {#scanning}

<Since version="1.8.0" /> New photos in your folders [appear by themselves](./auto-scan.md#by-themselves), so you rarely need a scan. Start one when you do not want to wait, or when an admin switched that off.

### Scan Photos (File System) {#scan-photos-file-system}

In the **Scan library** row, click **Scan** to scan your configured scan directory for new photos. <Since version="1.8.0" /> While [new photos appear by themselves](./auto-scan.md#by-themselves), the button is called **Look for new photos now** and starts the same scan. The scan process:

1. Discovers new image and video files
2. Groups related files (RAW+JPEG pairs, Live Photos) as [file variants](./stacks-and-file-variants.md). A RAW and a JPEG with the same name in the same folder become one photo with a RAW variant; there is no setting for this.
3. Creates thumbnails, and for a video a short animated preview for the grid (which can be [turned off](./feature-toggles.md#animated-video-previews))
4. Extracts EXIF metadata
5. Runs face detection
6. Detects the things in each photo with OpenCLIP, which also gives each photo its semantic-search embedding
7. Performs reverse geocoding
8. Calculates the search embeddings the thing detection could not

The scan imports images, videos, RAW files and XMP sidecars. Any other file in your folders, such as an editor sidecar (`.pp3`, `.aae`) or `Thumbs.db`, is skipped and does not count as an error. The `.json` files of a Google Takeout export are read for the date, location and description of their photo and are not photos themselves (see [Importing a Google Takeout export](./google-takeout.md)). <Since version="1.4.0" /> Up to 1.3.0 they were skipped too. A file that looks like a photo or video but cannot be read, such as an empty `.jpg` or one whose header is damaged, is still listed in the scan job's errors (see [Job System](./job-system.md)). <Since version="1.7.0" /> An EPS file (`.eps`, Encapsulated PostScript) is skipped like any other file that is not a photo: only [Ghostscript](https://www.ghostscript.com) can draw one, and neither the Docker images nor the Windows app include it. Up to 1.6.0 an EPS file was taken as a photo and then failed its thumbnails on every scan. A server you run from source with Ghostscript on its `PATH` still imports them.

<Since version="1.8.0" /> A Windows Metafile (`.wmf`, `.emf`) is skipped the same way on Linux, where nothing can draw one; the Windows app still imports them. A photo LibrePhotos cannot decode at all, such as one already imported from such a file or a damaged HEIC, gets a warning in the log instead of an error report each time its thumbnail is tried, and so does a thumbnail that cannot be read when faces are looked for or its aspect ratio is measured. Up to 1.7.0 each try saved an error report. <Since version="1.9.0" /> A RAW file the RAW decoder cannot read (a camera it does not know yet, a damaged file) gets the same warning, naming the decoder's reason, instead of an error report. A Windows Metafile that 1.7.0 or earlier imported on Linux stays in the library as a tile without a picture: delete it in LibrePhotos, and a later scan does not take it again.

<Since version="1.8.0" /> An empty file (0 bytes) is never imported, whatever its extension: one that looks like a photo, a video or a sidecar, such as an empty `.dng`, `.cr3` or `.xmp`, is rejected and listed in the scan job's errors, like an empty `.jpg`. Up to 1.7.0 an empty RAW file or XMP sidecar was imported by its extension alone.

<Since version="1.9.0" /> A QuickTime video (`.mov`) in the classic layout, with its media data first and the movie description at the end and no file type header at the start, as older digital cameras write them, is imported as a video. LibrePhotos follows the file's structure to the movie description, so a damaged file that only has a `.mov` extension, or a QuickTime file with only a sound track, is still not taken for a video. A few bytes or zeros after the movie description, as some cameras and copy tools leave, are allowed. Up to 1.8.0 such a video was not imported: the scan job listed it with the error "No valid files in group".

A **Scan** processes new and changed files, and also every photo whose metadata could not be read last time (for example because the exif service was restarting or timed out): such a photo is listed in the job's errors, and the next scan reads it again, even though the file has not changed. <Since version="1.4.0" /> Up to 1.3.0, only a **Rescan** read those photos again; after the update, the first **Scan** also reads the photos earlier scans left without metadata.

To re-process all existing photos, open the dropdown next to **Scan** (the chevron) and choose **Rescan**.

### Folders that are always left out {#system-folders}

<Since version="1.9.0" /> A NAS and Windows make folders of their own in a photo folder: small copies of your photos, a recycle bin, older versions. LibrePhotos never looks into these, whatever **Skip patterns** says: `@eaDir`, `#recycle` and `#snapshot` (Synology), `@Recycle`, `@Recently-Snapshot` and `@__thumb` (QNAP), `$RECYCLE.BIN` and `System Volume Information` (Windows). An admin can leave out more with [Skip patterns](./settings/admin-area.md#site-settings).

### Folders that cannot be read {#unreadable-folders}

<Since version="1.4.0" /> A folder LibrePhotos is not allowed to read, such as a `lost+found` folder owned by root or a NAS recycle bin, is skipped and the rest of the library is still scanned. The scan then finishes as a partial failure and its job lists the folder with the reason. Because the photos in that folder were not looked at, that scan does not check for [missing photos](./missing-photos.md). If the scan directory itself cannot be read, the scan fails.

### Library folders {#library-folders}

<Since version="1.5.0" /> A library can have more than one folder. The **Library folders** card above **Photos** lists them: the scan directory (marked **Main folder**), the further folders an admin added, and the upload folder when it lies outside them. Each row says how many of your photos are in it, and its menu (⋮) opens the folder on the Folders page. A **Scan** reads every folder of the library.

Admins add a folder with **Add folder** under the list and remove one with **Remove…** in its menu; see [Several library folders per user](./managing-users.md#several-library-folders-per-user). Other users see their folders here and ask an admin for changes.

A folder that cannot be read right now, such as one on a disk that is unplugged, shows **Not found**. Scans skip it and go on with the rest of the library, list it in the job's errors, and do not mark its photos [missing](./missing-photos.md): they come back as they were when the disk does.

### Photos on an external drive {#external-drive}

<Since version="1.8.0" /> This is for the [Windows](../installation/windows-standalone.md) and [Mac](../installation/macos.md) program. You can leave the drive with your photos unplugged. You can still look through your photos and search them, see [The drive with your photos is not connected](./photo-viewer.md#drive-not-connected).

**When you plug the drive in**, LibrePhotos notices it after a few seconds and scans it once for new photos. You do not have to click anything. The progress is the one of every scan. It also scans the drive when the program starts and the drive is connected. After a scan it waits five minutes before the next one, so a loose cable does not start one scan after another.

**When the drive has another letter or name.** Windows may give the drive the letter F: instead of E:, and a Mac may call it "Photos 1". LibrePhotos finds your photos there:

- If it is the drive LibrePhotos knows, it switches by itself and says *Your photo drive is now F:*. Your albums, people and ratings stay. **Change folder** lets you choose another folder.
- If LibrePhotos cannot be sure, it asks: *Your photos are now on F:*. Click **Use this folder**.
- If it is another drive with a copy of your photos, for example a backup, it says so and never switches by itself. When some photos are not on it, it says how many. If you use such a copy, the next scan marks those photos missing.
- If two connected drives have your photos, you choose one.

The drive it knows is found again also after you moved some photos to other folders on another computer. Any other drive needs the photos in the same folders as before. LibrePhotos does not follow a library on a network drive to another letter. Choose the folder again when you change the letter. It waits until it is done with other work on your photos. When several people have their photos on the drive, all of them are switched, or nobody. The messages are for admins.

**When you edit photos while the drive is away.** Your ratings, tags, captions, dates and places are kept in LibrePhotos at once. If you turned on [Write edits to files](./settings/index.md#metadata-options), LibrePhotos writes them to the files when the drive is back. You do not have to do anything. Moving and renaming files needs the drive: plug it in and try again.

LibrePhotos knows a drive by the number and the name it got when it was formatted. It reads them while the drive is connected and keeps them on your computer. It writes nothing to your drive.

**When another drive has the letter or name of your photo drive**, for example a camera card, LibrePhotos does not scan it. It does not add its pictures, and your own photos stay as they are, also when the pictures have the same names. It does not show, change, move or download them as yours. The scan button then says *This looks like another drive, not the one with your photos. Plug in the drive with your photos and try again.* If it is your photo drive all the same, see [When an external drive is unplugged](./missing-photos.md#when-an-external-drive-is-unplugged).

### Leaving subfolders out {#leaving-subfolders-out}

<Since version="1.5.0" /> You can leave folders inside your library folders out of your library, for example the trips of a relative in a shared family folder. Choose **Leave out subfolders…** in a folder's menu (⋮): the dialog shows its subfolders with a checkbox each and how many of your photos are in them. Untick a folder to leave it, and everything in it, out; open a folder with the arrow to get to the folders inside it. **Save** applies the change to every folder at once.

- Scans skip the folders you left out from then on, and so do scans of chosen files and [folder watchers](./auto-scan.md#tell-librephotos-about-new-files). The row of the library folder says how many subfolders are left out.
- <Since version="1.8.0" /> A scan that is already running when you save skips them too. Up to 1.7.0, it still imported the files it had found in them.
- Photos already imported from those folders stay in your library until you move them to the trash: tick **Also move my photos outside my library to the trash** before saving. That moves every photo of yours that is outside your library folders to the trash, those in the folders you left out included; you can restore them from the [trash](./trash.md) until it is emptied. Files on disk are never touched.
- Moving photos into a folder you left out is refused.
- Tick the folder again to take it back in; the next scan imports its photos again.

You cannot leave out a library folder itself (ask an admin to remove it) or a folder that holds your upload folder. Leaving folders out only changes your own library; the same folders stay in the libraries of others.

Only one job runs at a time, for all users together. While one runs, the job buttons on this page are greyed out and a note above them says so: it names the job and links to the job list when it is yours (or you are an admin), and says "Another user's job is running" otherwise. <Since version="1.4.0" /> Point at or tab to a greyed-out button to see why it is unavailable.

:::note
AI *captions* are not generated during a scan — they are created per photo on demand. Open a photo, show the details panel, and use the wand icon in the **Caption** section. See [Image Captioning](./image-captioning.md).
:::

### Files replaced in place {#files-replaced-in-place}

If you overwrite a file with a different picture but keep the same name, the next scan picks the change up and re-indexes it: the thumbnails are rebuilt from the new picture and the photo goes back into the queue for face detection, things and geocoding. It keeps its album membership, its sharing and its link, so anything pointing at it still works.

<Since version="1.5.0" /> What LibrePhotos worked out from the old picture goes with it: its things, its generated caption, its search data and the text found in it. The jobs after that scan find the things and make the search data again from the new picture; the text and a generated caption are made again the next time **Extract Text** or **Generate captions** runs. What you entered stays: your own caption, tags, rating, albums, and a date or location you set by hand. Up to 1.4.0, the old things, caption and text stayed with the new picture. <Since version="1.8.0" /> That also holds when a job was describing the old picture while the scan ran: what it found is dropped. Up to 1.7.0, such a caption or such things ended up on the new picture and stayed there.

A file whose bytes changed while its picture stayed the same is only re-keyed internally. That covers a rating or a face tag LibrePhotos wrote into the original, and metadata another tool edited in place: nothing is regenerated and nothing you corrected by hand is lost.

<Since version="1.5.0" /> The same goes for a picture another app saved again, compressed again or edited lightly (a slightly brighter version, say): it keeps its faces, things, caption and place in the timeline, and only its thumbnails are made again so that they show the file as it is now. Uploading such a file again is recognised as a photo you already have. Up to 1.4.0, any change to the picture's fingerprint counted as a new picture and cost the photo its faces.

<Since version="1.5.0" /> A scan only reads a file again when its modification date changed. A file replaced by a copy that kept the old date (`cp -p`, `rsync --times`, some sync apps) is not noticed; an admin finds those with **Check file contents** in the Admin area (see [Check File Contents](./job-system.md#check-file-contents)), or with `python manage.py rehash_files` (`--user <name>` for one library, `--path <folder>` for one folder of it).

For a video, and for a photo you have rotated inside LibrePhotos, the two cannot be told apart. The scan takes the careful path there: the thumbnails are rebuilt once and the cached video conversion is dropped, but the faces you have named are kept and the photo stays where it is in the timeline.

<Since version="1.8.0" /> A video keeps its old thumbnails until the new ones are ready, also when its file is moved or another job rebuilds it at the same time. Up to 1.7.0, a video whose thumbnails were rebuilt twice at once, or that was moved meanwhile, could be left with the thumbnail of the replaced video or with none. The photos of every user who shares a folder now follow a replaced file, and a picture you edit in another program is picked up after its metadata was changed, too. Up to 1.7.0, one rating or keyword written to the file was enough for LibrePhotos to keep showing the old picture after a later edit.

:::note
The first scan after upgrading may re-key files LibrePhotos had previously written metadata into. That is bookkeeping with no visible change to your library, and it happens only once per file.
:::

### Rescan some photos {#rescan-some-photos}

<Since version="1.4.0" />

When one photo is wrong (a bad thumbnail, a date that does not match the file after another app edited it, a file replaced with one that kept the old modification time), you can read just its files again instead of rescanning the whole library:

- **Several photos**: select them, open the **⋮** (Photo actions) and choose **Rescan files** in the **Files** group. Up to 1,000 photos at a time; after **Select all**, pick the photos one by one instead.
- **One photo**: in the photo viewer, open the **⋮** (**More actions**) at the right end of the toolbar and choose **Rescan file**. On the photo's page it is under **More**.

A rescan reads every file of the photo again, also when it did not change: the main file, its [variants](./stacks-and-file-variants.md) and its sidecars. It renders the thumbnails again (the old ones stay if that fails), reads the metadata and the date, and checks the file's hash. What you changed in LibrePhotos stays: a date you set by hand, a location you set, captions and albums (see [How a rescan treats your edits](./exif-data.md#how-a-rescan-treats-your-edits) for every field). The things, places and faces jobs that follow only look at what is new, as after a **Scan**, so a rescan does not detect faces again: use **Detect faces again** next to it for that (see [Face recognition](./face-recognition.md#detect-faces-again-in-some-photos-or-a-folder)).

The items are only shown for your own photos, not for photos someone shared with you. Like every job, a rescan waits while another job runs. It is never what the next **Scan** compares the library against, so a file changed elsewhere in the library is still picked up then.

### Scan Progress {#scan-progress}

Scan progress is shown in the [Job System](./job-system.md). The scan is split into smaller tasks, prioritizing thumbnail creation so photos appear in the UI quickly while heavier processing (faces, things) happens in the background.

## Moving photos to another folder {#moving-photos-to-another-folder}

<Since version="1.4.0" />

You can move your own photos to another folder of your library without leaving LibrePhotos. Select the photos and choose **Edit info → Move to folder…** in the photo actions menu (⋮), or open a photo and choose **More → Move to folder…**.

The dialog shows the folders of your library: your scan directory and, when it is set elsewhere, your upload folder. Folders the scan skips (hidden folders and the ones matching the skip patterns) are not listed, and you cannot move photos outside your library. Pick a folder in the tree or type its full path. **New folder** names a folder inside the one you picked; it is made when the photos move.

Before you move, the dialog says how many photos and files move and which photos stay where they are:

- photos already in that folder;
- local copies of Nextcloud files, which the next Nextcloud scan would download again to the old place;
- photos that share a file with another photo;
- photos whose files are missing on disk.

A photo moves with all its files: the main file, its RAW or JPEG variant, a Live Photo's video and its XMP sidecars (both `IMG_1.xmp` and `IMG_1.jpg.xmp`). It moves completely or not at all: if one file cannot be moved, the others are put back. A Motion Photo video that LibrePhotos extracted into its own data folder stays there.

<Since version="1.8.0" /> When LibrePhotos is stopped in the middle of a move, it finishes the move when it starts again, or undoes it when a file in the destination folder is in the way, so a RAW file and its JPEG never end up in two folders. A move that can be neither finished nor undone, for example because a folder became read-only, is kept and tried again every hour, and shows up as a failed **Move photos** job until it settles. Moving to a folder on another drive copies each file, makes sure the copy is on disk, and only then removes the original. Up to 1.7.0, a stop halfway could leave the files of a photo split across both folders.

If a file with the same name is already in the folder, a second dialog lists the names and lets you choose:

- **Rename, keep both**: the moved photo gets a free name, such as `IMG_1 (1).jpg`, for all its files, so they still belong together.
- **Skip**: those photos stay where they are.

A file in the folder is never overwritten.

<Since version="1.8.0" /> A move and a rename cannot run at the same time: starting one while the other runs says that a job is already running. Up to 1.7.0, a rename into the destination folder while a move ran could replace one photo's file with another's.

<Since version="1.8.0" /> A photo whose file LibrePhotos is writing at that moment, for example a rating or tags written back to the file, waits for that write: a move or rename of up to 100 photos asks you to try again in a moment, and in a larger one that photo moves in a new **Move photos** or **Rename photos** job once the write is done. Moving to another drive keeps the files' modification times and permissions. Photos in the trash are not moved or renamed.

Albums, faces, tags, ratings and sharing stay with the photo, and the folder views show it in its new folder right away. The next scan does not read a moved photo again. A selection of more than 100 photos moves in the background as a **Move photos** job (see [Job System](./job-system.md)); a move cannot start while a scan of your library runs.

### Sorting into folders by date {#sorting-into-folders-by-date}

<Since version="1.5.0" />

Turn on **Sort into folders by date** in the same dialog to give each photo a folder of its own capture date inside the destination, for example `/photos/sorted/2025/06` and `/photos/sorted/2025/07`. Choose the folders with `{year}`, `{year}/{month}` or `{year}/{month}/{day}`. Missing folders are made when the photos move.

The dialog lists the folders the photos go to, how many photos each one gets and where a name is taken, and shows an example path with the date folders in colour. Photos without a capture date stay where they are; **Change date and time…** next to their count gives them a date without leaving the dialog. Everything else works as for one folder: taken names, the photos that stay, and the job for more than 100 photos. A date folder that the scan would skip is refused.

## Renaming photos by their date {#renaming-photos-by-their-date}

<Since version="1.5.0" />

You can give your own photos file names made from their capture date, such as `20250601_233000.jpg` instead of `IMG_4711.jpg`, so they are easy to find and share outside LibrePhotos. Select the photos and choose **Edit info → Rename files…** in the photo actions menu (⋮), or open a photo and choose **More → Rename files…**.

Pick a preset (**Date and time**, **Date, time and old name**, **Date and old name**) or write your own name with these tokens; the buttons under the field put one where the cursor is:

| Token | Becomes |
| --- | --- |
| `{year}` `{month}` `{day}` | the capture date, such as `2025` `06` `01` |
| `{hour}` `{minute}` `{second}` | the capture time where the photo was taken, such as `23` `30` `00` |
| `{name}` | the current file name without its extension, such as `IMG_4711` |

The extension stays. A name cannot contain `\ / : * ? " < > |` or start with a dot, so a renamed file stays in its folder on every system.

Before you rename, the dialog lists the first photos with a thumbnail, their name now and the name they get, and counts the rest:

- photos that already have the name keep it;
- photos without a capture date are skipped (**Change date and time…** gives them one);
- the same photos as for a move keep their names: local copies of Nextcloud files, photos that share a file with another photo, photos whose files are missing on disk.

A photo is renamed with all its files, as for a move: its RAW or JPEG variant, a Live Photo's video and its XMP sidecars (`IMG_1.CR2` becomes `20250601_233000.CR2`, `IMG_1.jpg.xmp` becomes `20250601_233000.jpg.xmp`), so the scan still sees one photo. When a name is taken, for example by two photos of the same second, the photo gets the next free one: `20250601_233000 (1).jpg`. Nothing is ever overwritten, and a photo that cannot be renamed keeps every file under its old name. Albums, faces, tags, ratings and sharing stay with the photo.

A selection of more than 100 photos is renamed in the background as a **Rename photos** job; a rename cannot start while a scan of your library runs.

## Nextcloud Integration {#nextcloud-integration}

If you have a Nextcloud instance, you can scan photos directly from it without manually transferring files.

### Enabling the integration {#enabling-the-integration}

The integration is off by default, and the **Nextcloud** section is hidden on the Library page until an admin turns it on. Open **Account menu > Admin area** → **Site settings** and enable the **Enable Nextcloud integration** switch. On a fresh install you can also pre-enable it by setting `nextcloudEnabled=true` in `librephotos.env` before the first start.

### Setup {#setup}

1. On the Library page, find the **Nextcloud** section
2. Enter your Nextcloud server URL, username, and password
3. Save your changes when the **Save Changes** dialog appears (click **Update**). The **Status** row at the top of the Nextcloud section then shows a green **Connected** badge. It reads **Missing credentials**, **Connecting**, or **Disconnected** while the connection is unset, in progress, or failing.
4. Click **Browse** (folder icon) to select your Nextcloud photo directory

A Nextcloud scan shows up as a **Scan photos** job that counts the new and changed files it imports. When it finishes, it starts the same follow-up jobs as a local scan: tags, places, search embeddings and faces. <Since version="1.5.0" /> Up to 1.4.0, the job showed as finished after its first photo, and the imported photos only got tags, places and faces from the next local scan.

<Since version="1.8.0" /> A file changed on the server that a scan downloaded but did not get to import, because you cancelled the scan or the server stopped, is imported by the next scan. Up to 1.7.0, every later scan skipped it, and the photo kept the old version until the file changed on the server again.

<Since version="1.8.0" /> Cancelling a Nextcloud scan also stops its downloads, after the file it is on. Up to 1.7.0, it downloaded every new and changed file before it noticed. Saving another server address, account or directory while a scan runs does not change that scan; the next one uses them.

### Nextcloud with a self-signed certificate {#nextcloud-with-a-self-signed-certificate}

LibrePhotos checks the certificate of an `https://` Nextcloud server, and refuses a server whose certificate it does not trust. A Nextcloud with a self-signed certificate (for example the default certificate of TrueNAS) or one from your own certificate authority then shows **Disconnected**. LibrePhotos has no switch that turns this check off. <Since version="1.4.0" /> Instead, an admin tells it which certificate to trust:

1. Save the certificate as a PEM file, a text file that starts with `-----BEGIN CERTIFICATE-----`. Use the certificate of the authority that signed the Nextcloud certificate, or for a self-signed certificate the certificate itself. Export it from where it was made; in TrueNAS that is **Credentials** → **Certificates**.
2. Give LibrePhotos the file and set `NEXTCLOUD_CA_BUNDLE` to its path, as below.
3. Open the Library page again. The Nextcloud section now shows **Connected**.

**Docker:** put the file next to `docker-compose.yml`, for example as `certs/nextcloud-ca.pem`, mount it into the `backend` service by adding a line to its `volumes`:

```yaml
  backend:
    volumes:
      - ./certs/nextcloud-ca.pem:/certs/nextcloud-ca.pem:ro
```

then set the path inside the container in `librephotos.env` and restart with `docker compose up -d`:

```bash
nextcloudCaBundle=/certs/nextcloud-ca.pem
```

**Windows standalone:** save the file anywhere on the PC, for example `C:\LibrePhotos\nextcloud-ca.pem`, and start LibrePhotos from a small `.cmd` file next to `librephotos.exe` that sets the variable (the same way [Using another port](../installation/windows-administrators.md#using-another-port) moves a service):

```bat
@echo off
set NEXTCLOUD_CA_BUNDLE=C:\LibrePhotos\nextcloud-ca.pem
start "" "%~dp0librephotos.exe"
```

Things to know:

- The server address you enter has to be a name the certificate was made for. A certificate for `nextcloud.lan` is not accepted when you connect to `https://192.168.1.10`.
- With `NEXTCLOUD_CA_BUNDLE` set, every Nextcloud server is checked against that file only, not against the public certificate authorities. If other users of your LibrePhotos connect to a Nextcloud with a public certificate (for example from Let's Encrypt), make the file a copy of a public bundle such as `/etc/ssl/certs/ca-certificates.crt` with your certificate added at the end.
- If the file is missing or holds no PEM certificate, LibrePhotos does not connect at all: the Nextcloud section shows **Disconnected**, and **Scan** answers with a message that names `NEXTCLOUD_CA_BUNDLE`.

### Scanning from Nextcloud {#scanning-from-nextcloud}

In the **Nextcloud** section, click **Scan** to download and scan photos from your configured Nextcloud directory. Files are copied to the local filesystem under `nextcloud_media/<username>/` before being processed. <Since version="1.8.0" /> Each account has a folder of its own and keeps it, also when it is renamed. When a folder of that name is there already, the new one is called `nextcloud_media/<username>~<number>/`.

After the update to 1.8.0 most accounts keep the folder they have. Where LibrePhotos cannot tell whose files are in it, the next **Scan** makes a new folder and downloads everything once more, so plan for the space. Most photos that are in your library already do not appear twice; [duplicate detection](./duplicate-detection.md) finds those that do. The old folder stays as it is. An admin can delete it after checking that nobody's photos are in it any more: photos that were imported from it before can still point there.

<Since version="1.8.0" /> These downloads belong to the user whose Nextcloud they come from. A library scan never imports them, also when its scan directory holds `nextcloud_media` (for example a scan directory set to the data root), and a scan directory, upload folder or library folder inside `nextcloud_media` is refused. A symbolic link into `nextcloud_media` is not followed into it either. Up to 1.7.0, a scan of the data folder walked into the Nextcloud downloads folder.

<Since version="1.5.0" /> If a download is interrupted by a connection failure, timeout or incomplete response, LibrePhotos tries it up to three times in total, waiting one second before the second attempt and two seconds before the third. Each attempt starts from the beginning. Partial downloads are removed, and an existing local copy is replaced only after the new download completes. If all three attempts fail, the scan job fails; fix the connection to Nextcloud and run **Scan** again. Certificate, authentication and local filesystem errors are not retried.

<Since version="1.4.0" /> A repeat scan keeps the local copies in step with the server:

- A file that is new on the server is downloaded and imported.
- A file that changed on the server (it is newer or has another size) is downloaded again and processed again. An XMP sidecar that changed has its photo processed again, so ratings and keywords edited in another app arrive.
- A file that is unchanged is neither downloaded nor processed again.
- <Since version="1.5.0" /> An unchanged exact copy at another path is skipped too, rather than processing the same photo again on every scan.
- A file deleted on the server is flagged missing, as a file deleted from a local library is: it shows up under **Remove missing photos**, and the photo and the local copy stay until you remove them. If the file comes back, the next scan attaches it again. <Since version="1.7.0" /> The scan flags them as its last step, after every new file was imported, so a cancelled or failed scan flags nothing, and a file moved on the server is attached at its new place before it leaves the old one. Up to 1.6.0, a scan flagged them before importing anything.

A downloaded copy keeps the file's modification time on the server, so the "File modified time" [date rules](./settings/date-rules.md) date it by the server's time, not by the day of the download. Copies downloaded by an older version get that time on the next scan, which processes them once more to read their date again.

"Write edits to files" does not write into Nextcloud photos; see [Settings](./settings/index.md).

:::note
Nextcloud scanning indexes the same media as a local scan: images, videos, RAW files and XMP sidecars.
:::

:::info Duplicate photos from earlier Nextcloud scans
<Since version="1.4.0" /> Up to version 1.3.0, every Nextcloud scan added another copy of each photo it had already imported. The first start after upgrading merges those copies into one photo per file. The merged photo keeps the albums, tags, faces, shares and edit history of every copy and the highest rating among them; its caption, date and location come from a single copy: one that is not in the trash, preferring the copy you edited most, then the oldest.
:::

## Library Actions {#library-actions}

The Library page provides quick access to common maintenance actions:

| Row | Button | Description |
|-----|--------|-------------|
| **Scan library** | **Scan** (**Look for new photos now** while new photos appear by themselves) | Scan for new photos in the file system |
| **Scan library** (dropdown) | **Rescan** | Re-process all existing photos |
| **Generate event albums** | **Generate** | Group photos into events by when they were taken |
| **Regenerate event titles** | **Generate** | Regenerate the titles of existing events |
| **Find more photos of these people** | **Find** | Look for the people you named in all photos, and group the other faces that look alike |
| **Rescan faces** | **Rescan** | Re-detect faces in all photos; for some photos or one folder see [Detect faces again](./face-recognition.md#detect-faces-again-in-some-photos-or-a-folder) |
| **Nextcloud** | **Scan** | Scan photos from a connected Nextcloud instance |
| **Extract Text** | **Extract** | Read the text on photos that have not been read yet (see [Text Recognition](./text-recognition.md#extracting-text)) |
| **Extract Text** (dropdown) | **Extract text again for all photos** | Read the text on every photo again |
| **Apply date rules to existing photos** | **Apply** | <Since version="1.4.0" /> Read the date of every photo again with your current [date rules](./settings/date-rules.md#applying-the-rules); a date you set by hand stays. |

If LibrePhotos detects photos that are no longer on disk, a red **N Missing Photos** badge appears next to the **Photos** heading. Click it to open the **Remove missing photos** dialog and confirm removal of those database entries. The badge is hidden when nothing is missing.

## Service Management {#service-management}

LibrePhotos runs several background ML services. Administrators can monitor and control them from the **Admin area**:

| Service | Description |
|---------|-------------|
| **image_similarity** | CLIP-based image similarity index |
| **thumbnail** | Thumbnail generation |
| **face_recognition** | Face detection and recognition |
| **image_captioning** | Image caption generation |
| **exif** | EXIF metadata extraction |
| **tags** | Things and semantic-search embeddings (OpenCLIP); always runs, because search needs it |
| **ocr** | [Text recognition](./text-recognition.md); not started while the Text recognition (OCR) model in Site settings is **None** |

For each service, you can:

- View **health status**
- **Start** or **stop** the service; stopping asks first, because the service stops for every user of the server
- Services are automatically started with Django and monitored by a cron job

## Server Information {#server-information}

### Server Stats {#server-stats}

Administrators can download a server-stats report from the Admin area (**Admin tools** → **Download server stats**), which saves a `serverstats.json` file containing:

- **CPU** — Model, core count, architecture, and instruction-set flags
- **RAM** — Total system memory
- **GPU** — GPU model and memory (only populated when the container sees an NVIDIA GPU through `nvidia-smi`)
- **Storage** — Total, used, and free disk space
- **Per-user stats** — Detailed counts per user (photos, videos, albums, faces, and more)

<Since version="1.7.0" /> The core count and the RAM are what LibrePhotos may use: inside a container
with a memory or CPU limit (Docker `mem_limit`/`cpus`, a Kubernetes pod limit, cgroup v1 or v2) they are the
limit, not the host's; on Windows a Job Object memory limit counts the same way. Up to 1.6.0 they were the
host's.

The stats are not rendered in the UI — download the JSON to inspect them. Per-user photo counts are also shown directly in the Admin area's user table.

### Storage Display {#storage-display}

A **Storage** card at the bottom of the sidebar shows a bar for the disk holding your LibrePhotos data directory (`/data` in the default Docker setup), with `<used> of <total> used` under it. The bar turns orange at 75% and red at 90%. It reports how full that whole volume is, so it includes the operating system and anything else on the same disk, not just your photos.

### Server Logs {#server-logs}

The Admin area shows a **Server logs** panel with the most recent log lines (1–1000, default 100) and a **Refresh** button. The download icon saves the full `librephotos.log` file (`ownphotos.log` in 1.3.0 and older).

### Image Version {#image-version}

The bottom of the sidebar shows the version as **Version: _tag_** (`dev` when `IMAGE_TAG` is unset), next to the **Documentation** and **Support us** links. Hover over it to see the backend git hash.

## Management Commands {#management-commands}

For advanced users with shell access, LibrePhotos provides several management commands:

```bash
# Scan all users' photo directories (users without a scan directory are skipped)
python manage.py scan

# Full rescan (re-process all photos)
python manage.py scan -f

# Scan specific files, given by full path; each file goes to every user whose
# library folders contain it (normally exactly one; /data/alice2/x.jpg is not
# in /data/alice), and a file outside every library is ignored.
# Since 1.5.0 a folder is scanned too, with its subfolders
python manage.py scan -s /path/to/file.jpg /path/to/folder

# Scan Nextcloud directories for every user that has one configured
# (users without a Nextcloud scan directory are skipped; -n cannot be combined with -f or -s)
python manage.py scan -n

# Build similarity index for all users
python manage.py build_similarity_index

# Write the edits already in LibrePhotos to XMP sidecars or image files, as each
# owner's "Write edits to files" setting says (users with it Off are skipped;
# --sidecar or --media-file overrides it for the one user named with --user;
# --types limits what is written, --dry-run only counts). The same writes as
# Settings > Photos > Advanced > Write now.
python manage.py save_metadata

# Start all ML services (individual services are managed from the Admin Area)
python manage.py start_service all

# Clear site-wide cache
python manage.py clear_cache

# Back up an SQLite database into db/backups next to it and keep the newest 3
# (--keep N, or DB_BACKUP_KEEP); --if-pending-migrations only does it when
# migrate has work to do. On PostgreSQL it does nothing: use pg_dump.
python manage.py backup_database

# Remove the original's metadata (EXIF incl. GPS, XMP, a video's location) from
# thumbnails created by 1.2.1 and older; pixels and colour profiles are kept,
# clean files are not touched, so it is safe to run again (--dry-run only counts)
python manage.py strip_thumbnail_metadata

# Read every indexed file again and import the ones whose contents changed while
# their modification date stayed (cp -p, rsync --times); --user <name> for one
# library, --path <folder inside it> for one folder. Reads every byte: slow.
python manage.py rehash_files

# Read the exposure time again where 1.3.0 and older stored the shutter speed
# wrongly ("0" for anything faster than about 1/2000 s, "1/1000" for 1/1250 to
# 1/2000 s, "5/2" for 2.5 s); only that tag is read (--dry-run only counts)
python manage.py refresh_exposure_time

# Measure the sharpness and the relative size of the faces found before 1.9.0,
# from their thumbnails and boxes, without the face service; --user <name> for
# one library. The Measure Faces upgrade task does it once after the update
python manage.py measure_faces

# Queue the automatic tasks an update left (the Admin Area's Finish the
# upgrade card), each once; the Docker image and the Windows app run it at start
python manage.py start_upgrade_tasks

# Create a new user (username and email are required; the password is
# autogenerated unless --password is given, and --admin grants admin rights)
python manage.py createuser <username> <email>

# Create an admin user; the password is read from the ADMIN_PASSWORD
# environment variable, otherwise a random one is generated and not printed
ADMIN_PASSWORD=... python manage.py createadmin <username> <email>
```
