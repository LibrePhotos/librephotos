---
title: "Environment variables"
description: "Every environment variable LibrePhotos reads, with its `.env` key for Docker Compose: GPU, CPU and memory limits, feature switches, sign-in, logging and more."
sidebar_position: 14
---

:::info For administrators
The Windows and Mac programs work without any of these settings. This page is for people who run LibrePhotos with Docker or change how it starts.
:::

This page is the reference for the environment variables LibrePhotos reads and what each one does. The bundled `.env` file names most of them in lowerCamelCase (the `.env` key); with the Compose setup you set the `.env` key, and the variable is the name the backend container receives. Where a variable has no `.env` key, pass it to the container directly, as the examples below show.

### PostgreSQL v18+ Volume Mount Change {#postgresql-v18-volume-mount-change}

The bundled Compose files run `pgautoupgrade/pgautoupgrade:18-alpine`, PostgreSQL 18. Releases up to 1.3.0 used the `latest` tag, which moves to a new PostgreSQL major as soon as one comes out, so any `docker compose pull` could upgrade your database. The major is now pinned, and moving to the next one is a LibrePhotos release with its own upgrade note. Back up the database directory (`${data}/db`, or `${data}/dbcursor` with `docker-compose.unified.yml`) before such an upgrade.

:::warning Breaking Change
With Postgres v18+, mounting a volume to `/var/lib/postgresql/data` can fail in Docker/Kubernetes due to an upstream change that enforces a new data directory (`/var/lib/postgresql/MAJOR/docker`) and adds a symlink from `/var/lib/postgresql/data` to `/var/lib/postgresql`.

**Action required:** Mount your volume to `/var/lib/postgresql` instead of `/var/lib/postgresql/data`. `pgautoupgrade` will detect any existing data there and migrate it to the new structure.
:::

### Utilizing GPU Acceleration {#utilizing-gpu-acceleration}

<Since version="1.5.0" /> The regular backend image, `reallibrephotos/librephotos`, runs the machine learning models (face recognition, semantic search, scene tags, captions, OCR) on a GPU from any vendor: Intel, AMD and NVIDIA. It uses the WebGPU plugin of ONNX Runtime, which talks to the GPU through Vulkan. There is no separate GPU image anymore: releases up to 1.4.0 published `reallibrephotos/librephotos-gpu` (NVIDIA only, CUDA), which is no longer built. If you use it, switch the `backend` service back to `reallibrephotos/librephotos:${tag}` and follow the steps below for your GPU.

Without a GPU, or without the settings below, the same image runs every model on the CPU, as before. Nothing has to be configured for that.

**Intel and AMD:** pass the GPU's device nodes to the backend container. The image includes Mesa's Vulkan drivers.

```yaml
services:
  backend:
    image: reallibrephotos/librephotos:${tag}
    devices:
      - /dev/dri:/dev/dri
```

**NVIDIA:** this needs a Linux host whose NVIDIA driver includes its Vulkan driver. Check on the host first: `vulkaninfo --summary` lists the GPU, and `/usr/share/vulkan/icd.d` or `/etc/vulkan/icd.d` holds an `nvidia_icd.json` (or `nvidia_icd.x86_64.json`). Some distributions ship that part separately, for example `libnvidia-gl` or `nvidia-vulkan-icd` on Debian and Ubuntu. Then install the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html), reserve the GPU for the backend, and ask for the `graphics` capability: with it the toolkit mounts the host's Vulkan driver into the container. It cannot add one the host does not have, and with only `compute` the models stay on the CPU.

```yaml
services:
  backend:
    image: reallibrephotos/librephotos:${tag}
    environment:
      - NVIDIA_DRIVER_CAPABILITIES=compute,utility,graphics
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
```

Check that the driver arrived in the container: `docker compose exec backend ls /usr/share/vulkan/icd.d /etc/vulkan/icd.d` lists an `nvidia_icd` file next to Mesa's.

