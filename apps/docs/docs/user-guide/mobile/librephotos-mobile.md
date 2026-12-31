---
title: "LibrePhotos Mobile"
description: "Try the offline-first LibrePhotos mobile app (not released yet, run it from source): first login, offline browsing, camera-roll backup, sync status, memories, and the share target."
sidebar_position: 3
---

**LibrePhotos Mobile** is the official app. It stores a local copy of
your library on the device, so you can browse your photos, albums, and people
with no connection at all — the network is used only to catch the app up with
the server and to back up new photos from your phone.

It runs on Android and iOS.

:::caution Not released yet
LibrePhotos Mobile has not been published anywhere yet: there is no build on
the Google Play Store, the App Store, F-Droid, or TestFlight, and no `.apk` of it on
the GitHub releases page. Until it is, the only way to use it is to run it from
the source code, as described below. If you want an app you can install from a
store today, see [UhuruPhotos](./index.md#uhuruphotos).
:::

## Trying the app {#trying-the-app}

The app lives in
[`apps/mobile/`](https://github.com/LibrePhotos/librephotos/tree/dev/apps/mobile)
of the LibrePhotos repository. To run it you need a computer with
[Node.js](https://nodejs.org/) 24 and a checkout of the repository:

```bash
git clone https://github.com/LibrePhotos/librephotos.git
cd librephotos
npm ci            # installs the app and the shared API client
cd apps/mobile
```

Then pick one of two ways to get it onto your phone:

- **Expo Go (quickest).** Install the free [Expo Go](https://expo.dev/go) app
  on your phone, run `npx expo start --go` on the computer, and scan the QR
  code it prints. The phone has to reach the computer over the network, and
  Expo Go loads the app from it, so keep `expo start` running while you use
  the app. This works on Android and on iPhone.
- **Development build (closer to a real install).** On Android, with
  Android Studio and a phone connected over USB (or an emulator), run
  `npx expo run:android`. It builds the app and installs it on the device as
  **LibrePhotos**. Background backup and the share target behave best in a
  development build. On iOS a development build needs a Mac with Xcode and a
  paid Apple Developer account.

The [developer guide](../../development/contribution/mobile/index.md) and the
[app README](https://github.com/LibrePhotos/librephotos/tree/dev/apps/mobile#readme)
cover the setup in more detail. Problems and feedback are welcome on the
[issue tracker](https://github.com/LibrePhotos/librephotos/issues) with the
`mobile` label.

## First login {#first-login}

When you first open the app you are asked for your **server address** before
anything else — this is a self-hosted app, so it needs to know where your
LibrePhotos lives.

1. In the **Server URL** field, enter the same address you use to reach LibrePhotos
   in a browser, for example `photos.example.com` or `192.168.1.10:3000`. The
   protocol is optional.
2. Wait for the connection check to succeed.
3. Sign in with your LibrePhotos **username and password**.

<Since version="1.9.0" /> After you have signed in once, the **Server URL** field
starts with the address the app used last, also after a logout. The eye button
next to the password shows what you typed, and hides it again.

<Since version="1.9.0" /> When your server offers [single sign-on](../settings/single-sign-on.md#mobile-app),
its buttons appear under **Sign in** once the server address is typed. A button opens your identity
provider in a browser inside the app; after you sign in there, the browser closes and the app is signed
in. If the provider or the server refuses, the app says why, with the same messages as the web. If the
browser was closed before the sign-in finished, the app shows its own address: when the browser showed
an error, your administrator has to allow that address first.

<Since version="1.9.0" /> **Forgot password?** under **Sign in** asks your server to email a reset
link to the address you type. Without email, the person who runs LibrePhotos can set a new password.

<Since version="1.9.0" /> When signing in fails, the app says whether the name or password was wrong,
whether no LibrePhotos server answers at that address, or whether the server could not be reached.
The sign-in form scrolls above the keyboard.

<Since version="1.9.0" /> **Change password** in the **Account** card of the app's settings asks for your current password first, then the new one, and signs the app in again with the new password; the app waits with everything else until it has, for at most a minute. Your other devices and browsers are signed out. If signing in again fails, the app says that the password changed and asks you to sign in. Signing out while the change is still running signs you out for good: the app does not sign itself in again afterwards.

Your login is stored securely on the device. After the first sign-in the app
begins downloading a copy of your library in the background (see
[Offline mode](#offline-mode)).

<Since version="1.8.0" /> **Log out** removes that copy from the phone, together
with edits made offline that were not sent yet, the backup queue and the cached
thumbnails. It works offline too: the app then says that the server could not be
told, and the sign-in stays valid on the server until it expires. If the app is
closed in the middle of a logout, it finishes the logout the next time it starts,
and tells the server then; if the server cannot be reached, the login screen says so.
If something on the phone could not be removed, the login screen says so: either
the app tries again when it starts, or, when the phone could not even record the
logout, it asks you to sign in and log out again. If the app cannot open its data
on the phone (for example when the storage is full), it shows a message with
**Retry** instead of loading forever.
Signing in to another account or another server starts from an empty copy, with
backup off until you turn it on for that account. When the server ends your
session (after 7 days, or when the refresh token was revoked), the copy stays for
your next sign-in, and so do the edits you made offline that were not sent yet:
they are sent once you sign in to the same account again. A server that is restarting or out of reach no longer signs
you out.

## Offline mode {#offline-mode}

After the first sync, the app keeps a **local mirror** of your library —
photos, albums, people, and shared items — together with grid thumbnails. That
means you can open the app in airplane mode and still:

- browse the full timeline and scroll through every photo's thumbnail,
- open albums, people, places, things, and tags,
- favorite, hide, trash/restore, rate, caption, and add or remove photos from
  albums.

Changes you make offline are saved immediately and **queued**. The next time the
app is online it sends them to the server automatically. A star rating is
written to the photo's file or XMP sidecar when
[Write edits to files](../exif-data.md#what-librephotos-writes) is on, the same as a favorite
set on the web.

<Since version="1.8.0" /> The app sends queued changes in the order you made
them, so the last change you made to a photo is the one the server keeps. It
keeps trying for as long as the phone is offline or the server is down or being
updated, and waits as long as the server asks it to. A change the server refuses
is dropped with a message, and the photo shows what the server holds again. A
change the server fails on eight times in a row stays on the phone:
**Sync status** then says how many changes couldn't be sent, with **Retry** and
**Discard**. Retry tries them once more (the app also does that each time it
starts), and Discard drops them and shows what the server holds. Until then, a
later change to the same photo, album or person waits behind them; your other
changes are still sent. A sync that runs while you edit no
longer undoes the edit on the phone: photos, captions, albums and the names of
people keep your change until the server has it. When the phone was offline,
the app sends what waits at most about 15 seconds after the connection is back,
as long as it stays open. Adding photos to an album sends only the photos, so a
new title somebody gave the album on the web stays.

:::note[Star ratings <Since version="1.3.0" />]
Until this fix, a star rating set in the app showed on the phone but never
reached the server. Saving ratings needs a build of the app that includes the
fix and a server newer than 1.2.1 (1.3.0 or later); an older server rejects the
rating and the app shows an error. Ratings set before the fix exist only on
that phone, so set them again once both are updated.
:::

Full-resolution originals are fetched on demand when you open a photo, so
viewing an original still needs a connection unless it is a photo already on
your device.

<Since version="1.8.0" /> Rotating a photo needs a connection. If the answer
to a rotation is lost and you rotate the photo again, or the photo was turned
on another device since you opened it, the app does not turn it a second time:
it says the photo was already turned or changed and shows it as it is on the
server. Up to 1.7.0 the second try turned the photo by 180°.

<Since version="1.8.0" /> The grid thumbnails stay within the cache size set in
Settings, and when the cache is full the app removes the thumbnails you have
not looked at for the longest time. **Clear cache** in Settings deletes the
thumbnail files from the phone, not only the app's list of them, and waits for
a thumbnail that is being saved at that moment. A thumbnail the app was killed
in the middle of saving or removing is cleaned up the next time it syncs, so no
grid tile stays blank, and an app update keeps the cache.

## In the photo viewer {#viewer-extras}

<Since version="1.8.0" /> While you edit a caption, **Suggest a caption** asks
the server to describe the photo; the suggestion then shows under the text field
and a tap puts it in. The button is there only on your own photos and when image
captioning is on for your server, and it needs a connection. Captions of photos
other people share with you can't be edited.

<Since version="1.8.0" /> A photo of yours with text in it gets a text button in
the top bar. It marks each piece of text on the photo, also while you zoom in; tapping
one copies it. **Show all** lists all the text of the photo, to select a part of
it or copy all of it. This is the text that [text
recognition](../text-recognition.md#selecting-text-in-the-photo-viewer) found on
the server, the same that **Select text in photo** shows in the web app.

<Since version="1.8.0" /> A motion photo gets a **Play motion photo** button in
the top bar that plays its video once. Holding a finger on the photo plays it for as long as
you hold. The video comes from the server, so it needs a connection.

<Since version="1.8.0" /> For a photo you edited on the web, **More** offers
**Save edited to device** and **Save original to device** instead of one
**Save to device**. While the edited picture is still being made, its row says
so.

<Since version="1.9.0" /> The top bar shows the short date, with the time below
it. **More** → **Slideshow** moves to the next photo every 4 seconds; tap the
photo to stop. The menus and the info panel are dark, like the viewer.

<Since version="1.9.0" /> With the info panel open, the photo moves up so it
stays visible above it, and the date shows only in the panel. **Edit** in the
action bar rotates a photo; the date, the place and the tags are edited from the
info panel.

## Search {#search}

<Since version="1.8.0" /> **Filters** under the search field opens a sheet
with the same filters as the web's search: the type (photos, videos or RAW),
the date taken (this year, last year, the last 12 months, or a day to start
and end on), people, a minimum star rating, the camera maker, model and lens
your server suggests, and whether the photo has a location. Filters apply at
once and show as chips under the search field; tap the cross on a chip to
remove it. With filters set, the search field can stay empty.

Next to **Filters**, a button shows the current order, such as **Newest
first**. Tapping it opens **Sort by**: newest or oldest first, or largest or
smallest first. A search by meaning and a search for similar photos also offer
**Best match**, their default. Offline, only newest and oldest first apply, and
the button shows the order the offline results are in.

**Find similar photos** in the viewer's **More** sheet opens search with the
photos that look most like the one you are viewing. It needs a connection, and
a photo that is only on your phone does not offer it.

While the server is still reading or recognizing your photos, search says so
above the results and searches again once it is done. When the server first has
to download what it needs to recognize photos, the notice offers to start that
download.

Online, press and hold a result to select it, then tap more results to act on
them together, as in the timeline.

Offline, the app searches its local copy by place and date. Of the filters,
only the type (photos or videos) and the date taken apply there; the others
are greyed out with "Needs a connection", and searching by filters alone waits
for a connection.

<Since version="1.9.0" /> Before you type, search shows your recent searches,
**Filters** and shortcuts to **Favorites**, **Videos**, **Recently added** and
**Places**, then your people, tags, places and things to tap. The results start right
under the search field. When nothing matches, one message says so, with **Clear
filters** when filters are set, or else a few of your people and tags to try
instead. While results load, grey tiles stand in for the photos.

## Selecting photos and library views {#selecting-and-views}

<Since version="1.8.0" /> **Collections** → **More** has two more views:
**Without location** lists your photos with no GPS position, and **Not in an
album** lists your photos that are in none of your own albums. An album
someone shared with you does not count, and photos other users share with you
are not listed. Both views are read from the copy on the phone, so they work
offline. Grid tiles show a small star on your favorites.

<Since version="1.8.0" /> Long-press a photo to start selecting. In a view
from **Collections** (favorites, trash, without location and the others),
**Select all** next to **Cancel** selects every photo of the view. **More**
in the selection bar now also has:

- **Add a tag**: type a tag or pick one of yours; a new name creates the tag.
- **Mark as photo**, **Mark as screenshot**, **Mark as document**: fixes a
  wrong automatic category, as on the web. Rescans keep your choice.
- **Make public** and **Make private**: the photos show in, or leave, your
  public gallery.

These talk to the server directly, so they need a connection and are greyed
out offline. They are not offered in the **Trash** or when none of the
selected photos is yours, and only your own photos change. A large selection is
sent 5,000 photos at a time; if a part fails, a message says how many photos
were not changed. The phone shows the result after the sync that follows. In the photo info, the line under the date shows whether a
photo of yours is a photo, a screenshot or a document; tap it to change it.

<Since version="1.8.0" /> **More** in the selection bar also changes the date
and place of the selected photos, as on the web:

- **Set date and time** gives them all the date and time you pick.
- **Shift date and time** moves them **Earlier** or **Later** by the days,
  hours and minutes you enter, for a camera whose clock was wrong. Photos
  without a date are left as they are, and a message says how many.
- **Set location** searches for a place by name and gives it to all of them,
  also to photos that had a location.

Like the actions above, these need a connection and change only your own
photos.

<Since version="1.8.0" /> The **Trash** view has two buttons at the top:
**Restore all**, which also works offline (the change is queued like any
restore), and **Empty trash**, which needs a connection. Both ask first.
**Empty trash** asks with the number of photos in your trash on the server,
which can differ from the phone when photos were moved to the trash on the web
since the last sync. Emptying the trash deletes every photo in your trash on
the server, files included, and can't be undone. While photos you moved to or
from the trash on the phone still wait to be sent, **Empty trash** says so and
does nothing, so a photo you restored is never deleted. If such a change
could not be sent at all, it offers **Open Sync status**, where you can retry
or discard it. While the **Trash**
view stays open, the app follows the job and says how it went: how many photos
were deleted, and which stay in the trash because their drive is not connected
or their files are not recognised. If it loses track of the job, it says so.
Then it syncs, and the deleted photos leave
the phone. If you leave the view first, they leave with the next sync.

<Since version="1.9.0" /> Photos keep their own shape in every grid, as on the
web: landscape and portrait photos sit side by side in rows that fill the width
of the screen, instead of being cut to squares. Pinch the timeline with two
fingers for larger or smaller photos; it stays at the photos you were looking at.
Until a photo has loaded, its tile shows a blurred preview of it, also offline.

<Since version="1.9.0" /> The top of the **Photos** tab shows how many photos
the timeline has. Days with only a photo or two share a row, each with its own
date. **Favorites**, **Videos** and **Recently added** are grouped by day
(**Recently added** by the day they were added), and **Videos** and **Recently
added** have a button to show the oldest first. Every view shows its count under
its name. Video tiles show their length in the top corner. While selecting, the
count and **Select all** sit at the top and the actions in one row at the bottom.

<Since version="1.9.0" /> Photos without a date close the **Photos** tab under
**Without timestamp**, and the count at the top includes them ("219 photos · 18
days"). The tab bar hides while you select. A photo the server has no thumbnail
for shows a grey tile with an icon.

## People and faces {#people-and-faces}

<Since version="1.9.0" /> The **People** page lists everyone the app knows,
most faces first. The sort button orders them by name or by number of faces.
Press and hold a person to rename them, merge them into another person, or
delete them; merging and deleting need a connection. The faces button next to
the sort button opens face tagging and shows how many suggested faces wait for
review.

A person's page shows their birth date and age under the photo count, which
counts photos, as on the web. Tap the
line, or use **Add birth date** in the person's menu, to set it; the menu can
also change or remove it. **Review faces** in the same menu opens that person's
faces on the **Named** tab.

If you rename a person to a name another of your people already has, the
server refuses the rename. The app says that the name is already used and shows
the person's old name again; merge the two people instead.

<Since version="1.9.0" /> [Groups of people](../albums.md#groups-of-people) are
the same ones as on the web. Once you have one, the **People** page shows a row
above the people: **All** and one entry for each group, each with the number of
its people. Tap one to show only its people. The people button in the header
opens **Manage groups**, which makes a new group, and renames or deletes one
when you tap it. Deleting a group asks first and keeps its people. Press and
hold a person, or open **⋯** on their page, and choose **Groups…** to tick the
groups they are in: each tick is saved at once, and **New group** makes a group
with the person in it.

<Since version="1.9.0" /> **Share…** in a person's **⋯** menu
[shares the person](../sharing.md#sharing-a-person) with other users of your
server, as on the web. Tap a user to share the person with them, tap them again
to stop. **Where the photos were taken** and **Names of the other people on
these photos** add more to what they see. When photos you labelled after
sharing wait for your review, the person's page says how many; **Review** shows
them, each ticked, and **Share** shares the ticked ones. An unticked photo is
kept back for good.

<Since version="1.9.0" /> People others shared with you show under **Shared
with you** in the row on the **People** page, with whose person it is. Tap one
to see the photos shared with you that show them.

Groups and sharing need a connection: offline the row does not show until the
app has loaded the groups once, and changing them says *Needs a connection*.

<Since version="1.9.0" /> Face tagging is called **Faces**, as on the web. Open
it from **People** in **Collections**, where the link says how many faces wait
to be checked. Each tab shows how many faces it has. Above the faces, the
group's name, or **Add a name** for a group nobody named yet, names every face
shown; under it are the face count and **Review one by one**, and the circle on
the right selects all faces. The scan button next to the title (**Find more
photos**) looks for the named people in all your photos. While faces load, grey
placeholders show where they will be.

**Faces** has four tabs:

- **Suggested**: faces the server thinks belong to a person. Pick a person at
  the top, then confirm or reject each face.
- **Unknown**: faces of no one. Select some and assign a name.
- **Named**: the faces of each named person. Send a wrong face back to the
  unknown faces, give it to someone else, or delete it.
- **Deleted**: deleted faces. Select them and tap **Restore** to give them back
  to their person.

Tap faces to select several at once. **Review one by one** shows one face at a
time with large buttons, and you can swipe the face instead:

- **Suggested**, for a named person: **Confirm** or **Not** *name*. Swipe right
  to confirm, left for **Not** *name*.
- **Suggested**, for an unnamed group of faces: there is no **Confirm**, only
  **Name…** or **Move to Unknown**. Swipe left to move the face to Unknown,
  right to skip it.
- **Unknown**: **Name…** or **Skip**. Both swipes skip.
- **Named**: **Not** *name* or **Name…**. Swipe left for **Not** *name*, right
  to skip.
- **Deleted**: **Restore**. Swipe right to restore, left to skip.

**Undo** takes back your last answer that changed a face's person: **Confirm**,
**Not** *name*, **Move to Unknown** or a new name.

<Since version="1.10.0" /> When another user [shares their names](../sharing.md#sharing-names)
with you, **Suggested** starts with one entry for each of their names that fits
your faces, such as **Gerda? · 6**. Its card says how many of your faces it is
about and who the name comes from. **Yes** names the faces shown, **No** says
they are not Gerda, and tapping the name lets you give another one. The ✓ and
✗ under a face, or a selection, answer for single faces. If you already have
someone called Gerda, the app asks first: **Same person** or **Someone else**.
A bar at the bottom says what happened, and its **Undo** takes it back.

In the photo viewer, the **People** section of the info sheet can also give a
face to another person (**Change person**) or take it off the photo
(**Remove face**). Both need a connection.

## Backup setup {#backup-setup}

The app can back up new photos and videos from your phone's camera roll to your
LibrePhotos server.

1. Open the **Backup** tab.
2. Grant photo-library access when prompted. On iOS you can grant access to all
   photos or a limited selection — the app backs up whatever it is allowed to
   see.
3. Choose **which albums** to back up (for example only your Camera roll).
4. Set the conditions with **Wi-Fi only** and/or **Charging only**.
5. Turn on **Back up my photos**.

<Since version="1.9.0" /> Without photo access, the Backup screen says **No photo access** and
offers **Allow access**: the app asks the phone again, or opens its settings for the app when the
phone no longer asks. The app asks for photos and videos only. **Back up now** shows once the backup
is on and the app has access; the queue shows only while something is waiting.

<Since version="1.8.0" /> Each album has three choices: **Off**, **Backed up**
and **Excluded**. One tap sets the one you want; a photo in an excluded album is
never backed up, also when it is in **All photos** or in another album you back
up. Choosing albums never turns the backup on. When you turn it on with **All
photos** backed up and no album excluded, the app asks first whether you want to
exclude albums, so private albums are not sent before you get to them. Every album
on the phone is listed as soon as the first scan starts, so you can exclude one
before the scan has reached its photos. While the
backup is already on, the app waits five seconds after you choose **Backed up**
for an album before it starts, and every further choice in that time restarts the
wait; the next background run can still start sooner, so exclude albums before
you back up an album that holds them.

<Since version="1.8.0" /> On Android the app asks for access to the location
stored in your photos together with access to the photos. Without it, Android
removes the GPS location from every photo the app reads, and backed-up photos
showed up on the server without a place.

<Since version="1.9.0" /> Android gives the app the location whenever it gives it
the photos, with **Always allow all** as with **Allow limited access**. If the
phone still keeps the location back, the app backs up your photos without it, and
the Backup screen says **Backing up without location**. Tap it to allow the
location: the app asks the phone, or opens its settings for the app. Photos sent
before that stay on the server without a place. The app knows a photo by its
content and counts them as backed up, so it does not send them again. On iOS the
app always sends the original file with its location; there is nothing to allow.

Backup needs two things an admin sets up on the server:

- **Uploads must be enabled.** The **Allow uploads** switch in the admin area has
  to be on. That switch is the authoritative setting; the `ALLOW_UPLOAD`
  environment variable only supplies its initial default (see
  [Environment variables](../../installation/environment-variables.md)).
- **Your account needs a Scan Directory** that exists on the server. Uploaded
  files are saved in its `uploads/web/` folder, or in the `web/` folder inside
  the upload folder an admin set for you (see
  [Upload folder](../managing-users.md#upload-folder)). See
  [How to Change Your Scan Directory](../first-steps.md#how-to-change-your-scan-directory).

If either is missing, the server rejects the upload.

<Since version="1.8.0" /> Videos are backed up like photos. The app reads a
video only right before its upload, when **Wi-Fi only** and **Charging only**
allow it, to see whether the server has it already, so a long video does not slow
down the scan of your camera roll.

The Backup tab shows progress and a per-item queue. Photos already on the server
(matched by content, so duplicates are never re-uploaded) are skipped. A backed-
up photo's badge flips from *pending* to *synced* once the server confirms it.
Backup continues in the background within the limits your phone's operating
system allows; keeping the app in the foreground is the fastest way to clear a
large backlog.

<Since version="1.5.0" /> After an upload the server still has to make the
photo's thumbnails before it shows up in your timeline. Until the app's next
sync brings it in, the Backup tab counts it as *processing on the server*, its
queue row says **Processing on server**, and its grid tile shows an hourglass
instead of the upload arrow. The Backup tab only says everything is backed up
once the server has finished.

<Since version="1.8.0" /> When the app starts, when you open the **Backup** tab
or tap **Back up now**, when the phone reports a change to the photo library while the app runs (at
most once every ten minutes; a change within ten minutes of the last comparison
is compared when they are up), and at least once a day, the backup scan compares
each photo on the phone with the one it backed up. So it notices a photo you
edited on the phone (the edit keeps the photo's date), also one whose original
is only in iCloud, a photo you moved to another album (Android does not report a
move to the app), and a photo deleted and another added in between two scans.
In between, a scan only looks for new photos, at most once a minute while the
phone keeps reporting changes. An edited photo is backed up again as a new photo
on the server; the version backed up before stays there. A photo in an album you
excluded from backup is not backed up again. On a large camera roll the
comparison reads the library in small steps and carries on where it stopped if
the app is closed, also through thousands of photos that share one date or have
none.

<Since version="1.8.0" /> When the modification date of a photo whose original is
only in iCloud changes, the app downloads the original once to see whether the
photo itself changed. On iOS a change to its metadata alone, such as marking it
as a favorite, can cause that too. The download waits for **Wi-Fi only** and
**Charging only** like an upload. If the photo is the same, it is not uploaded a
second time.

<Since version="1.8.0" /> A photo the app backed up and you then deleted on the
server stays deleted: the app uploads it again only after you edit the photo
itself on the phone, or share it to LibrePhotos. When the app notices that the
server has a new database, for example because you reinstalled it, it checks all
its photos against the server again on its own and sends the ones the server does
not have. After you restored the server from an older backup, tap **Check all
photos again** on the Backup tab: the app does the same check. Both also send
photos you deleted on the server.

<Since version="1.9.0" /> This also holds for a photo that was on the server before the app backed it
up, for example one you uploaded from another device: once the app has seen it on the server,
deleting it there keeps it deleted.

<Since version="1.8.0" /> Right before each upload the app checks your album
choices again, and asks the phone whether the photo is in an album you excluded.
A photo that is, or that is in no selected album any more, leaves the queue
without being uploaded, also when it was queued before you changed the choice;
select its album again and it is queued again. If the phone does not say which
album a photo is in, the photo waits while the others go on: the Backup tab shows
how many wait, and the app asks again after 15 minutes at the earliest, with its
next sync, or when you tap **Back up now**. Excluding an album does not
stop a photo that is already being sent, and while the app may only see the
photos you selected for it on iOS, it cannot see which albums a photo is in, so
only exclusions it learned about before count.

<Since version="1.9.0" /> When you narrow the app's access to selected photos, the queued photos it can
no longer read wait instead of failing: the Backup tab says how many wait and why. The app tries again
after 15 minutes at the earliest, or when you tap **Back up now**. Allow access to all photos to back
them up.

<Since version="1.8.0" /> When an excluded album disappears from the phone, for
example because you deleted it or moved its photos elsewhere, its photos are no
longer held back: they are backed up if they are in an album you back up. The
app forgets the album's photos only after a full comparison with access to all
photos, and only when the phone says the album is gone. If the same album comes
back, for example a folder on a memory card you put back in, it is excluded again.

<Since version="1.8.0" /> **Wi-Fi only** holds for the whole upload: the app
checks again right before a photo is sent and stops the upload when the phone
leaves Wi-Fi (or the charger, with **Charging only**). The Backup tab says
*Waiting for Wi-Fi*, the photo continues later from the last part the server
confirmed, and an upload stopped this way does not count as a failed attempt. When the phone is back on
Wi-Fi while the app is open, the waiting uploads start within a minute, without
scanning the photo library again; before, they waited for the next time the app
was opened. Two limits: the app notices the move off Wi-Fi a moment after it
happens, so the end of a photo can still go over cellular; and on iOS an upload
that carries on while the app is in the background cannot be stopped until the
app runs again.

<Since version="1.8.0" /> A photo the server rejected five times (for example
because your account has no Scan Directory) is no longer sent again on every
sync. It stays in the queue as failed until you tap **Retry failed** on the Backup tab.

<Since version="1.8.0" /> Only answers of your server count as a failed attempt.
When the server cannot be reached, or the sign-in page of a hotel or train
Wi-Fi answers instead of it, the photo waits and is sent when the server is back.
If the connection drops again and again for the same photo while the server
answers, each try counts, so the photo ends up in the failed list instead of
waiting forever. Such a page does not sign you out either: only your server's own
refusal does, or your sign-in running out while the server stays out of reach.
**Share** in the viewer says *Could not share this item* instead of handing the
page to another app.

<Since version="1.8.0" /> The app sends each photo and video in parts of at most
1 MB, so uploads get through a reverse proxy with the default limit of nginx
(`client_max_body_size 1m`), which the proxy of the LibrePhotos Docker setup
keeps. When an upload stops (the app is closed, the phone leaves Wi-Fi, the
connection drops), the next attempt continues from the last part the server
confirmed instead of starting again. An upload the server dropped after a day
starts again from the beginning, and so does a photo that changed on the phone
in between. On iOS each part is its own background transfer: when iOS suspends
the app, the part in flight can still finish, and the next part goes out when
the app runs again. If the proxy refuses even one part as too large (HTTP 413),
the app stops trying that photo and the Backup tab says so. Raise the proxy's
limit (`client_max_body_size` in nginx), for example to `2m`, then tap **Retry failed**.

## Account and library {#account-and-library}

<Since version="1.9.0" /> Tap your name at the top of the **Account** screen to
edit your profile: first name, last name, email address and **Public sharing**.
Changing the email address asks for your current password first. **Choose from a
face** lists the people with a face, and **Upload** makes the face you picked your
profile picture. These changes need a connection.

<Since version="1.9.0" /> **Settings** also holds the preferences the web app keeps
for your account: how you mark your best photos (favorites or stars), how many
things LibrePhotos names in a photo, how many photos that only look like what you
searched for a search shows, whether the people you share with see the names of
the people in your photos, and whether the highlights of a new version show after
an update. Each one is saved on the server as soon as you pick it. The
**Language** list shows only the languages the app has a translation for:
English, German and French. If you picked another language in an earlier
version, the app switches back to English.

<Since version="1.9.0" /> **Library** on the Account screen is there for every
user, not only for admins. It shows:

- the counts the web app's Library page shows (photos and days, people and faces,
  events and places), with the photos whose files are missing and a **Remove**
  button for them, which asks before it deletes them;
- **Scan** and **Full rescan**, with the progress of the scan you started;
- the **Processing status**: what each stage (thumbnails, things, search, places,
  faces, text, captions) still has to do, with **Run now**, the failures of its
  last run, and **Try again** for face regions with no face match. When every
  stage is done, the card is one line with **Show details**;
- the library actions: generate events, regenerate event titles, find more photos
  of the people you named, and rescan faces;
- your jobs, with **Cancel job** for a job that runs and **Remove entry** for any
  job but the scan the next scan builds on. Admins can switch to everyone's jobs.
  Jobs that wait come first; each job shows when it started, or when it was queued
  while it waits, as in the web app's job list.

While a job runs, the top of the screen shows it with its progress, as the
progress ring around the avatar does in the web app. A job that has not started
yet shows as **Waiting to start**, at the top and in the processing stage it
belongs to. While a job runs or waits, or the phone is offline, the buttons that
start a job are off, and the top of the screen says why. Without a photo folder,
scanning waits for an admin to set one. When a card cannot reach the server while
the phone is online, it says **Couldn't load this.** with **Retry**; offline it
asks you to connect.

<Since version="1.9.0" /> After the server was updated, the app shows once what
is new in the versions since you last looked, like the web app does. **What's new**
on the Account screen shows them at any time. The notes describe the whole
release, so some of their steps are for the web app. Turn it off with **What's
new after updates** in Settings.

<Since version="1.9.0" /> The Account screen switches between a light and a
dark look (**System** follows the phone) and links to the **Trash**.

<Since version="1.9.0" /> The Account screen also shows how full the server's disk is, and the
server's version next to its address. Tap a number under **Library stats** to open those photos.
**Photos** counts photos and videos without the hidden and archived ones, as the web and the
Library page do. In Settings, **Backup** opens the Backup screen, which holds the Wi-Fi and
charging rules; **Favorite from** shows only when you mark your best photos with stars; and
**Memories row in Photos** sits next to the memories reminder.

<Since version="1.9.0" /> The light and dark choice is in Settings only. Sizes use the same units as
the web (1 TB is 1000 GB), so the storage bar reads like the web's. **About** on the Account screen
shows the server version and links to the documentation and to **Support us**. Settings has
**Slideshow** (seconds per photo in a memory), and **Advanced** holds **Things per photo**,
**Visual matches** and how strictly **Duplicates** are matched, as on the web. **People** on the
Account screen counts the people you named and opens them.

## Sync status and repair {#sync-status-and-repair}

Open **Sync details** (at the end of Settings) to see what the app is doing:

- the last sync time and result,
- how many items were added, updated, or removed,
- a running log you can **export** to attach to a bug report.

Because the local copy is disposable, the app can always recover from a bad
state by **re-syncing from scratch**. If counts ever drift from the server the
app schedules this automatically, and you can trigger it yourself from the Sync
status screen. A re-sync never loses server data — it just rebuilds the local
mirror.

<Since version="1.8.0" /> The automatic re-sync after a count mismatch also
removes the photos, albums and people the server no longer has, so the mismatch
is not reported again on every sync. A change you make while a sync runs is
sent before the rest of that sync, so it doesn't wait for a long first backup.
When the server refuses a change to an album or a person, the app reads the
albums or people from the server again right away, so the phone shows what the
server holds.

<Since version="1.8.0" /> As photos come back after a re-sync, they show any
favorite, hidden, archived, trash or rating changes still waiting to be sent.
If the server rejects a change, the app restores the server's value once no
other queued edit affects that value.

<Since version="1.9.0" /> **Problems** lists each failing stage once, with how often it failed and a
short reason such as **No photo access**; tap it to see the full error and **Copy details**. When
photo access is the reason, **Allow access** opens the phone's settings for the app.

<Since version="1.9.0" /> The top of the screen says **Up to date**, **Syncing** with what is being
updated, or what stops the sync (**Paused · No photo access**). The number next to **Problems** is
the sum of its rows. **Details** opens the tasks, the progress per stage, what is on this phone, the
log and **Repair sync**. The Account screen lists **Sync** only while something failed or waits to
be sent.

## Albums, events and tags {#albums-events-and-tags}

<Since version="1.8.0" /> The lists of **My Albums**, **Events**, **Things**,
**Places** and **Tags** each have a sort button in the header. My Albums
remembers its order; the other lists start from their usual order each time.
In My Albums a lock marks a locked album, a globe one with a public link, two
people one you shared, and one person an album someone else shared with you. The lock and the globe come from the server and show
while the app is online; the two sharing marks come from the phone's copy and
show offline too.

An album's **⋯** menu also offers **Lock album** and **Unlock album** for your
own albums: a locked album keeps its photos as they are. While the app is
online, a locked album offers no **Remove** and cannot be picked in **Add to
album**. On an album someone
shared with you, the menu offers only **Leave album**, which takes the album off
your albums after you confirm; the owner can share it with you
again. **Remove** and **Set as cover**, in the selection bar and in a photo's
info, are only there in your own albums.

An event's **⋯** sets its cover from its photos (or back to the automatic cover)
and deletes the event, after asking; its photos stay. The **⋯** on the Events
list starts **Regenerate events** on the server; new events show up after the
next sync. A tag's **⋯** renames it, merges another tag into it, or deletes it
(its photos stay); long-press a tag in the Tags list for the same menu. In
Things, Places and Tags, long-press a photo to select photos, as in the
timeline. All of these need a connection.

<Since version="1.9.0" /> Under an album's name the app shows how many photos
it has and the months they were taken in, and who it is shared with. An event
shows its date and photo count, and a tag, thing or place its photos and days.
On your own albums a share button sits next to **⋯**. Photo tiles show a
video's length, **RAW** for a photo with a RAW file, and a star on favorites.
In the **Collections** tab, tags show their cover photos, and the **People**
section names everyone on two lines. **Folders**, and **Places** and **Things**
while you have none, are rows of the **More** list, rows with no photos are
dimmed, and **Duplicates** and **Stacks** show how many there are.

The **+** at the top of **Collections** makes a new, empty album. **My Albums**
counts only your own albums; albums others shared with you have their own
**Shared with you** row. Tags and events are counted as tags and events, and
each event card shows its date. Square tiles keep the upper part of a tall
photo, where faces usually are.

### Collections {#collections}

<Since version="1.9.0" /> [Collections](../albums.md#grouping-albums-into-collections)
are your own groups of albums, the same ones as on the web. They are not the
**Collections** tab at the bottom of the app. Once you have one, **My Albums**
shows a row above the albums: **All**, one entry for each collection and **Not
in a collection**, each with the number of its albums. Tap one to show only its
albums. The folder button in the header opens **Manage collections**, which
makes a new collection, and renames or deletes one when you tap it. Deleting a
collection asks first and keeps its albums. On one of your albums, **⋯** →
**Collections…** lists your collections with a check at the ones that hold the
album: tap a collection to put the album in or take it out. The change is saved
at once, and **New collection** makes one and puts the album in it. An album
someone else shared with you has no **Collections…**. Collections need a
connection: offline the row does not show until the app has loaded them once,
and changing them says *Needs a connection*.

### Comments and likes {#comments-and-likes}

<Since version="1.9.0" /> A photo opened from one of your albums, or from an
album someone shared with you, shows **Comments** at the end of its details,
the same thread as on the web (see
[Comments and likes](../sharing.md#comments-and-likes)). The heart next to the
title likes the photo or takes the like back, with how many people liked it and
who. Under it are the comments, with who wrote them and when, and a field to
write one; **Send** posts it. The **⋯** on a comment offers **Edit** on your own
comments and **Delete** on your own, or on any comment in an album you own.
Deleting asks first. When the album's owner turned comments off, the details say
so and offer no field and no heart. The thread belongs to the photo in that
album: a photo you swipe to that is not in the album shows none. Comments and
likes need a connection; offline the section says so.

## Places map and your places {#places-map-and-your-places}

<Since version="1.9.0" /> The **Places** list starts with a **Map** card. The
map shows OpenStreetMap tiles with your photos on top: nearby photos are
grouped under one thumbnail with a count. Drag to move the map, pinch or use
**+** and **−** to zoom. Tapping a group zooms in until it splits; tapping a
single photo opens it, and a group that stays together at the closest zoom
lists its photos at the bottom of the map. The photos come from the phone's
copy of your library, so they show offline too; map tiles you have not looked
at before stay blank until the phone is online again.

Under the map card, **Your places** lists the places you drew on the
[Places page](../places.md#your-places), with their photo counts. Tap one to see
its photos (long-press a photo to select photos); its **⋯** renames or deletes
the place (its photos stay), and the map button shows it on the map. To add a
place, long-press the map where it is, pick a radius with **+** and **−**, give
it a name and tap **Save place**; the panel shows how many of your photos are
inside. Your places show on the map as blue circles, and tapping one opens it.
Your places, adding, renaming and deleting them need a connection. The phone
does not edit a place's circle or icon yet: do that on the web.

<Since version="1.9.0" /> The map is titled **Places**. When none of your photos
has a location, the title says so.

## Memories and Rewind {#memories-and-rewind}

<Since version="1.8.0" /> Above the **Photos** timeline, **Memories** shows the
same memories as the web app: one story card per earlier year with photos from
around today ("2 years ago"), or, on a day without any, the month in earlier
years ("August 2019"). **See all** lists them, with **Play all** to play every
year in a row. Without a connection, or with a server too old to send
memories, the app shows the photos it has synced from this day in earlier
years instead, and a tap opens them in the viewer.

<Since version="1.9.0" /> **Memories row in Photos** in the **Memories** card of
Settings turns this row off or back on. It is the same
setting as **Show memories above the timeline** on the web, so turning it off on
one turns it off on both. The row only shows once the app has your account's
settings from the server, so it never appears and then goes away. When the app
cannot reach the server, it shows the row as before, with the memories it has
on the phone. With the row off, the memories reminder still opens the list of
memories. Turning the switch needs a connection.

A tap on a card plays the memory full screen, like a story. Each photo stays for
the slideshow interval of your account (5 seconds unless you changed it on the
web), and the bar on top shows how far along it is. Videos play muted until they
end; one that cannot play shows as a still. Tap the right side to go on, the
left side to go back, hold anywhere to pause, and swipe down or tap ✕ to close.
The memory also pauses while the app is in the background.

<Since version="1.8.0" /> From 20 December to 6 January, when the year has at
least 10 photos, the account screen has **Your Rewind**: your year in photos as a few slides (how many photos you took,
the people and places you photographed most, your busiest month). Tap the right
side to go on and the left side to go back. The last slide shows what the
cheapest cloud plan for your library would have cost this year and a button
that opens LibrePhotos on GitHub to give it a star. While the server allows it (the
**Show Rewind around Christmas** site setting), the app opens a year with at
least 10 photos by itself once, when you are on the Photos tab with nothing
open on top of it. Opening it from the app or the web during the season counts
as seen on both. Rewind needs a connection.

<Since version="1.9.0" /> Opened outside the season, Rewind shows the latest
year with at least 10 photos. If no year has enough, it says so, and if the
server cannot be reached, it offers **Retry**.

<Since version="1.9.0" /> A memory plays full screen. **Share** and **Open
photo** at the bottom share the photo on screen or open it in the viewer; hold
the photo to pause.

## Duplicates and stacks {#duplicates-and-stacks}

<Since version="1.9.0" /> **Collections** has an **Organizing** list with
**Duplicates** and **Stacks**, as on the web (see
[Duplicate detection](../duplicate-detection.md) and
[Stacks and file variants](../stacks-and-file-variants.md)). Both need a
connection.

**Duplicates** shows one group of duplicates at a time, as a card: its photos
side by side with resolution, file size, date, camera and path. Tap the photo to
keep (the app picks the one kept before, the server's suggestion or the
largest), then **Keep selected, trash the rest**, or **Not duplicates**, or
**Skip**. Swipe to move between groups. After you keep a photo, **Undo** brings
the others back from the trash. The **Resolved** and **Ignored** tabs
show the groups you already reviewed; a resolved group can be undone or
resolved again with another photo. **Find duplicates** in the **⋯** menu starts
looking for duplicates on the server.

<Since version="1.9.0" /> The tabs show how many groups each has, and the
**Not duplicates** tab is called **Ignored**. With nothing to review, the page
offers **Find duplicates**, and an empty **Stacks** page offers **Find stacks**.

**Stacks** lists your bursts, exposure brackets and stacks you made. Open one to
see its photos; tap a photo to open it, make it the stack's cover, or take it out
of the stack. A stack left with one photo goes away. **Unstack** in the **⋯**
menu removes the stack and keeps its photos; **Find stacks** looks for bursts.

A photo's info shows its stacks with their other photos: tap one to open it,
**Open stack** to see the whole stack, and on your own photos **Make cover** and
**Remove from stack**. Select photos in any photo grid (the timeline, the views
in Collections, albums, people, folders and search results) and use **More** for
**Create stack**, **Merge stacks** (merges the stacks you made that the photos
are in) and **Break apart stacks** (takes the photos out of the stacks you
made). Like the other edits on the server, they are not offered in the Trash or
when none of the selected photos is yours. Selection mode ends as the change
starts, and a message says how it went. Breaking apart works on up to 100
selected photos at a time. Photos that are only on this phone and not backed up
yet, and photos of other people, are left out, and the app says how many. Before you keep a photo of a duplicate group, the app checks the group
again; if it changed since you saw it, nothing is moved to the trash and the card
shows the group as it is now.

## Sharing {#sharing}

<Since version="1.9.0" /> **Share album** in the **⋯** menu of one of your
albums opens its sharing. **Public link** turns the album's link on or off
(turning it off asks first, and the old link never works again); while it is
on, **Copy link** and **Share link** hand it on, the latter through the phone's
own share sheet, and **Custom link** sets the end of the address, such as
`summer-2026`. Under **People**, **Add people** shares the album with another
user of the server, who can then view it; tap a member to change them to **Can
add photos** or back to **Can view**, or to remove them. Taking **Can add
photos** away from someone takes the photos they added out of the album, so the
app asks first. **What members see** sets which details of the photos members
may see, and whether they can comment and like.

The **Sharing** screen (under **More** on the Collections tab) shows what you shared and what others
shared with you. On **Shared by me**, long-press a photo to select photos, then
**More › Stop sharing**: with one person the app asks to confirm, with several
it asks with whom, or with everyone. **Share** in the selection bar of any grid
also offers **Stop sharing with…**.

**Public links** lists your albums with a public link (tap one to change its
sharing) and your photo links. <Since version="1.9.0" /> The **⋮** of an album copies or shares its
link, or stops sharing it. Each photo link can be copied, shared, given an
expiry (in 7, 30 or 90 days, or never), replaced by a new link, or revoked. To
make a link for one of your own photos, open it and choose **More › Photo link**.
A link that expired says so under its address.

**Library sharing** shares your whole library, read-only, with another user:
**Share my library**, then choose what they see (location, people names,
camera information, captions, original files). Tap a person to change that or
to **Stop sharing**. The libraries others share with you are listed below it:
tap one to browse it, or tap the exit icon to leave it.

<Since version="1.10.0" /> **Names** [shares the names you gave to
faces](../sharing.md#sharing-names): **Share names**, pick a user, then
**Everyone** or some of your groups of people. Only names go, no photos. Tap a
person to change that or to **Stop sharing**. When someone shares their names
with you, **Shared with me** shows **Names** too, where **Stop** ends it.

<Since version="1.9.0" /> **Shared by me** shows each album with its cover, its number of photos and
the people it is shared with. **Public links** shows how many links you have, and **Library
sharing** with how many people you share your library.

On **Shared with me**, the people, places and things of the photos others
shared with you come before the albums and photos; tap one to see its photos.
All of sharing needs a connection.

## Memories reminder {#memories-reminder}

The app can remind you about your **memories** — photos from this day in
previous years. Turn on **Memories reminder** in Settings and pick a time: on
each day that has memories you get a local notification at that time saying
from how many earlier years they are, and tapping it opens the memories. Days
without memories get no notification.

The reminders are planned on the device two weeks ahead, from the photos the
app has synced, so they work without any push service. They are planned again
whenever you open the app, after each sync, and when you change the time or
the app language. If the app is not opened or synced for two weeks, the
reminders stop until it is.

## Share target {#share-target}

LibrePhotos Mobile registers as a **share target**. From another app —
Photos, a browser, a messaging app — use the system **Share** sheet and pick
LibrePhotos to send images into your library. On Android this works in a
development build (not in Expo Go, which registers as its own app); on iOS the
share extension is being finalized.

<Since version="1.8.0" /> Shared photos upload even when backup is off: the
**Backup** switch only covers the camera roll. They still wait for Wi-Fi or
the charger when **Wi-Fi only** or **Charging only** is on. Sharing the
same file again after it was uploaded checks it again: a changed file is
uploaded, and an unchanged one shows as already on the server.

<Since version="1.9.0" /> **Share** in the viewer also works for a photo you shared to LibrePhotos: the
app copies it first, because other apps only take files.

<Since version="1.9.0" /> **Add to album** on the share screen picks one of your albums or names a new
one, like dropping files on an album in the web. The photos go into it once every upload of the share
has finished, including the ones that were already on the server; a new album is made then, with the
photos in it, and nothing is made when no upload succeeded. A photo whose upload failed for good, or that
is retried after the others went into the album, stays in your library only. Clear the choice with the
cross to upload to the library alone. Albums made offline that the server does not know yet are not
offered.
