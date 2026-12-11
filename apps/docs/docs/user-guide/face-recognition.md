---
title: "Face recognition"
description: "How to say who is on your photos, on the Faces page"
sidebar_position: 7
---

This page is about naming the people in your photos. Going through the names LibrePhotos suggests is under [Checking face suggestions](face-suggestions.md), and what happens behind it under [How face recognition works](how-face-recognition-works.md).

## How naming people works {#how-naming-works}

<Since version="1.8.0" /> The **Faces** page explains it once, above the faces; choose **Got it** to close the explanation. **How naming people works** in the page's **⋯** menu shows it again. It is remembered in this browser.

1. Under **Suggestions**, choose **Add a name** where a group of faces has its name (at the top of the group's card), and type who it is. If there is no such group yet, choose the tag on a face under **Not recognised yet**. LibrePhotos shows the step that fits your faces.
2. Choose **Find more photos of these people** (**Find more photos** on a phone). LibrePhotos looks for the same people in all your photos.
3. Look through **Suggestions**. Choose the green check mark if the name is right, or the cross if it is not. On a phone, tap a face first.

## Open the Faces page {#open-the-face-dashboard}

The **Faces** page is where you name, check and clean up faces.

<Since version="1.6.0" /> Open it in any of these ways:

- On **Albums** › **People**, click the link in the line under the title. It reads **_N_ faces to name or check** while suggestions wait for you, and **Name people** otherwise, and opens the **Suggestions** tab (narrowed to the group you are looking at, if any).
- On a person's page, open the **⋮** (**Person actions**) and choose **Check the faces**. The Faces page opens on the **Named** tab with only that person's faces, and a chip with their name in the toolbar; remove the chip to see everyone's faces.
- Pin it to the sidebar: click **Customize sidebar** under the sidebar's pages and tick **Faces**. The pinned row shows how many faces wait for review.
- Press `Ctrl+K` (`Cmd+K` on macOS) and type "Name people".

On a phone, People is under the **Albums** tab at the bottom of the screen.

## Label a face {#label-a-face}

To label a face, select it and click **Say who this is…** in the toolbar, or choose **Say who this is…** in the face's **⋮** menu. A dialog titled **Who is this?** will show up where you can either search for an already existing person or add a new person. We want to add a new person, so type the name into the **Name** field under **New person** and click **Add person** (the button stays disabled until you enter a name that does not already exist). Now the face is associated with the person.

Above the list of people, **Recently named** shows the last ten people you labelled faces as, each as a small face with the name under it. Click one to label the faces as that person without searching for the name. The section hides while you type a name. While you type, the people whose names match are listed with the most faces first, then by name; with nothing typed, the list is in name order.

### The same face in a burst or duplicate group {#the-same-face-in-a-burst-or-duplicate-group}

<Since version="1.5.0" />

Burst frames, exposure brackets and duplicates are separate photos, so the same face is found once in every frame. When you label one of them, LibrePhotos also labels that face in the other photos of the same [burst or bracket stack](./stacks-and-file-variants.md) or [duplicate group](./duplicate-detection.md): the message then says, for example, "The same face on 4 almost identical photos has the name too", and its **Undo** takes all of them back.

Only a face that is clearly the same one is labelled along: one that has no name yet, at nearly the same place in the picture, and that looks nearly identical to the face you labelled. The other people in those frames, faces you already named or deleted, and a face you said is not that person (**Not _name_**) are left alone. A manual stack, and a duplicate group you dismissed as not duplicates, do not count. Sending a face to "Not recognised yet" only changes that face.

### Writing face tags to your files {#writing-face-tags-to-your-files}

By default, labelling a face only updates the LibrePhotos database — your image files are not touched.

If you enable **Settings → People, things and search → Advanced → Write the names of people into your photo files**, then every time you label a face LibrePhotos also writes the face's region and the person's name into the photo as XMP MWG-RS region tags. This makes your face data portable to other photo managers such as Lightroom, digiKam and XnView.

The switch only takes effect together with **Settings → Photos → Advanced → Write edits to files**, which decides where the tags go:

- **Save to sidecar**: the regions go into the photo's `.xmp` sidecar file; the original image is left unchanged.
- **Save to media file**: the regions are written into the original image file itself.
- **Off** (the default): nothing is written, and the switch is greyed out until you pick one of the other two.

## Change the label of a face {#change-the-label-of-a-face}

To change a face to a new person, select it and click **Say who this is…** in the toolbar, or choose **Say who this is…** in its **⋮** menu. Search for the person you want it to change to and click on them. Now the face is associated with the new person.

## Name a face from the photo itself {#name-a-face-from-the-photo-itself}

You do not have to go through the Faces page. Open a photo and look at the **People** section of the sidebar: it shows every face found in that photo as a small tile with the name under it, including the faces nothing has named yet. Hovering a tile draws a box around that face on the photo, so you can tell which face a tile belongs to.

A face the clustering and classification have not matched to anyone is shown as **Who is this?**. Click the tile (or **Name this face** in its **⋮**) to open the same **Who is this?** dialog the Faces page uses, and pick or create a person. Clicking a named face searches for that person. The **⋮** in the corner of each tile (shown when you point at the tile, always on a touch screen) holds the face's actions: **Confirm as _name_** for a name the classification guessed, **Say who this is…** to pick another person, **Not _name_** to reject the guess, and **Delete face** to remove a detection that is not a face at all. **Delete face** asks first, as it does on the Faces page (see [Delete faces](#delete-faces)).

<Since version="1.8.0" /> A name the classification guessed has a coloured dot before it, which says how sure the guess is: green above 90 %, orange from 70 to 90 %, red below that. Point at the dot to see the number. Under such a name are two buttons: the check mark is **Confirm as _name_** and the cross is **Not _name_**, so you can answer the guess in one click without opening the **⋮**. Both buttons go away at the first click, so a face gets one answer; they come back if the server refuses it. The dot goes once the photo's people are updated.

A row labelled **Unnamed person 1** (or a similar number) is a face that clustering grouped together with others like it, without anybody naming the group. That label is the group's name, not a person's, so there is nothing to confirm and no **Confirm as …** item; name such a face with **Say who this is…**.

## Add a face the scan missed {#add-a-face-the-scan-missed}

The detector does not find every face. Someone turned away from the camera, a child, a face behind a hat or sunglasses, a face too small or too blurred — none of those get a face record, so there is nothing to label and the person never appears on the photo.

Open the photo, then click the person-plus button (**Add a face the scan missed**) at the top of the **People** section of the sidebar. The photo dims and the pointer becomes a crosshair: drag a box around the face, and the **Who is this?** dialog opens so you can pick an existing person or type a new name. Press **Escape**, or use the **Cancel** button in the sidebar, to leave without adding anything.

<Since version="1.5.0" /> The box only has to be rough. While the **People** section says "Looking for the face in your box…", the face recognition service looks at that part of the photo on its own, enlarged, where it finds faces that are too small or too turned to be found in the whole photo. The face it finds is saved with its own, exact box, and with an encoding like any detected face, so it is grouped with that person's other faces; the message then says "The face was found in your box". Only a face whose middle is inside your box is taken. If there is no face in the box, the section says **No face found in the box** and offers **Keep my box** (the face is saved with your box and the name you chose, as before) or **Draw again**. When the face recognition service is off or not answering, your box is saved as you drew it.

A few things worth knowing:

- **The face you add counts as your own labelling.** It is stored exactly like a face you named on the Faces page, and classification trains on it, so adding a few faces the detector missed also helps it recognise that person elsewhere. It never starts a cluster of its own.
- **It is encoded straight away** by the face recognition service. If that service is unavailable, the face is still saved with its name — the next **Find more photos of these people** run gives it an embedding.
- **You cannot draw a second face on top of one that already exists.** If the box you drag lands on a face that is already recorded, LibrePhotos says so and asks you to label that face instead. A face you _deleted_ does not block you, though: drawing a box there is you overruling the deletion.
- **Zoom and pan are fine, rotation is not.** You can zoom in to draw a box around a small face. While the photo is turned, the button is disabled — the box could not be lined up with the photo reliably — so turn it back upright first.
- <Since version="1.8.0" /> **A photo that changes while you draw is not labelled.** If the file was replaced, or the photo rotated or edited (in another tab, for example) before the face was saved, LibrePhotos says that the picture changed. The photo is loaded again; draw the box once more on what you see now.
- **The photo needs a thumbnail.** Boxes are measured against the photo's big thumbnail, so a photo that has not been fully processed yet cannot take a face.

If **Settings → People, things and search → Advanced → Write the names of people into your photo files** is enabled, a face you add by hand is written into the photo (or its sidecar) as an XMP region just like any other, so the work is portable to other photo managers.

## Delete faces {#delete-faces}

Sometimes the face recognition might find a face that is not actually a face. To remove it, select the face and click **Delete** in the toolbar, or choose **Delete face** in the face's ⋮ menu; a confirmation dialog appears first. The face is then hidden everywhere in LibrePhotos — it disappears from the Faces page, from the person's face list and from the photo's face list — and it is no longer used for training, clustering or classification. Note that hiding a face does not free disk space: the cropped face image and its embedding are kept, so the same region is not detected again on a later scan, and so the face can be [restored](#restore-deleted-faces).

If **Write the names of people into your photo files** is on, deleting faces also takes them out of the files: each affected photo's face regions are written again from the faces it has left, in a background job, and the deleted person's name is removed from the photo's keywords. Deleting the last face of a photo clears its regions, including ones another photo manager such as digiKam wrote and LibrePhotos imported: the media file loses `XMP-mwg-rs:RegionInfo`, and with **Save to sidecar** the sidecar gets an empty region list, which hides the regions still stored in the original. A name you also added to the photo as a tag stays a keyword. Only XMP MWG regions are changed: Microsoft Photo regions (`XMP-MP:RegionInfo`) and digiKam's `People/…` entries in `XMP-digiKam:TagsList` stay in the file.

A face that was saved twice on the same photo (two overlapping boxes, for example from an old scan and from face regions read from the file) can be cleaned up for the whole instance by an admin with [Remove duplicate faces](./job-system.md#remove-duplicate-faces).

## Undo a face action {#undo-a-face-action}

<Since version="1.4.0" />

The message that confirms a delete, a label (**Say who this is…**, **Confirm as _name_**, **Confirm _N_**, **Confirm all _N_**) or a wrong match (**Not _name_**, **Not this person**) has an **Undo** button. <Since version="1.8.0" /> The same goes for `C` and `X` and the answers in the photo viewer. It stays for 8 seconds, longer while you point at it. Undo puts the faces back exactly as they were: deleted faces come back to their person, and labelled faces go back to the tab they came from, with the suggestion they had (a face you confirmed on the Suggestions tab is a suggestion on the Suggestions tab again). When you act on several faces one after the other, the message adds them up, and its Undo takes back all of them.

<Since version="1.8.0" /> The 8 seconds start again with every face the message adds up, and the message stays while its **Undo** button has the keyboard focus. Undo leaves a face alone that you (or someone in another tab) labelled again since: when you label five faces as Anna, correct one of them to Ben and then undo Anna, Ben keeps his face, and a message says "1 face was named again since and stays as it is". When one of the faces cannot be put back, LibrePhotos says so and still puts back the others.

### Restore deleted faces {#restore-deleted-faces}

The **Deleted** tab lists every face you deleted, grouped by the person each face had; deleted faces that had no person are under "Not recognised yet". To bring faces back:

- select them and click **Restore _N_ faces** in the toolbar,
- click the restore button next to a person's name to restore all of that person's faces, or
- point at a face and click its **Restore face** button.

A restored face goes back to its person (or to the unknown faces), counts for that person again and is found by search under their name. If **Write the names of people into your photo files** is on, the face's region and the person's name are written to the photo again.

## Re-scan faces {#re-scan-faces}

Re-scan faces looks through all your photos again and adds any face it finds that does not already have a face record. This will take a while, because it has to look up all the photos again.

<Since version="1.7.0" /> A face scan works through your photos in batches of 64, so several background workers can look at them at once. When the last batch is done, **Generate Face Embeddings** and then **Find Similar Faces** run once, and only if no such job of yours is already queued or running. When you cancel the scan, or it fails because the face service cannot be reached, neither runs.

<Since version="1.4.0" /> Every face scan, the one after a photo scan as well as Re-scan faces, first gives each face whose thumbnail is missing a new one, cut from the photo where the face was found. A face whose photo has no thumbnail keeps the grey person icon until the photo has one.

<Since version="1.9.0" /> Every face scan then measures the sharpness and the relative size of your faces that have none yet, and a face that Re-scan faces finds again gets the detector's confidence if it has none. See [Face Quality](how-face-recognition-works.md#face-quality).

:::note
A re-scan will not bring back faces you removed with the delete face action. Deleting a face marks it as deleted but keeps its region on record, and the re-scan skips any newly detected face that overlaps an existing record — including deleted ones. To get a deleted face back, restore it from the **Deleted** tab (see [Restore deleted faces](#restore-deleted-faces)).
:::

### Detect faces again in some photos or a folder {#detect-faces-again-in-some-photos-or-a-folder}

<Since version="1.4.0" />

Re-scan faces on the Library page looks at every photo, which takes hours on a large library. To look at a few photos or one folder only:

- **Some photos**: select them, open the **⋮** (Photo actions) and choose **Detect faces again** in the **Files** group (up to 1,000 photos). In the photo viewer it is in the **⋮** after the rotate buttons, and on a photo's page under **More**.
- **A folder**: on the folder's page (open it from **Folders**), open the **⋮** (Folder actions) and choose **Detect faces again in this folder**. It covers the folder and its subfolders and asks first, saying how many photos that is.

<Since version="1.5.0" /> For a single photo (from the photo viewer or the photo's page), the photo's **People** section follows the scan: it says "Looking for faces again…" while the scan runs, then marks the faces it found with **New**, or says **No new face found**. The scan uses the same detector as before, so a face it missed stays missed: use **Draw the face** there to draw a box around it (see [Add a face the scan missed](#add-a-face-the-scan-missed)).

It works like Re-scan faces for those photos: faces already found and named stay as they are, and a face you deleted is not found again; restore it from the **Deleted** tab instead. The other photos are not touched, and the next face scan after a photo scan still looks at every photo whose faces have not been looked for yet. Only your own photos can be scanned, and a folder must be inside your scan directory or upload folder.

<Since version="1.8.0" /> Rotating a photo moves the face boxes with it.

## Workflow {#workflow}

After the first scan finished, go to the Faces page. Label a couple of faces per person. Then choose **Find more photos of these people**. Check the suggestions, confirm the right ones, and choose it again. You will get the best results if all the persons in the pictures are known and when every label has at least a couple of faces.

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Name a face from the photo itself](#name-a-face-from-the-photo-itself): The dot that says how sure a guess is sat on the corner of the face where the **⋮** is, and a click that missed the **⋮** searched for the person instead.
- [Add a face the scan missed](#add-a-face-the-scan-missed): When the photo was turned while you typed, the name was saved on the spot of the old picture.
- [Undo a face action](#undo-a-face-action): The 8 seconds counted from the first face, Undo replaced newer labels too, and it stopped at the first face that failed.
- [Detect faces again in some photos or a folder](#detect-faces-again-in-some-photos-or-a-folder): The face boxes stayed where they were before a rotation, so on a photo turned by a quarter they were drawn next to the faces. The update does not move those: **Rescan faces** finds the face again in its place, and you can delete the box beside it.

**Up to 1.6.0**

- [Re-scan faces](#re-scan-faces): One worker looked at every photo in turn.

**Up to 1.5.x**

- [Open the Faces page](#open-the-face-dashboard): The Faces page was opened with **Manage Faces** in the People page's menu.

**Up to 1.4.0**

- [Label a face](#label-a-face): While you typed a name, the matches stayed in name order.
- [Add a face the scan missed](#add-a-face-the-scan-missed): The box you drew was saved as it was.
- [Delete faces](#delete-faces): Deleted faces were still grouped by clustering, so a painting or a pattern you deleted could still merge or split the clusters of real faces.

**Up to 1.3.0**

- [Writing face tags to your files](#writing-face-tags-to-your-files): Face tags were written into the original image file while synchronization was **Off**. If you had the switch on with synchronization **Off**, your originals may already carry face regions and person names; LibrePhotos does not remove them.
- [Delete faces](#delete-faces): Deleting a face left its region and name in the file.

### The names up to 1.7.0 {#the-names-up-to-170}

<Since version="1.8.0" /> The page says what it does in everyday words. Only the words changed: your names, suggestions and deleted faces are where they were, and links to the page still work.

| Up to 1.7.0 | Now |
| ----------- | --- |
| Inferred | Suggestions |
| Unknown, Unknown - Other | Not recognised yet |
| Labeled | Named |
| Unknown 001 | Unnamed person 1 |
| Train faces | Find more photos of these people |
| Label faces, Label as… | Who is this?, Say who this is… |
| Clusters, Classifications (in Filter) | Everyone, People you named |
| Confidence (in Filter) | How sure a suggestion must be |
| Face clusters (in Statistics) | Similar faces |
