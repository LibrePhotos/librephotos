---
title: "Library and search"
description: "The desktop app's library: adding folders, the timeline that keeps up with changes, and searching by name, folder, date, camera, lens, exposure, location, caption and keyword, with suggestions, filters and sort."
sidebar_position: 3
---

The library shows the pictures and videos in the folders you add, newest first (or in the order you pick), grouped by day. Files stay where they are: nothing is copied or moved, and the library keeps up when you add, change, rename or delete files in those folders.

<Since version="1.8.0" /> The library also keeps up when another app saves a picture by writing a new file and putting it in place of the old one, as many editors do: the picture stays in the library with the rating, caption, keywords and date you gave it **Only in this app**. A download that finishes under its final name appears, a rating or keyword another app saves in an XMP sidecar next to the picture shows up, and when your computer reports that it could not keep track of every change in a folder (for example after copying thousands of files at once), the app reads that folder again. Windows does not always report that, and Linux watches only a limited number of folders, so there the app also reads each folder again every 15 minutes, looking only for files that changed. Renaming a picture by changing only upper and lower case (`IMG_1.JPG` to `img_1.jpg`) keeps it in the library once, with its details.

## Adding folders {#adding-folders}

Click **Add a folder** in the sidebar (or on **Folders**) and pick a folder. Its subfolders are part of it. A folder inside one you already added is not added twice, and adding a folder that contains folders you added before merges them into it.

**Folders** lists your folders with how many pictures each has. **Remove from library** takes a folder's pictures out of the library and its search; the files themselves stay.

While the app reads a new folder, the pictures appear as they are found, then their dates, sizes, cameras, ratings, captions and keywords fill in. A picture without a date taken sorts by the time the file was last changed.

From a picture in the viewer, **Add this folder to library** in the **⋮** menu adds the folder it is in.

