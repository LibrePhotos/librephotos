---
title: "Video editing"
description: "How a trimmed video and a movie project are stored, previewed in the browser and rendered on the server."
sidebar_position: 5
---

<Since version="1.10.0" /> Two features share one editor in the web app:

- a **trim** keeps a part of one video. It is non-destructive, like a [photo edit](./photo-editing.md): the original file is never written;
- a **movie** is a project that puts clips of library videos and photos in a row, with titles and music, and is rendered to a new video in the library.

Backend paths are relative to `apps/backend`, frontend paths to `apps/frontend`.

## Who does what

| Job | Where | Why there |
| --- | --- | --- |
| Playing the preview | `<video>`, `<img>` and `<audio>` elements | WebCodecs exists only in a secure context, and many servers are opened over plain HTTP on the home network |
| Keyframes, filmstrips | [mediabunny](https://mediabunny.dev) in the browser, reading byte ranges of the file; filmstrip frames fall back to a seeking `<video>` without WebCodecs | demuxing needs no secure context, and the server does no work per open editor |
| Titles | drawn on a canvas in the browser, sent as PNGs with the export | the movie shows the same letters as the preview in every script, and the server needs no fonts |
| Cutting a trim, rendering a movie | ffmpeg on the server, in a background task | it goes on when the tab is closed, on any browser, and the result is in the library without an upload |

## Trim

A trim is kept in the photo's `PhotoEdit` row, so `version`, `rendition`, `thumbnail_version` and who gets which file work as for a photo edit. `settings` stays the default recipe; the trim has its own fields.

| Field | Meaning |
| --- | --- |
| `trim_start`, `trim_end` | seconds in the original, `null` when the video is not trimmed |
| `trim_exact` | `false`: the streams are copied, so the start moves back to the keyframe at or before it. `true`: encoded again, the cut is exact |

| Route | Does |
| --- | --- |
| `GET /api/photos/<photo_id>/trim/` | the trim; a video never trimmed answers `start` and `end` `null` |
| `PUT /api/photos/<photo_id>/trim/` | saves `{start, end, exact, base_version}` and queues the cut; answers the trim |
| `DELETE /api/photos/<photo_id>/trim/` | reverts to the original; 204 |

```json
{
  "photo_id": "4f1c2d3e-0000-4000-8000-000000000001",
  "start": 2.0,
  "end": 9.5,
  "exact": false,
  "duration": 14.2,
  "version": 3,
  "rendition": "pending",
  "updated_at": "2026-12-17T09:30:00Z"
}
```

`duration` is the original's. Errors are entries of `errors`: `not_a_video`, `invalid_trim` (not finite, outside the video, under 0.1 s, or the whole video), `file_missing`, `drive_not_connected`, `another_drive`, `edit_moved_on` (409). Only the owner reads or writes a trim, anyone else gets a 404.

The owner plays the whole video with `/media/photos/<image_hash>?untrimmed=1`, which may be combined with `transcode=1`; from anyone else the parameter is ignored. Nobody else ever gets footage that was cut away.

### The cut

The cut is a background task (`api/editing/trims.py`, `cut_trim`, deduplicated by `trim:<photo_id>:<version>`). A cut of an older version writes nothing, and the hourly sweep fails a pending cut whose task was lost, as for a rendition.

- A fast trim stores the keyframe at or before the asked start as `trim_start`, found by reading only the packets around it. The cut is the original's container with the streams copied (`-ss` before the input, `-c copy`, `-avoid_negative_ts make_zero`): the file holds no footage from before the start, not even behind an edit list. Rotation and colour metadata stay.
- An exact trim, a fast one whose container or codecs cannot be copied, and a fast one whose keyframe would keep the whole video, is encoded again: H.264 and AAC in MP4, at the original's size, HDR mapped to SDR; `trim_exact` is then `true`.
- The cut is `protected_media/edits/<image_hash>.trim<version><extension>`. When it is ready the older cuts, the library copies and the cached conversions of older cuts are removed, and the thumbnails, poster and preview clip are made from the cut. Reverting removes every cut and makes them from the original again.

### Who gets which file

| | Owner | Anyone else (shares, album members, library shares, public links) |
| --- | --- | --- |
| Cut ready | the cut; the original with `untrimmed=1` or `original=1` | the cut, whatever the parameters |
| Cut pending or failed | the original | the earlier cut if there is one, else 404 (thumbnails, posters and clips too) |

Anyone else gets the poster, the big thumbnail and the preview clip of a trimmed video only while they are made from the cut that person is served: `Thumbnail.cut_version` records the cut they were made from. Between a cut being ready and its thumbnails, and for as long as making them fails, those are a 404. API answers (photo summaries and the sync feed) leave out their ThumbHash and dominant colour for anyone else while a trimmed video's thumbnails are not of its ready cut (`api/editing/trims.py` `placeholder_withheld`), so no placeholder shows cut-away footage either.

A video, its conversion and its library copy are answered with `Cache-Control: private, no-cache`, also through the proxy's `X-Accel-Redirect`: the browser keeps them and answers ranges from them, but asks with the ETag before each use, so nobody keeps playing a cut that changed. `transcode=1` converts the file that would be served; each cut is cached apart (`<image_hash>.trim<version>.mp4`). Zip downloads keep their rule: the owner's original files. `video_length` in the details, the summaries and the sync feed is the trimmed length; the details carry `trim` (`{start, end, exact}`) for the owner only. Videos are not rotated, trimmed or not.

### Rescan

A rescan treats a trim like a photo edit: a metadata write keeps the cut, a changed file is cut again with the same trim (reverted if it no longer fits), and a new picture forgets the trim.

## Movie

A `Movie` row holds the project: `id` (UUID), `owner`, `title`, `document`, `version`, the music file's name and length, and the state of the last export. Only the owner reads or writes it.

### Document

```json
{
  "version": 1,
  "aspect": "16:9",
  "clips": [
    { "id": "c1", "photo_id": "…", "kind": "video", "start": 1.5, "end": 6.0, "speed": 1, "volume": 1, "fit": "fit", "dissolve": 0.5 },
    { "id": "c2", "photo_id": "…", "kind": "photo", "duration": 3, "fit": "fill", "dissolve": 0 }
  ],
  "titles": [
    { "id": "t1", "clip_id": "c1", "offset": 0.5, "duration": 3, "text": "Summer", "size": "large", "position": "center" }
  ],
  "music": { "volume": 0.6, "start": 0, "fade_out": true }
}
```

| Key | Range |
| --- | --- |
| `aspect` | `16:9` (1920 x 1080), `9:16` (1080 x 1920), `1:1` (1080 x 1080), `4:3` (1440 x 1080) |
| `clips` | 0 to 200; `id` 1 to 36 letters, digits, `-` or `_`, unique (title ids too: they name the PNG parts of an export) |
| `kind` | `video` or `photo`, as the library photo is |
| `start`, `end` | video only, seconds in the original; `end - start` at least 0.1 |
| `duration` | photo only, 0.5 to 30 s |
| `speed` | video only, `0.5`, `1`, `1.5`, `2` |
| `volume` | video only, 0 to 2 |
| `fit` | `fit`: the whole picture on black; `fill`: cropped to the frame |
| `dissolve` | seconds this clip is mixed with the next one, 0 to 2; ignored on the last clip |
| `titles` | 0 to 50; `text` 1 to 200 characters; `duration` 0.5 to 30 s; `size` `small`, `medium`, `large`; `position` `top`, `center`, `bottom` |
| `music` | `null`, or `volume` 0 to 2, `start` 0 to 3600 seconds in the music file, `fade_out` boolean (the last 2 s) |

Unknown keys and values outside their range are refused. Left out, `speed` and `volume` are 1, `fit` is `fit`, `dissolve` 0, a title's `size` `medium` and `position` `center`, music's `volume` 1, `start` 0 and `fade_out` true, and `titles` and `music` are none. The document is at most 256 KB, the movie at most 60 minutes.

A refused document is a 400 whose entry names the field by its path, such as `document.clips.3.speed`: `invalid_document`, `too_large`, `too_long` (over 60 minutes), or `unknown_photo` for a `photo_id` that is not one of the user's photos. A clip whose `kind` is not the photo's is an `invalid_document` on `document.clips.<n>.kind`.

### Timeline

```text
length(i)   = (end - start) / speed        video
              duration                     photo
mix(i)      = min(dissolve(i), length(i) / 2, length(i + 1) / 2), 0 for the last clip
begin(0)    = 0
begin(i+1)  = begin(i) + length(i) - mix(i)
total       = begin(last) + length(last)
```

During `mix(i)` the next clip is drawn over clip `i` with an opacity that goes linearly from 0 to 1, and their sound is mixed with the same weights. A title is shown from `begin(clip) + offset` for its `duration`, cut at `total`; it belongs to its clip, so it moves and goes with it. Music plays from the start of the movie, once, and stops at `total`.

Both sides compute this from the same table of cases, `api/movies/testdata/timeline_goldens.json`.

### API

| Route | Does |
| --- | --- |
| `GET /api/movies/` | the user's movies, last changed first: `id`, `title`, `aspect`, `duration`, `clip_count`, `covers` (up to 4 clips' `image_hash`, `thumbnail_version`, `type`), `version`, `updated_at`, `export` |
| `POST /api/movies/` | `{title, photo_ids, aspect}`, both of the last optional (none, `16:9`): makes a movie with these photos as clips (a video whole, or its trim when it has one; a photo for 3 s); 201 with the movie, 400 `unknown_photo` |
| `GET /api/movies/<id>/` | the movie: the fields of the list, `document`, `media` and `music_file` (`{name, duration}` or `null`) |
| `PUT /api/movies/<id>/` | `{title, document, base_version}`; 409 `movie_moved_on` when the stored version is another one |
| `POST /api/movies/<id>/duplicate/` | `{title}`, optional (the movie's): a new movie in one transaction with the document and the music file (linked or copied under a new name into its own folder), without the export; 201 with the movie, as `POST /api/movies/` answers. A failure leaves no row and no file |
| `DELETE /api/movies/<id>/` | deletes the project and its files; exported videos stay in the library |
| `POST /api/movies/media/` | `{photo_ids}`: the `media` entries of photos about to be added; ids that are not the user's photos are left out |
| `PUT /api/movies/<id>/music/` | the music file (multipart `file`, at most 100 MB, 60 minutes: MP3, M4A/AAC, WAV, FLAC, Ogg, WebM or Matroska); it is converted to AAC without its tags or cover, in the request, within the `ffmpeg_budget` thread share and 50 s: the bundled proxy waits 60 s for an answer, and AAC's fast coder converts an hour of music in about 45 s on one desktop core. 400 `not_audio`, 400 `too_large`, 400 `convert_timeout` when it takes longer |
| `GET`, `DELETE /api/movies/<id>/music/` | plays (byte ranges, the cookie signs in as for media) or removes it; 404 `no_music` |
| `POST /api/movies/<id>/export/` | multipart: `base_version`, and one PNG per title shown named `title-<title id>`: 8-bit RGBA, the size of the frame, at most 4 MB. Queues the export of that version; 202 with `export` |
| `DELETE /api/movies/<id>/export/` | cancels a running export; 204, also when none runs |

`media` maps the `photo_id` of each clip that is still one of the user's photos to `{image_hash, type, duration, width, height, has_audio, playback_type, thumbnail_version, trim_start, trim_end, available}`; `available` is false for a photo that is deleted, in the trash or whose file is gone. `width` and `height` are the upright size.

`export` is `{state, progress, photo_id, image_hash, error, job_id, version}` with `state` one of `none`, `queued`, `running`, `done`, `failed`, `cancelled`, and `progress` 0 to 100. `error`, for a failed export, is one plain sentence the editor shows: what the person can act on (no free space, a clip gone, no library folder), else `The movie could not be rendered.` or `The export failed.`; the technical cause stays in the log and the job's result. An export of a movie without clips is a 400 `empty_movie`, one with clips that are not available a 400 `clips_missing` that names them, one while another runs a 409 `export_running`, and one of a version that is not the stored one a 409 `movie_moved_on`. A missing, extra or unreadable title picture is a 400 `invalid_title` on `title-<id>`. A user without a usable library folder gets the error an upload gets (such as 400 `no_library_folder`) before anything is queued. `clips_missing` carries the ids, comma separated, in its entry's `clip_ids`.

The job is an `Export Movie` (`LongRunningJob.JOB_EXPORT_MOVIE`): it shows in the job list with its progress, and cancelling it there cancels the export. A movie has one export at a time; a new one may start once the last has ended, and `export` always describes the last.

### Rendering

The frame rate is 30. The ffmpeg that LibrePhotos ships (`scripts/ffmpeg/build.sh`) has a short list of filters, encoders and muxers, without `overlay`, `pad`, `xfade`, `amix` or `atempo`. So ffmpeg only decodes and encodes, and `api/movies` does the rest in numpy: it places each picture in the frame, dissolves, lays the titles over it, stretches the sound without changing its pitch and mixes it. Videos are played from the original, HDR is mapped to SDR as for playback, and photos use their edited picture when they have one.

Each clip is decoded by its own ffmpeg (seeking in the input, tonemapping, scaling to fit or fill, 30 fps) to MJPEG in an AVI on stdout; `api/movies/avi.py` reads the chunks and OpenCV decodes them. One ffmpeg takes the finished frames as `bgr24` on stdin and encodes H.264 (`yuv420p`, bt709, limited range, tagged so). Both conversions round accurately, so a flat colour comes out within a few levels. A clip's sound is decoded to `pcm_s16le` in an AVI, stretched by WSOLA for its speed and added with its volume and dissolve weights to a float track on disk next to the export, so a long movie does not need much memory. The music is added under it, faded out, and the sum is soft clipped and encoded to AAC. The movie always has a sound track, silent if nothing plays.

The ffmpeg arguments are built in `api/movies/ffmpeg_args.py`, and a test checks every filter, encoder and muxer in them against the lists in `build.sh`. ffmpeg runs without a shell, within the `ffmpeg_budget` thread share, and is killed when the export is cancelled or fails.

The result is an H.264 and AAC MP4 with the movie's title as its file name (made safe, and numbered when taken) in the user's uploads folder, imported the way an upload is: thumbnails, date and sync events. It carries the time of the export twice: in UTC as `creation_time`, and in the owner's time zone with its offset as the QuickTime `CreationDate` key, as a phone writes it. The import dates the row from the file before it commits, so the movie never shows without a date, and the date rule for that key (`Local time from the video's QuickTime:CreationDate tag`) gives the same date, offset and source to the import task and to every rescan; it is not a date set by hand.

### Export job

Starting an export writes a snapshot of the version (its document, the title PNGs and the music) to `protected_media/movies/<movie id>/exports/<job id>/`; the job renders that, never the live document. It renders to `movie.mp4.part`, renames it to `movie.mp4`, and imports it in one transaction that holds the movie row and checks the movie still points at this job and the job is not cancelled. A task that a worker crash runs again finds the rendered file and does not render again, or finds the movie's `export_photo` set and only finishes the job, so a movie is never imported twice. A failed or cancelled export removes its folder; deleting a movie cancels its export and removes `protected_media/movies/<movie id>/`.

`api/movies/trims.py` `library_trim` is the one place that reads a video's trim: it seeds a new clip and fills `trim_start` and `trim_end` in `media`.
