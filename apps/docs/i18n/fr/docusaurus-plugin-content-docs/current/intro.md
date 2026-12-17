---
title: "Introduction"
description: "LibrePhotos garde vos photos sur votre propre ordinateur et les retrouve selon ce qu’elles montrent. Par où commencer."
sidebar_position: 1
---

<Screenshot id="timeline" />
<sub>Photos d’exemple d’Unsplash et d’autres sources, voir les [crédits](https://github.com/LibrePhotos/librephotos/blob/dev/apps/docs/static/img/shots/CREDITS.md).</sub>

LibrePhotos réunit toutes vos photos au même endroit, sur votre propre ordinateur. Vous retrouvez une photo en tapant
ce qu’elle montre, par exemple « chien » ou « plage ». Vos photos restent où elles sont, sur votre ordinateur ou votre propre serveur.
LibrePhotos ne les envoie nulle part et n’exige de compte auprès d’aucune entreprise.

## Comment commencer ? {#get-started}

1. Trouvez le programme qu’il vous faut. [**Quel programme me faut-il ?**](/download) pose deux ou trois
   courtes questions et vous donne le bon téléchargement.
2. Installez-le : LibrePhotos pour [Windows](installation/windows-standalone.md),
   [Mac](installation/macos.md) ou [Linux](installation/linux.md). Chaque page détaille les étapes une à une.
3. <Since version="1.8.0" /> Ouvrez LibrePhotos et répondez à trois courtes questions. Ensuite, [Premiers pas](user-guide/first-steps.md) montre ce
   qu’il faut faire.

## Puis-je d’abord jeter un coup d’œil ? {#demo}

Oui. [La démo](https://demo.librephotos.app/) est un LibrePhotos avec des photos d’exemple. Vous pouvez tout regarder, mais rien
modifier. Vous n’avez rien à installer.

## Où trouver de l’aide ? {#help}

- [Questions et réponses](user-guide/faq.md) : les réponses aux questions les plus fréquentes.
- [Guide de l’utilisateur](user-guide/index.md) : tout ce que vous pouvez faire avec LibrePhotos, page par page.

## Pour les administrateurs et les développeurs {#administrators}

- [Installation](installation/index.md) couvre aussi Docker, pour un NAS ou un serveur que plusieurs personnes utilisent.
- [Environnement de développement](development/index.md) : compilez LibrePhotos vous-même et aidez à l’améliorer.

## Que sait-il faire ? {#features}

- Affiche toutes vos photos et vidéos par date, les plus récentes d’abord, y compris les photos RAW et les Live Photos.
- Retrouve des photos selon ce qu’elles montrent, le nom d’une personne, un lieu ou une date.
- Reconnaît les visages : nommez une personne une fois, et LibrePhotos vous propose les autres photos d’elle.
- Place vos photos sur une carte et crée des albums de vos sorties, comme « jeudi à Berlin ».
- Affiche les photos prises ce jour-là les années précédentes.
- Trouve les doublons, et garde une photo RAW et son JPEG ensemble comme une seule photo.
- Plusieurs personnes peuvent avoir leur propre bibliothèque, et vous pouvez partager des albums avec un lien.
- Un diaporama, et un panneau d’informations avec le lieu, les personnes, les albums et les photos similaires de chaque photo.

## Qu’utilise-t-il ? {#technology}

Cette partie s’adresse aux lecteurs techniques.

- **Conversion d’images :** [libvips](https://github.com/libvips/libvips)
- **Conversion RAW :** [LibRaw](https://www.libraw.org/) via [rawpy](https://github.com/letmaik/rawpy)
- **Conversion vidéo :** [FFmpeg](https://github.com/FFmpeg/FFmpeg)
- **Prise en charge d’EXIF :** [ExifTool](https://github.com/exiftool/exiftool)
- **Détection des visages :** [InsightFace](https://github.com/deepinsight/insightface) (détecteur SCRFD + représentations ArcFace)
- **Classification et regroupement des visages :** regroupement [hdbscan](https://github.com/scikit-learn-contrib/hdbscan) et perceptron multicouche de [scikit-learn](https://scikit-learn.org/), tous deux portés vers numpy
- **Légendes d’images :** [LFM2.5-VL](https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX), un petit modèle vision-langage qui tient aussi compte des personnes reconnues et du lieu
- **Tags, recherche sémantique et photos similaires :** [OpenCLIP](https://github.com/mlfoundations/open_clip) ViT-B/32 entraîné par LAION sur DataComp-XL ([fiche du modèle](https://huggingface.co/laion/CLIP-ViT-B-32-DataComp.XL-s13B-b90K), licence MIT), un seul modèle pour les trois, avec des représentations recherchées de façon exacte (produit scalaire, numpy)
- **Environnement d’exécution de l’IA :** tous les modèles ci-dessus tournent sur [ONNX Runtime](https://onnxruntime.ai/) ; il n’y a ni PyTorch ni llama.cpp dans l’image
- **Géocodage inverse :** [base Geolocation d’ExifTool](https://exiftool.org/geolocation.html) avec les noms de lieux de [GeoNames](https://www.geonames.org/) (par défaut, hors ligne), [Nominatim](https://nominatim.openstreetmap.org/) et d’autres fournisseurs (Mapbox, MapTiler, OpenCage, TomTom)