<Since version="1.8.0" /> The image now includes `libXext`, a library NVIDIA's Vulkan driver (`libGLX_nvidia.so.0`) needs. Up to 1.7.0 it was missing, so Vulkan could not load NVIDIA's driver even when the toolkit had mounted it, and the models ran on the CPU. With `VK_LOADER_DEBUG=error` set on the `backend` service, the Vulkan loader of those versions reports `libXext.so.6: cannot open shared object file` ([#3112](https://github.com/LibrePhotos/librephotos/issues/3112)).

**Docker Desktop and WSL2 on Windows:** the models run on the CPU there. NVIDIA's driver for WSL2 brings CUDA into Linux containers but no Vulkan driver, and Mesa's Vulkan on Direct3D 12 (Dozen) sees the GPU but WebGPU does not accept it. LibrePhotos running on Windows itself, outside Docker, reaches the GPU through Direct3D 12 instead.

**Check that it works:** when a machine learning service has started its first model on the GPU, the backend log says so, once per service. On Linux ONNX Runtime does not report the GPU's name, so the line shows the vendor, the PCI ids and the slot:

```
ML models run on the GPU through WebGPU: NVIDIA 10de:1f82 at 0000:01:00.0
```

Without a usable GPU, the log says one of these instead, and the models run on the CPU:

```
No GPU found for WebGPU, ML models run on the CPU. Docker: pass /dev/dri to the container for Intel and AMD GPUs, ...
WebGPU failed, ML models run on the CPU from now on: ...
```

The results are the same as on the CPU. On a GTX 1660 Ti, the models ran about 1.6 to 5 times faster than on a 6-core Ryzen CPU.

<Since version="1.5.1" /> The image's Vulkan includes Mesa's software renderer (lavapipe), which draws on the CPU. In 1.5.0, a container that saw the host's GPU without getting its driver ran the models on lavapipe, about 20 times slower than ONNX Runtime's own CPU code, while the log said `ML models run on the GPU through WebGPU:` with an empty name ([#2445](https://github.com/LibrePhotos/librephotos/issues/2445)). The machine learning services now start with `VK_LOADER_DRIVERS_DISABLE=*lvp*`, so Vulkan skips lavapipe and the models fall back to the CPU properly. Setting `VK_LOADER_DRIVERS_DISABLE` yourself (even to an empty value) replaces that default. On 1.5.0, `ONNX_PROVIDERS=CPUExecutionProvider` avoids it.

:::note
GPUs in Docker on Linux have not been tested on every setup yet (see [#2445](https://github.com/LibrePhotos/librephotos/issues/2445)). If the log says WebGPU failed although you passed a GPU, check the Vulkan driver files above on the host and in the container. Report what you see on the issue. To keep the models off the GPU, set `ONNX_PROVIDERS=CPUExecutionProvider`.
:::

#### Which device the models run on {#which-device-the-models-run-on}

Every machine learning model runs on ONNX Runtime. The models use CUDA when the installed ONNX Runtime is a CUDA build (`onnxruntime-gpu`, which the images do not ship), then WebGPU when it found a GPU, then the CPU.

| Variable | Default | What it does |
| --- | --- | --- |
| `ONNX_PROVIDERS` | CUDA if available, then WebGPU if it found a GPU, then CPU | Comma-separated ONNX Runtime execution providers, most preferred first; the first one decides the device. `CPUExecutionProvider` keeps the models off the GPU, for example to leave it to another application, and skips the GPU check. Names the installed ONNX Runtime does not offer are skipped. |
| `ONNX_INTRA_OP_THREADS` | ONNX Runtime's default (one per physical core) | How many threads one model may use at a time. See [Threads per model](#threads-per-model). |
| `CUDA_VISIBLE_DEVICES` | `0` when the container has `nvidia-smi` | Which GPUs CUDA may use, as a comma-separated list of indices (`1`, `0,1`). The entrypoint prints `nvidia-smi` and sets `0` unless you set it; releases up to 1.3.0 always set `0` in the GPU image. |

None of them is in the bundled `.env` file; pass them to the backend container directly:

```yaml
services:
  backend:
    environment:
      - ONNX_PROVIDERS=CPUExecutionProvider
```

*Before 1.2.0, every model ran on the CPU, even in the GPU image.*

### Limiting CPU and memory usage {#limiting-cpu-and-memory-usage}

The backend container runs two things: **uvicorn**, which answers API requests, and a pool of **background workers**, which scan your library — thumbnails, face detection, captioning. Almost all of the CPU and memory LibrePhotos uses goes to the background workers.

<Since version="1.7.0" /> LibrePhotos picks the number of workers itself, from what the container may use: the cores and memory of a Docker `cpus:`/`mem_limit:` or Kubernetes limit (cgroup v1 or v2), not the host's. How many it aims for is the **Parallel workers** choice in the admin area:

- **Gentle**: one worker. Scanning is slow, the machine stays fully usable.
- **Balanced** (the default): half the cores, at most 4.
- **Fast first import**: all cores but one, at most 8, until the first import is done; then it switches back to Balanced by itself.

Each choice is then held to the memory it may use, out of 60 % of the available memory (80 % for Fast), counting what LibrePhotos itself already holds as available to it. The budget adds up what runs: about 300 MB for the web server, the helper services that are switched on (metadata 150 MB, RAW thumbnails 150 MB, similar photos 120 MB, tags and search 700 MB, captions 1.1 GB, text recognition 400, 550 or 950 MB for PP-OCRv6 Tiny, Small or Medium), the face services (see [Faces in parallel](#faces-in-parallel)) and 600 MB per worker. On SQLite at most 4 workers run, since SQLite has one writer. At least one always runs; when even that does not fit, the admin area says so. Only the workers of the current choice run, so an idle Balanced server holds the memory of 4 workers, not of the 8 that Fast first import may start. When the container runs low on memory, LibrePhotos stops one idle worker at a time, which gives its memory back, and starts them again once a whole worker fits again (600 MB above the low-memory mark), without a restart. A worker above 1.5 GB is stopped and replaced, and its task runs again. Up to 1.6.0 there was one worker per *host* core, whatever the container limit.

To set the number yourself, use `workerConcurrency` in your `.env` (the variable it fills in is `WORKER_CONCURRENCY`); it wins over the choice in the admin area:

```bash
# One background worker
workerConcurrency=1
```

#### Faces in parallel {#faces-in-parallel}

<Since version="1.7.0" /> Scan Faces runs on the heavy workers, and each heavy worker gets a face service of its own, so the workers do not wait for each other's photos. Up to 1.6.0 there was one face service, and every worker queued on it. How many run is not a number you set: LibrePhotos works it out with the workers, from the memory budget above and, on a GPU, the GPU's memory:

- at most one per heavy worker, so **Gentle** always has one;
- as many as fit in the memory left after the workers, at the cost below each;
- on a GPU, as many as fit in 80 % of the free GPU memory, and at most two: one GPU works through their photos one after another, and in our measurements a third and fourth face service made Scan Faces no faster. LibrePhotos reads the GPU memory from `nvidia-smi`; for an AMD or Intel GPU, or an NVIDIA GPU without `nvidia-smi` in the container, it cannot tell, so only one face service runs on the GPU;
- at most 8.

| Face model | Memory per face service, CPU | GPU (WebGPU): memory | GPU memory |
| --- | --- | --- | --- |
| `buffalo_sc` (default) | 250 MB | 450 MB | 150 MB |
| `buffalo_s` | 350 MB | 550 MB | 200 MB |
| `buffalo_m` | 450 MB | 750 MB | 450 MB |
| `buffalo_l` | 600 MB | 1.1 GB | 550 MB |
| `antelopev2` | 650 MB | 1.25 GB | 700 MB |

The numbers come from measuring each model with some headroom: on the CPU on Windows and Linux (glibc), on the GPU with WebGPU on Windows (GTX 1660 Ti). Until the first face service has loaded its model, LibrePhotos does not know yet whether it runs on the GPU, so it plans with the GPU's costs and one face service, and adds more once it knows. The admin area (**Site settings → Parallel workers**) shows how many face services the choice gives, what they cost, what limits them, and how many run right now.

The extra face services start when Scan Faces has work queued, stop two minutes after their last photo, and listen on the face recognition port plus 100, 200, ... (8105, 8205, ... by default; `SIDECAR_PORT_FACE_RECOGNITION` moves them along). When memory gets low, one face service stops per round before any worker has to; a face service that grows past twice its cost (at least 500 MB more) is restarted. On the CPU the extra face services run ONNX Runtime with their share of the cores (the cores divided by the face services), so they do not fight over them; `ONNX_INTRA_OP_THREADS`, when you set it, applies to all of them instead.

`FACE_SIDECAR_REPLICAS` (`faceSidecarReplicas` in your `.env`) asks for a number of face services. It is only ever lowered to what fits, never raised past it, and the log says so when it is lowered:

```bash
# At most two face services, even when more would fit
faceSidecarReplicas=2
```

With a container memory limit (`mem_limit:` in Compose), all of this is held to the limit, not to the host's memory: on a 4 GB limit one worker and one face service run, whatever the model; on 8 GB with 4 cores, Balanced gives two workers with a face service each and Fast three, with `buffalo_sc` as with `buffalo_l`. On a Raspberry Pi or another small ARM64 board the CPU is the limit before memory is: each face service uses all cores for one photo, so a second one helps less than on a PC. Choose Gentle there if the board does other things. The costs above were not measured on ARM64.

#### If you also want a hard cap {#if-you-also-want-a-hard-cap}

Once the worker count is sensible, a container limit is a reasonable backstop:

```yaml
services:
  backend:
    cpus: 2.0
    mem_limit: 4g
```

`cpuset` works too, if you would rather pin LibrePhotos to specific cores than give it a fraction of all of them:

```yaml
services:
  backend:
    cpuset: "0-2"
```

Under Docker Swarm the equivalent is a `deploy.resources` block:

```yaml
services:
  backend:
    deploy:
      resources:
        limits:
          cpus: "2.0"
          memory: 4G
```

:::note
`cpu_shares` only sets a *relative* priority between containers and has no visible effect when nothing else is competing for the CPU, which is why it often looks like it does nothing.
:::

#### Threads per model {#threads-per-model}

Each machine learning service is a separate process, and by default each model in it may use one thread per physical core. With several of them busy during a scan they compete for the same cores. `ONNX_INTRA_OP_THREADS` caps every model at that many threads (`0` or unset keeps the default), which pairs well with a `cpus:` limit: set it to the number of cores you give the container, or fewer. <Since version="1.5.0" /> The face recognition models follow it too; up to 1.4.0 the library that loads them did not pass the setting through.

#### Memory the models keep between photos {#memory-the-models-keep-between-photos}

ONNX Runtime keeps a memory arena per model: once a model has needed a buffer, it holds on to it for as long as the model stays loaded. For text recognition (OCR) and captioning, whose input sizes change from photo to photo, that kept the memory of the largest photo they ever saw, several hundred MB each. Since 1.3.0 those two run without the arena, which costs a few percent of their speed; the other models keep it. `ONNX_CPU_ARENA=1` gives every model the arena again, `ONNX_CPU_ARENA=0` takes it from every model. <Since version="1.5.0" /> That includes the face recognition models, which kept their default up to 1.4.0.

The services also start with `OPENBLAS_NUM_THREADS=1` unless you set it: they do their heavy work in ONNX Runtime, and otherwise every one of them reserved buffers for a thread per core.

<Since version="1.7.0" /> The Docker images start every process with two settings of glibc's memory allocator unless you set them: `MALLOC_ARENA_MAX=2` (at most two heaps per process instead of eight per core, each of which kept its own free memory) and `MALLOC_MMAP_THRESHOLD_=131072` (a buffer of 128 KB or more, a decoded photo, a thumbnail, an ONNX Runtime tensor, comes from the system and goes back to it when freed, where glibc otherwise raised this limit to 32 MB after the first large buffer and kept the freed ones in the heap). Measured on a scan of 159 files on 12 cores with four workers, the container's peak went from 3.25 GB to 2.33 GB in the same time; the workers, the Things service and the thumbnail service each held about a third less. Set either to an empty value to get glibc's default back.

:::warning
Do not cap the container so hard that the first scan cannot finish. Face detection and captioning load sizeable models; below roughly 2 GB of memory the backend will be killed by the kernel — and *that* really is an out-of-memory kill.
:::

#### Requests at the same time {#requests-at-the-same-time}

Two settings size the web API, separately from the background workers. `WEB_CONCURRENCY` is the number of uvicorn worker processes that answer requests. The bundled `.env` sets it through `gunniWorkers` (default `2`); the backend image defaults to `1` and the single-container image to `4`. `WEB_THREADS` (default `16`) is how many requests each worker serves at once, each holding a thread while it runs. With more than one worker, each is restarted after `WEB_MAX_REQUESTS` requests.

<Since version="1.7.0" /> In the Docker images (Linux) with more than one worker, the web server loads Django and every route once and forks its workers from that process (`python -m librephotos.web_server`, a thin launcher around uvicorn), so the workers share the memory of the loaded code instead of each loading its own copy: the parent holds about 105 MB and each further worker about 15 MB of its own at idle and about 95 MB after a load test, where up to 1.6.0 every worker took about 110 MB at idle. See [Memory of the Django processes](../development/contribution/backend/memory.md). A worker restarted after `WEB_MAX_REQUESTS` is forked again from the same parent. With one worker, `--reload` (`DEBUG=1`) and on Windows and macOS uvicorn starts as before.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `WEB_CONCURRENCY` | `gunniWorkers` | `1` (backend image), `4` (single-container image) | Number of uvicorn worker processes. Above `1` each worker is recycled after `WEB_MAX_REQUESTS` requests, so a recycled one never takes the whole API down. |
| `WEB_MAX_REQUESTS` | _(none)_ | `10000` | With more than one worker, the requests a worker answers before it is restarted, plus a random extra of up to a tenth, so the workers do not restart at the same moment. <Since version="1.7.0" /> Up to 1.6.0 the default was `50` in the backend image and `2000` in the single-container image, and all workers restarted together: opening the web app alone is about 70 requests, and a busy server spent much of its CPU starting workers again and answered some requests with 502 meanwhile. |
| `WEB_THREADS` | _(none)_ | `16` | Requests one uvicorn worker serves at the same time; further requests wait for a free thread. |

### Turning features off {#turning-features-off}

Every part of the library scan that costs real CPU, memory or network can be switched off at deploy time with a `FEATURE_*` environment variable. All of them default to **on**, so an upgrade changes nothing until you set one.

Accepted "on" values are `true`, `1`, `yes` and `on`, and "off" values `false`, `0`, `no` and `off` (any capitalisation). Anything else counts as off too, and the backend log says so with a warning that names the variable. An empty value (`FEATURE_VIDEO=`) also counts as off. Every on/off variable on this page is read the same way, `DEMO_SITE`, `NEXTCLOUD_ENABLED` and `LOG_TO_CONSOLE` included; `ALLOW_UPLOAD` too, except that an empty value leaves uploads on, as it always has. <Since version="1.4.0" /> Up to 1.3.0, `NEXTCLOUD_ENABLED=t` also switched the Nextcloud integration on. It now counts as off, so write `true`.

Number variables (worker counts, the `TRANSCODE_*` limits, `REFRESH_TOKEN_DAYS` and the like) fall back to their default when empty. A value that is not a number stops the backend at startup with a message that names the variable.

| Variable | `.env` key | What turning it off stops |
| --- | --- | --- |
| `FEATURE_VIDEO` | `featureVideo` | Video files are no longer imported. A scan skips them the same way it skips a file it cannot read, so no `Photo` is created and no video thumbnail is generated. The motion video inside a "live photo" is not extracted either, so those stay ordinary still images. |
| `FEATURE_FACE_DETECTION` | `featureFaceDetection` | No faces are extracted from photos, neither during a scan nor when you upload one. The face scan is left out of the scan pipeline and **Scan faces** in the UI reports an error instead of starting a job. The face recognition service is not started, so its model is never loaded. <Since version="1.4.0" /> The model is not downloaded either. |
| `FEATURE_FACE_DETECTION_IN_VIDEOS` | `featureFaceDetectionInVideos` | <Since version="1.5.0" /> Videos are read for faces on their first frame only, as up to 1.4.0, instead of on up to 8 more frames across the video (see [Faces in videos](../user-guide/face-recognition.md#faces-in-videos)). The face scan of a video then takes one face recognition call instead of up to nine. `FEATURE_FACE_DETECTION` has to be on as well. |
| `FEATURE_FACE_CLUSTER` | `featureFaceCluster` | Faces are still detected, but never grouped into people to label. Clustering is skipped at the end of a face scan and **Find more photos of these people** reports an error. |
| `FEATURE_IMAGE_CAPTIONING` | `featureImageCaptioning` | No automatic captions are generated, neither during a scan nor from the "Generate caption" button on a photo. Captions you typed yourself are unaffected. The captioning service is not started. <Since version="1.4.0" /> The captioning model is not downloaded either. |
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

#### The machine learning services follow the switches {#the-machine-learning-services-follow-the-switches}

:::note
<Since version="1.2.0" /> On 1.1.0 the switches stop the processing, but the services still start.
:::

The backend runs its heavy models in separate sidecar processes, and a watchdog restarts any of them that dies. A switch that is off keeps its service from being started at all, and the watchdog leaves it alone rather than bringing it back a minute later — which is where the memory saving actually comes from, since a loaded model costs its memory whether or not anything asks it a question.

<Since version="1.7.0" /> A service whose switch is turned off while it runs is stopped at the watchdog's next check, within a minute. A service that still runs but answers no health check for three minutes, longer than any request to it may take, counts as hung and is restarted; one that is only busy answers in time and is left alone.

<Since version="1.7.0" /> The first time the Things service (`tags`) is asked for things, it builds its tag embeddings: a few minutes on a desktop, up to half an hour on a small Arm server, once per tag list. It builds them in the background, keeps answering its health check (as busy and loading, so the watchdog neither restarts it nor unloads its model) and saves its progress as it goes, so a restart carries on where it stopped. Photos tagged meanwhile are skipped and get their things from the next scan; search embeddings and search keep working. Up to 1.6.0 the build blocked the service, the watchdog took it for hung and restarted it every few minutes, and on a slow server the build never finished.

| Switch | Service that stops being started |
| --- | --- |
| `FEATURE_FACE_DETECTION` | `face_recognition` |
| `FEATURE_IMAGE_CAPTIONING` | `image_captioning` |
| `FEATURE_NATURE_PACK` | `nature` |

The remaining services — `exif`, `thumbnail`, `tags` and `image_similarity` — carry the scanning and search that the rest of LibrePhotos is built on, so they have no switch and always run. `tags` runs OpenCLIP, which makes the tags and the semantic-search embeddings alike, so `FEATURE_SCENE_CLASSIFICATION` stops the tagging but not the service (since 1.3.0). The other feature flags (`FEATURE_VIDEO`, `FEATURE_VIDEO_PREVIEWS`, `FEATURE_FACE_DETECTION_IN_VIDEOS`, `FEATURE_FACE_CLUSTER`, `FEATURE_REVERSE_GEOCODING`, `FEATURE_PROCESS_EMBEDDED_MEDIA`) gate work that happens inside the backend itself and have no service of their own to stop.

`ocr` has no environment variable either, but it is not always on: it follows the **Text recognition (OCR) model** choice in Site settings, which ships with nothing selected. The service starts once a model is picked, and stops being started if the choice is set back to none — the watchdog re-reads the setting every minute, so neither direction needs a restart. A configuration the backend cannot read counts as a model being selected, so a database that is still starting can never take the service away.

<Since version="1.4.0" /> `image_captioning` follows the **Captioning model** choice the same way: with **None** selected the service is not started and the model is not downloaded, even while `FEATURE_IMAGE_CAPTIONING` allows captioning.

<Since version="1.9.0" /> `nature` runs the nature pack's animal and plant model. It is off until an admin turns the nature pack on in the site settings, and it starts only once that model is downloaded; the watchdog checks both every minute, so neither needs a restart.

A skipped service is named once in the backend log at startup, so `docker logs backend` tells you why something is not running. The Admin area's **Services** list shows one as **Disabled** rather than as unhealthy, and offers no Start button for it.

### Cached video conversions {#cached-video-conversions}

A video is converted as it plays when the viewer's browser says it cannot play it, or when it turns out not to decode (see [Videos your browser cannot play](../user-guide/viewing-photos.md#videos-your-browser-cannot-play)). A user who turns on **Convert every video before it plays** (Settings → Experimental) has every video converted. A conversion happening live has no known length, so it carries no `Content-Length` and no `Accept-Ranges`, and it cannot be sought at all — no duration, no scrub bar, no skipping. The same conversion is therefore written to a file once, and every later play of that video is served from the file instead, as an ordinary seekable mp4. The first play still streams live and starts exactly as quickly as it does today: the copy never starts alongside a live conversion that has only just begun or is struggling to keep ahead of playback, because that conversion would lose a share of the machine to a second ffmpeg. It starts once the live conversion has finished, or, while that conversion is held to `TRANSCODE_LIVE_READRATE`, once it is a minute ahead of anything the viewer can have reached, which at the default settings is about half a minute in. Otherwise (a host too slow to get that far ahead, the readrate at `0`, or an ffmpeg without `-readrate`) it waits until the live conversion has finished, or the viewer closes the video, whichever comes first. The copy is also niced and limited to half the cores, so playback, thumbnails and a running scan all outrank it.

The cache costs somewhere between 10 and 20 MB per minute of video — how much movement there is in the footage decides where in that range it lands — and only for the converted videos somebody actually opens. No setting has to be on for this: since 1.3.0, a library of HEVC phone videos watched in Firefox fills the cache on its own. A library whose videos all play in your users' browsers, with nobody using **Convert every video before it plays**, writes nothing.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `TRANSCODE_CACHE_MAX_GB` | `transcodeCacheMaxGb` | `10` | How large the cache may grow, in GB. Roughly an hour of video per GB. Set it to `0` to switch caching off entirely and keep only the live streaming. |
| `TRANSCODE_CACHE_MIN_FREE_GB` | `transcodeCacheMinFreeGb` | `2` | How much free space to leave alone on the volume, in GB. The cache never writes into this, and a conversion already running is abandoned if the free space drops into it. |
| `TRANSCODE_CACHE_MAX_CONCURRENT` | `transcodeCacheMaxConcurrent` | `1` | How many conversions may be written at once. Each is an ffmpeg process, so raising this trades CPU for having more videos become seekable sooner. |
| `TRANSCODE_CACHE_NICE` | `transcodeCacheNice` | `10` | How far the background conversion stands back from everything else, as a `nice` value. `0` turns the courtesy off. |

When either ceiling is reached, the least recently played entries are deleted until the new one fits; if even that is not enough, the video simply is not cached and plays live as before. Nothing is ever served before its conversion has finished, so an interrupted one leaves no half-playable file behind.

The files live under `protected_media/transcoded/`, named by image hash, and are deleted along with the photo. Deleting the directory by hand is safe at any time — it costs only the CPU to convert those videos again.

<Since version="1.8.0" /> A conversion in progress writes to its own `<image hash>.mp4.<token>.part` next to a `<image hash>.mp4.claim` marker, and the folder holds a `.transcode-cache.lock` file that the web processes take while they start, finish or discard a conversion. `TRANSCODE_CACHE_MAX_CONCURRENT` counts the `.part` files. Up to 1.7.0 two conversions of one video could share a `.part` file, so a video deleted or rescanned while it converted could leave a half-written copy in the cache, and two plays at the same moment could both pass the concurrency limit.

### What a live conversion may take {#what-a-live-conversion-may-take}

The conversion a viewer is waiting on is bounded too, and for a different reason than the cached copy. Left to itself ffmpeg uses every core and converts as fast as the hardware allows, so one person opening one video can starve the web UI, a running scan and every other user — while playback needs output only a little faster than real time. The extra throughput buys nothing: on a fast host it races through footage the viewer may never reach.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `TRANSCODE_LIVE_CPU_FRACTION` | `transcodeLiveCpuFraction` | `2` | Cap the conversion at 1/N of the machine's cores. `2` is half; `1` lets it use all of them. Never fewer than one core, whatever the number. The cap is close rather than exact — decoding, filtering and encoding are each held to it, but reading and muxing are not. |
| `TRANSCODE_LIVE_READRATE` | `transcodeLiveReadrate` | `2` | Hold the conversion to this multiple of real time, so a minute of video takes about half a minute to convert. Set it to `0` to convert as fast as the host can. |
| `TRANSCODE_LIVE_BURST_SECONDS` | `transcodeLiveBurstSeconds` | `30` | How much video to convert at full speed before the rate limit applies, so playback still starts instantly and the browser still has a buffer ahead of it. |

Unlike the cached copy, the live conversion is **not** niced: somebody is watching it, so it should outrank the background work rather than yield to it.

`TRANSCODE_LIVE_READRATE` and `TRANSCODE_LIVE_BURST_SECONDS` need a recent ffmpeg — `-readrate` arrived in ffmpeg 5.0 and `-readrate_initial_burst` in 6.1. The images have both. A host supplying its own older ffmpeg (or the GPU image of releases up to 1.4.0, whose ffmpeg was 4.4) does not: there these two settings have no effect and only `TRANSCODE_LIVE_CPU_FRACTION` applies. Nothing has to be configured for that — the option is simply not passed, and the core cap still holds.

`TRANSCODE_LIVE_CPU_FRACTION` is a divisor, so a **larger** number means fewer cores: `4` is stricter than `2`. Raising it, or lowering the readrate, makes a busy server more responsive while a video is playing; going the other way favours the person watching. If a video stutters on a slow machine, set `TRANSCODE_LIVE_CPU_FRACTION` to `1` first: a stutter means the conversion cannot keep ahead of playback, and it is the core cap that decides how fast it can go — the readrate is a ceiling it never reached. For scale, one core converts 1080p to 720p at about 1.5x real time, and two at about 2x, so a machine with few cores has little margin at 1080p and none to spare for a second viewer.

### Thumbnail size and quality {#thumbnail-size-and-quality}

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

### Your own words for Things {#your-own-words-for-things}

<Since version="1.5.0" /> The words LibrePhotos can find in a photo for the Things albums come from a list that ships with it. An admin can add more in a text file, one word or short phrase per line; see [Teaching LibrePhotos new things](../user-guide/albums.md#teaching-librephotos-new-things).

| Variable | Default | What it does |
| --- | --- | --- |
| `OPENCLIP_CUSTOM_TAGS` | `$BASE_DATA/protected_media/data_models/openclip_vitb32/custom_tags.txt` | Where that file is. Without the variable LibrePhotos reads `custom_tags.txt` in the OpenCLIP model folder; in the Docker images that is `/protected_media/data_models/openclip_vitb32/custom_tags.txt`. A missing file adds nothing. |

### Stuck jobs {#stuck-jobs}

Once an hour, LibrePhotos marks a job failed when it has made no progress for a day, so a job whose worker was killed (out of memory, a restart) does not keep the queue busy forever. The day counts from the job's last progress, not from its start: a first scan of a large library on slow hardware can take several days and is left alone as long as it keeps importing photos. <Since version="1.4.0" /> Up to 1.3.0, every job was marked failed 24 hours after it started.

<Since version="1.5.0" /> A job that a running worker is still busy with is never marked failed, however long it goes without progress. Some jobs report none during one long step, such as **Find similar faces** while it groups the faces of a large library. Up to 1.4.0, such a job could be marked failed while it worked, and still showed as failed after it succeeded.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `STUCK_JOB_HOURS` | `stuckJobHours` | `24` | Hours without progress after which a job that no worker is busy with counts as stuck. |

### Checking for new releases {#update-check}

<Since version="1.5.0" /> Once a day, and right after the first start, the backend asks which LibrePhotos release is the newest and tells admins when it is newer than the one they run: an **Update available** card in the Admin area, a dot next to the version in the sidebar, and on the [Windows app](windows-standalone.md#update-notifications) a tray menu item and one notification. Users who are not admins see nothing.

What is sent: one plain `GET https://stats.librephotos.app/api/releases` request with three values, so the project can count how many servers run LibrePhotos:

- `instance`: a random id your server makes for itself on its first check and keeps in the database. It is not derived from anything about the server.
- `version`: the release your server runs, for example `1.8.0`.
- `install`: `docker`, `windows`, `macos` or `source`.

Nothing else: no login, cookie, user, photo, setting or address of your server. stats.librephotos.app answers with GitHub's release list, stores only a hash of the id with the day, version and install type for 40 days, and publishes the totals on [stats.librephotos.app](https://stats.librephotos.app); see the [privacy policy](/datenschutz). When it cannot be reached, the backend asks `https://api.github.com/repos/LibrePhotos/librephotos/releases` instead, without the three values. Either site sees your server's IP address, as with any request. The answer is kept in the database, so the pages that show it never contact either site. Development builds (`dev`, a source checkout) have no release to compare and never ask.

<Since version="1.8.0" /> Up to 1.7.0 the check asked GitHub directly and sent no id.

#### Counting this server {#update-check-count}

<Since version="1.8.0" /> To keep the check but not be counted, turn off **Admin area > Site settings > Count this server**. The check then asks GitHub directly, without the three values, and the id is never made. To turn it off for good, set `UPDATE_CHECK_COUNT` below; the switch is then locked off.

Admins can turn the whole check off in **Admin area > Site settings > Check for new releases**. To turn it off for good, for example on a server without internet access, set `UPDATE_CHECK`; that switch is then locked off too.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `UPDATE_CHECK` | `updateCheck` | `true` | `false` sends no request at all and locks **Check for new releases** off. On the Windows app, set it in a small `.cmd` file that starts LibrePhotos, as [Using another port](windows-standalone.md#using-another-port) shows for the service ports. |
| `UPDATE_CHECK_COUNT` | `updateCheckCount` | `true` | <Since version="1.8.0" /> `false` keeps the check but asks GitHub directly, without the id, version and install type, so your server is not counted. It locks **Count this server** off. |

### Error reporting {#error-reporting}

<Since version="1.6.0" /> LibrePhotos keeps the errors of its backend and web app, scrubbed, on your server, and sends nothing until an admin picks a server in **Admin area > Site settings > Error reporting** or sends a report from **Error reports**. [Error reporting](../user-guide/error-reporting.md) explains the choices and lists exactly what a report holds.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `SENTRY_DSN` | `sentryDsn` | empty | The DSN of your own GlitchTip or Sentry project. Set, it makes **My own server** available, and Send once and Send all go there while it is chosen. |
| `ERROR_REPORTING_MAINTAINERS_DSN` | (none) | the maintainers' project | Where **Share with the LibrePhotos maintainers** and Send once go. Set it empty to make sharing with the maintainers unavailable; set it in the backend's environment, not in `.env`. |

### ONNX Runtime telemetry {#onnx-runtime-telemetry}

<Since version="1.6.0" /> The machine learning models run on ONNX Runtime, Microsoft's inference library. Since its version 1.29, its Linux and macOS builds send usage telemetry to Microsoft by default: which models run (names and hashes of the model files), the hardware and execution provider, errors and timings, and a device id that it keeps under `~/.cache/Microsoft/DeveloperTools/`. The events describe the models and the machine, not the photos the models look at. LibrePhotos turns this off: the Docker images set `ORT_DISABLE_TELEMETRY=1`, the backend starts its machine learning services with it unless you set it yourself, and the services also switch off the event logging the Windows build of ONNX Runtime does instead.

LibrePhotos 1.5.0 and 1.5.1 shipped ONNX Runtime 1.31 without this, so their Docker images sent the telemetry. 1.4.0 and older used ONNX Runtime 1.27, which had none on Linux. The device id lived inside the container and is gone once the container is recreated.

| Variable | Default | What it does |
| --- | --- | --- |
| `ORT_DISABLE_TELEMETRY` | `1` | `0` lets ONNX Runtime send its telemetry to Microsoft again. |

### Internal service address {#internal-service-address}

The backend talks to its helper services (thumbnails, metadata, faces, tags, captions, OCR, search) over HTTP inside the container. They have no authentication, so they listen on `127.0.0.1` only and cannot be reached from outside the container.

| Variable | Default | What it does |
| --- | --- | --- |
| `SERVICE_HOST` | `127.0.0.1` | Address the helper services listen on. The backend always calls them on `127.0.0.1`, so there is rarely a reason to change it; anything else exposes unauthenticated services to whatever can reach that address. |

*Releases before 1.2.0 listen on `0.0.0.0`.*

<Since version="1.4.0" /> Each helper service has its own port. In Docker nothing else runs in the container, so they never need to move. On the [Windows standalone](windows-standalone.md) build and other installs without Docker, another program on the PC may already use one of them; the service then cannot start, the log and the **Services** list in the Admin area name the program holding the port, and one of these variables moves the service to a free port. Set it for the whole backend (every process reads it), not for one service alone.

| Variable | Default | Service |
| --- | --- | --- |
| `SIDECAR_PORT_IMAGE_SIMILARITY` | `8002` | Similar photos and the second step of semantic search |
| `SIDECAR_PORT_THUMBNAIL` | `8003` | Thumbnails of RAW files |
| `SIDECAR_PORT_FACE_RECOGNITION` | `8005` | Face detection and recognition |
| `SIDECAR_PORT_IMAGE_CAPTIONING` | `8007` | Captions |
| `SIDECAR_PORT_EXIF` | `8010` | Reading and writing metadata (ExifTool) |
| `SIDECAR_PORT_TAGS` | `8011` | Tags and search embeddings (OpenCLIP) |
| `SIDECAR_PORT_OCR` | `8012` | Text recognition |
| `SIDECAR_PORT_NATURE` | `8013` | <Since version="1.9.0" /> Animals and plants (nature pack, BioCLIP 2) |

A value that is not a port number between 1 and 65535 stops the backend with a message naming the variable. <Since version="1.7.0" /> The extra face services listen on `SIDECAR_PORT_FACE_RECOGNITION` plus 100, 200, ... up to 700 (see [Faces in parallel](#faces-in-parallel)); a port of another service among them stops the backend with a message naming both.

### Which Nextcloud servers may be contacted {#which-nextcloud-servers-may-be-contacted}

With the Nextcloud integration switched on, every user enters their own Nextcloud server address, and it is the backend that connects to it. So that this cannot be used to make the backend reach things only it can reach, LibrePhotos looks up the address before each connection and before saving it, and refuses it if the host name resolves to any of these:

- loopback addresses (`localhost`, `127.0.0.1`, `::1`), which would be the backend's own services
- link-local addresses (`169.254.0.0/16`, `fe80::/10`), which include the metadata endpoint of cloud providers
- unspecified, multicast and reserved addresses

Redirects from the Nextcloud server are checked the same way. Only `http://` and `https://` addresses are accepted.

Addresses on a private network - your LAN (`192.168.x.x`, `10.x.x.x`), a Docker network such as `http://nextcloud` in the same Compose project, a Tailscale address (`100.64.0.0/10`) or an IPv6 unique local address - are allowed, because that is where most self-hosted Nextcloud instances live.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `NEXTCLOUD_ALLOW_PRIVATE_ADDRESSES` | `nextcloudAllowPrivateAddresses` | `true` | Set it to `false` if users on your instance should only be able to connect to Nextcloud servers on the public internet, for example when you host LibrePhotos for people you do not know and do not want them to reach anything on your local network. |
| `NEXTCLOUD_CA_BUNDLE` | `nextcloudCaBundle` | _(empty)_ | <Since version="1.4.0" /> Path, inside the container, of a PEM file with the certificates to check Nextcloud servers against, for a Nextcloud with a self-signed certificate or one from your own certificate authority. Empty means the public certificate authorities. With a path set, only the certificates in the file are trusted for Nextcloud, and a missing or unreadable file stops browsing and scanning with a message naming this variable. Certificate checking cannot be switched off. See [Nextcloud with a self-signed certificate](../user-guide/library.md#nextcloud-with-a-self-signed-certificate). |

A Nextcloud on the same machine as LibrePhotos cannot be reached as `localhost`; use its Docker service name, or `host.docker.internal` for one running directly on the host.

### Logging {#logging}

The backend writes its log files into the directory named by `BASE_LOGS`. `librephotos.log` is the one to look at first (`ownphotos.log` in 1.3.0 and older, see [Upgrading](upgrading.md#log-file-renamed)); it is also downloadable from the Admin area (see [Internal files](../user-guide/internal-files.md) and [Library](../user-guide/library.md)).

| Variable | Default | What it does |
| --- | --- | --- |
| `BASE_LOGS` | `/logs/` | Directory the log files are written to. It is created on startup if it is missing; if it cannot be created the backend stops with an error naming the path it tried, rather than starting up with no log at all. With the bundled Compose setup you do not need to set this - the path inside the container is fixed at `/logs`, and the host directory behind it follows `data` from your `.env` (`${data}/logs:/logs`). Set it when you run the backend outside that setup, for example directly on the host. |
| `LOG_LEVEL` | `INFO` | Lowest level that gets written. One of `CRITICAL`, `ERROR`, `WARNING`, `INFO`, `DEBUG`. An unrecognised value falls back to `INFO` and says so in the log. |
| `LOG_LEVELS` | _(empty)_ | Per-logger overrides of `LOG_LEVEL`, as comma-separated `logger=LEVEL` pairs, for example `api.directory_watcher=DEBUG,nextcloud=WARNING`. Logger names are Python module paths, so a package name covers every module in it. A malformed entry is skipped and says so in the log. |
| `LOG_TO_CONSOLE` | `1` | Also send the log to the container's standard output, where `docker logs backend` (or `kubectl logs`) can read it. Set it to `0` to write only the file. Accepted "on" values are the same as for the feature switches above. |

`LOG_LEVEL=DEBUG` adds per-photo and per-request detail. That is what you want while reproducing a bug, but on a large library the file grows quickly - put it back afterwards. If you already know which part is misbehaving, `LOG_LEVELS=api.directory_watcher=DEBUG` (the scanner, in this example) keeps the rest of the log at its usual volume.

Keep `LOG_TO_CONSOLE` on if the log directory does not survive a restart. On Kubernetes `/logs` is often an `emptyDir`, and then standard output, kept by a cluster log collector, is the only copy of the log that can outlive the pod.

None of these is in the bundled `.env` file; pass them to the backend container directly:

```yaml
services:
  backend:
    environment:
      - LOG_LEVEL=DEBUG
```

:::warning
In 1.3.0 and older, `secret.key` lives in `BASE_LOGS`, next to the log files. Zipping that whole folder for a bug report hands out your Django secret key, which is what every session and token on your instance is signed with. Attach `ownphotos.log` by itself instead. Deleting `secret.key` is not a fix either: it logs every user out.

Releases after 1.3.0 keep the key in `protected_media` instead and move an existing `BASE_LOGS/secret.key` there on their first start; see [Internal files](../user-guide/internal-files.md).
:::

### Debug mode {#debug-mode}

| Variable | Default | What it does |
| --- | --- | --- |
| `DEBUG` | _(off)_ | Set to exactly `1` to run the development settings (`librephotos.settings.development`), with Django's debug mode on, which shows tracebacks to whoever gets an error, and uvicorn with `--reload`. `true` does not count. <Since version="1.7.0" /> The released images do not include the development tools (Silk under `/api/silk`); the development compose build adds them. The bundled Compose file sets `DEBUG=0`. |

This is for working on LibrePhotos, not for a server other people use.

### Data directory {#data-directory}

| Variable | Default | What it does |
| --- | --- | --- |
| `BASE_DATA` | `/` | The root of the data LibrePhotos keeps: `protected_media/` (thumbnails, converted videos and the machine learning models) and, with SQLite, `db/`. The containers use `/`; the Windows standalone app points it at its data folder. |
| `PHOTOS` | `$BASE_DATA/data` | The top folder a library may be scanned from: scan directories must be inside it. <Since version="1.8.0" /> The Windows and Mac apps set none: there, folders in your home folder and on every other drive can be chosen (see [Windows](windows-standalone.md#photo-folder) and [Mac](macos.md#photo-folder)) unless you set it or pass `--photos`. Up to 1.7.0 they used your home folder. |

### Windows and Mac app {#desktop-app}

| Variable | Default | What it does |
| --- | --- | --- |
| `LIBREPHOTOS_LANGUAGE` | _(the computer's language)_ | <Since version="1.8.0" /> The language of the tray menu or menu bar, the notifications, the message boxes and the start-up pages of the [Windows](windows-standalone.md#language) and [Mac](macos.md) apps: `en` or `de`. Any other value gets English. The language of LibrePhotos itself is in **Settings**. |
| `LIBREPHOTOS_OPEN_IN` | _(a window of its own)_ | <Since version="1.8.0" /> `browser` opens the [Windows](windows-standalone.md#app-window) and [Mac](macos.md#app-window) apps in a tab of your web browser instead of a window of their own, like `run --browser-tab`. Any other value gets the window. |

### Secret key {#secret-key}

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `SECRET_KEY` | `shhhhKey` | _(generated)_ | The Django secret key that signs sessions and tokens. Set it and LibrePhotos uses it. Leave it unset and the backend generates one and keeps it in `secret.key` in `protected_media` (in the logs directory in 1.3.0 and older; a newer release moves it on its first start, see [Internal files](../user-guide/internal-files.md)). Changing the key signs every user out. |

### Telling LibrePhotos its own public address {#telling-librephotos-its-own-public-address}

`FRONTEND_BASE_URL` is the URL your users actually browse to, for example `https://photos.example.com` (no trailing slash). Leave it unset and LibrePhotos falls back to the origin each request appears to have arrived on.

That fallback is wrong behind the bundled proxy, which forwards `/api/` to the backend with the `Host` header rewritten to `backend` — a name that only resolves inside the Docker network. The rewrite is deliberate (it means Django's host validation passes whatever domain you use), but it does mean the backend cannot work out its own public address on its own.

So set this whenever LibrePhotos has to hand a URL to something outside the container:

- **Password-reset emails** — the link in the email. Without it the fallback can produce a link pointing at `http://backend/...`, which no mail recipient can open. The unified and standalone images accept any `Host` header, so there the request's origin is only used when it is listed in `CSRF_TRUSTED_ORIGINS`; otherwise no reset email is sent and the backend log asks for `FRONTEND_BASE_URL`. A link built from a `Host` header the requester chose would hand the reset token to whatever site they named.
- **Single sign-on** — the OAuth `redirect_uri` sent to your identity provider, which the browser has to follow and the provider has to recognise. SSO refuses to start rather than send a broken one, so this is effectively required for [OIDC](../user-guide/settings/single-sign-on.md).

### Outgoing email {#outgoing-email}

The mail server itself is set in the app, under Admin area → Site settings → Email. The variable here only supplies a default. The password-reset rate limit is under [Sign-in rate limits](#sign-in-rate-limits).

| Variable | Default | What it does |
| --- | --- | --- |
| `DEFAULT_FROM_EMAIL` | `LibrePhotos <no-reply@localhost>` | The sender address for mail when the Email settings have no From address. A From address saved there takes precedence. |

### Sign-in rate limits {#sign-in-rate-limits}

<Since version="1.4.0" /> Up to 1.3.0, only the password-reset request was rate limited.

Signing in, refreshing a token, setting a new password from a reset link and signing up are rate limited per client. A client that goes over a limit gets `429 Too Many Requests` with a `Retry-After` header until its counter runs out. Sign-in counts per client address and username together, so people who share an address (a household behind one router) only use up each other's attempts at the same account, and someone guessing passwords for one account does not lock the others out. An admin adding users in the user editor is not limited. Wrong passwords in Basic auth requests (`curl -u`) come out of the same per-address-and-username budget as sign-in; requests with the right password are not counted. <Since version="1.8.0" /> So do failed sign-ins to the Django admin (`/api/django-admin/`).

| Variable | Default | What it limits |
| --- | --- | --- |
| `AUTH_THROTTLE_RATE` | `10/minute` | Sign-in (`/api/auth/token/obtain/`), failed sign-ins to the Django admin and wrong passwords in Basic auth requests, together, per address and username; setting the new password from a reset link; sign-up and first-time setup. |
| `TOKEN_REFRESH_THROTTLE_RATE` | `60/minute` | `/api/auth/token/refresh/`, per address. Every open tab and the mobile app refresh their token every few minutes, and a refused refresh signs the web app out, so keep this well above the number of devices behind one address. |
| `CURRENT_PASSWORD_THROTTLE_RATE` | `10/hour` | <Since version="1.8.0" /> Wrong current passwords when you change your own password or email address (Settings > Profile, `PATCH /api/user/<id>/`, and the Django admin's **Change password**), per sign-in, whatever address they come from. Each sign-in of the account (a browser, the mobile app, a script's token) has its own budget, so a copied token that uses its budget up does not keep the owner's other sign-ins from changing the password. Only wrong ones are counted, and sign-ins are not. Once a budget is spent, the change is refused in that sign-in, also with the right password, until the hour moves on. |
| `CURRENT_PASSWORD_ACCOUNT_THROTTLE_RATE` | `30/hour` | <Since version="1.8.0" /> The same wrong current passwords, counted for the whole account across all its sign-ins: the cap for several copied tokens at once. |
| `PASSWORD_RESET_THROTTLE_RATE` | `5/hour` | Requesting a password-reset email, per address. |
| `PUBLIC_GALLERY_THROTTLE_RATE` | `300/minute` | <Since version="1.5.0" /> The [public gallery](../user-guide/sharing.md#public-gallery)'s answers, per signed-in user and, for visitors who are not signed in, per address. A visitor scrolling the timeline asks for one page of photos per day on screen. |
| `NUM_PROXIES` | `1` (Compose, Kubernetes); `0` ([unified image](unified-deployment.md), [Windows standalone](windows-standalone.md)) | How many reverse proxies in front of the backend append the client address to `X-Forwarded-For`. See below. |

<Since version="1.8.0" /> The Compose files pass these on from `.env` as `authThrottleRate`, `tokenRefreshThrottleRate`, `currentPasswordThrottleRate`, `currentPasswordAccountThrottleRate` and `publicGalleryThrottleRate`. Up to 1.7.0 they did not, and only the defaults applied there.

A rate is a number, a slash and `second`, `minute`, `hour` or `day` (only the first letter counts, so `10/m` works too).

The backend counts per client address, which it takes from the `X-Forwarded-For` header: the entry the proxy closest to it added, `NUM_PROXIES` entries from the end. Entries before that were written by the client and are ignored, so a client cannot pick its own address. Set it to match your setup:

- **Bundled Compose setup**: `1`, the default. The proxy container appends the client address.
- **Your own reverse proxy (Traefik, Caddy, nginx, a load balancer) in front of the bundled proxy**: `2`, as long as your proxy also appends to `X-Forwarded-For` (they all do by default). The Kubernetes manifests set `2` for the ingress controller in front of the proxy container.
- **Unified image or Windows standalone reached directly**: `0`, their default. The address of the connection is used and the header is ignored.
- **Unified image behind your own reverse proxy**: `1`.

With a value that is too low, every client shows up with your proxy's address and shares its counters, so the limits are reached sooner; sign-in still counts each username separately. With a value that is too high, clients can choose the address they are counted under and get around the limits.

The counters are kept in the memory of each backend process. With `WEB_CONCURRENCY` above 1, each process counts on its own, so a client gets up to that many times the rate before every process refuses it, and a restart of the backend starts every counter again.

<Since version="1.8.0" /> Password checks are counted when they start, not when they fail: sign-ins to the Django admin, Basic auth requests and current-password checks each take one attempt from the budget first, and a check whose password was right gives it back. Sign-in at `/api/auth/token/obtain/` counts every attempt, right or wrong, as before. So guesses sent all at once cannot run more checks than the budget allows. These budgets run from the first counted attempt for the length of the rate's window (a minute for `10/minute`), then start again. A script that sends more Basic auth requests at the same moment than the budget allows gets `429` for the extra ones, even with the right password. With `WEB_CONCURRENCY` set to N, each of the N backend processes has its own counters, so the real limit is N times the rate.

### Trusted origins for the Django admin {#trusted-origins-for-the-django-admin}

`CSRF_TRUSTED_ORIGINS` (`csrfTrustedOrigins` in `.env`) lists the addresses the Django admin at `/api/django-admin/` accepts logins from. Set it to the URL your users browse to, including the scheme, for example `https://photos.example.com`. Several origins are separated by commas:

```bash
csrfTrustedOrigins=https://photos.example.com,https://photos.internal.lan
```

Each entry must match the address in the browser exactly, scheme and port included. The photo app itself authenticates with JWT and is not affected by this setting.

:::note
Releases before 1.2.0 treated the whole value as a single origin, so a comma-separated list only worked with the [unified image](unified-deployment.md).
:::

<Since version="1.8.0" /> The backend image serves the Django admin's styles and scripts itself, under `/api/static/`, so the admin looks right in the Compose and Kubernetes setups without extra proxy rules. Up to 1.7.0 only the [unified image](unified-deployment.md) served them, and the admin of the other setups showed up without its styles.

### Secure auth cookies {#secure-auth-cookies}

<Since version="1.4.0" /> Up to 1.3.0, the auth cookies were never `Secure`.

| Variable | Default | What it does |
| --- | --- | --- |
| `AUTH_COOKIE_SECURE` | `0` | Gives the sign-in cookies (`jwt`, and `access`/`refresh` after an SSO login) the `Secure` flag, so the browser sends them over HTTPS only. |

The backend already marks the cookies `Secure` when a request reaches it over HTTPS. Behind the bundled proxy it never does: the proxy talks plain HTTP to the backend and forwards its own scheme, which is `http` when your reverse proxy in front of it terminates TLS, and the backend does not trust a forwarded scheme anyway (Django's `SECURE_PROXY_SSL_HEADER` is not set). So:

- **Reached only over HTTPS** (a domain behind Traefik, Caddy, nginx or a tunnel): set `AUTH_COOKIE_SECURE=1` on the backend container.
- **Reached over plain HTTP**, also only sometimes (`http://192.168.1.10` on the LAN): leave it off. Browsers refuse a `Secure` cookie over plain HTTP; signing in still works, but photos and videos stop loading.

The other flags are fixed: see [Cookie flags](../user-guide/api-authentication.md#cookie-flags).

### Sign-in sessions {#sign-in-sessions}

How long a sign-in lasts. Every sign-in uses an access token that expires after 5 minutes and is renewed in the background with a refresh token; when the refresh token expires, the user has to sign in again.

| Variable | Default | What it does |
| --- | --- | --- |
| `REFRESH_TOKEN_DAYS` | `7` | Days the refresh token of a normal sign-in lasts. In the browser such a sign-in also ends when the browser is closed. |
| `REMEMBER_ME_DAYS` | `30` | Days a sign-in with **Remember me** ticked lasts, closing the browser included. `0` removes the checkbox from the login page. |

<Since version="1.5.0" /> Up to 1.4.0 there was no **Remember me**: every browser sign-in ended when the browser was closed or after `REFRESH_TOKEN_DAYS`.

Single sign-on always signs in like a normal sign-in. A sign-in does not get longer by being used: after `REMEMBER_ME_DAYS` the user signs in again. Logging out ends a remembered sign-in on that browser at once.

### Single sign-on in the mobile app {#mobile-sso-redirects}

<Since version="1.9.0" />

| Variable | Default | What it does |
| --- | --- | --- |
| `MOBILE_SSO_REDIRECTS` | `librephotos://` | Comma-separated app addresses the server may send the mobile app's [single sign-on](../user-guide/settings/single-sign-on.md#mobile-app) back to. An entry with only a scheme (`librephotos://`) allows every address of that scheme; one with a host (`exp://192.168.1.20:8081`) allows only that host and port. Web addresses (`http`, `https`) are never allowed. Empty turns single sign-on in the app off. The desktop app needs no entry: see `DESKTOP_SSO_LOOPBACK`. |
| `DESKTOP_SSO_LOOPBACK` | `true` | <Since version="1.9.0" /> Lets the [desktop app](../user-guide/settings/single-sign-on.md#desktop-app)'s single sign-on come back to `http://127.0.0.1:<port>/sso` on the user's own computer. `false` turns single sign-on in the desktop app off; signing in with a password still works. |

### Database password {#database-password}

`DB_PASS` (`dbPass` in `.env`) is the password of the PostgreSQL user in `DB_USER`. The bundled Compose file, the unified image instructions and the Kubernetes manifests all pass it. If it is missing, the backend still falls back to the old built-in default password so existing installs keep starting, but it now logs a `librephotos.W001` warning on every start (in the `migrate` output). Set `DB_PASS` explicitly to silence it; the fallback may be removed in a future release.

### Database connection {#database-connection}

These describe the PostgreSQL server. The bundled `.env` sets the first three; `DB_PORT` is not in it.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `DB_HOST` | `dbHost` | `db` | Host name of the PostgreSQL server. The bundled Compose file uses the `db` service. |
| `DB_PORT` | _(none)_ | `5432` | Port of the PostgreSQL server. |
| `DB_NAME` | `dbName` | `db` | Name of the database. |
| `DB_USER` | `dbUser` | `docker` | The user the backend connects as. Its password is `DB_PASS`. |

<Since version="1.7.0" /> The backend turns off PostgreSQL's JIT compiler for its own connections (`-c jit=off`). The queries LibrePhotos runs take milliseconds, and JIT spent up to a second compiling some of them: on a library of 19,000 photos the library counts the web app asks for when it opens took 1.1 s instead of 0.1 s. Other clients of the same PostgreSQL server keep the server's setting. PgBouncer in front of PostgreSQL refuses a startup parameter it does not handle unless `ignore_startup_parameters` lists it; with `options` listed there the backend connects and JIT stays at the server's setting.

### Single-container image {#single-container-image}

The single-container image (see [Unified deployment](unified-deployment.md)) has three variables of its own. The Compose stack sets `DB_BACKEND=postgresql` and leaves the others unset.

| Variable | Default | What it does |
| --- | --- | --- |
| `SERVE_FRONTEND` | _(off)_ | `true` makes the image serve the web app from Django on port 8001, with no proxy in front. Its entrypoint then uses the no-proxy settings. |
| `DB_BACKEND` | `sqlite` | `sqlite` keeps the database in `BASE_DATA/db`; `postgresql` connects with the `DB_*` variables above. The Compose stack always uses PostgreSQL. |
| `DB_BACKUP_KEEP` | `3` | <Since version="1.4.0" /> With SQLite, how many of the database backups made before a migration stay in `BASE_DATA/db/backups`; older ones are deleted. Applies to the [Windows standalone](windows-standalone.md) build too. See [Automatic backups](upgrading.md#sqlite-backups). |

### Demo mode {#demo-mode}

`DEMO_SITE=true` runs LibrePhotos as a public, view-only demo. It is off unless set to `true`, `1`, `yes` or `on`. (Before 1.2.0, any value other than exactly `False` - including `false`, `0` or an empty value - switched demo mode on.) See [Running a public demo](demo-site.md) for a complete setup.

<Since version="1.7.0" /> Up to 1.6.0, demo mode only ignored password changes. Now the server refuses every change with a 403 (error code `demo_site_read_only`): uploads, scans, edits, deletes, sharing, settings and user admin, for every account, admins included. Only signing in and out still work. The web app shows a **Demo, view only** badge and hides upload, selecting, editing, sharing and delete. The container starts no background workers and of the machine learning services only those in `DEMO_SERVICES`, so it idles low.

| Variable | Default | What it does |
| --- | --- | --- |
| `DEMO_USERNAME` | _(empty)_ | <Since version="1.7.0" /> With `DEMO_SITE`, the account the login page fills in. Create it before you switch demo mode on: nothing can be created afterwards. |
| `DEMO_PASSWORD` | _(empty)_ | <Since version="1.7.0" /> With `DEMO_SITE`, that account's password. The login page shows it, and so does `/api/sitesettings` to anyone, so never reuse a real password. |
| `DEMO_SERVICES` | `image_similarity` | <Since version="1.7.0" /> With `DEMO_SITE`, the services the entrypoint still starts, separated by spaces or commas. The default keeps Similar photos working; add `tags` for search by meaning (about 1 GB more memory). Set it empty to start none. |

### Hosting under a sub-path (subdirectory) {#hosting-under-a-sub-path-subdirectory}

By default LibrePhotos is served from the root of a domain (e.g. `https://photos.example.com/`). If you need to host it under a sub-path instead (e.g. `https://example.com/photos/`), the frontend has to know that base path.

The frontend reads it from the `VITE_PUBLIC_URL` build-time variable. It sets the base path the app's static assets are loaded from and the prefix its API calls are made against, and defaults to `/`. (`PUBLIC_URL` is also read by `vite.config.ts`, but only for the asset paths — set it on its own and the app's API calls still point at the domain root and fail, so use `VITE_PUBLIC_URL`.)

Because it is applied when the frontend is **built**, the prebuilt images are served from `/`. To use a sub-path you need to build the frontend yourself with the variable set, for example:

```bash
# building the frontend directly
VITE_PUBLIC_URL=/photos yarn build
```

:::note
Do not add a trailing slash: use `/photos`, not `/photos/`. The app joins this value directly with `/api` and `/login`, so a trailing slash produces doubled paths such as `/photos//api`. Vite adds the slash it needs for the asset URLs on its own.
:::

The bundled proxy — not the frontend container — is the one published to the host (on `httpPort`, `3000` by default), and its nginx config matches `/api`, `/media` and the other backend paths anchored at the root. So an outer reverse proxy has to strip the sub-path before handing requests on to it, for example:

```nginx
location /photos/ {
  # the trailing slash on proxy_pass strips the /photos/ prefix
  proxy_pass http://127.0.0.1:3000/;
}
```

Alternatively, re-anchor the location blocks in `deploy/docker/proxy/nginx.conf` under the sub-path yourself.

:::warning
Sub-path hosting is not fully working today. `VITE_PUBLIC_URL` re-bases the assets and the API calls, but the client-side router (`apps/frontend/src/App.tsx`) is created without a matching base path, so once the app has loaded its in-browser routes are still matched against root-relative paths and navigation breaks. Fixing this needs a change in the frontend, not just the build variable.
:::

### Changing the container names {#changing-the-container-names}

Container names are set directly in `docker-compose.yml` through the `container_name` keys (`proxy`, `db`, `frontend` and `backend`). Edit those values if you want different names, for example when running more than one LibrePhotos stack on the same host:

```yaml
services:
  backend:
    container_name: myphotos-backend
```

These are the names you pass to `docker exec`, `docker logs` and similar commands.

They are separate from the **service** names — the `proxy:`, `db:`, `frontend:` and `backend:` keys themselves — which the containers use to reach each other over the Compose network. The bundled proxy resolves `frontend` and `backend` by service name, so leave those keys as they are.

:::note
Older guides mention a `make rename` helper that rewrote these names from your `.env` file. It was removed together with `deploy/Makefile`; edit `docker-compose.yml` directly instead.
:::

### Backend host name and proxy user IDs {#backend-host-name-and-proxy-user-ids}

| Variable | Default | What it does |
| --- | --- | --- |
| `BACKEND_HOST` | `backend` | The host name the bundled proxy gives the backend in the `Host` header. Django accepts it in `ALLOWED_HOSTS`, and requests carrying it count as coming from inside the deployment. Change it only together with the `backend` service name, which the proxy resolves. |
| `WEBSERVER_UID` | `101` | The user ID the proxy's nginx runs as inside its container. The media diagnostics use it to explain why a file cannot be served. |
| `WEBSERVER_GID` | `101` | The group ID, as `WEBSERVER_UID`. Set both only if you rebuilt the proxy to run as another user. The Kubernetes config sets `65534`, the user the Pod runs as. |

### Old environment variables {#old-environment-variables}

These are now site settings: setting them here only supplies the default used on the first set-up, after which the value lives in the site settings and any change you make there takes precedence.

```bash
# Comma delimited list of patterns to ignore (e.g. "@eaDir,#recycle" for synology devices)
skipPatterns=
# Allow uploading files
allowUpload=true
# Where place names come from: exiftool (offline, the default), nominatim,
# mapbox, maptiler, tomtom or opencage.
mapApiProvider=exiftool
# API key for the geocoding map provider. Only needed if you switch the provider
# to Mapbox, MapTiler, TomTom or OpenCage; ExifTool and Nominatim
# (OpenStreetMap) need no key.
mapApiKey=
```

The same settings have environment variables, which set the first-run default in the same way:

| Variable | `.env` key | Default | What it does on the first set-up |
| --- | --- | --- | --- |
| `SKIP_PATTERNS` | `skipPatterns` | _(empty)_ | The patterns of files and folders to ignore, as in the example above. |
| `ALLOW_UPLOAD` | `allowUpload` | `true` | Whether uploads are allowed. An empty value leaves them allowed. |
| `MAPBOX_API_KEY` | `mapApiKey` | _(empty)_ | The key for the geocoding provider, as in the example above. |
| `MAP_API_PROVIDER` | `mapApiProvider` | `exiftool` | The geocoding provider: `exiftool` (offline, no key needed), `nominatim` (no key needed), `mapbox`, `maptiler`, `tomtom` or `opencage`. It applies only until the setting is first stored, which happens with the first place lookup or a save in Site settings, so changing it on an install that has already geocoded photos does nothing: change **Map provider** in Site settings instead. <Since version="1.4.0" /> The default was `nominatim` up to 1.3.0, and the compose files did not pass it on. |
| `MAP_TILE_PROVIDER` | _(none)_ | `photoprism` | The map background behind the photo pins. You can change it afterwards in Site settings, without a restart. |
| `GEOCODE_LANGUAGE` | _(none)_ | _(empty)_ | <Since version="1.5.0" /> The language online map providers name places in: a code such as `de` or `pt-BR`, or for Nominatim a list in order of preference such as `de,en`. Empty asks for the provider's default, as before. Mapbox and ExifTool ignore it. You can change it afterwards in Site settings, as **Place name language**; see [Place names in your language](../user-guide/places.md#place-names-in-your-language). |

### Removed variables {#removed-variables}

<Since version="1.4.0" /> `DEFAULT_FAVORITE_MIN_RATING` no longer exists as a variable. Up to 1.3.0 it set the rating a photo needs to count as a favourite for users created afterwards (default `4`). It is now always `4`, and a value you set is ignored. Users who already exist keep their own value, which they change under Settings, in **Stars that make a favorite** (see [Settings](../user-guide/settings/index.md)). If your `.env` sets it, you can remove the line. A value other than `4` also made the models disagree with the database migrations; that no longer happens.

### Admin account variables {#admin-account-variables}

`userName`, `userPass` and `adminEmail` are **not** site settings. They are still live environment variables, wired to `ADMIN_USERNAME`, `ADMIN_PASSWORD` and `ADMIN_EMAIL` in `docker-compose.yml`:

```bash
# Username for the Administrator login.
userName=admin
# Password for the administrative user you set above.
userPass=admin
# Email for the administrative user.
adminEmail=admin@example.com
```

Whenever both `userName` and `userPass` are set, the entrypoint runs `createadmin` on **every** container start. All images do this the same way, including the single-container image:

- On the first start it creates the superuser. The username is lower-cased, and `adminEmail` is used for the account. A blank `adminEmail` creates the account without an address; you can add one in the UI later.
- On every later start the existing user's password is overwritten with `userPass`. Leaving `userPass` set therefore resets the admin password on each restart: a password you changed in the UI will not survive a `docker compose restart`. This is the same behaviour described under [How to change the admin password, when you can't log in](../user-guide/managing-users.md#change-admin-password). <Since version="1.8.0" /> If several accounts have that name in different cases, it is the superuser's password that is set.
- `adminEmail` is only applied when the account is first created; on later starts `createadmin` ignores it (and says so in the log when it differs), so the address you set in the UI stays. Releases up to 1.3.0 had the single-container image write `adminEmail` to the account on every start, clearing the address when `adminEmail` was blank.

To stop the password from being reset, clear `userPass` (or `userName`): the entrypoint then skips `createadmin`. Releases up to 1.3.0 still ran it with only `userName` set, and it aborted on each start with "Admin password cannot be empty".
