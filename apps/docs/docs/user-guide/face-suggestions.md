---
title: "Checking face suggestions"
description: "Find more photos of the people you named, and say which of the suggested names are right."
---

If you click **Find more photos of these people** in the Faces page's toolbar (**Find more photos** on a phone), or the **Find** button on the [Library page](./library.md) (**Account menu > Library**, under **Faces & People**), the system groups the faces that look alike and suggests a name for each face that looks like a person you named. A group nobody knows becomes an unnamed person, and you can give it a name.

<Since version="1.5.0" /> After uploads you do not have to: once at least 20 new faces (and 2% of all your faces) came in, LibrePhotos clusters and trains by itself, half an hour after your last upload, at most once an hour and not within 15 minutes of you labelling a face (see [Find similar faces](./job-system.md#find-similar-faces)). Your names and labels stay as they are.

<Since version="1.5.0" /> Clustering only replaces its own groups ("Unnamed person 1" and the like). A person you named stays, even with no faces left: one you created by hand, or one whose faces you all moved to someone else, keeps its name and [birth date](./albums.md#birth-date-and-age). To get rid of such a person, delete them from their page.

The Faces page has four tabs: **Suggestions** (the matches training produced), **Not recognised yet** (faces that were not matched, or that you rejected), **Named** (faces you have already named) and **Deleted** (faces you deleted, so you can [restore them](face-recognition.md#restore-deleted-faces)). To see the recommendations, go to the **Suggestions** tab. There you can see, for each face, the confidence of the match. By default the Faces page only shows matches it is at least 70% confident about. To lower this threshold and surface weaker recommendations, open **Filter** in the toolbar and change **How sure a suggestion must be** (it applies to both the Suggestions and Not recognised yet tabs). The same panel switches under **Show** between **Everyone**, which also shows groups of faces that look alike and have no name yet, and **People you named**.

<Since version="1.5.0" /> A person with a [birth date](./albums.md#birth-date-and-age) is never suggested for a face on a photo taken more than a day before it: training suggests the next most likely person instead, or nobody. Photos without a date are not filtered, and you can still label any face by hand. Train again after setting a birth date to update the suggestions.

Each tab shows how many faces it holds. Hover over a tab to see how many people those faces belong to. The numbers follow the **Sort** and **Filter** settings, so they always match the faces on screen.

<Since version="1.5.0" /> The Faces page leaves out the faces of photos the photo lists leave out: photos in the [trash](./trash.md), hidden photos and [missing photos](./missing-photos.md). They are not counted in the tabs either, and training does not use them. Restoring a photo from the trash brings its faces back.

## Answer many faces at once {#answer-many-faces-at-once}

<Since version="1.8.0" /> On the Suggestions tab, a person who has a name shows **Select all _N_** and **Confirm all _N_** next to the name. Both take every face of the group, also the ones further down that are not loaded yet: **Select all _N_** selects all of them, and **Confirm all _N_** confirms all of them as that person. Above 100 faces Confirm all asks first. While the faces load, a spinner shows next to the check box, or on the green button. A second click on the green button does nothing. A second click on the check box stops Select all, and so does any change to the selection before the faces arrive. A face that is already on its way, or that you answered while the faces loaded, is left out, so no face is answered twice. On a phone, or in a folded group, the buttons are smaller: a check box and a green button with the number.

Click a face to select it. To select every face from the last one you clicked up to another one, hold **Shift** and click the other face. A screen reader reads this hint with each face. While faces are selected, they get a blue tick and the toolbar shows labelled buttons:

- **_N_ selected** with a cross clears the selection.
- **Confirm _N_** (green) confirms each selected face as the person of its own group. With faces of several people selected, the button's tooltip says who gets which faces, for example "5 as Anna, 1 as Peter", and each person gets their faces in one request. A selected face whose group has no name (such as "Unnamed person 1" or "Not recognised yet") is not confirmed as anybody: it stays selected, and the toolbar says how many such faces there are.
- **Not this person** sends the selected faces to "Not recognised yet". It is not there on the Not recognised yet tab, where the faces already are.
- **Say who this is…** opens **Who is this?** for the selected faces.
- **Delete** deletes them after you confirm.

With one face selected, the buttons ask about that face: **Confirm as _name_**, **Not _name_**, and **Show photo**.

On a phone or a narrow window, the selection buttons sit in a bar at the bottom of the screen, big enough for a thumb, and the bar also lists whose faces **Confirm** confirms.

## Names from others {#names-from-others}

<Since version="1.10.0" /> When another user [shares their names](./sharing.md#sharing-names) with you, the **Suggestions** tab starts with the people they know in your photos. A card asks, for example, **Gerda?**, with how many of your faces it is about and who the name comes from. New names of theirs and new photos of yours show up here by themselves within a minute or two.

- **Yes** names all faces of the card. They then belong to your own person Gerda, like any face you named yourself.
- **No** means these faces are not Gerda. She is not suggested for them again, also after the next **Find more photos of these people**.
- Click the name to write another one first, for example *Grandma* instead of *Gerda*.
- To answer for single faces, use their ✓ and ✕, or select them, as with [other suggestions](#act-on-one-face).

**Undo** in the message takes an answer back; the card is then as it was before, with the name it asked about.

If you already have someone with that name, LibrePhotos shows both faces and asks first: **Same person** adds the faces to your person, **Someone else** lets you type another name.

Your own suggestions go first: a face that looks enough like a person you named yourself is suggested as that person. To get no more names from someone, open **Sharing** and click **Stop** next to **Names from Anna**.

<Since version="1.10.0" /> The [phone app](./mobile/librephotos-mobile.md#people-and-faces) shows the same cards first under **Suggested**.

## Browse people {#browse-people}

<Since version="1.4.0" />

Each group starts with a row that shows the person's face, their name and how many faces they have. The face is the cover from the **People** page; a cluster such as "Unnamed person 1" shows a plain person icon, since it is nobody yet. Click the arrow next to the face to collapse the person: they shrink to a single tile with their face, name and face count, and collapsed people sit side by side. **Collapse all groups** in the toolbar's **⋯** (**More actions**) collapses every group at once, which turns the tab into a grid of people. A collapsed person loads none of their faces apart from the cover, so a large library opens faster this way. Click a tile to open that person's faces again. The Faces page remembers which people you collapsed, per tab.

<Since version="1.8.0" /> Every group sits on a card of its own, so it is clear which faces belong to whom. Every card starts with the same name row: the face (or the person icon), the name over the face count, and the buttons on the right. A group whose faces fit on one line, and a folded group, is a card only as wide as its faces, and these cards sit side by side in rows; when a row only lacks a little to reach the right edge, its cards share out the rest, so the rows end evenly. A group with more faces than one line holds spreads over the full width. On a phone every row of cards reaches the right edge.

<Since version="1.8.0" /> While you scroll through a long group, its name row stays at the top of the list, with **Select all**, **Confirm all** and **⋮**, until the end of the group pushes it away.

The **Sort** button in the toolbar (an icon on a phone) sets two orders. Under **Sort by**, **Surest first** or **Oldest first** sorts the faces inside each group. Under **Order people**, **A–Z** sorts the people by name and **Most faces** puts the people with the most faces first. "Not recognised yet" always comes last. The letter scrubber on the right is only shown in **A–Z** order. <Since version="1.8.0" /> It shows a name only while you point at it or drag it; while you just scroll, the name row at the top of the list says whose faces you are looking at.

<Since version="1.8.0" /> **Newest first** sorts the faces by the date of their photo with the newest photo first, so faces from the latest photos can be named before old ones ([#3000](https://github.com/LibrePhotos/librephotos/issues/3000)). Photos without a date come last.

<Since version="1.5.0" /> The third order, **Similar faces together**, puts groups whose faces look alike next to each other. It starts with the group with the most faces and then always takes the group that looks most like the last one, so the clusters of one person ("Unnamed person 14", "Unnamed person 87") usually end up in a row on the **Suggestions** tab, often right after that person's name if they are already named. Label them in one pass, or select several groups' faces at once. Groups without a cluster (for example faces that only training suggested) come after the others, by name. A library with more than 3,000 groups keeps name order in this view.

<Since version="1.9.0" /> When two of those groups, or two people you named, are one person, [Suggested merges](./albums.md#suggested-merges) on the **People** page lists such pairs of people with their faces side by side, so you can merge them, or say that they are not the same person, in one place.

<Since version="1.4.0" /> To label one circle of people at a time, open **Filter** and pick a group under **Groups** (it says **All people** until you pick one): the **Named** and **Suggestions** tabs then only show the people in that [group](./albums.md#groups-of-people), and the tab counts follow. **Manage groups…** under it renames, deletes and adds groups. The **Not recognised yet** tab has no people, so the field is hidden there.

## Act on one face {#act-on-one-face}

<Since version="1.8.0" /> You can review faces one at a time, without selecting them first. Point at a face, or move to it with the **Tab** key, and its buttons appear:

- **✓** (bottom right, the green one) is **Confirm as _name_**: it confirms the face as the person of its group, in one click. It is only there on the Suggestions tab, in the groups of people that have a name: a cluster such as "Unnamed person 1" names nobody, so there is nothing to confirm.
- **✕** (bottom right, next to the ✓, red when you point at it) is **Not _name_**: it sends a wrongly matched face back to "Not recognised yet". In a cluster it reads **Move to "Not recognised yet"**, and on the Named tab it takes a name back.
- The magnifier (top right) is **Show photo**: it opens the photo with this face boxed, see [Check a face on its photo](#check-a-face-on-its-photo).
- **⋮** (top left) opens the face's menu with **Say who this is…**, **Show photo** and **Delete face**. A right click on the face opens it too.

The face you point at gets a blue ring, and the top and bottom edges darken a little so the buttons stand out; the face itself is not dimmed. The ✓ and ✕ are a little bigger than the magnifier and ⋮, since you use them most. After a short pause a tooltip below the face shows how sure the suggestion is and the photo's date, on one line, for example "89% sure · Mar 4, 2019" (only near the bottom of the window does it open above the face), so it never covers the group's name.

On the Not recognised yet tab, the tag button (**Say who this is…**) is shown in the bottom-right corner when you point at a face or move to it with the **Tab** key, and always on a touch screen. On the Deleted tab a face has **Restore face** and the magnifier. While faces are selected, a face keeps only the magnifier: the toolbar buttons act on the selection. A video's time stays in the bottom-left corner while the buttons are shown; where the time would touch them, as next to the ✓ and ✕ of a suggestion, it then shows only its **▶**.

On a phone or tablet there is no pointing, so the small buttons are not drawn: tap a face to select it, and the bar at the bottom of the screen asks about it (**Confirm as _name_**, **Not _name_**, **Show photo**), with buttons big enough for a thumb. A tap that scrolls the page selects nothing.

### Keys on a face {#keys-on-a-face}

<Since version="1.8.0" /> While a face has the keyboard focus:

| Key | What it does |
| --- | --- |
| `C` | Confirm as the suggested person |
| `X` | Not this person |
| `Space` | Select or unselect the face (`Shift+Space` selects up to it) |
| `P` or `Enter` | Show photo |
| Arrow keys | Go to the next face in that direction |

If the face is part of a selection, `C` and `X` answer for the whole selection. After an answer, the face is dimmed until the server has it, and `C` and `X` do nothing on it in the meantime; then the focus moves on to the next face. The selection buttons also leave out a face that is still dimmed. The keys do nothing while you type in a field, and the list of shortcuts (`?`) shows them too.

### Check a face on its photo {#check-a-face-on-its-photo}

<Since version="1.8.0" /> **Show photo** opens the photo viewer on that face. The rest of the photo is dimmed and the face has a coloured ring, so you can tell which face the question is about, also on a photo with several people; the ring follows the photo when you zoom in. The title at the top says which group the face is in and where, for example "Anna · 3 of 17" (a group without a name is called as on the page, "Unnamed person 7"). A bar at the bottom asks about exactly that face. Its first line says what it asks and where you are, for example "Is this Anna? · 3 of 17" ("Who is this?" for a face without a name, "Is this really Anna?" on the Named tab, "Give this face back to Anna?" on the Deleted tab). Under it are the face itself, with the same coloured ring as on the photo, and the buttons: **Confirm as _name_** and **Not _name_** on the Suggestions tab, **Not _name_** on the Named tab, **Say who this is…** on every tab but Deleted, and **Restore face** on the Deleted tab. `C` and `X` answer too.

After **Confirm as _name_**, **Not _name_** or **Restore face** the viewer stays open and shows the next face: the next one of the same group, then the first face of the next group. It passes over faces that are still loading and faces you already answered, and after the last face of the list it goes back to the nearest one before. When no face is left to answer, the viewer closes and the focus is on the next face of the page; when you close it yourself, the focus is on the face it showed last. **Say who this is…** closes the viewer and opens the naming dialog. The message with **Undo** shows over the viewer.

A face found in a later frame of a video opens with the video paused on the second the face was found, dimmed around the face like a photo. Press play and the ring fades out once the video has moved on a second; it comes back when you go back to that moment. A face on a video's first frame is marked during the video's first second.

The arrow keys and the thumbnails go from face to face of the list, not from photo to photo, so a photo with two faces in the list is shown twice, each time with its own face boxed. A face that someone answered in the meantime, or that left the list, says **This face is answered already.** instead of offering answers. Opening the viewer from a selection answers only the face shown and leaves the rest of the selection as it is.

The box is drawn on photos. A video shows the bar without a box, because the face may be in a later frame; deleted faces have no box either. On a phone, the bar is hidden while the details panel covers the photo.

### "Not _name_" is remembered {#not-name-is-remembered}

<Since version="1.5.0" /> When you send a face back with **Not _name_** (or **Not this person** in the toolbar, or [**Remove from this person**](./albums.md) on a person's photos), LibrePhotos remembers that the face is not that person. **Find more photos of these people** never suggests them for that face again; it may suggest someone else, or leave the face in "Not recognised yet". The message after **Not _name_** says so, for example "Anna won't be suggested for this face again". To take it back, click **Undo** in that message, or label the face as that person yourself. When you [merge](./albums.md#merging-two-people) Anna into another person, the face is not suggested as the merged person either.

A face you acted on fades out and leaves the group once the list has refreshed.

<Since version="1.4.0" /> A face whose thumbnail is missing (faces from old versions, or a thumbnail that could not be saved) shows a grey person icon instead of the face. It is a face like any other: you can select it, label it, open its photo with **Show photo** to see who it is, or delete it. The next face scan (see [Re-scan faces](face-recognition.md#re-scan-faces)) cuts its thumbnail from the photo again.

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Answer many faces at once](#answer-many-faces-at-once): The group's check mark confirmed only the faces loaded so far, and the check box had no text.
- [Browse people](#browse-people): A group showed its first face as its picture.
- [Browse people](#browse-people): The faces of an open group stood in pairs, small groups had their name and count on two lines, and a group of five to ten faces always took the full width.
- [Browse people](#browse-people): The name row scrolled away with the first faces.
- [Browse people](#browse-people): The name next to the scrubber could sit over another person's faces.
- [Browse people](#browse-people): **Oldest first** was called **Date** and was the only date order.
- [Act on one face](#act-on-one-face): The tag button on the Not recognised yet tab was always shown.
- [Act on one face](#act-on-one-face): The ✓ and ⋮ buttons were always shown on a touch screen, and a long press opened the menu.
- [Act on one face](#act-on-one-face): A face had a check-person button, and **Not _name_** was in its menu.
- [Keys on a face](#keys-on-a-face): `Enter` selected the face.

**Up to 1.4.0**

- Every clustering deleted the named people that had no faces, those of every user.
- The Faces page also listed the faces of photos in the trash, of hidden and of missing photos, so the copies you moved to the trash from a duplicate group still had faces to label.
- ["Not _name_" is remembered](#not-name-is-remembered): The next training often suggested the person you had rejected again.
