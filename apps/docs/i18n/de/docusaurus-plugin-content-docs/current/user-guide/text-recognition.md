---
title: "Texterkennung (OCR)"
description: "Mach den Text auf deinen Fotos durchsuchbar, markiere ihn in der Fotoansicht und erfahre, was das Einschalten für den Datenschutz bedeutet."
sidebar_position: 9.5
---

## Was ist Texterkennung? {#what-is-text-recognition}

Texterkennung (OCR, optical character recognition) liest den Text, den sie auf deinen Fotos findet: Quittungen, Briefe, Schilder, Screenshots, Whiteboards, Buchseiten. LibrePhotos speichert diesen Text beim Foto. So kannst du [danach suchen](#searching-for-text) und ihn in der Fotoansicht [markieren und kopieren](#selecting-text-in-the-photo-viewer). Außerdem hilft die Texterkennung LibrePhotos, [Dokumente](#documents) von gewöhnlichen Fotos zu unterscheiden.

Bei einer neuen Installation ist die Texterkennung ausgeschaltet. Eine Administration schaltet sie für den ganzen Server ein. Danach startet jeder Benutzer sie für seine eigenen Fotos.

## Datenschutz: was das Einschalten bedeutet {#privacy}

Wenn eine Administration ein Modell wählt, bittet LibrePhotos sie um eine Bestätigung. Die Überschrift lautet **Texterkennung liest alles** (Text recognition reads everything):

> Die Texterkennung speichert den gesamten lesbaren Text jedes Fotos als Klartext in der Datenbank. Dazu gehören Dokumente, Quittungen, Briefe und Ausweise, die zufällig in deiner Bibliothek liegen. Größere Modelle sind genauer, brauchen aber pro Foto mehr Zeit und Speicher.

Einiges solltest du wissen, bevor du sie einschaltest:

- Der Text bleibt auf deinem Server. Das Modell läuft lokal, wie jedes andere Modell in LibrePhotos.
- Der Text ist nicht verschlüsselt. Wer deine Datenbank oder eine Sicherungskopie der Datenbank lesen kann, kann ihn auch lesen.
- Nur der Besitzer eines Fotos sieht seinen Text. Personen, mit denen du ein Foto oder Album teilst, und Besucher eines öffentlichen Links bekommen ihn nicht. Die Suche sieht immer nur deine eigenen Fotos.
- Schaltest du sie wieder aus, wird der bereits gelesene Text nicht gelöscht. Siehe [Wieder ausschalten](#turning-it-off).

## Einschalten {#enabling}

Eine Administration schaltet die Texterkennung unter **Kontomenü > Administration** ein. Dort findest du unter **Seiteneinstellungen** das Feld **Modell für Texterkennung (OCR)** (Text recognition (OCR) model):

| Modell | Download | Wann du es wählst |
| --- | --- | --- |
| **Keine** (None) | | Die Texterkennung ist ausgeschaltet. Das ist die Voreinstellung. |
| **PP-OCRv6 Tiny** (am schnellsten) | etwa 6 MB | Ältere oder schwache Geräte, oder wenn Tempo wichtiger ist als jedes Wort. |
| **PP-OCRv6 Small** | etwa 26 MB | Ein Ausgleich zwischen Tempo und Genauigkeit. |
| **PP-OCRv6 Medium** (am genauesten) | etwa 100 MB | Kleingedrucktes und schwierige Fotos, wenn der Rechner genug Speicher und Zeit hat. |

Wenn du ein Modell wählst, erscheint die oben [beschriebene](#privacy) Bestätigung. **Abbrechen** behält die vorherige Wahl. Nach einem Klick auf **Speichern** (**Save**) passiert Folgendes:

- Ein Auftrag **Modelle herunterladen** (**Download models**) lädt das Modell, falls es noch nicht auf dem Server liegt.
- Der Dienst `ocr` startet innerhalb von etwa einer Minute, ohne Neustart. Du siehst ihn unter **Dienste** (**Services**) in der Administration (siehe [Dienstverwaltung](./library.md#service-management)).

Zu diesem Zeitpunkt wird noch nichts gelesen. Jeder Benutzer startet das Lesen von der Seite Bibliothek aus, wie im Folgenden beschrieben.

## Text aus deinen Fotos erkennen {#extracting-text}

Öffne **Kontomenü > Bibliothek**. Unter der Überschrift **Text Recognition** (Texterkennung) findest du die Zeile **Extract Text** (Text erkennen):

- **Erkennen** (**Extract**) liest die Fotos, die noch nicht gelesen sind. Beim ersten Mal sind das alle deine Fotos. Danach liest es die Fotos, die noch keinen Text haben: neue und solche, die ein früherer Lauf nicht lesen konnte. <Since version="1.5.0" /> Bis 1.4.0 las es nur die Fotos, die seit dem letzten Lauf hinzugekommen waren. Deshalb konnte ein Foto, das fehlschlug oder dessen Vorschaubild noch nicht fertig war, für immer übersprungen werden.
- Der Pfeil neben **Erkennen** öffnet **Text für alle Fotos neu erkennen** (**Extract text again for all photos**). Das liest jedes Foto noch einmal, auch die, die schon Text haben.

Beides startet einen Auftrag **Text erkennen (OCR)** (**Extract text (OCR)**). Du verfolgst ihn unter **Kontomenü > Meine Jobs** (**My jobs**). Der Auftrag liest nur Fotos, keine Videos. Jeder Benutzer führt ihn für seine eigenen Fotos aus. Auf einem gemeinsam genutzten Server muss also jeder Benutzer selbst auf **Erkennen** klicken.

<Since version="1.5.0" /> Solange ein Modell gewählt ist, startet der Auftrag auch von selbst nach einem Scan und ein paar Minuten nach einem Upload. Er liest die Fotos, die noch keinen Text haben. Wählst du ein Modell, liest LibrePhotos deshalb nach dem nächsten Scan oder Upload deine ganze Bibliothek, nach und nach. Bis 1.4.0 lief er nur, wenn du auf **Erkennen** geklickt hast.

Ein Foto, bei dem der Texterkennungsdienst dreimal fehlschlug, liest diese automatischen Läufe nicht mehr. <Since version="1.7.0" /> **Erkennen** versucht es erneut, und **Text für alle Fotos neu erkennen** ebenfalls. Bis 1.6.0 tat das nur **Text für alle Fotos neu erkennen**. Ist der Dienst gar nicht erreichbar, zählt das nicht als Fehlschlag. <Since version="1.7.0" /> Schlägt der Dienst bei einem Foto fehl, ist das eine Warnung im Protokoll und kein [Fehlerbericht](./error-reporting.md). Die Fehler des Auftrags sagen, worauf der Dienst gestoßen ist, zum Beispiel `Failed to process image: MemoryError: ...` (Bildverarbeitung fehlgeschlagen). Bis 1.6.0 stand dort nur `Failed to process image`.

Ändert die Administration das Modell später, liest **Erkennen** auch die Fotos erneut, die mit dem vorherigen Modell gelesen wurden.

<Since version="1.8.0" /> Deine Fotos werden mit dem Modell gelesen, das die Administration gewählt hat. Bis 1.7.0 las PP-OCRv6 Small sie, egal welches Modell gewählt war. War nur ein anderes Modell auf dem Server, scheiterte jedes Foto. Nach dem Update liest ein Server, der auf **PP-OCRv6 Tiny** oder **PP-OCRv6 Medium** eingestellt ist, seine Fotos deshalb mit diesem Modell neu. Das passiert nach dem nächsten Scan oder Upload oder wenn du auf **Erkennen** klickst. Fotos, die dreimal fehlschlugen, werden ebenfalls erneut versucht. Ein Auftrag, dessen Modell nicht auf dem Server liegt, scheitert mit „The text recognition model ... is not downloaded.“ (Das Modell für die Texterkennung ... ist nicht heruntergeladen.). Er versucht nicht jedes Foto.

<Since version="1.8.0" /> Lange Textzeilen werden vollständig gelesen. Bis 1.7.0 fehlten Buchstaben in Zeilen, die länger als etwa 20 Zeichen waren. Bei den größeren Modellen waren es mehr.

:::tip Text, der mit 1.7.0 oder früher gelesen wurde

Fotos, die vor dem Update gelesen wurden, behalten ihren Text, auch wenn dessen lange Zeilen verstümmelt sind. Nutzt du die Texterkennung seit 1.7.0 oder früher mit **PP-OCRv6 Small**, öffne nach dem Update einmal den Pfeil neben **Erkennen** und wähle **Text für alle Fotos neu erkennen**. Bei Tiny oder Medium werden die Fotos, wie oben beschrieben, von selbst neu gelesen.

:::

Wie lange es dauert, hängt vom Gerät und davon ab, wie viel Text ein Foto enthält. Auf einem Desktop-Prozessor mit vier Threads brauchte ein Foto mit ein paar Zeilen etwa eine halbe Sekunde mit Tiny, eine Sekunde mit Small und fünf Sekunden mit Medium. Eine volle Textseite brauchte etwa eine, drei und zwölf Sekunden. Eine Seite mit Kleingedrucktem, 32 Zeilen über die ganze Breite, brauchte etwa 3, 7 und 30 Sekunden. Der Dienst `ocr` brauchte bis zu etwa 400 MB, 550 MB und 950 MB Speicher, auch für diese Seite.

<Since version="1.8.0" /> Eine Seite mit mehr Text, als der Dienst in einer halben Minute liest, wird in mehreren Schritten gelesen. So läuft eine dichte Seite auf einem langsamen Server nicht in das Zeitlimit eines Fotos (drei Minuten). Wird das Foto gedreht oder seine Datei zwischen zwei Schritten geändert, fängt die Seite von vorne an, höchstens dreimal. Danach zählt das Foto als fehlgeschlagen. Das Abbrechen des Auftrags stoppt ihn auch zwischen zwei Schritten einer Seite.

Ist kein Modell gewählt, sind die Knöpfe deaktiviert. Administratoren sehen dann „Choose a text recognition model in the admin area to enable this.“ (Wähle in der Administration ein Modell für die Texterkennung, um dies zu aktivieren.). Andere Benutzer sehen „Text recognition is turned off on this server. Ask your administrator to choose a text recognition model.“ (Die Texterkennung ist auf diesem Server ausgeschaltet. Bitte deine Administration, ein Modell für die Texterkennung zu wählen.).

## Nach Text suchen {#searching-for-text}

Sobald der Text eines Fotos gelesen ist, schaut auch eine normale Suche in diesen Text. Wenn du `invoice` oder `Main Street` suchst, findest du die Quittung oder das Straßenschild, auf dem diese Wörter stehen. Dazu kommen die Fotos, die über Bildbeschreibung, Ort, Person und so weiter passen. Siehe [Textsuche](./search.md#text-search).

Mit PostgreSQL (den Docker-Installationen) wird der Text Wort für Wort abgeglichen. Mit SQLite (der Windows-App und der internen Datenbank des Einzelcontainers) passt jedes Foto, dessen Text deinen Suchbegriff enthält, auch mitten in einem Wort.

## Text in der Fotoansicht markieren {#selecting-text-in-the-photo-viewer}

Hat LibrePhotos auf einem deiner Fotos Text gefunden, zeigt die Fotoansicht einen zusätzlichen Knopf in der Werkzeugleiste: **Text im Foto auswählen (T)** (Select text in photo (T)). Klicke darauf oder drücke `t`. Dann liegt der erkannte Text über dem Foto. Du kannst ihn mit der Maus markieren und wie Text auf einer Webseite kopieren. Drücke `t` noch einmal oder klicke auf **Textauswahl beenden (T)** (Stop selecting text (T)), um zum normalen Foto zurückzukehren.

Der Knopf erscheint nur bei deinen eigenen Fotos und nur, wenn auf ihnen Text gefunden wurde.

## Dokumente {#documents}

LibrePhotos nutzt den erkannten Text zusammen mit den Dingen, die es im Foto sieht (dieselben Bezeichnungen wie in den Dinge-Alben). So findet es Dokumente: Quittungen, Briefe, Formulare und Buchseiten. Ein Foto wird als **Dokument** (Document) markiert, wenn es ein Ding wie eine Quittung, eine Rechnung oder eine Buchseite zeigt. Das gilt auch, wenn zwei Hinweise zusammenkommen, zum Beispiel viel Text, ein Betrag neben einem Wort wie „total“ (Summe), oder ein Ding wie eine Speisekarte oder ein Whiteboard. Der Auftrag **Text erkennen (OCR)** prüft das für jedes Foto, das er liest. Danach kannst du Dokumente mit der Schaltfläche **Filter** aus der Zeitleiste ausblenden (siehe [Zeitleiste filtern](./viewing-photos.md#filtering-the-timeline)). Du kannst sie auf der Seite **Dokumente** durchsehen oder in einer Liste wie Favoriten oder einem Album **Nur Dokumente** (Documents only) über den [Medienknopf](./viewing-photos.md#media-filter) wählen.

Ohne Texterkennung hat LibrePhotos nichts, woran es sich halten kann. Dann wird kein Foto als Dokument erkannt. Du kannst Fotos trotzdem selbst als Dokumente markieren. Siehe [Kategorie](./viewing-photos.md#category).

## Wieder ausschalten {#turning-it-off}

Setze **Modell für Texterkennung (OCR)** zurück auf **Keine** (None). Der Dienst `ocr` wird innerhalb von etwa einer Minute nicht mehr gestartet. **Erkennen** ist für alle deaktiviert.

Das stoppt nur das Lesen neuen Textes. <Since version="1.8.0" /> Text, den ein Auftrag in diesem Moment liest, wird ebenfalls nicht gespeichert. **Der Text, der schon gelesen wurde, bleibt in der Datenbank, und die Suche findet ihn weiter.** Wenn du die Texterkennung aus Datenschutzgründen ausgeschaltet hast, bedenke das. LibrePhotos hat bisher keinen Knopf, um den gespeicherten Text zu löschen.

Für die anderen Schalter, die in den Seiteneinstellungen statt in Umgebungsvariablen liegen, siehe [Funktionsschalter](./feature-toggles.md#switches-in-site-settings).
