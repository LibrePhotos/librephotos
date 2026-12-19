---
title: "Photo viewer"
description: "Look at one photo or video in full size: the toolbar, zooming, rotating, downloading, the slideshow, 360° photos and playing videos."
---

When you click on any photo in LibrePhotos, it opens in the photo viewer (also known as the lightbox). This provides a full-screen view of your photo with navigation controls and a [details sidebar](photo-details.md). All keys are under [Keyboard shortcuts](keyboard-shortcuts.md). The photo sits on a plain black background in light and dark mode, so nothing of the page behind it changes how its colours and exposure look.

## Navigation {#navigation}

- **Arrow keys** or **swipe** to navigate between photos
- **Thumbnail bar** at the bottom shows nearby photos for quick navigation
- **Close button** (X) or press **Escape** to return to the gallery

<Since version="1.7.0" /> Touch and mouse gestures in the viewer:

- **Swipe** sideways: the next or previous photo follows your finger and slides in. A short, quick flick is enough; a short, slow drag slides back. At the first or last photo the photo only gives a little.
- **Pinch** zooms around the point between your fingers.
- **Double-tap** or **double-click** zooms to 2× around that point, and back.
- **Mouse wheel** or a trackpad pinch zooms around the pointer.
- While zoomed in, **drag** to move around the photo. It stops at the photo's edges.

## Linking to a photo {#photo-link}

<Since version="1.4.0" /> The open photo is part of the page's address, as `?photo=<id>` (for example `/favorites?photo=<id>` or `/album/user/12?photo=<id>`). That gives you:

- **Back** in the browser, or the back gesture on a phone, closes the photo and leaves the grid where it was, scrolled to the photo you looked at last. Stepping to the next or previous photo does not add a step to the history, so one Back always closes the viewer.
- <Since version="1.8.0" /> While you step quickly, for example with an arrow key held down, the address follows once you stop, about a third of a second later.
- **Reload** reopens the same photo.
- **A link to this photo in this view**: copy the address while the photo is open. Whoever opens it sees the same page with that photo open, and can step through the rest of the list from there. A photo the list does not hold (on a page of the timeline that has not loaded yet, or hidden by a filter) opens on its own, without previous and next. A photo the person may not see, or that no longer exists, leaves the grid as it is.

