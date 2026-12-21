---
title: "Glossary"
description: "The canonical name of each LibrePhotos domain concept, where it lives in the code, and the legacy names new code must not copy."
sidebar_position: 3
---

Several concepts go by different names in the UI, the models, the URLs and the clients. This page says which name is canonical. Name new code (variables, types, endpoints, UI strings, docs) after the term in the first column. Legacy names stay where they are because clients depend on them, but new code does not copy them.

Backend paths are relative to `apps/backend`.

## Rules for new code

- JSON keys are snake_case. `api/tests/infra/test_api_naming.py` fails on a camelCase serializer field, `openapi.json` property or dict key; the legacy keys listed there only shrink.
- A new route takes a photo as `Photo.id` in a `photo_id` URL argument; `image_hash` is for content-hash lookups. The same test fails on a new `image_hash` URL argument.
- "Tag" means the user's `Tag`. What OpenCLIP detects in a photo is a "thing".

## Terms

| Term (UI) | Code | API | Legacy names |
| --- | --- | --- | --- |
| Photo | `Photo` (`api/models/photo.py`), a photo or a video; identified by `id` (UUID) | `api/photos/` | `url` serializer field (repeats `image_hash`) |
| Image hash | `Photo.image_hash`: content MD5 plus owner id; names the thumbnail files | `api/photos/<image_hash>/file/<file_hash>/`, `main-file/` (the only routes keyed by it) | |
| File | `File` (`api/models/file.py`), one file on disk, keyed by `File.hash`; a photo has `files` and a `main_file` | `file_variants` on a photo | |
| File variant | Another `File` of the same photo: RAW next to JPEG, a live photo's video | `file_variants`, `api/photos/<image_hash>/file/<file_hash>/` | the `raw_jpeg` and `live_photo` stack types |
| Embedded media | `File.embedded_media`, a clip extracted from a motion photo | `embedded_media[].id` (a `File.hash`) | |
| File copy | `FileCopy` (`api/models/file.py`), another path holding the exact bytes of a `File`; it shares that row, and the scan treats the path as known | | |
| Thumbnail | `Thumbnail` (`api/models/thumbnail.py`), sizes in `SQUARE_THUMBNAIL_HEIGHTS` (`api/thumbnails/render.py`) and the `BIG_THUMBNAIL_HEIGHT` setting: big 1080 px by default, grid 500 px and 250 px high, aspect ratio kept (videos: short mp4, plus a WebP still of the same name beside it, the grid's poster, `Thumbnail.video_poster`) | `big_thumbnail_url`, `/media/` | `square_thumbnails`, `square_thumbnails_small` (directories, `/media/` paths), `square_thumbnail_url`, `small_square_thumbnail_url`, api-client `squareThumbnailUrl`, `squareThumbnailSmallUrl`: not square, kept so files and shipped apps keep working |
| Stack | `PhotoStack` (`api/models/photo_stack.py`): burst, exposure bracket or manual | `api/stacks/` | |
| Duplicate | `Duplicate` (`api/models/duplicate.py`): exact copies or visual duplicates, reviewed by the user | `api/duplicates/` | |
| Edit | `PhotoEdit` (`api/models/photo_edit.py`): a photo's non-destructive edit, one row per photo, owner only: the edit recipe, its history (`history`, `history_cursor`), a `version` and the rendition's state; the original file is never written. api-client `PhotoEdit`; `Photo.edit` is its `PhotoEditSummary` | `api/photos/<photo_id>/edit/` (OpenAPI `PhotoEditState`) | `PhotoEditViewSet` (`api/photos/edit/<id>/`), the `api/photosedit/` routes and the OpenAPI component `PhotoEdit` (`PhotoEditSerializer`, api-client `PhotoEditResponse`) are older names for changing a photo's fields and flags, not an Edit |
| Edit recipe | The `settings` of an Edit and of each history step: sparse JSON, `{"version": 1}` changes nothing; parsed by `api/editing/recipe.py`, whose `CONTROLS` holds every range; api-client `EditRecipe` | `settings` (OpenAPI `EditRecipe`) | |
| Rendition | The edited picture at full size the server renders from the recipe (`api/editing/renditions.py`, `protected_media/edits/<image_hash>.jpg`); `PhotoEdit.rendition` is its state: `none`, `pending`, `ready`, `failed` | `rendition`, `Photo.edit`; once ready, the full-size view serves it | |
| Edit source | The reduced upright picture the editor's preview renders (`api/editing/source.py`), sent as an edit source file (`LPES`, `srgb8` or `linear16`) | `api/photos/<photo_id>/edit/source/`, api-client `fetchPhotoEditSource` | |
| Trim | The part of a video its owner keeps: `trim_start`, `trim_end` and `trim_exact` on the video's `PhotoEdit`, non-destructive; api-client `PhotoTrim`, `Photo.trim` is its `PhotoTrimSummary` | `api/photos/<photo_id>/trim/` (OpenAPI `PhotoTrimState`), `untrimmed=1` on `/media/photos/` | |
| Cut | The file a trim makes from the original (`api/editing/trims.py`, `protected_media/edits/<image_hash>.trim<version><extension>`); its state is the edit's `rendition` | once ready, `/media/photos/` serves it | |
| Movie | `Movie` (`api/models/movie.py`): a project of clips, titles and one music track in a JSON `document` with a `version`, owner only; rendered by `api/movies` to a new video in the library ([video editing](./video-editing.md#movie)). api-client `Movie`, `MovieSummary` | `api/movies/` | |
| Clip (of a movie) | One entry of a movie's `clips`: a part of a library video (`kind` `video`, `start`, `end`, `speed`) or a photo shown for a `duration`; keyed by its own `id`, unique in the movie. api-client `MovieClip` | `document.clips[]` | not a CLIP embedding, which is a search model |
| Title (of a movie) | One entry of a movie's `titles`: text shown over a clip from `offset` for `duration`; the browser draws it and sends it as a PNG with the export. api-client `MovieTitle` | `document.titles[]`, the `title-<id>` parts of `api/movies/<id>/export/` | not the movie's own `title` |
| Photo book | `PhotoBook` (`api/models/photo_book.py`): pages of the user's own photos and text in a JSON `document` with a `version`, owner only; laid out and written to a print PDF in the browser ([photo books](./photo-books.md)). api-client `PhotoBook`, `PhotoBookSummary` | `api/photo-books/` | not an album, which is a set of photos without a layout |
| Page (of a photo book) | One entry of a photo book's `pages`, in reading order (the first is the front cover): a `background` and its items. api-client `PhotoBookPage` | `document.pages[]`, `cover` | |
| Item (of a photo book) | One thing on a page, drawn in order: a frame holding a photo (`kind` `photo`, `photo_id` `null` for an empty frame) or text (`kind` `text`); keyed by an `id` unique in the book. api-client `PhotoBookItem` | `document.pages[].items[]` | |
| Metadata edit | `MetadataEdit` (`api/models/photo_metadata.py`): a user's change of date, location, rating, caption, keywords, title, copyright or creator, recorded by `api/metadata/edits.py`. Not an Edit | `api/photosedit/datetime/`, `.../location/`, ...; `edit_history` in photo metadata (api-client `MetadataEdit`) | |
| Event | `AlbumAuto` (`api/models/album_auto.py`), photos grouped by time; web route `/album/events/$id` | `api/albums/auto/`, `api/autoalbumgen/`, `api/autoalbumtitlegen/` | auto album, event album, `JOB_GENERATE_AUTO_ALBUMS` |
| Day group | The photos taken on one day (the wall-clock date of `Photo.exif_timestamp`), or the undated group; not stored, read by `api/timeline/`; never shown as an album | `api/days/`, day ids `YYYYMMDD` (`1`: undated) | date album, `AlbumDate` (removed) |
| Thing | An OpenCLIP label for what is in a photo: `captions_json["openclip_vitb32"]["tags"]`, `AlbumThing` with `thing_type=TAG_THING_TYPE` (`api/search/semantic.py`); `hashtag_attribute` things come from caption hashtags | `api/albums/thing/`, `api/sync/albums/thing/` | auto tags, tag album, scene classification (`FEATURE_SCENE_CLASSIFICATION`), `tags` service, `JOB_GENERATE_TAGS` |
| Similar photos | The lightbox's sidebar section: `search_similar_image` (`api/search/similarity.py`), the owner's photos whose embedding's inner product with the photo's passes `SIMILAR_THRESHOLD` | `similar_photos` on a photo's details | |
| Search by photo | **Find similar photos** in the web app: a search ranked by a photo's embedding (with the words, if any), cosine like semantic search; `similar_to` of `SearchListQuery`, `RankedSearch.like` (`api/search/ranked.py`) | `similar_to` on `api/photos/searchlist/` | |
| Tag | `Tag` (`api/models/tag.py`), the user's own label | `api/tags/`, `api/sync/albums/tag/` | tag album (`SyncTagAlbumsView`) |
| Nested tag | A `Tag` whose `Tag.parent` is set: a tag inside another tag. Each tag has at most one parent; names stay unique per owner across the whole tree. `TagTree` (`api/models/tag_tree.py`) reads the owner's tree | `parent`, `child_count`, `total_photo_count` on `api/tags/`; `ancestors`, `children` on `api/tags/<id>/` | folder, category, sub-album, child tag |
| Parent | `Tag.parent`, the tag a nested tag is inside (`null`: top level). Deleting it moves its tags inside up to its own parent | `parent` on a tag | parent tag, folder |
| Keyword | `PhotoMetadata.keywords` (`api/models/photo_metadata.py`), from XMP `Subject` and IPTC `Keywords`; a scan also adds each one as a Tag (`link_tags_from_keywords`) | `keywords` in photo metadata | |
| Archive | `Photo.archived` (`api/models/photo.py`): off the timeline (`archived` in `api/albums/timeline_filter.py`) and Memories only; not part of `visible_photo_q`, unlike `hidden`, which takes a photo out of every view | `api/photosedit/archive/`, `archived` on `api/days/` and in a select-all `query`, web route `/archived` | |
| Media category | `Photo.is_screenshot`, `Photo.is_document`, `category_source`; a separate classifier, not Things | `api/classifymedia/`, `api/photosedit/category/` | |
| Person | `Person` (`api/models/person.py`), UI "People"; kind user-labelled, cluster or unknown | `api/persons/`, `people` on an event (items carry `id`) | |
| Group | `PersonGroup` (`api/models/person_group.py`), the user's own grouping of their people ("Family", "Work"); `Person.groups`. Not a Tag, which labels photos | `api/person-groups/`, `api/persons/<id>/groups/`, `group_ids` on a person, `?group=` on `api/persons/` and `api/faces/incomplete/` | |
| Face | `Face` (`api/models/face.py`), one detected face, labelled with a Person | `api/faces/`, `people` on a photo (items are faces and carry `face_id`) | |
| Face cluster | `Cluster` (`api/models/cluster.py`), unlabelled faces grouped by similarity | `api/clusterfaces/` | |
| Place | `AlbumPlace` (`api/models/album_place.py`), photos grouped by geocoded location | `api/albums/place/` | |
| My album | `AlbumUser` (`api/models/album_user.py`), an album the user made | `api/albums/user/` | user album |
| Album member | `AlbumUserMember` (`api/models/album_user.py`), a user a My album is shared with, with a `role`: viewer ("Can view") or contributor ("Can add photos"), and their own switches for what the others see of the photos they add; the through table of `AlbumUser.shared_to` | `members`, `my_role`, `my_switches` on an album, `api/useralbum/share/` (`role`), `api/albums/user/<id>/membership/` | |
| Album photo link | `AlbumUserPhoto`, a photo in a My album and who added it (`added_by`); `vouched()` is the read rule: the album owner's photos and those a current contributor added | `api/albums/user/<id>/photos/add/`, `.../photos/remove/` | |
| Album comment, like | `AlbumComment`, `AlbumLike` (`api/models/album_comment.py`): a comment or heart on one photo in one My album, seen only by its owner and members (#262); `api/albums/comments.py` | `api/albums/user/<id>/photos/<photo_id>/comments/`, `.../likes/`, `comments_enabled` on an album | |
| Person share | `PersonShare`, `PersonSharePhoto` (`api/models/person_share.py`): a named Person shared with users, who see only the photos with a face labelled with it that its owner approved (#668); `api/faces/person_shares.py` | `api/persons/<person_id>/sharing/`, `.../pending/`, `.../review/`; listed under `api/photos/shared/tome/people/` | |
| Collection | `AlbumCollection` (`api/models/album_collection.py`), the user's own grouping of their albums ("Travel", "Family"); an album can be in several, and only its owner sees them. Not a Tag, which labels photos | `api/albums/collections/`, `PUT api/albums/user/<id>/collections/`, `collection_ids` on an album, `?collection=` on `api/albums/user/list/` | album tags, album folders (#1009, #871) |
| Memory | Computed in `api/views/memories.py`, no model; its `type` is `years_ago`, `month_years_ago` or `birthday` (one Person around their birthday, with `person` and `age`) | `api/memories/`; `?birthdays=true` adds the birthday memories, so a client whose `MemoryType` does not know `birthday` never gets one | |
| Job | `LongRunningJob` (`api/models/long_running_job.py`) | `api/jobs/` | |
| Image tag | The backend image's tag (`IMAGE_TAG`), not a Tag | `api/imagetag/` | |

## Client types

| Type | Where | What |
| --- | --- | --- |
| `PhotoPerson` | `packages/api-client/src/schemas/photos.ts` | One face entry in `Photo.people` (`face_id`, `location`). `People` is its deprecated alias. |
| `PersonList` | `apps/frontend/src/api_client/albums/hooks/useFetchPeopleAlbumsQuery.ts` | A list of `Person` (the People album list). |

## Legacy camelCase keys

These keys predate the snake_case rule. Renaming one is an API break for the web app, `packages/api-client` and shipped mobile builds, so it needs a deprecation period that sends both keys. `test_api_naming.py` holds the list.

`aspectRatio`, `dominantColor`, `birthTime` (photo summaries), `focalLength35Equivalent`, `digitalZoomRatio`, `subjectDistance` (photo detail), `numberOfItems` (day groups, memories), `removedPhotos` (album edit), `newPersonName` (person edit), `isFirstTimeSetup` (`api/firsttimesetup/`).
