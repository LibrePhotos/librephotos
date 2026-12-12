---
title: "Albums"
description: "Managing your photo albums in LibrePhotos"
sidebar_position: 4
---

# Albums

LibrePhotos supports several types of albums to help you organize your photo library.

<Screenshot id="albums" />

## Album Types {#album-types}

### User Albums (My Albums) {#user-albums-my-albums}
Albums you create manually to organize photos however you like. You can add any photos to these albums. To keep many of them in order, group them into [collections](#grouping-albums-into-collections).

### People Albums {#people-albums}
Automatically generated albums based on face recognition. Each recognized person gets their own album.

The People page shows each person as a round picture of their cover face, the same face the Albums page shows; their name and number of faces sit under it. Choosing **Set as cover…** on a person's page also makes that person's face in the photo their cover face. A person whose face has no picture yet shows the whole cover photo instead, and a person without faces shows a placeholder. <Since version="1.4.0" /> Up to 1.3.0, the People page showed the whole cover photo for everyone.

<Screenshot id="faces" />

A person's page has a **⋮** button (**Person actions**) at the right of its header:

- **Rename** renames the person. A name another person already has offers **Merge into** that person instead (see below).
- **Add birth date…** (**Birth date…** once there is one) sets, changes or removes the person's birth date (see below).
- **Groups…** puts the person in your groups of people (see below).
- **Merge into…** merges this person into another one you pick from your people, then shows that person's page.
- **Check the faces** opens the [Faces page](./face-recognition.md#open-the-face-dashboard) on the **Named** tab, showing only this person's faces. Remove the person's chip in its toolbar to see everyone's faces again.
- **Delete person** removes the person from People and takes you back there. The photos stay in your library; the faces labelled with that person go back to the unknown faces, where you can label them again.

A photo that shows up under the wrong person can be taken off them from the person's page: select it (or several), open the selection's **⋮** menu and choose **Remove from this person** under **Album actions**. After you confirm, the person's faces on those photos go back to the unknown faces of the [Faces page](./face-recognition.md), and the photos leave the person's page; they stay in your library and in any albums. This works on photos you selected one by one, not after **Select all**. If you write face tags to your files, the files are updated too.

#### Birth date and age {#birth-date-and-age}

<Since version="1.5.0" /> A person can have a birth date. Set it with **Add birth date…** in the person's **⋮** menu, or click the line under their name once there is one; the dialog also has **Remove birth date**. A date in the future is refused, and the dialog warns when some of the person's photos are older than the date, because those are often a wrong date or a wrong face.

With a birth date, the person's page shows "Born _date_ · _N_ years old" under their name, and their age on each day beside the day's date ("Age 6", "4 months", "Newborn"). Photos without a date, or from before the birth, show no age. A person without a birth date looks as before.

<Since version="1.8.0" /> The same age shows in the photo's **People** section, under each face's name, as it was on the day the photo was taken ("Age 3", "4 months", "Newborn"). It follows the same rules: no age for a person without a birth date, a photo without a date, or one from before the birth. Public links, shared albums and photos another user shares with you never show it. Up to 1.7.0, ages showed on the person's page only.

Only you see a birth date: it is not part of shared albums, public links or what other users see of a photo. [Face training](./face-recognition.md#train-faces) also uses it: it never suggests a person for a face on a photo taken before their birth date.

#### Groups of people {#groups-of-people}

Groups gather people, for example "Family", "Work" or "Climbing club", so you can look at one circle at a time. A person can be in several groups, and only you see your groups.

- To put a person in groups, open the **⋮** on their tile on the People page (or on their page) and choose **Groups…**. Tick the groups they belong to; every tick is saved at once. Type a name under the list and click **Add** to make a new group with this person in it. <Since version="1.8.0" /> If a save does not answer within 30 seconds, LibrePhotos says so and reads the person again; a tick you make meanwhile stays.
- To show only one group, use the group button in the People header (it says **All people** until you pick one). On a phone it is in the header's **⋮**, under **Groups**. The list shows each group with how many people are in it. The page keeps the choice in its address, so **Back** from a person returns to the same group.
- **Manage groups…** at the bottom of that list renames and deletes groups and adds new ones. Deleting a group keeps its people.

When you merge two people, the person you merge into joins every group the merged person was in. The [Faces page](./face-recognition.md#browse-people) has the same choice under **Groups** in its **Filter**, to label one group at a time.

<Since version="1.4.0" /> Up to 1.3.0, people could not be grouped.

#### Merging two people {#merging-two-people}

The same person can end up under two names: a typo, a nickname, or two face groups you labelled separately. Two people cannot share a name, so giving a person a name that someone else already has means they are the same person: the rename dialog (on the People page, the person's page or the Faces page) shows **Merge into** followed by that name instead of **Rename**. On a person's page, **Merge into…** in the **⋮** menu does the same with a person you pick from a list.

Before anything changes you confirm the merge. Then:

- all faces of the merged person move to the person you merge into, including the faces LibrePhotos only suggests for them, so the photos show up on that person's page and in a search for their name;
- the merged person disappears from People;
- the person you merge into keeps their name and cover photo.

A merge cannot be undone. If you write face tags to your files, the files of the moved photos are updated in the background. The face classifier picks up the merged labels the next time you run [Find more photos of these people](./face-recognition.md#train-faces).

<Since version="1.8.0" /> The server holds to one person per name too: a rename to a name another of your people already has is refused, and two face labels or scans that name a new person at the same moment make one person, not two. Updating to 1.8.0 merges the people that already share a name, as **Merge into** would: the one shared with someone stays, else the one with the most faces, else the oldest. It keeps its name, cover, birth date and shares, and takes the faces and groups of the others. As with **Merge into**, the others' shares go with them: if you shared only one of the others with someone, share the kept person with them again.

<Since version="1.4.0" /> Up to 1.3.0, two people could not be merged, a person's page had no menu, a photo could only be taken off a person on the Faces page, and a deleted or unknown person's page said "Loading" for good instead of "Person not found".

#### Suggested merges {#suggested-merges}

<Since version="1.9.0" /> LibrePhotos can point out people who are probably the same person ([#3037](https://github.com/LibrePhotos/librephotos/issues/3037)). On the **People** page, choose **Suggested merges** in the toolbar (on a phone, it is in the **⋯** menu, **Sort, filter and manage people**). The dialog lists pairs of your people whose faces look alike, the most alike first. Each pair shows up to four faces of both people side by side, their face counts and how alike they are, for example "92% alike". Above the list, pick which people to compare: **Named** pairs the people you named with each other, **Unnamed** pairs the groups that [Find similar faces](./face-recognition.md#train-faces) made, such as "Unnamed person 14", with each other, and **All** also pairs such a group with a person you named. The dialog shows the 50 most alike pairs; open it again after you answered them to see the next ones.

To compare two people, LibrePhotos averages each person's faces into one face: up to 32 of the most recently added faces of a named person, and for an unnamed person the faces of their group as **Find similar faces** last grouped them. Two people are suggested when their averaged faces are at least 60% alike. Deleted faces and the faces of photos in the trash, hidden photos and missing photos are left out.

For each pair:

- **Merge** merges the person on the right into the person on the left, after you confirm it, as **Merge into** does (see above). The person on the left stays: a named person rather than an unnamed one, then the one with more faces, then the older one. They keep their name and cover photo. When an unnamed person is merged into a named one, its faces become that person's suggestions on the [Faces page](./face-recognition.md#answer-many-faces-at-once), to confirm there; they are not named yet. Two unnamed people merge into one unnamed person.
- **Not the same person** takes the pair off the list, and LibrePhotos does not suggest it again. The answer holds after a merge too: when you said Ana and Ben are not the same person and then merge Ana into Anna, Anna and Ben are not suggested either. Deleting a person deletes their answers, and so does **Find similar faces** for the unnamed people it groups again.

To merge several pairs at once, tick them and choose **Merge _N_ selected**, or choose **Merge all _N_ confident pairs** for every listed pair that is 90% alike or more. A dialog asks first; these merges cannot be undone either. The pairs are merged one after the other. A pair whose person was already merged or deleted, also by an earlier pair of the same batch, is skipped, and the message after the merge says how many pairs were skipped. When someone changed the same people while a merge ran, LibrePhotos says so; try the merge again.

### Events {#events}

<Screenshot id="events" />

Albums that group your photos into events based on when they were taken. Grouping is purely chronological: a photo joins the current event if it was taken less than **1 day and 12 hours** after the previous photo already in that event, so a continuous trip stays a single event however long it runs. An event needs at least two photos — a single photo on its own produces no album. Location and recognized people are not used for the grouping itself; they only feed the album's generated title (for example "Weekend in Paris") and its position on the map.

:::note
Unlike People, Places and Things albums, event albums are **not** created during a scan. To create them, open **Account menu > Library**, find the **Event albums** section and click **Generate** next to **Generate event albums** (or run the **Generate event albums** command from the search spotlight), and re-run it after importing new photos. **Regenerate event titles** only refreshes the titles of existing albums, which is useful once you have named faces or after reverse geocoding has filled in place names. It also cleans up titles made by 1.2.1 and older, which could read "with Unknown - Other" or contain a double space. See [Job System](./job-system.md) for the underlying jobs.
:::

Event titles follow the language you picked for the web app: "Wednesday Afternoon with Anna in Berlin" reads "Mittwochnachmittag mit Anna in Berlin" in German, once that language has the translation. Place and person names stay as they are. An event made before this change keeps its English title until the next **Generate event albums** run or a **Regenerate event titles**; the mobile app and search still use the English title.

<Since version="1.4.0" /> Up to 1.3.0, event titles were always English.

An event's cover on the **Events** page is its first photo until you pick another one with **Event actions** (⋮) → **Set as cover…** on the event's page (see [Setting an Album Cover](#setting-an-album-cover)). Running **Generate event albums** again keeps your pick: events are updated in place and only gain photos, and when new photos join two events into one, the merged event keeps the older event's cover, or the other one's if the older had none. **Delete all event albums** (Admin area, **Admin tools**) removes the picks along with the events. A cover you hide or move to the trash later is replaced by the first photo again.

<Since version="1.8.0" /> A cover you pick while **Generate event albums** or **Regenerate event titles** runs is kept, picking a cover never puts back an older title, and an event you delete while either job runs stays deleted and the job finishes. Up to 1.7.0, the job could undo the pick, the pick could undo a new title, and deleting an event during the job could fail the job or bring the event back.

### Folders {#folders}

The **Folders** page lists the folders of your scan directory. Each tile shows the newest photo in the folder or below it (by the date it was taken), with a small folder badge in its corner so that folders do not look like albums. Hidden photos, photos in the trash and other users' photos are never a folder's cover. The **All subfolders** list on a folder's page shows the same photo next to each folder.

<Since version="1.4.0" /> Up to 1.3.0, every folder showed the same folder icon.

<Since version="1.7.0" /> A folder the server is not allowed to look into is left out of the list, and the other folders are still shown. On Windows that is, for example, the hidden `My Documents` link in a user's profile folder. Up to 1.6.0 such a folder made the whole page fail with "Error scanning directory".

### Places Albums {#places-albums}
Automatically generated albums based on the GPS location data in your photos.

The **Places** card under **Collections** on the Albums page shows a small map zoomed to fit your places, or the whole world while you have none; click it to open the [Places page](./places.md#the-places-page). <Since version="1.4.0" /> Up to 1.3.0, the card always showed the whole world.

### Tags {#tags}
Albums for **your own tags** — the labels you type yourself, as opposed to the things OpenCLIP detects. Every tag gets an album, and the **Tags** card under **Collections** on the Albums page opens the list of them, each with a photo count. Tags also come in from your files: keywords stored in a photo's XMP `Subject` or IPTC `Keywords` (including `.xmp` sidecars, so tags applied in Lightroom or digiKam are picked up) become tags during a scan. See [Tagging photos](#tagging-photos) below for how to apply them, and [Search](./search.md) for finding photos by tag.

### Things Albums {#things-albums}
Automatically generated albums based on detected objects and scenes in your photos. LibrePhotos finds things with OpenCLIP; there is no model to choose. <Since version="1.3.0" /> Up to 1.2.1, a **Tagging Model** setting in Site settings chose the model, and the Things albums showed only that model's things. The update to 1.3.0 removed the things of the retired models and labels your photos again with OpenCLIP in the background while things are on.

<Since version="1.5.0" /> To find the things in your photos again, open **Account menu > Library** and, under the **Things** heading, click the arrow next to **Find** and choose **Find things again for all photos**. It asks first, because on a large library it runs for hours. Every photo is labelled again with the current list of things, and the Things albums follow; your own tags, keywords and captions stay as they are. **Find** alone covers only the photos that have no things yet, which a scan also does by itself. Each user runs it for their own photos. Albums created from `#hashtags` you typed into photo captions are always shown, regardless of the active model.

<Since version="1.6.0" /> A photo gets fewer things, and far fewer wrong ones: up to five, each only when the model is sure enough for its kind of thing. People and kinds of picture (screenshot, chat, meme, chart, drawing) count at a few percent, while activities, sports and occasions need near certainty, because the model mostly guesses those. Up to 1.5.x a photo got up to ten things from a longer list, and most of them were wrong or said little, such as "teenager", "meditating", "bachelor party" or "receipt" on a chat screenshot. Photos keep their old things until you run **Find things again for all photos**.

<Since version="1.5.0" /> Things show in the language you picked under **Settings > Language and look > Language**, in the Things albums, the photo's info panel and the statistics word cloud, as far as that language has been translated; a thing without a translation shows in English. Hover over a translated thing in the info panel or the word cloud to see its English word. Search still finds things by their English word only: searching *Strand* finds nothing, *beach* does. Clicking a thing searches for its English word for you. Your own words (below) and hashtag albums show as you wrote them.

#### Teaching LibrePhotos new things {#teaching-librephotos-new-things}

<Since version="1.5.0" /> LibrePhotos finds things by comparing each photo with a list of about 500 words that ships with it (beach, dog, birthday cake, screenshot, ...). It needs no training to learn a new one: adding the word to the list is enough. An admin can add their own words, such as "tortoise", "sourdough" or "climbing wall":

1. Create a text file named `custom_tags.txt` in the OpenCLIP model folder: `protected_media/data_models/openclip_vitb32/` in your data volume (`/protected_media/data_models/openclip_vitb32/custom_tags.txt` inside the Docker containers). To keep it somewhere else, point `OPENCLIP_CUSTOM_TAGS` at it (see [Environment variables](../installation/environment-variables.md#your-own-words-for-things)).
2. Write one word or short phrase per line. Empty lines and lines starting with `#` are skipped, and so is a word the list already has (in any capitalisation).
3. Restart the backend, or wait until nobody has scanned or searched for a couple of minutes: the `tags` service reads the file each time it loads its model, and it unloads the model when it sits idle. The backend log then says how many of your words were added.

Things to know:

- Only photos labelled from then on get your words. To label the photos you already have with them, run **Find things again for all photos** (see above).
- Every photo gets the words that fit it best out of the whole list. A specific word ("tortoise") works well; a very generic one ("thing", "photo", "outdoors") competes with the built-in words and can push them out of photos where they fit better.
- <Since version="1.6.0" /> A photo gets at most two of your words, and only those the model is fairly sure of. A photo gets at most five things in all, and fewer when the model is unsure, so a word that never shows up may just be hard to see: describe it instead. Write `word = description`, for example `sourdough = a loaf of sourdough bread with a dark crust`. The album is still called by the word before `=`. Several descriptions separated by `|` are averaged: `tortoise = a tortoise | a tortoise shell on grass`. Up to 1.5.x, every line was a plain word, and a photo got up to ten things, many of them wrong.
- <Since version="1.8.0" /> A restart while the `tags` service prepares a changed list is safe: it starts over. Up to 1.7.0 it could keep the numbers of another list, and photos got wrong things.
- The file stays when you update LibrePhotos, as it lives in your data volume next to the downloaded model.

---

## Sorting album lists {#sorting-album-lists}

**My albums**, **Events**, **Things**, **Places**, **People**, **Tags** and **Folders** have a **Sort** button at the right of their header; on a phone, or when the header is [too narrow for its names](./viewing-photos.md#header-buttons), it is an icon (on **People**, it is in the header's **⋮**). It names the current order, for example **Sort: Name**. Click it and pick:

- under **Sort by**, what to sort on;
- under **Order**, which way round: **A to Z** or **Z to A** for names, **Most first** or **Fewest first** for numbers, **Newest first** or **Oldest first** for dates;
- **Reset to default**, to go back to the page's usual order. It only shows while you use another order, and so does the button's coloured background.

| Page | Usual order | Other orders |
| --- | --- | --- |
| My albums | Name, A to Z | Number of photos; Date taken |
| Events | Date taken, newest first | Name; Number of photos |
| Things, Tags, Folders | Name, A to Z | Number of photos |
| Places | Size of place, largest first (countries first, then the places with the most photos) | Name; Number of photos |
| People | Name, A to Z | Number of faces |

**Date taken** on My albums is when the album's oldest photo was taken, not when you made the album; photos in the trash or hidden do not count, and albums without a dated photo come last. People are sorted by their number of faces, the count under each name on the People page. Names sort the way people read them: "Album 2" comes before "Album 10", and upper and lower case do not matter.

Each page remembers its order in your browser, so going **Back** from an album returns to the same list at the same place. The order only changes what you see in the web app; the mobile app keeps its own.

<Since version="1.4.0" /> Up to 1.3.0, the album lists could not be sorted.

---

## Setting an Album Cover {#setting-an-album-cover}

You can customize the cover image for **People Albums**, **User Albums** and **Events**. There are two ways to do this:

### Method 1: Using the Cover Picker (Recommended) {#method-1-using-the-cover-picker-recommended}

1. Navigate to the album you want to customize (a person, a user album or an event)
2. Click the **three-dot menu** (⋮) at the right of the album's header (**Album actions**, **Person actions** on a person's page, **Event actions** on an event's page)
3. Click **"Set as cover…"**
4. A modal will open showing all photos in the album
5. Click on the photo you want to use as the cover
6. The cover is set immediately

On an event, the picker marks the cover in use and starts with **Automatic**, which goes back to the event's first photo.

<Since version="1.8.0" /> A user album's cover is always a photo the album shows. A cover you hide, move to the trash or take out of the album is replaced by the album's first photo on its card, for you, for the people you shared it with and on its public link, and comes back when you restore it or put it back. Setting a cover that is not in the album, or is hidden or in the trash, is refused. Up to 1.7.0, the card kept such a cover, and the people you shared the album with could see that photo's date, rating and hidden state on it.

:::tip
The cover picker loads photos in batches of 50 for better performance. Click "Load 50 more photos" to see additional photos if your album is large.
:::

### Method 2: Quick Selection (Shortcut) {#method-2-quick-selection-shortcut}

If you already know which photo you want to use:

1. Navigate to the album
2. **Select exactly one photo** — click **Select** at the right of the header and then the photo, or hover over it and click the checkbox that appears in its top-left corner (outside select mode, a plain click on a photo opens it in the lightbox instead of selecting it)
3. Click the **three-dot menu** (⋮) in the selection bar
4. Click **"Set album cover"**
5. The selected photo becomes the cover immediately

:::note
"Set as cover…" and "Set album cover" only appear on a People Album, a User Album or an Event. They won't be visible on other pages like the main timeline, Things or Places. Folder covers are always the newest photo.
:::

<Since version="1.4.0" /> Up to 1.3.0, an event's cover could not be changed.

<Since version="1.4.0" /> Up to 1.3.0, the cover picker was "Set album cover" in the selection toolbar's ⋮ with nothing selected.

---

## Creating User Albums {#creating-user-albums}

### An empty album {#an-empty-album}

<Since version="1.4.0" /> On **My albums**, click **New album** (the **+** on a phone), give it a title that none of your albums has, and click **Create album**. The new album opens right away. It is empty, and shows a drop zone: drop photos and videos on it, or click **Upload photos**, to [upload them into the album](./upload.md#uploading-into-an-album). You can also fill it from your library as below.

If **My albums** is showing one collection (see [Grouping albums into collections](#grouping-albums-into-collections)), the new album goes into that collection, and the dialog says so. Made from **All** or **Not in a collection**, it is in no collection and shows under **Not in a collection**.

Empty albums stay on **My albums** with a placeholder tile instead of a cover, also when you remove the last photo from an album. (Up to 1.3.0, an album without photos was hidden there.)

### From photos you select {#from-photos-you-select}

1. Select one or more photos from any view: click **Select** at the right of the page header (an icon on a phone or [in a narrow header](./viewing-photos.md#header-buttons)) and click the photos, or tick a photo's checkbox. The selection bar appears under the header while you select; its **✕** or the **Escape** key ends selecting and clears the selection. On a phone the bar only has the **+** and **⋮** buttons (favorite, share, download and move to trash are in the **⋮**), and menus open as a sheet from the bottom of the screen
2. Click the **+** button (**Add to album or tags**) in the selection bar
3. Click **"Album"**
4. Either:
   - Enter a name for a new album and click "Create"
   - Or click on an existing album to add the photos to it

---

## Renaming and Deleting User Albums {#renaming-and-deleting-user-albums}

On the **Albums** page, every User Album card has a **three-dot menu** (⋮) in its top-right corner. From it you can:

- **Rename** — enter a new title and confirm. Titles must be unique; the dialog blocks a name that another one of your albums already uses.
- **Sharing** — open the album sharing dialog (see the [Sharing guide](./sharing.md)).
- **Collections…** — put the album into collections (see [Grouping albums into collections](#grouping-albums-into-collections)).
- **Delete** — a confirmation dialog appears before the album is removed.

The album's own page has the same actions: the **⋮** button (**Album actions**) at the right of its header offers **Upload to this album…** (see [Uploading into an album](./upload.md#uploading-into-an-album)), **Rename**, **Sharing**, **Collections…**, **Lock album** or **Unlock album** (see [Locking user albums](#locking-user-albums-since-130)) and **Delete album**. A new title shows on the page right away, and after **Delete album** you land on **My albums**. The menu is only there for your own albums; on an album someone shared with you it has **Leave album** instead (see [Leaving an album shared with you](./sharing.md#leaving-an-album-shared-with-you)).

<Since version="1.4.0" /> Up to 1.3.0, an album could only be renamed, locked or deleted from its card.

:::caution
Deleting an album is permanent and cannot be undone, but it only removes the album itself. The photos it contained stay in your library.
:::

---

## Merging and deleting albums in bulk {#merging-and-deleting-albums-in-bulk}

<Since version="1.8.0" /> On **My albums**, every album card has a checkbox in its bottom-right corner. Tick albums to show the selection bar. With two or more ticked, choose **Merge...** and pick the **Album to keep** among them: the photos and shared members of the other ticked albums move into it, and those albums are deleted, all in one step. Photos already in the album you keep are not added twice. A locked album cannot be the one you keep, but a locked album can be merged into another.

- A member of a merged album joins the album you keep with their role there. Someone who can add photos to a merged album can add photos to the album you keep too; if they could only view it before, the photos they had left in it are taken out first, as when you change their role yourself.
- Photos a member added only come along while that member can still add photos to the merged album. Photos that stayed behind after a member's role was changed are left out.
- Comments and likes on the photos of a merged album, and its public link, go with it.

To delete several albums, tick them and choose **Delete** in the selection bar. A confirmation dialog lists how many albums will be deleted. The photos and videos in them stay in your library.

Only your own albums can be selected, merged or deleted in bulk.

---

## Grouping albums into collections {#grouping-albums-into-collections}

A collection is a label for albums, such as "Travel", "Family" or "2000s". An album can be in any number of collections, so a family trip from 2004 can be in "Travel", "Family" and "2000s" at once. Collections only group albums: an album stays an album, and deleting a collection never deletes its albums or photos.

### Filtering My Albums {#filtering-my-albums}

Once you have a collection, **My albums** shows a row of chips under its header: **All**, one chip per collection with the number of albums in it, and **Not in a collection**. Click a chip to show only those albums; the header then says how many albums are in it. The chosen collection stays in the page address, so going **Back** from an album returns to the same filtered list.

### Putting an album into collections {#putting-an-album-into-collections}

1. Open the album card's **⋮** menu on **My albums**, or the **⋮** (**Album actions**) at the right of the album's own header.
2. Choose **Collections…**.
3. Tick the collections the album belongs in, and untick the ones it does not. Each tick is saved right away. <Since version="1.8.0" /> If a save does not answer within 30 seconds, LibrePhotos says so and reads the album again; a tick you make meanwhile stays.
4. To make a new collection, type its name in **New collection** and click **Add**: it is created and the album is put in it.
5. Click **Done**.

<Since version="1.8.0" /> Quick ticks are saved one after the other, so the album ends up in exactly the collections that are ticked. If a save fails, the list goes back to what is saved, including ticks made while it was being saved; tick them again. The **Groups…** list of a person works the same way. Up to 1.7.0 two quick ticks could leave a box ticked that was never saved, and a box ticked while **Add** created a collection could be unticked again.

### Renaming and deleting collections {#renaming-and-deleting-collections}

Open the **⋮** at the end of the chip row and choose **Manage collections…** (while you have no collection yet, click **New collection** on **My albums** instead). The dialog lists your collections with their album counts:

- the pencil button renames a collection;
- the bin button deletes it, after you confirm. Its albums stay in **My albums**;
- **New collection** at the bottom adds one.

Collection names are unique per user, ignoring upper and lower case: you cannot have both "Travel" and "travel".

:::note
Collections are private. When you share an album, the people you share it with see the album but not your collections, and they cannot put your album into collections of their own.
:::

<Since version="1.4.0" /> Up to 1.3.0, albums could not be grouped.

---

## Sharing Albums {#sharing-albums}

User Albums can be shared with other users on your LibrePhotos instance, or publicly via a link. For full details on all sharing features, see the [Sharing guide](./sharing.md).

1. Navigate to the User Album you want to share
2. Click the **three-dot menu** (⋮) at the right of the album's header and choose **Sharing** (or, while selecting photos, in the selection bar's ⋮, **Sharing** under "Album actions")
3. Search for and select the users you want to share with

---

## Public Sharing via Link {#public-sharing-via-link}

You can share albums publicly with anyone via a unique link, without requiring them to have an account on your LibrePhotos instance:

1. Navigate to the User Album you want to share publicly
2. Click the **three-dot menu** (⋮) at the right of the album's header and choose **"Sharing"**
3. In the dialog, toggle **"Public sharing"** on — a unique URL slug is generated automatically that you can share with anyone
4. Click **"Show settings"** to customize the slug (3–64 characters), set an expiration (7, 30 or 90 days, or never), and control what information visitors can see:
   - Location data
   - Camera information
   - Timestamps
   - Captions
   - Recognized faces

Turning **"Public sharing"** off asks first, because it revokes the link for good: the old address never works again, and turning sharing back on creates a new one. Anyone you gave the old link to needs the new one.

Once an album is public, it appears under **Sharing → Public links**, where you can copy the link, open it, or reopen the sharing dialog to change its settings. Albums that are not yet public are not listed there.

Default privacy settings for new public links can be configured in **Settings → Sharing → Advanced → What your public links show**.

Public albums are accessible at `/public/s/{slug}` and include a lightbox viewer with the same navigation experience as the main app.

---

## Tagging photos {#tagging-photos}

Tags are yours to type: a place name, a project, "to print", whatever you sort by. A photo can carry any number of them.

### Tagging a selection {#tagging-a-selection}

Anywhere you can select photos — the timeline, a search result, a person, place, thing or user album, or a folder — you can tag the whole selection at once:

1. Select the photos and videos you want to tag.
2. Press **`t`**, or open the **+** menu (**Add to album or tags**) in the selection bar and click **Tags**.
3. Type the tags, separating several with a comma. Suggestions narrow as you type — tags that *begin* with what you typed come first, so a letter or two is usually enough — and anything new is created for you.
4. Click **Add tags** (or press Enter on an empty box).

Every tag in the box is applied to every photo in the selection. Tagging is additive — it never removes a tag a photo already has.

**Select all** works too: with the whole view selected, the tags apply to everything the current view holds, whatever its filters (including the Photos / Videos selector), minus any photo you unchecked. That is one request for the whole library rather than one per photo, so it stays quick on a large one.

:::note
`t` is used instead of Ctrl+T because browsers reserve Ctrl+T for opening a new tab and a web page cannot intercept it.
:::

### Tagging one photo {#tagging-one-photo}

Open a photo and use the **Tags** section of the [sidebar](./viewing-photos.md) — the pencil button opens the same comma-separated editor, and here it both adds and removes: whatever you leave in the box is what the photo ends up with. Click a tag badge to jump to that tag's album. A tag that came from the file's keywords carries a small file icon there; see [Tags](./viewing-photos.md#tags).

### Renaming, merging and deleting tags {#renaming-merging-and-deleting-tags}

On the Albums page, click the **Tags** card under **Collections**. The three-dot menu on any tag offers:

- **Rename** — the tag keeps its photos.
- **Merge** — pick another tag to fold into this one; its photos move over and it is deleted.
- **Delete** — removes the tag. Your photos are untouched.

<Since version="1.8.0" /> A tag edit that runs while someone else edits the same tags waits for it: a photo added to a tag while it is merged ends up in the tag you merge into, or the add fails because that tag is gone; a rename while photos are added keeps the tag's photo count; and renaming a tag that was just merged away fails instead of bringing it back empty. Up to 1.7.0 two tags merged into each other at the same time could both disappear, and a photo added during a merge could lose its tag.

<Since version="1.4.0" /> With [Write edits to files](./settings/index.md#metadata-options) on, tags are written to the files as keywords, so a rename, merge or delete also changes the keyword in the files of every photo carrying the tag, in the background. Tagging a selection or one photo writes the same way.

:::note
Tags are per user: two accounts can each have a tag called `holiday` without seeing each other's.
:::

A tag outlives its photos. Trashing, hiding or deleting the last photo that carried a tag leaves the tag in place: it stays in the Tags list with a placeholder tile so you can still rename or delete it, and its own page tells you it is empty. That is deliberate — you may well want to create a tag before anything carries it, and deleting photos should never silently delete tags.

:::caution
A tag you add in LibrePhotos is written back into the image file only when [Write edits to files](./settings/index.md#metadata-options) is on. Otherwise it lives only in the LibrePhotos database. A tag that *came* from a file's keywords stays in that file.
:::

### Finding more photos for a tag (smart tags) {#smart-tags}

<Since version="1.9.0" /> A tag can learn what its photos have in common and find more of them: a species of bird, your old flat, the climbing gym. This works for anything you can show with a few photos, in any language, because you name the tag yourself; it does not need a word that OpenCLIP knows.

1. Tag a few photos that clearly show what you mean. One is enough to start; five or more work much better.
2. Open the tag (Albums page, **Tags** card) and click **Find more** in its header (the sparkle icon on a phone).
3. LibrePhotos opens the photo that looks most like the tag's photos, full size, and asks **Does this belong?** Click **Belongs** (or press **c**) or **Not this** (**x**): your answer is saved at once and the next photo opens. Use the arrows to skip one. A round is up to 30 photos; close the viewer to stop early.
4. Photos that belong join the tag. At the end of the round, **Another round** shows new suggestions that learn from all your answers, so repeat a few rounds: each one gets better.

From five photos in the tag, LibrePhotos trains a small classifier for the tag and shows how sure it is next to the question. At the end of a round you can then switch on **Add matching photos automatically**: the tag adds every photo it is sure enough about, now and after every scan, so new photos of your kingfisher are tagged without you. The switch turns on once you have answered a round of suggestions and marked at least one with ✗: your ✗ on look-alikes, such as other birds, is what teaches the tag the difference. **Strict**, **Balanced** and **Loose** set how sure it has to be. It adds only the photos it is sure about: in tests on a real library, a handful per tag, nine in ten of them right, while two or three rounds of **Find more** found most of the rest. **Loose** also adds near misses. A photo you marked as not matching, or took out of the tag yourself, is never added again; a photo you added yourself is never taken away. Photos the tag added on its own are left out of what it learns from, and making it stricter later takes the ones that no longer qualify out again.

Smart tags learn from the image embeddings LibrePhotos already stores for search, so they need no extra download and train in a moment, on your server; nothing leaves it. They need [semantic search](./search.md) to have embedded your photos, and work as well as the search model can tell your photos apart: very similar subjects (two birds of prey of the same size and colour) need more examples, and a few rounds of answers.

<Since version="1.9.0" /> For animals and plants, an admin can add the [nature pack](./feature-toggles.md#nature-pack): a second model that tells species apart, such as a hawk from a buzzard. A tag of animal or plant photos then uses it on its own.

A smart tag is an ordinary tag everywhere else: in search, the Tags list and, with [Write edits to files](./settings/index.md#metadata-options) on, as a keyword in the files of the photos you added. Photos it added on its own are not written to files: a guess in a file would come back as a tag you set yourself after the next scan.

---

## Removing Photos from Albums {#removing-photos-from-albums}

To remove photos from a User Album:

1. Navigate to the User Album
2. Select the photos you want to remove
3. Click the **three-dot menu** (⋮)
4. Under **Album actions**, click **"Remove photos"**

:::caution
This only removes the photos from the album. The original photos remain in your library.
:::

## Locking user albums {#locking-user-albums-since-130}

<Since version="1.3.0" />

In the user album list, open an album’s three-dot menu and choose **Lock album**; on the album's own page, the same item is in the **⋮** at the right of its header. A lock icon marks locked albums in the list, and a grey **Locked** badge follows the title on the album's page. Choose **Unlock album** from the same menus to allow changes again.

Locking prevents adding photos to the album or removing photos from it. Locked albums are disabled in the add-to-album picker, and **Remove photos** is disabled in a locked album’s selection menu, saying that the album is locked and has to be unlocked first. The lock protects which photos are in the album, not the photos themselves: you can still favorite, hide, share, tag or delete them, rename the album, change its cover, and manage album sharing.

The API enforces the album membership lock. This does not protect the underlying photos from changes made elsewhere in your library or prevent deleting the album itself.
