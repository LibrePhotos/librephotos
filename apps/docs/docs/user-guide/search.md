---
title: "Search"
description: "Find your photos using spotlight search, semantic search, and text search"
sidebar_position: 3
---

LibrePhotos offers several ways to search through your photo library, from quick keyboard-driven navigation to AI-powered semantic search.

## The search field {#the-search-field}

<Since version="1.9.0" /> Click the search field at the top of any page (**Search photos, people and places**; on a phone it just says **Search**) and start typing. A list opens under the field; on a phone it is as wide as the screen. Up to 1.8.0, a click opened the [spotlight](#spotlight-search-cmdk) instead.

- **Empty**, the list shows your last searches and things to explore in your library.
- **While you type**, it shows the people, places, things and albums that match, and **Search for "…"** on top.

Press **Enter** to search for the words, or pick a suggestion to open its page. The arrow keys move through the list, and **Esc** closes it.

Clicking next to the list never throws away what you typed: the words stay in the field until you clear them with the cross or pick a suggestion. After a search, the field shows its words, also when you go back to it with the browser's Back button.

Your last five searches are kept in this browser, separately for each user. **Clear** next to the heading removes them.

The filter icon at the right of the field finds photos without any words, see [Search Filters](#search-filters).

## Spotlight Search (Cmd+K) {#spotlight-search-cmdk}

The spotlight is a powerful command palette that gives you instant access to search, navigation, and actions — all from the keyboard.

### Opening the Spotlight {#opening-the-spotlight}

Press any of these keyboard shortcuts to open the spotlight:

| Shortcut | Platform |
|----------|----------|
| `Ctrl + K` | Windows / Linux |
| `Cmd + K` | macOS |
| `Ctrl + P` | Windows / Linux |
| `Cmd + P` | macOS |
| `/` | Any platform |

:::note
`Ctrl + P` / `Cmd + P` opens the spotlight rather than the browser's print dialog. Use the browser menu if you need to print the page.
:::

<Since version="1.9.0" /> Closing the spotlight keeps what you typed, so it is still there the next time. Choosing something clears it.

### What You Can Do {#what-you-can-do}

The spotlight provides three types of actions:

#### Search {#search}

Start typing to search across your entire library:

- **People** — Search by person name
- **Places** — Search by location name
- **Things** — Search by detected objects or scene types
- **User albums** — Search your album names
- **Free text** — Search photo captions and metadata

Select "Search for [your query]" to perform a full search and see all matching results.

#### Navigation {#navigation}

Quickly jump to any page in LibrePhotos:

- Photos, Albums, My albums, People, Places, Things, Tags, Events, Folders
- Memories, Favorites, Hidden, Archive, Videos, Screenshots, Documents, Trash, Recently added, Photos without timestamps, Photos without location, photos not in an album
- <Since version="1.4.0" /> Filter photos: the search page with [filters](#search-filters) and no words
- Sharing, Name people (the Faces page), Statistics, and its sub-pages Place tree, Word clouds, Timeline, Social graph and Similar faces
- Settings, Profile, Library, Admin area

Settings and Profile also expose keyword shortcuts: typing something like `password`, `language`, `clustering`, `metadata` or `caption` surfaces entries such as Change password, Change language, People settings, Files, favorites and time zone, and Captions. <Since version="1.8.0" /> Each one opens the part of the page it names, also when that part is under **Advanced**. Up to 1.7.0 it opened the top of the page.

#### Actions {#actions}

Trigger common actions directly from the spotlight:

- **Scan photos** / **Rescan all photos** — Start a photo scan
- **Find more photos of these people** / **Detect faces in photos** — Run face recognition
- **Generate event albums** — Group photos into events
- **Remove missing photos** — Clean up missing files
- **Toggle dark mode** — Switch between light and dark mode

## While your photos are being prepared {#while-your-photos-are-being-prepared}

<Since version="1.8.0" /> Search can only find photos LibrePhotos has read and looked at. As long as that is not done, for example during the first scan or while the models are being downloaded, a search by words says **Your photos are still being prepared** and how far it is, above the results and instead of "No matching photos". The results are completed by themselves when it is done. With [filters](#search-filters), the same notice stands above the results and **Clear filters** stays where it is. Scanning or recognizing a library again that is already searchable shows no notice. If the models are missing, it says **LibrePhotos cannot recognize your photos yet**, with **Try again** after a download that failed and **Download now** when none was started.

## Text Search {#text-search}

When you perform a search (either from the spotlight or the search bar), LibrePhotos searches across multiple fields:

- Photo captions (AI-generated and manual)
- People's names
- Location names (from reverse geocoding)
- Keywords and tags embedded in the photo (XMP `Subject` and IPTC `Keywords`, including from `.xmp` sidecar files) — for example, tags applied in Lightroom or digiKam
- File paths
- Camera and lens information
- File type
- Text recognised in the photo, when [text recognition](./text-recognition.md) is on and has read the photo (receipts, signs, screenshots)
- Date fragments in ISO form (e.g. `2024`, `2024-01`, `2024-01-15`) — the timestamp is matched as plain text, so month or weekday names such as "January" or "Thursday" do not match

Every word in your query must match, though not necessarily in the same field: searching `beach sunset` returns only photos where both `beach` and `sunset` appear somewhere in the indexed text (caption, person name, location, file path, camera, and so on). Commas separate words the same way spaces do. To search for an exact phrase, wrap it in quotes — `"golden gate bridge"` matches only photos containing that whole phrase.

Accents and letter case do not matter, in either direction: `Zurich` finds photos taken in Zürich, `café` finds a caption that says "cafe", and `Lodz` finds "Łódź". This covers everything in the list above except the date, plus your tags. Text found in photos by OCR is still matched as written. The spotlight's suggestions ignore accents the same way. <Since version="1.4.0" /> Up to 1.3.0, a search had to spell every accent. The upgrade prepares existing photos once, while the database migrates.

<Since version="1.8.0" /> Found the photo and need its file? Open it and choose **Show in File Explorer** (**Show in Finder** on a Mac) in the ⋮, or **Download** where that item is not there. See [Showing a photo's file in its folder](./viewing-photos.md#show-in-folder).

<Since version="1.9.0" /> The bar above the results narrows them by person, camera, date and more (see [Search Filters](#search-filters)). Up to 1.8.0, the header had a media button and a **Filters** button for that.

With [semantic search](#semantic-search) on (the default), the results are one list with the best matches first; with it off, they are grouped by date, similar to the main timeline view.

<Since version="1.7.0" /> The header's **Sort** button picks the order of the results: **Best match**, **Newest first**, **Oldest first**, **Largest files first** or **Smallest files first**. With semantic search on, a search with words starts on **Best match**; otherwise the results follow your [photo order](./viewing-photos.md#photo-order). A sort you pick is remembered in this browser, and **Reset to default** goes back. With semantic search on, photos without a date come last in both date orders. Since the Sort button decides, the view options of the results have no **Order**.

The two size orders list the matches by file size as one flat list instead of grouping them by day, a way to find what takes the most space. They need a search term or a filter: on the search page without either, the Explore page stays. In a size order each tile shows the file's size (a file whose size is not known yet shows none and comes last), and at most the 1,000 largest or smallest matches are listed; when there are more, the count under the title says so, for example *4,250 photos · 1,000 largest shown*. <Since version="1.8.0" /> While there are more, the selection bar offers **Select the loaded photos** instead of **Select all** and says *1,000 of 4,250 selected*: an action such as **Move to trash** takes only the photos that are listed. Up to 1.7.0, **Select all** for a filter without words also took the matches that were not listed. The same sort is on the [Videos page](./viewing-photos.md#videos-only).

In the API the order is the `sort` parameter of `GET /api/photos/searchlist/`. The default, `relevance`, lists the best matches first with semantic search on and the newest first with it off; `sort=newest` and `sort=oldest` order the same matches by date (grouped by day with semantic search off). `sort=largest` and `sort=smallest` answer a flat `results` list of at most 1,000 photos, whatever the semantic search setting, with `count`, the number of all matches. With semantic search on, filters without words also answer `count`, since they list at most 5,000 photos.

## Search Filters {#search-filters}

:::note
<Since version="1.4.0" /> The filters come to the web app and to the API in the same release.
:::

A search can be narrowed by who is in the photo, the camera, the day, the place and more, with words or without any.

### Filter without words {#filter-without-words}

<Since version="1.9.0" /> Click the filter icon at the right of the [search field](#the-search-field). Pick a group on the left, for example **Lens**, and a value on the right: the search page opens with the photos taken with that lens. On a phone, the groups open as a sheet from the bottom of the screen. Up to 1.8.0, the filters were only on the search page.

Opened on an album, a person, a place, a thing, a tag, a folder or a list such as **Favorites**, the search covers only the photos of that page. The filter bar then names the page, and its cross extends the search to your whole library. An album someone shared with you cannot be searched on its own: there, the search covers your library.

**Filter photos** in the spotlight and the address `/search/` open the search page without any filter.

### The filter bar {#the-filter-bar}

<Since version="1.9.0" /> The bar above the results has one button per group. A group in use is blue and names its value; click it to change the value, or its cross to remove it.

- **People**: one or more people, up to 20. With several, you get the photos with all of them together.
- **Camera** and **Lens**: those of your own photos, most used first, with how many photos of your library each one took.
- **Date**: on or after and on or before a day, **This year**, **Last year**, **Last 12 months**, or **No date**.
- **Location**: one of the places in your photos, **Has location** or **No location**.
- **Type**: **Photos**, **Videos**, **Screenshots**, **Documents**, **Favorites** (unless you rate with stars) or **Not in an album**.

**More** opens the rest at the side, or as a sheet on a phone. The number on it says how many of these are in use:

- **Exposure**: ISO, aperture, focal length, 35 mm equivalent focal length and <Since version="1.7.0" /> shutter speed, each as a lowest and a highest value (either can stay empty). A value applies when you leave the field or press Enter. Type a shutter speed as the camera shows it, `1/250` or `2 s` (or `0.5` seconds); the lowest is the fastest. Shortcuts set common ISO, focal length and shutter speed bands in one click; the shutter speed ones are *1/500 s or faster*, *1/500–1/60 s*, *1/60–1 s* and *1 s or longer*. <Since version="1.9.0" /> Applying a value keeps the cursor where it is, so **Tab** goes on to the next field.
- **Rating**: with star ratings, the fewest stars a photo needs.
- **File**: the camera's maker, **Has a RAW file** (also finds RAW files paired with a JPEG) and the main file's extension, for example `cr3`.

Every change applies at once. **Clear all** removes every filter but keeps your words. The filters are part of the page address, so you can bookmark or share a filtered search, and Back undoes the last change. If a filter cannot be applied, for example a person deleted in the meantime, the page says so and offers to clear the filters.

Selecting all results and then acting on them (favorite, hide, tag, share, add to an album, download, move to the trash) acts on exactly the photos the search listed.

### Filters in the API {#filters-in-the-api}

The filters are query parameters of `GET /api/photos/searchlist/`. They combine with each other, with the search words and with the media filter (every condition must hold), and they also work without any search words: `/api/photos/searchlist/?camera=X-T5&iso_min=3200` lists every photo taken with that camera at ISO 3200 or more.

| Parameter | Finds photos… |
|-----------|---------------|
| `camera` | taken with this camera model, for example `X-T5` (the whole name, any letter case) |
| `make` | taken with a camera from this maker, for example `FUJIFILM` |
| `lens` | taken with this lens model |
| `iso_min`, `iso_max` | with an ISO speed in this range |
| `aperture_min`, `aperture_max` | with an f-number in this range, for example `aperture_min=1.4&aperture_max=2` |
| `focal_min`, `focal_max` | with a focal length in this range, in millimetres |
| `focal35_min`, `focal35_max` | with a 35 mm equivalent focal length in this range |
| <Since version="1.7.0" /> `shutter_min`, `shutter_max` | with an exposure time in this range, in seconds: `shutter_min=0.004&shutter_max=0.008` finds 1/250 s to 1/125 s. A bound matches the camera's own value however it was rounded, so `shutter_max=0.016666666666666666` (1/60) also finds a stored `0.0166666666666667` |
| `rating_min` | rated at least this many stars (1 to 5) |
| `taken_after`, `taken_before` | taken on or after, or on or before, this day (`2024-03-01`) |
| `has_location` | with GPS coordinates (`true`) or without them (`false`, the same photos as the **No Location** page) |
| `file_type` | whose main file is an `image` or a `video`, or that have a RAW file (`raw`, the photos with the RAW badge) |
| `extension` | whose main file has this extension, for example `cr3` or `.heic` |
| `person` | showing this person. Repeat it for several people (`person=3&person=7`) to find the photos with all of them together |
| <Since version="1.9.0" /> `album`, `event` | in this album of yours, or in this event |
| <Since version="1.9.0" /> `place`, `user_place` | in this place album, or in this [place of your own](./places.md) |
| <Since version="1.9.0" /> `thing`, `tag` | showing this thing, or with this tag |
| <Since version="1.9.0" /> `folder` | in this folder or one below it, as a full path on the server |
| <Since version="1.9.0" /> `no_album` | in none of your albums (`true`, the same photos as the **Not in an album** page) |
| <Since version="1.9.0" /> `no_timestamp` | without a date (`true`, the same photos as the **Without timestamp** page) |

Ranges include both ends, and either end can be left out. A photo without the value, for example one whose camera did not record the lens, never matches a filter on it. A value the server cannot read, a range whose lowest value is above its highest, an unknown file extension or someone else's person answers with an error that names the parameter, rather than with an empty result.

The camera maker comes from the photo's EXIF data since the release after 1.3.0. Photos scanned before that have none until you rescan them, so `make` does not find them yet.

`GET /api/search/metadata-values/?field=camera` lists the camera models of your photos with how many photos each one took, most used first. `field=make` lists the makers and `field=lens` the lenses. Pick a filter value from there to be sure it matches.

The bulk actions take the same parameters in their select-all `query`. Send `show_all_stack_photos: true` with them, because search lists every photo of a stack, not only the one the timeline shows. The search words themselves are not part of a select-all, so after a search with words the web app sends the listed photos instead.

## Semantic Search {#semantic-search}

Semantic search uses AI (CLIP embeddings) to find photos by meaning rather than exact text matching. It understands the concept behind your query, and those matches are added to the normal text-search results rather than replacing them — so a search returns both the photos whose captions or metadata contain your words and the photos that simply look like what you described. Because of this, a result may not contain every word of your query.

For example, searching "sunset at the beach" will find photos that look like a sunset at a beach, even if none of those words appear in the photo's metadata or caption.

### How results are ranked {#how-results-are-ranked}

<Since version="1.7.0" /> With semantic search on, a search reads your words in three steps:

1. **Dates, people and places become filters.** A year (`2022`), a month or season with or without a year (`October 2026`, `summer 2022`, `Dezember 2020`), *this year* or *last year*, the name of a person you named, and the name of one of your [places](./places.md) or of a place a photo was geocoded to (`Berlin`, `Provence`, `Zurich`) narrow the results to those photos. `sea in France` searches for *sea* among the photos taken in France; `Halloween 2022` for *Halloween* among the photos of 2022. A query that is only a date, a person or a place lists those photos, newest first and photos without a date last. Since many photos have no location (most cameras record none), the photos of a place come first and the same search without the place follows, so `beach in Tenerife` still finds the beach photos of a camera without GPS further down. When the place already has 10 photos or more in the results, that second search adds only the photos that match the words, or match by meaning clearly better than the usual cut-off, so `lake in Zurich` with no lake photo taken in Zurich lists the photos of Zurich and a few close matches from elsewhere rather than a hundred lakes.
2. **The rest is matched as words.** Each word must appear as a whole word (a plural counts: `dogs` finds *dog*), and where it appears decides its weight: a person's name counts most, then the place, the things and your tags, the captions, the text in the photo, and last everything else, such as the file path. So `car` no longer finds a folder called *cards*, and a photo of *Berlin* ranks above one whose path contains it.
3. **The rest is also matched by meaning**, by the CLIP model. Words in another language are looked up in the translated names of the things LibrePhotos detects (the same translations the Things page shows), so `Strand`, `plage` or `spiaggia` search for *beach*. The original word still matches captions and text in that language. <Since version="1.7.0" /> The model reads the words twice, as you typed them and as *a photo of …*, and looks for photos close to both: a single phrasing misses photos the other finds.

Both lists are merged by rank (reciprocal rank fusion): a photo high on both comes first, and a photo found only one way still shows up. Matches by meaning whose similarity to the query is very low are left out.

<Since version="1.7.0" /> A library someone [shares with you](./sharing.md#a-library-shared-with-you) and you show in your timeline is searched the same way: by meaning always, and by words only in what its owner shares (things always; places, people's names, captions and cameras with their switches). Its matches are ranked together with yours, so a better match from their library comes before a weaker one of yours. Up to 1.6.0 they came after all of your own matches, by words only.

### Enabling Semantic Search {#enabling-semantic-search}

<Since version="1.7.0" /> Semantic search is on by default, at **Up to 100**, and the update turns it on for every user who had it off. Up to 1.6.0 it was off by default and its matches came back in no particular order.

It works from CLIP embeddings, which LibrePhotos computes for your photos during a scan, plus a similarity index built from those embeddings. To change it:

1. Go to **Settings** and open **Advanced** under **People, things and search**
2. Find the **Photos that only look like what you searched for** setting
3. Pick **Up to 100**, **Up to 50**, or **Up to 10** — the most matches by meaning a search adds — or **None** to search by words only, with the results grouped by date.

Turning the setting on also queues a background job that computes CLIP embeddings for any photos that do not have one yet and then builds the similarity index. Semantic results only start appearing once that job has finished, which can take a while on a large library that has never been embedded. The image-similarity service keeps the index on disk under `protected_media/similarity/`, so it survives a restart of that service, and it is rebuilt automatically each time the backend container starts. The first query after a while without searches can take a moment while the CLIP model loads again, after which queries are fast.

:::tip
You need to have the **CLIP embedding** calculation job completed for semantic search to work. This runs automatically during photo scanning, or you can trigger it manually from the Library page.
:::

### Which model searches {#which-model-searches}

One model turns photos and queries into embeddings and detects the things in your photos: [OpenCLIP](https://huggingface.co/laion/CLIP-ViT-B-32-DataComp.XL-s13B-b90K) ViT-B/32, trained by LAION on DataComp-XL and released under the MIT licence. Detecting a photo's things yields its search embedding from the same run, so a scan runs one vision model per photo. There is nothing to choose in the settings.

:::note Upgrading to 1.3.0
Releases up to 1.2.x searched with CLIP ViT-B/32 and detected things with another model. After the upgrade a **Calculate CLIP embeddings** job re-embeds every photo with OpenCLIP in the background and gives it new things from the same run; nothing is deleted first. While it runs, semantic search and similar photos cover the photos converted so far (the index catches up after the first 2,000 photos and then each time the number converted has doubled, so a large library is not held up rebuilding it; up to 1.4.0 it caught up every 2,000 photos), and the Things albums fill up again as photos are processed again. It happens once.
:::

### How It Works {#how-it-works}

1. During scanning, LibrePhotos computes a CLIP embedding for each photo — a numerical representation of the image's visual content
2. When you search, the words left after the dates, people and places (in English, see above) are converted to a CLIP embedding
3. The image-similarity service ranks your photos by cosine similarity to it, best first (`POST /search/` with `"metric": "cosine"` and `"with_scores": true` answers the scores too; the default `ip` metric, the raw inner product, still serves Similar photos)
4. That ranking is merged with the word matches as described in [How results are ranked](#how-results-are-ranked), and the merged list is returned best match first

## Find similar photos {#find-similar-photos}

<Since version="1.7.0" /> To search by a photo instead of words, open it in the viewer and choose **Find similar photos** in the ⋮ (**More actions**). The search page lists your photos that look most like it, best match first, the photo itself left out. Photos from libraries [shared with you](./sharing.md#a-library-shared-with-you) and shown in your timeline are included, as in any search. This works whether [semantic search](#semantic-search) is on or off; with it off, up to 100 photos are listed.

The photo shows in the [filter bar](#search-filters), **Like this photo**, with a small picture of it. Its cross removes it, and **Clear all** removes it with the filters. The **Sort** button and the filters work together with it. Words do too, through the page address: `/search/beach?similar_to=<id>` ranks the photos both by how much they look like the photo and by how well they match *beach* (as words and by meaning), so the beach photos most like yours come first, and a date, person or place in the words narrows the list as usual. A new search from the search field starts without the photo. A photo that has no search embedding yet (a new upload before its embedding job ran) finds nothing on its own.

In the API it is the `similar_to` parameter of `GET /api/photos/searchlist/`, a photo's `id`; it must be a photo you can see (yours, one shared with you or a photo of a library shared with you), otherwise the answer is a 400 naming `similar_to`. The answer is always the flat list of photo summaries. The photo's embedding and the embedding of the words, each scaled to length one, are added, and the photos are ranked by cosine similarity to the sum.

## Similar Photos {#similar-photos}

When viewing a photo in the lightbox, the **Similar photos** section in the sidebar shows visually similar photos from your library. These are found using the same CLIP embedding technology as semantic search.

Click on any similar photo to navigate directly to it. The section shows the few closest ones; [Find similar photos](#find-similar-photos) lists them all, best match first. This is useful for:

- Finding photos from the same scene or event
- Discovering visually related content
- Spotting potential duplicates
