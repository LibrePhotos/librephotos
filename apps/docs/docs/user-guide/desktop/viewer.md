---
title: "Viewing pictures"
description: "The desktop app's viewer: opening pictures, moving through a folder, zoom, rotate, delete, the slideshow, the info panel and the keyboard shortcuts."
sidebar_position: 1
---

The viewer shows one picture at a time, with the other pictures of its folder in a strip at the bottom (the filmstrip). Its top bar is laid out like the web app's photo viewer: **Library** and **Open** on the left, the file name, date taken and position in the middle, and the actions on the right.

## Opening pictures {#opening-pictures}

- Double-click a picture in Explorer once the app is your default viewer, or open it with **Open with > LibrePhotos Viewer**. A second double-click while the app runs goes to the same window.
  On a Mac, use **Open With** → **LibrePhotos Viewer** in Finder, or drop the picture on the app's Dock icon. <Since version="1.9.0" /> On Linux, use **Open with** in your file manager, or `librephotos-viewer picture.jpg` in a terminal.
- **Open** (`Ctrl+O`) in the top bar picks a file.
- Drop a file onto the window.
- Click a picture in the [library](./library.md).

The viewer opens what the app can show: JPEG, PNG, GIF, WebP, BMP, TIFF, HEIC and HEIF, AVIF, JPEG XL, camera RAW files (Canon, Nikon, Sony, Fujifilm, Olympus, Panasonic, Pentax, Samsung, DNG and more) and videos (MP4, MOV, WebM, MKV, AVI). Very large pictures (more than 24 megapixels) are drawn in tiles when you zoom in, so zooming stays smooth. <Since version="1.9.0" /> A RAW file looks the same at every zoom: when the camera stored a full-size preview in it, as most cameras do, the zoomed-in tiles come from that preview, like the picture at fit. Up to 1.8.0 they came from a develop of the sensor data, which looked darker and flatter than the camera's picture. The [photo editor](./photo-editor.md) still starts from the sensor data, so a RAW file looks darker there until you edit it.

## Moving around {#moving-around}

