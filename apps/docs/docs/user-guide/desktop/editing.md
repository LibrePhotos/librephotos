---
title: "Editing a picture's details"
description: "Favourites, star ratings, captions, keywords, the date taken and the location in the desktop app, where they are saved (XMP sidecar, the file itself, or the app only) and how they reach your LibrePhotos server."
sidebar_position: 2
---

The viewer can change six details of a picture: whether it is a favourite, its star rating, its caption, its keywords, its date taken and its location. They are the same details the web app's photo viewer edits, and they are saved where every photo app can read them, so they also work for pictures that are only on your computer.

<Since version="1.9.0" /> Videos have the same six details. The app never writes into a video file: its edits go into an [XMP sidecar](#the-xmp-sidecar) next to it, also with **Into the photo file**, or stay in the app with **Only in this app**. A sidecar another app wrote is read and updated: `clip.mp4.xmp` first, then `clip.xmp`. When a picture with the same name is in the folder, as with a Live Photo (`IMG_1.HEIC` and `IMG_1.MOV`), `IMG_1.xmp` belongs to the picture and the video only uses `IMG_1.MOV.xmp`. A LibrePhotos server that scans such a folder still reads `IMG_1.xmp` for both. While you are signed in, an edit of a large video reaches the server once the app has computed the video's checksum; if you close the app before that, the edit stays in the sidecar or the app, and the server gets it when you edit the video again.

![The desktop viewer after editing a picture: a toast says the date was saved, and the Info panel shows the new caption, five stars, the date taken, and keywords saved next to the photo in an XMP sidecar](/img/shots/desktop/editing-details.webp)

## Favourite and rating {#favourite-and-rating}

- **Favourite**: the star in the top bar, or `F`. A favourite is a picture rated 4 stars or more, as in LibrePhotos: adding a favourite rates the picture 4 stars (unless it already has more), removing it sets the rating to 0. <Since version="1.9.0" /> If the picture is also on your LibrePhotos server, the server decides instead: it gives the picture back the rating it had before, and the app then saves that rating where your edits are saved. While the server cannot be reached, the picture shows 0 or 4 stars. When you are connected to a server, the app uses your **Stars that make a favorite** from the server's settings instead of 4.
- **Rating**: the five stars under **Rating** in the info panel, or `Ctrl+1` to `Ctrl+5`. Click the current rating again (or press `Ctrl+0`) to clear it.

## Caption {#caption}

Under **Caption** at the top of the info panel, click **Add a caption** or the pencil, type, and click the check mark (or press `Ctrl+Enter`). `Esc` or the cross leaves it unchanged. An empty caption removes it.

## Keywords {#keywords}

Under **Keywords**, click **Add keywords** or the pencil. Type a keyword and press `Enter` (or a comma) to add it; the cross on a keyword removes it, and `Backspace` in the empty field removes the last one. The check mark saves the list. Keywords are what LibrePhotos calls tags: a server that scans the picture turns each keyword into a tag.

The keywords shown are the picture's own keywords, together with the last part of each hierarchical keyword that Lightroom or digiKam wrote (`Places|France|Paris` shows as `Paris`). Removing such a keyword removes its hierarchical entry too.

## Date taken {#date-taken}

Click the pencil next to the date under **Details**, pick the date and time, and click the check mark. The date is the local time the picture was taken, without a time zone, like the camera's own date. The picture moves to its new day in the library. The camera's original date in the file is kept: the new date is stored as the XMP date created, which LibrePhotos and other apps read before the camera's date.

## Location {#location}

<Since version="1.9.0" /> Under **Details**, the pencil next to the location (or next to **No location yet**) opens **Pick location**. Type a town to pick it from the list of towns that comes with the app, paste coordinates (`46.02, 7.75`), or click the map when **Show a map from OpenStreetMap** is on in [Settings](./settings.md#maps), then **Save**. Searching needs no internet and no server.

The position is saved like the other details: in the sidecar as the XMP GPS position, in a JPEG file as its EXIF GPS position, or only in the app. The old position is replaced, also one in the picture's own XMP, and the other GPS details that belonged to it, such as the altitude and the direction, are removed with it. A picture that is also on your server gets the new location there too, also when you set it for many photos at once.

**Remove location** asks first, then takes the picture off **Places** and the location search. With **Next to the photo (XMP sidecar)**, a position stored in the picture file itself stays in the file, but the app remembers that you removed it, so reading the file again does not bring it back. With **Into the photo file** the position is removed from the JPEG, leaving no trace of the old coordinates in it. A picture that is also on your server loses its location there too.

To give many photos the same place, select them in the library and pick **Set location…** under **Photo actions** (⋮). When some of them already have a location, **Only the photos without a location** is ticked; untick it to replace theirs too.

## Where edits are saved {#where-edits-are-saved}

Where your edits go is set under **Where edits are saved** in [Settings](./settings.md#where-edits-are-saved). It works like the server's **Write edits to files** setting:

| Setting | What happens |
| --- | --- |
| **Next to the photo (XMP sidecar)** (the default) | A small text file next to the picture holds the edits. The picture file itself is never changed. |
| **Into the photo file** | The edits are written into the picture's own XMP block, without re-compressing it. Only JPEG files can be changed this way: for other formats saving is refused with a message, and you can switch to the sidecar. A sidecar the picture already has is updated too, because apps read the sidecar first. The file changes, so a backup sees a new file. Videos are never changed: their edits go into a sidecar. |
| **Only in this app** | The edits are kept in the app's database only. The picture and its sidecar are not touched, and other apps do not see them. |

Each panel shows where its picture's edits go, under **Edits are saved** in **Details**.

<Since version="1.8.0" /> Saving a detail and rotating the same picture at the same moment no longer risks a damaged file: the app does one after the other. If another app changes the picture or its sidecar while the desktop app is saving into it, the app keeps the other app's version and shows a message instead of overwriting it; save the detail again.

<Since version="1.9.0" /> This also holds when two copies of the app run at once (on a Mac, `open -n` starts a second copy). Saving into a picture that is a shortcut (a symbolic link) changes the picture it points to, and the shortcut stays. The file keeps what it had: on Windows its creation date, the access rules set on the file itself and extra data other apps keep in it; on a Mac and on Linux its owner and group, so a picture shared with others through its group stays readable for them.

### The XMP sidecar {#the-xmp-sidecar}

The sidecar is the file LibrePhotos itself writes when **Write edits to files** is set to the sidecar, and the one digiKam and darktable use (Lightroom only reads `IMG_1234.xmp`, so it sees the app's edits when such a sidecar was there already):

- An existing sidecar is updated: `IMG_1234.xmp` first, then `IMG_1234.jpg.xmp`, as LibrePhotos reads them (for a video its own `IMG_1234.mp4.xmp` first). Everything else in it (other apps' settings, history, labels, other languages of the caption) is kept.
- Without one, the app makes `IMG_1234.jpg.xmp`, named after the whole file name, so a RAW file and the JPEG next to it (`IMG_1234.CR2` and `IMG_1234.JPG`) do not share one by accident.
- A sidecar the app cannot read (not valid XMP) is never overwritten: saving fails with a message instead.

The values are stored under the names LibrePhotos reads and writes:

| Detail | XMP property |
| --- | --- |
| Rating (and so favourite) | `xmp:Rating`, 0 to 5 |
| Caption | `dc:description`, the default language entry |
| Keywords | `dc:subject` (and `lr:hierarchicalSubject` entries are removed with their keyword) |
| Date taken | `photoshop:DateCreated` |

When a picture is opened, its details are read from the file and then from the sidecar, and the sidecar wins, as on the LibrePhotos server. So a picture you open from Explorer shows the rating and caption another app or another computer saved next to it, and a server that scans a folder with these sidecars picks the edits up.

### In the library and the database {#in-the-library-and-the-database}

Pictures in your [library](./library.md) also keep their rating, favourite, caption and keywords in the app's database, so you can [search](./library.md#searching) by caption and keyword. Pictures opened from elsewhere get a row there too when you edit them. With **Only in this app** the database is the only place the edit is saved; reading the file again later does not undo it.

## Pictures on your LibrePhotos server {#pictures-on-your-librephotos-server}

When you are [connected to a server](./server.md) and the picture is on it (the same file, recognised by its content), each edit is also sent to the server: the rating, the caption, the keywords (as tags) and the date taken. The server then shows the same as the app.

If the server cannot be reached, the change waits in the app and is sent when the server answers again (the app tries every 30 seconds and after you sign in). The latest change of a detail wins: three rating changes made offline send one rating. [Settings](./settings.md#changes-for-the-server) shows how many changes are waiting. A change the server refuses is kept there with **Try again**, not thrown away.

<Since version="1.8.0" /> A waiting change belongs to the server and the account it was made with. If you sign in to another account or another server, it waits until you sign in to that account again, and the other account's changes are sent meanwhile. Being offline for a long time no longer makes a change give up. A keyword change sends only the keywords you added and removed, so a tag someone added to the photo on the server in the meantime stays. Pictures saved **Into the photo file** keep sending their changes to the same photo on the server after every save, although each save changes the file. Changes an older version of the app was still holding when you updated are sent once, to the account you are signed in to, if they were made with that account since you last switched accounts; a keyword change among them only adds keywords. Changes it cannot match are kept, not sent: [Settings](./settings.md#changes-for-the-server) lists them with **Discard**. Changing only the case of a keyword (`beach` to `Beach`) is not sent to the server.

Changes made on the server or in the web app are not copied back into your files by the desktop app.
