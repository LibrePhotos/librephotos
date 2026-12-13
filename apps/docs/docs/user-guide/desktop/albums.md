---
title: "Albums"
description: "Make albums of the photos on your computer in the desktop app, see them grouped into events, with no server, and browse the albums, events, people, places and things of your LibrePhotos server."
sidebar_position: 4.5
---

<Since version="1.9.0" /> **Albums** in the sidebar holds the albums you make on this computer. They need no server and no network: the app keeps them in its own database, never in your picture files, and a photo can be in any number of them, from any folder of your [library](./library.md).

![An album on this computer: its photos by day, with Select, Slideshow and the album's ⋮ menu](/img/shots/desktop/local-album.webp)

## Albums on this computer {#albums-on-this-computer}

- **New album** at the top of the **Albums** page names an empty album and opens it.
- **Add to album**: select photos in the library (**Select**, then click or Shift-click them) and click **+** in the selection bar; or, in the viewer, choose **Add to album** in the **⋮** menu or in the info panel (**i**). Pick an album, or type a title and choose **New album "…"** to make one with the photos in it. A photo already in the album is not added twice.
- An album shows its photos by day, newest first. Click one to open it in the viewer: the arrow keys, the filmstrip and **Slideshow** go through the album. **Slideshow** at the top of the album starts one from its first photo.
- **Select** on the album's page, then **Remove photos** (the minus button, also in the **⋮** of the selection bar), takes photos out of the album. Their files stay where they are.
- The album's **⋮** menu: **Rename**, **Set as cover…** (any of its photos, or **Automatic**, its newest photo) and **Delete album**. Deleting an album leaves its photos in your library. With one photo selected, **Set album cover** in the selection bar's **⋮** makes it the cover.
- The info panel lists the albums a photo is in; the **×** next to an album takes the photo out of it.

Two albums cannot have the same title, whatever the case.

The app recognises a photo in an album by its file's size and modification time, so:

- A photo you rename or move to another folder of the library stays in its albums, also when the app was closed at the time.
- A photo whose file is deleted, or whose folder you remove from the library, is no longer shown in its albums. It shows again when the same file comes back: restored from the Recycle Bin (the Trash on a Mac), or its folder added to the library again.
- A different file saved under a deleted photo's name does not join its albums. A file you change in place, as when a detail is saved into it, stays the same photo.
- If the app has to rebuild its database after an update, your albums stay, and their photos come back as the app reads your folders again, except photos whose file changed while the app was closed.
- Removing a photo from an album also removes an exact copy of it in the same album.

Photos opened from outside the library (a double-click in Explorer or Finder) can be added once their folder is [in the library](./library.md).

## Events on this computer {#events-on-this-computer}

<Since version="1.9.0" /> **Events** on the **Albums** page groups the photos of your library by when they were taken, the way LibrePhotos does on the server, with no server and no network:

![The Albums page with no server: Events, each with its first photo, title, date and number of photos](/img/shots/desktop/local-events.webp)

- Photos taken less than 36 hours after the one before belong to the same event; a longer gap starts a new one. An event has at least two photos. Photos without a date taken are in no event.
- An event is named after when it happened and the one or two towns most of its photos were [taken in](./library.md), such as **Saturday Morning in Lisbon**, **Weekend in Zermatt** or **4 days in Rome and Florence**, in the app's language.
- Its card shows its first photo, its date and how many photos it has. Click it for its photos by day, oldest first; click a photo to open it in the viewer, where the arrow keys, the filmstrip and **Slideshow** go through the event. **Select** works as in the library.
- [Hidden photos and photos in the Trash](./library.md#hidden-archived-trash) still decide where an event starts and ends, as on the server, but its card, count and photos leave them out, and an event with only such photos is not shown. Archived photos stay in their event.
- A [burst or a RAW+JPEG pair](./library.md#duplicates-and-stacks) counts once, as on the timeline: the event shows the photo on top of the stack.

The app keeps the events up to date by itself: when it reads new photos, when you change a photo's date or location, and when a file or folder leaves the library. The status line under the sidebar says **Grouping events…** while it does. A photo whose date you change moves to the event of its new date.

While the app is signed in to your server, these events show as **Events on this computer**, next to the server's own **Events** below.

## Things on this computer {#things-on-this-computer}

<Since version="1.9.0" /> With [smart search](./library.md#smart-search) on and no server connected, **Albums** also shows the **Things** found in your pictures; click one to see its pictures.

## Albums from your server {#albums-from-your-server}

While the app is [signed in to your LibrePhotos server](./server.md#signing-in), the **Albums** page also shows what the server has sorted your photos into, as the **Albums** page of the web app does. Your albums on this computer then come first, as **My albums on this computer**, then your events as **Events on this computer**, and the server's rows follow. **Add to album** asks where the album is: **This computer** or **LibrePhotos**. Adding to an album on the server adds the photos the server has, and says how many it left out.

![The desktop app's Albums page: rows of album covers under My albums, portraits under People, and Events below](/img/shots/desktop/albums-hub.webp)

### The server's albums {#the-albums-page}

The page has a row for each kind of album, with its covers and how many there are:

- **My albums**: the albums you made.
- **People**: everyone LibrePhotos recognised and you named, by their face.
- **Events**: the albums LibrePhotos makes from photos taken close together in time and place.
- **Places**: your photos grouped by where they were taken.
- **Things**: your photos grouped by the objects and scenes LibrePhotos found in them.

Click a row's title (**View all**) for all of them, and a cover for its photos.

### An album's photos {#an-albums-photos}

An album, person, place or thing shows its photos by day, like the library. Click one to open it in the viewer: the arrow keys and the filmstrip step through the album, and the viewer works as for any [photo that is only on the server](./server.md#photos-only-on-the-server). A person with many photos shows them as they arrive; the count under the name says how many are still coming.

**Open in the web app** opens the same page in your browser. Renaming, sharing and deleting the server's albums, naming and merging people, and the map of places are done there; the desktop app only shows them. In the viewer, **Open in the web app** in the **⋮** menu opens the photo there.

### When the server can't be reached {#when-the-server-cant-be-reached}

A row or page the server did not answer says **Could not load this** with **Retry**. Pages you opened before show what they showed then while the app asks again. An album that was deleted, or a person who was merged into someone else, says so and offers the list instead.

Signing out hides the server's rows, and signing in to another account empties them until its albums are read, so the albums of one account never show under another. Your albums on this computer stay.
