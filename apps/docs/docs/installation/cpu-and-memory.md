---
title: "CPU and memory"
description: "How many background workers and face services LibrePhotos runs, and how to limit the CPU and memory it uses."
---

:::info For administrators
The Windows and Mac programs work without any of these settings. This page is for people who run LibrePhotos with Docker or change how it starts.
:::

The backend container runs two things: **uvicorn**, which answers API requests, and a pool of **background workers**, which scan your library — thumbnails, face detection, captioning. Almost all of the CPU and memory LibrePhotos uses goes to the background workers.

<Since version="1.7.0" /> LibrePhotos picks the number of workers itself, from what the container may use: the cores and memory of a Docker `cpus:`/`mem_limit:` or Kubernetes limit (cgroup v1 or v2), not the host's. How many it aims for is the **Parallel workers** choice in the admin area:

- **Gentle**: one worker. Scanning is slow, the machine stays fully usable.
- **Balanced** (the default): half the cores, at most 4.
- **Fast first import**: all cores but one, at most 8, until the first import is done; then it switches back to Balanced by itself.

Each choice is then held to the memory it may use, out of 60 % of the available memory (80 % for Fast), counting what LibrePhotos itself already holds as available to it. The budget adds up what runs: about 300 MB for the web server, the helper services that are switched on (metadata 150 MB, RAW thumbnails 150 MB, similar photos 120 MB, tags and search 700 MB, captions 1.1 GB, text recognition 400, 550 or 950 MB for PP-OCRv6 Tiny, Small or Medium), the face services (see [Faces in parallel](#faces-in-parallel)) and 600 MB per worker. On SQLite at most 4 workers run, since SQLite has one writer. At least one always runs; when even that does not fit, the admin area says so. Only the workers of the current choice run, so an idle Balanced server holds the memory of 4 workers, not of the 8 that Fast first import may start. When the container runs low on memory, LibrePhotos stops one idle worker at a time, which gives its memory back, and starts them again once a whole worker fits again (600 MB above the low-memory mark), without a restart. A worker above 1.5 GB is stopped and replaced, and its task runs again.

To set the number yourself, use `workerConcurrency` in your `.env` (the variable it fills in is `WORKER_CONCURRENCY`); it wins over the choice in the admin area:

```bash
# One background worker
workerConcurrency=1
```

## Faces in parallel {#faces-in-parallel}

<Since version="1.7.0" /> Scan Faces runs on the heavy workers, and each heavy worker gets a face service of its own, so the workers do not wait for each other's photos. How many run is not a number you set: LibrePhotos works it out with the workers, from the memory budget above and, on a GPU, the GPU's memory:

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

## If you also want a hard cap {#if-you-also-want-a-hard-cap}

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

## Threads per model {#threads-per-model}

Each machine learning service is a separate process, and by default each model in it may use one thread per physical core. With several of them busy during a scan they compete for the same cores. `ONNX_INTRA_OP_THREADS` caps every model at that many threads (`0` or unset keeps the default), which pairs well with a `cpus:` limit: set it to the number of cores you give the container, or fewer. <Since version="1.5.0" /> The face recognition models follow it too; up to 1.4.0 the library that loads them did not pass the setting through.

## Memory the models keep between photos {#memory-the-models-keep-between-photos}

ONNX Runtime keeps a memory arena per model: once a model has needed a buffer, it holds on to it for as long as the model stays loaded. For text recognition (OCR) and captioning, whose input sizes change from photo to photo, that kept the memory of the largest photo they ever saw, several hundred MB each. Since 1.3.0 those two run without the arena, which costs a few percent of their speed; the other models keep it. `ONNX_CPU_ARENA=1` gives every model the arena again, `ONNX_CPU_ARENA=0` takes it from every model. <Since version="1.5.0" /> That includes the face recognition models, which kept their default up to 1.4.0.

The services also start with `OPENBLAS_NUM_THREADS=1` unless you set it: they do their heavy work in ONNX Runtime, and otherwise every one of them reserved buffers for a thread per core.

<Since version="1.7.0" /> The Docker images start every process with two settings of glibc's memory allocator unless you set them: `MALLOC_ARENA_MAX=2` (at most two heaps per process instead of eight per core, each of which kept its own free memory) and `MALLOC_MMAP_THRESHOLD_=131072` (a buffer of 128 KB or more, a decoded photo, a thumbnail, an ONNX Runtime tensor, comes from the system and goes back to it when freed, where glibc otherwise raised this limit to 32 MB after the first large buffer and kept the freed ones in the heap). Measured on a scan of 159 files on 12 cores with four workers, the container's peak went from 3.25 GB to 2.33 GB in the same time; the workers, the Things service and the thumbnail service each held about a third less. Set either to an empty value to get glibc's default back.

:::warning
Do not cap the container so hard that the first scan cannot finish. Face detection and captioning load sizeable models; below roughly 2 GB of memory the backend will be killed by the kernel — and *that* really is an out-of-memory kill.
:::

## Requests at the same time {#requests-at-the-same-time}

Two settings size the web API, separately from the background workers. `WEB_CONCURRENCY` is the number of uvicorn worker processes that answer requests. The bundled `.env` sets it through `gunniWorkers` (default `2`); the backend image defaults to `1` and the single-container image to `4`. `WEB_THREADS` (default `16`) is how many requests each worker serves at once, each holding a thread while it runs. With more than one worker, each is restarted after `WEB_MAX_REQUESTS` requests.

<Since version="1.7.0" /> In the Docker images (Linux) with more than one worker, the web server loads Django and every route once and forks its workers from that process (`python -m librephotos.web_server`, a thin launcher around uvicorn), so the workers share the memory of the loaded code instead of each loading its own copy: the parent holds about 105 MB and each further worker about 15 MB of its own at idle and about 95 MB after a load test, where up to 1.6.0 every worker took about 110 MB at idle. See [Memory of the Django processes](../development/contribution/backend/memory.md). A worker restarted after `WEB_MAX_REQUESTS` is forked again from the same parent. With one worker, `--reload` (`DEBUG=1`) and on Windows and macOS uvicorn starts as before.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `WEB_CONCURRENCY` | `gunniWorkers` | `1` (backend image), `4` (single-container image) | Number of uvicorn worker processes. Above `1` each worker is recycled after `WEB_MAX_REQUESTS` requests, so a recycled one never takes the whole API down. |
| `WEB_MAX_REQUESTS` | _(none)_ | `10000` | With more than one worker, the requests a worker answers before it is restarted, plus a random extra of up to a tenth, so the workers do not restart at the same moment. <Since version="1.7.0" /> Up to 1.6.0 the default was `50` in the backend image and `2000` in the single-container image, and all workers restarted together: opening the web app alone is about 70 requests, and a busy server spent much of its CPU starting workers again and answered some requests with 502 meanwhile. |
| `WEB_THREADS` | _(none)_ | `16` | Requests one uvicorn worker serves at the same time; further requests wait for a free thread. |

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.6.0**

- There was one worker per core of the host, whatever the container limit.
- [Faces in parallel](#faces-in-parallel): There was one face service, and every worker waited for it.