| Key | Does |
| --- | --- |
| `←` `→` (or `Page Up` `Page Down`) | Previous and next picture |
| `Home` `End` | First and last picture of the folder |
| `+` `-`, the mouse wheel | Zoom in and out |
| `0` | Fit to the window |
| `1` | 100 % (one picture pixel per screen pixel); click the zoom percentage to switch between fit and 100 % |
| `Z` | Switch between fit and 100 % |
| `G` or `F11` | Fullscreen |
| `S`, `F5` or `Space` | [Slideshow](#slideshow) |
| `Space` on a video | Play or pause the video |
| `Esc` | Leave fullscreen, or fit the picture again |
| `L` | Back to the library |
| `?` | The list of keyboard shortcuts, also in the library |

<Since version="1.9.0" /> The web app's keys work here too: `S` for the slideshow, `G` for fullscreen, `D` to delete, `I` for the info panel and `Z` for fit or 100 %. The web app rates with `0` to `5` alone; here `0` and `1` fit the picture and show it at 100 %, so ratings stay on `Ctrl+0` to `Ctrl+5`.

## Actions {#actions}

| Key | Does |
| --- | --- |
| `F` | Add to or remove from favorites (the star in the top bar) |
| `Ctrl+1` to `Ctrl+5` | Rate the picture 1 to 5 stars; the same key again, or `Ctrl+0`, clears the rating |
| `E` | <Since version="1.9.0" /> Open the [photo editor](./photo-editor.md) |
| `R`, `Shift+R` | Rotate 90° clockwise or counter-clockwise. JPEG and TIFF files are turned by changing their orientation tag (no re-compression), PNG and BMP files are saved again without loss; other formats turn on screen only |
| `Ctrl+C` | Copy the picture to the clipboard |
| `D` or `Del` | <Since version="1.9.0" /> A picture in the library moves to the app's [Trash](./library.md#trash), with **Undo**; in the Trash, `D` restores it. Any other file moves to the Recycle Bin (asks first; `Shift+D` and `Shift+Del` do not ask, except when the app cannot confirm the Recycle Bin takes the file, so it may be deleted for good: see [Trash](./library.md#trash)). On a Mac `⌘⌫` does the same |
| `I` | Show or hide the info panel |
| `T` | <Since version="1.9.0" /> Select text in the photo, or stop selecting it (see [below](#select-text-in-a-photo)) |

On a Mac, press `⌘` wherever this page says `Ctrl`.

<Since version="1.8.0" /> A rotated PNG keeps its colour profile and its EXIF and XMP metadata. An animated PNG turns on screen only, since saving it turned would keep only its first frame, and so does a PNG with more than 8 MB of compressed XMP metadata. On a Mac, saving details or a rotation into a file keeps its Finder tags and permissions. A rotation always shows at once, also for pictures on a memory card or a drive formatted as FAT32 or HFS+, whose file times are coarse: the app moves the file's modified time forward by up to 2 seconds when the file system would keep the old one.

The **⋮** menu (**More actions**) holds the rest: **Show in folder**, **Add this folder to library**, **Add to album** (a picture in the library, see [Albums](./albums.md#albums-on-this-computer)), <Since version="1.9.0" /> **Hide photo** and **Archive photo** (a picture in the library, see [Hidden, archived and deleted photos](./library.md#hidden-archived-trash)), **Upload to LibrePhotos** (while a server is connected), **Set as default photo viewer** (Windows and Linux), **Clear thumbnail cache** and **Keyboard shortcuts**. The buttons and their tooltips have the web app's names, such as **Rotate 90° clockwise**, **Copy to clipboard**, **Delete photo** and **Show info panel**.

## Select text in a photo {#select-text-in-a-photo}

<Since version="1.9.0" />

When text was found in the shown picture, the top bar has **Select text in photo** (`T`), as in the web app. It lays the text over the picture, so you can select it with the mouse and copy it with `Ctrl+C`; without a selection, `Ctrl+C` still copies the picture. `T` again ends it, and so does going to another picture. A picture you [edited in the app](./photo-editor.md) has no text to select: the text was found in the original file, where a crop or a rotation would put it in the wrong place. Search still finds it.

The text comes from [text in pictures](./library.md#text-in-pictures), or, for a photo that is only on your LibrePhotos server, from the server's [text recognition](../text-recognition.md).

## Slideshow {#slideshow}

<Since version="1.9.0" />

`S` (or **Slideshow** in the top bar) plays the folder from the shown picture on, in fullscreen, and starts again at the first one after the last. Pictures cross-fade into each other. A video plays to its end before the next item comes, for at most five minutes; one that cannot be played, or stops moving, stays for the time of a picture.

Move the mouse to see the controls at the top right, like in the web app: the time per photo (3, 5, 10, 15 or 30 seconds) and a pause button in a ring that fills up until the next picture. The time you pick is kept, and is also in [Settings](./settings.md#look).

| Key | Does |
| --- | --- |
| `Space` | Pause or play |
| `←` `→` | Previous and next picture; the time starts again |
| `S` or `Esc` | Stop the slideshow (any other key stops it too) |

![The desktop viewer playing a slideshow in fullscreen: the time per photo and the pause button in its progress ring at the top right](/img/shots/desktop/viewer-slideshow.webp)

## Keyboard shortcuts {#keyboard-shortcuts}

<Since version="1.9.0" />

`?` opens the list of keyboard shortcuts, in the viewer and in the library, like in the web app. **Keyboard shortcuts** in the **⋮** menu opens it too. It pauses a running slideshow; `Space` plays it on.

![The Keyboard shortcuts dialog listing the keys of the viewer, the slideshow and the library](/img/shots/desktop/keyboard-shortcuts.webp)

<Since version="1.9.0" /> For a picture on your LibrePhotos server it also has **Share link** and **Find similar photos**, and **Download**, **Hide photo** and **Archive photo** for a photo that is only on the server; see [Similar photos, stacks and more](./server.md#similar-photos-stacks-and-more).

Favourites, ratings, captions, keywords and dates are explained in [Editing a picture's details](./editing.md).

## The info panel {#the-info-panel}

`I` (or **Info** in the top bar) opens the panel on the right. From top to bottom, in the web app's order:

![The desktop viewer with a picture of a red gift box, the filmstrip under it and the Info panel open on the right: caption, rating, date taken, file, folder, where edits are saved, and keywords](/img/shots/desktop/viewer-info-panel.webp)

- **Caption**: what you wrote about the picture, with the pencil to change it.
- **People**: who is in the picture, when it is on your LibrePhotos server and you are connected.
- **Rating**: five stars.
- **Details**: the date taken (with the pencil to change it), the file (size, pixels, format; for a video its length and codec), the camera, lens and exposure, the location, the folder, and where your edits are saved.
- **Metadata**: other values from the file, such as the white balance and the software that wrote it.
- **Keywords**, with the pencil to change them.
- **Albums**: <Since version="1.9.0" /> the [albums on this computer](./albums.md#albums-on-this-computer) the picture is in, each with **×** to take it out, and the server albums it is in when it is on your server and you are connected. **Add to album** adds it to one, on this computer or on the server, for a picture in the library or on your server.
- <Since version="1.9.0" /> **Things** and **Similar photos** that [smart search](./library.md#smart-search) found, for a picture in the library when smart search is on. For a picture on your server, its similar photos come from the server.
- **LibrePhotos**: whether the server has the picture, and the things it found in it. A picture that is not on the server yet has an **Upload to LibrePhotos** button.

Without a server the People and LibrePhotos parts and the server's albums are not shown; everything else works the same.

### Location {#location}

A picture with a position shows its coordinates, a button to copy them, and **Open in map**, which opens the place on openstreetmap.org in your browser. The panel shows a small map as well when you turn on **Show a map from OpenStreetMap** in [Settings](./settings.md#maps). It is off at first, because the map pictures come from the internet and tell the map server roughly where your picture was taken. On a picture that is on your server, the place name the server found is shown above the coordinates.

<Since version="1.9.0" /> Pictures on this computer show a place name too, without a server: the nearest town within 50 km, with its district, region and country, as **Zermatt, Visp District, Valais, Switzerland**. The app looks it up on your computer in a list of about 111,000 towns from [GeoNames](https://www.geonames.org) that comes with it, the same towns a LibrePhotos server uses by default, so the names match the web app. The pencil changes or removes the location: see [Location](./editing.md#location).
