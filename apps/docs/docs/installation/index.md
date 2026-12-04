---
title: "Installation"
description: "Every way to install LibrePhotos: the programs for Windows and Mac, and Docker for a NAS or a server."
sidebar_position: 2
---

# Installation

:::tip Not sure which one you need?
[**Which program do I need?**](/download) asks two or three short questions and gives you the right download.
It also compares LibrePhotos with [LibrePhotos Viewer](/viewer) and the phone.
:::

| Your computer | What to install | Good to know |
| --- | --- | --- |
| Windows PC | [LibrePhotos for Windows](windows-standalone.md) | An installer. No Docker, no administrator rights. |
| Mac with an Apple chip (M1 or newer) | [LibrePhotos Server for Mac](macos.md) <Since version="1.7.0" /> | An app with a menu bar icon. No Docker |
| Mac with an Intel chip | [Docker](#docker) | LibrePhotos itself only runs there with Docker. The [Viewer](/viewer) works |
| NAS, Linux or a server | [Docker](#docker) | For a computer that is always on, and for several people |

## With Docker {#docker}

For people who know Docker. There are two setups, and guides for two platforms:

- [Single container](unified-deployment.md): one container with everything in it. The simplest way with Docker,
  with the built-in SQLite database or a PostgreSQL of your own, also behind your own reverse proxy.
- [Standard Docker setup](standard-install.md): Docker Compose with separate containers for the web app, the
  backend, PostgreSQL and an nginx proxy. Choose it for busy servers, or when you want nginx in front.
- [Unraid](unraid.md): Docker Compose on an Unraid NAS.
- [Kubernetes](https://github.com/LibrePhotos/librephotos/tree/dev/deploy/k8s#kubernetes-installation): Kustomize
  manifests in `deploy/k8s`, with their own install and upgrade steps.

:::note
<Since version="1.5.0" /> The single container runs the machine learning models on an Intel, AMD or NVIDIA GPU like the standard setup does: give its container the same settings as the `backend` service in [Utilizing GPU Acceleration](environment-variables.md#utilizing-gpu-acceleration). Up to 1.4.0 it was CPU-only, and GPU acceleration needed the standard setup with the NVIDIA-only `reallibrephotos/librephotos-gpu` image.
:::
