---
title: "Searching with the API"
description: "Search your photos from a script: the filter and sort parameters of the search endpoint."
---

This page is for people who write scripts. `GET /api/photos/searchlist/` searches the photos like the [search page](search.md) does. How to sign in is under [API authentication](api-authentication.md).

## Filters {#filters-in-the-api}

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

## Order {#order-in-the-api}

The `sort` parameter sets the order of the results. The default, `relevance`, lists the best matches first with semantic search on and the newest first with it off; `sort=newest` and `sort=oldest` order the same matches by date (grouped by day with semantic search off). `sort=largest` and `sort=smallest` answer a flat `results` list of at most 1,000 photos, whatever the semantic search setting, with `count`, the number of all matches. With semantic search on, filters without words also answer `count`, since they list at most 5,000 photos.

## Photos like another photo {#similar-photos-in-the-api}

The `similar_to` parameter takes a photo's `id` and finds the photos that look most like it, as [Find similar photos](search.md#find-similar-photos) does. It must be a photo you can see (yours, one shared with you or a photo of a library shared with you), otherwise the answer is a 400 naming `similar_to`. The answer is always the flat list of photo summaries. The photo's embedding and the embedding of the words, each scaled to length one, are added, and the photos are ranked by cosine similarity to the sum.
