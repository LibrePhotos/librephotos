---
title: "Public links"
description: "Share albums and photos with people who have no account: links, expiry, QR codes, public photos and the public gallery."
---

With a public link, people can see your photos without an account on your LibrePhotos. To share with people who have an account, see [Sharing](sharing.md).

## Public Album Sharing via Link {#public-album-sharing-via-link}

You can create a public link for any user album, making it accessible to anyone — even people without an account on your LibrePhotos instance.

### Creating a Public Link {#creating-a-public-link}

1. Navigate to the album you want to share publicly
2. Open the sharing dialog (three-dot menu → **"Sharing"**)
3. Toggle **"Public sharing"** on
4. A unique URL slug is generated automatically

The public album is accessible at `https://your-instance/public/s/{slug}`.

On your public profile, `https://your-instance/public/<username>?album={slug}` shows the same album. A link always needs the slug: the album's number alone opens nothing for a visitor.

The dialog shows it as the **Album link**, with buttons to copy it and to open it in a new tab.

### Who can open your links {#who-can-open-your-links}

<Since version="1.8.0" /> A link starts with the address you opened LibrePhotos at. Not every address works for other people, and the dialog says so:

| You opened LibrePhotos at | Who can open the link | What the dialog says |
|---|---|---|
| `localhost`, `127.0.0.1` or `::1`, for example in the Windows app | Only this computer | *Only this computer can open this link.* |
| An address in your home network: `192.168.…`, `10.…`, `172.16.…` to `172.31.…`, or a name like `photos.local` | Everyone in the same home network | *This link only works in your home network.* |
| Any other address, for example `https://photos.example.com` | Whoever can reach that address | Nothing |

