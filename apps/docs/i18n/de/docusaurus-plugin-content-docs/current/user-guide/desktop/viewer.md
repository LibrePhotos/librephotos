---
title: "Bilder ansehen"
description: "Der Betrachter der Desktop-App: Bilder öffnen, durch einen Ordner blättern, zoomen, drehen, löschen, Diashow, der Infobereich und seine Tastenkürzel."
sidebar_position: 1
---

Der Betrachter zeigt immer nur ein Bild. Die anderen Bilder seines Ordners stehen in einer Leiste am unteren Rand (dem Filmstreifen). Die obere Leiste ist wie die des Foto-Betrachters der Web-App aufgebaut: Links stehen **Library** (Bibliothek) und **Open** (Öffnen), in der Mitte der Dateiname, das Aufnahmedatum und die Position, rechts die Aktionen.

## Bilder öffnen {#opening-pictures}

- Klicke im Explorer doppelt auf ein Bild, sobald die App dein Standard-Betrachter ist, oder öffne es mit **Öffnen mit > LibrePhotos Viewer**. Ein zweiter Doppelklick, während die App läuft, geht an dasselbe Fenster.
  Auf einem Mac nutzt du im Finder **Öffnen mit** → **LibrePhotos Viewer** oder ziehst das Bild auf das Dock-Symbol der App.
- **Open** (`Ctrl+O`) in der oberen Leiste wählt eine Datei aus.
- Ziehe eine Datei auf das Fenster.
- Klicke in der [Bibliothek](./library.md) auf ein Bild.

Der Betrachter öffnet, was die App zeigen kann: JPEG, PNG, GIF, WebP, BMP, TIFF, HEIC und HEIF, AVIF, JPEG XL, Kamera-RAW-Dateien (Canon, Nikon, Sony, Fujifilm, Olympus, Panasonic, Pentax, Samsung, DNG und mehr) und Videos (MP4, MOV, WebM, MKV, AVI). Sehr große Bilder (mehr als 24 Megapixel) werden beim Hineinzoomen in Kacheln gezeichnet, damit das Zoomen flüssig bleibt.

## Blättern und zoomen {#moving-around}

| Taste | Wirkung |
| --- | --- |
| `←` `→` (oder `Page Up` `Page Down`) | Vorheriges und nächstes Bild |
| `Home` `End` | Erstes und letztes Bild des Ordners |
| `+` `-`, das Mausrad | Hinein- und Herauszoomen |
| `0` | An das Fenster anpassen |
| `1` | 100 % (ein Bildpixel pro Bildschirmpixel); mit einem Klick auf die Zoom-Prozentzahl wechselst du zwischen „angepasst“ und 100 % |
| `F11` | Vollbild |
| `Space` oder `F5` | Diashow (jede Taste beendet sie) |
| `Esc` | Vollbild verlassen oder das Bild wieder anpassen |
| `L` | Zurück zur Bibliothek |

## Aktionen {#actions}

| Taste | Wirkung |
| --- | --- |
| `F` | Zu den Favoriten hinzufügen oder daraus entfernen (der Stern in der oberen Leiste) |
| `Ctrl+1` bis `Ctrl+5` | Das Bild mit 1 bis 5 Sternen bewerten; dieselbe Taste noch einmal oder `Ctrl+0` löscht die Bewertung |
| `R`, `Shift+R` | Nach rechts oder links drehen. JPEG- und TIFF-Dateien werden gedreht, indem ihr Ausrichtungs-Tag geändert wird (ohne erneute Kompression). PNG- und BMP-Dateien werden verlustfrei neu gespeichert. Andere Formate werden nur auf dem Bildschirm gedreht |
| `Ctrl+C` | Das Bild in die Zwischenablage kopieren |
| `Del` | Die Datei in den Papierkorb verschieben (fragt vorher nach; `Shift+Del` fragt nicht). Auf einem Mac verschiebt `⌘⌫` sie in den Papierkorb |
| `I` | Den Infobereich ein- oder ausblenden |

Auf einem Mac drückst du `⌘`, wo diese Seite `Ctrl` sagt.

