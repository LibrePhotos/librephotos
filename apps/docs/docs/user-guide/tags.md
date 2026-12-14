---
title: "Tags"
description: "Put your own tags on photos, rename, merge and delete them, and let LibrePhotos find more photos for a tag."
---

Tags are yours to type: a place name, a project, "to print", whatever you sort by. A photo can carry any number of them.

## Tagging a selection {#tagging-a-selection}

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

## Tagging one photo {#tagging-one-photo}

Open a photo and use the **Tags** section of the [sidebar](./viewing-photos.md) — the pencil button opens the same comma-separated editor, and here it both adds and removes: whatever you leave in the box is what the photo ends up with. Click a tag badge to jump to that tag's album. A tag that came from the file's keywords carries a small file icon there; see [Tags](./photo-details.md#tags).

## Renaming, merging and deleting tags {#renaming-merging-and-deleting-tags}

On the Albums page, click the **Tags** card under **Collections**. The three-dot menu on any tag offers:

- **Rename** — the tag keeps its photos.
- **Merge** — pick another tag to fold into this one; its photos move over and it is deleted.
- **Delete** — removes the tag. Your photos are untouched.

<Since version="1.8.0" /> A tag edit that runs while someone else edits the same tags waits for it: a photo added to a tag while it is merged ends up in the tag you merge into, or the add fails because that tag is gone; a rename while photos are added keeps the tag's photo count; and renaming a tag that was just merged away fails instead of bringing it back empty.

<Since version="1.4.0" /> With [Write edits to files](./settings/index.md#metadata-options) on, tags are written to the files as keywords, so a rename, merge or delete also changes the keyword in the files of every photo carrying the tag, in the background. Tagging a selection or one photo writes the same way.

:::note
Tags are per user: two accounts can each have a tag called `holiday` without seeing each other's.
:::

A tag outlives its photos. Trashing, hiding or deleting the last photo that carried a tag leaves the tag in place: it stays in the Tags list with a placeholder tile so you can still rename or delete it, and its own page tells you it is empty. That is deliberate — you may well want to create a tag before anything carries it, and deleting photos should never silently delete tags.

:::caution
A tag you add in LibrePhotos is written back into the image file only when [Write edits to files](./settings/index.md#metadata-options) is on. Otherwise it lives only in the LibrePhotos database. A tag that *came* from a file's keywords stays in that file.
:::

## Finding more photos for a tag (smart tags) {#smart-tags}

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

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Renaming, merging and deleting tags](#renaming-merging-and-deleting-tags): Two tags merged into each other at the same time could both disappear, and a photo added during a merge could lose its tag.
