---
title: "Bilder ansehen"
description: "Der Betrachter der Desktop-App: Bilder öffnen, durch einen Ordner blättern, zoomen, drehen, löschen, die Diashow, der Infobereich und die Tastenkürzel."
sidebar_position: 1
---

Der Betrachter zeigt immer nur ein Bild. Die anderen Bilder seines Ordners stehen in einer Leiste am unteren Rand (dem Filmstreifen). Die obere Leiste ist wie die des Foto-Betrachters der Web-App aufgebaut: Links stehen **Library** (Bibliothek) und **Open** (Öffnen), in der Mitte der Dateiname, das Aufnahmedatum und die Position, rechts die Aktionen.

## Bilder öffnen {#opening-pictures}

- Klicke im Explorer doppelt auf ein Bild, sobald die App dein Standard-Betrachter ist, oder öffne es mit **Öffnen mit > LibrePhotos Viewer**. Ein zweiter Doppelklick, während die App läuft, geht an dasselbe Fenster.
  Auf einem Mac nutzt du im Finder **Öffnen mit** → **LibrePhotos Viewer** oder ziehst das Bild auf das Dock-Symbol der App. <Since version="1.9.0" /> Unter Linux nutzt du **Öffnen mit** in deinem Dateimanager oder `librephotos-viewer picture.jpg` in einem Terminal.
- **Open** (`Ctrl+O`) in der oberen Leiste wählt eine Datei aus.
- Ziehe eine Datei auf das Fenster.
- Klicke in der [Bibliothek](./library.md) auf ein Bild.

Der Betrachter öffnet, was die App zeigen kann: JPEG, PNG, GIF, WebP, BMP, TIFF, HEIC und HEIF, AVIF, JPEG XL, Kamera-RAW-Dateien (Canon, Nikon, Sony, Fujifilm, Olympus, Panasonic, Pentax, Samsung, DNG und mehr) und Videos (MP4, MOV, WebM, MKV, AVI). Sehr große Bilder (mehr als 24 Megapixel) werden beim Hineinzoomen in Kacheln gezeichnet, damit das Zoomen flüssig bleibt. <Since version="1.9.0" /> Eine RAW-Datei sieht bei jedem Zoom gleich aus: Hat die Kamera eine Vorschau in voller Größe darin gespeichert, wie die meisten Kameras, kommen die Kacheln beim Hineinzoomen aus dieser Vorschau, wie das angepasste Bild. Bis 1.8.0 kamen sie aus einer Entwicklung der Sensordaten, die dunkler und flacher aussah als das Bild der Kamera. Der [Foto-Editor](./photo-editor.md) startet weiterhin von den Sensordaten, deshalb sieht eine RAW-Datei dort dunkler aus, bis du sie bearbeitest.

## Blättern und zoomen {#moving-around}

