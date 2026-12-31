---
title: "Sharing"
description: "Share photos, albums, people or your whole library with other users of your LibrePhotos."
sidebar_position: 6
---

LibrePhotos offers multiple ways to share your photos and albums — with other users on your instance, or publicly with anyone via a link. This page is about people who have an account on your LibrePhotos; for everyone else, see [Public links](public-links.md).

## The Sharing Page {#the-sharing-page}

The **Sharing** page (**Sharing** in the sidebar, or the **Sharing** tab at the bottom of the screen on a phone) is your central hub for all sharing activity. It provides an overview of:

- **Your library**: who you share your whole library with, and what each of them sees ([Sharing your whole library](#sharing-your-whole-library))
- **Libraries shared with you**: the libraries other users share with you. This row only shows once someone does.
- **Names**: <Since version="1.10.0" /> who gets your names for faces, and **Names from** someone who shares theirs with you ([Sharing names](#sharing-names))
- **Public photos** — Other users on your instance who have made their profile public
- **Shared with you** — Photos and albums that others have shared with you
- **You shared** — Photos and albums you have shared with others
- **Public links** — Albums and photos you've shared publicly via link. An album card shows the album's title and number of photos; a photo card says **Share link** and when you made the link, or **Public photo** and the day the photo was taken.

### Why do I not see Sharing? {#when-sharing-shows}

<Since version="1.9.0" /> With the Windows or Mac app, LibrePhotos opens only on your computer at first, so nobody could see what you share. **Sharing** and the share buttons show once one of these is true:

- LibrePhotos is [open for other devices](./other-devices.md).
- There is [another account](./managing-users.md).
- Something of yours is public, for example a link you made earlier.

Until then an open photo has **Download photo** where **Share link** is later. On a server, for example with Docker, sharing always shows.

## Sharing Albums with Users {#sharing-albums-with-users}

You can share any user album with other users on your LibrePhotos instance:

1. Navigate to the album you want to share
2. Open the **⋮** (**Album actions**) at the right of the album's header and choose **Sharing**
3. Search for users and pick a role for each: **No access**, **Can view** or **Can add photos**

You can also open the same dialog from the share action on the album's card under **Albums**, or, while selecting photos, from the selection bar's **three-dot menu** (⋮) under **Album actions**.

Shared albums show up in the recipient's sharing area: they open **Sharing**, click the **Shared with you** tile, then the **Albums** tab (the page is titled *Albums others shared*).

<Since version="1.8.0" /> Two changes of the same album at once both stay: turning **Location** off under **What members see** while another tab renames the album, shares it or adds many photos to it keeps it off, and an album you delete meanwhile stays deleted.

## Albums others can add to {#albums-others-can-add-to}

<Since version="1.5.0" />

A user you give **Can add photos** becomes a contributor: they add photos from their own library to your album, for example when you both photograph the dog. Their photos stay theirs. The album only links them, so nothing is copied or moved, and taking a photo out of the album never deletes it.

**Adding photos.** A contributor selects photos anywhere in their library, opens the **+** menu and chooses **Album**. Under **Shared with you, you can add** they pick your album. The next step says who will see the photos and what of them (see below), and **Add to** adds them. Hidden photos cannot be added, and nobody adds photos while the album is [locked](./albums.md).

**What each person can do**

| | Owner | Can add photos | Can view |
|---|---|---|---|
| See the album and its photos | ✓ | ✓ | ✓ |
| Add their own photos | ✓ | ✓ | |
| Take photos out of the album | any photo | only the photos they added | |
| Rename, set the cover, lock, delete the album | ✓ | | |
| Share it with others, change roles, public link | ✓ | | |

On the album page a contributor clicks **Select**, selects the photos they added and chooses **Remove from album**. A photo someone else added says why it cannot be removed.

**Leaving and roles.** When a contributor leaves the album, or you set them to **Can view** or **No access**, the photos they added leave the album at once. They stay in their library. The share dialog asks first and says how many photos leave.

### What members see of each photo {#what-members-see-of-each-photo}

Members always see the photos and their dates. Each of these details shows only where **both** sides allow it:

- **Location**, **Names of people**, **Camera information**, **Captions** and **Original files**.
- The album's owner sets what members may see under **What members see** in the share dialog. All are on by default, so your own photos look to members as they did before.
- A contributor sets what the others see of the photos they add: in the step before adding, or later with **What others see of my photos** in the album's **⋮**. All are off until they turn them on. The table shows the album's choice, theirs and the result.
- Names of people on the owner's photos also need [Show the names of people on photos you share](#what-the-users-you-share-with-see).

Some things are never shared through an album: the file name and folder, ratings and favourites, whether the photo is hidden or in the trash, the photo's other albums and its edit history. A photo its owner hides or moves to the trash disappears from the album for everyone else.

Without **Original files**, a member who downloads a photo, or plays a video, gets a full-size copy without the file's metadata instead of the original, as with a [shared library](#sharing-your-whole-library): the original carries everything the camera recorded, including where it was taken.

The same choices hold under **Shared with you**: the album's photos appear under its members' places only with **Location** on, under their things only with **Captions** on and under their people only with **Names of people** on, and each photo there shows only what the album allows. A photo the owner also shared with you on its own shows what that share shows.

When the photo's owner also shares their whole library with you, that share's choices decide what you see of their photos, in albums too.

### Comments and likes {#comments-and-likes}

<Since version="1.5.0" />

Everyone in a shared album, its owner included, can comment on its photos and like them. Open a photo from the album's page and open the details panel (**Show info panel**, or `i`): under **Comments** you see the comments, the heart and who liked the photo, and a box to write in. **Enter** sends, **Shift+Enter** starts a new line.

- Comments belong to the album, not the photo: the same photo in another album has its own comments, and only the people in that album see them.
- A comment is plain text, at most 1000 characters. Links and formatting are shown as typed.
- You edit and delete your own comments from their **⋮**. The album's owner can delete anyone's comment, and turn comments and likes off with **Members can comment and like** in the album's **Sharing** dialog. While they are off, the existing comments stay visible and nobody can add one.
- When a photo leaves the album, or a contributor leaves and takes their photos with them, the comments and likes on those photos are deleted. <Since version="1.8.0" /> A comment or like sent while the photo leaves is refused ("No such photo in this album"), and liking a photo twice at the same time, such as a double tap, gives one like.
- To keep one person from flooding an album, each user can post at most 30 comments or likes a minute.

### Where a contributor's photos show {#where-a-contributors-photos-show}

Only in the album itself. They are not in the album owner's timeline, search, places or downloads, not in anyone's **Shared with you** places, things and people, and never on the album's **public link**, which shows only the owner's own photos.

An album only holds photos its owner or a current contributor added. Since 1.5.0, old links in an album to other users' photos are removed when you upgrade.

## Sharing a person {#sharing-a-person}

<Since version="1.5.0" />

You can share one of your people, for example your child with the grandparents, without sharing an album or your whole library. Open the person under **People**, open the **⋮** (**Person actions**) and choose **Share…**. Turn on each user who should see the photos; they can only look.

Face recognition can be wrong, and a wrong match would hand someone a photo that has nothing to do with the person. So the people you share with see a photo only when **both** of these are true:

- **You labelled a face on it** with the person. A face that face recognition only suggested, or a face group such as *Unnamed person 12*, never counts. Only people you named can be shared.
- **You approved it for sharing.** The photos you labelled before you first share the person are approved at once: that is what you chose to share. Photos you label afterwards wait, also when you turn a user off and on again. The person's page then says how many wait; **Review** shows them, each ticked, and the ticked ones are shared when you confirm. An unticked photo is kept back for good.

Taking the label off, hiding or trashing a photo takes it away from them at once, and turning a user off in **Share…** ends their access to all of the person's photos.

They see each photo and its date. Two switches in **Share…** add more, both off by default: **Where the photos were taken** and **Names of the other people on these photos**. Camera details, captions and original files are never shared this way (a download is a copy without the file's metadata).

<Since version="1.8.0" /> When you save **Share…** for the same person in two tabs at the same moment, the list saved last is the one that counts.

The people you share with find the person under **Shared with you**, on the **People** tab, with whose person it is (*Mila, shared by Anna*).

## Sharing Photos with Users {#sharing-photos-with-users}

You can share individual photos (or a selection of photos) with other users:

1. Select one or more photos from any view
2. Click the **three-dot menu** (⋮, **Photo actions**) and choose **"Sharing"**. On a wide screen the share button in the selection bar does the same.
3. Search for users and toggle sharing on or off for each

Shared photos show up in the recipient's sharing area, grouped by the person who shared them: they open **Sharing**, click the **Shared with you** tile, then the **Photos** tab (the page is titled *Photos others shared*).

<Since version="1.8.0" /> When you share and unshare the same photos with someone at almost the same time, for example with two quick clicks or from two tabs, the last change wins on their phone too. Sharing with a user that no longer exists is refused ("No such user").

## Sharing your whole library {#sharing-your-whole-library}

<Since version="1.5.0" />

You can share your whole library with another user, read-only. They see your photos and videos as you add them, without you sharing albums or photos one by one. Nothing moves and nothing is copied: the photos, their people, albums and edits stay yours, and you can stop at any time.

### Starting a share {#starting-a-share}

1. Open **Sharing**. The **Your library** section is at the top.
2. Click **Share my library**.
3. Under **With**, pick the user.
4. Under **What they see**, turn on what you want them to see. Every switch starts off.
5. Click **Share with Ben** (with their name).

### What they see {#what-they-see}

| | They see it |
|---|---|
| Photos and videos, and their dates | Always |
| **Location**: GPS position, place names, the map and Places | Only with the switch on |
| **People names**: the face boxes and names of the people you named | Only with the switch on. Faces you have not named and face groups such as *Unnamed person 12* are never shown |
| **Camera information**: make, model, lens and exposure | Only with the switch on |
| **Captions and descriptions**: your descriptions, generated captions and text found in photos | Only with the switch on. A generated caption can name the person and the place, so it also needs **Location** and **People names** |
| **Download original files** | Only with the switch on. Off, a download is a full-size copy without the file's metadata |
| <Since version="1.5.0" /> The photo's [copyright, creator and license](./rights.md) | Always, also without a license |
| Hidden photos, the trash, albums, tags, favourites and ratings, edit history, file names and folders | Never |

:::caution
An original file keeps its GPS position, camera serial number and keywords inside it, whatever the **Location** switch says. Turn on **Download original files** only for someone you would also show where your photos were taken. With it off, downloads and videos are copies without that metadata; thumbnails never carry it.
:::

**Search follows the same rules.** With **Location** off, searching a place name does not find your photos for them; with **People names** off, searching a person's name does not either, and the same goes for captions and cameras. Searching for what is in a photo, such as *beach* or *dog*, works, because they see the photo.

<Since version="1.7.0" /> With [semantic search](./search.md#semantic-search) on, their search also finds your photos by meaning, whatever the switches: *sunset at the beach* finds a photo that looks like one, as it finds theirs, because the match comes from the picture itself and not from its place, people, captions or camera. Your photos and theirs are ranked together, best match first. Only the photos the share shows can match, never a hidden or trashed one, and a search that uses a [search filter](./search.md#search-filters) leaves your photos out, as it does for words.

They can open, search and download your photos. They cannot edit, delete, favourite, rate or hide them, add them to their albums, or change their people.

The switches also apply to the photos and albums you share with that user one by one: once you share your library with someone, its switches decide what they see of every photo of yours.

### Changing or stopping a share {#changing-or-stopping-a-share}

Every person you share your library with is listed under **Your library**, with a line that says what they see (for example *No location*, *People*, *Copies only*) and whether they show your photos in their timeline. Click **What Ben sees** (with their name) to:

- turn a switch on or off. It is saved at once.
- **Preview a photo as Ben**: your newest photo, with what you see next to what they see.
- **Stop sharing**. They lose access at once, including photo links they already opened. Photos and albums you shared with them one by one stay shared.

<Since version="1.8.0" /> When you stop sharing your library with the last person, the copies without metadata LibrePhotos made for them are deleted by a background job, also when two shares end at once, the server restarts right after, or someone was still downloading a copy.

<Since version="1.8.0" /> The copy follows the photo: after its file was replaced and scanned, or you chose another of its files as the main file, people get a copy of that picture.

<Since version="1.8.0" /> When you replace a photo's or video's file on the server, their next download after the scan that reads it is a copy of the new file.

<Since version="1.8.0" /> After you rotate a photo and the rotation is written into its file, people get a turned copy, also when the server could not delete the copy before (on Windows, while someone was downloading it). Copies the server could not delete are removed by the daily cleanup. When the server may not write to its media folder, a download without original files answers "not found" instead of a server error.

### A library shared with you {#a-library-shared-with-you}

When someone shares their library with you, **Sharing** shows it under **Libraries shared with you**. Click it to open the library, read-only, as a timeline of its days. The page says what the owner shares; a day shows no place when they do not share locations.

Turn on **Show in my timeline** to see their photos between yours on the **Photos** page, in your search and in their day groups. Their photos carry a small avatar in the corner, and the title says whose photos it includes. It is off when a share starts, and only you can turn it on or off. Archived photos stay out of your timeline, as in theirs, but are in their library page.

The details panel of their photo says whose photo it is and, for each field they do not share, that they don't share it with you. The photo's own controls are not there: it is read-only.

To leave a library, open it, click the **⋮** at the right of its title and choose **Leave Anna's library** (with the owner's name). LibrePhotos asks first. The owner can share it with you again.

<Since version="1.8.0" /> A page, a search or a photo's details from a shared library shows the photos as the share stood when it started loading. When you leave, or the owner stops sharing or turns a switch on, while one loads, it still shows the photos as the share was then, never with more than it allowed, and a motion photo's video still needs **Download original files**.

## Sharing names {#sharing-names}

<Since version="1.10.0" />

At a family party, often only one person knows who the distant relative is. Share your names, and LibrePhotos suggests them for the same faces in someone else's photos. They answer **Yes** or **No**; nothing gets a name without their yes.

1. Open **Sharing** and click **Share names** in the **Names** row.
2. Choose who gets your names under **With**.
3. Under **Whose names**, choose **Everyone**, or **Groups** and the [groups of people](./albums.md#groups-of-people) to share. **New group** makes one right there; an empty group cannot be chosen.
4. Click **Share with Ben** (with their name).

If you have not named anyone yet, the dialog leads to your faces with **Name people** instead.

The suggestions show up within a minute or two on their **Faces** page, and a dot on **Sharing** tells them so until they looked. **Review** next to **Names from Anna** opens the faces that wait for an answer, see [Names from others](./face-suggestions.md#names-from-others). Names you give later, and photos they add, follow by themselves as quickly. A new name brings the dot back. It goes one way: to get their names too, they share theirs with you.

### What they can learn {#what-they-can-learn}

- **That you named this person, and as what.** When someone in their photos looks like a person you named, they see your name for that person and that it comes from you. *Grandma's nurse* is shown as you wrote it. To keep someone out, share only groups they are not in.
- **Nothing else.** They do not see your photos, your faces, how many photos you have of someone, or a list of your names. A name without a matching face in their photos never shows.

People you [hid](./albums.md#hiding-people) and groups such as *Unnamed person 12* are never shared. A person counts once you named at least three of their faces.

### Changing or stopping {#changing-or-stopping-names}

Click **Change** next to a person in the **Names** row to pick other groups, or **Stop sharing**, which asks first. Both work at once. The person who gets the names can end it too, with **Stop** next to **Names from Anna**.

Suggestions that have no answer yet disappear. **Names they said yes to stay**: those are now their own names on their own photos, and you cannot take them back.

## What the users you share with see {#what-the-users-you-share-with-see}

<Since version="1.5.0" />

When you share an album or a photo with another user, they see each shared photo with its date, its place and its things (what the photo shows, such as *beach* or *tram*). They find the shared photos under the places and things in their [Shared with you](#shared-with-me) area, counted from the photos you shared with them only: your other photos of the same place never show, not even in a count.

The people on a photo are different, because a name is personal. The users you share with see people only if you allow it:

- Open **Settings** and, under **Sharing**, turn on **Show the names of people on photos you share**. It is off by default.
- Even then, they only see the people you named. Faces you have not named, face groups such as *Unnamed person 12* and the suggestions face recognition makes are never shown to them.
- The setting applies to everything you share with other users, albums and single photos alike.

The sharing dialogs say the same in one sentence under the list of users.

When you also [share your whole library](#sharing-your-whole-library) with someone, its **People names** switch decides for them instead of this setting.

Public links do not use this setting: what a visitor of a public album or photo link sees is set by the [Photo details](public-links.md#photo-details) of the link, and **Share detected faces** there also shows only the people you named.

## Edited photos {#edited-photos}

<Since version="1.7.0" />

When you share a photo you [edited](./editing-photos.md), everyone you share it with sees and downloads the edited picture, never your original file: users you share it or an album with, album members, people you share your library with and visitors of a public link. This holds even with **Original files** or **Download original files** on, and while the full-size edited picture is still being made. See [Downloads and sharing](./editing-photos.md#downloads-and-sharing).

## Managing Your Shared Content {#managing-your-shared-content}

### Shared By Me {#shared-by-me}

Open **Sharing** and click the **You shared** tile (the pages are titled *Photos you shared* and *Albums you shared*) to see:

- **Photos tab** — All photos you've shared, grouped by recipient
- **Albums tab** — All albums you've shared, grouped by recipient

### Shared With Me {#shared-with-me}

Open **Sharing** and click the **Shared with you** tile (the pages are titled *Photos others shared* and *Albums others shared*) to see:

- **Photos tab** — Photos others have shared with you, grouped by sender
- **Albums tab** — Albums others have shared with you, grouped by sender
- **Places tab**: the places of the photos shared with you, directly or in an album. A place several people shared photos of is one tile, so *Lisbon* holds everyone's Lisbon photos. Its count only covers the photos shared with you.
- **Things tab**: the things the shared photos show, the same way.
- **People tab**: the people their owners named on the photos shared with you, each with whose person it is (*Mom, shared by Alice*). Two people's *Mom* stay two tiles. You only see someone's people if they [allow it](#what-the-users-you-share-with-see).

Click a place, thing or person to see the photos shared with you under it, grouped by sender. When nothing is shared with you under it any more, the page says so.

In the details panel of a photo someone shared with you directly, you see its people (if the owner shares their names), its things and who shared it. You cannot change them; that is for the owner.

### Leaving an album shared with you {#leaving-an-album-shared-with-you}

<Since version="1.4.0" /> An album someone shared with you stays in your list until you leave it. Open the **⋮** on the album's cover under **Albums others shared**, or the **⋮** (**Album actions**) at the right of the album page's header, and choose **Leave album**. LibrePhotos asks first; after you confirm, the album and its photos are no longer shown to you under Sharing, and on the mobile app it disappears at the next sync.

Only you leave: the owner keeps the album, it stays shared with everyone else, and the owner no longer sees you under **Albums you shared** for it. They can share it with you again at any time. You cannot leave an album you own; delete it or stop sharing it instead.

<Since version="1.5.0" /> If you could add photos, the photos you added leave the album with you. They stay in your library.

## Sharing photos in a family {#sharing-photos-in-a-family}

LibrePhotos has no shared library yet, where several people own the same photos together ([#395](https://github.com/LibrePhotos/librephotos/issues/395)). Every photo belongs to exactly one user, with its own faces, albums, ratings and edits. That is why two users cannot scan the same folder: LibrePhotos refuses a scan directory that overlaps another user's (see [Manage multiple users](./managing-users.md)). A household can still share its photos today, in one of these setups.

### Setup 1: a family account {#setup-1-a-family-account}

Create one account for the shared family archive and give it the family folder as its scan directory. Everyone also gets a personal account for their own photos.

- The family account names the people, makes albums and shares them with each person's account.
- Everyone sees the family photos under **Shared with you**, with their places, things and, if the family account [shares names](#what-the-users-you-share-with-see), their people.
- Only the family account can edit the family photos, name people or change albums. Someone has to sign in as it to do that.

### Setup 2: everyone shares their own photos {#setup-2-everyone-shares-their-own-photos}

Each person scans their own folder and shares albums or single photos with the others.

- Each person keeps their own favourites, faces and private photos.
- Under **Shared with you**, everyone sees the others' places and things merged, and their people per owner.
- A trip both partners photographed stays in two libraries. One makes an album and gives the other **Can add photos**, so both halves end up in [one album](#albums-others-can-add-to).

### Setup 3: share your libraries with each other {#setup-3-share-your-libraries-with-each-other}

<Since version="1.5.0" />

Each person scans their own folder and [shares their whole library](#sharing-your-whole-library) with the others, choosing what they see. Everyone turns on **Show in my timeline** for the libraries they want between their own photos.

- Each person keeps their own favourites, faces, albums and hidden photos.
- New photos show up for the others without sharing anything again.
- The others can look, search and download, but not edit: for photos several people should change, use Setup 1.

### Setup 4: one shared login {#setup-4-one-shared-login}

Everyone signs in with the same account. It is the simplest setup, but nobody has favourites, ratings or private photos of their own, and everyone sees everything, including what someone meant to keep to themselves.

### Setup 5: share the people who matter {#setup-5-share-the-people-who-matter}

Each person keeps their own library and shares the people the others care about, for example the children with both grandparents ([Sharing a person](#sharing-a-person)). New photos of them reach the others once you approve them.

### What is not possible yet {#what-is-not-possible-yet}

- Owning photos together, or one library that several users scan and change: [#395](https://github.com/LibrePhotos/librephotos/issues/395). [Sharing your whole library](#sharing-your-whole-library) shares it read-only.
- Adding the people someone shared with you to your own People page: they stay under **Shared with you**. You can get their names for the faces in your own photos, though: [Sharing names](#sharing-names).

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Sharing Albums with Users](#sharing-albums-with-users): When the same album was changed twice at once, the change that finished last could turn **Location** on again or bring a deleted album back, empty.
- [Comments and likes](#comments-and-likes): A comment written while its photo was taken out of the album was kept and showed up again when the photo came back, and a double tap could answer with a server error.
- [Sharing a person](#sharing-a-person): When you saved **Share…** for the same person in two tabs at the same moment, both lists could end up added together, with someone you had just turned off still in it.
- [Sharing Photos with Users](#sharing-photos-with-users): When you shared and unshared the same photos with someone at almost the same time, a photo you unshared could stay on their phone.
- [Changing or stopping a share](#changing-or-stopping-a-share): The copies without metadata that LibrePhotos makes for the people you share with could stay on the server's disk after you stopped sharing.
- [Changing or stopping a share](#changing-or-stopping-a-share): When a photo got another main file, people kept getting a copy of the first one. Copies made before the update are made once more when someone asks for them, which can take a moment, and only while the original file can be read.
- [Changing or stopping a share](#changing-or-stopping-a-share): When you replaced a photo's or video's file on the server, people kept getting a copy of the file from before, until you stopped sharing with everyone.
- [A library shared with you](#a-library-shared-with-you): When you left a shared library while something was loading, it could still show the photos' places, map positions and ratings.

**Up to 1.6.0**

- [What they see](#what-they-see): The search of the people you share with found your photos by words only, after their own.

**Up to 1.4.0**

- [Sharing Albums with Users](#sharing-albums-with-users): Each user had an on/off switch instead of a role, and everyone you shared an album with could only view it.
- [Shared With Me](#shared-with-me): There were no Places, Things and People tabs, and the details panel of a photo shared with you showed only its date and place.

**Up to 1.3.0**

- [The Sharing Page](#the-sharing-page): Photo cards under **Public links** had no caption.
- [Leaving an album shared with you](#leaving-an-album-shared-with-you): Only the owner could take an album off your list, by unsharing it.
