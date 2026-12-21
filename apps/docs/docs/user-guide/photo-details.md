---
title: "Photo details"
description: "See and change the date, place, people, caption and tags of a photo, and open the page every photo has."
---

The sidebar of the [photo viewer](photo-viewer.md) shows what LibrePhotos knows about the photo, and lets you change it.

<Screenshot id="lightbox" />

<Since version="1.4.0" /> While you edit the date, the caption, the tags or the location, a dimmed line under the editor says where the change is kept: **Saved in LibrePhotos only**, or **Saved in LibrePhotos and written to the sidecar file** (or **to the photo file**). It follows your [Write edits to files](./settings/index.md#metadata-options) setting, which its **Settings** link opens. All four are written to files.

## Unsaved changes {#unsaved-changes}

<Since version="1.4.0" /> An edit is kept only once you save it: the check (✓) of the date and caption editors, or **Save** in the location picker. Tags are saved at once and never ask. While the date or caption you typed differs from what is saved, an orange **Unsaved** mark sits next to that editor's title. With such an edit, or a spot picked in the location picker and not saved yet, stepping to another photo (with the arrows, the arrow keys or a swipe), picking a stack or similar photo, closing the viewer, or going **Back** then asks **Discard unsaved changes?** first: **Keep editing** leaves you where you were with your text intact, **Discard** drops the edit and goes on. An editor you opened but did not change never asks. On the [photo page](#photo-page), leaving with an unsaved edit asks **Leave without saving?**, and reloading or closing the tab asks through the browser's own dialog in both places.

<Since version="1.8.0" /> When the caption changes somewhere else while you edit it, in another tab, another device, or by a caption job, the editor keeps what you typed and says **The caption was changed somewhere else while you edited it.** Click **Use that caption** to replace your text with it, or save yours to keep yours. An editor you opened but did not change shows the new caption straight away.

## Timestamp {#timestamp}

Shows when the photo was taken. You can click the edit button to modify the date and time if needed. <Since version="1.7.0" /> The editor has a **Day** and a **Time** field (with seconds), which use your browser's own date and time controls, so they follow your browser's language and date format; Firefox on a computer offers no clock for the time, so type it there. **Save** stays greyed out while the time field is empty or incomplete, and the editor stays open until the date is saved; if the save fails, LibrePhotos says so and your input is kept. After a save, an **Undo timestamp modification** button next to the date puts the previous date back.

<Since version="1.4.0" /> A date you set this way wins over the [date rules](./settings/date-rules.md) and is marked **Set by you**. To drop it, edit the date and click **Remove timestamp**: the date rules decide the photo's date again, so it keeps a date read from its file if it has one.

## Changing the date of many photos {#changing-the-date-of-many-photos}

<Since version="1.4.0" /> A camera with a wrong clock, or one left on summer time, puts a whole trip off by the same amount. To fix it, select the photos in the grid (or **Select all**), open the selection actions menu (⋮) and choose **Edit info → Change date and time…**. The dialog has three tabs:

- **Shift** moves every selected photo by the same amount, so their order and the time between them stay the same. Pick **Earlier** or **Later** and enter the days, hours, minutes and seconds, or click **1 h earlier** or **1 h later**. A line spells out the shift ("1 hour, 30 minutes earlier"), and a table shows the oldest and newest selected photo now and after the shift. **Shift** stays greyed out until the amount is more than zero. Photos without a date are left alone; the dialog says how many.
- **Set** gives every selected photo the same date and time, picked with the same day and time fields as the [Timestamp](#timestamp) editor. Use it for scans and photos without a date. The photos then share one time, so their order on the timeline is lost.
- <Since version="1.7.0" /> **Convert** moves every selected photo's date from one time zone to another, for a camera left on home time on a trip. Pick the **From time zone** the dates are in (it starts on your default time zone from the [settings](./settings/index.md#metadata-options)) and the **To time zone** to give them. The same preview table shows the oldest and newest photo now and after the conversion, to the minute, with "—" until both zones are picked; the move can differ between photos when the zones' offsets differ between their dates, which a plain shift cannot express. A time that happens twice when the clocks go back is read as standard time. **Convert** stays greyed out until two different zones are picked, and photos without a date are left alone. The converted photos keep the To zone's UTC offset, so a photo whose recorded offset is not the From zone's (because the camera said so, or because you converted it already) is left alone too: converting the same photos again changes nothing.

When you save, a message says how many photos got their new date, how many a shift or conversion skipped because they have no date, and how many a conversion skipped because they are already in another time zone. The new dates count as set by you: they win over the [date rules](./settings/date-rules.md), a rescan keeps them, and **Remove timestamp** in a photo's [Timestamp](#timestamp) editor hands that photo back to the rules. With [Write edits to files](./settings/index.md#metadata-options) on, LibrePhotos writes them to the photos' files or sidecars in the background, as `XMP:DateCreated`; a converted date carries its new UTC offset there (`2025:10:09 21:14:02+09:00`), so a rescan reads it in the To zone while the camera's own `EXIF:DateTimeOriginal` and `EXIF:OffsetTimeOriginal` stay as they were.

## Showing a photo's file in its folder {#show-in-folder}

<Since version="1.8.0" /> When LibrePhotos runs as the [Windows](../installation/windows-standalone.md) or [Mac](../installation/macos.md) program, or <Since version="1.9.0" /> on [Linux](../installation/linux.md), you can go from a photo straight to its file: choose **Show in File Explorer** on Windows, **Show in Finder** on a Mac, or **Show in folder** on Linux. The folder opens with the file selected, so you can copy it, send it or open it with another program. You find it

- in the ⋮ of the open photo,
- in the photo's info panel, under the file name, and on its [photo page](#photo-page), under the folder,
- in the ⋮ of the grid, under **Files**, when exactly one photo is selected.

Good to know:

- It is only there in a browser on the computer LibrePhotos runs on, and only for your own photos. A phone, another computer, a shared page and LibrePhotos in Docker do not have it. Use **Download** there.
- A photo you [edited](./editing-photos.md) shows its original. The edit is not a file of its own; save it with **Download edited**.
- When a photo has several files in that folder, such as a RAW next to its JPEG, they are all selected.
- It also works for a photo in the trash: its file stays in its folder until the trash is emptied.
- When the photo is on a drive that is not connected, LibrePhotos says so. Plug the drive in and try again (see [The drive with your photos is not connected](photo-viewer.md#drive-not-connected)). When another drive is there in its place, even one with a file of the same name, LibrePhotos says *This looks like another drive, not the one with your photos.*
- When the file is not where it was and you moved it to another folder of your library, scan your photos. LibrePhotos then finds it again.
- When LibrePhotos may not read the folder, it says so, and on a Mac where to allow it.
- A photo from your [Nextcloud](./library.md#nextcloud-integration) shows the copy LibrePhotos downloaded.

Nothing in the folder is changed, and the file is not opened.

## File & Camera Info {#file--camera-info}

Near the top of the sidebar, LibrePhotos shows a summary of the current file: the filename (a link that opens the original file in a new tab), the image dimensions, megapixels and file size (for a video: its dimensions, duration, codec and size), and, when the photo has more than one file, the **+N formats** toggle described under [File Variants](#file-variants) below.

When the photo carries camera EXIF, two rows follow, as on a camera's own info screen:

- **Camera**: the camera's make and model, with the shutter speed, the ISO and the exposure bias (`1/250 · ISO 200 · +0.7 EV`).
- **Lens**: the lens, with the aperture and the focal length, plus its 35 mm equivalent when that differs (`ƒ/5.6 · 23 mm (35 mm equiv.)`).

A row the photo has nothing for is left out; without a lens name, the aperture and focal length join the camera row. Numbers follow your interface language, so German shows `ƒ/5,6` and `8,4 MB`. A shutter speed of a quarter second or longer is given in seconds (`2.5 s`).

**Show more** reveals the rest, with labels: whether the flash fired, the white balance, the metering mode, the subject distance and the digital zoom, then the folder of the file and any duplicate file copies. The button is not shown when there is nothing more. For the full list of EXIF fields, see [EXIF Data](./exif-data.md).

## File Variants {#file-variants}

If a photo has multiple file variants (e.g., RAW+JPEG pairs, Live Photos with embedded video, or edited copies), the file info row shows a **+N formats** toggle that lists them with type badges (JPG, RAW, VIDEO, META). A download from the grid always includes every one of its file variants, in a ZIP file. There is no separate option for that (see [Downloading photos](photo-viewer.md#downloading-photos)). The download dialog's only checkbox, **"Include all photos from stacks"**, controls whether the other photos from the same *stack* (bursts, brackets, manual stacks) are added as well. A RAW badge overlay is shown on photos that have RAW file variants.

For more details on how file variants and stacks work, see [Stacks & File Variants](./stacks-and-file-variants.md).

## Category {#category}

<Since version="1.3.0" />

LibrePhotos detects screenshots while scanning and documents (receipts, letters, forms) from their text, and the **Classify media categories** job (listed on the Jobs page) re-runs both over the library. The category is the badge at the end of the filename row in [File & Camera Info](#file--camera-info). When it is wrong, click the badge and pick **Photo**, **Screenshot** or **Document**. The menu also says whether the category was **Detected automatically** or **Set by you**, and where the item appears with your [timeline switches](viewing-photos.md#filtering-the-timeline). A notification with **Undo** confirms the change, also when you closed the viewer or went on to another photo meanwhile; undoing a correction of a detected category hands the item back to the detectors. Videos get the badge only when they were wrongly flagged, and can only be set back to **Photo**.

A category you set is kept: rescanning the library or running Classify media categories again never overwrites it. The control is shown on your own photos only.

To fix many items at once, select them in the grid, open the selection actions menu (⋮) and choose **Mark as**, then **Photo**, **Screenshot** or **Document**.

## Location {#location}

Displays the location where the photo was taken (if GPS data is available). An interactive map shows where the shot was made — you can pan and zoom it with the on-map navigation controls, and clicking the marker opens a small popup with the photo's thumbnail. To set or correct a location, click the pencil icon next to the place name to open the **Pick location** dialog. (The pencil is hidden on publicly shared photos.)

<Since version="1.4.0" /> On your own photos, the coordinates are shown under the place name (`37.08990, -8.41280`), with a button that copies them in that form for a map or a search box, and the altitude when the photo has one (`31 m above sea level`). The copy button needs HTTPS, like copying an image. People you share a photo with, and visitors of a public album, never see this line.

## People {#people}

Shows faces detected in the photo. You can:

- Click on a face to view all photos of that person
- Edit the person's name by clicking the edit button
- Mark a face as "Not this person" if incorrectly identified

## Caption {#caption}

The AI-generated or manually entered caption for the photo. You can:

- View the things OpenCLIP detected, displayed as green badges under **Things**; click one to search for it
- Edit the caption manually — type `#` to get autocomplete suggestions for thing album tags
- Generate a new AI caption using the suggestion button
- Use the **AI suggestion button** to quickly fill in a machine-generated caption

## Tags {#tags}

Your own tags for the photo. This section always appears in the sidebar when you are signed in. <Since version="1.10.0" /> There is no editor to open and nothing to save: type in **Add tag** and press Enter, or pick a suggestion, and the tag is added at once; existing tags are suggested, the ones beginning with what you typed first, and a nested tag shows its path before its name. Enter takes the highlighted suggestion; a new name comes from the **Create “…”** row. The **×** on a tag removes it at once; you can reach it with Tab. A tag being saved looks faded; if the server refuses a change, the tag goes back to how it was and a message says so. Escape clears what you typed; in an empty field it closes the viewer. The list opens when you type, click the field or press the Down arrow, and Escape closes it first; a tag the photo has shows with a check, and pasted text waits for Enter. Click a tag's name to open that tag's page.

Tags also come from the photo file: a scan turns each keyword stored in it (XMP `Subject`, IPTC `Keywords`, the `PersonInImage` names and the last level of each `HierarchicalSubject` keyword, including `.xmp` sidecars) into a tag. <Since version="1.10.0" /> A new hierarchical keyword is nested along its path; see [Tags inside tags](./tags.md#nested-tags). Those tags carry a small file icon, and hovering or focusing one says **From the file's keywords**. You edit them like any other tag. With [Write edits to files](./settings/index.md#metadata-options) set to **Off**, removing one here does not change the file, so a rescan adds it back, and a line under **Add tag** says so while you use it. With a sidecar or the media file chosen, your tag changes are written to the file's keywords (see [EXIF Data](./exif-data.md#what-librephotos-writes)). <Since version="1.4.0" /> A removed tag stays removed.

These are not the same as the **Things** list under the caption: those come from OpenCLIP and are not editable here.

To tag many photos in one go, select them in the grid and press **`t`** instead — see [Tagging photos](./tags.md).

<Since version="1.8.0" /> A change touches only the tag you added or removed.

Tags are not shown on public or shared album pages.

## Albums {#albums}

Shows which user albums contain this photo. Each album is displayed with:

- **Cover photo thumbnail** - A preview of the album's cover
- **Album title** - Click to navigate directly to that album
- **Photo count** - Number of photos in the album

This makes it easy to see the context of a photo and quickly jump to related albums without leaving the photo viewer.

## Similar Photos {#similar-photos}

Displays photos that are visually similar to the current one. This is useful for:

- Finding duplicates
- Discovering related photos from the same event
- Browsing photos with similar content

Click on any similar photo to view it directly. To list all the photos like it, best match first, use **Find similar photos** in the ⋮ (see [Find similar photos](./search.md#find-similar-photos)).

## Photo Page {#photo-page}

Every photo also has a page of its own at `/photo/<id>`. You get there from a link to the photo, by `Ctrl` + clicking (`⌘` + click on macOS) a photo in a grid, and from a similar photo in the details.

The photo or video is shown as large as the window allows on a neutral background, with **Back** above it (to where you came from, or to the timeline when you opened a link) and **Open in viewer** below it. Open in viewer shows the photo in the [lightbox](photo-viewer.md), for zoom, fullscreen, the slideshow and the keyboard shortcuts. When [text recognition](./text-recognition.md) found text in one of your photos, a **Select text in photo** button lays it over the photo there too. <Since version="1.5.0" /> A [photo sphere](photo-viewer.md#photo-spheres) has a **360° view** button there as well, which shows it as a sphere on the page; opening the viewer shows it flat again.

Beside the photo (below it on a phone), the page title is the date the photo was taken, with the time and the place under it. On your own photos the pencil next to the date opens the date editor described under [Timestamp](#timestamp).

Under the title, labelled buttons hold the photo's actions:

- **Favorite**: mark the photo as a favorite, or remove the mark. The button is yellow while it is one. In stars mode it is a wider **Rating** tile with five stars instead, which work as in the photo viewer (see [Rating photos with stars](viewing-photos.md#rating-photos-with-stars)).
- **Share**: create a revocable link to this photo, as **Share link** in the lightbox does (see [Revocable Photo Links](./public-links.md#revocable-photo-links)). The button is green while the photo has a live link.
- **Album**: add the photo to one of your albums, or to a new one.
- <Since version="1.7.0" /> **Edit**: open the [photo editor](./editing-photos.md) on this photo. Still photos only.
- **Download**: download the original file. When the photo has more than one file (a RAW next to its JPEG, the video of a Live Photo), it opens a list to pick the file from. <Since version="1.7.0" /> On a photo you [edited](./editing-photos.md#downloads-and-sharing), it always opens the list, with **Download edited** and **Download original** first.
- **More**: **Copy image** (still photos, HTTPS only), **Rotate 90° counter-clockwise** and **Rotate 90° clockwise** (still photos), **Hide photo** / **Show photo**, **Archive photo** / **Unarchive photo**, **Open in viewer**, and **Move to trash** / **Restore from trash**.

A photo in the trash, hidden or archived says so above these buttons, with a button to restore it, show it again or unarchive it.

Then each subject has a card, with the same editors as the [details sidebar](photo-details.md):

- **People**: the faces in the photo. Hovering one marks it on the photo; you can name a face, confirm a suggested name, mark it as not this person, delete it, or mark a face the scan missed with the button at the top of the card.
- **Caption**: your caption, with the **Things** found in the photo under it.
- **Tags**: your tags, marked when they came from the file's keywords.
- **Place**: the address and a map; the pencil opens **Pick location**.
- **Place**'s coordinates line, with the copy button and the altitude, is the same as in the [Location](#location) section.
- **Camera**: the camera and lens, with aperture, shutter speed, focal length (and its 35 mm equivalent) and ISO, the exposure bias, and the same **Show more** list as the sidebar.
- **File**: the file name (it opens the original), its dimensions, megapixels and size (a video's duration and codec), the [Category](#category) badge, the photo's other formats with a download button each, the folder it is in below your library folder, copies of the file and its stack.
- **Albums** and **Similar photos**, when there are any.

Details a photo does not have yet are not listed as empty cards: they are buttons in one **Add details** card (**Add a caption**, **Add tags**, **Add a place**, **Mark a face**). Each opens its editor straight away.

On a photo someone shared with you, the page shows the photo, its date and the name of its place, **Open in viewer** and **Copy image**, and says who shared it. Everything else stays with the owner, as in the lightbox.

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.9.0**

- [Tags](#tags): The pencil opened an editor; the check saved its tags and the X dropped them, and unsaved tags asked before you left the photo.

**Up to 1.7.0**

- [Unsaved changes](#unsaved-changes): A caption that changed elsewhere replaced what you were typing without a word.
- [Tags](#tags): A tag that a scan or another device added while the editor was open was removed again by the save.

**Up to 1.6.0**

- [Timestamp](#timestamp): The date editor showed its own calendar.

**Up to 1.3.0**

- [File & Camera Info](#file--camera-info): The camera and lens shared one line, without the exposure bias, the megapixels, the flash, white balance or metering mode.
- [Tags](#tags): The file's keywords showed in a separate **Keywords** section below the tags.
- [Photo Page](#photo-page): The page was titled with the file name and its full folder path and had no actions.
