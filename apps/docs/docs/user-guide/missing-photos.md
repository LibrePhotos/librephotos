---
title: "Missing photos"
description: "Understanding and managing missing photos in LibrePhotos"
sidebar_position: 16
---

## What are Missing Photos?

Missing photos are photos whose metadata and thumbnails exist in LibrePhotos' database, but the actual image files cannot be found on your file system. This typically happens in two situations:

1. **Files moved or renamed externally** - When you move or rename files using a file manager, operating system tools, or other programs outside of LibrePhotos
2. **Storage or mounting issues** - When external drives aren't mounted, network storage is disconnected, or Docker mount points are misconfigured

## Why Does LibrePhotos Keep Missing Photos?

LibrePhotos deliberately keeps missing photos in the database instead of immediately deleting them. This is a design decision based on real-world usage patterns:

- **Files often come back** - In many cases, the files return when you remount a drive, fix storage configuration, or realize files were moved
- **Preservation of metadata** - Your ratings, captions, face tags, and album assignments are preserved
- **Automatic relinking** - When files reappear, LibrePhotos can automatically reconnect them to their metadata using hash-based matching

## When Photos Get Marked as Missing

<Since version="1.8.0" /> When [new photos appear by themselves](./auto-scan.md#by-themselves), photos whose files you delete are marked missing by themselves too, folder by folder, with the same checks as below. Up to 1.7.0 only a scan did that.

Otherwise LibrePhotos only marks photos as missing during its missing-file check. This check runs automatically as one of the final steps of a photo scan, but only when:

- the scan is a **full scan** (a rescan of your whole library), or
- the scan covers your configured scan directory without targeting a specific list of files.

It is therefore skipped for scans that only cover a specific set of files or a single subdirectory — such as an upload, a [rescan of some photos](./library.md#rescan-some-photos) or a [scan of files a watcher reported](./auto-scan.md#tell-librephotos-about-new-files) — unless that scan is a full scan. It is also skipped when the scan had to skip a folder it could not read. The check looks at your own photos, and for each one whose file can no longer be found on disk, it marks the photo as missing.

A photo made of several files counts as missing only when no file of its own is left: a sidecar (`.xmp`) alone does not keep it. <Since version="1.7.0" /> When the main file of a RAW+JPEG pair, or of a Live Photo, is gone but the other file is still there, that file takes its place, and the photo is not missing. This also happens when the file is deleted from your Nextcloud server, and the next missing-file check or **Remove missing photos** does it for a photo an earlier version marked missing. An edit you made is rendered again from the file that takes over; a Live Photo whose video takes over loses its edit, because videos cannot be edited. If the main file comes back, the next scan makes it the main file again, and a Live Photo shows as a photo rather than a video again. Up to 1.6.0, such a photo was removed by the second **Remove missing photos**, and a photo with only a sidecar left took two runs to remove.

Simply opening, viewing, or downloading a photo whose file has gone does **not** mark it as missing: you will just get an error for that one photo. The missing-photo count only updates after a scan has run this check, or after LibrePhotos noticed the deletion by itself, when [new photos appear by themselves](./auto-scan.md#by-themselves).

Common scenarios that cause missing photos:

- Moving photos to a different folder using a file manager
- Renaming photo files outside of LibrePhotos
- External hard drive not mounted at startup
- Network attached storage (NAS) disconnected
- Changed mount points in Docker configuration
- Cloud storage sync issues

## When a Scan Asks "Is the Library Mounted?"

<Since version="1.4.0" /> If the disk, network share or Docker bind mount that holds your photos is gone but its folder still exists, the scan directory looks empty, and every photo would be marked missing. LibrePhotos refuses to do that. The scan job fails, and nothing is changed, when:

- the scan directory does not exist or cannot be read,
- the scan directory is empty while you have photos in it, or
- the missing-file check finds that more than the **Missing photos limit** (an admin setting in [Site settings](./settings/index.md#site-settings), 50% by default) of your photos, and more than 100 photos, would lose all their files. The job's error says how many, for example "4,812 of 5,003 photos would be marked missing. Nothing was changed. Is the library mounted?".

Mount the library again and run the scan once more. If you really deleted most of your photos on purpose, ask an administrator to raise the **Missing photos limit** to the share the error names, or to 100% (which turns the check off), scan, and set it back afterwards. <Since version="1.8.0" /> The error says which value is enough, for example "... set the missing photos limit in Site settings to 97% or more and scan again"; for an empty scan directory only 100% does it.

### When a share in your library drops

<Since version="1.8.0" />

Your library may hold several disks or network shares, for example a folder of your own and a NAS share mounted below it (`/data/local` and `/data/nas`). When one of them drops, the files on it look deleted, though they are still on the share. LibrePhotos tells the two apart by the mounts: each missing-file check remembers which disks and shares are mounted in your library, and what each one is (its device and file system type, such as `nfs4` or `cifs`). A share it remembers is left alone when it:

- is not mounted now,
- is mounted, but is something else: with Docker, a share that was not mounted on the host when the container started shows up as the host's own folder (often with a placeholder such as `.mountpoint` or `@eaDir`, or a few stray files, in it), on another device and file system; or the share's server exports another folder,
- cannot be read, or reads empty while your photos are in it.

A file that cannot be read because of an error other than "no such file" (for example a network share that timed out) is never marked missing either.

Nothing on such a share is marked missing, the rest of the library is checked as usual, and the job ends with a warning for each such folder, for example "/data/nas looks unmounted; nothing was marked missing there", "/data/nas is mounted from 8:1 ext4 /dev/sda1 now, not from 0:52 nfs4 nas:/photos; nothing was marked missing there" or "/data/nas: files that could not be read were not marked missing". You see it on the job's page (**Account menu > My jobs**), and an admin in the **Worker logs** table of the **Admin area**. The check also notices a share that drops while it runs: it asks about the mounts again after it has looked at the files.

**Remove missing photos** makes the same check before each batch and keeps the photos on such a share, with a warning "... looks unmounted; nothing was removed there". It also keeps a photo whose main file, or an exact copy of it, is back on disk. [Telling LibrePhotos about deleted files](./auto-scan.md#tell-librephotos-about-deleted-files) answers with a 409 instead.

LibrePhotos learns your disks and shares on the first missing-file check after updating to 1.8.0. **Make sure every share is mounted for the first scan after the update.** A share that is down then, behind a folder that does not look empty, is taken as it is, and only the **Missing photos limit** guards it. When a share comes back as another device (an NFS share mounted again, a USB disk plugged into another port), LibrePhotos learns it again when a scan finds more than half of the photos it already knew there on it (a share mounted inside it counts for itself). Files that appeared there since, or a few files that happen to be in an empty mount-point folder, do not count. A share that had no photos of yours yet takes its new identity at once.

What you can do:

- Mount the share again and run the scan once more. The photos are found where they were, and nothing was lost. With Docker, restart the container after mounting the share on the host, so it sees the share and not the empty folder.
- If the warning says the share is mounted from somewhere else and it is your share mounted again, run a normal scan with it mounted: it is recognised once more than half of your photos there are found. If most of those photos were deleted while the share was down, it cannot be recognised that way and stays held until an administrator runs one scan with the **Missing photos limit** at 100%.
- If the warning says the share is mounted from somewhere else and that is really another disk now (you moved your photos to another disk at the same place), ask an administrator to set the **Missing photos limit** to 100%, run a scan, and set the limit back. That scan accepts the new disk.
- If you took the share away for good and want its photos gone, ask an administrator to set the **Missing photos limit** to 100%, run a scan, and set the limit back. That scan forgets the share, so its photos are marked missing, and **Remove missing photos** removes them afterwards.

### When an external drive is unplugged

<Since version="1.8.0" /> In the [Windows](../installation/windows-standalone.md) and [Mac](../installation/macos.md) program your photos can be on an external drive. While that drive is unplugged, its photos are not marked missing and **Remove missing photos** keeps them. This is also so for photos from a folder you used before: when you choose another folder and keep the photos of the old one, the drive with the old folder can stay in the drawer. The job ends with a warning such as "X:\ is not connected; nothing was marked missing there", and the **Folders** page says that the drive is not connected. The photos on your other drives are checked as usual.

Another drive can get the letter or the name of your photo drive, for example a USB stick that you plug in first. LibrePhotos notices this and marks nothing as missing. The job then says, for example, "E:\Photos looks like another drive, not the one with your photos; nothing was marked missing there. Plug in the drive with your photos and scan again." LibrePhotos knows a drive by the number that Windows or macOS gave it when it was formatted, and by its name. It remembers them when a scan finds your photos on the drive. They stay in LibrePhotos on your computer, and nothing is written to the drive. So do a scan with the drive plugged in once after you update.

Some drives have no number that LibrePhotos can read, for example a USB stick with the FAT format on macOS 15. For such a drive, and for one it has not remembered yet, LibrePhotos looks for your photos and compares a few of them with what it knows. If it finds none of them there, the drive counts as another one. So when you delete every photo of such a drive yourself, they are only marked missing after a scan with the **Missing photos limit** at 100%.

LibrePhotos does not scan another drive either. Its pictures are not added to your library, and the notice of the scan says "nothing was scanned there". Is it your photo drive all the same? This can happen when another program changed many of your photos before LibrePhotos knew the drive. Then set the **Missing photos limit** to 100%, run a scan, and set the limit back.

You copied your photos to a new drive and it has the letter of the old one? Run a scan. The new drive is accepted when all your photos are found on it. If some are not there, for example because the copy is older, nothing is marked missing and LibrePhotos keeps waiting for the old drive. To use the new drive without them, set the **Missing photos limit** to 100%, run a scan, and set the limit back. The photos that are not on the new drive are then marked missing.

Is the drive gone for good, and you want its photos gone too?

1. Plug in your other drives with photos. The next steps also remove the photos of every drive that is not there.
2. If your photo folder was on the lost drive, choose another folder first: **Admin area > Users**. Keep the photos when you are asked. Without a folder that is there, a scan does not start.
3. In **Admin area > Site settings**, set the **Missing photos limit** to 100%.
4. Run a scan, then use **Remove missing photos**.
5. Set the limit back to 50%.

Deleting photos on purpose works as before: files deleted from a folder that is still there, even every file of a folder or of the whole library while other files (such as a `notes.txt`) are left, are marked missing, up to the **Missing photos limit**. Up to 1.7.0 the scan directory was only checked when the job started, so a share that dropped during the check, or a share mounted below the scan directory, got its photos marked missing, and **Remove missing photos** then deleted them.

## How to Identify Missing Photos

LibrePhotos gives you two ways to spot missing photos:

### Missing Photos Badge

Click your avatar in the top-right corner and select **Library**. If any of your photos are missing, a red **"N Missing Photos"** badge appears next to the **Photos** heading; it is hidden when the count is zero. Hover over the badge to read a short explanation of how LibrePhotos marks photos as missing.

:::caution
Clicking the badge opens the **Remove missing photos** confirmation dialog, which permanently deletes those photos from the database. Hover only, unless deletion is what you intend.
:::

### In the Photo Details View

A missing photo keeps its thumbnail, so it still appears normally in the timeline and albums. The difference only shows in the photo details view: because the file has been detached from the photo, the filename is shown as **"Unknown filename"** and the folder-path breadcrumb is hidden.

## Resolving Missing Photos

You have several options for dealing with missing photos:

### Option 1: Restore the Files

If you know where the files went:

1. Move or copy the files back to their original location
2. If you've moved them to a new location within your scanned directories, LibrePhotos can automatically relink them
3. Run a photo scan to update the database

### Option 2: Fix Storage Configuration

If the issue is related to mounting or storage:

1. Ensure external drives are properly mounted
2. Check Docker volume mounts in your configuration
3. Verify network storage is accessible
4. Restart LibrePhotos after fixing storage issues
5. Run a scan from the **Library** page (avatar menu → **Library** → **Scan library** → **Scan**) so LibrePhotos re-checks and relinks the restored files

### Option 3: Automatic Relinking

LibrePhotos automatically relinks photos when files reappear:

- During regular photo scans, the system uses hash-based matching
- If a file with the same content hash appears anywhere in your scanned directories, it will be automatically linked to the existing photo metadata
- This works even if the file has been renamed or moved to a different folder

To trigger automatic relinking:

1. Click your avatar in the top-right corner and select **Library** (or press `Ctrl+K` and search for "Library")
2. In the **Scan library** row, click **Scan** to perform a new scan (a full re-read of every file is available as **Rescan** in the dropdown next to it)
3. LibrePhotos will detect and relink matching files

### Option 4: Delete Missing Photos

If you're certain the files are permanently gone:

1. Open the **Library** page (avatar menu → **Library**)
2. Next to the **Photos** heading, click the red **"N Missing Photos"** badge — it only appears when your library actually has missing photos
3. The **Remove missing photos** dialog says how many photos it deletes. Check that number, then click **Confirm**
4. This will permanently remove all missing photos from the database, including:
   - Photo metadata and EXIF information
   - Thumbnails
   - Face detections
   - Album associations
   - Ratings and captions

The same action is also available from the Spotlight command palette (`Ctrl+K`) as **Delete missing photos**.

:::caution
Deleting missing photos is permanent. Make sure the files are truly gone and won't be restored before using this option.
:::

## Common Scenarios and Solutions

### Scenario: External Drive Not Mounted

**Problem**: Your external drive containing photos wasn't mounted when LibrePhotos started.

**Solution**:
1. Mount the external drive
2. Restart the LibrePhotos container to pick up the mounted drive
3. The photos should automatically become available again

### Scenario: Changed Docker Mount Points

**Problem**: You changed your Docker volume configuration and the photo paths no longer match.

**Solution**:
1. Update your Docker configuration to use the original mount point, or
2. Move your photos to match the new mount point
3. Restart LibrePhotos
4. Run a scan from the **Library** page to update the database

### Scenario: Files Moved to Different Folder

**Problem**: You reorganized your photo collection using a file manager.

**Solution**:
1. If the new location is within your scanned directories, just run a scan from the **Library** page (**Scan library** → **Scan**)
2. LibrePhotos will detect the files by hash and automatically relink them
3. The original metadata, ratings, and face tags will be preserved

### Scenario: Deleted Files in Trash

**Problem**: Photos show as missing after moving them to trash.

**Solution**:
- If you want to keep them: Restore the files from trash and run a scan
- If you want to remove them: Use the **"N Missing Photos"** badge on the Library page (or the **Delete missing photos** action in the Spotlight palette) to clean up the database

## Future Improvements

LibrePhotos is working on implementing real-time file system monitoring that will:

- Automatically detect when files are moved or renamed
- Immediately update photo paths without manual scans
- Significantly reduce cases where photos are marked as missing
- Provide instant relinking when files are moved within scanned directories

This real-time monitoring will use file system watchers (inotify on Linux, FSEvents on macOS) to track changes as they happen, making the missing photos feature even more seamless.

## Related Documentation

- [Trash Management](./trash.md) - Learn about LibrePhotos' trash system
- [Job System](./job-system.md) - Understanding long-running jobs such as "Delete missing photos", and how to monitor them in the Admin area
- [New photos by themselves](./auto-scan.md) - What LibrePhotos notices in your folders, and scanning on a schedule

