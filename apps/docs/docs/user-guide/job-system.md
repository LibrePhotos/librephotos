---
title: "Job system"
description: "What each background job does, and where to see the jobs that ran."
sidebar_position: 23
---

## How does it work {#how-does-it-work}

The job system gives you information about the long-running jobs, including which job is running, in a queue, how far it progressed and when it started and stopped. If a job does not go on, see [When a job gets stuck](stuck-jobs.md). Here are the available long-running jobs:

### Scan Photos {#scan-photos}

Scan photos will look at all media files in your scan directory and will add them to the library.

A normal scan only reads the files that are new or changed (the file or one of its sidecars) since the last successful scan of the whole scan directory started. A scan that was cancelled or failed before it reached every file does not count, and neither does a scan of a few selected files or a Nextcloud scan. A full scan reads every file again.

<Since version="1.8.0" /> A file that is moved or deleted while the scan reads it, for example by a sync app that renames its downloads, is a warning in the log, not an error report. The scan still lists it among its failed files; the next scan finds it where it went.

### Generate Event Albums {#generate-event-albums}

This job will look at all media files that already exist. It tries to find common events by looking at the timestamp and grouping the images. If the media files are in a 1 day and 12 hour interval, they will appear in the same event album.

### Regenerate Event Titles {#regenerate-event-titles}

This will create a title for the event album based on the information of the media files in the event album. Since 1.3.0, titles leave out faces in "Not recognised yet" and no longer contain a double space where a part is missing. Run this job once to fix the titles of albums made by an older version. It also stores what each title is made of, so the web app can show it in your language.

### Find more photos of the people you named {#train-faces}

Compares every face without a name with the people you named and with the groups of similar faces, and stores how sure it is. The results are the suggestions on the [Faces page](./face-suggestions.md).

### Delete Missing Photos {#delete-missing-photos}

Finds all missing media files and removes them from the database.

### Scan Missing Photos {#scan-missing-photos}

Goes through every photo in the database and flags the ones whose file can no longer be found on disk. It does not delete anything — use **Delete missing photos** for that. It runs automatically after a full scan and after any scan of your configured scan directory; it is skipped when you scan a different directory or only a specific list of files, and when the scan had to skip a folder it could not read. It checks every photo before it changes anything. <Since version="1.4.0" /> It fails without changing anything when the scan directory looks unmounted or more than the **Missing photos limit** of your photos would be marked missing. See [Missing Photos](./missing-photos.md).

### Calculate Clip Embeddings {#calculate-clip-embeddings}

Calculates the OpenCLIP search embedding of every photo that has none, then rebuilds the similarity index. This is used for semantic search and for finding similar images. **Find things** stores the embeddings as it tags, so with tagging on this job only fills the gaps. After an upgrade from a release with another model, it re-embeds those photos in place and gives them their tags from the same run.

<Since version="1.5.0" /> Uploads start it too: a few minutes after your last upload, LibrePhotos embeds the uploaded photos that have no embedding yet and rebuilds the similarity index, then runs **Generate face embeddings** for faces without one. A burst of uploads gets one run.

Turning semantic search back on in your settings (**Photos that only look like what you searched for** from **None** to a number) starts it for your photos too, so search has embeddings to answer from. Changing between two numbers of results starts nothing.

### Find Things {#find-things}

Finds the things in your photos (beach, dog, sunset, ...) with OpenCLIP, for the Things albums and for search. It runs automatically after each scan and covers every photo that has no things yet, including the ones an earlier run did not reach because it was cancelled or failed.

