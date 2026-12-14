---
title: "Viewing photos"
description: "Photo views, the lightbox, the photo details sidebar and the photo page"
sidebar_position: 2
---

## Photo Views {#photo-views}

LibrePhotos provides several ways to browse your photo library. You can switch between views using the sidebar (the tabs at the bottom of the screen on a phone) or the dropdown in the title of the **Photos** page, which also holds Favorites, Videos, Hidden, Archive and the other views below.

### Buttons in the page header {#header-buttons}

The buttons at the right of a page's header, such as the media type, **Sort**, **Filter** and **Select**, show their names on a computer and only their icons on a phone. Hover over or focus an icon to see its name.

<Since version="1.7.0" /> They also turn into icons on a wider screen when their names would leave the page's title too little room, for example on a tablet or in a narrow window with the sidebar open, so a long title such as a search for several words stays readable. Up to 1.6.0 the title was squeezed to a few letters per line there.

### Timeline (Home) {#timeline-home}

The default view showing all your photos grouped by date, from newest to oldest. A **scroll scrubber** on the right edge lets you quickly jump to any date — click or drag it to navigate through large libraries.

#### Newest or oldest first {#photo-order}

<Since version="1.5.0" /> Up to 1.4.0, every list was newest first.

To read your photos the way they happened, for example a holiday from the first day to the last, pick **Oldest first** under **Order** in the view options (**View options…** in the **⋯** at the right of the page header, or the **View options** button on a page with no other actions). The order is by date taken, not by when a photo was added, and it changes nothing on your photos or in your albums. It is saved to your account, so your other devices and browsers follow it, and it applies to every list grouped by day:

- the timeline and the Favorites, Photos, Videos, Screenshots, Documents, Hidden, Archive and Trash views,
- your albums and the albums shared with you, people, places, things, tags and folders,
- search results grouped by day (semantic search results stay in order of relevance),
- a shared library's timeline and public pages you open while signed in. Visitors without an account see public pages newest first.

The photos within a day follow the same order, and the scroll scrubber turns round with the list: its top is your oldest year. Photos without a date stay at the end in both orders. While the order is oldest first, the line under the page title ends with **Oldest first**.

Events always read oldest first, as they happened: on an event the **Order** control shows that and cannot be changed.

<Since version="1.7.0" /> The Videos view and search results have a **Sort** button of their own: they start in this order until you pick another there, and their view options have no **Order**.

#### Scroll bar style {#scroll-bar-style}

<Since version="1.5.0" />

The scroll scrubber appears when you point at the right edge or scroll a long way, and runs from just under the header to the bottom of the window. Pick how it looks under **Scroll bar** in the view options (**View options…** in the **⋯** at the right of the page header). The choice is saved to your account and applies to every photo list:

- **Simple**: a thin track with a handle you can drag. A bubble next to the handle shows the date you are at, and the years (or months) appear beside the track while you point at it.
- **Photo density**: one bar per month, as wide as the number of photos in it, so busy trips and quiet years stand out. A frame marks the part you are looking at, and pointing at a bar shows its month and how many photos it holds. Very long timelines show one bar per year instead.

Click a year or month label to jump there.

<Since version="1.8.0" /> The view options are saved as you change them. If such a save does not answer within 30 seconds, LibrePhotos says so and reads your saved choices again; a choice you make meanwhile stays.

#### Filtering the timeline {#filtering-the-timeline}

<Since version="1.3.0" />

The **Filter** button in the page header narrows what the timeline shows. On a phone it is an icon, and the filter opens as a sheet from the bottom of the screen:

