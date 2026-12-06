---
title: "Trash"
description: "A overview on how Trash works"
sidebar_position: 17
---

### Deleting images {#deleting-images}

1. Mark file as "deleted". Select the image you want to delete, open the selection actions menu (⋮) and click **Move to trash** (on a wide screen, the trash button in the selection bar does the same).
2. Open **Trash** in the sidebar. On a phone it is in the account menu: tap your picture at the right end of the bar at the bottom of the screen.
3. Select the images you want to delete forever (click **Select** at the right of the header, or tick a photo's checkbox; the selection bar appears under the header).
4. Click the red trash icon in the selection bar (tooltip *Delete permanently*, or *Delete N photos permanently* when more than one is selected), then confirm in the **Delete N photos permanently?** dialog by clicking its red button. This cannot be undone.

<Since version="1.8.0" /> When you selected everything with **Select all**, only the photos that were in the trash when the page listed them are deleted. A photo moved to the trash afterwards, in another tab or on another device, stays in the trash, also one that was restored and moved to the trash again. When the trash changed before you confirmed, nothing is deleted: the dialog asks again with the number of photos the trash now holds for your selection, and its red button deletes those. LibrePhotos compares the photos themselves, not just their number, so this also holds when one photo was restored and another one, which a different device was still moving to the trash while the page listed it, took its place. Up to 1.7.0 a photo moved to the trash while the dialog was open was deleted with the others.

You can also restore a photo instead of deleting it: select it in Trash and click the blue undo-arrow icon (tooltip *Restore photo*) to remove the "deleted" status.

<Since version="1.5.0" /> While a photo is in the trash, its faces are not on the [Faces page](./face-recognition.md#train-faces) and face training does not use them. Restoring the photo brings them back.

Deleting the images from the file system only works, if LibrePhotos has the access to the images. If it is read only, files will not be deleted.

<Since version="1.7.0" /> A photo is deleted with all its files or not at all: when one of its files cannot be deleted, the photo stays in the trash with every file it had. A photo you restore while **Empty trash** runs stays restored, files and all.

<Since version="1.8.0" /> Deleting the cover photo of a stack makes another photo of the stack its cover, one that is not in the trash, so the rest of the stack stays in the timeline. When every other photo of the stack is in the trash too, one of them becomes the cover, and the stack comes back to the timeline when you restore that photo. When LibrePhotos is stopped in the middle of deleting a photo (a restart or a crash), it puts the photo's files back within about 20 minutes of running again if the photo is still in the trash, or finishes deleting them if it is gone. If another file took the name meanwhile, the photo's file comes back next to it as `<name> (restored).<ext>`. Restoring any photo of a stack whose cover is still in the trash makes a photo that is out of the trash its cover.

Deleting a photo permanently keeps its exact copies in other folders: LibrePhotos deletes the photo's own files, not the byte-identical copies it found of them elsewhere, and such a copy comes back as a photo of its own on the next scan. Delete the copies yourself if you do not want them.

:::info
<Since version="1.4.0" /> This applies to the trashed-on date, the **Empty trash** button and the automatic deletion described below.

:::

### When a photo was moved to the trash {#when-a-photo-was-moved-to-the-trash}

LibrePhotos records the moment a photo goes to the trash, whether you moved it there yourself or resolving a [duplicate](./duplicate-detection.md) did. Restoring the photo clears that date, so moving it to the trash again starts over. Photos that were already in the trash when you updated count as trashed on the date they were last changed.

Open a trashed photo and its details say **Moved to the trash on** that date: in the lightbox's info panel, under the photo's date, and on the photo page, in the red "This photo is in the trash" box above the actions. When an administrator has turned on [automatic deletion](#deleting-photos-from-the-trash-automatically), a second line says **Deleted for good in N days, on** the date the cleanup removes it (red from three days before), or **Deleted for good at the next daily cleanup** once that date has passed.

The subtitle of the Trash page says which rule applies: **Photos in the trash are deleted for good after N days**, or **Photos stay in the trash until you empty it** while automatic deletion is off.

### Emptying the trash {#emptying-the-trash}

The red **Empty trash** button in the header of the Trash page (a red icon on a phone) permanently deletes every photo in **your** trash in one go. The photos of other users are never touched.

<Since version="1.8.0" /> The count also includes a photo whose file record is gone, even though the Trash page cannot show that photo. Up to 1.7.0 such a photo was left out of the count, and **Empty trash** did not appear when it was the only photo in the trash.

<Since version="1.8.0" /> The count follows your changes at once: after you resolve a group of duplicates or use **Revert & restore photos**, and after **Delete permanently** finds that the trash changed, it shows the new number without reloading the page.

1. Click **Empty trash**. The **Empty the trash?** dialog says how many photos and videos are in the trash. The count is always the whole trash: when the Photos/Videos filter hides some of them, the dialog says how many of them it includes.
2. Click the red **Empty trash** button in the dialog to start, or **Cancel**.

Like **Delete permanently**, it deletes the original files from disk, and it cannot be undone. It runs as a background job, so a large trash no longer runs into a timeout the way selecting everything and deleting it does. While it runs the button says **Emptying the trash**; the job shows up in the [job list](./job-system.md#empty-trash) with how far it got. When it is done, a message says how many photos were deleted. A photo that cannot be deleted (for example on a read-only library) is skipped and stays in the trash; the job then ends as failed, and the message says how many photos are left.

### When the drive with the photos is not connected {#when-the-drive-with-the-photos-is-not-connected}

<Since version="1.8.0" /> In the [Windows](../installation/windows-standalone.md) and [Mac](../installation/macos.md) program a photo is only deleted for good together with its file. When the drive with the file is not connected, or another drive has its letter or name, **Empty trash** and **Delete permanently** keep the photo in the trash. A message says how many photos stay, for example "3 photos stay in the trash. The drive with their files is not connected. Plug it in and try again." Photos on your other drives are deleted as usual. When you pull the drive out while the trash is being emptied, the photos that are left stay in the trash too. Up to 1.7.0 these photos left the trash while their files stayed on the drive, and the next scan added them again.

For a drive that LibrePhotos has not remembered, it also reads the file before it deletes it, and compares it with the photo it knows. So a picture of somebody else with the same name, such as `IMG_0001.JPG` on another camera card, is not deleted. The message is then "3 photos stay in the trash. LibrePhotos does not recognise their files. Plug in the drive with your photos, scan your photos and try again." You see it too when another program changed the file. After a scan LibrePhotos knows the changed file, and you can delete it.

Is the drive gone for good? Then follow [the steps for a lost drive](./missing-photos.md#when-an-external-drive-is-unplugged). After them you can empty the trash.

### Deleting photos from the trash automatically {#deleting-photos-from-the-trash-automatically}

An administrator can have LibrePhotos empty the trash on its own: in **Admin area > Site settings**, **Delete photos from the trash after** takes a number of days. A daily task then permanently deletes every photo that has been in the trash for longer than that, for all users.

:::danger Automatic deletion removes your original files

The automatic cleanup deletes photos the same way **Delete permanently** does: the original files are deleted from disk, together with their thumbnails, faces and everything else LibrePhotos knows about them. It cannot be undone. Only turn it on if your library has a backup, or if you are sure that what lands in the trash can go.

<Since version="1.8.0" /> When the server is stopped in the middle of this, it finishes within about ten minutes of starting again: thumbnails, face pictures, edited versions and converted videos of the deleted photos are removed then. Up to 1.7.0 they stayed on disk, and what was left behind before the update still does.

:::

The setting is `0` days by default, which keeps photos in the trash until their owner deletes them. Updating LibrePhotos never turns it on. While it is on, a red box under the field says that original files are deleted. Turning it on, or making the number of days smaller, asks first: the **Delete old photos from the trash automatically?** dialog says how many photos, in how many users' trash, the next daily cleanup would delete. Making the number larger, or setting it back to `0`, saves without asking.

A photo the cleanup cannot delete is skipped and tried again the next day. Apps and scripts can read the setting as `trash_retention_days` from `GET /api/sitesettings` and change it (administrators only) with `POST /api/sitesettings`.

<Since version="1.8.0" /> A photo you restore and move to the trash again while the cleanup runs is not deleted: its time in the trash starts over.

### Deleting missing images {#deleting-missing-images}

Missing images can happen, when you moved files outside of the LibrePhotos photo folder or if you deleted them with a third party tool like the filesystem. In this case the metadata, thumbnail and faces still exist, but the actual file is not known to LibrePhotos.

There are two ways to deal with that:

1. Move the files back to the LibrePhotos folder and do a rescan
2. Delete the metadata of the missing images. On the **Library** page, whenever missing files have been detected, a red **Missing Photos** badge (showing how many) appears next to the *Photos* heading. Click it and confirm in the **Remove missing photos** dialog. This permanently deletes those photos from the database, along with their metadata, faces, ratings, captions and album assignments, and cannot be undone.

<Since version="1.8.0" /> A photo whose file a running scan finds again before the photo is deleted is kept.

See [Missing Photos](./missing-photos.md) for more on how missing files are detected and resolved.
