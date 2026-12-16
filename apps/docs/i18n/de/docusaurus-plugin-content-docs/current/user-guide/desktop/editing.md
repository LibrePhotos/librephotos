---
title: "Details eines Bilds bearbeiten"
description: "Favoriten, Sternebewertungen, Bildbeschreibungen, Schlagwörter, das Aufnahmedatum und den Standort in der Desktop-App, wo sie gespeichert werden (XMP-Sidecar-Datei, die Datei selbst oder nur die App) und wie sie auf deinen LibrePhotos-Server kommen."
sidebar_position: 2
---

Der Betrachter kann sechs Details eines Bilds ändern: ob es ein Favorit ist, seine Sternebewertung, seine Bildbeschreibung, seine Schlagwörter, sein Aufnahmedatum und seinen Standort. Es sind dieselben Details, die der Foto-Betrachter der Web-App bearbeitet. Sie werden dort gespeichert, wo jede Foto-App sie lesen kann, deshalb funktionieren sie auch für Bilder, die nur auf deinem Computer liegen.

<Since version="1.9.0" /> Videos haben dieselben sechs Details. Die App schreibt nie in eine Videodatei: Die Änderungen kommen in eine [XMP-Sidecar-Datei](#the-xmp-sidecar) daneben, auch mit **Into the photo file**, oder bleiben mit **Only in this app** in der App. Eine Sidecar-Datei einer anderen App wird gelesen und aktualisiert: zuerst `clip.mp4.xmp`, dann `clip.xmp`. Liegt ein Bild mit demselben Namen im Ordner, wie bei einem Live Photo (`IMG_1.HEIC` und `IMG_1.MOV`), gehört `IMG_1.xmp` zum Bild, und das Video benutzt nur `IMG_1.MOV.xmp`. Ein LibrePhotos-Server, der so einen Ordner scannt, liest `IMG_1.xmp` weiterhin für beide. Solange du angemeldet bist, kommt die Änderung eines großen Videos auf dem Server an, sobald die App die Prüfsumme des Videos berechnet hat; schließt du die App vorher, bleibt die Änderung in der Sidecar-Datei oder der App, und der Server bekommt sie, wenn du das Video noch einmal bearbeitest.

![Der Desktop-Betrachter nach dem Bearbeiten eines Bilds: Eine Meldung sagt, dass das Datum gespeichert wurde. Der Infobereich zeigt die neue Bildbeschreibung, fünf Sterne, das Aufnahmedatum und Schlagwörter, die neben dem Foto in einer XMP-Sidecar-Datei gespeichert sind](/img/shots/desktop/editing-details.webp)

## Favorit und Bewertung {#favourite-and-rating}

- **Favorit**: der Stern in der oberen Leiste oder `F`. Ein Favorit ist ein Bild mit 4 Sternen oder mehr, wie in LibrePhotos. Wenn du einen Favoriten hinzufügst, bekommt das Bild 4 Sterne (außer es hat schon mehr). Wenn du ihn entfernst, wird die Bewertung auf 0 gesetzt. <Since version="1.9.0" /> Liegt das Bild auch auf deinem LibrePhotos-Server, entscheidet stattdessen der Server: Er gibt dem Bild die Bewertung zurück, die es vorher hatte, und die App speichert diese Bewertung dann dort, wo deine Änderungen gespeichert werden. Solange der Server nicht erreichbar ist, zeigt das Bild 0 oder 4 Sterne. Bist du mit einem Server verbunden, nutzt die App statt der 4 deine **Sterne für einen Favoriten** aus den Einstellungen des Servers.
- **Rating** (Bewertung): die fünf Sterne unter **Rating** im Infobereich oder `Ctrl+1` bis `Ctrl+5`. Klicke noch einmal auf die aktuelle Bewertung (oder drücke `Ctrl+0`), um sie zu löschen.

## Bildbeschreibung {#caption}

Klicke unter **Caption** (Bildbeschreibung) oben im Infobereich auf **Add a caption** (Bildbeschreibung hinzufügen) oder auf den Stift, tippe und klicke auf das Häkchen (oder drücke `Ctrl+Enter`). `Esc` oder das Kreuz lässt sie unverändert. Eine leere Bildbeschreibung entfernt sie.

## Schlagwörter {#keywords}

Klicke unter **Keywords** (Schlagwörter) auf **Add keywords** (Schlagwörter hinzufügen) oder auf den Stift. Tippe ein Schlagwort und drücke `Enter` (oder ein Komma), um es hinzuzufügen. Das Kreuz an einem Schlagwort entfernt es, und `Backspace` im leeren Feld entfernt das letzte. Das Häkchen speichert die Liste. Schlagwörter nennt LibrePhotos Tags: Ein Server, der das Bild scannt, macht aus jedem Schlagwort einen Tag.

Die angezeigten Schlagwörter sind die eigenen Schlagwörter des Bilds, zusammen mit dem letzten Teil jedes hierarchischen Schlagworts, das Lightroom oder digiKam geschrieben hat (`Places|France|Paris` erscheint als `Paris`). Wenn du so ein Schlagwort entfernst, entfernst du auch seinen hierarchischen Eintrag.

## Aufnahmedatum {#date-taken}

Klicke unter **Details** auf den Stift neben dem Datum, wähle Datum und Uhrzeit und klicke auf das Häkchen. Das Datum ist die Ortszeit, zu der das Bild aufgenommen wurde, ohne Zeitzone, wie das eigene Datum der Kamera. Das Bild wandert in der Bibliothek an seinen neuen Tag. Das ursprüngliche Datum der Kamera in der Datei bleibt erhalten: Das neue Datum wird als XMP-Erstellungsdatum gespeichert. LibrePhotos und andere Apps lesen es vor dem Datum der Kamera.

## Standort {#location}

<Since version="1.9.0" /> Unter **Details** öffnet der Stift neben dem Standort (oder neben **No location yet**, noch kein Standort) **Pick location** (Standort wählen). Tippe einen Ort ein und wähle ihn aus der Liste der Orte, die mit der App kommt, füge Koordinaten ein (`46.02, 7.75`) oder klicke in die Karte, wenn **Show a map from OpenStreetMap** in den [Einstellungen](./settings.md#maps) an ist, dann **Save** (Speichern). Die Suche braucht weder Internet noch Server.

Die Position wird wie die anderen Details gespeichert: in der Sidecar-Datei als XMP-GPS-Position, in einer JPEG-Datei als ihre EXIF-GPS-Position oder nur in der App. Die alte Position wird ersetzt, auch eine im eigenen XMP des Bilds, und die anderen GPS-Angaben, die zu ihr gehörten, etwa die Höhe und die Richtung, werden mit ihr entfernt. Ein Bild, das auch auf deinem Server liegt, bekommt den neuen Standort auch dort, auch wenn du ihn für viele Fotos auf einmal festlegst.

**Remove location** (Standort entfernen) fragt zuerst und nimmt das Bild dann aus **Places** (Orte) und der Standortsuche. Mit **Next to the photo (XMP sidecar)** bleibt eine Position, die in der Bilddatei selbst steht, in der Datei, aber die App merkt sich, dass du sie entfernt hast, damit sie beim erneuten Lesen der Datei nicht zurückkommt. Mit **Into the photo file** wird die Position aus der JPEG-Datei entfernt, ohne Spur der alten Koordinaten darin. Ein Bild, das auch auf deinem Server liegt, verliert seinen Standort auch dort.

Um vielen Fotos denselben Ort zu geben, wähle sie in der Bibliothek aus und nimm **Set location…** (Standort festlegen) unter **Photo actions** (⋮). Haben einige schon einen Standort, ist **Only the photos without a location** (nur die Fotos ohne Standort) angehakt; nimm den Haken weg, um auch ihren zu ersetzen.

## Wo Änderungen gespeichert werden {#where-edits-are-saved}

Wohin deine Änderungen gehen, stellst du in den [Einstellungen](./settings.md#where-edits-are-saved) unter **Where edits are saved** (wo Änderungen gespeichert werden) ein. Es funktioniert wie die Einstellung **Änderungen in Dateien schreiben** des Servers:

| Einstellung | Was passiert |
| --- | --- |
| **Next to the photo (XMP sidecar)** (neben dem Foto, in einer XMP-Sidecar-Datei; die Voreinstellung) | Eine kleine Textdatei neben dem Bild enthält die Änderungen. Die Bilddatei selbst wird nie geändert. |
| **Into the photo file** (in die Foto-Datei) | Die Änderungen werden in den eigenen XMP-Block des Bilds geschrieben, ohne es erneut zu komprimieren. Nur JPEG-Dateien lassen sich so ändern: Bei anderen Formaten wird das Speichern mit einer Meldung abgelehnt, und du kannst zur Sidecar-Datei wechseln. Eine Sidecar-Datei, die das Bild schon hat, wird auch aktualisiert, weil Apps zuerst die Sidecar-Datei lesen. Die Datei ändert sich, deshalb sieht eine Sicherung eine neue Datei. Videos werden nie geändert: Ihre Änderungen kommen in eine Sidecar-Datei. |
| **Only in this app** (nur in dieser App) | Die Änderungen bleiben nur in der Datenbank der App. Das Bild und seine Sidecar-Datei werden nicht berührt, und andere Apps sehen die Änderungen nicht. |

Jeder Infobereich zeigt unter **Edits are saved** (Änderungen werden gespeichert) in **Details**, wohin die Änderungen seines Bilds gehen.

<Since version="1.8.0" /> Wenn du ein Detail speicherst und dasselbe Bild im selben Moment drehst, droht keine beschädigte Datei mehr: Die App erledigt eins nach dem anderen. Ändert eine andere App das Bild oder seine Sidecar-Datei, während die Desktop-App darin speichert, behält die App die Version der anderen App und zeigt eine Meldung, statt sie zu überschreiben. Speichere das Detail dann noch einmal.

<Since version="1.9.0" /> Das gilt auch, wenn die App zweimal gleichzeitig läuft (auf dem Mac startet `open -n` sie ein zweites Mal). Speicherst du in ein Bild, das eine Verknüpfung (ein symbolischer Link) ist, ändert sich das Bild, auf das sie zeigt, und die Verknüpfung bleibt. Die Datei behält, was sie hatte: unter Windows ihr Erstellungsdatum, die Zugriffsregeln der Datei selbst und zusätzliche Daten, die andere Apps darin ablegen; auf dem Mac und unter Linux ihren Besitzer und ihre Gruppe, sodass ein Bild, das über seine Gruppe mit anderen geteilt ist, für sie lesbar bleibt.

### Die XMP-Sidecar-Datei {#the-xmp-sidecar}

Die Sidecar-Datei ist die Datei, die LibrePhotos selbst schreibt, wenn **Änderungen in Dateien schreiben** auf die Sidecar-Datei gestellt ist. Auch digiKam und darktable nutzen sie. (Lightroom liest nur `IMG_1234.xmp`, sieht die Änderungen der App also nur, wenn es eine solche Sidecar-Datei schon gab.)

- Eine vorhandene Sidecar-Datei wird aktualisiert: zuerst `IMG_1234.xmp`, dann `IMG_1234.jpg.xmp`, in der Reihenfolge, in der LibrePhotos sie liest (bei einem Video zuerst seine eigene `IMG_1234.mp4.xmp`). Alles andere darin (Einstellungen anderer Apps, Verlauf, Labels, andere Sprachen der Bildbeschreibung) bleibt erhalten.
- Gibt es keine, legt die App `IMG_1234.jpg.xmp` an, benannt nach dem ganzen Dateinamen. So teilen sich eine RAW-Datei und das JPEG daneben (`IMG_1234.CR2` und `IMG_1234.JPG`) nicht aus Versehen eine.
- Eine Sidecar-Datei, die die App nicht lesen kann (kein gültiges XMP), wird nie überschrieben: Das Speichern schlägt dann mit einer Meldung fehl.

Die Werte werden unter den Namen gespeichert, die LibrePhotos liest und schreibt:

| Detail | XMP-Eigenschaft |
| --- | --- |
| Bewertung (und damit Favorit) | `xmp:Rating`, 0 bis 5 |
| Bildbeschreibung | `dc:description`, der Eintrag der Standardsprache |
| Schlagwörter | `dc:subject` (und `lr:hierarchicalSubject`-Einträge werden mit ihrem Schlagwort entfernt) |
| Aufnahmedatum | `photoshop:DateCreated` |

Wenn ein Bild geöffnet wird, werden seine Details aus der Datei und dann aus der Sidecar-Datei gelesen, und die Sidecar-Datei gewinnt, wie auf dem LibrePhotos-Server. Ein Bild, das du im Explorer öffnest, zeigt also die Bewertung und die Bildbeschreibung, die eine andere App oder ein anderer Computer daneben gespeichert hat. Und ein Server, der einen Ordner mit solchen Sidecar-Dateien scannt, übernimmt die Änderungen.

### In der Bibliothek und der Datenbank {#in-the-library-and-the-database}

Bilder in deiner [Bibliothek](./library.md) behalten ihre Bewertung, ihren Favoritenstatus, ihre Bildbeschreibung und ihre Schlagwörter auch in der Datenbank der App. So kannst du nach Bildbeschreibung und Schlagwort [suchen](./library.md#searching). Bilder, die du von anderswo öffnest, bekommen dort ebenfalls eine Zeile, wenn du sie bearbeitest. Bei **Only in this app** ist die Datenbank der einzige Ort, an dem die Änderung gespeichert wird. Wenn die Datei später noch einmal gelesen wird, macht das die Änderung nicht rückgängig.

## Bilder auf deinem LibrePhotos-Server {#pictures-on-your-librephotos-server}

Wenn du [mit einem Server verbunden](./server.md) bist und das Bild dort liegt (dieselbe Datei, erkannt an ihrem Inhalt), wird jede Änderung auch an den Server gesendet: die Bewertung, die Bildbeschreibung, die Schlagwörter (als Tags) und das Aufnahmedatum. Der Server zeigt dann dasselbe wie die App.

Wenn der Server nicht erreichbar ist, wartet die Änderung in der App und wird gesendet, sobald der Server wieder antwortet (die App versucht es alle 30 Sekunden und nach dem Anmelden). Die neueste Änderung eines Details gewinnt: Drei Bewertungsänderungen, die offline gemacht wurden, senden eine Bewertung. Die [Einstellungen](./settings.md#changes-for-the-server) zeigen, wie viele Änderungen warten. Eine Änderung, die der Server ablehnt, bleibt dort mit **Try again** (erneut versuchen) erhalten und wird nicht weggeworfen.

<Since version="1.8.0" /> Eine wartende Änderung gehört zu dem Server und dem Konto, mit denen sie gemacht wurde. Wenn du dich an einem anderen Konto oder einem anderen Server anmeldest, wartet sie, bis du dich wieder an diesem Konto anmeldest. Die Änderungen des anderen Kontos werden inzwischen gesendet. Auch wenn du lange offline bist, gibt die App eine Änderung nicht mehr auf. Eine Schlagwortänderung sendet nur die Schlagwörter, die du hinzugefügt und entfernt hast. Ein Tag, den jemand in der Zwischenzeit auf dem Server zum Foto hinzugefügt hat, bleibt deshalb erhalten. Bilder, die du **Into the photo file** gespeichert hast, senden ihre Änderungen nach jedem Speichern weiter an dasselbe Foto auf dem Server, obwohl jedes Speichern die Datei ändert. Änderungen, die eine ältere Version der App beim Update noch festhielt, werden einmal an das Konto gesendet, bei dem du angemeldet bist, wenn sie seit deinem letzten Kontowechsel mit diesem Konto gemacht wurden. Eine Schlagwortänderung darunter fügt nur Schlagwörter hinzu. Änderungen, die die App nicht zuordnen kann, bleiben erhalten und werden nicht gesendet: Die [Einstellungen](./settings.md#changes-for-the-server) listen sie mit **Discard** (verwerfen) auf. Wenn du nur die Groß- und Kleinschreibung eines Schlagworts änderst (`beach` in `Beach`), wird das nicht an den Server gesendet.

Änderungen, die auf dem Server oder in der Web-App gemacht werden, kopiert die Desktop-App nicht zurück in deine Dateien.
