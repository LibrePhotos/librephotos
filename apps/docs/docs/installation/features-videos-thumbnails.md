---
title: "Features, videos and thumbnails"
description: "Environment variables that turn features off, limit video conversions and set the size and quality of thumbnails."
---

:::info For administrators
The Windows and Mac programs work without any of these settings. This page is for people who run LibrePhotos with Docker or change how it starts.
:::

Where a variable has a `.env` key, set that key with the Compose setup. Otherwise pass the variable to the container directly. [Environment variables](environment-variables.md) explains both.

## Turning features off {#turning-features-off}

Every part of the library scan that costs real CPU, memory or network can be switched off at deploy time with a `FEATURE_*` environment variable. All of them default to **on**, so an upgrade changes nothing until you set one.

Accepted "on" values are `true`, `1`, `yes` and `on`, and "off" values `false`, `0`, `no` and `off` (any capitalisation). Anything else counts as off too, and the backend log says so with a warning that names the variable. An empty value (`FEATURE_VIDEO=`) also counts as off. Every on/off variable is read the same way, `DEMO_SITE`, `NEXTCLOUD_ENABLED` and `LOG_TO_CONSOLE` included; `ALLOW_UPLOAD` too, except that an empty value leaves uploads on, as it always has.

Number variables (worker counts, the `TRANSCODE_*` limits, `REFRESH_TOKEN_DAYS` and the like) fall back to their default when empty. A value that is not a number stops the backend at startup with a message that names the variable.

