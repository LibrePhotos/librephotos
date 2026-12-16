---
title: "Installation"
description: "How to install LibrePhotos: the programs for Windows, Mac and Linux first, and Docker for a NAS or a server."
sidebar_position: 2
---

# How do I install LibrePhotos?

:::tip Not sure which one you need?
[**Which program do I need?**](/download) asks two or three short questions and gives you the right download.
It also compares LibrePhotos with [LibrePhotos Viewer](/viewer) and the phone.
:::

## For my own computer {#own-computer}

Most people install LibrePhotos on the computer where their photos are. You need no other software for it.

| Your computer | What to install | Good to know |
| --- | --- | --- |
| Windows PC | [LibrePhotos for Windows](windows-standalone.md) | An installer, like other programs. |
| Mac with an Apple chip (M1 or newer) | [LibrePhotos for Mac](macos.md) <Since version="1.7.0" /> | An app for the Applications folder. |
| Mac with an Intel chip | [LibrePhotos Viewer](/viewer), or [Docker](#docker) | The Mac program does not run on these Macs. The Viewer does, but it cannot search by what is in a photo. |
| Linux | [LibrePhotos for Linux](linux.md) <Since version="1.9.0" /> | One command in a terminal. It then updates itself. |

### Which chip does my Mac have? {#mac-chip}

Click the Apple menu at the top left of the screen and choose **About This Mac**. Next to **Chip** it says
**Apple M1**, **M2** or newer: that is an Apple chip. If it says **Processor** and **Intel**, your Mac has an Intel
chip.

### What happens after I install it? {#after-installing}

1. LibrePhotos opens in a window of its own. Your photos stay on your computer.
   The first start takes a minute or two.

   ![The page LibrePhotos shows at its first start: LibrePhotos is getting ready. This is the first start. It takes a minute or two. LibrePhotos then opens here by itself.](/img/guide/first-start-getting-ready.webp)

2. <Since version="1.8.0" /> LibrePhotos asks what you would like to do, your name, and where your photos are. These are three short
   questions.

   ![The first question: What would you like to do with your photos? Find my photos again, See them on my phone too, or Share them with my family](/img/guide/first-start-question.webp)

3. <Since version="1.8.0" /> LibrePhotos reads your photos. The first ones appear after a few seconds, the others follow by themselves.

[First steps](../user-guide/first-steps.md) goes on from there.

### Does LibrePhotos upload my photos? {#uploads}

No. LibrePhotos reads your photos where they are and does not move, copy or upload them. It downloads what it needs
to recognise what is in your photos once from the internet. After that, your photos and the search also work
without an internet connection.

## For a NAS or a server, with Docker {#docker}

This part is for people who know Docker. Choose it for a computer that is always on, for several people, or for a
Mac with an Intel chip. There are two setups, and guides for two platforms:

- [Single container](unified-deployment.md): one container with everything in it. The simplest way with Docker,
  with the built-in SQLite database or a PostgreSQL of your own, also behind your own reverse proxy.
- [Standard Docker setup](standard-install.md): Docker Compose with separate containers for the web app, the
  backend, PostgreSQL and an nginx proxy. Choose it for busy servers, or when you want nginx in front.
- [Unraid](unraid.md): Docker Compose on an Unraid NAS.
- [Kubernetes](https://github.com/LibrePhotos/librephotos/tree/dev/deploy/k8s#kubernetes-installation): Kustomize
  manifests in `deploy/k8s`, with their own install and upgrade steps.

:::note
<Since version="1.5.0" /> The single container runs the machine learning models on an Intel, AMD or NVIDIA GPU like the standard setup does: give its container the same settings as the `backend` service in [Utilizing GPU Acceleration](gpu.md). Up to 1.4.0 it was CPU-only, and GPU acceleration needed the standard setup with the NVIDIA-only `reallibrephotos/librephotos-gpu` image.
:::
