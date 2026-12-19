---
title: "Settings"
description: "Your profile and your settings: language, account, photos, people, search, captions and sharing."
sidebar_position: 19
---

Your profile and your own settings are on this page. The settings for the whole server are in the [Admin area](admin-area.md).

## Profile {#profile}

Open your profile settings with **Account menu > Profile** (on a phone, tap your picture at the right end of the bottom bar, then **Profile**).

Here you can change your name, photo, e-mail address, password and language. You can also set whether you want your profile to be accessible globally or not.

- **Avatar**, **First name**, **Last name** will be shown if you share pictures with other users or when your profile is publically accessible
- **Email** is the address your password-reset link is sent to. The **Forgot password?** link only appears on the login page once an administrator has configured outgoing e-mail (Admin area → Site settings → Email (SMTP)), and resetting your own password only works if your account has an e-mail address set. If it does not, an administrator can still reset your password for you under Admin area → Users.
- **Change password** is for changing your password. <Since version="1.8.0" /> A new password, or a new **Email**, needs your **Current password**, which the page asks for below the password fields. Wrong guesses are limited per sign-in (10 an hour by default) and per account (30 an hour), so someone with a copied sign-in cannot keep you from changing your password in your own browser. An account that only signs in with single sign-on has no password to enter there, and the page does not ask for one: it can set a password, or change its e-mail address, within 10 minutes of signing in; after that, the page offers **Sign in again**, which signs in again with single sign-on. Changing the password signs you out everywhere else at once: your other browsers, devices and API scripts need the new password. The browser you changed it in gets a new sign-in and stays signed in. Saving the password you already have changes nothing.
- <Since version="1.8.0" /> A new **Email** you type here is not used to link a single sign-on login to your account until an admin sets it in the user editor. See [Which addresses are trusted](./single-sign-on.md#which-addresses-are-trusted).
- **Language** sets the language of LibrePhotos in this browser
- **Public sharing** will set if you can be found globally

## Settings {#settings}

These settings belong to you. They change what you see, and how LibrePhotos reads and saves your photos. Nobody else's LibrePhotos changes.

<Since version="1.8.0" /> If saving these settings does not answer within 30 seconds, LibrePhotos says so and reads your settings again. Your edits stay, so you can save them again.

<Since version="1.8.0" /> The page has five parts: **Language and look**, **Account and photo folder**, **Photos**, **People, things and search** and **Sharing**. Each part starts with what people change most often. The rest is behind **Advanced** in the same part, closed when you open the page. Most people never need it. Nothing was removed, and what you had chosen stays as it is.

**Advanced** opens inside the card of its part, so it is clear which part a setting belongs to. Each group of settings in it has its own heading, and **Hide advanced** at its end closes it again.

Under **Advanced**, the page lists what you set differently from the standard, for example **Different from the standard: Time zone**. So you can see it without opening the part. The standard is what a new account gets, and `GET /api/user-setting-defaults/` sends it.

### Finding a section {#finding-a-section}

<Since version="1.4.0" /> Both the Settings page and the Admin area have an **On this page** list. On a wide screen it sits to the right of the cards; on a phone or a narrow window it is a row of buttons under the top bar that scrolls sideways. The entry of the card you are looking at is highlighted, and picking one scrolls to its card.

Every card also has its own link. Hover over a card's title and click the **#** next to it to copy the link, for example `https://photos.example.com/settings#settings-faces` or `/admin#admin-services`. Opening such a link scrolls straight to that card and outlines it for a moment, which is handy when you point someone to a setting. <Since version="1.8.0" /> A link to a card under **Advanced** opens that part first. Links from before 1.8.0 still work.

You can also search: press <kbd>Ctrl</kbd>+<kbd>K</kbd> and type what you want to change, for example `time zone`, `captions` or `duplicate`. The result opens the right card.

### Language and look {#interface}

- **Language** is the language of LibrePhotos in this browser. It is also used for the names of the [things](../search.md) LibrePhotos finds in your photos.
- <Since version="1.8.0" /> **Light or dark** is the look of LibrePhotos on this device: light, dark, or like the device.
- **Time per photo in a slideshow** is how long each photo stays in a slideshow. Default 5 seconds.
- <Since version="1.5.0" /> **Show what's new after updates** After LibrePhotos is updated, a small **What's new** card shows the highlights of the new version once, in the corner of the first page you open. Turn it off to never see the card. **Account menu > What's new** shows the highlights at any time either way. Default **On**. See [The What's new card](../../installation/upgrading.md#whats-new).
- <Since version="1.8.0" /> **Show memories above the timeline** shows the row of [memories](../memories.md) at the top of the **Photos** page. Turn it off for a timeline without it; the **Memories** page stays where it is. Default **On**.

### Account and photo folder {#account-and-photo-folder}

**Open profile** leads to your name, picture, email address and password ([Profile](#profile)).

**Photo folder** is the folder whose photos LibrePhotos shows, with the folders inside it. An admin sees it here and can change it:

- **Choose another folder** opens a window with the same list of folders as the first questions (see
  [Where are your photos?](../first-steps.md#photo-folder)). Click the folder with your photos, then **Read my
  photos**. LibrePhotos starts to read the new folder. The photos it already shows from the old folder stay, also while
  the drive with the old folder is not connected.
- <Since version="1.8.0" /> **Stop using this folder** asks first. After that, LibrePhotos no longer looks for new photos there, also not in a scan that is running. You also cannot add photos from the browser or the phone app until you choose another folder. The photos LibrePhotos already shows stay, and nothing in the folder is deleted. A library with [further folders](../library.md#library-folders) keeps its main folder until those are removed, under **Admin area > Users > Modify > Library folders**.

![The window Choose another folder opens: Where are your photos? The photos LibrePhotos already shows stay. The list of folders with the drives Data (D:) and Photos (E:) and the other folders of Anna, the folder Photos chosen, and the buttons Cancel and Read my photos.](/img/guide/choose-another-folder.webp)

Only an admin can choose folders. Other users read here whether a folder was chosen for them. See [Changing a user's photo folder](../managing-users.md#changing-a-users-scan-directory).

### Photos {#photos}

<Since version="1.4.0" /> **How you mark your best photos** picks how you rate photos on the web. Default **Favorites**.

- **Favorites**: one star toggle. Adding a favorite gives the photo the number of stars set under **Stars that make a favorite**. <Since version="1.9.0" /> Removing it gives the photo back the rating it had before, or 0 if it had none. See [Favorites](../viewing-photos.md#favorites). With **Write edits to files** on, the new rating is written to the file too.
- **Stars**: rate photos with 1 to 5 stars in the photo viewer (keys `0` to `5`) and on the photo page, see their stars on the grid, and set them for a selection with **Set rating**. The favorite toggle is gone in this mode, so a rating only changes when you set it. See [Rating photos with stars](../viewing-photos.md#rating-photos-with-stars).

<Since version="1.9.0" /> **Picks and colour labels** decides when the photo viewer, the selection menu and the timeline's view options offer [picks, rejects and colour labels](../viewing-photos.md#flags-and-labels), and when their keys work. Default **Auto**.

- **Auto**: they appear once a photo in your library has one, for example from Lightroom or digiKam.
- **On**: always.
- **Off**: never. Flags and labels in your files are still read and kept, so turning this on later shows them all. A saved timeline view that shows only picks or one colour shows everything while they are hidden.

![The Photos settings: How you mark your best photos, and below it Picks and colour labels with Auto, On and Off.](/img/guide/settings-photo-labels.webp)

The rest of this part is under **Advanced**.

#### Files, favorites and time zone {#metadata-options}

- **Write edits to files** copies some of your edits into your files, so other apps see them. Each option says what it writes. Default **Off**.
  - **Off**: edits stay in LibrePhotos. Your files are never changed.
  - **Save to sidecar**: ratings, dates, rotations, captions, tags, locations and rights are written to an `.xmp` file next to the photo (an existing one, else a new `IMG.jpg.xmp`, see [Which sidecar is written](../exif-data.md#which-sidecar-is-written)). The photo itself is not changed.
  - **Save to media file**: ratings, dates, rotations, captions, tags, locations and rights are written into the photo file itself. This changes your originals, so keep a backup. Rotations are only written into JPEG, PNG, TIFF and WebP files; other formats, such as HEIC, AVIF and RAW, keep their rotation in LibrePhotos.

  Tags are written as the file's keywords. <Since version="1.5.0" /> Copyright notices, creators and licenses are written too ([Copyright and licenses](../rights.md#in-your-files)); titles are not. Names of people are written only with **Write the names of people into your photo files** (see [People](#face-options)). The tags each edit writes are listed in [EXIF Data](../exif-data.md#what-librephotos-writes), and [Undoing write-back](../exif-data.md#undoing-write-back) says how to take them back. While you edit a date, caption, tags or location in the [photo details sidebar](../photo-details.md), a line under the editor says whether that edit reaches the file. Photos imported from [Nextcloud](../library.md#nextcloud-integration) are never written to: LibrePhotos works on a local copy, which the next scan replaces when the file changes on the server, and nothing is uploaded back. Their edits stay in LibrePhotos.
- <Since version="1.4.0" /> **Write existing edits to files**, under the choice above, writes the edits you made before turning it on, which are only in LibrePhotos, with **Write now**. It writes what your photos carry: ratings above 0, dates and locations you set by hand, rotations, captions you wrote, tags (as keywords) and, with **Write the names of people into your photo files** on, the names of people. A photo without any of these gets no write and no new sidecar. The sentence above the button names the kinds and the number of photos; the dialog before it starts lists each kind with its count. Into sidecars it is a plain confirm; into media files it asks in red, because your originals change. It runs as a **Write metadata to files** job: the row shows how far it got, and the job list has the photos that could not be written. The button waits while **Write edits to files** is **Off** or has a change you have not saved. See [Writing the edits of a whole library](../exif-data.md#writing-the-edits-of-a-whole-library). <Since version="1.5.0" /> It also writes the copyright, creator and license you set in LibrePhotos.
- **Stars that make a favorite** is how many stars a photo needs to be a favorite. Files only know stars and have no favorite of their own. In **Stars** mode it still decides which photos the Favorites page and the timeline's favorites filter show. Default `4`
- **Time zone** is used by the [date rules](./date-rules) that say "in user default timezone" (for example video creation times, which cameras store in UTC, and file times), and to decide which day [Memories](../memories.md) counts as today. It does not change how dates are displayed, and LibrePhotos never writes it to your files. Changing it does not re-date photos already in your library: run **Rescan**, or <Since version="1.4.0" /> click **Apply** under **Dates** on the Library page afterwards ([Applying the rules](./date-rules.md#applying-the-rules)). <Since version="1.9.0" /> A new account gets the time zone of the browser it signs up with, and a user an admin adds, or who first comes in over single sign-on, gets the admin's; an admin made with `userName` and `userPass` in `.env` starts on `UTC`; accounts made by 1.8.0 or older started on `UTC`
- <Since version="1.5.0" /> **Rights for your photos**, a card of its own, holds the creator, copyright notice (`{year}` becomes the year a photo was taken) and license your photos get when their files state none: new photos when they are scanned, the photos you already have when you click **Apply to my photos…**, which asks whether to fill in only what is missing or change every photo. See [Copyright and licenses](../rights.md#default-rights-for-your-photos).

#### How LibrePhotos finds the date of a photo {#how-librephotos-finds-the-date-of-a-photo}

A photo can say in several places when it was taken. These rules decide which one counts. See [Date rules](./date-rules).

#### Photos taken in quick succession {#set-burst-detection-rules}

This is the ordered list of rules used when [stack detection](../stacks-and-file-variants.md) looks for burst sequences — photos taken in rapid succession. <Since version="1.9.0" /> It looks for them after every scan and upload; with every rule off, it does not.

Rules fall into two categories, shown as a **Reliable** or **Guess** badge:

- **Reliable** rules read what the camera noted and are enabled by default: **EXIF Burst Mode Tag**, **EXIF Sequence Number** and **Filename Burst Pattern** (for names such as `IMG_001_BURST001`).
- **Guess** rules are estimates and are present but disabled by default: **Timestamp Proximity** (photos within about two seconds from the same camera) and **Visual Similarity** (visually similar consecutive photos).

For each rule you can toggle it on or off, delete it, or drag it to reorder the list. **Add rule** opens a searchable catalogue of further rules, including **Filename Burst Suffix Only**, **Custom Filename Pattern** and a looser **Timestamp Proximity (Loose)** (about five seconds, any camera). **Reset to defaults** restores the default set. Each rule's parameters are fixed and shown for reference only; there is no parameter editor here.

#### Duplicate photos {#duplicate-detection}

These are your personal defaults for the **Detection options** dropdown on the Duplicates page. They pre-fill that dropdown before you click **Detect duplicates**, rather than running anything on their own. See [Duplicate detection](../duplicate-detection.md) for the review workflow.

- **How alike two photos must be** is the **Visual sensitivity** there: **Strict** (fewest matches, most certain), **Normal** (the balanced default) or **Loose** (most matches, some of them wrong). Default **Normal**
- **Start each search with an empty list** is **Clear pending duplicates** there: duplicates you have not decided about yet are taken off the list before a new search. No photo is deleted. Default **Off**

#### Videos {#experimental-options}

**Convert every video before it plays** converts every video to H.264 as you play it, including the ones your browser could have played as they are. You rarely need it: a video your browser cannot play is converted anyway, without this switch (see [Videos your browser cannot play](../photo-viewer.md#videos-your-browser-cannot-play)). Conversions are capped at 720 lines, so turning this on also means watching a 4K video at 720p.

The first time you play a video that is being converted, it is converted as it plays. A conversion happening live has no known length, so that first play has no duration and cannot be sought — the scrub bar and the seek shortcuts do nothing, and the player says so. Once you are done watching, that same conversion is written to a file in the background — afterwards rather than at the same time, so it never slows down the video you are watching — and every later play of that video is served from it: an ordinary video with a duration, a working scrub bar and working seek keys.

Converted copies are kept under `protected_media/transcoded/` and cost somewhere between 10 and 20 MB per minute of video, depending on how much movement there is in it. The store is capped and prunes the videos you have not watched for longest; an administrator can change the ceiling, or turn the whole thing off, with [`TRANSCODE_CACHE_MAX_GB`](../../installation/features-videos-thumbnails.md#cached-video-conversions).

### People, things and search {#people-things-and-search}

**Name people** opens the [page for naming people](../face-recognition.md). The rest of this part is under **Advanced**.

#### Things and search {#scan-confidence}

**How many things LibrePhotos names in a photo** sets how sure LibrePhotos must be before it names a thing, such as a beach or a dog. **Only sure ones** names fewer, **More** and **All** name more, and more of them wrong. It is for new photos. For all others, choose **Find things again for all photos** on the Library page. Default **Standard**.

##### Photos that only look like what you searched for {#semantic-search}

**Photos that only look like what you searched for** is how many photos a search adds because they look like the search text: up to 100, 50 or 10. **None** searches by text only. Default up to 100. For more information, see [Search](../search.md#enabling-semantic-search).

#### People {#face-options}

LibrePhotos puts faces that look alike and have no name into one group, so that you can name them in one go ([face clustering](../face-recognition.md)). Most of these settings decide how. How sure a suggested match must be is set on the face dashboard with **How sure a suggestion must be** in its **Filter**, not here.

- <Since version="1.5.0" /> **Leave out small faces** skips the faces the face detector finds that are smaller than a share of the photo's shorter side, such as strangers far in the background or faces in a crowd. Options are **Off**, `2%`, `4%` and `8%`; next to them, an example photo marks with a dashed red box the faces a choice skips, and the line under them says what it means in pixels (4% is under 43 px on a 1080 px tall photo). It applies to photos scanned from now on: faces found already stay (delete them on the [face dashboard](../face-recognition.md#delete-faces)), and face regions saved in the file and faces you [draw by hand](../face-recognition.md#add-a-face-the-scan-missed) are always kept. Default **Off**.
- **Faces that make a group** is the smallest number of faces that become a group; a smaller number makes more groups. Options are **Auto**, `2`, `4`, `8` and `16`. Default **Auto**, which lets LibrePhotos choose for you.
- **How strict the groups are**: a higher number only groups faces that clearly look alike, and leaves more faces without a group. Options are `1`, `2`, `4`, `8` and `16`. Default `1`
- **Join groups that look like the same person** joins groups whose faces are this close; a higher value joins more groups of one person, and **Very high** can also join look-alikes such as siblings. Options are **Off** (0), **Small** (0.9), **Normal** (0.95), **High** (1.0) and **Very high** (1.05), distances between face encodings scaled to length 1 (two photos of one person are about 0.9 apart). Default **Normal**.
- **Write the names of people into your photo files**: when enabled, a photo's faces are written as XMP MWG-RS region tags to a sidecar file or to your image files, as chosen under **Write edits to files**, whenever you label, add, delete or restore a face (with that setting **Off** the switch is disabled and nothing is written), so face data stays portable across apps like Lightroom, digiKam and XnView. The names of the people are added to the photo's keywords. See [Face regions](../exif-data.md#face-regions). Default **Off**

#### Captions {#caption-context}

These switches tell the captioning model what LibrePhotos already knows about a photo, so the caption can say who is in it and where it was taken. All are on by default.

- **Use what LibrePhotos knows about a photo** turns the context on. Default **On**
- **Say who is in the photo** includes the name of a recognised person in the prompt so it can appear in the caption. Only available while the switch above is on. Default **On**
- **Say where the photo was taken** includes the photo's geocoded location in the prompt. Only available while the switch above is on. Default **On**

See [Image Captioning](../image-captioning.md) for the captioning model itself.

### Sharing {#sharing}

<Since version="1.9.0" /> This part shows [once sharing leads somewhere](../sharing.md#when-sharing-shows).

**Show the names of people on photos you share**: the people you share photos with always see the date, the place and the things in a photo. With this on, they also see the names you gave to people. Default **Off**. The rest of this part is under **Advanced**.

#### What your public links show {#public-sharing-defaults}

These switches decide what public links show. Photo links always use them, including links you already created, so turning one off hides that detail on every public photo link at once. Album links use them unless the album's own link settings override them. <Since version="1.9.0" /> **Share photo timestamps** is on for a new account; the others are off, and so are all five for an account made by 1.8.0 or older.

- **Share photo timestamps**: show when photos were taken.
- **Share location information**: show where photos were taken.
- **Share camera information**: show the camera make, model and settings.
- **Share captions**: show photo descriptions.
- **Share detected faces**: show the people recognised in photos.

#### Public gallery {#public-gallery-user}

<Since version="1.5.0" /> While the admin has the [public gallery](../public-links.md#public-gallery) open, a **Public gallery** card follows: **Show my public photos in the public gallery** (off by default) puts your public photos on the server's front page next to everyone else's. Next to it, **What visitors see of your photos** lists what the gallery shows, from the switches above.

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Photos](#photos): **How you mark your best photos** was called **Rating style**.
- [Photos taken in quick succession](#set-burst-detection-rules): **Reliable** and **Guess** were called **Hard** and **Soft**.
- [Things and search](#scan-confidence): This setting was called **Confidence level**.
- [People](#face-options): The face options were called **Minimum face size**, **Minimum cluster size**, **Minimum samples**, **Cluster selection epsilon** and **Write face tags to image files**.

**Up to 1.6.0**

- [Photos that only look like what you searched for](#semantic-search): The default was **None**.

**Up to 1.4.0**

- [Public gallery](#public-gallery-user): The switches for what your public links show were not saved: after saving (**Update** in the **Save changes?** prompt) they were off again on the next visit, and public links shared none of these details unless an album link turned them on.

**Up to 1.3.0**

- [Files, favorites and time zone](#metadata-options): **Write edits to files** was called **Synchronize metadata to disk**. It wrote no captions, tags or locations, and it did write into the local copies of Nextcloud photos.
- [People](#face-options): The options of **Join groups that look like the same person** were 0.025 to 0.2, too small to merge anything at all. A saved choice keeps its name when you update.
