---
title: "Utilisation hors ligne"
description: "Apprenez à configurer LibrePhotos pour un usage hors ligne en téléchargeant et en plaçant à la main les modèles d’apprentissage automatique nécessaires. Ce guide donne des instructions pas à pas pour que votre installation de LibrePhotos puisse exécuter ses fonctions d’apprentissage automatique sans connexion Internet."
sidebar_position: 22
---

Pour que LibrePhotos puisse exécuter ses fonctions d’apprentissage automatique hors ligne, vous pouvez télécharger et placer à la main les modèles nécessaires en suivant les étapes ci-dessous. Ce guide suppose que vous avez d’abord accès à Internet pour télécharger les modèles, puis que vous configurez LibrePhotos pour qu’il tourne dans un environnement hors ligne.

### Étape 1 : télécharger les modèles à la main {#step-1-download-the-models-manually}

Téléchargez à la main les modèles nécessaires depuis leurs adresses. Voici la liste des modèles utilisés par LibrePhotos, avec leurs liens de téléchargement. OpenCLIP est toujours nécessaire. <Since version="1.4.0" /> Les modèles de légendes, de reconnaissance faciale et de reconnaissance de texte sont facultatifs ; ignorez ceux dont vous avez désactivé la fonction (voir [Utiliser un apprentissage automatique minimal](./feature-toggles.md#minimal-machine-learning)), et LibrePhotos ne les demande pas non plus.

1. **openclip_vitb32** (tags, recherche sémantique et photos similaires ; toujours nécessaire)
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/visual.onnx`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/textual.onnx`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/tokenizer.json`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/preprocess.json`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/LICENSE`
2. **lfm2_vl_450m** (légendes ; facultatif, nécessaire seulement pour générer des légendes)
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/vision_encoder_q4.onnx`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/vision_encoder_q4.onnx_data`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/embed_tokens_q4.onnx`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/embed_tokens_q4.onnx_data`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/decoder_model_merged_q4.onnx`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/decoder_model_merged_q4.onnx_data`
   - Tokenizer : `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/tokenizer.json`
3. **buffalo_sc** (reconnaissance faciale, modèle par défaut ; facultatif, inutile avec `FEATURE_FACE_DETECTION=false`)
   - URL : `https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_sc.zip`
   - Ne téléchargez que le modèle choisi dans **Paramètres du site → Modèle de reconnaissance faciale**. Les autres options utilisent la même version, par exemple `buffalo_s.zip`, `buffalo_m.zip`, `buffalo_l.zip`, `antelopev2.zip`.
4. **ppocrv6_small** (reconnaissance de texte, le modèle par défaut ; <Since version="1.9.0" /> activé par défaut. Inutile avec **Modèle de reconnaissance de texte (OCR)** réglé sur **Aucun**. Sans lui, les analyses continuent et seul le texte n’est pas lu ; une analyse ou un import retente le téléchargement toutes les quelques heures)
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/ppocrv6_small.tar.gz`
   - Pour un autre modèle, téléchargez `ppocrv6_tiny.tar.gz` ou `ppocrv6_medium.tar.gz` au même endroit.

### Étape 2 : placer les modèles au bon endroit {#step-2-place-the-models-in-the-correct-location}

Une fois les modèles téléchargés, placez-les dans le dossier suivant :

```
<LibrePhotos Media Root Directory>/data_models/
```

`MEDIA_ROOT` n’est pas quelque chose que vous définissez directement : il est dérivé de `BASE_DATA` (par défaut `/`), donc dans le conteneur il vaut toujours `/protected_media`. Sur l’hôte, c’est le dossier que vous avez monté sur `/protected_media`. Avec l’installation docker-compose standard, c’est `${data}/protected_media`, qui vaut par défaut `./librephotos/data/protected_media/`, donc les modèles vont dans `./librephotos/data/protected_media/data_models/`.

- Fichiers **openclip_vitb32** -> placez les cinq dans `<MEDIA_ROOT>/data_models/openclip_vitb32/` sous leurs propres noms
- Fichiers **lfm2_vl_450m** -> placez les sept dans `<MEDIA_ROOT>/data_models/lfm2_vl_450m/` sous leurs propres noms. Les fichiers `.onnx_data` contiennent les poids vers lesquels pointent les petits graphes `.onnx`, donc les noms ne doivent pas changer.
- **buffalo_sc.zip** -> décompressez dans `<MEDIA_ROOT>/data_models/face_recognition/models/buffalo_sc/` (le dossier doit contenir les fichiers `.onnx`)
- **ppocrv6_small.tar.gz** -> décompressez dans `<MEDIA_ROOT>/data_models/`, ce qui crée le dossier `ocr/ppocrv6_small/`

### Étape 3 : vérifier l’emplacement des modèles {#step-3-verify-model-placement}

Assurez-vous que tous les modèles sont correctement placés et décompressés dans leurs dossiers. La structure doit ressembler à ceci :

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

### Étape 4 : désactiver les services de cartes en ligne {#step-4-turn-off-the-online-map-services}

Même avec tous les modèles stockés en local, ces réglages accèdent encore à Internet par défaut :

- **Paramètres du site → Fonds de carte** est réglé par défaut sur **PhotoPrism (par défaut)**, qui charge le fond de carte depuis `https://cdn.photoprism.app/maps/default.json` chaque fois qu’une carte est affichée. L’option **OpenStreetMap** n’est pas non plus une solution hors ligne : elle récupère les tuiles sur `tile.openstreetmap.org` et les polices sur `fonts.openmaptiles.org`. Sur une installation hors ligne, choisissez **Aucun (masquer la carte)**, qui désactive l’affichage des cartes et ne fait aucune requête externe.
- **Paramètres du site → Fournisseur de carte** (géocodage inverse) est réglé sur **ExifTool (hors ligne, intégré)** sur une nouvelle installation : il cherche les noms de lieux dans une base de données fournie avec LibrePhotos et n’a pas besoin d’accès à Internet. Il nomme les villes, pas les rues ; voir [Noms de lieux hors ligne avec ExifTool](./places.md#offline-place-names-with-exiftool). Une installation faite avant la 1.4.0 garde le fournisseur qu’elle avait, en général **Nominatim (OpenStreetMap)**, qui appelle le service public Nominatim pendant les analyses ; sans accès à Internet, ces appels échouent et ne sont consignés que comme avertissement, donc les photos gardent leurs coordonnées mais n’ont pas de noms de lieux. Choisissez-y ExifTool, puis **Rechercher à nouveau les noms de lieux** sous **Administration → Outils d’administration** (voir [Changer de fournisseur](./places.md#switching-the-provider)). La recherche de lieux dans le sélecteur de localisation a toujours besoin de Nominatim, donc elle ne fonctionne pas hors ligne ; cliquer sur la carte et coller des coordonnées fonctionnent. <Since version="1.4.0" /> Jusqu’à la 1.3.0, il n’y avait pas de fournisseur hors ligne, donc les noms de lieux n’étaient pas disponibles hors ligne.

- <Since version="1.5.0" /> **Paramètres du site → Rechercher les nouvelles versions** interroge `stats.librephotos.app` (et `api.github.com` quand cela échoue, ou tout de suite quand **Compter ce serveur** est désactivé) une fois par jour pour savoir quelle version est la plus récente. Hors ligne, cette requête échoue, et le commutateur se contente de le dire. Pour ne rien envoyer du tout, définissez `UPDATE_CHECK=false` (`updateCheck=false` dans `.env`), ce qui verrouille aussi le commutateur sur désactivé ; voir [Rechercher les nouvelles versions](../installation/environment-variables.md#update-check).

### Étape 5 : lancer LibrePhotos {#step-5-run-librephotos}

Vous pouvez maintenant lancer LibrePhotos sans connexion Internet active pour les fonctions d’apprentissage automatique. L’application utilisera les modèles que vous avez téléchargés et placés à la main dans le dossier `data_models`.