<Since version="1.5.0" /> You can also start it from **Account menu > Library**, under the **Things** heading: **Find** covers the photos without things, and **Find things again for all photos** (the arrow next to it) labels every photo again with the current list of things, replacing the things it found before. Your own tags and keywords are never changed. See [Things Albums](./albums.md#things-albums).

### Add Geolocation {#add-geolocation}

Looks up place names for each photo's GPS coordinates (reverse geocoding) so they appear in the places view and location search. It runs automatically after each scan; a normal scan processes photos added since the last successful run started, plus every photo whose position has no place name looked up for it yet (its GPS changed in the file, or an earlier lookup failed; a position where the provider found no place, such as open sea, is not asked again until it changes), while a full scan goes over every photo. A photo whose place was already looked up for its position is skipped either way, so switching the Map provider renames nothing; [Look up place names](#look-up-place-names) does. It looks up the position LibrePhotos has stored, which the scan keeps in line with the file unless you set the location yourself. A run that was cancelled or failed before it reached every photo does not count as successful.

### Scan Faces {#scan-faces}

Looks for faces in your photos and saves them. It runs automatically after each scan and looks at every photo whose faces have not been looked for yet: new photos, photos whose file was replaced, and photos the face recognition service failed on last time, for example because it was restarting or ran out of memory. Each such failure is listed in the job's errors, and the photo is tried again on the next run. A picture the service cannot read at all is listed once and not tried again. When the service cannot be reached for 20 photos in a row, the job stops with the error "Face service unreachable" and the remaining photos wait for the next run. **Rescan faces** looks at every photo again.

<Since version="1.8.0" /> You can go on using your library while it runs. A photo whose file is replaced, or that you rotate or edit, while its faces are looked for is read again, so faces of the old picture never end up on the new one. If it changes again meanwhile, the next **Scan faces** takes it. A photo LibrePhotos cannot make a new thumbnail of any more (a damaged file, for example) is read as its last thumbnail shows it.

### Generate Face Embeddings {#generate-face-embeddings}

Computes the numeric encoding for faces that have been detected but not yet encoded, so they can be grouped and matched. It runs automatically as part of **Scan faces**. If no faces are waiting to be encoded it finishes immediately, so you may not always see a row for it.

<Since version="1.5.1" /> A face region the face model finds no face in (often one imported from your files) is not a failure: the job counts it as unmatched, keeps it as a person tag without an encoding, and leaves it alone on later runs until the **Face recognition model** site setting changes or you press **Try again** on the [processing status](./library.md#processing-status).

<Since version="1.9.0" /> When the files of the selected **Face recognition model** are not on disk (its download failed, or it was deleted), **Scan faces** and **Generate Face Embeddings** stop at the first photo or face, fail with "The face model is not installed" and leave the rest to do for the next run after the model is downloaded. An upload lists its faces step as failed with the same reason, with one warning in the log per upload job; its faces are read by the next **Scan faces**. Up to 1.8.0 every photo, face and upload failed with an error report.

### Find Similar Faces {#find-similar-faces}

Clusters the faces into known and unknown groups.

<Since version="1.5.0" /> Uploads start it too, once enough new faces came in: at least 20, and at least 2% of all your faces. So that it does not renumber the unnamed groups while you work through them, it waits until 30 minutes after your last upload and 15 minutes after you last labelled, deleted or restored a face, runs at most once an hour, and waits while a scan, a face scan, **Find more photos of these people** or an upload of yours is still running. Any run, also one a scan or the **Find** button started, counts as the last one.

### Download Models {#download-models}

This downloads the needed machine learning models to data/protected_media/data_models/.

<Since version="1.8.0" /> A model you pick in the site settings while this job runs is always downloaded too, by the same job or by one that starts right after it. When models are missing, a scan starts this job beside it: your photos show up at once, and the tags, faces, text and search jobs of the scan wait for the models. If the download fails, the tags and search jobs end as failed right away instead of trying every photo without their model; the next scan, or **Try again** on the search page, downloads it again. As soon as the search model is there, however it was downloaded, the tags, search and face jobs that ended without it are queued again by themselves. Jobs that need models wait for the download that is already in the list instead of adding another one. A download that other jobs wait for now shows in the list from the start, and one that a restart cut short starts over.

### Download Selected Photos {#download-selected-photos}

Packs a download into a ZIP file in the background. It starts when you select photos and choose **Download**, and the app saves the ZIP file once the job finishes. <Since version="1.8.0" /> One photo with one file needs no job: the app saves the file itself.

<Since version="1.8.0" /> When some files could not be found, the job ends as partly failed. It lists up to 100 of the missing files and counts all of them. When none could be found, the job fails and there is no ZIP file. A drive that is not connected is the usual reason: connect it and download again.

### Repair File Variants {#repair-file-variants}

Runs after each scan to fix RAW files that were scanned as their own photos. For each photo whose main file is a RAW file, it either merges it into the matching image photo (such as a JPEG or HEIC) in the same folder and removes the leftover RAW-only entry, or — if an image file is already attached — promotes that image to be the main file. <Since version="1.9.0" /> It also joins the video of a Live Photo that is a photo of its own to its image, and gives a video that was hidden in a photo of the same name an entry of its own. It works through the RAW photos 100 at a time and moves its progress bar as it goes, so a library with tens of thousands of RAW photos no longer takes the worker over its memory limit. See [Stacks & File Variants](./stacks-and-file-variants.md) for more details.

<Since version="1.8.0" /> A RAW-only entry that you put into an album, tagged, rated, edited, shared or commented on, whose category you corrected, that is the cover of an album, an event or a person, or that is in the trash, hidden, archived or public while the image photo is not, stays a photo of its own.

### Import Uploads {#import-uploads}

<Since version="1.5.0" /> Shows the photos and videos you uploaded, from the web app, the mobile app or another client, while LibrePhotos processes them: thumbnails, dates, tags, places and faces. Uploads made close together count in one job, so its progress reads "12 of 40" for all of them. It ends a few minutes after your last upload, once every upload is processed, and then starts the search and face steps described under **Calculate CLIP embeddings**. A photo whose processing failed is listed in the job with the file name and the step that failed. It runs next to other jobs and never keeps you from starting a scan, and it cannot be cancelled or removed while it runs.

### Probe Videos {#probe-videos}

Checks the videos that were added to your library before LibrePhotos recorded each video's colour, codec and pixel format during the scan. It runs by itself after a scan, only while such videos are left, so most scans never show it. It rebuilds the thumbnails of every HDR video, which an older version made washed out (see [HDR Videos](./photo-viewer.md#hdr-videos)). It does the same for every video not stored as ordinary 8-bit 4:2:0, such as 10-bit clips or the 4:2:2 Motion JPEG files older cameras record, whose animated thumbnails an older version made in a form no browser plays. For each of these videos it also drops any converted copy kept from before, so the next playback converts it again. If a rebuild fails, the old thumbnail is kept. A video whose file cannot be read at the time — for example on a drive that is not mounted — is simply tried again after the next scan. Since 1.3.0.

<Since version="1.4.0" /> After an update, an admin can also start it for every user's older videos with **Start** on the [Finish the upgrade card](../installation/upgrading.md#finish-the-upgrade).

### Extract Text (OCR) {#extract-text-ocr}

Reads the text on your photos so that search can find it, and uses it to detect documents. It does not run while the administrator has set the text recognition model to **None**: when you click **Extract** (or **Extract text again for all photos**) on the Library page, and <Since version="1.5.0" /> by itself after a scan or an upload, for the photos still without text. See [Text Recognition](./text-recognition.md).

### Generate Captions {#generate-captions}

<Since version="1.4.0" /> Started with **Generate** (or **Generate captions again for all photos**) under **Captions** on the Library page. Writes a generated caption for each of your photos that has none, or for every photo again; a caption you wrote yourself is never changed. It never runs by itself after a scan. See [Captioning the whole library](./image-captioning.md#captioning-the-whole-library).

### Detect Stacks {#detect-stacks}

Groups burst sequences into stacks, using your [burst detection rules](./settings/index.md#set-burst-detection-rules). It starts when you click **Detect stacks** on the Organizing → Stacks page, and then builds all burst stacks anew. <Since version="1.9.0" /> It also starts after a scan that added photos, and then looks only at the new photos and the ones taken around them. See [Stacks & File Variants](./stacks-and-file-variants.md).

### Detect Duplicate Photos {#detect-duplicate-photos}

Finds duplicate photos in your library using perceptual hashing. It detects both exact copies (via hash comparison) and visual duplicates (via a two-pass algorithm). Results are shown in the Organizing page, where you can review and manage them; the button that starts this job there is called **Detect duplicates**. See [Duplicate detection](./duplicate-detection.md) for more details.

### Remove Photo Details from Thumbnails {#remove-photo-details-from-thumbnails}

Removes the photo's EXIF and XMP (GPS position, camera serial number, keywords) and a video's location from the thumbnails LibrePhotos 1.2.1 and older wrote, across every user's library. An admin starts it with **Remove photo details from old thumbnails** under **Admin area > Admin tools**; see [After upgrading from 1.2.1 or older](../installation/upgrading.md#strip-thumbnail-metadata). It only rewrites thumbnails that still carry metadata, so running it again is quick and safe.

### Read Shutter Speeds Again {#read-shutter-speeds-again}

<Since version="1.4.0" /> Reads the exposure time again for the photos whose shutter speed 1.3.0 or older stored wrongly, across every user's library. It runs by itself once after updating from such a release, and shows on the [Finish the upgrade card](../installation/upgrading.md#finish-the-upgrade). Only that one value is read from each photo; nothing is written to your files. See [After upgrading from 1.3.0 or older](../installation/upgrading.md#refresh-exposure-time).

### Empty Trash {#empty-trash}

<Since version="1.4.0" /> Started with the **Empty trash** button on the Trash page. Permanently deletes every photo in your trash, including the original files on disk. It only touches your own photos, and a photo it cannot delete is skipped and makes the job end as failed. See [Emptying the trash](./trash.md#emptying-the-trash).

### Apply Date Rules {#apply-date-rules}

<Since version="1.4.0" /> Started with **Apply** under **Dates** on the Library page, or with **Apply to existing photos** on the date rules card after you saved changed rules. Reads the date of every photo of yours again with your current date rules and moves the photos whose date changed to their new day; a date you set by hand stays, and nothing is written to your files. A photo whose date cannot be read keeps its date and is listed in the job. See [Applying the rules](./settings/date-rules.md#applying-the-rules).

### Write Metadata to Files {#write-metadata-to-files}

<Since version="1.4.0" /> Started with **Write now** under **Write edits to files** in Settings → Photos → Advanced. Writes the edits that are only in LibrePhotos (ratings, dates and locations you set, rotations, captions, tags and face tags) to your sidecars or media files, as that setting says; a photo with nothing to write is left alone. It ends with how many photos it wrote, and lists the photos it could not write. See [Writing the edits of a whole library](./exif-data.md#writing-the-edits-of-a-whole-library).

### Look Up Place Names {#look-up-place-names}

<Since version="1.4.0" /> Asks the Map provider set in Site settings again for the place of every photo with a location, across every user's library, for example after switching to ExifTool. An admin starts it with **Look up place names again** under **Admin area > Admin tools**, after a confirmation. Photos move to the Places albums of their new names, and the day albums name their places again; a photo whose lookup fails keeps its old place. See [Switching the provider](./places.md#switching-the-provider).

### Move Photos {#move-photos}

<Since version="1.4.0" /> Started with **Move to folder…** for a selection of more than 100 photos. Moves your photos, with all their files, to another folder of your library, one photo after the other; a photo whose name is taken there is renamed or skipped as you chose. A cancel stops after the photo it is on, and the photos moved until then stay moved. It ends with how many photos moved and how many stayed where they were. See [Moving photos to another folder](./library.md#moving-photos-to-another-folder).

<Since version="1.5.0" /> With **Sort into folders by date** each photo goes into the folder of its capture date, and photos without a date are counted as staying.

### Remove duplicate faces {#remove-duplicate-faces}

<Since version="1.5.0" /> Deletes the faces that were saved twice on the same photo, across every user's library: where two faces of a photo overlap, the one with a name stays (the older one, when both or neither have a name). An admin starts it with **Remove duplicate faces** under **Admin area > Admin tools**, after a confirmation; the deleted duplicates do not go to the Deleted tab and cannot be restored. It ends with how many photos it checked and how many faces it deleted. The same work runs from the command line, for every user or one:

```bash
docker compose exec backend python manage.py deduplicate_faces
docker compose exec backend python manage.py deduplicate_faces --user anna --chunk-size 200
```

`--chunk-size` (default 500) is how many photos are compared at a time.

### Make Video Posters {#make-video-posters}

<Since version="1.5.0" /> Gives the videos added before 1.5.0 the still picture the photo grid shows until you point at a video, across every user's library. It runs by itself once after the update and shows on the [Finish the upgrade card](../installation/upgrading.md#finish-the-upgrade). Each picture is made from the video's big thumbnail, so it is quick and no video is decoded or changed. A video without a big thumbnail is skipped, and one whose picture cannot be made is listed in the job; both keep playing their clip in the grid as before. See [Video previews in the grid](./feature-toggles.md#animated-video-previews).

### Check File Contents {#check-file-contents}

<Since version="1.5.0" /> Reads every file of every user's library again and compares it with what LibrePhotos has, to find files that were replaced while keeping their old modification date (`cp -p`, `rsync --times`, some sync apps), which a scan does not notice. An admin starts it with **Check file contents** under **Admin area > Admin tools**, for all users or one user and, optionally, one folder of that user's library; the `rehash_files` command does the same. A changed file is imported again as a scan would (see [Files replaced in place](./library.md#files-replaced-in-place)), and the photos holding it are then read again by a scan of their owner's. The job's page shows how many files were read, what became of the changed ones, per user, and the files that could not be read. It reads every byte, so it takes hours on a large library, and other jobs wait until it finishes.

<Since version="1.8.0" /> If a restart cuts this job short, the next scan reads the files it had already found changed.

### Rename Photos {#rename-photos}

<Since version="1.5.0" /> Started with **Rename files…** for a selection of more than 100 photos. Gives your photos, with all their files, the name made from their capture date, one photo after the other; a taken name gets ` (1)`, ` (2)`. A cancel stops after the photo it is on, and the photos renamed until then keep their new names. It ends with how many photos were renamed, how many kept their names, and how many could not be renamed (their files keep their old names). See [Renaming photos by their date](./library.md#renaming-photos-by-their-date).

### Repair Turned Faces {#repair-turned-faces}

<Since version="1.5.1" /> Some apps turn a photo's pixels when they export it but keep the face tags they wrote for the picture before the turn. This job moves those faces onto the face, across every user's library. An admin starts it from the [Finish the upgrade card](../installation/upgrading.md#finish-the-upgrade).

A face is moved only when exactly one of the two quarter turns lands on a face LibrePhotos found on the photo, and that face has no name or the same name. The face then takes that face's place and encoding, and the copy is deleted; it does not go to the Deleted tab. Anything else stays as it is, for example a face found there that you named as someone else. Your files are not changed, and the photo's faces are not looked for again. It ends with how many faces it repaired and how many it left. The same work runs from the command line; `--dry-run` only counts the faces:

```bash
docker compose exec backend python manage.py repair_turned_faces --dry-run
docker compose exec backend python manage.py repair_turned_faces
```

### Measure Faces {#measure-faces}

<Since version="1.9.0" /> Gives the faces found before 1.9.0 the sharpness of their thumbnail and their relative size in the photo (see [Face Quality](./how-face-recognition-works.md#face-quality)), across every user's library. It runs by itself once after the update and shows its progress on the [Finish the upgrade card](../installation/upgrading.md#finish-the-upgrade); face scans do not wait for it. The sharpness comes from each face's thumbnail and the relative size from its box on the photo's big thumbnail, so it needs no face service and changes no file. A face that already has both is skipped. A face without a thumbnail gets only its relative size, and a face from a later frame of a video only its sharpness. A face whose thumbnail or photo cannot be read, or whose photo is rotated or edited meanwhile, is left as it is; the job ends with how many faces it measured and how many it left. The detector's confidence cannot be measured this way; [Re-scan faces](./face-recognition.md#re-scan-faces) gives it to the faces it finds again.

An admin can run the same from the command line, for every user's faces or one user's with `--user`, for example to try the faces left again. It ends with how many faces it measured and how many it could not:

```bash
docker compose exec backend python manage.py measure_faces
docker compose exec backend python manage.py measure_faces --user anna
```

### Export Movie {#export-movie}

<Since version="1.10.0" /> Started with **Make movie** in the [movie editor](./editing-videos.md#make-the-video). Makes the movie's video and adds it to your library. It goes on when you close the page. A cancel stops it and leaves nothing behind; the movie itself stays. If a restart cuts it short, it starts again by itself.

## Where to get information about previous run jobs {#where-to-get-information-about-previous-run-jobs}

When you are logged in as an admin, click on the profile picture in the top right corner and then navigate to **Admin area**. You should see the jobs at the bottom of the page in a table called **Worker logs**.

Click a row in the **Worker logs** table to open that job's detail page. It shows the job's ID and status, when it was queued, started and finished, how long it ran, who started it, and the current progress step. If the job failed, an **Error details** section shows the captured error message and the full result data. The page has the same **Cancel** (while the job is unfinished) as its row, and a **Remove** button, which the row offers as **Remove entry** in its **⋮** menu, with the same confirmation; after **Remove** it goes back to the list. <Since version="1.9.0" /> The page has one **Back** link above the title. On a phone, the **Cancel** of an unfinished job sits above the row's **⋮**, so both stay on the screen.

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Scan Photos](#scan-photos): A file that was moved or deleted while the scan read it saved an error report.
- [Find more photos of the people you named](#train-faces): This job was called **Train Faces**; the Django admin still calls it that.
- [Download Models](#download-models): Picking another model while the job was already on its last downloads could leave it out until the next scan.
- [Download Models](#download-models): The scan itself waited for the models.
- [Download Models](#download-models): A download that was cut short stayed in the list as running for a day, and a model picked meanwhile was not downloaded.
- [Download Selected Photos](#download-selected-photos): A download that left photos out was reported as completed.
- [Repair File Variants](#repair-file-variants): A photo you had rated, tagged or put in an album was merged into the other file all the same, and what you had given it was lost.
- [Check File Contents](#check-file-contents): Photos whose file had been replaced kept the date, the place and the size of the old picture.

**Up to 1.5.0**

- [Generate Face Embeddings](#generate-face-embeddings): Each run asked again for the face regions that cannot be encoded and counted every one as a failed item, so a library with many of them showed the job as failed, and the job list did not say why.
- [Repair Turned Faces](#repair-turned-faces): LibrePhotos put a face from the file of a turned photo a quarter turn away from the face: it never got an encoding, and **Scan faces** found the face again as a second face without a name.

**Up to 1.4.0**

- [Calculate Clip Embeddings](#calculate-clip-embeddings): Uploaded photos only appeared in semantic search after the next scan or restart. The first start after the upgrade adds them once for every user with photos.
- [Find Things](#find-things): This job was called **Generate Tags**.
- [Find Similar Faces](#find-similar-faces): Faces of uploaded photos stayed among the unknown faces until you trained by hand.
- [Import Uploads](#import-uploads): Uploads showed no job at all.
- [Extract Text (OCR)](#extract-text-ocr): This job never ran by itself.
- [Remove duplicate faces](#remove-duplicate-faces): Only the **Deduplicate faces** action on selected photos in the Django admin did this.

**Up to 1.3.0**

- [Scan Photos](#scan-photos): Any finished scan counted as the reference for the next one, including cancelled ones and **Detect stacks** runs, and a file edited while the last scan ran could be skipped. The first normal scan after the upgrade therefore checks every file once.
- [Regenerate Event Titles](#regenerate-event-titles): Titles were always English.
- [Find Things](#find-things): A normal scan only covered photos added since the last run, so photos a cancelled run left behind stayed without things until a full scan.
- [Scan Faces](#scan-faces): A face recognition error counted as "no faces in this photo", the job reported no error, and only **Rescan faces** found those faces later. If the face recognition service had trouble while your library was scanned, run **Rescan faces** once after updating.
- [Detect Stacks](#detect-stacks): This job was listed as **Scan photos**.
- [Remove Photo Details from Thumbnails](#remove-photo-details-from-thumbnails): This was only the `strip_thumbnail_metadata` command.
- [Where to get information about previous run jobs](#where-to-get-information-about-previous-run-jobs): The detail page of a job had neither **Cancel** nor **Remove**.