<Since version="1.8.0" /> Ein gedrehtes PNG behält sein Farbprofil und seine EXIF- und XMP-Metadaten. Ein animiertes PNG wird nur auf dem Bildschirm gedreht, weil beim Speichern eines gedrehten nur sein erstes Einzelbild erhalten bliebe. Das Gleiche gilt für ein PNG mit mehr als 8 MB komprimierter XMP-Metadaten. Speicherst du auf einem Mac Details oder eine Drehung in eine Datei, behält sie ihre Finder-Tags und Berechtigungen. Eine Drehung ist immer sofort zu sehen, auch bei Bildern auf einer Speicherkarte oder einem Laufwerk, das mit FAT32 oder HFS+ formatiert ist und dessen Dateizeiten grob sind: Die App stellt die Änderungszeit der Datei um bis zu 2 Sekunden vor, wenn das Dateisystem sonst die alte behalten würde.

Das Menü **⋮** enthält den Rest: **Show in folder** (im Ordner zeigen), **Add this folder to library** (diesen Ordner zur Bibliothek hinzufügen), **Upload to LibrePhotos** (zu LibrePhotos hochladen; solange ein Server verbunden ist), **Set as default photo viewer** (als Standard-Fotoanzeige festlegen; nur Windows) und **Clear thumbnail cache** (Vorschaubild-Zwischenspeicher leeren).

Favoriten, Bewertungen, Bildbeschreibungen, Schlagwörter und Datumsangaben sind unter [Details eines Bilds bearbeiten](./editing.md) erklärt.

## Der Infobereich {#the-info-panel}

`I` (oder **Info** in der oberen Leiste) öffnet den Bereich auf der rechten Seite. Von oben nach unten, in der Reihenfolge der Web-App:

![Der Desktop-Betrachter mit dem Bild einer roten Geschenkschachtel, dem Filmstreifen darunter und dem geöffneten Infobereich rechts: Bildbeschreibung, Bewertung, Aufnahmedatum, Datei, Ordner, wo Änderungen gespeichert werden, und Schlagwörter](/img/shots/desktop/viewer-info-panel.webp)

- **Caption** (Bildbeschreibung): was du über das Bild geschrieben hast, mit dem Stift zum Ändern.
- **People** (Personen): wer auf dem Bild ist, wenn es auf deinem LibrePhotos-Server liegt und du verbunden bist.
- **Rating** (Bewertung): fünf Sterne.
- **Details**: das Aufnahmedatum (mit dem Stift zum Ändern), die Datei (Größe, Pixel, Format), die Kamera, das Objektiv und die Belichtung, der Ort, der Ordner und wo deine Änderungen gespeichert werden.
- **Metadata** (Metadaten): weitere Werte aus der Datei, zum Beispiel der Weißabgleich und die Software, die sie geschrieben hat.
- **Keywords** (Schlagwörter), mit dem Stift zum Ändern.
- **Albums** (Alben): die Server-Alben, in denen das Bild ist, und **Add to album** (zu Album hinzufügen), wenn es auf deinem Server liegt und du verbunden bist.
- **LibrePhotos**: ob der Server das Bild hat, und was er darin gefunden hat. Bei einem Bild, das noch nicht auf dem Server liegt, gibt es den Knopf **Upload to LibrePhotos**.

Ohne Server werden die Teile „People“, „Albums“ und „LibrePhotos“ nicht angezeigt. Alles andere funktioniert genauso.

### Ort {#location}

Ein Bild mit einer Position zeigt seine Koordinaten, einen Knopf zum Kopieren und **Open in map** (in Karte öffnen). Der Knopf öffnet den Ort auf openstreetmap.org in deinem Browser. Der Bereich zeigt auch eine kleine Karte, wenn du in den [Einstellungen](./settings.md#maps) **Show a map from OpenStreetMap** (eine Karte von OpenStreetMap anzeigen) einschaltest. Sie ist zuerst aus, weil die Kartenbilder aus dem Internet kommen und dem Kartenserver ungefähr verraten, wo dein Bild aufgenommen wurde. Bei einem Bild, das auf deinem Server liegt, steht der Ortsname, den der Server gefunden hat, über den Koordinaten.
