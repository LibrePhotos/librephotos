---
title: "Library and search"
description: "The desktop app's library: adding folders, the timeline that keeps up with changes, and searching by name, folder, date, camera, caption and keyword."
sidebar_position: 3
---

The library shows the pictures and videos in the folders you add, newest first, grouped by day. Files stay where they are: nothing is copied or moved, and the library keeps up when you add, change, rename or delete files in those folders.

<Since version="1.8.0" /> The library also keeps up when another app saves a picture by writing a new file and putting it in place of the old one, as many editors do: the picture stays in the library with the rating, caption, keywords and date you gave it **Only in this app**. A download that finishes under its final name appears, a rating or keyword another app saves in an XMP sidecar next to the picture shows up, and when your computer reports that it could not keep track of every change in a folder (for example after copying thousands of files at once), the app reads that folder again. Windows does not always report that, so on Windows the app also reads each folder again every 15 minutes, looking only for files that changed. Renaming a picture by changing only upper and lower case (`IMG_1.JPG` to `img_1.jpg`) keeps it in the library once, with its details.

## Adding folders {#adding-folders}

Click **Add a folder** in the sidebar (or on **Folders**) and pick a folder. Its subfolders are part of it. A folder inside one you already added is not added twice, and adding a folder that contains folders you added before merges them into it.

**Folders** lists your folders with how many pictures each has. **Remove from library** takes a folder's pictures out of the library and its search; the files themselves stay.

While the app reads a new folder, the pictures appear as they are found, then their dates, sizes, cameras, ratings, captions and keywords fill in. A picture without a date taken sorts by the time the file was last changed.

From a picture in the viewer, **Add this folder to library** in the **⋮** menu adds the folder it is in.

How the app reads and watches folders is described for developers in [Development: Desktop app](../../development/desktop.md#file-seams).

## The timeline {#the-timeline}

**Photos** shows every library picture; a folder in the sidebar shows only that folder. Click a picture to open it in the [viewer](./viewer.md), where `←` and `→` move through the same list.

## Searching {#searching}

Type in the search field at the top. Every word must match the start of a word the picture is known by:

- its file name and extension (`IMG_2041`, `cr3`),
- its kind (`raw`, `video`, `photo`),
- the folder words below the folder you added (`holiday 2019`),
- the date taken (`2023`, `march`, `mar`, `2023-03`, `2023-03-15`), or `undated`,
- the format, camera and lens (`heic`, `canon`, `r5`, `24-105`),
- the caption and keywords you or another app gave it (see [Editing a picture's details](./editing.md)).

So `march 2023 canon` finds the pictures taken in March 2023 with a Canon camera, and `birthday` finds the ones whose caption or keywords say so.

The app does not look at what is in a picture: without a server, `dog` finds only pictures whose file name, folder, caption or keywords have a word starting with *dog*. Month names are in English.

When a server is connected, the server's search runs as well, which finds people, things, places and captions the server knows about. **All**, **This computer** and **LibrePhotos** choose which results to show.

<Since version="1.9.0" /> A picture that is only on the server opens in the viewer, like one on this computer: see [Photos that are only on the server](./server.md#photos-only-on-the-server).
