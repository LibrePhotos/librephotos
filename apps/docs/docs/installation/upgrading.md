---
title: "Upgrading"
description: "How LibrePhotos upgrades its database, the automatic SQLite backups and how to restore one, going back to an older release, and the two-step upgrade for installs older than 2026w10."
sidebar_position: 13
---

# Upgrading LibrePhotos

:::info On Windows, a Mac or Linux
LibrePhotos tells you when there is a new version, and updates itself with two clicks: see [Updating on Windows](windows-standalone.md#updating), [on a Mac](macos.md#updating) or [on Linux](linux.md#updating). Most of this page is for administrators who run LibrePhotos with Docker.
:::

Every LibrePhotos release brings its own database migrations. The backend applies them by itself each time it starts, so upgrading is normally just pulling the new images and starting them again. The exact commands depend on how you installed LibrePhotos:

- [Standard Docker setup](standard-install.md#updating)
- [Single container deployment](unified-deployment.md): pull `reallibrephotos/librephotos-unified` again and recreate the container.
- [unRAID](unraid.md)
- [Windows standalone](windows-standalone.md#updating): <Since version="1.5.0" /> **Download update** on the Update available card (or in the tray menu), then **Restart to update**. By hand, and up to 1.4.0: quit LibrePhotos from the tray, rename the old program folder, unzip the new release next to it and start it.
- [Mac app](macos.md#updating): <Since version="1.7.0" /> **Download update** on the Update available card (or in the menu bar menu), then **Restart to update**; the previous release stays next to the app as `LibrePhotos Server.app-old`.
- [Linux app](linux.md#updating): <Since version="1.9.0" /> **Download update** on the Update available card, then **Restart to update**, or the install command again; the previous release stays next to the program folder as `librephotos-old`.
- [Kubernetes](https://github.com/LibrePhotos/librephotos/tree/dev/deploy/k8s#upgrading): the image tags in `kustomization.yaml` are pinned, so check out the new release's tag, whose manifests name its images. Since 1.3.0 the manifests run PostgreSQL 16 instead of 13, so an older install moves its database with a dump and restore first. <Since version="1.8.0" /> `DB_NAME` moved from `config/backend.env` to `config/database.env`, which PostgreSQL now reads too, to name the database it creates on a new volume and in its probes. If you changed `DB_NAME` in `backend.env`, set it in the new file again.

<Since version="1.5.0" /> LibrePhotos needs PostgreSQL 15 or newer. The bundled Compose files (18) and the Kubernetes manifests (16) already run a newer one; if you point LibrePhotos at your own PostgreSQL 14 or older, upgrade that server before you update LibrePhotos, or the backend stops at start with an error naming the version.

Back up your database before any upgrade. It is the only way back if a migration fails halfway, and it is cheap:

```sh
# Standard Docker setup, from the folder with your docker-compose.yml and .env
docker compose exec -T db pg_dump -U docker librephotos > librephotos-backup.sql
```

Replace `docker` and `librephotos` with the `dbUser` and `dbName` from your `.env` if you changed them.

The [Windows standalone](windows-standalone.md) build and the [single container deployment](unified-deployment.md) with SQLite make this backup themselves, see below. On Windows, also keep your own copy of the `db` folder and of `protected_media\secret.key` on another drive, as [Backing up and restoring](windows-standalone.md#backing-up) shows step by step.

<Since version="1.8.0" /> The supplied Docker Compose files and Kubernetes manifests give the backend 35 seconds to stop so running jobs can finish or be queued again. If you run LibrePhotos with your own deployment settings, give the backend at least 35 seconds before forcing it to stop.

## "LibrePhotos is updating" {#updating-screen}

<Since version="1.4.0" /> Up to 1.3.0, the web app showed empty pages or the login toast "No connection to backend server, try again in a few minutes." while the backend was not answering.

While the backend updates the database or starts up, the web app shows a page that says so instead of the login or your photos. It checks every 5 seconds and goes back to where you were by itself when LibrePhotos answers again; **Check now** asks at once.

- **LibrePhotos is updating**: the database update is running. A few minutes is normal; a large library can take longer. Do not stop the containers or quit the Windows app in the meantime. After 15 minutes the page adds a hint; if nothing changes for an hour, look at `command_migrate.log` in the logs folder.
- **LibrePhotos is getting ready**: <Since version="1.8.0" /> the first start of a new Windows or Mac app. It sets up the database, which takes a minute or two.
- **LibrePhotos is starting**: the update is done and the backend is starting its services.
- **LibrePhotos is not answering**: the browser gets no answer from the backend at all, for example while its container restarts. If this lasts, check that the backend container (`docker compose ps`) or the Windows app is running.
- **LibrePhotos is not open any more**, **LibrePhotos could not start**: <Since version="1.8.0" /> the Windows or Mac app stopped. See [If it does not start](windows-standalone.md#if-it-does-not-start).
- **The update could not finish**: the database update stopped with an error, and LibrePhotos did not start. Your photos are unchanged. The reason is in the logs folder, in `command_migrate.log` (Docker) or `console.log` (Windows app).
- **This LibrePhotos is too old to update in one step** (reason code E001): see [Upgrading from a release older than 2026w10](#old-releases).
- **This database belongs to a newer LibrePhotos** (reason code E002): see [Going back to an older release](#downgrade).

On a failure page, **For the person who runs this server** shows the reason code, and **Copy details** (on HTTPS and `localhost`) copies the state, reason code, version and time for a support question.

### Where the page comes from {#startup-page}

From the moment the backend container or the Windows app starts until LibrePhotos serves, a small start-up page answers on the backend's port and says what is going on. With the [standard Docker setup](standard-install.md) the web app shows it as described above. The [single container](unified-deployment.md) and the [Windows app](windows-standalone.md) also show it as a plain page of its own, so opening LibrePhotos during an update shows **LibrePhotos is updating** instead of "connection refused". The Windows app and the Mac app open your browser on it right away.

<Since version="1.8.0" /> The plain page notices by itself when nothing answers any more and says so, instead of saying "LibrePhotos is starting" for ever: after about 15 seconds for the Windows and Mac app, after two minutes for the single container, which may be restarting. It keeps asking and goes on by itself as soon as LibrePhotos answers again.

After a failed update the backend no longer exits and restarts in a loop. It stays up and keeps showing the failure page:

- **Too old** (E001) or **newer database** (E002): nothing is tried again, because the fix needs you (see the linked sections). Restart the container, or start the Windows app again, after you fixed it.
- **Any other reason**: Docker tries the backup and the update again after 30 seconds, 1, 2 and 5 minutes, then every 5 minutes, so a database that came up late still gets there by itself. The Windows and Mac apps show the failure on the open page and then end, so the next start is not blocked; without an open page, a message says it.

The page never shows error messages or file paths, only the reason code; the details are in the logs folder: `command_migrate.log`, or `command_backup_database.log` when the backup before the update failed (Docker), and `console.log` on Windows.

With Docker Compose, the backend's healthcheck asks `/api/healthz/ready`, so `docker compose ps` shows the backend as `starting` while it updates, `healthy` once it serves, and `unhealthy` after a failed update (the healthcheck gives an update 15 minutes before it counts). `/api/healthz` answers from the first seconds on, so scripts that wait for LibrePhotos to serve should ask `/api/healthz/ready` instead.

## Pages open during the upgrade {#open-pages}

<Since version="1.7.0" /> A browser tab that was open while LibrePhotos was upgraded still runs the old web app. Its pages are loaded in parts as you open them, and the new release no longer has the old parts. When the tab asks for one of them, it reloads itself once and so loads the new web app. This can also happen when you only point at a link in the menu, because LibrePhotos loads the page behind it ahead of the click. If the part still fails to load within a minute of that reload (the server is not reachable, or a proxy serves something else for `/assets/`), the tab does not reload again and shows "Something went wrong" with **Reload**.

Up to 1.6.0, such a tab showed "Something went wrong" right away, and you had to reload it yourself.

<Since version="1.8.0" /> When the tab asks *Leave site?* before that reload (files are uploading, or an edit is not saved) and you stay, it tries again for the next missing part a minute later, and its errors are saved again. Up to 1.7.0 such a tab never reloaded itself again and saved no more errors.

## The Update available card {#update-available}

<Since version="1.5.0" /> When a newer release is out, admins see an **Update available** card at the top of **Account menu > Admin area**: "LibrePhotos 1.5.0 is available", the release you run, and when the new one was published. The sidebar shows a dot next to the version, with "Update available: 1.5.0" when you point at it.

- **How to update** opens the steps for your install: [Windows](windows-standalone.md#updating), or the top of this page for Docker and the rest. The Windows app shows **Download update** instead, then **Restart to update**, and installs the release itself ([Updating from LibrePhotos](windows-standalone.md#update-from-the-app)).
- **Release notes** opens the release on GitHub. Read them before you update: some releases ask you to do something once.
- **Skip this release** hides the card and the dot until a newer release comes out. **Undo** in the message that follows, or **Show it again** under **Check for new releases** in Site settings, brings it back.
- The close button hides the card for a week.

Only admins see it. The card comes from a daily check that can be turned off; see [Checking for new releases](environment-variables.md#update-check). Docker installs that run the `dev` image, and installs from source, have no release to compare and never show it.

## The What's new card {#whats-new}

<Since version="1.5.0" /> After an update, each user sees a small **What's new** card once, in the bottom left corner of the first page they open (on a phone, above the menu at the bottom). It lists the highlights of the new version, the same ones as the "What's new for you" part of the release notes. When you skipped a few updates, it shows the highlights of up to three of them.

- **See what's new** opens every highlight with a **Learn more** link to these docs and, where it fits, **Open** to go to the place in the app. Several versions have a switch at the top.
- **Release notes** opens the release post on this site.
- The close button hides the card.

Closing the card or opening **See what's new** counts as seen, on every browser and device of that user, so the card does not come back until the next update. **Account menu > What's new** and the version line at the bottom of the sidebar show the highlights again at any time (while a newer release is out, the version line takes admins to the [Update available card](#update-available) instead). Admins also see how many tasks the [Finish the upgrade card](#finish-the-upgrade) still has.

The highlights are part of the app, so nothing is downloaded and nothing about your server is sent. <Since version="1.9.0" /> They appear in English, German or French, following the language of the app; in any other language they appear in English. Someone who joins after an update does not get the card for that version, and installs that run the `dev` image never show it. Each user can turn the card off under **Settings** > **Language and look**, and admins can turn it off for everyone under **Site settings** with **Show users what's new after an update**.

## The Finish the upgrade card {#finish-the-upgrade}

<Since version="1.4.0" /> Up to 1.3.0, the work an update left was only described in the release notes, and some of it needed a terminal.

Some updates leave work to do once: data an older release stored needs reading again or cleaning up. LibrePhotos checks after each start what this server still needs, and shows it to admins on a **Finish the upgrade** card at the top of **Account menu > Admin area**. While anything is left, the avatar in the top right corner has an orange dot and the **Admin area** item in its menu shows how many tasks are left. Nothing is shown to other users, and nothing blocks the app meanwhile.

Each task has one row: what it does, why, and what happens to your photos (they are never changed). A running task shows how far it got and links to its job, which also shows in **Worker logs** and on the avatar's progress ring.

- **Automatic** tasks start by themselves after the update. If one fails, its row says why and offers **Retry**; it is not started again by itself.
- **Optional** tasks wait for you: **Start** runs it, **Not now** hides it for good. While another job runs, **Start** waits and says so.

<Since version="1.8.0" /> With PostgreSQL, pressing **Start** or **Retry** while LibrePhotos starts its automatic tasks no longer fails now and then with "Could not start the upgrade task": both take their locks in the same order (every user's start lock, then the task's row), so the later one waits and then says the task is already running.

When a task is done, its row says so for a day, then goes; the card goes with its last task. A new install never shows the card: the tasks are about data an older release left behind.

| Task | Kind | When it shows |
| --- | --- | --- |
| Update search for the new search model | Automatic | Photos still have search data from an earlier search model. Search results may be incomplete until it finishes. |
| Remove photo details from old thumbnails | Automatic | After updating a server that already had photos: thumbnails from 1.2.1 or older carry the photo's location ([details](#strip-thumbnail-metadata)). |
| Read shutter speeds again | Automatic | After updating from 1.3.0 or older with shutter speeds stored wrongly ([details](#refresh-exposure-time)). |
| Make still pictures of older videos | Automatic | <Since version="1.5.0" /> After updating a server that already had videos: the photo grid shows a still picture of each video and plays it only while you point at it ([Make Video Posters](../user-guide/job-system.md#make-video-posters)). |
| Move faces tagged on a turned picture | Optional | <Since version="1.5.1" /> After updating a server where a photo has a face without an encoding next to one with: faces imported from tags a quarter turn off the face are moved onto it ([Repair Turned Faces](../user-guide/job-system.md#repair-turned-faces)). |
| Make placeholders for older photos | Automatic | <Since version="1.7.0" /> After updating a server that already had photos: while a thumbnail loads, the photo grid shows a blurred preview of the photo, which photos added before 1.7.0 get from their thumbnails. Until then their tiles show a plain colour. |
| Remove the small thumbnails | Automatic | <Since version="1.7.0" /> While the `square_thumbnails_small` folder of 1.6.0 and older is there: nothing shows those thumbnails any more, so this deletes them to free disk space. |
| Measure older faces | Automatic | <Since version="1.9.0" /> After updating a server that already had faces: each face keeps how sharp its thumbnail is and how large it is in the photo, which faces found before 1.9.0 get from their thumbnails and boxes ([Measure Faces](../user-guide/job-system.md#measure-faces)). |
| Read colour information of older videos | Optional | Videos added before LibrePhotos checked their colours when scanning, while ffprobe is available ([Probe videos](../user-guide/job-system.md#probe-videos)). |

## Automatic backups with SQLite and on Windows {#sqlite-backups}

<Since version="1.4.0" /> Up to 1.3.0, nothing was backed up automatically.

When a start brings database migrations, the [Windows standalone](windows-standalone.md) build and the [single container deployment](unified-deployment.md) with its internal SQLite database copy the database first, before anything else opens it. Nothing is migrated without that copy. A start without migrations writes nothing.

The copies go into a `backups` folder next to the database:

| Install | Backups folder |
| --- | --- |
| Windows standalone | `%LOCALAPPDATA%\LibrePhotos\db\backups` (or `db\backups` in your `--data-dir`) |
| Single container with SQLite | `backups` in the folder you mount at `/db` |

Each backup is named after the release that made it, which is the release you updated to, and the time in UTC, for example `librephotos-<release>-20261013T083000Z.sqlite3`. It holds the database as the release you ran before left it, so it is what you need to go back to that release. A `.json` file with the same name says which migrations were about to run. The newest three are kept; set `DB_BACKUP_KEEP` to keep more or fewer (see [Environment variables](environment-variables.md#single-container-image)). Each one is about as large as the database.

<Since version="1.8.0" /> An update whose migrations stopped half-way (Docker tries again after 30 seconds, and on Windows or macOS you start LibrePhotos again) makes no new backup when it tries again, as long as some of its migrations were applied: then only that release has changed the database since the backup it made before its first try (an older release refuses to start on it), so that backup, the newest one whose `.json` file lists every migration still pending, still holds your data from before the update. It stays and is not pruned. In every other case a new backup is made: a new release, a migration the backup did not list, a try that failed before its first migration, and a database you restored and used with the release before. Up to 1.7.0 every try made a backup of the half-updated database and pruned the oldest, so the newest backup was not the one from before the update, and after three tries none was left.

A backup needs twice the size of the database in free disk space. If there is less, LibrePhotos does not start and says how much space to free (on Windows in a message box, in Docker in `command_backup_database.log` in the logs folder).

Only the database is copied. Thumbnails, converted videos and the machine learning models can all be made again, and a migration never changes your photos.

PostgreSQL databases are not backed up automatically: use `pg_dump` as shown above.

### Restoring a backup {#restore}

1. Quit LibrePhotos (on Windows: **Quit LibrePhotos** in the tray menu; in Docker: `docker stop librephotos`).
2. In the `db` folder, rename `librephotos.sqlite3` (for example to `librephotos.sqlite3.broken`). If `librephotos.sqlite3-wal` and `librephotos.sqlite3-shm` are there, rename them the same way.
3. Copy the backup from `db/backups` into the `db` folder and name it `librephotos.sqlite3`.
4. Start the release you ran before the update. On Windows, put its program folder back ([Going back to the previous release](windows-standalone.md#going-back)) or unzip its `librephotos-windows-x64.zip` from the [releases page](https://github.com/LibrePhotos/librephotos/releases); for Docker, use that release's image tag.

Starting the release named in the backup's file name, or any newer one, on the restored database runs the update again, after making a new backup.

### A damaged SQLite database {#sqlite-malformed}

When the log says `database disk image is malformed`, the SQLite file itself is damaged. LibrePhotos only writes it through SQLite, and <Since version="1.7.0" /> its background workers start as fresh processes and keep going when a query fails, so the usual causes are outside it: the database on a network share or an unreliable bind mount, two containers or hosts using the same database, a copy of `librephotos.sqlite3` taken or put back without its `-wal` file while LibrePhotos ran, a full disk, or a failing one (see [Where `/db` lives](unified-deployment.md)). Up to 1.6.0 the workers' supervisor was forked from a process that had the database open, which SQLite warns against.

1. Stop LibrePhotos and move the database somewhere that fixes the cause.
2. Restore the newest backup from the `backups` folder ([Restoring a backup](#restore)); it was checked with SQLite's `integrity_check` when it was made. Changes made since that backup are lost.
3. Without a backup, `sqlite3 librephotos.sqlite3 ".recover" | sqlite3 recovered.sqlite3` (the `sqlite3` command line tool, 3.29 or newer) copies what is still readable into a new file; rename it to `librephotos.sqlite3` and start LibrePhotos, then run a scan to fill what was lost.

## Going back to an older release {#downgrade}

<Since version="1.4.0" /> Up to 1.3.0, an older release started on a newer database without a word and failed later, when it saved a change.

A release cannot run on a database that a newer release has migrated: the newer release changed tables the older one does not know about. LibrePhotos refuses to start in that case and says so (in a message box on Windows, in `command_migrate.log` in the logs folder with Docker):

```text
?: (librephotos.E002) The database 'default' was last used by a newer LibrePhotos release (it has migration api.0170_..., which this release does not know). Running this older release on it could damage it.
	HINT: Start the newer release again, or restore the backup made before that upgrade ...
```

Nothing has been changed at that point. Either start the newer release again, or go back with the database as it was before the upgrade:

- SQLite (Windows standalone, single container with SQLite): [restore the automatic backup](#restore) made before the upgrade. Its file name names the release you upgraded to, and it holds the database as the release before left it.
- PostgreSQL: restore the `pg_dump` you made before upgrading into an empty database, then start the older release.

Changes made since the upgrade (faces named, albums edited, photos added) are not in the backup. The next scan finds photos that were added since.

Releases after 1.3.0 keep the secret key in `protected_media/secret.key` and move it there from the logs folder on their first start. 1.3.0 and older look for it in the logs folder (`logs\secret.key` on Windows, `/logs/secret.key` in Docker): when you go back to one of them, copy the key there first. Without it, that release makes a new key, everyone has to log in again, and the saved email server and Nextcloud passwords have to be entered again.

### While the old container is still running {#rolling-update}

<Since version="1.5.0" /> Some hosts (Coolify, Kubernetes) start the new container before they stop the old one. Once the new release has migrated the database, the old release's background worker takes no more tasks and leaves them to the new one. Its log says:

```text
A newer LibrePhotos release migrated the database (api.0193_...), so this cluster takes no more tasks and leaves them to that release
```

This works when the release you upgrade from has it. A worker of 1.4.0 or older can still take the new release's first scheduled tasks and log errors like `Function api.updates.check.check_for_updates is not defined`. They do no harm: each schedule runs again on its next turn, the update check the next day.

<Since version="1.8.0" /> An update without database changes gives the old release nothing to notice. When its worker takes a task it does not know, it puts the task back for two minutes, so the new release's worker gets it. After three tries the task fails, and so does its job. Stop the old container within four minutes of the new one's start, as these hosts do by default. Up to 1.7.0 the old worker removed such a task at once, and its job showed as running for a day.

## After upgrading from 1.8.0 or older {#friendlier-defaults}

<Since version="1.9.0" /> New installations start with other defaults. An existing server keeps what it has, with three exceptions:

- **Uploads**: the Compose files now start with uploads on. A server that never had **Allow uploads** saved in **Site settings** and has no `allowUpload` in its `.env` gets them on with the new Compose file. Add `allowUpload=false` to `.env`, or turn the switch off, to keep them off. With uploads on, every user of the server can add files to it.
- **Text recognition**: [text recognition](../user-guide/text-recognition.md) is on, unless the server used it before and an admin turned it off again. LibrePhotos downloads a model of about 26 MB and reads the text of every photo after the next scan or upload. The text is stored in the database. Set **Text recognition (OCR) model** to **None** in **Site settings** to keep it off, for example on a server with little memory. An [offline server](../user-guide/offline-setup.md) needs the model put in place by hand, or **None**.
- **Captions**: the captioning model (about 370 MB) is downloaded only once somebody asks for a caption. A server that has it keeps it.

Scans no longer look into a folder such as `@eaDir` or `#recycle` (see [Folders that are always left out](../user-guide/library.md#system-folders)). Photos LibrePhotos found there earlier stay in the library until you delete them.

Videos that were hidden in a photo of the same name show up as items of their own after the next scan or upload. The clips of [Live Photos](../user-guide/stacks-and-file-variants.md#live-photos) stay with their photo.

Bursts are [stacked by themselves](../user-guide/stacks-and-file-variants.md#automatic-stack-detection) from now on, but only among photos added after the update. Click **Detect photo stacks** under **Organizing → Photo stacks** to stack the ones you already have.

Accounts that already exist keep their time zone, their date rules and what their public links show. Only new accounts get the new ones.

## Single sign-on after upgrading to 1.8.0 {#sso-email-trust}

<Since version="1.8.0" /> Single sign-on links a login to an existing account only when the account's e-mail address is trusted. The update decides that for the addresses accounts already have: with **Allow user registration** off (the default), every existing address is trusted and nothing changes; with it on, only the addresses of admins and the ones an identity provider already confirmed are trusted, and the others need an admin to set them again in the user editor. See [Which addresses are trusted](../user-guide/settings/single-sign-on.md#which-addresses-are-trusted).

## After upgrading from 1.2.1 or older {#strip-thumbnail-metadata}

Thumbnails made by 1.2.1 and older still carry the photo's EXIF and XMP: its GPS position, camera serial number and keywords. A public link serves those thumbnails, so anyone holding one can read the location, even with location sharing off. Since 1.3.0, new thumbnails are written without it, but the ones already on disk keep it until you run the cleanup once.

<Since version="1.4.0" /> It runs by itself after the update, and the [Finish the upgrade card](#finish-the-upgrade) shows its progress. Up to 1.3.0, it had to be started by hand.

An admin can also start it in the web app: **Account menu > Admin area > Admin tools > Remove photo details from old thumbnails**, then **Start**. It runs as a job over the thumbnails of every user. The row shows how far it got and links to the job; its progress also shows in **Worker logs** and on the avatar's progress ring. The job ends as failed, with the count and the thumbnails it could not clean, if any thumbnail still carries metadata afterwards.

<Since version="1.4.0" /> Up to 1.3.0, the cleanup was only available as the command below.

To run it from a script, or without the web app, use the management command:

```sh
# Standard Docker setup, from the folder with your docker-compose.yml and .env
docker compose exec backend python manage.py strip_thumbnail_metadata

# Single container deployment
docker exec librephotos python manage.py strip_thumbnail_metadata
```

On the [Windows standalone](windows-standalone.md) build, open `cmd`, go to the program folder and run the command with `start /wait`, as [Running a command](windows-administrators.md#running-a-command) shows step by step:

```bat
cd /d "C:\Users\<you>\LibrePhotos-app\librephotos"
start /wait librephotos.exe manage strip_thumbnail_metadata

rem With another data folder, --data-dir comes before manage:
start /wait librephotos.exe --data-dir D:\LibrePhotos manage strip_thumbnail_metadata
```

Both only rewrite thumbnails that still carry metadata, and keep their pixels and colour profile, so running them again is safe. Add `--dry-run` to the command to only count them. See [Management Commands](../user-guide/library.md#management-commands).

## Windows app: after 1.3.0 or 1.4.0 {#windows-1-4-0}

<Since version="1.5.0" /> The Windows app of 1.3.0 and 1.4.0 was built without a module it needs for the perceptual hash of a photo. Every photo it scanned or received as an upload stopped right after its thumbnail: the scan job counted it as failed, and the photo has no date, place or camera details, and no search text. Docker installs were not affected.

After updating to 1.5.0 or newer, each user scans once:

1. Go to **Account menu > Library** and click **Scan**. A plain **Scan** is enough: it reads every photo whose details were never read, whatever its file date. **Rescan** does it too, but reads every photo again and takes longer.
2. It is done when the job in **Account menu > My jobs** has finished. Places, faces, things and search follow by themselves after the scan.
3. If you use them, run **Detect duplicates** (on the Duplicate photos page), **Detect photo stacks** and **Generate event albums** again, because they only ran on the photos that had a date and a hash.

If you skip it, those photos stay without a date (they show up under **Without Timestamp**) and without a place.

## After upgrading from 1.3.0 or older {#refresh-exposure-time}

<Since version="1.4.0" /> Up to 1.3.0, the shutter speed shown in Info was stored wrongly for fast and long exposures: anything faster than about 1/2000 s as `0`, 1/1250 to 1/2000 s as `1/1000`, and 2.5 s as `5/2`. The old value cannot be repaired from the database, so the exposure time of those photos is read again, once.

<Since version="1.4.0" /> This runs by itself after the update, as the **Read shutter speeds again** job, and the [Finish the upgrade card](#finish-the-upgrade) shows its progress. Only that one value is read from each photo and only the shutter speed is stored; your files are not changed.

To run it again from a script, use the management command:

```sh
# Standard Docker setup, from the folder with your docker-compose.yml and .env
docker compose exec backend python manage.py refresh_exposure_time

# Single container deployment
docker exec librephotos python manage.py refresh_exposure_time
```

On the [Windows standalone](windows-standalone.md) build, run `start /wait librephotos.exe manage refresh_exposure_time` in `cmd`, from the program folder (see [Running a command](windows-administrators.md#running-a-command); with another data folder, `--data-dir` comes before `manage`).

It reads only the exposure time and writes only the shutter speed, so running it again is safe. Add `--dry-run` to only count the photos. A Rescan from the Library page fixes them too.

### The log file is now `librephotos.log` {#log-file-renamed}

<Since version="1.4.0" /> Up to 1.3.0, the backend log in the logs folder (`BASE_LOGS`, `/logs` in the container) is called `ownphotos.log`. Newer releases call it `librephotos.log`. The first start of a newer release renames `ownphotos.log` and its older parts (`ownphotos.log.1`, `ownphotos.log.2`, ...) to the new name, so the history is kept, and logs a warning saying so. The lines in it look the same as before.

Anything that reads the file by name has to be pointed at the new one: Promtail, Fluent Bit or Vector configs, fail2ban filters (`logpath`), `tail -f` aliases and scripts. The **Server logs** download in the Admin area follows by itself.

If the old file cannot be renamed (on Windows, another program such as an editor or a log viewer has it open), it is left as it is, the backend logs a warning and writes to a new `librephotos.log`. The same happens to an old file found next to an existing `librephotos.log`: it is left alone, and the log says so once. Delete `ownphotos.log` once you no longer need it. The `.__ownphotos.lock` file next to it is no longer used either and can be deleted.

## Upgrading from a release older than 2026w10 {#old-releases}

Releases after 1.1.0 combine the first 100 database migrations into a single one. That keeps new installs and the test suite fast, but it means these releases can no longer bring a database from an older release up to date on their own.

| Your current release | What to do |
| --- | --- |
| 2026w10, 2026w14, 2026w25, 1.0.0 to 1.0.3, 1.1.0, or anything newer | Upgrade directly, as usual. |
| 2025w44 or older | Upgrade in two steps, as described below. |

Installs on 2026w10 or later can upgrade directly. Older installs must first upgrade to any release from 2026w10 up to 1.1.0 (1.1.0 is the last release with the individual migrations), start it once so its migrations run, and then upgrade to the latest release.

If you skip the intermediate step, nothing is changed: the backend stops before migrating and its log (`command_migrate.log` in your logs folder) says which release to go through first:

```text
?: (librephotos.E001) The database 'default' was created by a LibrePhotos release older than 2026w10: ...
	HINT: Upgrade in two steps. First run any release from 2026w10 up to 1.1.0 ...
```

### Two-step upgrade with Docker Compose {#two-step-upgrade-with-docker-compose}

1. Back up the database as shown above.
2. In your `.env`, pin the intermediate release by setting `tag=1.1.0`. Then pull and start it:

   ```sh
   docker compose pull
   docker compose up -d
   docker compose logs -f backend
   ```

   Wait until the backend has finished migrating and LibrePhotos opens in your browser as usual. Migrating a large library can take a while; do not stop the containers in the meantime.
3. Set `tag` back to `latest` (or the release you want to run), then pull and start again:

   ```sh
   docker compose pull
   docker compose up -d
   ```

For the single container deployment the steps are the same: run `reallibrephotos/librephotos-unified:1.1.0` once with your existing data, wait for it to finish starting, then switch back to `reallibrephotos/librephotos-unified:latest`.

### Not sure which release you are on? {#not-sure-which-release-you-are-on}

If you run 1.2.0 or newer, you can always upgrade directly. Otherwise, before upgrading, ask the backend you are running now:

```sh
docker compose exec backend python manage.py showmigrations api | grep -E '0100_|squashed_0100'
```

If this prints `[X]` (or `[-]`) in front of `0100_metadataedit_metadatafile_photometadata_stackreview_and_more` or of `0001_squashed_0100`, your database is recent enough to upgrade directly. Releases since 1.2.0 print the second one. If it prints `[ ]` in front of `0100_metadataedit_...`, or nothing at all, use the two-step upgrade.
