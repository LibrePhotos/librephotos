---
title: "Einführung"
description: "LibrePhotos bewahrt deine Fotos auf deinem eigenen Computer auf und findet sie nach dem, was darauf ist. Wo du anfängst."
sidebar_position: 1
---

<Screenshot id="timeline" />
<sub>Beispielfotos von Unsplash und anderen, siehe die [Bildnachweise](https://github.com/LibrePhotos/librephotos/blob/dev/apps/docs/static/img/shots/CREDITS.md).</sub>

LibrePhotos zeigt alle deine Fotos an einem Ort, auf deinem eigenen Computer. Du findest ein Foto, indem du
eintippst, was darauf ist, zum Beispiel „Hund“ oder „Strand“. Deine Fotos bleiben, wo sie sind, auf deinem Computer
oder deinem eigenen Server. LibrePhotos lädt sie nirgendwo hoch und braucht kein Konto bei einer Firma.

## Wie fange ich an? {#get-started}

1. Finde heraus, welches Programm du brauchst. [**Welches Programm brauche ich?**](/download) stellt zwei oder drei
   kurze Fragen und gibt dir den passenden Download.
2. Installiere es: LibrePhotos für [Windows](installation/windows-standalone.md),
   [Mac](installation/macos.md) oder [Linux](installation/linux.md). Jede Seite führt dich Schritt für Schritt hindurch.
3. <Since version="1.8.0" /> Öffne LibrePhotos und beantworte drei kurze Fragen. Danach zeigt
   [Erste Schritte](user-guide/first-steps.md), wie es weitergeht.

## Kann ich es mir erst ansehen? {#demo}

Ja. [Die Demo](https://demo.librephotos.app/) ist ein LibrePhotos mit Beispielfotos. Du kannst dich umsehen, aber
nichts ändern. Du musst dafür nichts installieren.

## Wo bekomme ich Hilfe? {#help}

- [Fragen und Antworten](user-guide/faq.md): Antworten auf die Fragen, die am häufigsten gestellt werden.
- [Benutzung](user-guide/index.md): alles, was du mit LibrePhotos tun kannst, Seite für Seite.

## Für Administratoren und Entwickler {#administrators}

- [Installation](installation/index.md) erklärt auch Docker, für ein NAS oder einen Server, den mehrere Leute nutzen.
- [Entwicklung einrichten](development/index.md): LibrePhotos selbst bauen und mithelfen, es besser zu machen. Dieser
  Teil ist auf Englisch.

## Was kann es? {#features}

- Zeigt alle deine Fotos und Videos nach Datum, die neuesten zuerst, auch RAW-Fotos und Live Photos.
- Findet Fotos nach dem, was darauf ist, nach dem Namen einer Person, nach einem Ort oder nach einem Datum.
- Erkennt Gesichter: Gib einer Person einmal einen Namen, und LibrePhotos schlägt dir die anderen Fotos von ihr vor.
- Zeigt deine Fotos auf einer Karte und macht Alben aus Ausflügen, etwa „Donnerstag in Berlin“.
- Zeigt die Fotos, die du an diesem Tag in früheren Jahren gemacht hast.
- Findet doppelte Fotos und hält ein RAW-Foto und sein JPEG als ein Foto zusammen.
- Mehrere Personen können eine eigene Bibliothek haben, und du kannst Alben über einen Link teilen.
- Eine Diashow und eine Infoleiste mit dem Ort, den Personen, den Alben und ähnlichen Fotos zu jedem Foto.

## Was steckt dahinter? {#technology}

Dieser Teil ist für technisch Interessierte.

- **Bilder umwandeln:** [libvips](https://github.com/libvips/libvips)
- **RAW umwandeln:** [LibRaw](https://www.libraw.org/) über [rawpy](https://github.com/letmaik/rawpy)
- **Videos umwandeln:** [FFmpeg](https://github.com/FFmpeg/FFmpeg)
- **EXIF-Daten:** [ExifTool](https://github.com/exiftool/exiftool)
- **Gesichter erkennen:** [InsightFace](https://github.com/deepinsight/insightface) (SCRFD-Detektor und ArcFace-Embeddings)
- **Gesichter zuordnen und gruppieren:** Clustering mit [hdbscan](https://github.com/scikit-learn-contrib/hdbscan) und ein mehrschichtiges Perzeptron aus [scikit-learn](https://scikit-learn.org/), beide nach numpy portiert
- **Bildbeschreibungen:** [LFM2.5-VL](https://huggingface.co/onnx-community/LFM2.5-VL-450M-ONNX), ein kleines Bild-Sprach-Modell, das auch die erkannten Personen und den Ort berücksichtigt
- **Tags, Suche nach Inhalt und ähnliche Fotos:** [OpenCLIP](https://github.com/mlfoundations/open_clip) ViT-B/32, von LAION auf DataComp-XL trainiert ([Modellkarte](https://huggingface.co/laion/CLIP-ViT-B-32-DataComp.XL-s13B-b90K), MIT-Lizenz), ein Modell für alle drei, mit exakter Suche über die Embeddings (Skalarprodukt, numpy)
- **Laufzeit für die Modelle:** Jedes Modell oben läuft mit [ONNX Runtime](https://onnxruntime.ai/), im Image gibt es kein PyTorch und kein llama.cpp
- **Ortsnamen aus GPS-Daten:** [die Geolocation-Datenbank von ExifTool](https://exiftool.org/geolocation.html) mit Ortsnamen von [GeoNames](https://www.geonames.org/) (Standard, ohne Internet), [Nominatim](https://nominatim.openstreetmap.org/) und andere Anbieter (Mapbox, MapTiler, OpenCage, TomTom)