How the app reads and watches folders is described for developers in [Development: Desktop app](../../development/desktop.md#file-seams).

## The timeline {#the-timeline}

**Photos** shows every library picture (other [views](#views) are a click on the title away); a folder in the sidebar shows only that folder. Click a picture to open it in the [viewer](./viewer.md), where `←` and `→` move through the same list. <Since version="1.9.0" /> In a narrow window, **Select**, **Filter**, **Sort** and the other buttons move under the page title instead of squeezing it; up to 1.8.0 the title could break in the middle of a word.

<Since version="1.9.0" /> The timeline works like the LibrePhotos web app's:

- **Day headers** stay at the top while you scroll through a day.
- **The scroll bar** on the right appears when you point at it or scroll a long way. Drag it to jump through the years: it shows the year or month marks and the day you are at. Click a mark to jump there.
- **Filter** shows only photos or only videos, only your favourites (pictures rated at or above the favourite rating of your server account, 4 stars without one) or only RAW files. **Save as default** keeps the filter for the next time you open the app; **Reset to default** goes back to it.
- **Sort** shows the newest or oldest first, or the largest or smallest files first. Sorted by size, the pictures are not grouped by day, and a file whose size the app has not read yet is left out until it has. The app remembers the order.
- **View options** (the sliders button) sets the **Photo size**: lower makes the thumbnails bigger. The app remembers it.
- **Tile badges**: a star on a favourite, `RAW` on a RAW file, a video's length, and while a server is connected whether the picture is backed up. Pictures found only on the server show a blurred preview until their thumbnail loads.
- <Since version="1.9.0" /> **Stacks**: a picture and its RAW file show as one tile, and so does a burst; see [Duplicates and stacks](#duplicates-and-stacks).

<Since version="1.9.0" /> A video's length, size, camera and date are read from the file (MP4, MOV, MKV, WebM and AVI). Videos that were already in the library are read again once, in the background; if you close the app, it goes on at the next start. When a drive or network folder goes away while its files are read, the app keeps what it knew and tries again later; the same goes for a picture or video that another program keeps locked.

## Selecting photos {#selecting-photos}

<Since version="1.9.0" /> Select photos to change many at once, as in the LibrePhotos web app:

- **Select** in the toolbar starts selecting; then a click on a photo picks it or leaves it out. Pointing at a photo shows a round check in its corner: a click on the check starts selecting with that photo. `Shift`+click picks every photo between the one you picked last and this one. `Ctrl+A` (`⌘A` on a Mac) selects every photo shown, and `Esc` or **Done selecting** (the ✕) ends selecting. The selection stays while you scroll, and photos that leave the list (a filter, a deleted file) leave the selection.
- **The selection bar** shows how many photos are selected, with **Select all** or **Deselect all**, and the actions: **Favourite** (the star), **Add to album** (the +), **Move to trash** and **Photo actions** (⋮), which has **Favourite** or **Unfavourite**, **Set rating** (5 to 1 stars or **No rating**), **Change date and time…**, **Set location…**, **Show in Explorer** (**Show in Finder** on a Mac, **Show in folder** on Linux) for a single photo, <Since version="1.9.0" /> **Hide** or **Unhide**, **Archive** or **Unarchive**, and **Move to trash**.
- **Change date and time…** either **Shift**s every selected photo by the same amount (days, hours, minutes and seconds, earlier or later; **1 h earlier** and **1 h later** fix a camera left on summer time), keeping their order, or **Set**s one date and time for all of them. It shows the oldest and newest photo before and after the change. A photo without a date is left alone by **Shift**.
- **Saving**: every change goes through the same save as a change of one picture in the viewer: into the place [Settings](./settings.md) picks (next to the photo, into the photo file, or only in this app), and to your LibrePhotos server while you are signed in. Two photos are saved at a time; a bar shows how far it got, and **Stop** ends it after the photos being saved. While it runs the bar stays, even if you leave the library and come back. Photos that already have the value are left as they were. Videos are changed too; their edits go into an XMP sidecar next to them. Afterwards only the photos that could not be saved or were not reached stay selected, so trying again never changes a photo twice. Photos that share one sidecar, such as `IMG_1.CR2` and `IMG_1.JPG` with `IMG_1.xmp`, are changed once, so a shift does not move their date twice. A file whose details cannot be read at the moment is left alone and reported. A photo that changed in another app after it was read is not saved; try again. If a photo was saved but could not be sent to the library or to LibrePhotos yet, the message says so, and the app tries again for about a quarter of an hour while it stays open. If the photo changes in another app in the meantime, or the last try fails, a message tells you; edit the photo again to send it.
- <Since version="1.9.0" /> **Add to album** adds the selected photos to one of your [albums on this computer](./albums.md#albums-on-this-computer) or a new one, with no server. While a server is connected it asks whether the album is on **This computer** or on **LibrePhotos**; on the server it adds the selected photos that are on your LibrePhotos server to one of your albums or a new one, also photos you edited after they were backed up. Looking them up shows the same bar with **Stop**. Photos LibrePhotos does not have are left out, and the message at the end says how many were added, how many are not on LibrePhotos and how many failed.
- <Since version="1.9.0" /> **Move to trash** moves the photos to the app's [Trash](#trash) without asking; **Undo** in the message puts them back. **Hide**, **Unhide**, **Archive** and **Unarchive** also have **Undo**. See [Hidden, archived and deleted photos](#hidden-archived-trash).

## Views {#views}

<Since version="1.9.0" /> Click the **Photos** title to switch views, like on the web:

- **Photos**: every library picture.
- **Without timestamp**: pictures and videos with no date taken, in one list without day headers. A file shows here once its details have been read.
- <Since version="1.9.0" /> **Without location**: pictures and videos with no position, to find the ones to give a place with **Set location…**. A file shows here once its details have been read.
- **Recently added**: the newest files in your library first, grouped by the day they were added (*Added on ...*). A file keeps that day when it changes, is renamed or is moved to another folder of the library, also while the app is closed. Files that were in the library before 1.9.0 count as added on the day their folder was added.
- **Memories**: see [Memories](#memories).
- <Since version="1.9.0" /> **Hidden** and **Archive**: see [Hidden, archived and deleted photos](#hidden-archived-trash).
- **Favourites**: the pictures rated at or above the favourite rating.
- **Videos**: only videos.
- <Since version="1.9.0" /> **Screenshots**: pictures the server's rules take for screenshots. A file counts when its name starts like a screenshot's in English, German, Spanish, French, Russian or Japanese (`Screenshot_2024-…`, `Screen Shot …`, `Bildschirmfoto …`, `Captura de pantalla …`, `Снимок экрана …`, `スクリーンショット …`), when it is in a folder called `Screenshots`, or when it is a PNG with no camera, exposure or location in its metadata. A file shows here once its details have been read.
- <Since version="1.9.0" /> **Documents**: receipts, letters, forms and other pictures of paper, by the server's rules. A receipt, document, invoice, business card, identity document or book page that [smart search](#smart-search) sees is enough. Otherwise two of these hints must come together: the text covers a good part of the picture; the text has a price and a word such as *Total*; smart search sees a ticket, a menu, a whiteboard or a handwritten note. So [text in pictures](#text-in-pictures) alone finds receipts with a lot of text, but no letters or forms: for those, turn on smart search too. Without either of them the view stays empty and says so. Memories leave documents out.

The filter, sort (not for Recently added) and photo size work in every view. Clicking **Photos** in the sidebar goes back to all photos.

## Hidden, archived and deleted photos {#hidden-archived-trash}

<Since version="1.9.0" /> As in the LibrePhotos web app, you can put photos aside without a server. The app keeps these marks in its own database, never in your files, and keeps them when a file is renamed or moved inside the library (a copy does not take them).

- **Hide** a photo to keep it out of sight: it leaves the timeline, every view, search, Memories, places and your albums, and shows only in the **Hidden** view (Photos title > **Hidden**). **Unhide** brings it back.
- **Archive** a photo you have sorted: it leaves the timeline and Memories, and stays in its folder, in the other views (**Favourites**, **Videos**, **Recently added**, **Screenshots**, **Documents**), in search, places and albums. The **Archive** view lists archived photos; **Unarchive** puts one back on the timeline.
- Both are in the selection bar's **Photo actions** (⋮) and in the viewer's **⋮** menu (**Hide photo**, **Archive photo**). They also hide or archive the photo on your LibrePhotos server, so it is hidden in the web app and on your phone too; what you change while signed out is sent when you sign in again; a photo that is backed up later is hidden or archived there right after its upload. Photos in the Trash are not backed up.

### Trash {#trash}

**Delete** in the viewer (`D` or `Del`) and **Move to trash** in the selection bar move a library photo to the app's **Trash** (in the sidebar). The file stays where it is, and the photo leaves the timeline, the views, search, Memories, places and albums. Right after deleting, **Undo** in the message puts it back.

- In the Trash, select photos and **Restore photo** (the arrow), or **Move to Recycle Bin** (**Move to Trash** on a Mac and on Linux) to send their files there now. Opening a photo of the Trash shows **Restore photo** (`D`) in place of **Delete**.
- **Empty trash** sends the files of every photo in the Trash to the Recycle Bin, where you can still restore them, also photos a filter hides. It asks first.
- Photos that have been in the Trash for 30 days move to the Recycle Bin by themselves: when the app starts, and every 6 hours while it runs. While the computer's clock is set back (up to a day before a photo was deleted), nothing moves. A photo whose file was deleted in another app leaves the Trash.
- The clean-up never deletes a file for good: it only moves files the app can confirm the Recycle Bin takes. On Windows a file may skip the Recycle Bin when its drive has none (USB sticks, memory cards, network drives and folders, CDs, drives made with `subst`), when the Recycle Bin is turned off for the drive, or when the file is bigger than the Recycle Bin. Those stay in the Trash for you to empty: **Empty trash** and **Move to Recycle Bin** say how many files may be deleted for good and that it cannot be undone. A picture outside the library, opened from Explorer, always asks before it is deleted in such a case.
- When another app saves a different file under the name of a photo in the Trash, the new file leaves the Trash and is not emptied.

A photo that is hidden and deleted shows in the Trash. A file the app was not watching when it was moved (the app was closed) keeps **Hide** and **Archive** but leaves the Trash.

## Memories {#memories}

<Since version="1.9.0" /> Above the timeline, **Memories** shows a row of cards for the pictures you took around this day in earlier years, one card per year (*2 years ago*), each with its cover, day and number of photos. A favourite still is the cover. When no earlier year has pictures within three days of today, the cards show this month in earlier years instead (*August 2019*). Only pictures with a date taken count.

Click a card to open its pictures in the viewer. **See all** opens the **Memories** view with the pictures of every card in the timeline. To hide the row, turn off **Show memories above the timeline** in [Settings](./settings.md#photos).

## Duplicates and stacks {#duplicates-and-stacks}

<Since version="1.9.0" /> The app finds copies, look-alikes, RAW+JPEG pairs and bursts in your folders by itself, without a server, the way the LibrePhotos server does:

- **RAW+JPEG pairs**: a RAW file next to a picture with the same name in the same folder (`IMG_1.CR3` and `IMG_1.JPG`) shows as one tile, the picture, with a `RAW` badge. In the viewer's info panel, **+1 format** under **File** lists the other file. Only RAW files pair this way: a Live Photo video or a PNG next to a JPEG with the same name stays its own tile.
- **Bursts**: pictures your camera marked as a burst or a numbered sequence (read from Canon, Panasonic, Sony and Fujifilm cameras), or whose names say they are one (`IMG_20151009_143426_BURST1.jpg`, `00001IMG_00001_BURST20200302155220435_COVER.jpg`, `20200115_123456_001.jpg`), show as one tile with a stack badge and the number of pictures. Frames more than 2 seconds apart are separate bursts, and so are two cameras and two folders, so a backup copy of a burst stacks on its own. Of two copies of the same file in one folder, only one joins the burst. The tile shows the middle frame; open it to see every frame, one after the other. The info panel shows the frames under **Stack**. A view that does not show the stack tile still lists the frames that belong in it, for example a favourite frame in **Favourites**, or a RAW file rated on its own. Moving a stack tile to the Trash, hiding, archiving, rating or favouriting it does that to every frame and RAW file of the stack; after the Trash, Hide or Archive, **Undo** puts them all back. Hidden photos and photos in the Trash join no stack.
- **Duplicate photos** in the sidebar lists exact copies (the same file content, found by its MD5) and visual duplicates (pictures that look the same, for example a smaller copy, found by comparing a fingerprint of each picture). Click a group to compare its pictures side by side with their size, resolution, camera, date and file type. The app picks the copy to keep: the largest resolution, then the original format (RAW before TIFF or PNG, before HEIC, before JPEG), then the biggest file. **Select** another one if you like, then **Keep selected & trash others** moves the others to the app's [Trash](#trash); **Undo** in the message puts them back. It skips a file that changed since it was compared. Hidden photos and photos in the Trash join no group. **Not duplicates** hides the group; it stays under **Dismissed**, also after one of its files is gone. When a new look-alike joins it, the group shows again. A picture that has a copy shows **Duplicates** with the other copy's path in its info panel.

The app reads every picture once in the background to find them, which a bar on **Duplicate photos** shows. Pictures that were already in the library are read once more after the update.

## Searching {#searching}

Type in the search field at the top. Every word must match the start of a word the picture is known by:

- its file name and extension (`IMG_2041`, `cr3`),
- its kind (`raw`, `video`, `photo`),
- the folder words below the folder you added (`holiday 2019`),
- the date taken (`2023`, `march`, `mar`, `2023-03`, `2023-03-15`), or `undated`,
- the format, camera and lens (`heic`, `canon`, `r5`, `24-105`),
- the caption and keywords you or another app gave it (see [Editing a picture's details](./editing.md)),
- <Since version="1.9.0" /> the text in the picture itself, when [text in pictures](#text-in-pictures) is on.

So `march 2023 canon` finds the pictures taken in March 2023 with a Canon camera, and `birthday` finds the ones whose caption or keywords say so.

Without [smart search](#smart-search) the app does not look at what is in a picture: without a server, `dog` finds only pictures whose file name, folder, caption or keywords have a word starting with *dog*. Month names are in English.

When a server is connected, the server's search runs as well, which finds people, things, places and captions the server knows about. **All**, **This computer** and **LibrePhotos** choose which results to show. <Since version="1.9.0" /> While the server is still being asked, **All** and **LibrePhotos** show no number yet, instead of 0.

<Since version="1.9.0" /> A picture that is only on the server opens in the viewer, like one on this computer: see [Photos that are only on the server](./server.md#photos-only-on-the-server).

### Suggestions, filters and sort {#search-filters}

<Since version="1.9.0" /> Search works like the LibrePhotos web app's:

- **Suggestions** open under the search field as you type. Without a server they are the folders, places, things (with [smart search](#smart-search)), file names, keywords and cameras that match; with a server they are the server's **People**, **Places**, **Things** and **Albums**, and a few example searches. **Search for "…"** is always first. Arrow keys and Enter pick one; Esc closes the list, and Esc again clears the search.
  - A keyword or example searches for its words. A folder adds a **Folder** filter: only the pictures in that folder, on this computer. A file name opens that picture. A camera adds a **Camera** filter, and a person adds **With Anna**: only photos with that person, from the server.
  - A place, thing or album shows its photos, the ones on this computer first, with a chip under the title that closes it.
- **Filter** narrows the results by **Camera**, **Rating** (**Favorites only** or a number of stars or more), **Taken** (**This year**, **Last year**, **Last 12 months**, or **On or after** and **On or before**) and **File** (**Photos**, **Videos** or **RAW**). Each active filter shows as a chip under the title, with a button that removes it; **Clear all** removes them all and keeps the words. Filters work without words too, for example every RAW file from last year. They apply to the pictures on this computer and, with a server, to the server's search. **Camera** is the camera model, as on the server. **Taken** leaves out pictures without a date. **Photos** and **Videos** go by the main file; **RAW** on this computer matches the RAW files themselves, and on the server the photos that have a RAW file. If the server refuses a filter, for example a start date after the end date, the page says why and offers **Clear filters**.
- <Since version="1.9.0" /> The **Filter** panel has the web app's sections, in its order: **People** (with a server, **Add a person**: photos with all of them together), **Camera** (**Maker**, **Camera** and **Lens**, listing the values of your pictures on this computer and on the server, most used first), **Exposure** (**ISO**, **Aperture**, **Focal length**, **35 mm equivalent** and **Shutter speed**, each with a **Min** and a **Max**, some with one-click bands such as **400 to 1,600** or **1/500 s or faster**), **Rating**, **Taken**, **Location** (**Has location** or **No location**) and **File** (with **File extension**, for example `cr3`). A range includes both ends; type the aperture as an f-number (`2.8`) and the shutter speed as a time (`1/250` or `2 s`). Every filter means the same on this computer as on the server: **Maker**, **Camera** and **Lens** match the whole value, ignoring upper and lower case; a picture without a value, for example one without an ISO, never matches a range; **Has location** needs both coordinates, and a position of exactly 0, 0 counts as none; **File extension** is the end of the file name. A video's camera, lens, exposure and location come from what the camera or phone wrote into the file; many videos hold only the camera, and some nothing. After the update the app reads the details of the pictures and videos already in the library once more, without hashing or uploading them again; until then the new filters find them only on the server.
- <Since version="1.9.0" /> With a server, the people, places and things whose names match your words show as chips over the results (*beach* shows the **Beach** thing). Click a person to show only photos with them, or a place or thing to see its photos.
- **Sort** shows the **Best match** first (the default when you typed words), or the **Newest first** or **Oldest first**. Sorted by best match, the results are not grouped by day.
- **Explore**: click the empty search field and pick **Explore**. With a server connected it shows the people, places and things the server found in your library; click one to see its photos. <Since version="1.9.0" /> Without a server it shows the [places](#places) of the pictures on this computer, and with [smart search](#smart-search) their things.

### Smart search {#smart-search}

<Since version="1.9.0" /> Turn on **Smart search** in [Settings](./settings.md#smart-search) to find pictures by what they show, without a server: `dog on a beach` finds such pictures even when no word of their name, folder or keywords says so. It uses the same model as a LibrePhotos server (OpenCLIP ViT-B/32), so it finds what the server finds. Search words work best in English.

- After the download, the app looks at every picture in the library once, newest first, from its file on your computer; on Windows also at a frame of every video. The library footer shows **Looking at … photos…** while it works; a picture you change is looked at again. Hidden and deleted pictures are skipped, and pictures on a drive that is not connected wait until it is back. On a Windows laptop running on battery it works more slowly.
- A search shows the pictures whose words match and the pictures that look like your words in one list, the best matches first (**Best match**), as on the server: both lists are merged by their ranks, and a picture that looks too little like the words is left out. **Newest first** and **Oldest first** sort the same pictures by date.
- **Things**: the app names the objects and scenes it sees in each picture (*beach*, *dog*, *receipt*) with the server's list of things and its rules. They show in the [info panel](./viewer.md#the-info-panel), on **Explore** and **Albums**, in the suggestions as you type, and as a search word. Click a thing to see its pictures. Thing names are in English.

### Text in pictures {#text-in-pictures}

<Since version="1.9.0" /> Turn on **Text in pictures** in [Settings](./settings.md#text-in-pictures) to find pictures by the words in them (signs, receipts, screenshots, letters) and to [copy text from a picture](./viewer.md#select-text-in-a-photo), without a server. It reads with the same models as a LibrePhotos server ([text recognition](../text-recognition.md)).

- After the download, the app reads every picture in the library once, newest first, from its file on your computer, about one to two seconds per picture. The library footer shows **Reading text in … photos…** while it works; a picture you change is read again. Videos, hidden and deleted pictures are skipped, and pictures on a drive that is not connected wait until it is back. On a Windows laptop running on battery it works more slowly. You can use the app meanwhile, and close it: it goes on at the next start.
- A search finds whole words, as on the server: `invoice` also finds *invoices*, `inv` finds neither. Several words may come from different places, for example one from the folder name and one from the picture. Filters apply as to any search.
- It reads Latin letters (with accents), Chinese and Japanese, printed better than handwritten. Chinese and Japanese have no spaces between words, so a search finds a line only by everything up to the next space or punctuation mark, not by a word inside it. It does not read Cyrillic, Greek, Arabic or Korean.
- Text is read from your original picture. Very small text in a large photo can be missed.
- **Similar photos**: the info panel of a picture in the library shows the pictures that look most like it, with the server's threshold.

While a server is connected, its people, places and things are shown on **Explore** and **Albums**, and a picture that is on the server shows the server's similar photos.

### Places {#places}

<Since version="1.9.0" /> The app names the place of every picture with a position, on your computer and without a server: the nearest town within 50 km, as a LibrePhotos server does by default (see [Location](./viewer.md#location)). After an update or when you add a folder, the library footer shows **Naming places…** while it works through the pictures; a picture you give another location is named again. When an update brings a newer list of towns, the app names every picture again, showing the older names until then. If the names cannot be looked up, the footer says **Place names could not be looked up**. As on the server, country names are in English, and towns and regions keep their GeoNames names (*Zürich*, *Île-de-France*); a search finds them with or without accents (*zurich*).

- **Search** finds pictures by their town, district, region or country (*zermatt*, *valais*), and the suggestions list the matching towns and countries under **Places**. Picking one adds a place chip: only the pictures taken there.
- **Explore** without a server shows **Places**: your countries with a cover picture and how many photos each has. Click a country for its towns, and a town for its photos; **All photos** shows the whole country. Two towns of a country with the same name show their region (*Paris, Texas*).

### The map {#map}

<Since version="1.9.0" /> **Places** in the sidebar shows where your pictures were taken, with no server: a map of every picture on this computer with a position, and your countries and towns under it, as in the web app's Places page.

- The map draws your photos as circles that count them; close ones join into one circle. Click a circle to zoom in until it splits, scroll to zoom, and drag to move. The target button shows all your photos again. A stack, or a picture with its RAW file, counts once, as it is one tile under **Photos**.
- Click a single spot, or a circle when the map cannot zoom in further, for a card with the photos taken there: click a photo, or **Open N photos**, to look through them in the viewer, or **Show in grid** to see them as search results.
- **Photos in this area** shows the photos inside the map's view as search results, with an **In this area** chip. It works with words and the other filters: add a date or a camera in **Filters**, or type a word, to narrow it down. Close the chip to search everywhere again.
- The countries and towns under the map count only the photos in the map's view.

The map pictures come from OpenStreetMap on the internet, so the map is off until you turn it on. With it off, **Places** shows your countries and towns and **Show map tiles**, which turns on **Show a map from OpenStreetMap** in [Settings](./settings.md#maps) (see [Privacy](./privacy.md#when-you-turn-on-the-map)).
