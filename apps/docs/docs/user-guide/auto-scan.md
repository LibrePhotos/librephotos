---
title: "New photos by themselves"
description: "New photos in your folders appear by themselves. How this works on network drives and in Docker, how to switch it off, and how to scan on a schedule or from a script"
sidebar_position: 12
---

## New photos appear by themselves {#by-themselves}

<Since version="1.8.0" /> Copy photos into your photo folder. After about half a minute LibrePhotos starts to read them. You do not have to click anything. This also works for:

- new folders, with everything in them,
- photos you move or rename. They keep their albums, people and ratings,
- photos you change in another program,
- a RAW file, a sidecar (`.xmp`) or the video of a Live Photo that comes later than its picture.

LibrePhotos waits until a copy is finished. Thousands of photos from a camera card become a few scans, not thousands. A scan that is already running is never disturbed: LibrePhotos remembers what is new and goes on after it.

<Since version="1.8.0" /> The **Scan library** row in **Library** says that new and changed photos appear by themselves, whether a folder is on a network drive, whether LibrePhotos can only look once an hour (see [below](#too-few-folders)), and when it last looked through your folders by itself. Its button is then called **Look for new photos now**: it starts the same scan as **Scan**, for when you do not want to wait. The empty timeline and the empty **Photos**, **Videos**, **Screenshots**, **Documents** and **Recently added** pages say that what you copy into your photo folder appears there by itself, and how long it can take when your folders are only looked at now and then. A user who is not an admin and can upload is told that what they upload appears there. A page you have open shows new photos without a reload.

**While LibrePhotos was closed** it cannot notice anything. So it compares your folders with your library once after every start, when your computer is not busy, and once a day while it runs. It reads only names, sizes and dates for this, not your photos.

**When you delete photos** in a folder, LibrePhotos marks them as [missing](./missing-photos.md) a little later. Nothing is removed from your library by itself: the photos stay with their albums and people until you remove them. A photo you moved to another folder of your library is found at its new place and is not missing, also while it is still being copied for up to 2 minutes; a longer copy can show it as missing until the copy is done. While a drive is unplugged or another drive took its place, nothing on it is marked missing. When most of your photos look deleted at once, nothing is marked either; **Look for new photos now** then says why.

**Photos that are only in the cloud** (OneDrive, iCloud Drive, Dropbox) stay there. LibrePhotos does not download them by itself. They appear once they are on your computer, for example after "Always keep on this device". The button **Look for new photos now** does read them, and so downloads them.

### How fast it is {#by-themselves-places}

| Where your photos are | What LibrePhotos does |
| --- | --- |
| A disk in your computer, or a USB drive | Notices them at once |
| A network drive (NAS, SMB, NFS) | Looks every 6 hours, and after a start |
| Docker on a Linux computer, photos on its own disk | Notices them at once |
| Docker Desktop on Windows or a Mac, and some other special mounts | Notices them at once when the system tells it, and looks every hour as well |
| A library with linked folders (symbolic links) | Notices the folders that are not linked at once, and looks at all of them every hour |

A network drive does not tell LibrePhotos about changes that another computer makes. So LibrePhotos looks by itself, and leaves the drive alone in between so that it can sleep. Is 6 hours too long for you? Click **Look for new photos now**, or set a [schedule](#scan-on-a-schedule).

A USB drive can be ejected at any time. LibrePhotos lets go of it when Windows asks. When you plug it in again, LibrePhotos looks for new photos on it.

### Switch it on or off {#switch-it-on-or-off}

An admin finds the switch **New photos appear by themselves** in **Account menu > Admin area > Site settings**. It applies to everybody.

- It is on in the Windows and Mac program, also after an update.
- It is on in a new Docker installation.
- It is off in a Docker installation you update to 1.8.0. Switch it on when you like.

### "New photos appear only once an hour" {#too-few-folders}

This message is under the switch when a Linux system allows too few watched folders. LibrePhotos needs one watch for each folder, also for a new folder long after the start, such as one a camera import makes. Until then it looks at your folders every hour. Folders you never open count too: on a Synology NAS every photo folder has an `@eaDir` folder with one more folder for each photo, so it can need more watches than your photos. Raise the limit on the computer that runs LibrePhotos (for Docker: on the host, not in the container):

```bash
echo fs.inotify.max_user_watches=524288 | sudo tee /etc/sysctl.d/90-inotify.conf
sudo sysctl --system
```

LibrePhotos tries again every 5 minutes, so new photos appear by themselves a few minutes after you raised the limit.

## Scan on a schedule {#scan-on-a-schedule}

<Since version="1.4.0" />

You need this only when photos do [not appear by themselves](#by-themselves) fast enough, for example on a network drive. The schedule works whether that switch is on or off.

Open **Account menu > Admin area > Site settings** and pick a schedule under **Scan libraries automatically**:

- **Off** (the default): nothing is scanned unless a user clicks **Scan** on the Library page.
- **Every hour**: at the start of every hour.
- **Every day**, at the time you enter.
- **Custom**: on the days you pick, at the time you enter. With no day picked, nothing is saved and the schedule you had stays.

The setting is saved as you change it, like the other site settings. Nothing needs a restart.

### What a run does {#what-a-run-does}

Each run starts, for every user with a scan directory, the same scan the **Scan** button on the Library page starts: an incremental scan of their scan directory, followed by the usual face detection, things and places. While the [Nextcloud integration](./library.md#nextcloud-integration) is on, a user's Nextcloud folder is scanned too, right after their scan directory. The scans show up in the job list like any other **Scan photos** job, started by the user whose library they scan.

A run never stacks a scan on top of another one. A user whose scan is still queued or running, from the previous run or from a click on **Scan**, is skipped this time and picked up by the next run. This is what keeps a long first scan of a big library from being started again every hour.

A user whose scan directory does not exist, or whose Nextcloud address is not allowed, is counted as failed for that run, and no job is started for them.

### Times and time zones {#times-and-time-zones}

The time you enter is in the server's time zone, which the row names. The Docker images run on UTC, so **Every day** at `03:00` is 03:00 UTC: 05:00 in Berlin in summer, 23:00 the evening before in New York. The status line shows the next run in your own time zone, so you can check what you set.

A **Custom** run that had to wait in a busy queue past midnight still counts as a run for the day it was due.

### The status line {#the-status-line}

Under the setting, one line says what the last run did and when the next one is, for example:

- _Last run Oct 14, 2026, 3:00 AM: 3 libraries scanned. Next run Oct 15, 2026, 3:00 AM._
- _Still scanning: anna._ The scans of that run are queued or running.
- _Skipped bob: a scan was still running._
- _Could not scan carla; see Worker logs._ Her library could not be scanned, or her scan failed. The job in **Worker logs** says why, for example that the scan directory looks unmounted (see [Missing Photos](./missing-photos.md#when-a-scan-asks-is-the-library-mounted)).

### Why a scan every hour is cheap {#why-a-scan-every-hour-is-cheap}

An incremental scan only reads files that are new or changed since a scan last read them. A file LibrePhotos wrote metadata into itself does not count as changed (see [How a rescan treats your edits](./exif-data.md#how-a-rescan-treats-your-edits)). On a library where nothing changed, a run walks the folders, compares each file's modification time with the one it recorded, and finishes.

Only a scan that went through the whole library is what the next scan compares against. A scan that was cancelled, failed, or covered only some files (an upload, a single folder) is not, so the next scheduled scan also picks up what that one never got to.

A scan that stops making progress, for example because a worker died, is marked failed after a while ([`STUCK_JOB_HOURS`](../installation/environment-variables.md#stuck-jobs), 24 hours by default) and no longer counts as running, so the schedule picks that library up again. A long scan that is still making progress is left alone.

## Tell LibrePhotos about new files {#tell-librephotos-about-new-files}

<Since version="1.4.0" />

On most computers new files [appear by themselves](#by-themselves), and you need none of this. When something outside LibrePhotos already knows which files are new, such as a sync tool, a camera upload script or a folder watcher, it can name them instead, and they show up within seconds of the call:

```bash
curl -u myuser:mypassword -H 'Content-Type: application/json' \
  -d '{"paths": ["/data/2026/10/IMG_2041.jpg", "/data/2026/10/IMG_2041.CR3"]}' \
  "http://localhost:3000/api/scan-files/"
```

`POST /api/scan-files/` takes up to 1,000 paths, **as LibrePhotos sees them** (inside the container that is the scan directory set for your user, such as `/data/...`, not the folder on the host). It authenticates like every other endpoint, with your user's password over Basic auth or a JWT access token (see [API authentication](./api-authentication.md)); a script that runs for days is simpler with Basic auth, because an access token expires after 5 minutes. Use HTTPS, or call it from the same machine.

The call starts a **Scan photos** job for those files and answers at once:

```json
{"status": true, "job_id": "…", "job_ids": ["…"], "file_count": 2, "removed_count": 0, "ignored_paths": []}
```

- A file is read when it is new or changed, as on a **Scan**. Its things, places and faces follow as after any scan.
- <Since version="1.5.0" /> A path can also be a folder. Its files, and those of its subfolders, are scanned, so a folder copied or moved into the library in one go is picked up with one path. Hidden folders and folders that match the skip patterns in Site settings are left out, as on a **Scan**. A folder counts as one path in `file_count`. A subfolder that cannot be read is listed in the job's errors and does not stop the scan.
- Only existing files and folders inside your scan directory or upload folder are scanned. Paths that do not exist and anything outside your library are listed in `ignored_paths`. When no path of either list is left, the answer is a 400 with the code `no_files_to_scan`.
- While a scan of yours runs, the answer is a 409 (`job_already_running`) with that job's `job_id`. Nothing is queued or changed then: send the paths again later. The next scheduled scan picks the files up too.
- Such a scan never counts as the scan of the whole library that the next **Scan** compares against, so it cannot make a later scan miss a file.

### Tell LibrePhotos about deleted files {#tell-librephotos-about-deleted-files}

<Since version="1.5.0" />

Files that were deleted or moved out of the library go into a second list, `removed_paths` (up to 1,000 as well). Their photos are flagged missing right away, as the next scan of the whole library would do (see [Missing Photos](./missing-photos.md)), instead of showing a broken file until then. A call may name only removed paths; it then starts no scan, and `job_id` is `null`.

```bash
curl -u myuser:mypassword -H 'Content-Type: application/json' \
  -d '{"paths": ["/data/2026/sorted/IMG_2041.jpg"], "removed_paths": ["/data/2026/10/IMG_2041.jpg"]}' \
  "http://localhost:3000/api/scan-files/"
```

- A removed path must be inside your library and must not exist any more. It names the file of one of your photos at that path or, when there is none, every file of your photos below it, so a folder deleted or moved away is one path. `removed_count` in the answer says how many files were flagged missing. Paths that still exist, lie outside your library or name no file of yours are listed in `ignored_paths`.
- A file whose exact copy is still in your library is not flagged missing: the copy takes it over, as on a scan.
- A file moved inside the library is its old path in `removed_paths` and its new path in `paths`, as above. The photo keeps its albums, faces and edits: the scan finds the same file at its new place and gives it back to the photo.
- The checks of the scan's missing-file check apply. When your scan directory looks unmounted, or more photos than the missing photos limit in Site settings allows would lose all their files, the answer is a 409 with the code `library_unavailable`, its message says why, and nothing is changed. Send the paths again once the library is back. <Since version="1.8.0" /> This includes a removed file that cannot be read, or one on a disk or share in your library that looks unmounted (see [When a share in your library drops](./missing-photos.md#when-a-share-in-your-library-drops)).
- `paths` and `removed_paths` are separate lists on purpose: a typo in `paths` is ignored, never read as "this file is gone".

### A folder watcher {#a-folder-watcher}

This script watches the library on the host with `inotifywait` (package `inotify-tools`, plus `curl` and `jq`). It collects what changed and sends it once nothing has changed for 30 seconds, so a burst of uploads is one call. New and changed files and folders go into `paths`, deleted and moved-away ones into `removed_paths`. A batch is kept when the answer is a 409 and sent again with the next one.

```bash
#!/usr/bin/env bash
# The library on the host, and the same folder as LibrePhotos sees it.
HOST_ROOT=/srv/photos
LP_ROOT=/data
URL=http://localhost:3000/api/scan-files/
# LP_USER and LP_PASSWORD come from the environment.

paths=()
removed=()

to_json() { printf '%s\n' "$@" | jq -R . | jq -sc 'map(select(. != ""))'; }

send() {
  [ $(( ${#paths[@]} + ${#removed[@]} )) -eq 0 ] && return
  body=$(jq -nc --argjson p "$(to_json "${paths[@]}")" \
    --argjson r "$(to_json "${removed[@]}")" '{paths: $p, removed_paths: $r}')
  status=$(curl -s -o /dev/null -w '%{http_code}' -u "$LP_USER:$LP_PASSWORD" \
    -H 'Content-Type: application/json' -d "$body" "$URL")
  # 409: a scan is running, or the library looks unmounted. Keep the batch.
  if [ "$status" != 409 ]; then paths=(); removed=(); fi
}

inotifywait -m -r -q -e close_write -e moved_to -e create -e delete -e moved_from \
  --format $'%e\t%w%f' "$HOST_ROOT" |
  # Ends when inotifywait does; a read that times out (status above 128) means 30 quiet seconds.
  while IFS=$'\t' read -r -t 30 events path || [ $? -gt 128 ]; do
    if [ -z "$path" ]; then send; continue; fi
    path="$LP_ROOT${path#"$HOST_ROOT"}"
    case "$events" in
      DELETE*|MOVED_FROM*) removed+=("$path") ;;
      # A new file is sent once it is written (CLOSE_WRITE), a new folder at once.
      CREATE,ISDIR|CLOSE_WRITE*|MOVED_TO*) paths+=("$path") ;;
    esac
    [ $(( ${#paths[@]} + ${#removed[@]} )) -ge 1000 ] && send
  done
```

To keep a quiet library from being called every 30 seconds, the script only sends when it has something.

#### Run it as a service {#run-it-as-a-service}

Save the script as `/usr/local/bin/librephotos-watcher` and make it executable (`chmod +x`). Put your credentials into `/etc/librephotos-watcher.env`, readable by root only (`chmod 600`):

```
LP_USER=myuser
LP_PASSWORD=mypassword
```

Then let systemd start the script at boot, and again whenever it stops, with `/etc/systemd/system/librephotos-watcher.service`:

```ini
[Unit]
Description=Tell LibrePhotos about changed photos
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/local/bin/librephotos-watcher
EnvironmentFile=/etc/librephotos-watcher.env
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

Start it with `sudo systemctl enable --now librephotos-watcher`, and read what it reports with `journalctl -u librephotos-watcher`.

#### Limits {#limits}

<Since version="1.5.0" />

A folder watcher only hears about the changes its own machine sees. Keep the [schedule](#scan-on-a-schedule) on as well, for example **Every day**, to catch what the watcher misses.

- **Network shares.** inotify only reports changes made through the kernel of the machine it runs on. Run the watcher on the machine that writes the files, such as the NAS or file server, not on a machine that mounts the share. On an NFS or SMB mount, files that another machine adds, changes or deletes produce no events at all; rely on the schedule there.
- **Large libraries.** `inotifywait -r` sets one watch per folder, and the kernel limits how many watches a user may set (`fs.inotify.max_user_watches`, only 8,192 on older kernels). For a big library, raise the limit:

  ```bash
  echo fs.inotify.max_user_watches=524288 | sudo tee /etc/sysctl.d/90-inotify.conf
  sudo sysctl --system
  ```

  When the limit is too low, `inotifywait` reports `upper limit on inotify watches reached` when it starts (in the service's journal), and the folders past the limit are not watched. Setting up the watches of a big library also takes a while; changes made during that time are not reported.
- **Containers.** Run the watcher on the host, not in a container with the library bind-mounted into it. With Docker Desktop on macOS or Windows, and for a library on a Windows drive under WSL (`/mnt/c/...`), changes made on the host often produce no events inside the container.
- **Downtime.** Nothing is reported while the watcher is not running, for example during a reboot.

## With a cron job on the host {#with-a-cron-job-on-the-host}

You can also start a scan from the host, for example when you want a different schedule per user or already manage your jobs with cron:

```
sudo docker exec --user root backend python3 manage.py scan
```

`backend` is the default container name set by `container_name:` in `docker-compose.yml`; substitute your own if you changed it (see [Changing the container names](../installation/environment-variables.md#changing-the-container-names)).

The plain `scan` command is incremental too. Use `scan -f` to force a full re-process of every file, or `scan -s /path/a.jpg /path/b.jpg` to scan specific files. <Since version="1.5.0" /> `scan -s` also takes folders and scans the files in them. See [Management Commands](./library.md#management-commands) for the full list.

:::note Nextcloud users
`manage.py scan` only scans the local scan directory. To scan a connected [Nextcloud library](./library.md#nextcloud-integration) from the command line, run `manage.py scan -n`, and cron it separately.
:::

A cron entry that calls this command regularly:

```
# Every day at 3 AM
0 3 * * * sudo docker exec --user root backend python3 manage.py scan >/dev/null 2>&1
```

Unlike the schedule in Site settings, the command scans every library in turn while you wait and does not check whether a scan is already running, so keep the interval longer than a scan takes. Use one or the other, not both.
