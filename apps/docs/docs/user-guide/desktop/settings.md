---
title: "Settings"
description: "The desktop app's settings: light or dark, the language, the slideshow's time per photo, where edits are saved (XMP sidecar, the file, or the app only), the OpenStreetMap map, and changes waiting for the server."
sidebar_position: 5
---

Open **Settings** in the library's sidebar. Settings are saved on this computer.

## Look {#look}

<Since version="1.9.0" />

- **Light or dark**: **Light**, **Dark**, or **Like the device**, the default, which follows the light or dark mode of the system and changes with it. The library, the settings and dialogs follow the choice, and so does the window's title bar. The viewer stays dark, like the web app's.
- **Time per photo in a slideshow**: 3, 5, 10, 15 or 30 seconds (5 at first). The [slideshow](./viewer.md#slideshow) can change it while it plays.

![The library in the light scheme](/img/shots/desktop/library-light.webp)

## Language {#language}

<Since version="1.9.0" />

**Language** in the **Look** card picks the language of the app: **Like the device**, the default, **English**, **Deutsch** or **Français**. Like the device uses the first of English, German and French in the languages of the system, and English when none of them is there; it follows a change there without a restart. Any other choice keeps the app in that language. Dates and numbers follow the language in the way your region writes it: English with British settings shows `24 December 2024`, German shows `1.234` and `24. Dezember 2024`, French shows `1 234` and `24 décembre 2024`, and Swiss German or Canadian French their own numbers and dates. When Like the device falls back to English because Windows or macOS uses none of these languages, the words stay English and dates and numbers use your region's order and separators, for example `24/12/2024` and `1.234,5` in Italy.

The page that opens in your browser after [signing in with single sign-on](./server.md#signing-in) and the app's messages follow the language too; a few technical error details stay in English. Most values the info panel reads from a picture's file, such as the white balance or the exposure program, are shown in English, and the names of the things LibrePhotos finds in a picture come from the server in its language.

## Where edits are saved {#where-edits-are-saved}

Where favourites, ratings, captions, keywords and dates you change in the viewer are saved:

- **Next to the photo (XMP sidecar)**, the default: in a small `.xmp` file next to the picture. The picture is never changed. LibrePhotos, digiKam and darktable read the same file, and a Lightroom sidecar (`IMG_1234.xmp`) that is already there is updated.
- **Into the photo file**: inside the picture itself, without re-compressing it. Only JPEG files can be changed this way; for other formats saving is refused. A sidecar the picture already has is updated as well, since apps read the sidecar first. A changed file is a new file to a backup: a backed-up library uploads it again. Videos are never changed: their edits go into a sidecar.
- **Only in this app**: in the app's database only. Files and other apps never see these changes.

The details are in [Where edits are saved](./editing.md#where-edits-are-saved).

## Photos {#photos}

<Since version="1.9.0" /> **Show memories above the timeline** shows the row of [memories](./library.md#memories) at the top of **Photos**. It is on at first. The **Memories** view is always there.

## Maps {#maps}

**Show a map from OpenStreetMap** adds a small map to the location of a picture in the info panel. <Since version="1.9.0" /> It also shows the [map of your photos](./library.md#map) in **Places**. It is off at first: the map is loaded from `tile.openstreetmap.org`, which then learns roughly where your pictures were taken. When it is off, the panel shows the coordinates and **Open in map**, which opens the place in your browser.

## Smart search {#smart-search}

<Since version="1.9.0" /> **Smart search** lets you [search by what pictures show](./library.md#smart-search), on your computer and without a server. It is off at first. Turning it on downloads about 600 MB once (the switch shows the size; on Windows and Linux it includes ONNX Runtime), with a bar, **Cancel** and, after a cancel or a lost connection, **Resume**, which goes on where it stopped. A download you cancel stays stopped until you press **Resume**, also after a restart. Each file is checked against its checksum before it is used; then smart search works offline. See [Privacy](./privacy.md#when-you-turn-on-smart-search).

Turning it off asks whether to **Delete files** (the download and what was found in your pictures) or **Keep files**, to turn it on again without downloading. On Windows, turning it on again right after **Delete files** can need a restart of the app; the download then starts by itself. Smart search needs a Windows PC with an x64 processor (with the Microsoft Visual C++ Redistributable, which most PCs have) a Mac with Apple silicon or a Linux PC with an x64 processor; elsewhere the switch is greyed out.

## Text in pictures {#text-in-pictures}

<Since version="1.9.0" /> **Text in pictures** lets you [find pictures by the words in them](./library.md#text-in-pictures), [copy text from a picture](./viewer.md#select-text-in-a-photo) and see your receipts under [**Documents**](./library.md#views) (letters and forms usually need [smart search](#smart-search) too). The text is read and kept on this computer. It is off at first. Turning it on downloads about 31 MB once, and on Windows and Linux ONNX Runtime (about 7 MB more, on Linux 13 MB) unless smart search has brought it already. The download, its checks, **Cancel**, **Resume** and turning it off work as for [smart search](#smart-search), and it runs on the same computers.

The two switches are independent: turning one off, or deleting its files, leaves the other working. **Delete files** also deletes the text found in your pictures.

## Changes for the server {#changes-for-the-server}

How many of your edits wait to be sent to your LibrePhotos server, for pictures that are on it (see [Pictures on your LibrePhotos server](./editing.md#pictures-on-your-librephotos-server)). **Everything is sent** when none wait. Changes the server refused stay here; **Try again** sends them once more.

<Since version="1.8.0" /> A change the server keeps failing (a server error eight times in a row) and changes from before the update to 1.8.0 that the app cannot match to the account you are signed in to are listed as not sent; the app never sends the latter. **Discard** removes every change that is not going to be sent. Being offline, or a server that is down or busy, never counts toward giving up: those changes keep waiting, tried again less and less often, at least every 16 minutes.

## About and licences {#about-and-licences}

<Since version="1.7.0" />

The last card, **About LibrePhotos Viewer**, shows the app's version and links to its **Source code** and its [privacy policy](./privacy.md).

![The About LibrePhotos Viewer card at the bottom of Settings: the version, the MIT license, the Adobe DNG and Independent JPEG Group notices, and the Open-source licences, Source code and Privacy policy buttons](/img/shots/desktop/about-card.webp)

**Open-source licences** lists every open-source component the app is built with, each with its license text. The same list is the file `THIRD-PARTY-NOTICES.txt` in the app's install folder (on a Mac, inside the app: right-click it in Applications, **Show Package Contents**, `Contents/Resources`; on Linux, `/usr/share/doc/librephotos-viewer/copyright` or, on Fedora and openSUSE, in `/usr/lib/librephotos-viewer`).

![The Open-source licences dialog listing the components, their licenses and where their source is](/img/shots/desktop/open-source-licences.webp)
