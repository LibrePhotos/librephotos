---
title: "Viewing photos"
description: "The timeline and the other lists of your photos: favorites, hidden and archived photos, videos, folders and more."
sidebar_position: 2
---

## Photo Views {#photo-views}

LibrePhotos provides several ways to browse your photo library. You can switch between views using the sidebar (the tabs at the bottom of the screen on a phone) or the dropdown in the title of the **Photos** page, which also holds Recently added, Memories, Hidden and Archive. The command palette (`Ctrl+K`) opens every view below.

One photo in full size is under [Photo viewer](photo-viewer.md), its date, place and tags under [Photo details](photo-details.md), and the keys under [Keyboard shortcuts](keyboard-shortcuts.md).

### Buttons in the page header {#header-buttons}

The buttons at the right of a page's header, such as the media type, **Sort** and **Select**, show their names on a computer and only their icons on a phone. Hover over or focus an icon to see its name.

<Since version="1.7.0" /> They also turn into icons on a wider screen when their names would leave the page's title too little room, for example on a tablet or in a narrow window with the sidebar open, so a long title such as a search for several words stays readable.

<Since version="1.9.0" /> On a computer, a page opened from a list, such as an album, an event, a search or something shared with you, has a round back arrow before its title. It takes you back the way you came. If you opened the page from a link, it takes you to the list the page belongs to, for example **Sharing** for a shared library. A job's page has its own **Back** link instead.

### Timeline (Home) {#timeline-home}

The default view showing all your photos grouped by date, from newest to oldest. A **scroll scrubber** on the right edge lets you quickly jump to any date — click or drag it to navigate through large libraries.

<Since version="1.9.0" /> The count under a title, such as *211 photos · 17 days*, counts only the days with a date: the **Without timestamp** group at the end is not a day.

#### Newest or oldest first {#photo-order}

<Since version="1.5.0" /> To read your photos the way they happened, for example a holiday from the first day to the last, pick **Oldest first** under **Order** in the view options (**View options…** in the **⋯** at the right of the page header, or the **View options** button on a page with no other actions). The order is by date taken, not by when a photo was added, and it changes nothing on your photos or in your albums. It is saved to your account, so your other devices and browsers follow it, and it applies to every list grouped by day:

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

#### What the timeline shows {#filtering-the-timeline}