| Taste | Wirkung |
| --- | --- |
| `←` `→` (oder `Page Up` `Page Down`) | Vorheriges und nächstes Bild |
| `Home` `End` | Erstes und letztes Bild des Ordners |
| `+` `-`, das Mausrad | Hinein- und Herauszoomen |
| `0` | An das Fenster anpassen |
| `1` | 100 % (ein Bildpixel pro Bildschirmpixel); mit einem Klick auf die Zoom-Prozentzahl wechselst du zwischen „angepasst“ und 100 % |
| `Z` | Zwischen „angepasst“ und 100 % wechseln |
| `G` oder `F11` | Vollbild |
| `S`, `F5` oder `Space` | [Diashow](#slideshow) |
| `Space` bei einem Video | Das Video abspielen oder anhalten |
| `Esc` | Vollbild verlassen oder das Bild wieder anpassen |
| `L` | Zurück zur Bibliothek |
| `?` | Die Liste der Tastenkürzel, auch in der Bibliothek |

<Since version="1.9.0" /> Die Tasten der Web-App funktionieren hier auch: `S` für die Diashow, `G` für das Vollbild, `D` zum Löschen, `I` für den Infobereich und `Z` für „angepasst“ oder 100 %. Die Web-App bewertet mit `0` bis `5` allein; hier passen `0` und `1` das Bild an oder zeigen es in 100 %, deshalb bleiben Bewertungen auf `Ctrl+0` bis `Ctrl+5`.

## Aktionen {#actions}

| Taste | Wirkung |
| --- | --- |
| `F` | Zu den Favoriten hinzufügen oder daraus entfernen (der Stern in der oberen Leiste) |
| `Ctrl+1` bis `Ctrl+5` | Das Bild mit 1 bis 5 Sternen bewerten; dieselbe Taste noch einmal oder `Ctrl+0` löscht die Bewertung |
| `E` | <Since version="1.9.0" /> Den [Foto-Editor](./photo-editor.md) öffnen |
| `R`, `Shift+R` | Um 90° im oder gegen den Uhrzeigersinn drehen. JPEG- und TIFF-Dateien werden gedreht, indem ihr Ausrichtungs-Tag geändert wird (ohne erneute Kompression). PNG- und BMP-Dateien werden verlustfrei neu gespeichert. Andere Formate werden nur auf dem Bildschirm gedreht |
| `Ctrl+C` | Das Bild in die Zwischenablage kopieren |
| `D` oder `Del` | <Since version="1.9.0" /> Ein Bild der Bibliothek kommt in den [Papierkorb der App](./library.md#trash), mit **Undo**; im Papierkorb holt `D` es zurück. Jede andere Datei kommt in den Papierkorb des Systems (fragt vorher nach; `Shift+D` und `Shift+Del` fragen nicht, außer wenn die App nicht bestätigen kann, dass der Papierkorb die Datei aufnimmt, sodass sie vielleicht endgültig gelöscht wird: siehe [Papierkorb](./library.md#trash)). Auf einem Mac macht `⌘⌫` dasselbe |
| `I` | Den Infobereich ein- oder ausblenden |
| `T` | <Since version="1.9.0" /> Text im Foto auswählen oder die Auswahl beenden (siehe [unten](#select-text-in-a-photo)) |

Auf einem Mac drückst du `⌘`, wo diese Seite `Ctrl` sagt.

<Since version="1.8.0" /> Ein gedrehtes PNG behält sein Farbprofil und seine EXIF- und XMP-Metadaten. Ein animiertes PNG wird nur auf dem Bildschirm gedreht, weil beim Speichern eines gedrehten nur sein erstes Einzelbild erhalten bliebe. Das Gleiche gilt für ein PNG mit mehr als 8 MB komprimierter XMP-Metadaten. Speicherst du auf einem Mac Details oder eine Drehung in eine Datei, behält sie ihre Finder-Tags und Berechtigungen. Eine Drehung ist immer sofort zu sehen, auch bei Bildern auf einer Speicherkarte oder einem Laufwerk, das mit FAT32 oder HFS+ formatiert ist und dessen Dateizeiten grob sind: Die App stellt die Änderungszeit der Datei um bis zu 2 Sekunden vor, wenn das Dateisystem sonst die alte behalten würde.

Das Menü **⋮** (**More actions**, weitere Aktionen) enthält den Rest: **Show in folder** (im Ordner zeigen), **Add this folder to library** (diesen Ordner zur Bibliothek hinzufügen), **Add to album** (zum Album hinzufügen; ein Bild in der Bibliothek, siehe [Alben](./albums.md#albums-on-this-computer)), <Since version="1.9.0" /> **Hide photo** und **Archive photo** (ein Bild in der Bibliothek, siehe [Ausgeblendete, archivierte und gelöschte Fotos](./library.md#hidden-archived-trash)), **Upload to LibrePhotos** (zu LibrePhotos hochladen; solange ein Server verbunden ist), **Set as default photo viewer** (als Standard-Fotoanzeige festlegen; Windows und Linux), **Clear thumbnail cache** (Vorschaubild-Zwischenspeicher leeren) und **Keyboard shortcuts** (Tastenkürzel). Die Schaltflächen und ihre Tooltips heißen wie in der Web-App, etwa **Rotate 90° clockwise** (um 90° im Uhrzeigersinn drehen), **Copy to clipboard** (in die Zwischenablage kopieren), **Delete photo** (Foto löschen) und **Show info panel** (Infobereich zeigen).

## Text in einem Foto auswählen {#select-text-in-a-photo}

<Since version="1.9.0" />

Wurde im gezeigten Bild Text gefunden, enthält die obere Leiste **Select text in photo** (Text im Foto auswählen, `T`), wie in der Web-App. Damit liegt der Text über dem Bild, sodass du ihn mit der Maus markieren und mit `Ctrl+C` kopieren kannst; ohne Markierung kopiert `Ctrl+C` weiterhin das Bild. `T` beendet die Auswahl wieder, ein Wechsel zu einem anderen Bild auch. In einem Bild, das du [in der App bearbeitet](./photo-editor.md) hast, lässt sich kein Text auswählen: Er wurde in der Originaldatei gefunden, und nach einem Zuschnitt oder einer Drehung läge er an der falschen Stelle. Die Suche findet ihn weiterhin.

Der Text kommt aus [Text in Bildern](./library.md#text-in-pictures) oder bei einem Foto, das nur auf deinem LibrePhotos-Server liegt, aus der [Texterkennung](../text-recognition.md) des Servers.

## Diashow {#slideshow}

<Since version="1.9.0" />

`S` (oder **Slideshow** in der oberen Leiste) spielt den Ordner ab dem gezeigten Bild im Vollbild ab und beginnt nach dem letzten wieder beim ersten. Die Bilder werden ineinander überblendet. Ein Video läuft bis zu seinem Ende, bevor das nächste kommt, höchstens fünf Minuten lang; eines, das sich nicht abspielen lässt oder hängen bleibt, bleibt so lange wie ein Bild stehen.

Bewege die Maus, um oben rechts die Steuerung zu sehen, wie in der Web-App: die Zeit pro Foto (3, 5, 10, 15 oder 30 Sekunden) und eine Pause-Schaltfläche in einem Ring, der sich bis zum nächsten Bild füllt. Die gewählte Zeit bleibt erhalten und steht auch in den [Einstellungen](./settings.md#look).

| Taste | Wirkung |
| --- | --- |
| `Space` | Anhalten oder weiter abspielen |
| `←` `→` | Vorheriges und nächstes Bild; die Zeit beginnt von vorn |
| `S` oder `Esc` | Die Diashow beenden (jede andere Taste beendet sie auch) |

![Der Desktop-Betrachter spielt eine Diashow im Vollbild: oben rechts die Zeit pro Foto und die Pause-Schaltfläche in ihrem Fortschrittsring](/img/shots/desktop/viewer-slideshow.webp)

## Tastenkürzel {#keyboard-shortcuts}

<Since version="1.9.0" />

`?` öffnet die Liste der Tastenkürzel, im Betrachter und in der Bibliothek, wie in der Web-App. **Keyboard shortcuts** im Menü **⋮** öffnet sie auch. Eine laufende Diashow hält dabei an; `Space` spielt sie weiter.

![Der Dialog Keyboard shortcuts mit den Tasten des Betrachters, der Diashow und der Bibliothek](/img/shots/desktop/keyboard-shortcuts.webp)

<Since version="1.9.0" /> Bei einem Bild auf deinem LibrePhotos-Server enthält es außerdem **Share link** und **Find similar photos**, und **Download**, **Hide photo** und **Archive photo** bei einem Foto, das nur auf dem Server liegt; siehe [Ähnliche Fotos, Stapel und mehr](./server.md#similar-photos-stacks-and-more).

Favoriten, Bewertungen, Bildbeschreibungen, Schlagwörter und Datumsangaben sind unter [Details eines Bilds bearbeiten](./editing.md) erklärt.

## Der Infobereich {#the-info-panel}

`I` (oder **Info** in der oberen Leiste) öffnet den Bereich auf der rechten Seite. Von oben nach unten, in der Reihenfolge der Web-App:

![Der Desktop-Betrachter mit dem Bild einer roten Geschenkschachtel, dem Filmstreifen darunter und dem geöffneten Infobereich rechts: Bildbeschreibung, Bewertung, Aufnahmedatum, Datei, Ordner, wo Änderungen gespeichert werden, und Schlagwörter](/img/shots/desktop/viewer-info-panel.webp)

- **Caption** (Bildbeschreibung): was du über das Bild geschrieben hast, mit dem Stift zum Ändern.
- **People** (Personen): wer auf dem Bild ist, wenn es auf deinem LibrePhotos-Server liegt und du verbunden bist.
- **Rating** (Bewertung): fünf Sterne.
- **Details**: das Aufnahmedatum (mit dem Stift zum Ändern), die Datei (Größe, Pixel, Format; bei einem Video Länge und Codec), die Kamera, das Objektiv und die Belichtung, der Ort, der Ordner und wo deine Änderungen gespeichert werden.
- **Metadata** (Metadaten): weitere Werte aus der Datei, zum Beispiel der Weißabgleich und die Software, die sie geschrieben hat.
- **Keywords** (Schlagwörter), mit dem Stift zum Ändern.
- **Albums** (Alben): <Since version="1.9.0" /> die [Alben auf diesem Computer](./albums.md#albums-on-this-computer), in denen das Bild ist, jedes mit **×** zum Herausnehmen, und die Server-Alben, in denen es ist, wenn es auf deinem Server liegt und du verbunden bist. **Add to album** (zum Album hinzufügen) fügt es einem hinzu, auf diesem Computer oder auf dem Server, für ein Bild in der Bibliothek oder auf deinem Server.
- <Since version="1.9.0" /> **Things** (Dinge) und **Similar photos** (ähnliche Fotos), die die [intelligente Suche](./library.md#smart-search) gefunden hat, für ein Bild der Bibliothek, wenn sie eingeschaltet ist. Für ein Bild auf deinem Server kommen die ähnlichen Fotos vom Server.
- **LibrePhotos**: ob der Server das Bild hat, und was er darin gefunden hat. Bei einem Bild, das noch nicht auf dem Server liegt, gibt es den Knopf **Upload to LibrePhotos**.

Ohne Server werden die Teile „People“ und „LibrePhotos“ und die Alben des Servers nicht angezeigt. Alles andere funktioniert genauso.

### Ort {#location}

Ein Bild mit einer Position zeigt seine Koordinaten, einen Knopf zum Kopieren und **Open in map** (in Karte öffnen). Der Knopf öffnet den Ort auf openstreetmap.org in deinem Browser. Der Bereich zeigt auch eine kleine Karte, wenn du in den [Einstellungen](./settings.md#maps) **Show a map from OpenStreetMap** (eine Karte von OpenStreetMap anzeigen) einschaltest. Sie ist zuerst aus, weil die Kartenbilder aus dem Internet kommen und dem Kartenserver ungefähr verraten, wo dein Bild aufgenommen wurde. Bei einem Bild, das auf deinem Server liegt, steht der Ortsname, den der Server gefunden hat, über den Koordinaten.

<Since version="1.9.0" /> Bilder auf diesem Computer zeigen auch ohne Server einen Ortsnamen: den nächsten Ort im Umkreis von 50 km mit Bezirk, Region und Land, etwa **Zermatt, Visp District, Valais, Switzerland**. Die App sucht ihn auf deinem Computer in einer Liste von rund 111.000 Orten aus [GeoNames](https://www.geonames.org), die mit ihr kommt. Es sind dieselben Orte, die ein LibrePhotos-Server standardmäßig verwendet, deshalb stimmen die Namen mit der Web-App überein. Der Stift ändert oder entfernt den Standort: siehe [Standort](./editing.md#location).