| Variable | `.env` key | What turning it off stops |
| --- | --- | --- |
| `FEATURE_VIDEO` | `featureVideo` | Video files are no longer imported. A scan skips them the same way it skips a file it cannot read, so no `Photo` is created and no video thumbnail is generated. The motion video inside a "live photo" is not extracted either, so those stay ordinary still images. |
| `FEATURE_FACE_DETECTION` | `featureFaceDetection` | No faces are extracted from photos, neither during a scan nor when you upload one. The face scan is left out of the scan pipeline and **Scan faces** in the UI reports an error instead of starting a job. The face recognition service is not started, so its model is never loaded. <Since version="1.4.0" /> The model is not downloaded either. |
| `FEATURE_FACE_DETECTION_IN_VIDEOS` | `featureFaceDetectionInVideos` | <Since version="1.5.0" /> Videos are read for faces on their first frame only, as up to 1.4.0, instead of on up to 8 more frames across the video (see [Faces in videos](../user-guide/how-face-recognition-works.md#faces-in-videos)). The face scan of a video then takes one face recognition call instead of up to nine. `FEATURE_FACE_DETECTION` has to be on as well. |
| `FEATURE_FACE_CLUSTER` | `featureFaceCluster` | Faces are still detected, but never grouped into people to label. Clustering is skipped at the end of a face scan and **Find more photos of these people** reports an error. |
| `FEATURE_IMAGE_CAPTIONING` | `featureImageCaptioning` | No captions are generated, neither for one photo nor for the whole library. Captions you typed yourself are unaffected. The captioning service is not started. <Since version="1.4.0" /> The captioning model is not downloaded either. |
| `FEATURE_REVERSE_GEOCODING` | `featureReverseGeocoding` | GPS coordinates are no longer turned into place names, so no lookups run, offline or at an online map provider. Photos keep their coordinates and still show up on the map of an album and of a single photo, but without a place name they do not appear on the Places page, get no Places album, and cannot be searched by place. Searching for a place in the search bar still works. |
| `FEATURE_SCENE_CLASSIFICATION` | `featureSceneClassification` | Photos are no longer tagged by what is in them (beach, kitchen, sunset, ...), so the "Things" albums stay empty for new photos. The tags service keeps running: the same model makes the semantic-search embeddings. |
| `FEATURE_VIDEO_PREVIEWS` | `featureVideoPreviews` | <Since version="1.4.0" /> Videos get no animated preview in the photo grid. A scan makes two WebP stills from the video's first frame instead of encoding two short mp4 clips, which is the slowest step of importing a video and takes most of its thumbnail space. Videos still play in full in the photo viewer. Previews made before stay until the video is rescanned. |
| `FEATURE_PROCESS_EMBEDDED_MEDIA` | `featureProcessEmbeddedMedia` | The short video stored inside a "live photo" or motion photo is no longer extracted, so those files stay ordinary stills. `FEATURE_VIDEO` has to be on as well for extraction to happen. See [Feature Toggles](../user-guide/feature-toggles.md) for the one way this switch differs from the others. |

Turning a feature off never deletes anything that was already generated - the existing captions, faces and place names stay in the database and remain visible. Turning it back on picks up where the scan left off.

<Since version="1.4.0" /> All of these but `FEATURE_PROCESS_EMBEDDED_MEDIA` also have a switch in the Features card of the site settings that an admin can flip without a restart. A variable set to off is a hard off that the site setting cannot override; see [Feature Toggles](../user-guide/feature-toggles.md#site-settings-switches).

With the bundled Compose setup, set the lowerCamelCase keys in your `.env`:

```bash
# A machine without much CPU: keep the photos, skip the machine learning
featureFaceDetection=false
featureFaceCluster=false
featureImageCaptioning=false
featureSceneClassification=false
```

If you run your own Compose file or Kubernetes manifests, pass the `FEATURE_*` names to the backend container directly:

```yaml
services:
  backend:
    environment:
      - FEATURE_VIDEO=false
```

:::note
`FEATURE_PROCESS_EMBEDDED_MEDIA` is checked only at the moment a file is first imported. Turning it on for a library that has already been scanned extracts nothing for the photos already there — not even with **Rescan all photos** — so only files added afterwards are affected.
:::

### The machine learning services follow the switches {#the-machine-learning-services-follow-the-switches}

:::note
<Since version="1.2.0" /> On 1.1.0 the switches stop the processing, but the services still start.
:::

The backend runs its heavy models in separate sidecar processes, and a watchdog restarts any of them that dies. A switch that is off keeps its service from being started at all, and the watchdog leaves it alone rather than bringing it back a minute later — which is where the memory saving actually comes from, since a loaded model costs its memory whether or not anything asks it a question.

<Since version="1.7.0" /> A service whose switch is turned off while it runs is stopped at the watchdog's next check, within a minute. A service that still runs but answers no health check for three minutes, longer than any request to it may take, counts as hung and is restarted; one that is only busy answers in time and is left alone.

<Since version="1.7.0" /> The first time the Things service (`tags`) is asked for things, it builds its tag embeddings: a few minutes on a desktop, up to half an hour on a small Arm server, once per tag list. It builds them in the background, keeps answering its health check (as busy and loading, so the watchdog neither restarts it nor unloads its model) and saves its progress as it goes, so a restart carries on where it stopped. Photos tagged meanwhile are skipped and get their things from the next scan; search embeddings and search keep working.

| Switch | Service that stops being started |
| --- | --- |
| `FEATURE_FACE_DETECTION` | `face_recognition` |
| `FEATURE_IMAGE_CAPTIONING` | `image_captioning` |
| `FEATURE_NATURE_PACK` | `nature` |

The remaining services — `exif`, `thumbnail`, `tags` and `image_similarity` — carry the scanning and search that the rest of LibrePhotos is built on, so they have no switch and always run. `tags` runs OpenCLIP, which makes the tags and the semantic-search embeddings alike, so `FEATURE_SCENE_CLASSIFICATION` stops the tagging but not the service (since 1.3.0). The other feature flags (`FEATURE_VIDEO`, `FEATURE_VIDEO_PREVIEWS`, `FEATURE_FACE_DETECTION_IN_VIDEOS`, `FEATURE_FACE_CLUSTER`, `FEATURE_REVERSE_GEOCODING`, `FEATURE_PROCESS_EMBEDDED_MEDIA`) gate work that happens inside the backend itself and have no service of their own to stop.

`ocr` has no environment variable either, but it is not always on: it follows the **Text recognition (OCR) model** choice in Site settings. <Since version="1.9.0" /> A model is selected by default; up to 1.8.0 none was. The service stops being started when the choice is set to **None**, and starts once a model is picked again — the watchdog re-reads the setting every minute, so neither direction needs a restart. A configuration the backend cannot read counts as a model being selected, so a database that is still starting can never take the service away.

<Since version="1.4.0" /> `image_captioning` follows the **Captioning model** choice the same way: with **None** selected the service is not started and the model is not downloaded, even while `FEATURE_IMAGE_CAPTIONING` allows captioning.

<Since version="1.9.0" /> `nature` runs the nature pack's animal and plant model. It is off until an admin turns the nature pack on in the site settings, and it starts only once that model is downloaded; the watchdog checks both every minute, so neither needs a restart.

A skipped service is named once in the backend log at startup, so `docker logs backend` tells you why something is not running. The Admin area's **Services** list shows one as **Disabled** rather than as unhealthy, and offers no Start button for it.

## Cached video conversions {#cached-video-conversions}

A video is converted as it plays when the viewer's browser says it cannot play it, or when it turns out not to decode (see [Videos your browser cannot play](../user-guide/photo-viewer.md#videos-your-browser-cannot-play)). A user who turns on **Convert every video before it plays** (Settings → Experimental) has every video converted. A conversion happening live has no known length, so it carries no `Content-Length` and no `Accept-Ranges`, and it cannot be sought at all — no duration, no scrub bar, no skipping. The same conversion is therefore written to a file once, and every later play of that video is served from the file instead, as an ordinary seekable mp4. The first play still streams live and starts exactly as quickly as it does today: the copy never starts alongside a live conversion that has only just begun or is struggling to keep ahead of playback, because that conversion would lose a share of the machine to a second ffmpeg. It starts once the live conversion has finished, or, while that conversion is held to `TRANSCODE_LIVE_READRATE`, once it is a minute ahead of anything the viewer can have reached, which at the default settings is about half a minute in. Otherwise (a host too slow to get that far ahead, the readrate at `0`, or an ffmpeg without `-readrate`) it waits until the live conversion has finished, or the viewer closes the video, whichever comes first. The copy is also niced and limited to half the cores, so playback, thumbnails and a running scan all outrank it.

The cache costs somewhere between 10 and 20 MB per minute of video — how much movement there is in the footage decides where in that range it lands — and only for the converted videos somebody actually opens. No setting has to be on for this: since 1.3.0, a library of HEVC phone videos watched in Firefox fills the cache on its own. A library whose videos all play in your users' browsers, with nobody using **Convert every video before it plays**, writes nothing.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `TRANSCODE_CACHE_MAX_GB` | `transcodeCacheMaxGb` | `10` | How large the cache may grow, in GB. Roughly an hour of video per GB. Set it to `0` to switch caching off entirely and keep only the live streaming. |
| `TRANSCODE_CACHE_MIN_FREE_GB` | `transcodeCacheMinFreeGb` | `2` | How much free space to leave alone on the volume, in GB. The cache never writes into this, and a conversion already running is abandoned if the free space drops into it. |
| `TRANSCODE_CACHE_MAX_CONCURRENT` | `transcodeCacheMaxConcurrent` | `1` | How many conversions may be written at once. Each is an ffmpeg process, so raising this trades CPU for having more videos become seekable sooner. |
| `TRANSCODE_CACHE_NICE` | `transcodeCacheNice` | `10` | How far the background conversion stands back from everything else, as a `nice` value. `0` turns the courtesy off. |

When either ceiling is reached, the least recently played entries are deleted until the new one fits; if even that is not enough, the video simply is not cached and plays live as before. Nothing is ever served before its conversion has finished, so an interrupted one leaves no half-playable file behind.

The files live under `protected_media/transcoded/`, named by image hash, and are deleted along with the photo. Deleting the directory by hand is safe at any time — it costs only the CPU to convert those videos again.

<Since version="1.8.0" /> A conversion in progress writes to its own `<image hash>.mp4.<token>.part` next to a `<image hash>.mp4.claim` marker, and the folder holds a `.transcode-cache.lock` file that the web processes take while they start, finish or discard a conversion. `TRANSCODE_CACHE_MAX_CONCURRENT` counts the `.part` files.

## What a live conversion may take {#what-a-live-conversion-may-take}

The conversion a viewer is waiting on is bounded too, and for a different reason than the cached copy. Left to itself ffmpeg uses every core and converts as fast as the hardware allows, so one person opening one video can starve the web UI, a running scan and every other user — while playback needs output only a little faster than real time. The extra throughput buys nothing: on a fast host it races through footage the viewer may never reach.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `TRANSCODE_LIVE_CPU_FRACTION` | `transcodeLiveCpuFraction` | `2` | Cap the conversion at 1/N of the machine's cores. `2` is half; `1` lets it use all of them. Never fewer than one core, whatever the number. The cap is close rather than exact — decoding, filtering and encoding are each held to it, but reading and muxing are not. |
| `TRANSCODE_LIVE_READRATE` | `transcodeLiveReadrate` | `2` | Hold the conversion to this multiple of real time, so a minute of video takes about half a minute to convert. Set it to `0` to convert as fast as the host can. |
| `TRANSCODE_LIVE_BURST_SECONDS` | `transcodeLiveBurstSeconds` | `30` | How much video to convert at full speed before the rate limit applies, so playback still starts instantly and the browser still has a buffer ahead of it. |

Unlike the cached copy, the live conversion is **not** niced: somebody is watching it, so it should outrank the background work rather than yield to it.

`TRANSCODE_LIVE_READRATE` and `TRANSCODE_LIVE_BURST_SECONDS` need a recent ffmpeg — `-readrate` arrived in ffmpeg 5.0 and `-readrate_initial_burst` in 6.1. The images have both. A host supplying its own older ffmpeg (or the GPU image of releases up to 1.4.0, whose ffmpeg was 4.4) does not: there these two settings have no effect and only `TRANSCODE_LIVE_CPU_FRACTION` applies. Nothing has to be configured for that — the option is simply not passed, and the core cap still holds.

`TRANSCODE_LIVE_CPU_FRACTION` is a divisor, so a **larger** number means fewer cores: `4` is stricter than `2`. Raising it, or lowering the readrate, makes a busy server more responsive while a video is playing; going the other way favours the person watching. If a video stutters on a slow machine, set `TRANSCODE_LIVE_CPU_FRACTION` to `1` first: a stutter means the conversion cannot keep ahead of playback, and it is the core cap that decides how fast it can go — the readrate is a ceiling it never reached. For scale, one core converts 1080p to 720p at about 1.5x real time, and two at about 2x, so a machine with few cores has little margin at 1080p and none to spare for a second viewer.

## Thumbnail size and quality {#thumbnail-size-and-quality}

Every photo gets three WebP thumbnails: a big one, 1080 px high by default, which the lightbox shows and the duplicate detection, face detection and search read, and two squares of 500 and 250 px, which the timeline and album grids show by the hundreds. The big one is encoded at quality 95. The squares are encoded at 80 since 1.3.0 (95 before): they come out 60–70 % smaller and encode a third faster, so a grid loads fewer bytes and the server sends more of them per second, for a difference that is hard to see at their size. A video gets a still big thumbnail and, instead of the squares, two short silent mp4 previews of its first seconds, 500 and 250 px high, which the grids play. <Since version="1.4.0" /> With the animated previews turned off (`FEATURE_VIDEO_PREVIEWS` above, or **Animated previews** in the Features card), a video gets two WebP squares of its first frame instead.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `SQUARE_THUMBNAIL_QUALITY` | `squareThumbnailQuality` | `80` | WebP quality (1–100) of the 500 and 250 px square thumbnails. `95` brings back the old size and look. |
| `BIG_THUMBNAIL_QUALITY` | `bigThumbnailQuality` | `95` | <Since version="1.4.0" /> WebP quality (1–100) of the big thumbnail. |
| `BIG_THUMBNAIL_HEIGHT` | `bigThumbnailHeight` | `1080` | <Since version="1.4.0" /> Height in pixels (500–4320) of the big thumbnail. A photo smaller than that is never enlarged. |
| `VIDEO_PREVIEW_SECONDS` | `videoPreviewSeconds` | `5` | <Since version="1.4.0" /> Length in seconds (1–30) of the animated video previews. |
| `VIDEO_PREVIEW_CRF` | `videoPreviewCrf` | `20` | <Since version="1.4.0" /> x264 quality (CRF, 0–51) of the animated video previews. Lower looks better and takes more space; every 6 roughly doubles or halves the file size. |

A value outside its range is set to the nearest limit. The thumbnails stay WebP and the previews mp4: every client and the server's media serving rely on those formats, so there is no setting for the format beyond turning the previews off.

A larger or higher-quality big thumbnail looks sharper in the lightbox, especially on a 4K screen, but takes more disk space and makes each scan and the jobs that read it (faces, search, captions) slower. A taller big thumbnail also means fewer RAW files can use the preview their camera embedded, and more of them go through the slower RAW conversion. Longer video previews take longer to make and more space, and the grids download them in full. <Since version="1.7.0" /> A preview plays at most 30 frames a second, whatever the video was filmed at: a slow-motion clip shot at 120 or 240 fps used to be encoded frame for frame, four to eight times the work for a preview that looks the same in the grid, and on a slow server it could take longer than the five minutes ffmpeg is given.

These settings apply to thumbnails rendered from then on: those of newly scanned photos, and of a photo you rotate or whose file changed on disk. Existing thumbnails keep their size and quality until they are rendered again; there is no job that renders every thumbnail again. When a big thumbnail is rendered again at a new height, the face boxes found on the old one are scaled with it. Do not delete thumbnail files by hand to have them rendered again: a face box is stored in pixels of the big thumbnail its face was found on, and it would no longer line up with the face.

## Your own words for Things {#your-own-words-for-things}

<Since version="1.5.0" /> The words LibrePhotos can find in a photo for the Things albums come from a list that ships with it. An admin can add more in a text file, one word or short phrase per line; see [Teaching LibrePhotos new things](../user-guide/albums.md#teaching-librephotos-new-things).

| Variable | Default | What it does |
| --- | --- | --- |
| `OPENCLIP_CUSTOM_TAGS` | `$BASE_DATA/protected_media/data_models/openclip_vitb32/custom_tags.txt` | Where that file is. Without the variable LibrePhotos reads `custom_tags.txt` in the OpenCLIP model folder; in the Docker images that is `/protected_media/data_models/openclip_vitb32/custom_tags.txt`. A missing file adds nothing. |

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Cached video conversions](#cached-video-conversions): Two conversions of one video could share a `.part` file, so a video deleted or rescanned while it converted could leave a half-written copy in the cache, and two plays at the same moment could both pass the concurrency limit.

**Up to 1.6.0**

- [The machine learning services follow the switches](#the-machine-learning-services-follow-the-switches): Building the list of things blocked the service, so it was taken for hung and restarted every few minutes. On a slow server the build never finished.

**Up to 1.3.0**

- [Turning features off](#turning-features-off): `NEXTCLOUD_ENABLED=t` also switched the Nextcloud integration on. Now it counts as off, so write `true`.