<Since version="1.9.0" /> Under **In my timeline** in the **View options** at the right of the page header, switch off what you do not want to see every day: **Photos**, **Videos**, **Screenshots** or **Documents** (see [Fixing a wrong category](./photo-details.md#category)). Photos and videos cannot both be off.

The choice is saved to your account as you change it, and your other browsers follow it. It applies to the main timeline only. Favorites, Hidden, Trash, albums, folders, people, places and public pages still show everything, and search still finds everything.

<Since version="1.9.0" /> Below them, **Picks only** shows only your [picks](#flags-and-labels), switching off **Rejected** hides your rejects, and a colour shows only the photos with that label (click it again to show all). Photos from libraries others share with you have none of your flags and labels: **Picks only** and a colour leave them out.

Selecting all photos on the timeline selects only what it shows, so **Select all** followed by **Move to trash** never reaches the screenshots or documents you switched off.

To look for particular photos, for example only the favorites or those of one lens, use the [search filters](./search.md#filter-without-words).

Up to 1.8.0, the timeline had a **Filter** button with **Save as default** instead. A default you saved there carries over; if it shows favorites only, the view options have a **Favorites only** switch to turn that off.

### Favorites {#favorites}

Photos you've marked as favorites. To favorite a photo, click the star icon in the lightbox toolbar (or press `f`), or use the selection actions menu. The star turns yellow once the photo's rating reaches the **Stars that make a favorite** value in your user settings.

<Since version="1.9.0" /> Removing a favorite gives the photo back the rating it had before it became one: a 2-star photo has 2 stars again. Without an earlier rating, or if the photo came into LibrePhotos as a favorite, the rating becomes 0. Adding it again gives back the rating it had as a favorite, so a 5-star photo from Lightroom or digiKam has 5 stars again. If you set the stars yourself in between, or another program did, LibrePhotos goes by that newer rating.

The message after a change (favorites, hiding, archiving, making photos public) has an **Undo** button for 8 seconds. <Since version="1.8.0" /> Undoing a change to the favorites puts back the star ratings the photos had, also a rating that only another program gives, such as "rejected" (-1) from Adobe Bridge or darktable. A photo you rated again since keeps its new rating, and a message says so. When the server does not answer an undo within 30 seconds, a message says that it is not confirmed yet. Star ratings and favorites are saved one after the other, so while the server does not answer one, the next waits for up to 30 seconds.

#### Rating photos with stars {#rating-photos-with-stars}

<Since version="1.4.0" /> Set **How you mark your best photos** to **Stars** in [Settings](./settings/index.md#metadata-options) to rate photos from 1 to 5 stars instead of marking favorites:

- In the photo viewer, five stars replace the favorite star in the toolbar, and on the [photo page](photo-details.md#photo-page) a **Rating** tile replaces **Favorite**. Click a star to set the rating, click the current rating again to clear it, or press `1` to `5` (`0` clears it). On a photo someone shared with you, the stars show the owner's rating and cannot be changed.
- In the grid, a rated photo shows its rating, such as **4 ★**, in the top-right corner. Unrated photos show nothing.
- To rate several photos, select them and choose **Set rating** from the selection actions menu. **Set rating** is not available after **Select all**: select the photos one by one instead.

The rating is the same 0-5 rating that is read from and written to the file's metadata, so it matches what the mobile app and other photo tools show. Photos at or above **Stars that make a favorite** still appear on the Favorites page.

#### Picks, rejects and colour labels {#flags-and-labels}

<Since version="1.9.0" /> For sorting out a shoot the way Lightroom, digiKam or darktable do it, every photo can be a **pick** or a **reject**, and can carry one colour label: red, yellow, green, blue or purple. They come next to the rating, not instead of it.

The controls for them appear by themselves once a photo in your library has a pick, a reject or a colour label, for example from Lightroom or digiKam. Before that, they are hidden; to use them from the start, set **Picks and colour labels** to **On** under [Settings > Photos](./settings/index.md#photos).

- In the photo viewer, the flag button next to the rating sets them. Or press `Shift` + `P` to pick, `x` to reject and `u` to unflag, and `6` to `9` for red, yellow, green and blue; pressing the key of the current label again removes it.
- To flag or label several photos, select them and choose **Flag and label** from the selection actions menu. It also works after **Select all**.
- A rejected photo stays where it is, and is not moved to the trash. To keep rejects out of sight, switch off **Rejected** in [what the timeline shows](#filtering-the-timeline).

Flags and labels are read from the photo's file and written back to it like the rating (see [EXIF and XMP metadata](./exif-data.md#what-librephotos-writes)). Only you see them: people you share photos with do not.

### Hidden {#hidden}

Photos you've hidden. Hiding a photo takes it out of every view (the timeline, albums, people, places, search and folders) without deleting it; this page is the only place it still shows. To hide photos, select them and choose **"Hide"** from the selection actions menu. To keep a photo in your albums but off the timeline, archive it instead (see [Hidden or archived?](#hidden-or-archived)).

### Archive {#archive}

<Since version="1.4.0" /> Photos you've archived. Archiving takes a photo off the main timeline and out of [Memories](./memories.md), and nothing else: it stays in its albums, on the people and places pages, in folders and in search. Use it for photos you have sorted into albums and no longer want to scroll past, or for receipts and other photos you want to keep but not see every day.

- To archive photos, select them and choose **Archive** from the selection actions menu (the ⋮ button). **Unarchive** in the same menu puts them back on the timeline. Both work after **Select all** too.
- In the photo viewer, **Archive photo** in the **⋮** (**More actions**), or the `a` key, archives the photo you are looking at, or unarchives it. On the [photo page](photo-details.md#photo-page) it is under **More**.
- Open the Archive page from the Photos header dropdown (after **Hidden**) or by searching for "Archive" with `Ctrl` + `k`. It has the same [media filter](#media-filter) as the Hidden page.
- In albums, search and the other views, an archived photo has a small archive mark in its top right corner, so you can see why it is not on your timeline.

#### Hidden or archived? {#hidden-or-archived}

| Where the photo shows | Archived | Hidden |
| --- | --- | --- |
| Timeline (Photos) | No | No |
| Memories | No | No |
| Albums, events | Yes | No |
| People, places, things, tags | Yes | No |
| Search | Yes | No |
| Folders | Yes | No |
| Favorites, Videos, Screenshots and the other views on this page | Yes | No |
| Its own page | Archive | Hidden |

A photo can be hidden and archived at the same time; then it is hidden, and shows only on the Hidden page until you unhide it. Neither one deletes the photo or changes its file.

### Recently Added {#recently-added}

Shows only your most recent batch of imports — the photos whose *added* date falls on the same calendar day as the most recently added photo in your library. They appear in a single flat grid under one **"Added on …"** line in the page header; there is no per-day grouping. Older imports are not listed here — use the Timeline to browse your whole library. With a [media filter](#media-filter), the page shows the latest day a matching photo was added, for example the last day you imported videos.

<Since version="1.8.0" /> With a SQLite database the page also opens when more than about 32,000 photos were added on that day, for example after the first scan of a large library.

### Photos Only {#photos-only}

Shows only still photos, filtering out all videos.

### Videos Only {#videos-only}

Shows only video files, filtering out all still photos.

<Since version="1.7.0" /> The header's **Sort** button picks the order: **Newest first** or **Oldest first** for the days, which start in your [photo order](#photo-order), or **Largest files first** and **Smallest files first**. The size orders list the videos by file size as one flat list instead of day groups, and each tile shows the file's size, handy for finding the videos that take the most space. At most the 1,000 largest or smallest videos are listed, and when there are more the count under the title says so (*4,250 videos · 1,000 largest shown*). <Since version="1.8.0" /> **Select the loaded photos** then selects the listed videos only, and the selection bar says *1,000 of 4,250 selected*. While there are no videos, the page shows no **Sort** button. Since the Sort button decides, the view options of the Videos view have no **Order**.

### Screenshots and Documents {#screenshots-and-documents}

**Screenshots** lists the photos detected or marked as screenshots. **Documents** lists the photos of receipts, letters, forms and other paper (see [Documents](./text-recognition.md#documents)). Open them from the command palette (`Ctrl+K`), or pick them under **Type** in the [search filters](./search.md#the-filter-bar). <Since version="1.9.0" /> Up to 1.8.0, Photos, Videos, Screenshots and Documents were also in the menu of the page title. When a photo is in the wrong one, change its [Category](./photo-details.md#category).

:::note
<Since version="1.4.0" /> This applies to the Documents page.
:::

### Filtering a list by media type {#media-filter}

Recently Added, Hidden, Archive and Trash have a media button in the page header. It names what the page shows: **All media**, **Photos only**, **Videos only**, **Screenshots only** or **Documents only**. Click it to pick another. While a filter is on, the button is highlighted, the header says what the page shows, and **Show all** next to it goes back to all media. On a phone the button is an icon with a dot while a filter is on.

<Since version="1.9.0" /> On favorites, albums, people, places, things, tags and folders, use the filter icon in the search field instead: it [searches only that page](./search.md#filter-without-words), by type, camera, date and more. Up to 1.8.0, these pages had the media button too.

The choice is part of the page address (for example `?media=videos`), so it survives a reload and can be bookmarked. Every page starts with all media: [what the timeline shows](#filtering-the-timeline) never applies here.

Selecting all photos on a filtered list selects only what it shows. In Trash, filter to **Videos only**, then **Select all** and **Delete permanently** removes the trashed videos and leaves every other photo in the trash.

### Without Timestamp {#without-timestamp}

Photos that don't have a date/time in their EXIF metadata. Useful for finding and fixing photos with missing timestamps.

<Since version="1.4.0" /> To give them a date, select them and choose **Edit info → Change date and time…** from the selection actions menu, then **Set** (see [Changing the date of many photos](photo-details.md#changing-the-date-of-many-photos)).

### Without Location {#without-location}

<Since version="1.4.0" />

Photos that have no GPS coordinates, oldest added first. Open a photo and set its location from the [Location](photo-details.md#location) section of the details sidebar; once it has coordinates it leaves this view. A photo whose coordinates could not be turned into a place name still has a location, so it is not listed here.

To give many of them one place, select them and choose **Edit info → Set location…** from the selection actions menu (see [Setting the location of many photos](./places.md#setting-the-location-of-many-photos)). **Select all** reaches every photo on the page, not only the ones loaded so far.

### Not in an Album {#not-in-an-album}

<Since version="1.4.0" />

Your photos that are in none of your own albums, newest first, so you can see what is left to sort. An album another user shares with you does not count: a photo of yours that is only in their album still shows up here. Hidden and trashed photos are left out.

Open it from the command palette (`Ctrl+K`, "not in an album"), or pick **Not in an album** under **Type** in the [search filters](./search.md#the-filter-bar). <Since version="1.9.0" /> Up to 1.8.0, this view, **Without Timestamp** and **Without Location** were also in the menu of the page title. Select photos and add them to an album from the selection actions; they leave the list once it refreshes. **Select all** reaches every photo on the page, not only the ones loaded so far.

### My Public Photos {#my-public-photos}

Photos you've marked as publicly visible, accessible at your public profile URL.

### Folders {#folders}

Browse your photos by filesystem directory structure. The root view shows the subfolders of your scan directory, each with a count of the photos inside it (including photos in nested subfolders). Click into any folder to see its photos and subfolders. Only folders that contain indexed photos are listed — folders that are empty, hidden (names starting with `.`), or not yet scanned will not appear.

---

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.8.0**

- [Favorites](#favorites): Removing a favorite always set the rating to 0.

**Up to 1.7.0**

- [Favorites](#favorites): A 5-star photo you removed from the favorites and added again came back with just enough stars to be a favorite.
- [Recently Added](#recently-added): With a SQLite database, the page showed an error when more than about 32,000 photos were added on one day.

**Up to 1.6.0**

- [Buttons in the page header](#header-buttons): On a tablet, or in a narrow window with the sidebar open, the title was squeezed to a few letters per line.

**Up to 1.4.0**

- [Newest or oldest first](#photo-order): Every list was newest first.

**Up to 1.3.0**

- [Archive](#archive): Photos could not be archived.
