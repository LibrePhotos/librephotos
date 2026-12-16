---
title: "Privacy policy"
description: "What the LibrePhotos Viewer desktop app stores, what it sends and to whom: no telemetry, no analytics, no account; pictures go only to the LibrePhotos server you choose."
sidebar_position: 6
---

This policy covers the LibrePhotos Viewer, the [desktop app](./index.md), in every form it is distributed: the Windows installer, the Mac disk image and the Linux packages from GitHub, the Microsoft Store package and the Mac App Store app. Last updated on 14 December 2026.

## In short {#in-short}

- The app has no telemetry, no analytics, no advertising and no account with us.
- Your pictures, your library and your edits stay on your computer.
- The app only connects to the internet for things you turn on yourself: a LibrePhotos server you sign in to, the OpenStreetMap map, and the one-time downloads of smart search and text in pictures.
- The LibrePhotos project receives no data from the app.

## What stays on your computer {#what-stays-on-your-computer}

- **Your pictures** are read where they are. The app never moves them to another place unless you ask it to, for example by deleting a picture, which moves it to the Recycle Bin (on a Mac and on Linux, the Trash).
- **The library**, the list of your library folders with what the app learned about each picture (dates, sizes, metadata, thumbnails), is a database in the app's data folder.
- **Your edits** (favourites, ratings, captions, keywords, dates, locations) are saved where you choose in [Settings](./settings.md#where-edits-are-saved): in XMP sidecar files next to the pictures, inside JPEG files, or only in the app's database.
- <Since version="1.9.0" /> **Photo edits** made in the [photo editor](./photo-editor.md) are saved in the app's database on this computer and sent nowhere. The app keeps edited pictures it has shown in its picture cache.
- **Settings** are saved in the app's data folder.
- **Place names** are looked up on your computer, in a list of towns that comes with the app ([GeoNames](https://www.geonames.org) as of 12 December 2026, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Naming the place of a picture sends nothing anywhere.
- <Since version="1.9.0" /> **Smart search**, when you turn it on, looks at your pictures on your computer. What it finds (a list of numbers per picture, and its [things](./library.md#smart-search)) is kept in the app's database, never in your files. No picture, search word or result leaves your computer.
- <Since version="1.9.0" /> **Text in pictures**, when you turn it on, reads the text in your pictures on your computer. The text, and which pictures are [documents](./library.md#views), is kept in the app's database, never in your files. It is never sent anywhere, also not to your LibrePhotos server.

Uninstalling the Microsoft Store package deletes its data folder. Uninstalling the installer version keeps it. Sidecar files and changed pictures stay next to your pictures in both cases.

## When you connect a LibrePhotos server {#when-you-connect-a-librephotos-server}

Signing in to a [LibrePhotos server](./server.md) is optional. A LibrePhotos server is software you or someone you trust runs; the LibrePhotos project does not run servers for you.

- **Sign-in:** your username and password are sent only to the server address you enter. The app keeps the sign-in token in the Windows Credential Manager (on a Mac, in the login Keychain; on Linux, in the keyring of your desktop). **Sign out** deletes it.
- **Backup and uploads:** pictures and videos you choose to back up or upload are sent to that server. To skip files the server already has, the app sends it a checksum of each file.
- **Edits:** changes to pictures that are also on the server are sent to it.
- **Server information:** the app loads people, albums, places and search results for your pictures from that server.

What the server does with this data is up to whoever runs it. On a server you run yourself, that is you.

## When you turn on the map {#when-you-turn-on-the-map}

The map in the info panel is off until you turn on **Show a map from OpenStreetMap** in [Settings](./settings.md#maps). When it is on, the app loads map tiles from `tile.openstreetmap.org`. The OpenStreetMap Foundation then sees your IP address and, from the tiles requested, roughly where the pictures you look at were taken. Its [privacy policy](https://osmfoundation.org/wiki/Privacy_Policy) applies.

<Since version="1.9.0" /> The same switch shows the [map of your photos](./library.md#map) in **Places**, whose tiles show the OpenStreetMap Foundation roughly where your photos were taken. The app asks for the tiles itself, as the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) asks: it names itself (LibrePhotos-Viewer), downloads at most two tiles at a time, and keeps each tile on your computer for at least a week (up to 256 MB, emptied by **Clear thumbnail cache** in the viewer's **⋮** menu), so a place you look at again is not asked for again. Tiles of a place you have already moved away from are not downloaded, a tile older than a week is only downloaded again if it changed, and when openstreetmap.org asks the app to wait, it waits and shows the tiles it already has.

With the map off, **Open in map** opens the place in your web browser only when you click it.

## When you turn on smart search {#when-you-turn-on-smart-search}

<Since version="1.9.0" /> [Smart search](./settings.md#smart-search) is off until you turn it on in Settings. Turning it on downloads its files once: the search model from `huggingface.co` and, on Windows, ONNX Runtime from Microsoft's releases on `github.com` (on Linux, from Microsoft's package on `nuget.org`). Those sites see your IP address and which files are downloaded; Hugging Face's [privacy policy](https://huggingface.co/privacy) and GitHub's [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) apply. Every file is checked against a checksum that comes with the app before it is used.

After the download, smart search works without the internet. It never sends a picture, your search words or what it found. Turning it off with **Delete files** deletes the downloaded files and what it found in your pictures.

## When you turn on text in pictures {#when-you-turn-on-text-in-pictures}

<Since version="1.9.0" /> [Text in pictures](./settings.md#text-in-pictures) is off until you turn it on in Settings. It downloads its files once from the same places as smart search (the reading models from `huggingface.co`, ONNX Runtime from `github.com`, on Linux from `nuget.org`), with the same checks, and then works without the internet. Turning it off with **Delete files** deletes the downloaded files and the text it found.

## Microsoft and Windows {#microsoft-and-windows}

The app runs in Microsoft Edge WebView2, a part of Windows. If you install the app from the Microsoft Store, Microsoft handles the download and its updates. Microsoft may collect diagnostic data under its own [privacy statement](https://privacy.microsoft.com/privacystatement) and your Windows privacy settings. Through Partner Center, Microsoft gives app publishers aggregated statistics, such as install counts and crash reports, that do not identify you.

## Apple and macOS {#apple-and-macos}

On a Mac the app runs in WebKit, a part of macOS. If you install the app from the Mac App Store, Apple handles the download and its updates, and macOS keeps the app in a sandbox that lets it read only the pictures and folders you open or choose, and your Pictures folder. Apple may collect diagnostic data under its own [privacy policy](https://www.apple.com/legal/privacy/) and your macOS privacy settings. Through App Store Connect, Apple gives app publishers aggregated statistics, such as install counts and crash reports from users who agreed to share them, that do not identify you.

## Children {#children}

The app does not collect personal data from anyone, including children.

## Changes and contact {#changes-and-contact}

Changes to this policy are published on this page with a new date. The policy's history is in the [LibrePhotos repository](https://github.com/LibrePhotos/librephotos/commits/dev/apps/docs/docs/user-guide/desktop/privacy.md).

Questions go to the [LibrePhotos issue tracker](https://github.com/LibrePhotos/librephotos/issues). Report security problems privately through [GitHub security advisories](https://github.com/LibrePhotos/librephotos/security/advisories/new).
