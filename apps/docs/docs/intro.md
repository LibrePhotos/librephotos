---
title: "Introduction"
description: "A self-hosted open source photo management service."
sidebar_position: 1
---

<Screenshot id="timeline" />
<sub>Sample photos from Unsplash and others, see the [credits](https://github.com/LibrePhotos/librephotos/blob/dev/apps/docs/static/img/shots/CREDITS.md).</sub>

Unlike commercial service that store your photos in the cloud and scan/index them to train their machine learning models and collect ad targeting data on you, LibrePhotos keeps all your photos and metadata on your local machine. Your data is never sent to or stored on a 3rd party server. Get the same power as those commercial services without giving up your personal data and privacy.

## Get started

- **[Try the demo](https://demo.librephotos.app/)**: look around a view-only LibrePhotos with sample photos, no install needed.
- **[Which program do I need?](/download)**: two or three short questions, then the right download for your computer.
- **[Installation](installation/index.md)**: every way to install LibrePhotos, with and without Docker.
- **[First steps](user-guide/first-steps.md)** — what to do right after your first login.
- **[Development setup](development/index.md)** — build LibrePhotos locally and contribute.

## Features

- Support for all types of photos, including raw photos
- Support for videos
- Live Photos and RAW+JPEG file variant support
- Timeline view
- Scans pictures on the file system
- Multiuser support
- Generate albums based on events like "Thursday in Berlin"
- Face recognition / Face classification
- Reverse geocoding
- Object / Scene detection
- Semantic image search
- Search by metadata (person, file type, lens, camera, path)
- Duplicate detection with perceptual hashing
- Public album sharing via link with fine-grained privacy controls
- Photo details sidebar showing location, people, albums, and similar photos
- Slideshow mode and fullscreen lightbox
- Memories: the photos you took on this day in earlier years
- Spotlight search with keyboard navigation

## What does it use?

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
