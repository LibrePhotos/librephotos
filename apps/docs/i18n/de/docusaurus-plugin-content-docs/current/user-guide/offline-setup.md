---
title: "Nutzung ohne Internet"
description: "So richtest du LibrePhotos für die Nutzung ohne Internet ein: Du lädst die nötigen Modelle für maschinelles Lernen von Hand herunter und legst sie an die richtige Stelle. Die Anleitung zeigt Schritt für Schritt, wie deine LibrePhotos-Installation ihre Funktionen für maschinelles Lernen ohne Internetverbindung nutzen kann."
sidebar_position: 22
---

Damit LibrePhotos seine Funktionen für maschinelles Lernen ohne Internet nutzen kann, kannst du die nötigen Modelle von Hand herunterladen und ablegen. Gehe dazu wie unten beschrieben vor. Die Anleitung geht davon aus, dass du am Anfang Internet hast, um die Modelle herunterzuladen, und LibrePhotos danach ohne Internet läuft.

### Schritt 1: Die Modelle von Hand herunterladen {#step-1-download-the-models-manually}

Lade die nötigen Modelle von Hand von ihren Adressen herunter. Unten steht eine Liste der Modelle, die LibrePhotos nutzt, mit ihren Download-Links. OpenCLIP wird immer gebraucht. <Since version="1.4.0" /> Die Modelle für Bildbeschreibungen, für die Gesichtserkennung und für die Texterkennung sind optional. Lass die weg, deren Funktion du ausgeschaltet hast (siehe [LibrePhotos mit minimalem maschinellem Lernen betreiben](./feature-toggles.md#minimal-machine-learning)). Dann verlangt LibrePhotos sie auch nicht.

1. **openclip_vitb32** (Tags, semantische Suche und ähnliche Fotos; immer nötig)
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/visual.onnx`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/textual.onnx`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/tokenizer.json`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/preprocess.json`
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/openclip_vitb32/LICENSE`
2. **lfm2_vl_450m** (Bildbeschreibungen; optional, nur nötig, um Bildbeschreibungen zu erzeugen)
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/vision_encoder_q4.onnx`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/vision_encoder_q4.onnx_data`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/embed_tokens_q4.onnx`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/embed_tokens_q4.onnx_data`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/decoder_model_merged_q4.onnx`
   - `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/onnx/decoder_model_merged_q4.onnx_data`
   - Tokenizer: `https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX/resolve/main/tokenizer.json`
3. **buffalo_sc** (Gesichtserkennung, das Standardmodell; optional, nicht nötig mit `FEATURE_FACE_DETECTION=false`)
   - URL: `https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_sc.zip`
   - Lade nur das Modell herunter, das du unter **Seiteneinstellungen → Modell für Gesichtserkennung** gewählt hast. Die anderen Optionen kommen aus derselben Version, zum Beispiel `buffalo_s.zip`, `buffalo_m.zip`, `buffalo_l.zip`, `antelopev2.zip`.
4. **ppocrv6_small** (Texterkennung, das Standardmodell; <Since version="1.9.0" /> standardmäßig an. Nicht nötig bei **Modell für Texterkennung (OCR)** **Keine**. Ohne das Modell laufen Scans weiter, nur der Text wird nicht gelesen. Ein Scan oder ein Upload versucht den Download alle paar Stunden erneut)
   - `https://huggingface.co/derneuere/librephotos_models/resolve/main/ppocrv6_small.tar.gz`
   - Für ein anderes Modell lade `ppocrv6_tiny.tar.gz` oder `ppocrv6_medium.tar.gz` von derselben Stelle herunter.

### Schritt 2: Die Modelle an die richtige Stelle legen {#step-2-place-the-models-in-the-correct-location}

Lege die heruntergeladenen Modelle in diesen Ordner:

```
<LibrePhotos Media Root Directory>/data_models/
```

`MEDIA_ROOT` stellst du nicht direkt ein. Es wird aus `BASE_DATA` abgeleitet (Standard `/`) und ist im Container deshalb immer `/protected_media`. Auf dem Host ist es der Ordner, den du in `/protected_media` eingebunden hast. Bei der Standardinstallation mit docker-compose ist das `${data}/protected_media`. Der Standardwert ist `./librephotos/data/protected_media/`. Die Modelle gehören dann nach `./librephotos/data/protected_media/data_models/`.

- **openclip_vitb32**-Dateien -> Lege alle fünf unter ihren eigenen Namen in `<MEDIA_ROOT>/data_models/openclip_vitb32/` ab
- **lfm2_vl_450m**-Dateien -> Lege alle sieben unter ihren eigenen Namen in `<MEDIA_ROOT>/data_models/lfm2_vl_450m/` ab. Die `.onnx_data`-Dateien enthalten die Gewichte, auf die die kleinen `.onnx`-Graphen verweisen. Die Namen dürfen sich also nicht ändern.
- **buffalo_sc.zip** -> Entpacke es nach `<MEDIA_ROOT>/data_models/face_recognition/models/buffalo_sc/` (der Ordner soll die `.onnx`-Dateien enthalten)
- **ppocrv6_small.tar.gz** -> Entpacke es nach `<MEDIA_ROOT>/data_models/`, dadurch entsteht der Ordner `ocr/ppocrv6_small/`

### Schritt 3: Prüfen, ob die Modelle richtig liegen {#step-3-verify-model-placement}

Stelle sicher, dass alle Modelle richtig abgelegt und in ihren Ordnern entpackt sind. Die Struktur sollte ungefähr so aussehen:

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

### Schritt 4: Die Karten-Dienste im Internet ausschalten {#step-4-turn-off-the-online-map-services}

Auch wenn alle Modelle lokal liegen, greifen diese Einstellungen standardmäßig noch auf das Internet zu:

- **Seiteneinstellungen → Kartenkacheln** steht standardmäßig auf **PhotoPrism (Standard)**. Das lädt den Kartenhintergrund bei jeder Karte von `https://cdn.photoprism.app/maps/default.json`. Auch die Option **OpenStreetMap** ist keine Lösung ohne Internet: Sie holt die Kacheln von `tile.openstreetmap.org` und die Schriften von `fonts.openmaptiles.org`. Wähle bei einer Installation ohne Internet **Keine (Karte ausblenden)**. Das schaltet die Kartenanzeige aus und stellt keine Anfragen nach außen.
- **Seiteneinstellungen → Kartenanbieter** (Ortsnamen zu Koordinaten) steht bei einer neuen Installation auf **ExifTool (offline, integriert)**. Dabei werden Ortsnamen in einer Datenbank nachgeschlagen, die mit LibrePhotos mitkommt und kein Internet braucht. Sie nennt Ortschaften, keine Straßen. Siehe [Ortsnamen ohne Internet mit ExifTool](./places.md#offline-place-names-with-exiftool). Eine Installation, die vor 1.4.0 eingerichtet wurde, behält den Anbieter, den sie hatte, meist **Nominatim (OpenStreetMap)**. Er ruft beim Scannen den öffentlichen Nominatim-Dienst auf. Ohne Internet schlagen diese Aufrufe fehl und werden nur als Warnung ins Log geschrieben. Die Fotos behalten dann ihre Koordinaten, bekommen aber keine Ortsnamen. Wähle dort ExifTool aus. Klicke dann auf **Ortsnamen erneut abrufen** unter **Administration → Verwaltungswerkzeuge** (siehe [Den Anbieter wechseln](./places.md#switching-the-provider)). Die Ortssuche in der Ortsauswahl braucht weiterhin Nominatim und funktioniert deshalb ohne Internet nicht. Auf die Karte zu klicken und Koordinaten einzufügen funktioniert. <Since version="1.4.0" /> Bis 1.3.0 gab es keinen Anbieter ohne Internet, deshalb waren Ortsnamen ohne Internet nicht verfügbar.

- <Since version="1.5.0" /> **Seiteneinstellungen → Nach neuen Versionen suchen** fragt einmal am Tag bei `stats.librephotos.app` nach (und bei `api.github.com`, wenn das fehlschlägt oder solange **Diesen Server zählen** aus ist), welche Version die neueste ist. Ohne Internet schlägt diese Anfrage fehl, und der Schalter sagt nur das. Damit gar nichts gesendet wird, setze `UPDATE_CHECK=false` (`updateCheck=false` in `.env`). Das stellt den Schalter außerdem fest auf „aus“. Siehe [Nach neuen Versionen suchen](../installation/environment-variables.md#update-check).

### Schritt 5: LibrePhotos starten {#step-5-run-librephotos}

Jetzt kannst du LibrePhotos ohne aktive Internetverbindung für die Funktionen des maschinellen Lernens betreiben. Die Anwendung nutzt die Modelle, die du von Hand heruntergeladen und im Ordner `data_models` abgelegt hast.
