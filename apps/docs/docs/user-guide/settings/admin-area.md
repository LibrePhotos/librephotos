---
title: "Admin area"
description: "The settings for the whole server: site settings, features, email, admin tools and users."
---

These settings apply to the whole server, and only admins see them: open **Account menu > Admin area**. Your own settings are under [Settings](index.md). Besides the panels below, the Admin area also hosts the **Services** and **Server logs** panels, documented in [Library Management](../library.md).

## Site Settings {#site-settings}

- **Allow user registration** will enable a sign up button on the login page.
- **Allow uploads** sets if uploading should be possible or not. <Since version="1.9.0" /> On in a new installation
- <Since version="1.5.0" /> **Single sign-on** A group with the switches for logging in through an OpenID Connect identity provider: **Show the single sign-on button**, **Button label** and **Allow sign-ups over single sign-on**. It lists the providers set up in the Django admin and warns when SSO cannot work yet. See [Single sign-on](./single-sign-on.md#telling-librephotos-about-the-provider).
- <Since version="1.5.0" /> **Check for new releases** On by default. Once a day the backend asks which LibrePhotos release is the newest; what it sends depends on **Count this server** below. A line under the switch says what the last check found: up to date, a newer release (or that you skipped it, with **Show it again**), that the check failed, or that it is off. It is locked off when the server's `UPDATE_CHECK` environment variable is `false`, and development builds have nothing to compare. See [Checking for new releases](../../installation/environment-variables.md#update-check) and [The Update available card](../../installation/upgrading.md#update-available).
- <Since version="1.8.0" /> **Count this server** On by default. The daily check asks stats.librephotos.app and sends a random id for this server, its version and how it was installed, so the project knows how many servers run LibrePhotos. Turn it off to ask github.com without them. It works only while **Check for new releases** is on, and is locked off when `UPDATE_CHECK_COUNT` is `false`. See [Counting this server](../../installation/environment-variables.md#update-check-count).
- <Since version="1.5.0" /> **Show users what's new after an update** On by default. After an update, each user sees a small **What's new** card once with the highlights of the new version, which are part of the app: nothing is downloaded. Turn it off to hide the card for everyone; each user can also turn it off for themselves under **Settings** > **Language and look**. See [The What's new card](../../installation/upgrading.md#whats-new).
- <Since version="1.6.0" /> **Ask admins to support LibrePhotos** On by default. Once, when an admin's library has been scanned and processed for the first time, a thank-you dialog shows what LibrePhotos did, what the same storage would cost in Google One or iCloud+, and links to star the project on GitHub, sponsor it or donate through PayPal. Closing it, or opening one of its links, hides it for good. Rewind's last slide asks admins too. Other users are never asked for money: their Rewind ends with a link to star the project. Turn it off to never ask admins either.
  - <Since version="1.8.0" /> The dialog waits until the scan is finished and counts your photos at that moment. It names only what is switched on: without face detection, it does not speak of people.
  - <Since version="1.8.0" /> The dialog is from Niaz, who maintains LibrePhotos: it says that LibrePhotos has no investors and no ads and is paid for by the people who use it. Rewind's last slide asks admins for a monthly sponsorship to keep it independent.
- <Since version="1.6.0" /> **Show Rewind around Christmas** On by default. Between 20 December and 6 January, each user sees their **Rewind** once: their year in photos (how many they took, their busiest day and month, the people and places they photographed most), worked out on your server from their own photos. It does not open by itself for a year with fewer than 10 photos. During that time **Account menu > Your Rewind** opens it either way. Turn it off to keep it from opening by itself.
- **Skip patterns** Comma delimited list of patterns to ignore, for example `drafts,private`. A file or folder is left out when its path contains one of them. <Since version="1.9.0" /> The folders a NAS or Windows makes for itself are [always left out](../library.md#system-folders).
- <Since version="1.4.0" /> **Missing photos limit** The largest share of one user's photos that a scan may mark missing at once. Default `50%`. When more than this share of the photos, and more than 100 photos, would lose all their files, the scan changes nothing and its job fails with "... photos would be marked missing. Nothing was changed. Is the library mounted?". This protects the library when a disk or share is not mounted (see [Missing Photos](../missing-photos.md#when-a-scan-asks-is-the-library-mounted)). If you really removed most of a library, set it to **100%** (off), scan, and set it back. <Since version="1.8.0" /> A scan with the limit at **100%** also forgets a disk or share in the library that is no longer mounted, so its photos are marked missing (see [When a share in your library drops](../missing-photos.md#when-a-share-in-your-library-drops)).
- <Since version="1.8.0" /> **New photos appear by themselves** LibrePhotos notices when photos are added, changed or moved in the library folders, and starts the scan itself. On in the Windows and Mac program and in new Docker installations; off in a Docker installation that was updated from an older version. See [New photos appear by themselves](../auto-scan.md#by-themselves).
- <Since version="1.4.0" /> **Scan libraries automatically** Scans every user's library for new and changed files on a schedule: **Off** (the default), **Every hour**, **Every day** at a time, or **Custom** days at a time, in the server's time zone. A user whose scan is still running is skipped, so scans never pile up. A line under the setting says what the last run did and when the next one is. See [Scan on a schedule](../auto-scan.md#scan-on-a-schedule). <Since version="1.8.0" /> When two admins (or two browser tabs) change it at the same moment, the schedule follows the setting that was saved last.
- <Since version="1.4.0" /> **Delete photos from the trash after** Days a photo stays in a user's trash before a daily task deletes it for good, together with its original files on disk. Default `0`, which never deletes anything on its own. Turning it on or shortening it first asks, with the number of photos the next cleanup would delete. See [Trash](../trash.md#deleting-photos-from-the-trash-automatically).
- **Map provider** Select which geocoding service converts GPS coordinates into place names. Options are Nominatim (free, no key required), Mapbox, MapTiler, OpenCage, and TomTom.
- **API key for map provider** Only shown after you select a commercial provider (Mapbox, MapTiler, OpenCage, or TomTom), where it is required. It is not shown for Nominatim, which needs no key.
- **Map tiles** Where the map background is loaded from. Options are PhotoPrism (the default), OpenStreetMap, or None to hide maps entirely. Opening a map reveals the approximate location of your photos to the selected provider. This is separate from the map **provider** above, which only affects reverse geocoding.
- **Captioning model** `LFM2.5-VL` (the default) or **None** to turn automatic captioning off. See [Image Captioning](../image-captioning.md).
- **Text recognition (OCR) model** **None** (the default) keeps text recognition off. `PP-OCRv6 Tiny`, `PP-OCRv6 Small` or `PP-OCRv6 Medium` turn it on, after a confirmation, because all readable text of every photo is then stored in the database. <Since version="1.5.0" /> The next scan or upload then starts reading the whole library. See [Text Recognition (OCR)](../text-recognition.md).
- **Face recognition model** Select which [InsightFace](https://github.com/deepinsight/insightface) model is used to detect and recognise faces. Options:
  - **buffalo_sc** — Lightweight model (default). Fastest and smallest, a good fit for most setups.
  - **buffalo_s** / **buffalo_m** / **buffalo_l** — Progressively larger and more accurate, at the cost of more memory and compute.
  - **antelopev2** — High-accuracy model for the best recognition quality.

  Saving a new model queues a **Download models** job immediately (if the model pack is not already present). Only faces encoded *after* the switch use the new model — existing faces keep the embeddings they were created with. **Find more photos of these people** does not re-encode them; it only generates embeddings for faces that have none yet and then re-clusters. For this reason, choose a model before your first face scan: switching later leaves your library comparing embeddings produced by two different models. See [Face recognition](../face-recognition.md).

### Public gallery {#public-gallery}

<Since version="1.5.0" /> The **Public gallery** card decides who the [public gallery](../public-links.md#public-gallery) is open to: one page of the public photos of every user who takes part, at your server's address.

- **Off** (the default): there is no gallery. The server's address opens the login page, and the gallery's pages and API answer "not found".
- **Members only**: every signed-in user finds the gallery under **Sharing**, and sees it exactly as a visitor would. Use it to try the gallery out before anyone outside sees it.
- **Everyone**: the server's address opens the gallery for anyone who is not signed in, without an account. **Login** stays in its top right corner.

Opening it to more people first asks, with how many photos of how many users it shows and the names of the users with the most photos. Users take part only after they turn on **Show my public photos in the public gallery** in their [settings](index.md#public-gallery-user); nobody does by default. Their public photos stay public either way, on their own links.

- **Let search engines index the public gallery**: Off by default. While it is off, the gallery's page and answers ask search engines not to list them (`noindex`): the API answers and, with the [unified image](../../installation/unified-deployment.md) and the [Windows app](../../installation/windows-standalone.md), the page itself carry an `X-Robots-Tag` header. With the separate frontend container of the default Docker Compose setup, the page says it in a `robots` meta tag that its script adds, which search engines that run scripts read; a reverse proxy in front can add `X-Robots-Tag: noindex` for `/` and `/public` as well.

The gallery is rate limited per user and, without an account, per address by `PUBLIC_GALLERY_THROTTLE_RATE` (see [Rate limits](../../installation/sign-in-and-security.md#sign-in-rate-limits)).

### Features {#features}

<Since version="1.4.0" /> Below the Site settings card, the **Features** card has one switch per optional feature: Face detection, Faces in videos, Grouping similar faces, Image captioning, Things, Place names, Videos and Animated previews. Switch off what you do not need to make scans faster; what a feature already made (faces, names, captions, Things, place names) stays. A switch saves at once. A switch that the server's `FEATURE_*` environment variable turned off is disabled and marked **Locked**. For a feature that runs on a model, a line under the switch says whether the model is ready or shows its download. See [Feature Toggles](../feature-toggles.md#site-settings-switches).

### Email (SMTP) {#email-smtp}

Below the Features card is an **Email (SMTP)** card that configures outgoing e-mail. Outgoing e-mail must be set up here, or the **Forgot password?** flow silently does nothing (the server logs the failure but never reveals whether an address exists).

- **Provider** chooses how mail is sent: **Disabled**, **Custom SMTP server**, **SendGrid**, **Mailgun**, **Postmark**, **Brevo**, **SMTP2GO** or **Amazon SES**. The hosted providers use built-in server presets, so you only supply a **From address**, **Username** and API key. **Custom SMTP server** (and **Amazon SES**, for the host) additionally shows the **SMTP host**; **Custom SMTP server** also shows **Port**, **Use STARTTLS** and **Use implicit SSL**.
- **From address** is the address mail is sent from.
- **Username** is the login for the provider. For SendGrid, leave this blank: it uses the literal username `apikey`.
- **Password / API key** is write-only: it is encrypted before it is stored and never returned by the API. Leaving the field blank keeps the existing credential unchanged; use **Remove the stored credential** to delete it (it asks first, since most providers refuse to send mail, password reset links included, until a credential is entered again).
- <Since version="1.8.0" /> **Add your own email address**: once the email settings are saved and your own account has no address, a card below asks for it, with your current password. Then send yourself a test email. Without an address, **Forgot password?** cannot send you an email. The card also says how many other accounts have no address. You can add one for them under Users.
- **Send test email** sends a test message to your own account's e-mail address to check the configuration end to end. It stays disabled until the configuration is valid.
- <Since version="1.8.0" /> **Save** sends only the fields you changed, and the server writes only those. When the settings change on the server while the card is open (another admin saved), the fields you have not touched show the new values and yours stay as you typed them. So two admins changing different fields both keep their change.

## Admin Tools {#admin-tools}

- **Delete all event albums** removes every automatically generated event album in one step. Your photos are not affected.
- **Download server stats** saves a `serverstats.json` report — see [Server Stats](../library.md#server-stats) for what it contains.
- **Remove photo details from old thumbnails** starts a job that removes the location and other photo details from thumbnails made by LibrePhotos 1.2.1 or older. Your photos are not changed. While it runs, the row shows how far it got and links to the job. See [After upgrading from 1.2.1 or older](../../installation/upgrading.md#strip-thumbnail-metadata).
- **Look up place names again** asks the current Map provider for the place of every photo with a location, for every user, after a confirmation, for example after switching to ExifTool. Places albums under the old names end up empty. With an online provider it can take hours. See [Switching the provider](../places.md#switching-the-provider).

## Users {#users}

The admin can change here the photo folder, upload folder and password for users, or add new users to the system. Deleting a user keeps their photos and albums under a placeholder account, turns off their public links and removes nothing from disk. See [Managing users](../managing-users.md#deleting-a-user).

### Worker Logs {#worker-logs}

Shows how far jobs are progressed. For more information, go [here](../job-system)

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Site Settings](#site-settings): A setting changed for the first time in the very moment a background worker first read it could jump back to its default, and a switch turned on or off could be ignored for up to a minute. If a setting is not what you set it to, set it again once.
- [Site Settings](#site-settings): The thank-you dialog could show a count from the middle of the first scan.
- [Site Settings](#site-settings): **Scan libraries automatically** could say **Every day** while nothing was scheduled.
- [Email (SMTP)](#email-smtp): Every save sent the whole email card as it was when it loaded, and undid another admin's change.

**Up to 1.3.0**

- [Admin Tools](#admin-tools): **Remove photo details from old thumbnails** was not in the Admin area.
- [Admin Tools](#admin-tools): Switching the map provider never renamed photos already named.
