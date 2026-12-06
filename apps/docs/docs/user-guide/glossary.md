---
title: "Words used in release notes"
description: "Plain explanations of the words that LibrePhotos release notes, update steps and help pages use, with where to find each thing in the app."
sidebar_position: 28
---

Release notes, update steps and these help pages use a few words that are not obvious. This page explains them in
plain words and says where to find each thing in the app. Release notes link a word to its entry here the first time
they use it.

This page is for people who use LibrePhotos. If you write code for LibrePhotos, the
[developer glossary](../development/glossary.md) lists the names used in the code and the API.

## Account menu {#account-menu}

The menu behind the round button at the top right, with your picture or your initials. It has **Library**,
**Profile**, **Settings**, **My jobs**, **What's new** and **Log out**, for an admin also the **Admin area**, and in
the Windows and Mac programs **Quit LibrePhotos**. On a phone, tap your picture at the right end of the bar at the
bottom of the screen: the same pages open from a sheet, together with **Trash** and light or dark. Update steps write
a way through the app like this: **Account menu > Library**.

## Admin {#admin}

The account that looks after a LibrePhotos: it can change every setting, choose the photo folders and create accounts
for others. The first account, made with the [first questions](./first-steps.md#first-time-setup-wizard), is the
admin. In the Windows and Mac programs that is you.

## Admin area {#admin-area}

The page where an [admin](#admin) changes settings for the whole LibrePhotos, such as **Site settings**, **Users**
and the **Services**. Open it with **Account menu > Admin area**. Only admins see it. A step that starts with
"Admins:" is done here, and other users can skip it. See [Settings](./settings/index.md#admin-area).

## Backup {#backup}

A copy of what LibrePhotos knows about your photos: albums, names of people, favorites, captions and settings. It is
worth making one before an update, so you can go back if something goes wrong. Your photo files are not in it; back
them up as you always do. An update never changes them.

- **Windows program:** quit LibrePhotos, then copy the folder `%LOCALAPPDATA%\LibrePhotos` somewhere safe, for
  example to an external drive. See [How do I back up my library?](../installation/windows-standalone.md#backing-up)
- **Mac program:** Time Machine backs it up with your home folder. For a copy of your own, see
  [How do I back up my library?](../installation/macos.md#backing-up)
- **Docker:** see [Upgrading](../installation/upgrading.md) for the one command that writes the backup.

## Container {#container}

Only for LibrePhotos on a server with Docker. Docker runs LibrePhotos in containers: small, separate environments
that hold the program and everything it needs. The standard setup runs several containers (the app, the database, the
web server), and the [single container deployment](../installation/unified-deployment.md) runs all of it in one.
Update steps for Docker run their commands in the folder that holds your `docker-compose.yml`. With the Windows or Mac
program you have no containers and can skip these steps.

## Database update {#database-update}

A new version sometimes changes how LibrePhotos stores what it knows. Developers call these changes migrations.
LibrePhotos does them by itself the first time the new version starts, so you do not have to do anything. That first
start can take longer. Very old versions sometimes have to update in two steps, which the release notes then say. See
[Upgrading](../installation/upgrading.md).

## Edit {#edit}

<Since version="1.7.0" />

The changes you make to a photo in the photo editor: a crop, a filter, brighter light and so on. LibrePhotos keeps
them with the photo and shows an edited copy of the picture; your original file is never changed. **Revert to
original...** in the editor takes an edit away. See [Editing photos](./editing-photos.md).

## EXIF and XMP {#exif-and-xmp}

Two common kinds of [metadata](#metadata). **EXIF** is written by the camera or phone into the photo file: the date
and time, the camera and lens, the settings, and often where the photo was taken. **XMP** holds details that people
and programs add later, such as keywords, ratings, people and captions. It is in the photo file or in a separate
`.xmp` file next to it. See [EXIF Data](./exif-data.md).

## Job {#job}

Work that LibrePhotos does in the background, such as reading your photos, finding faces, or reading the text in
photos. You can keep using LibrePhotos while a job runs, and a ring around the round button at the top right shows
how far it is. Follow your jobs under **Account menu > My jobs**. Admins see every user's jobs in the **Worker logs**
of the Admin area. See [Job System](./job-system.md).

## Metadata {#metadata}

What is known about a photo, as opposed to the picture itself: when and where it was taken, with which camera, who is
in it, its keywords and its rating. LibrePhotos reads it from your files and can write changes back to them. See
[EXIF and XMP](#exif-and-xmp).

## Missing photo {#missing-photo}

A photo whose file is no longer where it was, for example because you deleted or moved it in File Explorer or the
Finder. LibrePhotos keeps it with everything you did with it, until you remove it. A photo on an external drive that
is unplugged is not missing. See [Missing photos](./missing-photos.md).

## Model {#model}

A file that lets LibrePhotos recognise what is in photos: faces, things and places such as a dog or a beach, the text
in a photo, or a caption. Models run on your own computer or server, so your photos are never sent anywhere to be
looked at. LibrePhotos downloads the models it needs by itself, once, which shows as a **Download models**
[job](#job). Admins choose some of them in **Site settings**.

## Photo folder {#photo-folder}

The folder with your photos, with all the folders inside it. You choose it the first time you open LibrePhotos, and
can choose another one in **Settings** under **Account and photo folder**. LibrePhotos reads the photos in it but does
not move or copy them. See [Where are your photos?](./first-steps.md#photo-folder)

## Public link {#public-link}

A web address that shows an album or a photo to anyone who has it, without an account. You make one in the album's
**Sharing** dialog, or with the share link button in the photo viewer. You can turn a public link off again at any
time. See [Sharing](./sharing.md#public-album-sharing-via-link).

## Rescan {#rescan}

A [scan](#scan) that reads every photo again, not only the new and changed ones. It takes much longer than a normal
scan. Open **Account menu > Library**; in the **Scan library** row, click the arrow next to **Look for new photos
now** (or **Scan**) and choose **Rescan**. Release notes ask for a rescan when a fix only reaches photos that are read
again. See [Library Management](./library.md#library-actions).

## Scan {#scan}

LibrePhotos looking through your photo folder for new and changed files, and reading them: it makes small pictures,
and finds dates, places, faces and things.

<Since version="1.8.0" /> New photos mostly appear by themselves, without a
scan you start, see [New photos by themselves](./auto-scan.md). To start one, open **Account menu > Library** and click
**Look for new photos now**, or **Scan** when an admin switched that off.

## Semantic search {#semantic-search}

Searching by what a photo shows rather than by the words stored with it. Searching "dog on the beach" finds such
photos even when no caption or keyword says so. A [model](#model) compares your words with the photos. After an update
that changes this model, LibrePhotos reads all photos again in the background, and search finds more photos while
that runs. See [Semantic Search](./search.md#semantic-search).

## Service {#service}

A helper program that runs next to LibrePhotos and does one kind of work, for example making small pictures or
finding faces. LibrePhotos starts and restarts its services by itself. Admins can see them under **Services** in the
Admin area. See [Service Management](./library.md#service-management).

## Thumbnail {#thumbnail}

A smaller copy of a photo that LibrePhotos makes when it reads the photo, so the pages and the photo viewer load
quickly. LibrePhotos keeps thumbnails apart from your photos. Changing or removing a thumbnail never changes your
photo file.

## Version {#version}

The release you are running, for example 1.8.0. It is shown at the bottom of the sidebar, under **Storage**, as
**Version: 1.8.0**. It says **dev** when you run a development build.

## Windows app {#windows-app}

LibrePhotos as a program for one Windows PC, without Docker. You download and run `LibrePhotos-Setup.exe`, or unpack
a zip and double-click `librephotos.exe`. Release notes have their own update steps for it under "Windows app". See
[Windows](../installation/windows-standalone.md). The program for the Mac is called **LibrePhotos Server**, see
[Mac](../installation/macos.md).