- **Media type**: all, photos only, or videos only.
- **Hide from timeline**: leave out **Screenshots** and/or **Documents** (see [Fixing a wrong category](#category)).
- **Show only**: **Favorites**.

<Screenshot id="timeline-filter" />

While a filter is active the button is highlighted with the number of active filters, and the header says what is filtered. The filter lives in the page address, so it survives a reload and can be bookmarked.

**Save as default** makes the current filter what the timeline shows every time you open it, for example to keep screenshots out for good. **Reset to default** goes back to your saved default. A saved default applies to the main timeline only: Favorites, Screenshots, Videos, Hidden, Trash, albums, folders, search, people, places and public pages are never filtered by it.

Selecting all photos on a filtered timeline selects only what it shows, so **Select all** followed by **Move to trash** never reaches the screenshots or documents the filter hides.

### Favorites {#favorites}

Photos you've marked as favorites. To favorite a photo, click the star icon in the lightbox toolbar (or press `f`), or use the selection actions menu. The star turns yellow once the photo's rating reaches the **Stars that make a favorite** value in your user settings.

Removing a favorite sets the photo's rating to 0, which also clears a star rating it had (for example a 5-star rating imported from Lightroom or digiKam). If you rate with stars, switch to stars mode instead.

The message after a change (favorites, hiding, archiving, making photos public) has an **Undo** button for 8 seconds. <Since version="1.8.0" /> Undoing a change to the favorites puts back the star ratings the photos had, also a rating that only another program gives, such as "rejected" (-1) from Adobe Bridge or darktable. A photo you rated again since keeps its new rating, and a message says so. When the server does not answer an undo within 30 seconds, a message says that it is not confirmed yet. Star ratings and favorites are saved one after the other, so while the server does not answer one, the next waits for up to 30 seconds. Up to 1.7.0, a 5-star photo came back with just enough stars to be a favorite.

#### Rating photos with stars {#rating-photos-with-stars}

<Since version="1.4.0" /> Set **How you mark your best photos** to **Stars** in [Settings](./settings/index.md#metadata-options) to rate photos from 1 to 5 stars instead of marking favorites:

- In the photo viewer, five stars replace the favorite star in the toolbar, and on the [photo page](#photo-page) a **Rating** tile replaces **Favorite**. Click a star to set the rating, click the current rating again to clear it, or press `1` to `5` (`0` clears it). On a photo someone shared with you, the stars show the owner's rating and cannot be changed.
- In the grid, a rated photo shows its rating, such as **4 ★**, in the top-right corner. Unrated photos show nothing.
- To rate several photos, select them and choose **Set rating** from the selection actions menu. **Set rating** is not available after **Select all**: select the photos one by one instead.

The rating is the same 0-5 rating that is read from and written to the file's metadata, so it matches what the mobile app and other photo tools show. Photos at or above **Stars that make a favorite** still appear on the Favorites page.

### Hidden {#hidden}

Photos you've hidden. Hiding a photo takes it out of every view (the timeline, albums, people, places, search and folders) without deleting it; this page is the only place it still shows. To hide photos, select them and choose **"Hide"** from the selection actions menu. To keep a photo in your albums but off the timeline, archive it instead (see [Hidden or archived?](#hidden-or-archived)).

### Archive {#archive}

Photos you've archived. Archiving takes a photo off the main timeline and out of [Memories](./memories.md), and nothing else: it stays in its albums, on the people and places pages, in folders and in search. Use it for photos you have sorted into albums and no longer want to scroll past, or for receipts and other photos you want to keep but not see every day.

- To archive photos, select them and choose **Archive** from the selection actions menu (the ⋮ button). **Unarchive** in the same menu puts them back on the timeline. Both work after **Select all** too.
- In the photo viewer, **Archive photo** in the **⋮** (**More actions**), or the `a` key, archives the photo you are looking at, or unarchives it. On the [photo page](#photo-page) it is under **More**.
- Open the Archive page from the Photos header dropdown (after **Hidden**) or by searching for "Archive" with `Ctrl` + `k`. It has the same [media filter](#media-filter) as the Hidden page.
- In albums, search and the other views, an archived photo has a small archive mark in its top right corner, so you can see why it is not on your timeline.

<Since version="1.4.0" /> Up to 1.3.0, photos could not be archived.

#### Hidden or archived? {#hidden-or-archived}

| Where the photo shows | Archived | Hidden |
| --- | --- | --- |
| Timeline (Photos) | No | No |
| Memories | No | No |
| Albums, events | Yes | No |
| People, places, things, tags | Yes | No |
| Search | Yes | No |
| Folders | Yes | No |
| Favorites, Videos, Screenshots and the other views in the Photos dropdown | Yes | No |
| Its own page | Archive | Hidden |

A photo can be hidden and archived at the same time; then it is hidden, and shows only on the Hidden page until you unhide it. Neither one deletes the photo or changes its file.

### Recently Added {#recently-added}

Shows only your most recent batch of imports — the photos whose *added* date falls on the same calendar day as the most recently added photo in your library. They appear in a single flat grid under one **"Added on …"** line in the page header; there is no per-day grouping. Older imports are not listed here — use the Timeline to browse your whole library. With a [media filter](#media-filter), the page shows the latest day a matching photo was added, for example the last day you imported videos.

<Since version="1.8.0" /> With a SQLite database the page also opens when more than about 32,000 photos were added on that day, for example after the first scan of a large library. Up to 1.7.0 it showed an error then.

### Photos Only {#photos-only}

Shows only still photos, filtering out all videos.

### Videos Only {#videos-only}

Shows only video files, filtering out all still photos.

<Since version="1.7.0" /> The header's **Sort** button picks the order: **Newest first** or **Oldest first** for the days, which start in your [photo order](#photo-order), or **Largest files first** and **Smallest files first**. The size orders list the videos by file size as one flat list instead of day groups, and each tile shows the file's size, handy for finding the videos that take the most space. At most the 1,000 largest or smallest videos are listed, and when there are more the count under the title says so (*4,250 videos · 1,000 largest shown*). <Since version="1.8.0" /> **Select the loaded photos** then selects the listed videos only, and the selection bar says *1,000 of 4,250 selected*. While there are no videos, the page shows no **Sort** button. Since the Sort button decides, the view options of the Videos view have no **Order**.

### Screenshots and Documents {#screenshots-and-documents}

**Screenshots** lists the photos detected or marked as screenshots. **Documents** lists the photos of receipts, letters, forms and other paper (see [Documents](./text-recognition.md#documents)). Both are in the Photos view switcher in the page header and in the command palette (`Ctrl+K`). When a photo is in the wrong one, change its [Category](#category).

:::note
<Since version="1.4.0" /> This applies to the Documents page.
:::

### Filtering a list by media type {#media-filter}

:::note
<Since version="1.4.0" /> This applies to the labelled media button, its **Documents only** choice, and the filter on Trash, Recently Added, Without Timestamp, Without Location and folder pages.
:::

Favorites, Hidden, Trash, Recently Added, Without Timestamp, Without Location, Not in an Album, search results, and the album, person, place, thing, tag and folder pages have a media button in the page header. It names what the page shows: **All media**, **Photos only**, **Videos only**, **Screenshots only** or **Documents only**. Click it to pick another. While a filter is on, the button is highlighted, the header says what the page shows, and **Show all** next to it goes back to all media. On a phone the button is an icon with a dot while a filter is on.

The choice is part of the page address (for example `?media=videos`), so it survives a reload and can be bookmarked. Every page starts with all media: the saved default of the [timeline filter](#filtering-the-timeline) never applies here.

Selecting all photos on a filtered list selects only what it shows. In Trash, filter to **Videos only**, then **Select all** and **Delete permanently** removes the trashed videos and leaves every other photo in the trash.

### Without Timestamp {#without-timestamp}

Photos that don't have a date/time in their EXIF metadata. Useful for finding and fixing photos with missing timestamps.

<Since version="1.4.0" /> To give them a date, select them and choose **Edit info → Change date and time…** from the selection actions menu, then **Set** (see [Changing the date of many photos](#changing-the-date-of-many-photos)).

### Without Location {#without-location}

<Since version="1.4.0" />

Photos that have no GPS coordinates, oldest added first. Open a photo and set its location from the [Location](#location) section of the details sidebar; once it has coordinates it leaves this view. A photo whose coordinates could not be turned into a place name still has a location, so it is not listed here.

To give many of them one place, select them and choose **Edit info → Set location…** from the selection actions menu (see [Setting the location of many photos](./places.md#setting-the-location-of-many-photos)). **Select all** reaches every photo on the page, not only the ones loaded so far, and the page has the [media filter](#media-filter).

### Not in an Album {#not-in-an-album}

<Since version="1.4.0" />

Your photos that are in none of your own albums, newest first, so you can see what is left to sort. An album another user shares with you does not count: a photo of yours that is only in their album still shows up here. Hidden and trashed photos are left out.

Open it from the Photos view switcher in the page header (under **Without Timestamp** and **Without Location**) or from the command palette (`Ctrl+K`, "not in an album"). Select photos and add them to an album from the selection actions; they leave the list once it refreshes. **Select all** reaches every photo on the page, not only the ones loaded so far, and the page has the [media filter](#media-filter).

### My Public Photos {#my-public-photos}

Photos you've marked as publicly visible, accessible at your public profile URL.

### Folders {#folders}

Browse your photos by filesystem directory structure. The root view shows the subfolders of your scan directory, each with a count of the photos inside it (including photos in nested subfolders). Click into any folder to see its photos and subfolders. Only folders that contain indexed photos are listed — folders that are empty, hidden (names starting with `.`), or not yet scanned will not appear.

---

## Photo Viewer (Lightbox) {#photo-viewer-lightbox}

When you click on any photo in LibrePhotos, it opens in the photo viewer (also known as the lightbox). This provides a full-screen view of your photo with navigation controls and a details sidebar. The photo sits on a plain black background in light and dark mode, so nothing of the page behind it changes how its colours and exposure look. <Since version="1.4.0" /> Up to 1.3.0, the page showed through a dimmed, blurred layer around the photo.

### Navigation {#navigation}

- **Arrow keys** or **swipe** to navigate between photos
- **Thumbnail bar** at the bottom shows nearby photos for quick navigation
- **Close button** (X) or press **Escape** to return to the gallery

<Since version="1.7.0" /> Touch and mouse gestures in the viewer:

- **Swipe** sideways: the next or previous photo follows your finger and slides in. A short, quick flick is enough; a short, slow drag slides back. At the first or last photo the photo only gives a little.
- **Pinch** zooms around the point between your fingers.
- **Double-tap** or **double-click** zooms to 2× around that point, and back.
- **Mouse wheel** or a trackpad pinch zooms around the pointer.
- While zoomed in, **drag** to move around the photo. It stops at the photo's edges.

Up to 1.6.0 a swipe snapped the photo back and then faded in the next one, a pinch zoomed around the photo's centre, and the wheel did not zoom.

### Linking to a photo {#photo-link}

The open photo is part of the page's address, as `?photo=<id>` (for example `/favorites?photo=<id>` or `/album/user/12?photo=<id>`). <Since version="1.4.0" /> Up to 1.3.0, opening a photo left the address as it was. That gives you:

- **Back** in the browser, or the back gesture on a phone, closes the photo and leaves the grid where it was, scrolled to the photo you looked at last. Stepping to the next or previous photo does not add a step to the history, so one Back always closes the viewer.
- <Since version="1.8.0" /> While you step quickly, for example with an arrow key held down, the address follows once you stop, about a third of a second later. Up to 1.7.0 it changed with every photo, and Safari stopped the page with an error after 100 photos in ten seconds.
- **Reload** reopens the same photo.
- **A link to this photo in this view**: copy the address while the photo is open. Whoever opens it sees the same page with that photo open, and can step through the rest of the list from there. A photo the list does not hold (on a page of the timeline that has not loaded yet, or hidden by a filter) opens on its own, without previous and next. A photo the person may not see, or that no longer exists, leaves the grid as it is.

On a [public album](./sharing.md#the-public-album-experience) the same works for visitors, as long as the photo is in the album. The [photo page](#photo-page) at `/photo/<id>` is a separate page for one photo, without the list around it.

### Toolbar {#toolbar}

The toolbar at the top starts with the back arrow (**Close**), which returns to the gallery, followed by the photo's date and place. On the right, from left to right:

- **360° view** - <Since version="1.5.0" /> Look around in a [360° photo sphere](#photo-spheres) instead of seeing it flat. Shown only for photo spheres.
- **Select text in photo** - Lay the recognised text over the photo so you can select and copy it. Shown only on your own photos where [text recognition](./text-recognition.md) found text.
- **Share link** (share icon) - Create a revocable link to this one photo and show it with a copy button, plus **Replace link** and **Revoke**. The icon is green while the photo has a live link. This does not make the photo public; see [Revocable Photo Links](./sharing.md#revocable-photo-links). <Since version="1.9.0" /> While LibrePhotos [opens only on your computer](./sharing.md#when-sharing-shows), **Download photo** is here instead.
- **Edit** - <Since version="1.7.0" /> Open the [photo editor](./editing-photos.md) to crop, straighten and adjust the photo. Your own still photos only. The button is highlighted on a photo you edited.
- **Favorite** (star icon) - Mark the photo as a favorite, or remove the mark. In stars mode this is a row of five stars instead (see [Rating photos with stars](#rating-photos-with-stars)).
- **Show info panel** / **Hide info panel** - Show or hide the photo details sidebar.
- **Delete photo** (trash icon) - Move the photo to trash. On a photo in the trash it is **Restore photo**.
- **More actions** (⋮) - A menu with the rest:
  - **Download** - <Since version="1.8.0" /> Save the photo's file to your computer, under its own name. Your own photos only. See [Downloading photos](#downloading-photos).
  - **Show in File Explorer** (Windows) / **Show in Finder** (Mac) - <Since version="1.8.0" /> Open the folder with the photo's file, with the file selected. See [Showing a photo's file in its folder](#show-in-folder).
  - **Zoom in** / **Zoom out** - Magnify the image. Still photos only, not videos. See [Zooming into the original](#zooming-into-the-original).
  - **Slideshow** / **Stop slideshow** - Start or stop an automatic slideshow. While it runs, the toolbar shows its controls, with a dropdown to choose the interval (3, 5, 10, 15 or 30 seconds). Photos are shown for that long, videos and Live Photos to their end, and it stops after the last one. <Since version="1.8.0" /> A photo's time starts when it is on screen (after 15 seconds at the latest), a long timeline goes on while its next photos are loading, and a video that the browser does not start by itself, as browsers do for a page opened from a link, is shown for as long as a photo unless you press play. Opening the photo editor ends the slideshow. Up to 1.7.0, a slow photo could be skipped before you saw it, and the slideshow could stop in the middle of a timeline or stand still at a video.
  - **Wall display** - <Since version="1.7.0" /> Settings for a screen that runs the slideshow for a long time, like a wall display or a tablet. They apply only while the slideshow plays, and they are saved in the browser, so every display keeps its own:
    - **Keep the screen awake** (on by default) - Keeps the screen on while the slideshow plays, also during sleep hours, so it can wake on time.
    - **Sleep on a schedule** (off by default) - Between **Sleep from** and **Wake at** the screen goes black and the slideshow pauses, so no photos load and no video plays during the night. A window that runs past midnight, like 23:00 to 07:00, works. When the two times are the same, the screen does not sleep, and an orange note under the times says so. While it sleeps, moving the mouse or touching the screen shows *Sleeping until 7:00 AM · Click or tap to wake* for a few seconds, then the screen is black again. To wake it early, tap or click the black screen, or press `s`: that stops the slideshow.
    - **Burn-in protection** (off by default) - Drift the photo and the toolbar a few pixels every two minutes, so static parts of an OLED or plasma screen do not burn in.
    - **Show a QR code** (off by default) - <Since version="1.8.0" /> Show a small QR code in the bottom-right corner while the slideshow plays. Scanning it with a phone opens the photo on the phone, and the code changes with each photo. On a public or shared page the code uses that page's link (the public album link where there is one); on your own pages it opens the photo's page. Whoever scans it needs permission to open the link. The code is hidden while the screen sleeps.
    - **Hide the cursor** (off by default) - Hide the pointer after three seconds without movement. Moving the mouse shows it again. Offered only on a device with a mouse or trackpad.
  - **Copy to clipboard** - Copy the photo as an image to your clipboard, ready to paste into a chat, a document or an email. It copies the display-size version the viewer shows; use **Download** for the original file. It is offered for still photos, and only when LibrePhotos is served over HTTPS, because browsers allow clipboard access on secure pages only.
  - **Fullscreen** / **Exit fullscreen** - Enter or leave fullscreen mode for distraction-free viewing.
  - **Find similar photos** - <Since version="1.7.0" /> Search your library for photos like this one (see [Find similar photos](./search.md#find-similar-photos)). Shown on your own photos.
  - **Hide photo** / **Unhide photo** - Hide the photo everywhere but the Hidden page, or unhide it.
  - **Archive photo** / **Unarchive photo** - Take the photo off the timeline and Memories, or put it back (see [Archive](#archive)).
  - **Rotate 90° counter-clockwise** / **Rotate 90° clockwise** - Rotate the photo 90° in either direction (see [Rotating Photos](#rotating-photos)).
  - **Rescan file** and **Detect faces again**, under **Files** (see [Library Management](./library.md) and [Face recognition](./face-recognition.md#detect-faces-again-in-some-photos-or-a-folder)).

Each item in the menu shows its keyboard shortcut (see [Keyboard Shortcuts](#keyboard-shortcuts)). On a phone, **Share link**, the info panel button and **Delete photo** sit in a bar at the bottom of the screen instead of the top.

<Since version="1.6.0" /> Up to 1.5.x, zoom, the slideshow, copy, fullscreen, hide, archive and the rotations had buttons of their own in the toolbar on a wide screen, and the share link button was a globe.

The share link, favorite, delete, hide, archive and rotate controls are only shown when you are signed in. On a public or shared album page the toolbar shows just the zoom, slideshow, wall display, copy and fullscreen items in the ⋮, the info panel button and the back arrow.

To share photos with other users, select them in the grid and choose **Sharing** from the ⋮ (**Photo actions**) there.

To put a single photo on the clipboard, open it and press the **Copy to clipboard** button or `Ctrl` + `c` (`⌘` + `c` on macOS). The browser's own right-click menu on the picture offers **Copy image** as well.

### Downloading photos {#downloading-photos}

A download is the way to give a photo to someone: save it, then send it, for example by email.

- **One photo, open**: choose **Download** in the ⋮. You get the photo's main file, unchanged: the same file LibrePhotos shows, with its own name. On a photo you [edited](./editing-photos.md#downloads-and-sharing), the ⋮ has **Download edited** and **Download original** instead. The [photo page](#photo-page) has the same **Download**. The original still has everything the camera wrote into it, also the place where the photo was taken.
- **From a selection**: select photos in the grid and choose **Download** in the ⋮ there. The dialog can also include the other photos from each selected photo's stack.
  - One photo with one file comes as that file.
  - One photo with several files (a RAW next to its JPEG, the video of a Live Photo, an XMP sidecar) comes as a ZIP file with all of them.
  - More than one photo always comes as a ZIP file.

<Since version="1.8.0" /> LibrePhotos tells you when a file is missing, for example because the drive with your photos is not connected. When some files are missing, it says how many files the ZIP file has: *The ZIP file has 18 of 20 files.* When none can be found, nothing is downloaded, and it asks whether the drive is connected. The job list names the files.

Up to 1.7.0, the open photo had no **Download** unless you had edited it, one selected photo came as a ZIP file too, and missing files were left out without a word.

### Zooming into the original {#zooming-into-the-original}

<Since version="1.5.0" /> The viewer shows a display-size version of each photo, 1080 pixels high by default. When you zoom in (**Zoom in** in the viewer's ⋮, a double-click, `z` or a pinch), it loads the original file in the background and switches to it once it is there, so the details stay sharp. Up to 1.4.0, zooming only enlarged the display-size version.

<Since version="1.8.0" /> While you are zoomed in, a bar at the bottom of the photo shows the zoom, such as **200%**, with **Zoom out** (−) and **Zoom in** (+) on either side. They step through 150, 200, 300 and 400 %, and **Zoom out** from 150 % shows the whole photo again. Next to the zoom, the bar says what you are looking at:

- **Loading original** while the file is on its way, with a light running along the bar's lower edge. The display-size version stays on screen until then.
- **Original · 6000 × 4000** with a check mark once the original is shown, which shrinks to **Original** after two seconds. The viewer keeps the original until you move to another photo.
- **Preview** when the browser cannot show the original: RAW, HEIC, TIFF and JPEG XL files, and photos you turned with the rotate buttons (the file itself is not turned). The **ⓘ** button next to it says why and has **Download the original**.
- **The original did not load** with **Try again** when loading it failed.
- <Since version="1.8.0" /> **The original did not load** with **ⓘ** and **Try again** when the photo is on an external drive that is not plugged in: **ⓘ** says *The drive with this photo is not connected*. Plug it in and click **Try again**.

Up to 1.7.0, this was a label in the photo's lower-left corner, without the zoom buttons, and it gave the reason for a preview in the label itself.

<Since version="1.7.0" /> On a photo you [edited](./editing-photos.md), zooming in loads the edited picture at full size, and the bar says so: **Loading the edited photo**, then **Edited · 3000 × 2000**, which shrinks to **Edited**. While the server is still making it, the bar says **Preview**, and **ⓘ** says *The edited photo is still being prepared at full size*, without **Download the original**: the original file is **Download original** in the viewer's ⋮.

Photos no bigger than the display-size version need nothing more, and animated GIFs always show the original. The original loads only when you are signed in and may download it anyway: your own photos and photos shared with you. Visitors of a [public album](./sharing.md#the-public-album-experience) or a public photo link keep the display-size version.

### 360° photo spheres {#photo-spheres}

<Since version="1.5.0" /> A photo sphere is a 360° panorama: a phone's Photo Sphere or Panorama 360 mode, a 360° camera (Ricoh Theta, Insta360, GoPro Max) or a stitching program saves it as one picture twice as wide as tall. LibrePhotos marks one in the grid with a **360°** badge in the lower right corner of its tile, and the viewer shows it flat, like any photo, until you ask for the 360° view:

- Press the **360° view** button in the toolbar, or `v`. The photo becomes a sphere you are standing in: drag (or swipe) to look around, pinch or scroll to zoom. With the keyboard, the arrow keys look around and `+` and `-` zoom, so while the view is on, the arrow keys do not step to the next photo: use the arrows on the sides or the thumbnail bar, or leave the view first.
- The bar at the bottom of the sphere has **Zoom out**, **Zoom in** and **Face forward**, which turns back to the direction the photo was taken facing.
- Press **360° view** again, `v` or `Escape` to see the photo flat again. The next photo always opens flat.

The view loads the original file, so the sphere stays sharp when you zoom in; this can take a moment for a large panorama. It loads only when you turn the view on, so stepping through photo spheres costs no more than stepping through other photos. Where the [original is not offered](#zooming-into-the-original) (visitors of a public album, a HEIC file, a photo you turned with the rotate buttons), the view uses the display-size version, which looks softer. The view does not turn by itself, and with **Reduce motion** set in your system it also stops at once when you let go.

The 360° view needs WebGL. In a browser without it, the button stays visible, greyed out, and says so when you point at it or focus it. If a photo cannot be shown as a sphere, the viewer goes back to the flat photo and says so.

**Which photos are photo spheres**: the scan reads the panorama information Google's Photo Sphere format puts in the file (`GPano:ProjectionType` is `equirectangular`; see [what LibrePhotos reads](./exif-data.md#what-librephotos-reads)). Phones, 360° cameras and most stitching programs write it. A photo without it counts as a sphere when it is exactly twice as wide as tall and at least 6000 pixels wide, which is what a stitched sphere without that information looks like; narrower ones are left flat, since some phones take photos twice as wide as tall. Flat panoramas (`cylindrical`) and 360° videos are not shown in the viewer.

Photo spheres you added before 1.5.0 are found when they are scanned again: run a **Rescan** once after updating (on the [Library page](./library.md#library-actions), in the dropdown next to **Scan**).

### Rotating Photos {#rotating-photos}

**Rotate 90° counter-clockwise** and **Rotate 90° clockwise** in the viewer's ⋮ (**More actions**) let you reorient a photo in 90° steps — useful for images that were captured at the wrong angle or whose EXIF Orientation tag is missing or incorrect.

Rotation in LibrePhotos is **non-destructive**:

- The original image file on disk is **not modified**. Instead, the rotation is recorded as an EXIF Orientation override stored in the database, and the thumbnails are regenerated so the new orientation is visible everywhere in the UI.
- Each rotation composes on top of the previous one, so rotating clockwise twice produces a 180° rotation and four times returns the photo to its original orientation.
- The change applies to the photo for every viewer, not just your own session.
- Rotation is only available for still images. Videos cannot be rotated from the lightbox.
- <Since version="1.7.0" /> On a photo you [edited](./editing-photos.md), the rotation turns the edit, crop included, and is added to the edit's history.
- <Since version="1.8.0" /> A photo turned on another device or in another tab since you opened it is not turned again from the older view: the viewer says the rotation failed and shows the photo as it is now. If another device turns the photo while the server is still making the picture of your turn, the viewer waits for that picture and then shows it. Up to 1.7.0 the viewer could keep showing a wrong turn there until the page was loaded again.
- <Since version="1.8.0" /> Quick clicks add up, and the viewer keeps showing the photo turned when you step to another one and back. Up to 1.7.0 one of two quick turns could disappear from the screen, and a photo you came back to was shown as it was before the turn until you reloaded the page. Only the screen was wrong: the server had made every turn.

Your **Write edits to files** setting (Settings → Photos → Advanced) controls whether the rotation also reaches the filesystem. This is a three-way choice, not an on/off toggle:

- **Off**, the default: only the LibrePhotos database and thumbnails are updated, and the file on disk stays byte-for-byte identical.
- **Save to sidecar**: the original stays untouched and the new orientation is written to the photo's XMP sidecar as `XMP-tiff:Orientation`, for every image format. Apps that take the orientation from a sidecar, such as digiKam, show the photo turned the same way (darktable ignores it). The value is relative to the image as stored in the file: for a HEIC or AVIF photo it starts from the file's own rotation (its `irot` and `imir`), not from its EXIF Orientation, which can disagree.
- **Save to media file**: for JPEG, PNG, TIFF and WebP files, LibrePhotos writes the new EXIF Orientation into the original, so every viewer shows the rotation. HEIC, AVIF, RAW and the other formats are not rewritten: their viewers ignore that tag, so the rotation stays in LibrePhotos.

<Since version="1.4.0" /> Up to 1.3.0, a rotation never reached the sidecar, and **Save to media file** wrote a wrong EXIF Orientation into HEIC, AVIF and RAW originals (often the opposite turn), replacing the camera's own value. LibrePhotos' own thumbnails were not affected. If another app shows such a file turned the wrong way, set its orientation there or with `exiftool -Orientation=...`.

## Photo Details Sidebar {#photo-details-sidebar}

The sidebar displays detailed information about the current photo and provides quick access to related content.

<Screenshot id="lightbox" />

<Since version="1.4.0" /> While you edit the date, the caption, the tags or the location, a dimmed line under the editor says where the change is kept: **Saved in LibrePhotos only**, or **Saved in LibrePhotos and written to the sidecar file** (or **to the photo file**). It follows your [Write edits to files](./settings/index.md#metadata-options) setting, which its **Settings** link opens. All four are written to files.

### Unsaved changes {#unsaved-changes}

<Since version="1.4.0" /> An edit is kept only once you save it: the check (✓) of the date, caption and tags editors, or **Save** in the location picker. While the date, caption or tags you typed differ from what is saved, an orange **Unsaved** mark sits next to that editor's title. With such an edit, or a spot picked in the location picker and not saved yet, stepping to another photo (with the arrows, the arrow keys or a swipe), picking a stack or similar photo, closing the viewer, or going **Back** then asks **Discard unsaved changes?** first: **Keep editing** leaves you where you were with your text intact, **Discard** drops the edit and goes on. An editor you opened but did not change never asks. On the [photo page](#photo-page), leaving with an unsaved edit asks **Leave without saving?**, and reloading or closing the tab asks through the browser's own dialog in both places.

<Since version="1.8.0" /> When the caption changes somewhere else while you edit it, in another tab, another device, or by a caption job, the editor keeps what you typed and says **The caption was changed somewhere else while you edited it.** Click **Use that caption** to replace your text with it, or save yours to keep yours. An editor you opened but did not change shows the new caption straight away. Up to 1.7.0 the new caption replaced what you were typing without a word.

### Timestamp {#timestamp}

Shows when the photo was taken. You can click the edit button to modify the date and time if needed. <Since version="1.7.0" /> The editor has a **Day** and a **Time** field (with seconds), which use your browser's own date and time controls, so they follow your browser's language and date format; Firefox on a computer offers no clock for the time, so type it there. Up to 1.6.0 the editor showed its own calendar. **Save** stays greyed out while the time field is empty or incomplete, and the editor stays open until the date is saved; if the save fails, LibrePhotos says so and your input is kept. After a save, an **Undo timestamp modification** button next to the date puts the previous date back.

<Since version="1.4.0" /> A date you set this way wins over the [date rules](./settings/date-rules.md) and is marked **Set by you**. To drop it, edit the date and click **Remove timestamp**: the date rules decide the photo's date again, so it keeps a date read from its file if it has one.

### Changing the date of many photos {#changing-the-date-of-many-photos}

<Since version="1.4.0" /> A camera with a wrong clock, or one left on summer time, puts a whole trip off by the same amount. To fix it, select the photos in the grid (or **Select all**), open the selection actions menu (⋮) and choose **Edit info → Change date and time…**. The dialog has three tabs:

- **Shift** moves every selected photo by the same amount, so their order and the time between them stay the same. Pick **Earlier** or **Later** and enter the days, hours, minutes and seconds, or click **1 h earlier** or **1 h later**. A line spells out the shift ("1 hour, 30 minutes earlier"), and a table shows the oldest and newest selected photo now and after the shift. **Shift** stays greyed out until the amount is more than zero. Photos without a date are left alone; the dialog says how many.
- **Set** gives every selected photo the same date and time, picked with the same day and time fields as the [Timestamp](#timestamp) editor. Use it for scans and photos without a date. The photos then share one time, so their order on the timeline is lost.
- <Since version="1.7.0" /> **Convert** moves every selected photo's date from one time zone to another, for a camera left on home time on a trip. Pick the **From time zone** the dates are in (it starts on your default time zone from the [settings](./settings/index.md#metadata-options)) and the **To time zone** to give them. The same preview table shows the oldest and newest photo now and after the conversion, to the minute, with "—" until both zones are picked; the move can differ between photos when the zones' offsets differ between their dates, which a plain shift cannot express. A time that happens twice when the clocks go back is read as standard time. **Convert** stays greyed out until two different zones are picked, and photos without a date are left alone. The converted photos keep the To zone's UTC offset, so a photo whose recorded offset is not the From zone's (because the camera said so, or because you converted it already) is left alone too: converting the same photos again changes nothing.

When you save, a message says how many photos got their new date, how many a shift or conversion skipped because they have no date, and how many a conversion skipped because they are already in another time zone. The new dates count as set by you: they win over the [date rules](./settings/date-rules.md), a rescan keeps them, and **Remove timestamp** in a photo's [Timestamp](#timestamp) editor hands that photo back to the rules. With [Write edits to files](./settings/index.md#metadata-options) on, LibrePhotos writes them to the photos' files or sidecars in the background, as `XMP:DateCreated`; a converted date carries its new UTC offset there (`2025:10:09 21:14:02+09:00`), so a rescan reads it in the To zone while the camera's own `EXIF:DateTimeOriginal` and `EXIF:OffsetTimeOriginal` stay as they were.

### Showing a photo's file in its folder {#show-in-folder}

<Since version="1.8.0" /> When LibrePhotos runs as the [Windows](../installation/windows-standalone.md) or [Mac](../installation/macos.md) program, you can go from a photo straight to its file: choose **Show in File Explorer** on Windows, or **Show in Finder** on a Mac. The folder opens with the file selected, so you can copy it, send it or open it with another program. You find it

- in the ⋮ of the open photo,
- in the photo's info panel, under the file name, and on its [photo page](#photo-page), under the folder,
- in the ⋮ of the grid, under **Files**, when exactly one photo is selected.

Good to know:

- It is only there in a browser on the computer LibrePhotos runs on, and only for your own photos. A phone, another computer, a shared page and LibrePhotos in Docker do not have it. Use **Download** there.
- A photo you [edited](./editing-photos.md) shows its original. The edit is not a file of its own; save it with **Download edited**.
- When a photo has several files in that folder, such as a RAW next to its JPEG, they are all selected.
- It also works for a photo in the trash: its file stays in its folder until the trash is emptied.
- When the photo is on a drive that is not connected, LibrePhotos says so. Plug the drive in and try again (see [The drive with your photos is not connected](#drive-not-connected)). When another drive is there in its place, even one with a file of the same name, LibrePhotos says *This looks like another drive, not the one with your photos.*
- When the file is not where it was and you moved it to another folder of your library, scan your photos. LibrePhotos then finds it again.
- When LibrePhotos may not read the folder, it says so, and on a Mac where to allow it.
- A photo from your [Nextcloud](./library.md#nextcloud-integration) shows the copy LibrePhotos downloaded.

Nothing in the folder is changed, and the file is not opened.

### File & Camera Info {#file--camera-info}

Near the top of the sidebar, LibrePhotos shows a summary of the current file: the filename (a link that opens the original file in a new tab), the image dimensions, megapixels and file size (for a video: its dimensions, duration, codec and size), and, when the photo has more than one file, the **+N formats** toggle described under [File Variants](#file-variants) below.

When the photo carries camera EXIF, two rows follow, as on a camera's own info screen:

- **Camera**: the camera's make and model, with the shutter speed, the ISO and the exposure bias (`1/250 · ISO 200 · +0.7 EV`).
- **Lens**: the lens, with the aperture and the focal length, plus its 35 mm equivalent when that differs (`ƒ/5.6 · 23 mm (35 mm equiv.)`).

A row the photo has nothing for is left out; without a lens name, the aperture and focal length join the camera row. Numbers follow your interface language, so German shows `ƒ/5,6` and `8,4 MB`. A shutter speed of a quarter second or longer is given in seconds (`2.5 s`).

**Show more** reveals the rest, with labels: whether the flash fired, the white balance, the metering mode, the subject distance and the digital zoom, then the folder of the file and any duplicate file copies. The button is not shown when there is nothing more. For the full list of EXIF fields, see [EXIF Data](./exif-data.md). <Since version="1.4.0" /> Up to 1.3.0 the camera and lens shared one line, without the exposure bias, the megapixels, the flash, white balance or metering mode.

### File Variants {#file-variants}

If a photo has multiple file variants (e.g., RAW+JPEG pairs, Live Photos with embedded video, or edited copies), the file info row shows a **+N formats** toggle that lists them with type badges (JPG, RAW, VIDEO, META). A download from the grid always includes every one of its file variants, in a ZIP file. There is no separate option for that (see [Downloading photos](#downloading-photos)). The download dialog's only checkbox, **"Include all photos from stacks"**, controls whether the other photos from the same *stack* (bursts, brackets, manual stacks) are added as well. A RAW badge overlay is shown on photos that have RAW file variants.

For more details on how file variants and stacks work, see [Stacks & File Variants](./stacks-and-file-variants.md).

### Category {#category}

<Since version="1.3.0" />

LibrePhotos detects screenshots while scanning and documents (receipts, letters, forms) from their text, and the **Classify media categories** job (listed on the Jobs page) re-runs both over the library. The category is the badge at the end of the filename row in [File & Camera Info](#file--camera-info). When it is wrong, click the badge and pick **Photo**, **Screenshot** or **Document**. The menu also says whether the category was **Detected automatically** or **Set by you**, and where the item appears with your saved [timeline filter](#filtering-the-timeline). A notification with **Undo** confirms the change, also when you closed the viewer or went on to another photo meanwhile; undoing a correction of a detected category hands the item back to the detectors. Videos get the badge only when they were wrongly flagged, and can only be set back to **Photo**.

A category you set is kept: rescanning the library or running Classify media categories again never overwrites it. The control is shown on your own photos only.

To fix many items at once, select them in the grid, open the selection actions menu (⋮) and choose **Mark as**, then **Photo**, **Screenshot** or **Document**.

### Location {#location}

Displays the location where the photo was taken (if GPS data is available). An interactive map shows where the shot was made — you can pan and zoom it with the on-map navigation controls, and clicking the marker opens a small popup with the photo's thumbnail. To set or correct a location, click the pencil icon next to the place name to open the **Pick location** dialog. (The pencil is hidden on publicly shared photos.)

<Since version="1.4.0" /> On your own photos, the coordinates are shown under the place name (`37.08990, -8.41280`), with a button that copies them in that form for a map or a search box, and the altitude when the photo has one (`31 m above sea level`). The copy button needs HTTPS, like copying an image. People you share a photo with, and visitors of a public album, never see this line.

### People {#people}

Shows faces detected in the photo. You can:

- Click on a face to view all photos of that person
- Edit the person's name by clicking the edit button
- Mark a face as "Not this person" if incorrectly identified

### Caption {#caption}

The AI-generated or manually entered caption for the photo. You can:

- View the things OpenCLIP detected, displayed as green badges under **Things**; click one to search for it
- Edit the caption manually — type `#` to get autocomplete suggestions for thing album tags
- Generate a new AI caption using the suggestion button
- Use the **AI suggestion button** to quickly fill in a machine-generated caption

### Tags {#tags}

Your own tags for the photo, shown as teal badges. This section always appears in the sidebar when you are signed in, showing **Add tags** when none are set. Click the pencil button to open an editor where you can add or remove tags — separate entries with a comma, and existing tags are offered as autocomplete suggestions, the ones beginning with what you typed first — then use the check to save or the X to cancel. Click a tag badge to open that tag's album.

Tags also come from the photo file: a scan turns each keyword stored in it (XMP `Subject`, IPTC `Keywords`, the `PersonInImage` names and the last level of each `HierarchicalSubject` keyword, including `.xmp` sidecars) into a tag. Those tags carry a small file icon, and hovering or focusing one says **From the file's keywords**. You edit them like any other tag. With [Write edits to files](./settings/index.md#metadata-options) set to **Off**, removing one here does not change the file, so a rescan adds it back, and the editor says so. With a sidecar or the media file chosen, your tag changes are written to the file's keywords (see [EXIF Data](./exif-data.md#what-librephotos-writes)). <Since version="1.4.0" /> A removed tag stays removed. Up to 1.3.0, the file's keywords showed in a separate **Keywords** section below the tags.

These are not the same as the **Things** list under the caption: those come from OpenCLIP and are not editable here.

To tag many photos in one go, select them in the grid and press **`t`** instead — see [Tagging photos](./albums.md#tagging-photos).

<Since version="1.8.0" /> Saving changes only the tags you added or removed. Up to 1.7.0 a tag that a scan or another device added while the editor was open was removed again by the save.

Tags are not shown on public or shared album pages.

### Albums {#albums}

Shows which user albums contain this photo. Each album is displayed with:

- **Cover photo thumbnail** - A preview of the album's cover
- **Album title** - Click to navigate directly to that album
- **Photo count** - Number of photos in the album

This makes it easy to see the context of a photo and quickly jump to related albums without leaving the photo viewer.

### Similar Photos {#similar-photos}

Displays photos that are visually similar to the current one. This is useful for:

- Finding duplicates
- Discovering related photos from the same event
- Browsing photos with similar content

Click on any similar photo to view it directly. To list all the photos like it, best match first, use **Find similar photos** in the ⋮ (see [Find similar photos](./search.md#find-similar-photos)).

## Photo Page {#photo-page}

Every photo also has a page of its own at `/photo/<id>`. You get there from a link to the photo, by `Ctrl` + clicking (`⌘` + click on macOS) a photo in a grid, and from a similar photo in the details.

:::note
<Since version="1.4.0" /> Up to 1.3.0 the page was titled with the file name and its full folder path and had no actions.
:::

The photo or video is shown as large as the window allows on a neutral background, with **Back** above it (to where you came from, or to the timeline when you opened a link) and **Open in viewer** below it. Open in viewer shows the photo in the [lightbox](#photo-viewer-lightbox), for zoom, fullscreen, the slideshow and the keyboard shortcuts. When [text recognition](./text-recognition.md) found text in one of your photos, a **Select text in photo** button lays it over the photo there too. <Since version="1.5.0" /> A [photo sphere](#photo-spheres) has a **360° view** button there as well, which shows it as a sphere on the page; opening the viewer shows it flat again.

Beside the photo (below it on a phone), the page title is the date the photo was taken, with the time and the place under it. On your own photos the pencil next to the date opens the date editor described under [Timestamp](#timestamp).

Under the title, labelled buttons hold the photo's actions:

- **Favorite**: mark the photo as a favorite, or remove the mark. The button is yellow while it is one. In stars mode it is a wider **Rating** tile with five stars instead, which work as in the photo viewer (see [Rating photos with stars](#rating-photos-with-stars)).
- **Share**: create a revocable link to this photo, as **Share link** in the lightbox does (see [Revocable Photo Links](./sharing.md#revocable-photo-links)). The button is green while the photo has a live link.
- **Album**: add the photo to one of your albums, or to a new one.
- <Since version="1.7.0" /> **Edit**: open the [photo editor](./editing-photos.md) on this photo. Still photos only.
- **Download**: download the original file. When the photo has more than one file (a RAW next to its JPEG, the video of a Live Photo), it opens a list to pick the file from. <Since version="1.7.0" /> On a photo you [edited](./editing-photos.md#downloads-and-sharing), it always opens the list, with **Download edited** and **Download original** first.
- **More**: **Copy image** (still photos, HTTPS only), **Rotate 90° counter-clockwise** and **Rotate 90° clockwise** (still photos), **Hide photo** / **Show photo**, **Archive photo** / **Unarchive photo**, **Open in viewer**, and **Move to trash** / **Restore from trash**.

A photo in the trash, hidden or archived says so above these buttons, with a button to restore it, show it again or unarchive it.

Then each subject has a card, with the same editors as the [details sidebar](#photo-details-sidebar):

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

## Going to a page with the keyboard {#going-to-a-page-with-the-keyboard}

<Since version="1.5.0" /> Anywhere in the app, press `g` and then a letter to go to a page. After `g`, a hint at the bottom of the window lists the letters; it goes away after a moment or on any other key.

| Keys | Page |
|------|------|
| `g` then `p` | Photos |
| `g` then `l` | Library |
| `g` then `s` | Settings |
| `g` then `a` | Admin area (admins only) |
| `g` then `j` | My jobs |
| `?` | The list of keyboard shortcuts |

The account menu shows the same keys next to its pages, and **Keyboard shortcuts** in it opens the list. <Since version="1.8.0" /> The list also has the [keys on a face](./face-recognition.md#keys-on-a-face) of the Faces page. The keys do nothing while you type in a field or while a dialog or the photo viewer is open: the viewer has its own keys, listed below, where `g` toggles fullscreen.

## Keyboard Shortcuts {#keyboard-shortcuts}

| Key | Action |
|-----|--------|
| `←` / `→` | Previous / Next photo |
| `Shift` + `←` / `→` | Jump back / forward 10 seconds (videos only) |
| `Ctrl` + `←` / `→` | Jump back / forward 1 minute (videos only) |
| `Escape` | Close photo viewer |
| `Space` | Play / pause (videos only) |
| `z` | Toggle zoom (still images only) |
| `v` | Toggle the [360° view](#photo-spheres) (photo spheres only); while it is on, the arrow keys look around and `+` / `-` zoom |
| `i` | Toggle sidebar |
| `f` | Toggle favorite (favorites mode) |
| `0` - `5` | Set the star rating, `0` clears it (stars mode) |
| `h` | Hide / unhide photo |
| `a` | Archive / unarchive photo |
| `p` | Open the photo's share link dialog |
| `e` | <Since version="1.7.0" /> Open the [photo editor](./editing-photos.md) (your own still photos) |
| `d` | Move photo to trash |
| `g` | Toggle fullscreen |
| `s` | Start / stop slideshow |
| `t` | Select text in the photo / stop selecting it (only on your own photos where [text was recognised](./text-recognition.md#selecting-text-in-the-photo-viewer)) |
| `Ctrl` + `c` (`⌘` + `c` on macOS) | Copy the photo to the clipboard (still images only; when text is selected, the browser copies the text instead) |

<Since version="1.8.0" /> Opened from a face on the Faces page, `c` and `x` answer for that face: see [Check a face on its photo](./face-recognition.md#check-a-face-on-its-photo).

The `f`, `0`-`5`, `h`, `a`, `p` and `d` shortcuts act on the current photo and are disabled on public (unauthenticated) album pages. `f` does nothing in stars mode and `0`-`5` do nothing in favorites mode.

### Seeking in Videos {#seeking-in-videos}

`Space` starts and pauses a video. Holding `Shift` with the arrow keys jumps ten seconds back or forward, and holding `Ctrl` instead jumps a full minute — the same split VLC makes between a short and a long jump. The plain arrow keys keep moving between photos even while a video is playing, so skipping through a clip never costs you your place in the album. Each jump is confirmed on screen — the player's own control bar stays hidden when you drive it from the keyboard, so there would otherwise be nothing to see.

On macOS, `Ctrl` with the arrow keys is claimed by Mission Control for switching between desktops, so the one-minute jump may not reach the page there; `Shift` is unaffected.

Seeking is unavailable while a video is still being converted for playback: the first time you play a video your browser cannot play as it is, or any video when you have **Convert every video before it plays** turned on in your settings. For as long as that conversion is running the browser is never told how long the video is or how to jump within it, so the player says so rather than ignoring the key.

### Videos your browser cannot play {#videos-your-browser-cannot-play}

Not every browser plays every video. H.265 (HEVC), which most phones record in, plays in Safari, and in Chrome and Edge on a machine with a hardware decoder for it, but not in Firefox or in Chrome without one. Older cameras' formats, such as MPEG-2 or Motion JPEG, play nowhere.

LibrePhotos asks your browser, for each video, whether it can play it. If it can, you get the original at full resolution. If it cannot, the video is converted to H.264 for you as it plays, capped at 720 lines, and kept for the next time you watch it (see [Videos in the settings](./settings/index.md#experimental-options) for how converted copies are stored). A video your browser says it can play but then fails to decode is converted the same way, automatically. You do not need **Convert every video before it plays** for any of this.

This applies to you and to anyone you share a video with who signs in. Visitors to a public album without an account are never served a conversion: they get the original, or a copy without its metadata unless every [Photo details](./sharing.md#photo-details) setting of the link is on.

:::note
<Since version="1.3.0" /> On 1.2.1 and older, a video your browser could not play needed **Convert every video before it plays**.
:::

### The drive with your photos is not connected {#drive-not-connected}

<Since version="1.8.0" /> When you plug the drive in again, [LibrePhotos finds it by itself](./library.md#external-drive). LibrePhotos keeps smaller copies of your photos on your computer. So you can look through them and search them while your external drive is unplugged. The original files are only on the drive. Without the drive you cannot play a video, zoom into the original, edit a photo or see all its metadata. LibrePhotos then says that the drive is not connected. Plug it in and click **Try again** or **Retry**. Nothing was deleted.

When another drive is there in its place, LibrePhotos says *This looks like another drive, not the one with your photos.* Plug in the drive with your photos. If you copied your photos to a new drive, [scan your photos](./library.md#scan-photos-file-system) once. When all of them are on the new drive, LibrePhotos uses it from then on.

### HDR Videos {#hdr-videos}

Most phones record video in HDR by default: iPhones in Dolby Vision, most Android phones in HLG. Wherever LibrePhotos converts such a video — the gallery thumbnails, and playback whenever it is converted (see [Videos your browser cannot play](#videos-your-browser-cannot-play)) — it maps the picture down to ordinary SDR colours, so it looks like itself instead of washed out and grey.

In the photo grid, an HDR video carries an **HDR** badge next to its duration. Whether a video is HDR is worked out once, when the scan adds it, together with its codec and pixel format. Videos that were already in your library before this existed are checked by the **Probe videos** job, which runs by itself after your next scan and rebuilds the thumbnails of the HDR ones, and of any 10-bit or 4:2:2 ones, so thumbnails that looked washed out or did not play are corrected then. See [Job System](./job-system.md#probe-videos).

:::note
The HDR badge, the scan-time check and **Probe videos** are new in 1.3.0. 1.2.0 and 1.2.1 already mapped HDR videos to SDR, but could turn bright skies and highlights flat white; older releases converted them washed out.
:::
