---
title: "Introduction"
description: "LibrePhotos keeps your photos on your own computer and finds them by what is in them. Where to start."
sidebar_position: 1
---

<Screenshot id="timeline" />
<sub>Sample photos from Unsplash and others, see the [credits](https://github.com/LibrePhotos/librephotos/blob/dev/apps/docs/static/img/shots/CREDITS.md).</sub>

LibrePhotos keeps all your photos in one place, on your own computer. You can find a photo by typing what is
in it, such as "dog" or "beach". Your photos stay where they are, on your computer or your own server.
LibrePhotos does not upload them anywhere and needs no account with any company.

## How do I start? {#get-started}

1. Find out which program you need. [**Which program do I need?**](/download) asks two or three short
   questions and gives you the right download.
2. Install it: LibrePhotos for [Windows](installation/windows-standalone.md),
   [Mac](installation/macos.md) or [Linux](installation/linux.md). Each page goes through it step by step.
3. <Since version="1.8.0" /> Open LibrePhotos and answer three short questions. Then [First steps](user-guide/first-steps.md) shows what
   to do next.

## Can I look at it first? {#demo}

Yes. [The demo](https://demo.librephotos.app/) is a LibrePhotos with sample photos. You can look around, but not
change anything. You do not have to install anything for it.

## Where do I get help? {#help}

- [Questions and answers](user-guide/faq.md): answers to the questions people ask most.
- [User guide](user-guide/index.md): everything you can do with LibrePhotos, page by page.

## For administrators and developers {#administrators}

- [Installation](installation/index.md) also covers Docker, for a NAS or a server that several people use.
- [Development setup](development/index.md): build LibrePhotos yourself and help to make it better.

## What can it do? {#features}

- Shows all your photos and videos by date, newest first, also RAW photos and Live Photos.
- Finds photos by what is in them, by a person's name, by a place or by a date.
- Recognises faces: name a person once, and LibrePhotos suggests the other photos of them.
- Puts your photos on a map and makes albums of days out, like "Thursday in Berlin".
- Shows the photos you took on this day in earlier years.
- Finds duplicates, and keeps a RAW photo and its JPEG together as one photo.
- Several people can have their own library, and you can share albums with a link.
- A slideshow, and an info panel with the place, the people, the albums and similar photos of each photo.

## What does it use? {#technology}

This part is for technical readers.

- **Image Conversion:** [libvips](https://github.com/libvips/libvips)
- **RAW Conversion:** [LibRaw](https://www.libraw.org/) via [rawpy](https://github.com/letmaik/rawpy)
- **Video Conversion:** [FFmpeg](https://github.com/FFmpeg/FFmpeg)
- **EXIF Support:** [ExifTool](https://github.com/exiftool/exiftool)
- **Face detection:** [InsightFace](https://github.com/deepinsight/insightface) (SCRFD detector + ArcFace embeddings)
- **Face classification/clustering:** [hdbscan](https://github.com/scikit-learn-contrib/hdbscan) clustering and a [scikit-learn](https://scikit-learn.org/) multilayer perceptron, both ported to numpy
- **Image captioning:** [LFM2.5-VL](https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX), a small vision-language model that also takes the recognised people and the place into account
- **Tags, semantic search and similar photos:** [OpenCLIP](https://github.com/mlfoundations/open_clip) ViT-B/32 trained by LAION on DataComp-XL ([model card](https://huggingface.co/laion/CLIP-ViT-B-32-DataComp.XL-s13B-b90K), MIT licence), one model for all three, with embeddings searched exactly (inner product, numpy)
- **ML runtime:** every model above runs on [ONNX Runtime](https://onnxruntime.ai/); there is no PyTorch or llama.cpp in the image
- **Reverse geocoding:** [ExifTool's Geolocation database](https://exiftool.org/geolocation.html) with place names from [GeoNames](https://www.geonames.org/) (default, offline), [Nominatim](https://nominatim.openstreetmap.org/) and other providers (Mapbox, MapTiler, OpenCage, TomTom)
