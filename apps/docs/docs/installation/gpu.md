---
title: "GPU acceleration"
description: "Run the machine learning models of LibrePhotos on an Intel, AMD or NVIDIA GPU in Docker, and check that it works."
---

:::info For administrators
The Windows and Mac programs work without any of these settings. This page is for people who run LibrePhotos with Docker or change how it starts.
:::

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

<Since version="1.8.0" /> The image now includes `libXext`, a library NVIDIA's Vulkan driver (`libGLX_nvidia.so.0`) needs.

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

## Which device the models run on {#which-device-the-models-run-on}

Every machine learning model runs on ONNX Runtime. The models use CUDA when the installed ONNX Runtime is a CUDA build (`onnxruntime-gpu`, which the images do not ship), then WebGPU when it found a GPU, then the CPU.

| Variable | Default | What it does |
| --- | --- | --- |
| `ONNX_PROVIDERS` | CUDA if available, then WebGPU if it found a GPU, then CPU | Comma-separated ONNX Runtime execution providers, most preferred first; the first one decides the device. `CPUExecutionProvider` keeps the models off the GPU, for example to leave it to another application, and skips the GPU check. Names the installed ONNX Runtime does not offer are skipped. |
| `ONNX_INTRA_OP_THREADS` | ONNX Runtime's default (one per physical core) | How many threads one model may use at a time. See [Threads per model](cpu-and-memory.md#threads-per-model). |
| `CUDA_VISIBLE_DEVICES` | `0` when the container has `nvidia-smi` | Which GPUs CUDA may use, as a comma-separated list of indices (`1`, `0,1`). The entrypoint prints `nvidia-smi` and sets `0` unless you set it; releases up to 1.3.0 always set `0` in the GPU image. |

None of them is in the bundled `.env` file; pass them to the backend container directly:

```yaml
services:
  backend:
    environment:
      - ONNX_PROVIDERS=CPUExecutionProvider
```

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- The image lacked `libXext.so.6`, so Vulkan could not load NVIDIA's driver even when the toolkit had mounted it, and the models ran on the CPU. With `VK_LOADER_DEBUG=error` set on the `backend` service, the Vulkan loader reports `libXext.so.6: cannot open shared object file` ([#3112](https://github.com/LibrePhotos/librephotos/issues/3112)).

**Before 1.2.0**

- Every model ran on the CPU, even in the GPU image.