You can still make and copy such a link. To give a photo to someone who cannot open it, [download the photo](./photo-viewer.md#downloading-photos) and send it, for example by email. The **Share link** dialog of an open photo has a **Download photo** button for that. For an [edited](./editing-photos.md#downloads-and-sharing) photo it saves the edited picture, never the original. While the edited picture is not ready, the button is grey and says why.

The note is in the album's sharing dialog, in the **Share link** dialog of a photo, above your photo links under [Public Links](#public-links) and in the QR code panel. **Make public** says it when it copies the links.

If LibrePhotos runs on your own server with an internet address, open it at that address before you make a link (see [Behind a reverse proxy](../installation/unified-deployment.md#behind-a-reverse-proxy)).

### Slideshow Link {#slideshow-link}

<Since version="1.4.0" /> Under the album link, the dialog also shows a **Slideshow link**: the same address with `?slideshow=1` added (`https://your-instance/public/s/{slug}?slideshow=1`), with its own copy and open buttons. Whoever opens it sees the album start as a slideshow from its first photo, in the [lightbox](./viewing-photos.md), instead of the photo grid. It is handy for a photo frame, a TV or a party screen.

- The slideshow link is the album link with a different start: it shows the same photos and the same Photo details, expires with the album link, and stops working when you turn public sharing off. There is no separate link to revoke.
- Visitors have no LibrePhotos settings, so a photo stays on screen for 5 seconds. They can change the interval in the lightbox, pause with the play button or `s`, and step through with the arrow keys.
- The slideshow stops at the last photo. Closing the lightbox shows the album's photo grid, and the address goes back to the plain album link.
- <Since version="1.8.0" /> **Wall display** in the ⋮ menu has **Show a QR code**, off by default. It puts a changing QR code in the corner; scanning it opens the current photo of the album on a phone.
- When the visitor's device asks for reduced motion, photos cross-fade instead of zooming in.

Only whole albums can be shared as a slideshow: there is no slideshow link for a hand-picked selection of photos. Put the photos in an album and share that.

### QR Codes {#qr-codes}

<Since version="1.7.0" /> Every public link has a **Show QR code** button next to its copy button: the **Album link** and the **Slideshow link** in the album's sharing dialog, the photo **Share link** dialog from the lightbox, and each photo link under the **Photos** tab of your **Public links** page. It opens the full link as a QR code. Point a phone's camera at it to open the link on the phone, or click **Download SVG** to save the code as an image you can print or put on a slide. The code stays black on white in the dark theme, because that is what phone cameras read. While a new album link is still being made, the button is greyed out and says so.

### Revoking a Public Link {#revoking-a-public-link}

Toggle **"Public sharing"** off again and the link stops working immediately. The slug is burned at the same time, so turning public sharing back on generates a brand-new URL rather than reviving the old one. Anyone who still holds the withdrawn link, including someone you shared it with by mistake, keeps getting a "not found" page.

This also means a custom slug is not kept across a revoke: set it again after re-enabling the link if you want it back.

<Since version="1.8.0" /> A revoked link stays revoked when another change of the same link, such as new photo details settings or a new expiry, is saved at the same moment.

### Configuring Public Link Settings {#configuring-public-link-settings}

When public sharing is enabled, click **Show settings** in the sharing dialog to expand the configuration panel. From there you can configure:

#### Custom Slug {#custom-slug}
Change the URL slug to something memorable — 3–64 characters using only lowercase letters, digits and hyphens. Capitals you type are converted to lowercase automatically; spaces, underscores and other punctuation are rejected. Slugs must be unique across the instance, and the field checks availability as you type. For example: `summer-vacation-2025` → `/public/s/summer-vacation-2025`.

#### Expiration {#expiration}
Expiration is optional. Pick any expiry date and time in the field (to the minute; it uses your browser's own date and time control, and an expiry saved with seconds by an older version shows without them), or click **7 days**, **30 days** or **90 days** under it for a quick choice. Click **Never** (or clear the field) to remove the expiry so the link never expires. After expiration, the link no longer works: a visitor sees the same "Album not found or the link has expired" page as for a withdrawn link, with a **Go to Home** button.

#### Photo Details {#photo-details}

The **Photo details** panel fine-tunes what information visitors can see when they open a photo in a public album:

| Setting | What it controls |
|---------|-----------------|
| **Share photo timestamps** | Whether photo dates and times are visible. Without it, photos are not grouped by day and are listed in an order that says nothing about when they were taken. |
| **Share location information** | Whether GPS coordinates and place names are shown |
| **Share camera information** | Whether camera model, lens, focal length, aperture, ISO, and shutter speed are shown |
| **Share captions** | Whether captions are visible: yours, and the tags. A caption written by the captioning model can name the person and the place (see [Captions](./settings/index.md#caption-context)), so it is shown only when location information and detected faces are shared too. |
| **Share detected faces** | Whether the names of the people you named are displayed. Faces you have not named and face groups are never shown. |

<Since version="1.5.0" /> A photo's [copyright, creator and license](./rights.md#on-public-pages) follow none of these settings: a photo with a license shows them on every public page, so visitors know what they may do with it. A photo without a license shows visitors none of them, not even a copyright or creator its file carries.

Each of these settings can be toggled independently per album. When left unset, the **user-level defaults** from your settings are used; you can configure those in **Settings → Sharing → Advanced → What your public links show**.

<Since version="1.9.0" /> **A new account starts with the dates on and the other four off.** Accounts made by 1.8.0 or older keep what they had: all five off unless you turned them on. So on a new public link visitors see when a photo was taken, but not where, with which camera or who is on it, until you turn that on.

These settings cover what the page shows, and the files behind it. Thumbnails are stored without the photo's EXIF and XMP (GPS position, camera serial number, keywords), keeping only the colour profile. Thumbnails created by 1.2.1 and older may still contain it. An admin cleans them once after upgrading, with **Remove photo details from old thumbnails** in **Admin area > Admin tools** or the `strip_thumbnail_metadata` command; see [After upgrading from 1.2.1 or older](../installation/upgrading.md#strip-thumbnail-metadata).

An original file carries all of its metadata at once (location, camera, date, keywords, people), so a visitor gets the original file of a photo or video only when **all five** settings are on. Otherwise a download is a full-size copy without metadata (a photo as a JPEG keeping only its colour profile, a video with its streams as they are but without the recorded location and other container metadata), and the video of a motion photo is not available. The text LibrePhotos searches in, file names and folders, ratings, favourites and stacks are never shown to visitors, whatever the settings.

The same rules apply wherever a visitor can reach the photo: the public album page, a [photo made public](#making-individual-photos-public), your public profile, and a [photo link](#revocable-photo-links). Users of your instance who open a public photo that is not shared with them see it as a visitor does.

:::caution
Changes to the slug, expiration and Photo details settings are **not applied until you click "Save link settings"** at the bottom of the settings panel. That button stays disabled until you change something; the **Public sharing** toggle itself only saves the on/off state.
:::

### The Public Album Experience {#the-public-album-experience}

Visitors to a public album link see:

- A photo grid with the album's photos
- A **Play slideshow** button above the grid (a play icon on a phone), which starts the same slideshow as the [slideshow link](#slideshow-link)
- A lightbox viewer for browsing individual photos; the open photo is in the address, so a visitor can [link to one photo of the album](./photo-viewer.md#photo-link)
- Photo details (subject to the album's Photo details settings)
- No login required

## Making Individual Photos Public {#making-individual-photos-public}

Besides sharing whole albums, you can make individual photos public without putting them in an album:

1. Select one or more photos from any view
2. Click the **three-dot menu** (⋮, **Photo actions**) and choose **"Make public"**

When you select photos individually, direct image links (`https://your-instance/media/photos/<hash>.jpg`) are copied to your clipboard so you can paste them straight away. In *select all* mode the photos are still made public, but no links are copied.

These are raw image-file URLs, so they behave differently from public album links. There is no album page, no custom slug and no expiration — anyone with the link can open the image file directly. What it shows follows your **Settings → Sharing → Advanced → What your public links show**: the original file only when all five details are shared, otherwise a copy without its metadata (see [Photo details](#photo-details)). If you need per-link controls, share a public album instead.

Public photos appear under the **Photos** tab of your **Public links** page, on your public profile at `https://your-instance/public/<username>`, and in your own [My Public Photos](./viewing-photos.md#my-public-photos) view. Your public profile shows the details your settings for public links allow; without **Share photo timestamps** its photos are one group without a date instead of days.

To reverse this, select the photos again and choose **"Make private"** from the same menu.

### Revocable Photo Links {#revocable-photo-links}

The **Share link** button in the lightbox (the share icon, shortcut **P**; on a phone it is in the bar at the bottom) does something different from the bulk [*Make public*](#making-individual-photos-public) action: it creates a *share link* for that one photo and opens a dialog showing it, with a button to copy it. The link looks like `https://your-instance/public/p/{slug}`, where the slug is 12 random characters that belong to the share rather than to the photo. Creating a link does **not** make the photo public: it does not appear on your public profile or under *Make public*, and the photo's own `/media/...` URLs still require a login.

Because the slug is random, the link can be withdrawn:

- **Replace link** mints a new slug. The previous URL, and the image and video URLs behind it, stop working at once.
- **Revoke** switches the share off and burns the slug, so anyone still holding that link gets a "not found" page. Sharing the photo again creates a brand-new link rather than reviving the old one.

<Since version="1.8.0" /> A revoke stays a revoke when a new expiry or another share of the same photo is saved at the same moment, also when your connection is slow and you changed the expiry just before. Changing the expiry of a link that you revoked in another tab says so, and does not open it again, also when you revoke it at the same moment. **Change expiry** on your **Public links** page shows the link as it is listed and changes nothing until you pick a new expiry. The same holds for album links.

Your active photo links are listed under the **Photos** tab of your **Public links** page, each with its own copy, QR code, change-expiry, replace and revoke buttons (on a phone the buttons sit under the link) and, where one is set, when it expires ("Expires in 3 days") or expired ("Expired 2 days ago", in orange).

<Since version="1.7.0" /> A photo link can expire like an album link: the **Share link** dialog has an **Expiration (optional)** field with the same date and time control and the **7 days**, **30 days**, **90 days** and **Never** presets, saved as you change it. Under the presets the dialog says when the link expires ("Expires in 30 days") or that it **Never expires**; the presets count from now, to the minute. From the **Public links** page, the clock button of a link opens the same dialog.

- Until the expiry the link works as usual; from that moment its page, image and video stop working. A visitor sees "This link has expired" instead of the photo.
- An expired link keeps its address and stays in your list: the dialog says it has expired, and picking a new date (or **Never**) opens the same link again. Its QR code still opens that address, so it shows the expiry notice too, and the QR panel says so.
- **Replace link** keeps the expiry. **Revoke** removes it along with the slug, so sharing the photo again starts a new link without an expiry.

What a visitor with the link can see:

- The photo as a large preview image (not the original file). For a video, the video itself, so it can be played: the original file only when all five switches for public links are on, otherwise a copy without its metadata.
- The photo details you allow in **Settings → Sharing → Advanced → What your public links show** (date, location, camera, captions, people's names). Photo links have no per-link settings of their own.

What they cannot see: the original file of a photo, face thumbnails, any other photo, or anything that identifies the file's content hash. While the photo is hidden or in the trash, its link shows "not found" as well.

Password-protected links are not available for photo shares.

:::caution
Making a photo private stops it from being served through the public views, but it cannot retroactively invalidate a direct link that someone has already opened or saved a copy of the image from.
:::

## Public Links {#public-links}

Open **Sharing** and click the **Public links** tile to see everything you've made publicly accessible. It has two tabs: **Albums** (albums with a public link) and **Photos** (individual photos you've marked public).

The **Public links** row on the Sharing page shows your latest public photos and counts all of them.

## Public User Profiles {#public-user-profiles}

Users can make their profile publicly accessible by enabling **Public sharing** in their profile settings (**Account menu > Profile**). Other users on the instance can then find them in the **Public photos** section of the **Sharing** page, which lists every user with public sharing enabled along with their public photo count. A user's public photos are browsable at `https://your-instance/public/<username>`.

<Since version="1.5.0" /> That page, and the API behind it, only work while the user's public profile is on (the user still sees their own public photos under **Public links**).

## Public gallery {#public-gallery}

<Since version="1.5.0" />

The public gallery puts the public photos of everyone who takes part on one page, at your server's address. It is off until an admin turns it on under **Admin area > Public gallery** ([settings](./settings/admin-area.md#public-gallery)): **Members only** shows it to every signed-in user under **Sharing**, **Everyone** opens it at the server's address for visitors without an account. While it is off, the server's address opens the login page as before.

Nobody takes part by default. To show your public photos there, turn on **Settings > Public gallery > Show my public photos in the public gallery**. Only you can turn it on or off for yourself; an admin cannot do it for you. The card lists what visitors see of your photos. Turning it off takes them out of the gallery again; they stay public on their own links and your [public profile](#public-user-profiles) either way. Only photos you made public ([Make public](#making-individual-photos-public)) are shown, never photos that are only in a public album or behind a photo link.

The gallery has four tabs:

- **Timeline**: the days of everyone's photos, newest first, each photo marked with whose it is. Photos of people who do not share dates (or that have no date) come last, in one group without a date and in no particular order, so the order does not tell when they were taken. A day names its town only when every photo of the day is of someone who shares places.
- **Places**: the towns the photos were taken in, with the photographers who took them. Only towns, never a street or a spot on a map, and only for people who share where their photos were taken. A town opens its photos on the timeline.
- **People**: the people each photographer named, for photographers who share the names of the people on their photos. Two photographers' *Mia* stay two tiles, each saying whose photos they are. A person opens their photos on the timeline. Unnamed faces never show.
- **Photographers**: everyone who takes part, each opening their photos on the timeline.

The chips above the tabs narrow the timeline, places and people to one photographer. The address keeps the tab and the filters, so a link shows the same view to anyone.

What a visitor sees of each photo follows its owner's [settings for public links](./settings/index.md#public-sharing-defaults), owner by owner, as on a photo link: the photo, its owner's name, and dates, town names, named people, camera details and captions only where the owner shares them. The gallery's lists never carry a photo's coordinates or address, even for owners who share their location. File names and folders, hidden, archived and private photos, albums, tags, favourites and ratings never show. A signed-in user sees the gallery exactly as a visitor does, their own photos included.

Search engines are asked not to index the gallery unless the admin allows it.

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Revoking a Public Link](#revoking-a-public-link): A change to the link's settings that was saved while you revoked it could bring the revoked link back.
- [Revocable Photo Links](#revocable-photo-links): A change that was saved while you revoked a photo link could bring the revoked link back.

**Up to 1.6.0**

- [QR Codes](#qr-codes): Links had no QR code.
- [Expiration](#expiration): The presets were in the dropdown of the date picker.

**Up to 1.4.0**

- [Public User Profiles](#public-user-profiles): The API also answered without a username, with every user's public photos together, whatever their profile setting. Everyone's public photos together are now the [public gallery](#public-gallery), which is off until an admin turns it on and shows only users who take part.

**Up to 1.3.0**

- [Slideshow Link](#slideshow-link): A public album link always opened on the photo grid.
- [Public Links](#public-links): Public photos rarely showed or counted on the Sharing page or the Photos tab, and the Photos tab also listed other users' public photos.
