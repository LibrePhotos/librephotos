---
title: "Bibliothek und Suche"
description: "Die Bibliothek der Desktop-App: Ordner hinzufügen, die Zeitleiste, die Änderungen mitverfolgt, und die Suche nach Name, Ordner, Datum, Kamera, Bildbeschreibung und Schlagwort."
sidebar_position: 3
---

Die Bibliothek zeigt die Bilder und Videos in den Ordnern, die du hinzufügst, die neuesten zuerst, nach Tagen gruppiert. Die Dateien bleiben, wo sie sind: Nichts wird kopiert oder verschoben, und die Bibliothek bleibt auf dem Laufenden, wenn du in diesen Ordnern Dateien hinzufügst, änderst, umbenennst oder löschst.

<Since version="1.8.0" /> Die Bibliothek bleibt auch dann auf dem Laufenden, wenn eine andere App ein Bild speichert, indem sie eine neue Datei schreibt und an die Stelle der alten setzt, wie es viele Bildbearbeitungs-Programme tun. Das Bild bleibt in der Bibliothek, mit der Bewertung, der Bildbeschreibung, den Schlagwörtern und dem Datum, die du ihm mit **Only in this app** (nur in dieser App) gegeben hast. Ein Download, der unter seinem endgültigen Namen fertig wird, erscheint. Eine Bewertung oder ein Schlagwort, das eine andere App in einer XMP-Sidecar-Datei neben dem Bild speichert, wird sichtbar. Und wenn dein Computer meldet, dass er nicht jede Änderung in einem Ordner verfolgen konnte (zum Beispiel nach dem Kopieren von Tausenden Dateien auf einmal), liest die App diesen Ordner noch einmal. Windows meldet das nicht immer. Deshalb liest die App unter Windows außerdem alle 15 Minuten jeden Ordner noch einmal und sucht dabei nur nach Dateien, die sich geändert haben. Wenn du ein Bild nur in der Groß- und Kleinschreibung umbenennst (`IMG_1.JPG` in `img_1.jpg`), bleibt es mit seinen Details einmal in der Bibliothek.

## Ordner hinzufügen {#adding-folders}

Klicke auf **Add a folder** (Ordner hinzufügen), in der Seitenleiste oder auf der Seite **Folders** (Ordner), und wähle einen Ordner. Seine Unterordner gehören dazu. Ein Ordner innerhalb eines Ordners, den du schon hinzugefügt hast, wird nicht doppelt hinzugefügt. Wenn du einen Ordner hinzufügst, der Ordner enthält, die du vorher hinzugefügt hast, werden sie in ihn zusammengeführt.

**Folders** listet deine Ordner auf und sagt, wie viele Bilder jeder hat. **Remove from library** (aus der Bibliothek entfernen) nimmt die Bilder eines Ordners aus der Bibliothek und ihrer Suche heraus. Die Dateien selbst bleiben.

Während die App einen neuen Ordner liest, erscheinen die Bilder, sobald sie gefunden werden. Danach füllen sich ihre Datumsangaben, Größen, Kameras, Bewertungen, Bildbeschreibungen und Schlagwörter. Ein Bild ohne Aufnahmedatum wird nach dem Zeitpunkt einsortiert, zu dem die Datei zuletzt geändert wurde.

Bei einem Bild im Betrachter fügt **Add this folder to library** (diesen Ordner zur Bibliothek hinzufügen) im Menü **⋮** den Ordner hinzu, in dem es liegt.

Wie die App Ordner liest und beobachtet, steht für Entwickler unter [Entwicklung: Desktop-App](../../development/desktop.md#file-seams).

## Die Zeitleiste {#the-timeline}

**Photos** (Fotos) zeigt jedes Bild der Bibliothek. Ein Ordner in der Seitenleiste zeigt nur diesen Ordner. Klicke auf ein Bild, um es im [Betrachter](./viewer.md) zu öffnen. Dort blätterst du mit `←` und `→` durch dieselbe Liste.

## Suchen {#searching}

Tippe oben in das Suchfeld. Jedes Wort muss mit dem Anfang eines Worts übereinstimmen, unter dem das Bild bekannt ist:

- sein Dateiname und seine Endung (`IMG_2041`, `cr3`),
- seine Art (`raw`, `video`, `photo`),
- die Ordnerwörter unterhalb des Ordners, den du hinzugefügt hast (`holiday 2019`),
- das Aufnahmedatum (`2023`, `march`, `mar`, `2023-03`, `2023-03-15`) oder `undated`,
- das Format, die Kamera und das Objektiv (`heic`, `canon`, `r5`, `24-105`),
- die Bildbeschreibung und die Schlagwörter, die du oder eine andere App ihm gegeben hat (siehe [Details eines Bilds bearbeiten](./editing.md)).

So findet `march 2023 canon` die Bilder, die im März 2023 mit einer Canon-Kamera aufgenommen wurden, und `birthday` findet die, deren Bildbeschreibung oder Schlagwörter das sagen.

Die App schaut nicht auf das, was auf einem Bild zu sehen ist: Ohne Server findet `dog` nur Bilder, bei denen ein Wort in Dateiname, Ordner, Bildbeschreibung oder Schlagwörtern mit *dog* beginnt. Monatsnamen sind auf Englisch.

Ist ein Server verbunden, läuft zusätzlich die Suche des Servers. Sie findet Personen, Dinge, Orte und Bildbeschreibungen, die der Server kennt. **All** (Alle), **This computer** (Dieser Computer) und **LibrePhotos** wählen, welche Ergebnisse angezeigt werden.

<Since version="1.9.0" /> Ein Bild, das nur auf dem Server liegt, öffnet sich im Betrachter wie eines auf diesem Computer: siehe [Fotos, die nur auf dem Server liegen](./server.md#photos-only-on-the-server).
