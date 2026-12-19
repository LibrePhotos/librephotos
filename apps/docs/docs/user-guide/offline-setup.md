---
title: "Offline usage"
description: "Learn how to configure LibrePhotos for offline use by manually downloading and placing the required machine learning models. This guide provides step-by-step instructions so your LibrePhotos installation can run its machine learning features without an Internet connection."
sidebar_position: 22
---

To enable LibrePhotos to run its machine learning features offline, you can manually download and place the required models by following the steps outlined below. This guide assumes that you have access to the Internet initially to download the models and then configure LibrePhotos to run in an offline environment.

### Step 1: Download the Models Manually {#step-1-download-the-models-manually}

Manually download the necessary models from their respective URLs. Below is a list of models used by LibrePhotos, along with their download links. OpenCLIP is always needed. <Since version="1.4.0" /> The captioning, face recognition and text recognition models are optional; skip the ones whose feature you turned off (see [Running with minimal machine learning](./feature-toggles.md#minimal-machine-learning)), and LibrePhotos does not ask for them either.

1. **openclip_vitb32** (Tags, semantic search and similar photos; always required)
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/visual.onnx`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/textual.onnx`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/tokenizer.json`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/preprocess.json`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/LICENSE`
2. **lfm2_vl_450m** (Captioning; optional, only needed to generate captions)
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/vision_encoder_q4.onnx`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/vision_encoder_q4.onnx_data`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/embed_tokens_q4.onnx`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/embed_tokens_q4.onnx_data`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/decoder_model_merged_q4.onnx`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/decoder_model_merged_q4.onnx_data`
   - Tokenizer: `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/tokenizer.json`
3. **buffalo_sc** (Face recognition — default model; optional, not needed with `FEATURE_FACE_DETECTION=false`)
   - URL: `https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_sc.zip`
   - Only download the model selected in **Site settings → Face recognition model**. The other options use the same release, e.g. `buffalo_s.zip`, `buffalo_m.zip`, `buffalo_l.zip`, `antelopev2.zip`.
4. **ppocrv6_small** (Text recognition, the default model; <Since version="1.9.0" /> on by default. Not needed with **Text recognition (OCR) model** **None**. Without it, scans go on and only the text is not read; a scan or an upload tries the download again every few hours)
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/ppocrv6_small.tar.gz`
   - For another model, download `ppocrv6_tiny.tar.gz` or `ppocrv6_medium.tar.gz` from the same place.

### Step 2: Place the Models in the Correct Location {#step-2-place-the-models-in-the-correct-location}

Once the models are downloaded, place them in the following directory:

```
<LibrePhotos Media Root Directory>/data_models/
```

`MEDIA_ROOT` is not something you set directly — it is derived from `BASE_DATA` (default `/`), so inside the container it is always `/protected_media`. On the host it is whichever directory you mounted to `/protected_media`. With the standard docker-compose install that is `${data}/protected_media`, which defaults to `./librephotos/data/protected_media/`, so the models go in `./librephotos/data/protected_media/data_models/`.

- **openclip_vitb32** files -> Place all five in `<MEDIA_ROOT>/data_models/openclip_vitb32/` under their own names
- **lfm2_vl_450m** files -> Place all seven in `<MEDIA_ROOT>/data_models/lfm2_vl_450m/` under their own names. The `.onnx_data` files hold the weights the small `.onnx` graphs point at, so the names must not change.
- **buffalo_sc.zip** -> Unpack into `<MEDIA_ROOT>/data_models/face_recognition/models/buffalo_sc/` (the folder should contain the `.onnx` files)
- **ppocrv6_small.tar.gz** -> Unpack into `<MEDIA_ROOT>/data_models/`, which makes the folder `ocr/ppocrv6_small/`

### Step 3: Verify Model Placement {#step-3-verify-model-placement}

Ensure that all models are correctly placed and unpacked in their respective directories. The structure should look something like this:

```
data_models/
    ├── openclip_vitb32/
    │   ├── visual.onnx
    │   ├── textual.onnx
    │   ├── tokenizer.json
    │   ├── preprocess.json
    │   └── LICENSE
    ├── lfm2_vl_450m/
    │   ├── vision_encoder_q4.onnx
    │   ├── vision_encoder_q4.onnx_data
    │   ├── embed_tokens_q4.onnx
    │   ├── embed_tokens_q4.onnx_data
    │   ├── decoder_model_merged_q4.onnx
    │   ├── decoder_model_merged_q4.onnx_data
    │   └── tokenizer.json
    ├── face_recognition/
    │   └── models/
    │       └── buffalo_sc/
    └── ocr/
        └── ppocrv6_small/
```

### Step 4: Turn Off the Online Map Services {#step-4-turn-off-the-online-map-services}

Even with every model stored locally, these settings still reach the Internet by default:

- **Site settings → Map tiles** defaults to **PhotoPrism (default)**, which loads the map background from `https://cdn.photoprism.app/maps/default.json` every time a map is shown. The **OpenStreetMap** option is not an offline alternative either — it fetches tiles from `tile.openstreetmap.org` and fonts from `fonts.openmaptiles.org`. On an offline install, select **None (hide map)**, which turns off map rendering and makes no external requests.
- **Site settings → Map provider** (reverse geocoding) is **ExifTool (offline, built in)** on a new install: it looks place names up in a database that ships with LibrePhotos and needs no Internet access. It names towns, not streets; see [Offline place names with ExifTool](./places.md#offline-place-names-with-exiftool). An install set up before 1.4.0 keeps the provider it had, usually **Nominatim (OpenStreetMap)**, which calls the public Nominatim service during scans; without Internet access these calls fail and are only logged as a warning, so photos keep their coordinates but get no place names. Select ExifTool there, then **Look up place names again** under **Admin area → Admin tools** (see [Switching the provider](./places.md#switching-the-provider)). The place search in the location picker still needs Nominatim, so it does not work offline; clicking the map and pasting coordinates do. <Since version="1.4.0" /> Up to 1.3.0 there was no offline provider, so place names were unavailable offline.

- <Since version="1.5.0" /> **Site settings → Check for new releases** asks `stats.librephotos.app` (and `api.github.com` when that fails, or right away while **Count this server** is off) once a day which release is the newest. Offline that request fails, and the switch only says so. To send nothing at all, set `UPDATE_CHECK=false` (`updateCheck=false` in `.env`), which also locks the switch off; see [Checking for new releases](../installation/environment-variables.md#update-check).

### Step 5: Run LibrePhotos {#step-5-run-librephotos}

You can now run LibrePhotos without an active Internet connection for the machine learning features. The application will use the models you manually downloaded and placed in the `data_models` directory.