On a [public album](./public-links.md#the-public-album-experience) the same works for visitors, as long as the photo is in the album. The [photo page](photo-details.md#photo-page) at `/photo/<id>` is a separate page for one photo, without the list around it.

## Toolbar {#toolbar}

The toolbar at the top starts with the back arrow (**Close**), which returns to the gallery, followed by the photo's date and place. On the right, from left to right:

- **360° view** - <Since version="1.5.0" /> Look around in a [360° photo sphere](#photo-spheres) instead of seeing it flat. Shown only for photo spheres.
- **Select text in photo** - Lay the recognised text over the photo so you can select and copy it. Shown only on your own photos where [text recognition](./text-recognition.md) found text.
- **Share link** (share icon) - Create a revocable link to this one photo and show it with a copy button, plus **Replace link** and **Revoke**. The icon is green while the photo has a live link. This does not make the photo public; see [Revocable Photo Links](./public-links.md#revocable-photo-links). <Since version="1.9.0" /> While LibrePhotos [opens only on your computer](./sharing.md#when-sharing-shows), **Download photo** is here instead.
- **Edit** - <Since version="1.7.0" /> Open the [photo editor](./editing-photos.md) to crop, straighten and adjust the photo. Your own still photos only. The button is highlighted on a photo you edited.
- **Trim** (scissors) - <Since version="1.10.0" /> On your own videos, open the [trim editor](./editing-videos.md#trim-a-video) to cut the start and end off. The button is highlighted on a trimmed video.
- **Favorite** (star icon) - Mark the photo as a favorite, or remove the mark. In stars mode this is a row of five stars instead (see [Rating photos with stars](viewing-photos.md#rating-photos-with-stars)).
- **Show info panel** / **Hide info panel** - Show or hide the photo details sidebar.
- **Delete photo** (trash icon) - Move the photo to trash. On a photo in the trash it is **Restore photo**.
- **More actions** (⋮) - A menu with the rest:
  - **Download** - <Since version="1.8.0" /> Save the photo's file to your computer, under its own name. Your own photos only. See [Downloading photos](#downloading-photos).
  - **Show in File Explorer** (Windows) / **Show in Finder** (Mac) - <Since version="1.8.0" /> Open the folder with the photo's file, with the file selected. See [Showing a photo's file in its folder](photo-details.md#show-in-folder).
  - **Zoom in** / **Zoom out** - Magnify the image. Still photos only, not videos. See [Zooming into the original](#zooming-into-the-original).
  - **Slideshow** / **Stop slideshow** - Start or stop an automatic slideshow. While it runs, the toolbar shows its controls, with a dropdown to choose the interval (3, 5, 10, 15 or 30 seconds). Photos are shown for that long, videos and Live Photos to their end, and it stops after the last one. <Since version="1.8.0" /> A photo's time starts when it is on screen (after 15 seconds at the latest), a long timeline goes on while its next photos are loading, and a video that the browser does not start by itself, as browsers do for a page opened from a link, is shown for as long as a photo unless you press play. Opening the photo editor ends the slideshow. <Since version="1.9.0" /> The bottom-left corner shows the people on the photo who have a [birth date](./albums.md#birth-date-and-age), with their age on that photo ("Emma · Age 3"); only you see it.
  - **Wall display** - <Since version="1.7.0" /> Settings for a screen that runs the slideshow for a long time, like a wall display or a tablet. They apply only while the slideshow plays, and they are saved in the browser, so every display keeps its own:
    - **Keep the screen awake** (on by default) - Keeps the screen on while the slideshow plays, also during sleep hours, so it can wake on time.
    - **Sleep on a schedule** (off by default) - Between **Sleep from** and **Wake at** the screen goes black and the slideshow pauses, so no photos load and no video plays during the night. A window that runs past midnight, like 23:00 to 07:00, works. When the two times are the same, the screen does not sleep, and an orange note under the times says so. While it sleeps, moving the mouse or touching the screen shows *Sleeping until 7:00 AM · Click or tap to wake* for a few seconds, then the screen is black again. To wake it early, tap or click the black screen, or press `s`: that stops the slideshow.
    - **Burn-in protection** (off by default) - Drift the photo and the toolbar a few pixels every two minutes, so static parts of an OLED or plasma screen do not burn in.
    - **Show a QR code** (off by default) - <Since version="1.8.0" /> Show a small QR code in the bottom-right corner while the slideshow plays. Scanning it with a phone opens the photo on the phone, and the code changes with each photo. On a public or shared page the code uses that page's link (the public album link where there is one); on your own pages it opens the photo's page. Whoever scans it needs permission to open the link. The code is hidden while the screen sleeps.
    - **Hide the cursor** (off by default) - Hide the pointer after three seconds without movement. Moving the mouse shows it again. Offered only on a device with a mouse or trackpad.
  - **Copy to clipboard** - Copy the photo as an image to your clipboard, ready to paste into a chat, a document or an email. It copies the display-size version the viewer shows; use **Download** for the original file. It is offered for still photos, and only when LibrePhotos is served over HTTPS, because browsers allow clipboard access on secure pages only.
  - **Fullscreen** / **Exit fullscreen** - Enter or leave fullscreen mode for distraction-free viewing.
  - **Find similar photos** - <Since version="1.7.0" /> Search your library for photos like this one (see [Find similar photos](./search.md#find-similar-photos)). Shown on your own photos.
  - **New movie** - <Since version="1.10.0" /> Start a [movie](./editing-videos.md#make-a-movie) with this photo or video. Your own photos only.
  - **Hide photo** / **Unhide photo** - Hide the photo everywhere but the Hidden page, or unhide it.
  - **Archive photo** / **Unarchive photo** - Take the photo off the timeline and Memories, or put it back (see [Archive](viewing-photos.md#archive)).
  - **Rotate 90° counter-clockwise** / **Rotate 90° clockwise** - Rotate the photo 90° in either direction (see [Rotating Photos](#rotating-photos)).
  - **Rescan file** and **Detect faces again**, under **Files** (see [Library Management](./library.md) and [Face recognition](./face-recognition.md#detect-faces-again-in-some-photos-or-a-folder)).

Each item in the menu shows its keyboard shortcut (see [Keyboard Shortcuts](keyboard-shortcuts.md)). On a phone, **Share link**, the info panel button and **Delete photo** sit in a bar at the bottom of the screen instead of the top.

The share link, favorite, delete, hide, archive and rotate controls are only shown when you are signed in. On a public or shared album page the toolbar shows just the zoom, slideshow, wall display, copy and fullscreen items in the ⋮, the info panel button and the back arrow.

To share photos with other users, select them in the grid and choose **Sharing** from the ⋮ (**Photo actions**) there.

To put a single photo on the clipboard, open it and press the **Copy to clipboard** button or `Ctrl` + `c` (`⌘` + `c` on macOS). The browser's own right-click menu on the picture offers **Copy image** as well.

## Downloading photos {#downloading-photos}

A download is the way to give a photo to someone: save it, then send it, for example by email.

- **One photo, open**: choose **Download** in the ⋮. You get the photo's main file, unchanged: the same file LibrePhotos shows, with its own name. On a photo you [edited](./editing-photos.md#downloads-and-sharing), the ⋮ has **Download edited** and **Download original** instead. The [photo page](photo-details.md#photo-page) has the same **Download**. The original still has everything the camera wrote into it, also the place where the photo was taken.
- **From a selection**: select photos in the grid and choose **Download** in the ⋮ there. The dialog can also include the other photos from each selected photo's stack.
  - One photo with one file comes as that file.
  - One photo with several files (a RAW next to its JPEG, the video of a Live Photo, an XMP sidecar) comes as a ZIP file with all of them.
  - More than one photo always comes as a ZIP file.

<Since version="1.8.0" /> LibrePhotos tells you when a file is missing, for example because the drive with your photos is not connected. When some files are missing, it says how many files the ZIP file has: *The ZIP file has 18 of 20 files.* When none can be found, nothing is downloaded, and it asks whether the drive is connected. The job list names the files.

## Zooming into the original {#zooming-into-the-original}

<Since version="1.5.0" /> The viewer shows a display-size version of each photo, 1080 pixels high by default. When you zoom in (**Zoom in** in the viewer's ⋮, a double-click, `z` or a pinch), it loads the original file in the background and switches to it once it is there, so the details stay sharp.

<Since version="1.8.0" /> While you are zoomed in, a bar at the bottom of the photo shows the zoom, such as **200%**, with **Zoom out** (−) and **Zoom in** (+) on either side. They step through 150, 200, 300 and 400 %, and **Zoom out** from 150 % shows the whole photo again. Next to the zoom, the bar says what you are looking at:

- **Loading original** while the file is on its way, with a light running along the bar's lower edge. The display-size version stays on screen until then.
- **Original · 6000 × 4000** with a check mark once the original is shown, which shrinks to **Original** after two seconds. The viewer keeps the original until you move to another photo.
- **Preview** when the browser cannot show the original: RAW, HEIC, TIFF and JPEG XL files, and photos you turned with the rotate buttons (the file itself is not turned). The **ⓘ** button next to it says why and has **Download the original**.
- **The original did not load** with **Try again** when loading it failed.
- <Since version="1.8.0" /> **The original did not load** with **ⓘ** and **Try again** when the photo is on an external drive that is not plugged in: **ⓘ** says *The drive with this photo is not connected*. Plug it in and click **Try again**.

<Since version="1.7.0" /> On a photo you [edited](./editing-photos.md), zooming in loads the edited picture at full size, and the bar says so: **Loading the edited photo**, then **Edited · 3000 × 2000**, which shrinks to **Edited**. While the server is still making it, the bar says **Preview**, and **ⓘ** says *The edited photo is still being prepared at full size*, without **Download the original**: the original file is **Download original** in the viewer's ⋮.

Photos no bigger than the display-size version need nothing more, and animated GIFs always show the original. The original loads only when you are signed in and may download it anyway: your own photos and photos shared with you. Visitors of a [public album](./public-links.md#the-public-album-experience) or a public photo link keep the display-size version.

## 360° photo spheres {#photo-spheres}

<Since version="1.5.0" /> A photo sphere is a 360° panorama: a phone's Photo Sphere or Panorama 360 mode, a 360° camera (Ricoh Theta, Insta360, GoPro Max) or a stitching program saves it as one picture twice as wide as tall. LibrePhotos marks one in the grid with a **360°** badge in the lower right corner of its tile, and the viewer shows it flat, like any photo, until you ask for the 360° view:

- Press the **360° view** button in the toolbar, or `v`. The photo becomes a sphere you are standing in: drag (or swipe) to look around, pinch or scroll to zoom. With the keyboard, the arrow keys look around and `+` and `-` zoom, so while the view is on, the arrow keys do not step to the next photo: use the arrows on the sides or the thumbnail bar, or leave the view first.
- The bar at the bottom of the sphere has **Zoom out**, **Zoom in** and **Face forward**, which turns back to the direction the photo was taken facing.
- Press **360° view** again, `v` or `Escape` to see the photo flat again. The next photo always opens flat.

The view loads the original file, so the sphere stays sharp when you zoom in; this can take a moment for a large panorama. It loads only when you turn the view on, so stepping through photo spheres costs no more than stepping through other photos. Where the [original is not offered](#zooming-into-the-original) (visitors of a public album, a HEIC file, a photo you turned with the rotate buttons), the view uses the display-size version, which looks softer. The view does not turn by itself, and with **Reduce motion** set in your system it also stops at once when you let go.

The 360° view needs WebGL. In a browser without it, the button stays visible, greyed out, and says so when you point at it or focus it. If a photo cannot be shown as a sphere, the viewer goes back to the flat photo and says so.

**Which photos are photo spheres**: the scan reads the panorama information Google's Photo Sphere format puts in the file (`GPano:ProjectionType` is `equirectangular`; see [what LibrePhotos reads](./exif-data.md#what-librephotos-reads)). Phones, 360° cameras and most stitching programs write it. A photo without it counts as a sphere when it is exactly twice as wide as tall and at least 6000 pixels wide, which is what a stitched sphere without that information looks like; narrower ones are left flat, since some phones take photos twice as wide as tall. Flat panoramas (`cylindrical`) and 360° videos are not shown in the viewer.

Photo spheres you added before 1.5.0 are found when they are scanned again: run a **Rescan** once after updating (on the [Library page](./library.md#library-actions), in the dropdown next to **Scan**).

## Rotating Photos {#rotating-photos}

**Rotate 90° counter-clockwise** and **Rotate 90° clockwise** in the viewer's ⋮ (**More actions**) let you reorient a photo in 90° steps — useful for images that were captured at the wrong angle or whose EXIF Orientation tag is missing or incorrect.

Rotation in LibrePhotos is **non-destructive**:

- The original image file on disk is **not modified**. Instead, the rotation is recorded as an EXIF Orientation override stored in the database, and the thumbnails are regenerated so the new orientation is visible everywhere in the UI.
- Each rotation composes on top of the previous one, so rotating clockwise twice produces a 180° rotation and four times returns the photo to its original orientation.
- The change applies to the photo for every viewer, not just your own session.
- Rotation is only available for still images. Videos cannot be rotated from the lightbox.
- <Since version="1.7.0" /> On a photo you [edited](./editing-photos.md), the rotation turns the edit, crop included, and is added to the edit's history.
- <Since version="1.8.0" /> A photo turned on another device or in another tab since you opened it is not turned again from the older view: the viewer says the rotation failed and shows the photo as it is now. If another device turns the photo while the server is still making the picture of your turn, the viewer waits for that picture and then shows it.
- <Since version="1.8.0" /> Quick clicks add up, and the viewer keeps showing the photo turned when you step to another one and back.

Your **Write edits to files** setting (Settings → Photos → Advanced) controls whether the rotation also reaches the filesystem. This is a three-way choice, not an on/off toggle:

- **Off**, the default: only the LibrePhotos database and thumbnails are updated, and the file on disk stays byte-for-byte identical.
- **Save to sidecar**: the original stays untouched and the new orientation is written to the photo's XMP sidecar as `XMP-tiff:Orientation`, for every image format. Apps that take the orientation from a sidecar, such as digiKam, show the photo turned the same way (darktable ignores it). The value is relative to the image as stored in the file: for a HEIC or AVIF photo it starts from the file's own rotation (its `irot` and `imir`), not from its EXIF Orientation, which can disagree.
- **Save to media file**: for JPEG, PNG, TIFF and WebP files, LibrePhotos writes the new EXIF Orientation into the original, so every viewer shows the rotation. HEIC, AVIF, RAW and the other formats are not rewritten: their viewers ignore that tag, so the rotation stays in LibrePhotos.

## Seeking in Videos {#seeking-in-videos}

`Space` starts and pauses a video. Holding `Shift` with the arrow keys jumps ten seconds back or forward, and holding `Ctrl` instead jumps a full minute — the same split VLC makes between a short and a long jump. The plain arrow keys keep moving between photos even while a video is playing, so skipping through a clip never costs you your place in the album. Each jump is confirmed on screen — the player's own control bar stays hidden when you drive it from the keyboard, so there would otherwise be nothing to see.

On macOS, `Ctrl` with the arrow keys is claimed by Mission Control for switching between desktops, so the one-minute jump may not reach the page there; `Shift` is unaffected.

Seeking is unavailable while a video is still being converted for playback: the first time you play a video your browser cannot play as it is, or any video when you have **Convert every video before it plays** turned on in your settings. For as long as that conversion is running the browser is never told how long the video is or how to jump within it, so the player says so rather than ignoring the key.

## Videos your browser cannot play {#videos-your-browser-cannot-play}

Not every browser plays every video. H.265 (HEVC), which most phones record in, plays in Safari, and in Chrome and Edge on a machine with a hardware decoder for it, but not in Firefox or in Chrome without one. Older cameras' formats, such as MPEG-2 or Motion JPEG, play nowhere.

LibrePhotos asks your browser, for each video, whether it can play it. If it can, you get the original at full resolution. If it cannot, the video is converted to H.264 for you as it plays, capped at 720 lines, and kept for the next time you watch it (see [Videos in the settings](./settings/index.md#experimental-options) for how converted copies are stored). A video your browser says it can play but then fails to decode is converted the same way, automatically. You do not need **Convert every video before it plays** for any of this.

This applies to you and to anyone you share a video with who signs in. Visitors to a public album without an account are never served a conversion: they get the original, or a copy without its metadata unless every [Photo details](./public-links.md#photo-details) setting of the link is on.

:::note
<Since version="1.3.0" /> On 1.2.1 and older, a video your browser could not play needed **Convert every video before it plays**.
:::

## HDR Videos {#hdr-videos}

Most phones record video in HDR by default: iPhones in Dolby Vision, most Android phones in HLG. Wherever LibrePhotos converts such a video — the gallery thumbnails, and playback whenever it is converted (see [Videos your browser cannot play](#videos-your-browser-cannot-play)) — it maps the picture down to ordinary SDR colours, so it looks like itself instead of washed out and grey.

In the photo grid, an HDR video carries an **HDR** badge next to its duration. Whether a video is HDR is worked out once, when the scan adds it, together with its codec and pixel format. Videos that were already in your library before this existed are checked by the **Probe videos** job, which runs by itself after your next scan and rebuilds the thumbnails of the HDR ones, and of any 10-bit or 4:2:2 ones, so thumbnails that looked washed out or did not play are corrected then. See [Job System](./job-system.md#probe-videos).

:::note
The HDR badge, the scan-time check and **Probe videos** are new in 1.3.0. 1.2.0 and 1.2.1 already mapped HDR videos to SDR, but could turn bright skies and highlights flat white; older releases converted them washed out.
:::

## The drive with your photos is not connected {#drive-not-connected}

<Since version="1.8.0" /> When you plug the drive in again, [LibrePhotos finds it by itself](./library.md#external-drive). LibrePhotos keeps smaller copies of your photos on your computer. So you can look through them and search them while your external drive is unplugged. The original files are only on the drive. Without the drive you cannot play a video, zoom into the original, edit a photo or see all its metadata. LibrePhotos then says that the drive is not connected. Plug it in and click **Try again** or **Retry**. Nothing was deleted.

When another drive is there in its place, LibrePhotos says *This looks like another drive, not the one with your photos.* Plug in the drive with your photos. If you copied your photos to a new drive, [scan your photos](./library.md#scan-photos-file-system) once. When all of them are on the new drive, LibrePhotos uses it from then on.

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Linking to a photo](#photo-link): The address changed with every photo, also while you went through many quickly, and Safari stopped the page with an error after 100 photos in ten seconds.
- [Toolbar](#toolbar): In the slideshow, a slow photo could be skipped before you saw it, and the slideshow could stop in the middle of a timeline or stand still at a video.
- [Downloading photos](#downloading-photos): The open photo had no **Download** unless you had edited it, one selected photo came as a ZIP file too, and missing files were left out without a word.
- [Zooming into the original](#zooming-into-the-original): The zoom level was a label in the photo's lower-left corner, without the zoom buttons, and it gave the reason for a preview in the label itself.
- [Rotating Photos](#rotating-photos): When another device turned the photo while the server was still making the picture of your turn, the viewer could keep showing the wrong turn until the page was loaded again.
- [Rotating Photos](#rotating-photos): One of two quick turns could disappear from the screen, and a photo you came back to was shown as it was before the turn until you reloaded the page. Only the screen was wrong: the server had made every turn.

**Up to 1.6.0**

- [Navigation](#navigation): A swipe snapped the photo back and then faded in the next one, a pinch zoomed around the photo's centre, and the wheel did not zoom.

**Up to 1.5.x**

- [Toolbar](#toolbar): Zoom, the slideshow, copy, fullscreen, hide, archive and the rotations had buttons of their own in the toolbar on a wide screen, and the share link button was a globe.

**Up to 1.4.0**

- [Zooming into the original](#zooming-into-the-original): Zooming only enlarged the display-size version.

**Up to 1.3.0**

- The page showed through a dimmed, blurred layer around the photo.
- [Linking to a photo](#photo-link): Opening a photo left the address as it was.
- [Rotating Photos](#rotating-photos): A rotation never reached the sidecar, and **Save to media file** wrote a wrong EXIF Orientation into HEIC, AVIF and RAW originals (often the opposite turn), replacing the camera's own value. LibrePhotos' own thumbnails were not affected. If another app shows such a file turned the wrong way, set its orientation there or with `exiftool -Orientation=...`.
