---
title: "Connecting a server and backup"
description: "Sign the desktop app in to your LibrePhotos server, back up your library folders, upload single pictures, and see people and albums in the viewer."
sidebar_position: 4
---

The desktop app works on its own. Connecting it to your LibrePhotos server adds backup, the server's search, and what the server knows about a picture.

## Signing in {#signing-in}

Open **LibrePhotos** in the sidebar, enter the **Server address** (`photos.example.com`; `https://` is assumed, `http://` for `localhost` and addresses in your home network), your **Username** and **Password**, and click **Sign in**. Your password is sent to your server only. The app keeps the sign-in in the Windows Credential Manager (on a Mac, in the login Keychain; on Linux, in the keyring of your desktop), so it stays signed in after a restart. **Log out** forgets it, see [Your account](#your-account).

<Since version="1.9.0" /> When your server has [single sign-on](../settings/single-sign-on.md#desktop-app) set up, the page shows a button for each provider under the password fields, as the web login page does. Enter the **Server address** first; the buttons appear once you leave the field and the app has found the server. A button opens the provider in your usual browser. Sign in there, and the browser tab tells you to go back to the app, which is signed in by then. **Cancel** stops waiting; after five minutes the app stops waiting on its own.

<Since version="1.9.0" /> The app stays signed in while you use it: when less than a third of the sign-in's lifetime is left (7 days by default, set by the server's `REFRESH_TOKEN_DAYS`), it renews it, at the latest a minute before the next server request would need it. An app you open at least every two days stays signed in; one you open less often asks you to sign in again once the sign-in has run out. A password change still signs it out, as it does every other sign-in. If a copy of the sign-in is used after the app renewed it, the server ends the sign-in and the app asks you to sign in again. If the Windows Credential Manager (on a Mac, the login Keychain; on Linux, the keyring) can't save the sign-in, for example because no keyring is running, the **LibrePhotos** page says so; the app stays signed in until you quit it and may ask you to sign in at the next start.

### Your account {#your-account}

<Since version="1.9.0" /> The round button at the top right of the library shows your picture from LibrePhotos, or your initials. It opens the account menu: your name, the user and server you are signed in to, **Backup**, **Manage account in the web app**, which opens your profile in LibrePhotos in your browser, and **Log out**. The **LibrePhotos** page shows the same at the top.

**Log out** signs the app out of the server, deletes the sign-in from the Windows Credential Manager (on a Mac, the login Keychain; on Linux, the keyring), stops the uploads of the account and forgets the server's pictures the app kept. When uploads are under way, the app asks first: **Keep uploading** or **Stop and log out**. Your library folders and the backup state of your files stay; signing in again continues where the backup stopped.

## Backup {#backup}

**Back up this library to** *your server* on the **LibrePhotos** page uploads every picture and video of your library folders that the server does not have yet, and new ones as they arrive. The app recognises a picture by its content (an MD5 checksum, the same the server uses), so pictures already on the server, uploaded from your phone or scanned from a server folder, are not uploaded again.

The page shows how many files are on the server, how many are **Only on this computer**, and the uploads under way. <Since version="1.9.0" /> Files the app has not asked the server about, because backup is off, count as **Not checked yet**, so the numbers add up to the files of your library; turning on backup checks them. The info panel asks the server about the picture on screen once and shows its answer, also while uploads are running; up to 1.8.0 it could stay on **Checking** and ask the server again every few seconds. **Pause uploads** stops uploading (checks go on), and a failed upload can be retried. Uploads continue where they stopped after a restart. Uploads run while the app is open.

<Since version="1.8.0" /> **Pause uploads** also stops the file that is being uploaded at that moment, mid-file; **Resume uploads** continues it from where it stopped. Signing in to another account stops the uploads of the previous one, and an answer the previous account's server sends late no longer marks a file as backed up for the new account.

<Since version="1.8.0" /> The app sends each file in parts of at most 1 MB, so uploads get through a reverse proxy with the default limit of nginx (`client_max_body_size 1m`), which the proxy of the LibrePhotos Docker setup keeps. Before, it sent 8 MB parts, and such a proxy refused every file over 1 MB. If the proxy refuses even one part as too large (HTTP 413), the app stops trying that file and the **Backup** card says so: raise the proxy's limit (`client_max_body_size` in nginx), for example to `2m`, then retry the failed files. An upload the server dropped after a day, also one whose last part had already arrived, starts again from the beginning instead of failing on every try.

<Since version="1.8.0" /> When the app notices that the server has a new database, for example because you reinstalled it, it checks all pictures it backed up against the server again on its own and uploads the ones the server does not have. It notices within ten minutes while it is open, or the next time it starts.

To upload one picture, also one outside the library, choose **Upload to LibrePhotos** in the viewer's **⋮** menu or in the info panel.

Uploading must be allowed on the server (**Allow uploads** in the admin settings), and your user needs a scan directory.

## What the server adds to the viewer {#what-the-server-adds-to-the-viewer}

For a picture that is on the server, the [info panel](./viewer.md#the-info-panel) also shows:

![The desktop viewer's Info panel for a picture that is on the server: under the keywords, the Albums section lists the server album the picture is in, with an Add to album button](/img/shots/desktop/server-sections.webp)

- **People**: the names of the people the server recognised in it.
- **Albums**: the albums it is in, and **Add to album**, which adds it to one of your albums or makes a new one.
- **LibrePhotos**: the place name and the things the server found in it.

Your edits to its favourite, rating, caption, keywords and date taken are sent to the server too, see [Pictures on your LibrePhotos server](./editing.md#pictures-on-your-librephotos-server).

Without a connection, or for a picture the server does not have, these parts are hidden.

### Similar photos, stacks and more {#similar-photos-stacks-and-more}

<Since version="1.9.0" /> For a picture on the server, the info panel follows the web app further:

- **People**: point at a name, and a frame marks that face on the picture, also when you zoomed in or turned it.
- **Details**: the **ⓘ** button next to the date taken opens **Why this date?**, which shows each of your date rules and what it read from this photo. On your own photos the kind (**Photo**, **Screenshot** or **Document**) is a menu to change it; your choice stays even when the library is scanned again. **+1 format** lists the other files of the same photo, such as the RAW next to a JPEG, and **Duplicates** says when the server has more copies of the file.
- **Location**: the pencil opens **Pick location**. Search for a place, paste coordinates (`48.137, 11.575`, or `48,137 11,575` with decimal commas), or click the map, which is shown when **Show a map from OpenStreetMap** is on in [Settings](./settings.md#maps), then **Save**. The server looks up the place name. <Since version="1.9.0" /> For a file on this computer the pencil edits the file's own location, which is saved on the server too: see [Location](./editing.md#location).
- **Stack**: the photos grouped with it, such as a burst or a RAW + JPEG pair. Click one to open it.
- **Similar photos**: photos that look alike. Click one to step through them in the viewer.

The **⋮** menu has more for a picture on the server:

- **Download** (photos that are only on the server): saves the original file where you pick. Signing in to another account while it downloads stops it, and the file you picked stays as it was.
- **Share link**: makes a link that opens the photo without signing in, with **Copy link**, an expiry (7, 30 or 90 days, or never), **Replace link** and **Revoke**. A link to a server on this computer or your home network works only there, and the dialog says so.
- **Find similar photos**: opens the photos that look like this one.
- **Hide photo** and **Archive photo** (photos that are only on the server; for a file on this computer use [Hide and Archive of the library](./library.md#hidden-archived-trash), which also change the server), and **Unhide photo** and **Unarchive photo** to take it back. A hidden photo is only shown when you choose to see hidden photos in LibrePhotos; an archived one is off your timeline and Memories but still in albums and search.

**Share link**, **Find similar photos**, hiding, archiving, the kind, the location and **Why this date?** are offered for your own photos only; photos someone shares with you show the rest.

## Photos that are only on the server {#photos-only-on-the-server}

<Since version="1.9.0" /> A search result under **Only on LibrePhotos** opens in the viewer. The arrow keys and the filmstrip step through all the results, the ones on this computer first; zoom, slideshow and full screen work as for a file. Zooming in past the screen size loads the original from the server when the viewer can show it as LibrePhotos does (JPEG, PNG, WebP, AVIF and GIF); RAW, HEIC, TIFF and JPEG XL photos, and photos you turned in LibrePhotos, stay at the server's large preview, as in the browser. A video plays from the server. While LibrePhotos converts a video it can't play as it is, the viewer says so with **Retry**; the server keeps converting, and once it is done the video plays and can be sought.

The info panel shows what LibrePhotos shows: the caption, the people, the rating, the date taken, the file name and size, the camera, the place on a map, your tags, the things LibrePhotos found, the albums, and **On** *your server*. For your own photos the caption, rating, favourite (**F**), date taken and tags can be edited, and **Add to album** works; the change goes straight to the server, and a change the server refuses is taken back with a message. Photos someone shares with you, and photos of an account you have since signed out of, are shown without editing.

**Move to trash** moves one of your photos to the trash on the server, after the same question as for a file unless you turned it off; **Undo** in the message brings it back. It is not offered for photos someone shares with you or that are in the trash already. Rotating, **Copy** and **Show in folder** need a file on this computer and are not offered.
