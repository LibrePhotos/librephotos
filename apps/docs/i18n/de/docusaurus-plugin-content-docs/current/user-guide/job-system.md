---
title: "Jobsystem"
description: "Was jeder Hintergrund-Job macht und wo du die Jobs siehst, die gelaufen sind."
sidebar_position: 23
---

## Wie funktioniert es {#how-does-it-work}

Das Jobsystem gibt dir Informationen über die lang laufenden Jobs: welcher Job gerade läuft, welcher in der Warteschlange ist, wie weit er gekommen ist und wann er gestartet und beendet wurde. Wenn ein Job nicht weitergeht, siehe [Wenn ein Job hängen bleibt](stuck-jobs.md). Das sind die verfügbaren lang laufenden Jobs:

### Fotos scannen {#scan-photos}

„Fotos scannen“ schaut sich alle Mediendateien in deinem Fotoordner an und fügt sie der Bibliothek hinzu.

Ein normaler Scan liest nur die Dateien, die neu oder geändert sind (die Datei oder eine ihrer Sidecar-Dateien), seit der letzte erfolgreiche Scan des ganzen Fotoordners begonnen hat. Ein Scan, der abgebrochen wurde oder fehlschlug, bevor er jede Datei erreicht hat, zählt nicht. Ein Scan einiger ausgewählter Dateien und ein Nextcloud-Scan zählen ebenfalls nicht. Ein vollständiger Scan liest jede Datei noch einmal.

<Since version="1.8.0" /> Eine Datei, die verschoben oder gelöscht wird, während der Scan sie liest, zum Beispiel von einer Sync-App, die ihre Downloads umbenennt, ist eine Warnung im Protokoll und kein Fehlerbericht. Der Scan führt sie trotzdem unter seinen fehlgeschlagenen Dateien auf; der nächste Scan findet sie dort, wo sie hingekommen ist.

### Ereignisalben erstellen {#generate-event-albums}

Dieser Job schaut sich alle Mediendateien an, die schon existieren. Er versucht, gemeinsame Ereignisse zu finden, indem er die Zeitstempel ansieht und die Bilder gruppiert. Liegen die Mediendateien in einem Abstand von 1 Tag und 12 Stunden, erscheinen sie im selben Ereignisalbum.

### Ereignistitel neu erstellen {#regenerate-event-titles}

Das erstellt einen Titel für das Ereignisalbum, anhand der Informationen der Mediendateien im Ereignisalbum. Seit 1.3.0 lassen Titel Gesichter mit „Noch nicht erkannt“ weg und enthalten kein doppeltes Leerzeichen mehr, wo ein Teil fehlt. Führe diesen Job einmal aus, um die Titel von Alben zu korrigieren, die eine ältere Version erstellt hat. Er speichert auch, woraus jeder Titel besteht, damit die Web-App ihn in deiner Sprache anzeigen kann.

### Weitere Fotos der Personen finden, die du benannt hast {#train-faces}

Vergleicht jedes Gesicht ohne Namen mit den Personen, die du benannt hast, und mit den Gruppen ähnlicher Gesichter und speichert, wie sicher er sich ist. Die Ergebnisse sind die Vorschläge auf der [Seite Gesichter](./face-suggestions.md).

### Fehlende Fotos löschen {#delete-missing-photos}

Findet alle fehlenden Mediendateien und entfernt sie aus der Datenbank.

### Fehlende Fotos scannen {#scan-missing-photos}

Geht jedes Foto in der Datenbank durch und markiert die, deren Datei auf dem Datenträger nicht mehr zu finden ist. Er löscht nichts. Dafür gibt es **Fehlende Fotos löschen**. Er läuft automatisch nach einem vollständigen Scan und nach jedem Scan deines eingerichteten Fotoordners. Er wird übersprungen, wenn du einen anderen Ordner scannst oder nur eine bestimmte Liste von Dateien, und wenn der Scan einen Ordner überspringen musste, den er nicht lesen konnte. Er prüft jedes Foto, bevor er etwas ändert. <Since version="1.4.0" /> Er schlägt fehl, ohne etwas zu ändern, wenn der Fotoordner nicht eingebunden zu sein scheint oder mehr als die **Grenze für fehlende Fotos** deiner Fotos als fehlend markiert würde. Siehe [Fehlende Fotos](./missing-photos.md).

### CLIP-Embeddings berechnen {#calculate-clip-embeddings}

Berechnet das OpenCLIP-Such-Embedding jedes Fotos, das noch keins hat, und baut dann den Ähnlichkeitsindex neu auf. Das wird für die semantische Suche und zum Finden ähnlicher Bilder benutzt. **Dinge erkennen** speichert die Embeddings, während es Tags vergibt. Bei eingeschaltetem Tagging füllt dieser Job also nur die Lücken. Nach einem Upgrade von einer Version mit einem anderen Modell berechnet er die Embeddings dieser Fotos an Ort und Stelle neu und gibt ihnen im selben Lauf ihre Tags.

<Since version="1.5.0" /> Auch Uploads starten ihn: Einige Minuten nach deinem letzten Upload erstellt LibrePhotos die Embeddings der hochgeladenen Fotos, die noch keins haben, und baut den Ähnlichkeitsindex neu auf. Dann führt es **Gesichts-Embeddings erstellen** für Gesichter ohne Embedding aus. Eine Folge von Uploads bekommt einen Lauf.

Wenn du die semantische Suche in deinen Einstellungen wieder einschaltest (**Fotos, die nur so ähnlich aussehen wie deine Suche** von **Keine** auf eine Zahl), startet das ihn auch für deine Fotos, damit die Suche Embeddings hat, aus denen sie antworten kann. Der Wechsel zwischen zwei Anzahlen von Ergebnissen startet nichts.

### Dinge erkennen {#find-things}

Findet die Dinge in deinen Fotos (Strand, Hund, Sonnenuntergang, ...) mit OpenCLIP, für die Alben der Dinge und für die Suche. Er läuft nach jedem Scan automatisch und deckt jedes Foto ab, das noch keine Dinge hat, auch die, die ein früherer Lauf nicht erreicht hat, weil er abgebrochen wurde oder fehlschlug.

<Since version="1.5.0" /> Du kannst ihn auch über **Kontomenü > Bibliothek** starten, unter der Überschrift **Dinge**: **Finden** deckt die Fotos ohne Dinge ab, und **Dinge für alle Fotos neu finden** (der Pfeil daneben) beschriftet jedes Foto noch einmal mit der aktuellen Liste der Dinge und ersetzt die Dinge, die er vorher gefunden hat. Deine eigenen Tags und Schlagwörter werden nie geändert. Siehe [Alben der Dinge](./albums.md#things-albums).

### Geodaten hinzufügen {#add-geolocation}

Schlägt für die GPS-Koordinaten jedes Fotos Ortsnamen nach (umgekehrte Geokodierung), damit sie in der Ortsansicht und in der Ortssuche erscheinen. Er läuft nach jedem Scan automatisch. Ein normaler Scan bearbeitet die Fotos, die seit dem Start des letzten erfolgreichen Laufs hinzugekommen sind, und dazu jedes Foto, dessen Position noch keinen nachgeschlagenen Ortsnamen hat (sein GPS hat sich in der Datei geändert, oder ein früheres Nachschlagen ist fehlgeschlagen; eine Position, an der der Anbieter keinen Ort gefunden hat, etwa auf offener See, wird erst wieder gefragt, wenn sie sich ändert). Ein vollständiger Scan geht jedes Foto durch. Ein Foto, dessen Ort für seine Position schon nachgeschlagen wurde, wird in beiden Fällen übersprungen. Ein Wechsel des **Kartenanbieters** benennt also nichts um. [Ortsnamen nachschlagen](#look-up-place-names) tut das. Er schlägt die Position nach, die LibrePhotos gespeichert hat. Der Scan hält sie mit der Datei in Einklang, außer du setzt den Ort selbst. Ein Lauf, der abgebrochen wurde oder fehlschlug, bevor er jedes Foto erreicht hat, zählt nicht als erfolgreich.

### Gesichter scannen {#scan-faces}

Sucht in deinen Fotos nach Gesichtern und speichert sie. Er läuft nach jedem Scan automatisch und sieht sich jedes Foto an, bei dem noch nicht nach Gesichtern gesucht wurde: neue Fotos, Fotos, deren Datei ersetzt wurde, und Fotos, bei denen der Dienst zur Gesichtserkennung beim letzten Mal versagt hat, zum Beispiel weil er neu startete oder ihm der Speicher ausging. Jeder solche Fehler steht in den Fehlern des Jobs, und das Foto wird beim nächsten Lauf noch einmal versucht. Ein Bild, das der Dienst gar nicht lesen kann, wird einmal aufgelistet und nicht noch einmal versucht. Wenn der Dienst bei 20 Fotos hintereinander nicht erreichbar ist, hält der Job mit dem Fehler „Face service unreachable“ (Der Gesichtsdienst ist nicht erreichbar) an, und die übrigen Fotos warten auf den nächsten Lauf. **Gesichter erneut scannen** sieht sich jedes Foto noch einmal an.

<Since version="1.8.0" /> Du kannst deine Bibliothek weiter benutzen, während er läuft. Ein Foto, dessen Datei ersetzt wird oder das du drehst oder bearbeitest, während nach seinen Gesichtern gesucht wird, wird noch einmal gelesen. So landen Gesichter des alten Bildes nie auf dem neuen. Ändert es sich währenddessen noch einmal, übernimmt es der nächste Lauf von **Gesichter scannen**. Ein Foto, von dem LibrePhotos kein neues Vorschaubild mehr machen kann (zum Beispiel eine beschädigte Datei), wird so gelesen, wie sein letztes Vorschaubild es zeigt.

### Gesichts-Embeddings erstellen {#generate-face-embeddings}

Berechnet die numerische Kodierung für Gesichter, die erkannt, aber noch nicht kodiert wurden, damit sie gruppiert und zugeordnet werden können. Er läuft automatisch als Teil von **Gesichter scannen**. Wartet kein Gesicht auf die Kodierung, ist er sofort fertig. Du siehst deshalb nicht immer eine Zeile für ihn.

<Since version="1.5.1" /> Ein Gesichtsbereich, in dem das Gesichtsmodell kein Gesicht findet (oft einer, der aus deinen Dateien importiert wurde), ist kein Fehler: Der Job zählt ihn als nicht zugeordnet, behält ihn als Personen-Tag ohne Kodierung und lässt ihn bei späteren Läufen in Ruhe, bis sich die Seiteneinstellung **Modell für Gesichtserkennung** ändert oder du im [Verarbeitungsstatus](./library.md#processing-status) auf **Erneut versuchen** drückst.

<Since version="1.9.0" /> Wenn die Dateien des gewählten **Modell für Gesichtserkennung** nicht auf der Festplatte liegen (der Download ist fehlgeschlagen oder sie wurden gelöscht), halten **Gesichter scannen** und **Gesichts-Embeddings erstellen** beim ersten Foto oder Gesicht an, schlagen mit "The face model is not installed" fehl und lassen den Rest für den nächsten Lauf nach dem Download des Modells liegen. Ein Upload führt seinen Gesichter-Schritt mit demselben Grund als fehlgeschlagen, mit einer Warnung im Log pro Upload-Job; seine Gesichter liest der nächste **Gesichter scannen**. Bis 1.8.0 schlug jedes Foto, jedes Gesicht und jeder Upload mit einem Fehlerbericht fehl.

### Ähnliche Gesichter finden {#find-similar-faces}

Teilt die Gesichter in bekannte und unbekannte Gruppen ein.

<Since version="1.5.0" /> Auch Uploads starten ihn, sobald genug neue Gesichter dazugekommen sind: mindestens 20 und mindestens 2 % aller deiner Gesichter. Damit er die Gruppen ohne Namen nicht neu nummeriert, während du sie durchgehst, wartet er bis 30 Minuten nach deinem letzten Upload und 15 Minuten nachdem du zuletzt ein Gesicht benannt, gelöscht oder wiederhergestellt hast. Er läuft höchstens einmal pro Stunde und wartet, solange ein Scan, ein Gesichtsscan, **Weitere Fotos dieser Personen finden** oder ein Upload von dir noch läuft. Jeder Lauf zählt als der letzte, auch einer, den ein Scan oder die Schaltfläche **Finden** gestartet hat.

### Modelle herunterladen {#download-models}

Das lädt die nötigen Modelle für maschinelles Lernen nach data/protected_media/data_models/ herunter.

<Since version="1.8.0" /> Ein Modell, das du in den Seiteneinstellungen wählst, während dieser Job läuft, wird immer auch heruntergeladen, vom selben Job oder von einem, der gleich danach startet. Wenn Modelle fehlen, startet ein Scan diesen Job neben sich: Deine Fotos erscheinen sofort, und die Jobs des Scans für Tags, Gesichter, Text und Suche warten auf die Modelle. Schlägt der Download fehl, enden die Jobs für Tags und Suche sofort als fehlgeschlagen, statt jedes Foto ohne ihr Modell zu versuchen. Der nächste Scan oder **Erneut versuchen** auf der Suchseite lädt es noch einmal herunter. Sobald das Suchmodell da ist, egal wie es heruntergeladen wurde, werden die Jobs für Tags, Suche und Gesichter, die ohne es endeten, von selbst wieder eingereiht. Jobs, die Modelle brauchen, warten auf den Download, der schon in der Liste steht, statt einen weiteren hinzuzufügen. Ein Download, auf den andere Jobs warten, steht jetzt von Anfang an in der Liste, und einer, den ein Neustart abgebrochen hat, beginnt von vorn.

### Ausgewählte Fotos herunterladen {#download-selected-photos}

Packt einen Download im Hintergrund in eine ZIP-Datei. Er startet, wenn du Fotos auswählst und **Herunterladen** wählst, und die App speichert die ZIP-Datei, sobald der Job fertig ist. <Since version="1.8.0" /> Ein Foto mit einer Datei braucht keinen Job: Die App speichert die Datei selbst.

<Since version="1.8.0" /> Wenn einige Dateien nicht gefunden werden konnten, endet der Job als teilweise fehlgeschlagen. Er listet bis zu 100 der fehlenden Dateien auf und zählt alle. Wenn keine gefunden werden konnte, schlägt der Job fehl, und es gibt keine ZIP-Datei. Ein Laufwerk, das nicht angeschlossen ist, ist der übliche Grund: Schließe es an und lade noch einmal herunter.

### Dateivarianten reparieren {#repair-file-variants}

Läuft nach jedem Scan, um RAW-Dateien zu reparieren, die als eigene Fotos gescannt wurden. Für jedes Foto, dessen Hauptdatei eine RAW-Datei ist, führt er es entweder mit dem passenden Bildfoto (etwa einem JPEG oder HEIC) im selben Ordner zusammen und entfernt den übrig gebliebenen Eintrag nur mit RAW, oder er macht, wenn schon eine Bilddatei angehängt ist, dieses Bild zur Hauptdatei. <Since version="1.9.0" /> Er führt auch das Video eines Live Photos, das ein eigenes Foto ist, mit seinem Bild zusammen und gibt einem Video, das in einem Foto mit demselben Namen versteckt war, einen eigenen Eintrag. Er geht die RAW-Fotos in Hunderterschritten durch und bewegt dabei seinen Fortschrittsbalken, sodass eine Bibliothek mit Zehntausenden RAW-Fotos den Worker nicht mehr über sein Speicherlimit bringt. Mehr dazu unter [Stapel und Dateivarianten](./stacks-and-file-variants.md).

<Since version="1.8.0" /> Ein Eintrag nur mit RAW, den du in ein Album gelegt, mit Tags versehen, bewertet, bearbeitet, geteilt oder kommentiert hast, dessen Kategorie du korrigiert hast, der das Cover eines Albums, eines Ereignisses oder einer Person ist, oder der im Papierkorb, ausgeblendet, archiviert oder öffentlich ist, während das Bildfoto es nicht ist, bleibt ein eigenes Foto.

### Uploads importieren {#import-uploads}

<Since version="1.5.0" /> Zeigt die Fotos und Videos, die du aus der Web-App, der Mobile-App oder einem anderen Client hochgeladen hast, während LibrePhotos sie verarbeitet: Vorschaubilder, Datumsangaben, Tags, Orte und Gesichter. Uploads, die kurz nacheinander gemacht werden, zählen in einem Job, sein Fortschritt lautet also „12 von 40“ für alle zusammen. Er endet einige Minuten nach deinem letzten Upload, sobald jeder Upload verarbeitet ist, und startet dann die Schritte für Suche und Gesichter, die unter **CLIP-Embeddings berechnen** beschrieben sind. Ein Foto, dessen Verarbeitung fehlgeschlagen ist, steht im Job mit dem Dateinamen und dem Schritt, der fehlgeschlagen ist. Er läuft neben anderen Jobs und hindert dich nie daran, einen Scan zu starten, und er kann nicht abgebrochen oder entfernt werden, solange er läuft.

### Videos analysieren {#probe-videos}

Prüft die Videos, die deiner Bibliothek hinzugefügt wurden, bevor LibrePhotos beim Scan Farbe, Codec und Pixelformat jedes Videos festgehalten hat. Er läuft nach einem Scan von selbst, nur solange solche Videos übrig sind, die meisten Scans zeigen ihn also nie. Er baut die Vorschaubilder jedes HDR-Videos neu auf, die eine ältere Version ausgewaschen gemacht hat (siehe [HDR-Videos](./photo-viewer.md#hdr-videos)). Dasselbe tut er für jedes Video, das nicht als gewöhnliches 8-Bit-4:2:0 gespeichert ist, etwa 10-Bit-Clips oder die 4:2:2-Motion-JPEG-Dateien, die ältere Kameras aufnehmen, deren animierte Vorschaubilder eine ältere Version in einer Form gemacht hat, die kein Browser abspielt. Bei jedem dieser Videos verwirft er außerdem jede umgewandelte Kopie, die noch von früher aufbewahrt wird, damit sie bei der nächsten Wiedergabe neu umgewandelt wird. Schlägt ein Neuaufbau fehl, bleibt das alte Vorschaubild. Ein Video, dessen Datei im Moment nicht gelesen werden kann, zum Beispiel auf einem Laufwerk, das nicht eingebunden ist, wird nach dem nächsten Scan einfach noch einmal versucht. Seit 1.3.0.

<Since version="1.4.0" /> Nach einem Update kann ein Admin ihn auch für die älteren Videos aller Benutzer starten, mit **Starten** auf der [Karte „Upgrade abschließen“](../installation/upgrading.md#finish-the-upgrade).

### Text erkennen (OCR) {#extract-text-ocr}

Liest den Text auf deinen Fotos, damit die Suche ihn finden kann, und benutzt ihn, um Dokumente zu erkennen. Er läuft nicht, solange die Administration das Modell für die Texterkennung auf **Keine** gestellt hat: wenn du auf der Seite Bibliothek auf **Erkennen** klickst (oder auf **Text für alle Fotos neu erkennen**) und <Since version="1.5.0" /> von selbst nach einem Scan oder einem Upload, für die Fotos, die noch keinen Text haben. Siehe [Texterkennung](./text-recognition.md).

### Bildbeschreibungen erstellen {#generate-captions}

<Since version="1.4.0" /> Gestartet mit **Erstellen** (oder **Bildbeschreibungen für alle Fotos neu erzeugen**) unter **Bildbeschreibungen** auf der Seite Bibliothek. Schreibt eine erzeugte Bildbeschreibung für jedes deiner Fotos, das keine hat, oder für jedes Foto noch einmal. Eine Bildbeschreibung, die du selbst geschrieben hast, wird nie geändert. Er läuft nach einem Scan nie von selbst. Siehe [Die ganze Bibliothek mit Bildbeschreibungen versehen](./image-captioning.md#captioning-the-whole-library).

### Stapel erkennen {#detect-stacks}

Gruppiert Serienaufnahmen zu Stapeln, mit deinen [Regeln zur Erkennung von Serienaufnahmen](./settings/index.md#set-burst-detection-rules). Er startet, wenn du auf der Seite Organisieren → Stapel auf **Stapel erkennen** klickst, und baut dann alle Serienstapel neu auf. <Since version="1.9.0" /> Er startet auch nach einem Scan, der Fotos hinzugefügt hat, und betrachtet dann nur die neuen Fotos und die, die um sie herum aufgenommen wurden. Siehe [Stapel und Dateivarianten](./stacks-and-file-variants.md).

### Doppelte Fotos erkennen {#detect-duplicate-photos}

Findet doppelte Fotos in deiner Bibliothek mit Perceptual Hashing. Er erkennt sowohl exakte Kopien (per Hash-Vergleich) als auch visuelle Duplikate (mit einem Algorithmus in zwei Durchgängen). Die Ergebnisse werden auf der Seite Organisieren angezeigt, wo du sie prüfen und verwalten kannst. Die Schaltfläche, die diesen Job dort startet, heißt **Duplikate erkennen**. Mehr dazu unter [Duplikate erkennen](./duplicate-detection.md).

### Fotodetails aus Vorschaubildern entfernen {#remove-photo-details-from-thumbnails}

Entfernt EXIF und XMP des Fotos (GPS-Position, Seriennummer der Kamera, Schlagwörter) und den Ort eines Videos aus den Vorschaubildern, die LibrePhotos 1.2.1 und älter geschrieben haben, in der Bibliothek jedes Benutzers. Ein Admin startet ihn mit **Fotodetails aus alten Vorschaubildern entfernen** unter **Administration > Verwaltungswerkzeuge**. Siehe [Nach dem Upgrade von 1.2.1 oder älter](../installation/upgrading.md#strip-thumbnail-metadata). Er schreibt nur Vorschaubilder neu, die noch Metadaten enthalten. Ihn noch einmal auszuführen ist also schnell und gefahrlos.

### Belichtungszeiten neu einlesen {#read-shutter-speeds-again}

<Since version="1.4.0" /> Liest die Belichtungszeit noch einmal für die Fotos, deren Verschlusszeit 1.3.0 oder älter falsch gespeichert hat, in der Bibliothek jedes Benutzers. Er läuft nach dem Update von einer solchen Version einmal von selbst und steht auf der [Karte „Upgrade abschließen“](../installation/upgrading.md#finish-the-upgrade). Von jedem Foto wird nur dieser eine Wert gelesen. In deine Dateien wird nichts geschrieben. Siehe [Nach dem Upgrade von 1.3.0 oder älter](../installation/upgrading.md#refresh-exposure-time).

### Papierkorb leeren {#empty-trash}

<Since version="1.4.0" /> Gestartet mit der Schaltfläche **Papierkorb leeren** auf der Seite Papierkorb. Löscht jedes Foto in deinem Papierkorb endgültig, auch die Originaldateien auf dem Datenträger. Er berührt nur deine eigenen Fotos. Ein Foto, das er nicht löschen kann, wird übersprungen und lässt den Job als fehlgeschlagen enden. Siehe [Den Papierkorb leeren](./trash.md#emptying-the-trash).

### Datumsregeln anwenden {#apply-date-rules}

<Since version="1.4.0" /> Gestartet mit **Anwenden** unter **Datumsangaben** auf der Seite Bibliothek, oder mit **Auf vorhandene Fotos anwenden** auf der Karte der Datumsregeln, nachdem du geänderte Regeln gespeichert hast. Liest das Datum jedes deiner Fotos mit deinen aktuellen Datumsregeln noch einmal und verschiebt die Fotos, deren Datum sich geändert hat, auf ihren neuen Tag. Ein Datum, das du von Hand gesetzt hast, bleibt, und in deine Dateien wird nichts geschrieben. Ein Foto, dessen Datum nicht gelesen werden kann, behält sein Datum und steht im Job. Siehe [Die Regeln anwenden](./settings/date-rules.md#applying-the-rules).

### Metadaten in Dateien schreiben {#write-metadata-to-files}

<Since version="1.4.0" /> Gestartet mit **Jetzt schreiben** unter **Änderungen in Dateien schreiben** in Einstellungen → Fotos → Erweitert. Schreibt die Änderungen, die nur in LibrePhotos sind (Bewertungen, von dir gesetzte Datumsangaben und Orte, Drehungen, Bildbeschreibungen, Tags und Gesichts-Tags), in deine Sidecar-Dateien oder Mediendateien, wie es diese Einstellung sagt. Ein Foto, bei dem nichts zu schreiben ist, bleibt unberührt. Er endet mit der Angabe, wie viele Fotos er geschrieben hat, und listet die Fotos auf, die er nicht schreiben konnte. Siehe [Die Änderungen einer ganzen Bibliothek schreiben](./exif-data.md#writing-the-edits-of-a-whole-library).

### Ortsnamen nachschlagen {#look-up-place-names}

<Since version="1.4.0" /> Fragt den **Kartenanbieter**, der in den Seiteneinstellungen gesetzt ist, noch einmal nach dem Ort jedes Fotos mit einem Ort, in der Bibliothek jedes Benutzers, zum Beispiel nach einem Wechsel zu ExifTool. Ein Admin startet ihn nach einer Bestätigung mit **Ortsnamen erneut abrufen** unter **Administration > Verwaltungswerkzeuge**. Die Fotos wandern in die Orte-Alben ihrer neuen Namen, und die Tagesalben benennen ihre Orte neu. Ein Foto, bei dem das Nachschlagen fehlschlägt, behält seinen alten Ort. Siehe [Den Anbieter wechseln](./places.md#switching-the-provider).

### Fotos verschieben {#move-photos}

<Since version="1.4.0" /> Gestartet mit **In Ordner verschieben…** bei einer Auswahl von mehr als 100 Fotos. Verschiebt deine Fotos mit allen ihren Dateien in einen anderen Ordner deiner Bibliothek, ein Foto nach dem anderen. Ein Foto, dessen Name dort schon vergeben ist, wird umbenannt oder übersprungen, wie du es gewählt hast. Ein Abbruch stoppt nach dem Foto, bei dem er gerade ist, und die Fotos, die bis dahin verschoben wurden, bleiben verschoben. Er endet mit der Angabe, wie viele Fotos verschoben wurden und wie viele dort blieben, wo sie waren. Siehe [Fotos in einen anderen Ordner verschieben](./library.md#moving-photos-to-another-folder).

<Since version="1.5.0" /> Mit **Nach Datum in Ordner sortieren** kommt jedes Foto in den Ordner seines Aufnahmedatums, und Fotos ohne Datum werden als dort bleibend gezählt.

### Doppelte Gesichter entfernen {#remove-duplicate-faces}

<Since version="1.5.0" /> Löscht die Gesichter, die auf demselben Foto doppelt gespeichert wurden, in der Bibliothek jedes Benutzers: Wo sich zwei Gesichter eines Fotos überlappen, bleibt das mit einem Namen (das ältere, wenn beide oder keins einen Namen haben). Ein Admin startet ihn nach einer Bestätigung mit **Doppelte Gesichter entfernen** unter **Administration > Verwaltungswerkzeuge**. Die gelöschten Duplikate kommen nicht in den Reiter **Gelöscht** und können nicht wiederhergestellt werden. Er endet mit der Angabe, wie viele Fotos er geprüft und wie viele Gesichter er gelöscht hat. Dieselbe Arbeit läuft über die Befehlszeile, für jeden Benutzer oder für einen:

```bash
docker compose exec backend python manage.py deduplicate_faces
docker compose exec backend python manage.py deduplicate_faces --user anna --chunk-size 200
```

`--chunk-size` (Standard 500) ist die Anzahl der Fotos, die auf einmal verglichen werden.

### Video-Vorschaubilder erstellen {#make-video-posters}

<Since version="1.5.0" /> Gibt den Videos, die vor 1.5.0 hinzugefügt wurden, das Standbild, das das Fotoraster zeigt, bis du auf ein Video zeigst, in der Bibliothek jedes Benutzers. Er läuft nach dem Update einmal von selbst und steht auf der [Karte „Upgrade abschließen“](../installation/upgrading.md#finish-the-upgrade). Jedes Bild wird aus dem großen Vorschaubild des Videos gemacht. Das geht schnell, und kein Video wird dekodiert oder geändert. Ein Video ohne großes Vorschaubild wird übersprungen, und eines, dessen Bild nicht gemacht werden kann, steht im Job. Beide spielen ihren Clip im Raster weiter ab wie bisher. Siehe [Video-Vorschauen im Raster](./feature-toggles.md#animated-video-previews).

### Dateiinhalte prüfen {#check-file-contents}

<Since version="1.5.0" /> Liest jede Datei der Bibliothek jedes Benutzers noch einmal und vergleicht sie mit dem, was LibrePhotos hat. So findet er Dateien, die ersetzt wurden und dabei ihr altes Änderungsdatum behalten haben (`cp -p`, `rsync --times`, einige Sync-Apps), was ein Scan nicht bemerkt. Ein Admin startet ihn mit **Dateiinhalte prüfen** unter **Administration > Verwaltungswerkzeuge**, für alle Benutzer oder einen Benutzer und, wenn du willst, einen Ordner der Bibliothek dieses Benutzers. Der Befehl `rehash_files` tut dasselbe. Eine geänderte Datei wird wieder importiert, wie es ein Scan täte (siehe [An Ort und Stelle ersetzte Dateien](./library.md#files-replaced-in-place)), und die Fotos, die sie enthalten, liest dann ein Scan ihres Besitzers noch einmal. Die Seite des Jobs zeigt pro Benutzer, wie viele Dateien gelesen wurden, was aus den geänderten wurde, und die Dateien, die nicht gelesen werden konnten. Er liest jedes Byte, braucht bei einer großen Bibliothek also Stunden, und andere Jobs warten, bis er fertig ist.

<Since version="1.8.0" /> Wenn ein Neustart diesen Job abbricht, liest der nächste Scan die Dateien, die er schon als geändert gefunden hatte.

### Fotos umbenennen {#rename-photos}

<Since version="1.5.0" /> Gestartet mit **Dateien umbenennen…** bei einer Auswahl von mehr als 100 Fotos. Gibt deinen Fotos mit allen ihren Dateien den Namen, der aus ihrem Aufnahmedatum gemacht wird, ein Foto nach dem anderen. Ein vergebener Name bekommt ` (1)`, ` (2)`. Ein Abbruch stoppt nach dem Foto, bei dem er gerade ist, und die Fotos, die bis dahin umbenannt wurden, behalten ihre neuen Namen. Er endet mit der Angabe, wie viele Fotos umbenannt wurden, wie viele ihre Namen behalten haben und wie viele nicht umbenannt werden konnten (ihre Dateien behalten ihre alten Namen). Siehe [Fotos nach ihrem Datum umbenennen](./library.md#renaming-photos-by-their-date).

### Gedrehte Gesichter reparieren {#repair-turned-faces}

<Since version="1.5.1" /> Manche Apps drehen die Pixel eines Fotos, wenn sie es exportieren, behalten aber die Gesichts-Tags, die sie für das Bild vor der Drehung geschrieben haben. Dieser Job schiebt diese Gesichter auf das Gesicht, in der Bibliothek jedes Benutzers. Ein Admin startet ihn auf der [Karte „Upgrade abschließen“](../installation/upgrading.md#finish-the-upgrade).

Ein Gesicht wird nur verschoben, wenn genau eine der beiden Vierteldrehungen auf einem Gesicht landet, das LibrePhotos auf dem Foto gefunden hat, und dieses Gesicht keinen Namen oder denselben Namen hat. Das Gesicht übernimmt dann den Platz und die Kodierung dieses Gesichts, und die Kopie wird gelöscht. Sie kommt nicht in den Reiter **Gelöscht**. Alles andere bleibt, wie es ist, zum Beispiel ein dort gefundenes Gesicht, das du als jemand anderen benannt hast. Deine Dateien werden nicht geändert, und es wird nicht erneut nach den Gesichtern des Fotos gesucht. Er endet mit der Angabe, wie viele Gesichter er repariert und wie viele er gelassen hat. Dieselbe Arbeit läuft über die Befehlszeile. `--dry-run` zählt nur die Gesichter:

```bash
docker compose exec backend python manage.py repair_turned_faces --dry-run
docker compose exec backend python manage.py repair_turned_faces
```

### Gesichter vermessen {#measure-faces}

<Since version="1.9.0" /> Gibt den Gesichtern, die vor 1.9.0 gefunden wurden, die Schärfe ihres Vorschaubilds und ihre relative Größe im Foto (siehe [Gesichtsqualität](./how-face-recognition-works.md#face-quality)). Das gilt für die Bibliotheken aller Benutzer. Der Job läuft nach dem Update einmal von selbst und zeigt seinen Fortschritt auf der [Karte „Upgrade abschließen“](../installation/upgrading.md#finish-the-upgrade). Gesichtsscans warten nicht auf ihn. Die Schärfe kommt aus dem Vorschaubild jedes Gesichts, die relative Größe aus seinem Rahmen auf der großen Vorschau des Fotos. Deshalb braucht es keinen Gesichtsdienst und ändert keine Datei. Ein Gesicht, das schon beide Werte hat, wird übersprungen. Ein Gesicht ohne Vorschaubild bekommt nur seine relative Größe, ein Gesicht aus einem späteren Bild eines Videos nur seine Schärfe. Ein Gesicht, dessen Vorschaubild oder Foto sich nicht lesen lässt oder dessen Foto währenddessen gedreht oder bearbeitet wird, bleibt, wie es ist. Am Ende steht, wie viele Gesichter der Job vermessen hat und wie viele er gelassen hat. Die Sicherheit des Detektors lässt sich so nicht messen. [Gesichter erneut scannen](./face-recognition.md#re-scan-faces) gibt sie den Gesichtern, die es wiederfindet.

Ein Admin kann dasselbe über die Befehlszeile starten, für die Gesichter aller Benutzer oder mit `--user` für die eines Benutzers, etwa um die gelassenen Gesichter noch einmal zu versuchen. Am Ende steht, wie viele Gesichter vermessen wurden und wie viele nicht:

```bash
docker compose exec backend python manage.py measure_faces
docker compose exec backend python manage.py measure_faces --user anna
```

### Film exportieren {#export-movie}

<Since version="1.10.0" /> Startet mit **Film erstellen** im [Film-Editor](./editing-videos.md#make-the-video). Macht das Video des Films und legt es in deine Bibliothek. Der Job läuft weiter, wenn du die Seite schließt. Brichst du ihn ab, hört er auf und lässt nichts zurück; der Film selbst bleibt. Unterbricht ihn ein Neustart, beginnt er von selbst wieder.

## Wo du Informationen über früher gelaufene Jobs bekommst {#where-to-get-information-about-previous-run-jobs}

Wenn du als Admin angemeldet bist, klicke oben rechts auf das Profilbild und gehe dann zur **Administration**. Die Jobs siehst du unten auf der Seite in einer Tabelle namens **Worker-Protokolle**.

Klicke auf eine Zeile der Tabelle **Worker-Protokolle**, um die Detailseite dieses Jobs zu öffnen. Sie zeigt die ID und den Status des Jobs, wann er eingereiht, gestartet und beendet wurde, wie lange er lief, wer ihn gestartet hat und den aktuellen Fortschrittsschritt. Wenn der Job fehlgeschlagen ist, zeigt ein Bereich **Fehlerdetails** die erfasste Fehlermeldung und die vollständigen Ergebnisdaten. Die Seite hat dieselbe Schaltfläche **Abbrechen** (solange der Job nicht beendet ist) wie seine Zeile und eine Schaltfläche **Entfernen**, die die Zeile als **Eintrag entfernen** in ihrem **⋮**-Menü anbietet, mit derselben Bestätigung. Nach **Entfernen** geht es zurück zur Liste. <Since version="1.9.0" /> Die Seite hat einen einzigen Link **Zurück** über dem Titel. Auf einem Telefon steht **Abbrechen** eines nicht beendeten Jobs über dem **⋮** der Zeile, sodass beide auf dem Bildschirm bleiben.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Fotos scannen](#scan-photos): Eine Datei, die verschoben oder gelöscht wurde, während der Scan sie las, hat einen Fehlerbericht gespeichert.
- [Weitere Fotos der Personen finden, die du benannt hast](#train-faces): Dieser Job hieß **Train Faces** (Gesichter trainieren); der Django-Admin nennt ihn noch so.
- [Modelle herunterladen](#download-models): Wenn du ein anderes Modell gewählt hast, als der Job schon bei seinen letzten Downloads war, konnte es bis zum nächsten Scan ausgelassen werden.
- [Modelle herunterladen](#download-models): Der Scan selbst hat auf die Modelle gewartet.
- [Modelle herunterladen](#download-models): Ein abgebrochener Download blieb einen Tag lang als laufend in der Liste, und ein Modell, das in der Zwischenzeit gewählt wurde, wurde nicht heruntergeladen.
- [Ausgewählte Fotos herunterladen](#download-selected-photos): Ein Download, der Fotos ausgelassen hat, wurde als abgeschlossen gemeldet.
- [Dateivarianten reparieren](#repair-file-variants): Ein Foto, das du bewertet, mit Tags versehen oder in ein Album gelegt hattest, wurde trotzdem mit der anderen Datei zusammengeführt, und was du ihm gegeben hattest, ging verloren.
- [Dateiinhalte prüfen](#check-file-contents): Fotos, deren Datei ersetzt worden war, behielten das Datum, den Ort und die Größe des alten Bildes.

**Bis 1.5.0**

- [Gesichts-Embeddings erstellen](#generate-face-embeddings): Jeder Lauf fragte die Gesichtsbereiche, die sich nicht kodieren lassen, noch einmal ab und zählte jeden als fehlgeschlagenen Eintrag. Eine Bibliothek mit vielen davon zeigte den Job deshalb als fehlgeschlagen, und die Job-Liste sagte nicht, warum.
- [Gedrehte Gesichter reparieren](#repair-turned-faces): LibrePhotos setzte ein Gesicht aus der Datei eines gedrehten Fotos eine Vierteldrehung neben das Gesicht: Es bekam nie eine Kodierung, und **Gesichter scannen** fand das Gesicht noch einmal als zweites Gesicht ohne Namen.

**Bis 1.4.0**

- [CLIP-Embeddings berechnen](#calculate-clip-embeddings): Hochgeladene Fotos erschienen erst nach dem nächsten Scan oder Neustart in der semantischen Suche. Der erste Start nach dem Upgrade macht das einmal für jeden Benutzer mit Fotos.
- [Dinge erkennen](#find-things): Dieser Job hieß **Generate Tags** (Tags erzeugen).
- [Ähnliche Gesichter finden](#find-similar-faces): Gesichter hochgeladener Fotos blieben unter den unbekannten Gesichtern, bis du von Hand trainiert hast.
- [Uploads importieren](#import-uploads): Uploads zeigten gar keinen Job.
- [Text erkennen (OCR)](#extract-text-ocr): Dieser Job lief nie von selbst.
- [Doppelte Gesichter entfernen](#remove-duplicate-faces): Nur die Aktion **Deduplicate faces** (Doppelte Gesichter entfernen) für ausgewählte Fotos im Django-Admin hat das getan.

**Bis 1.3.0**

- [Fotos scannen](#scan-photos): Jeder beendete Scan zählte als Bezug für den nächsten, auch abgebrochene und Läufe von **Stapel erkennen**, und eine Datei, die während des letzten Scans bearbeitet wurde, konnte übersprungen werden. Der erste normale Scan nach dem Upgrade prüft deshalb einmal jede Datei.
- [Ereignistitel neu erstellen](#regenerate-event-titles): Die Titel waren immer englisch.
- [Dinge erkennen](#find-things): Ein normaler Scan deckte nur Fotos ab, die seit dem letzten Lauf hinzugekommen waren. Fotos, die ein abgebrochener Lauf zurückgelassen hatte, blieben deshalb bis zu einem vollständigen Scan ohne Dinge.
- [Gesichter scannen](#scan-faces): Ein Fehler der Gesichtserkennung zählte als „keine Gesichter in diesem Foto“. Der Job meldete keinen Fehler, und erst **Gesichter erneut scannen** fand diese Gesichter später. Wenn der Gesichtserkennungsdienst beim Scannen deiner Bibliothek Probleme hatte, führe nach dem Update einmal **Gesichter erneut scannen** aus.
- [Stapel erkennen](#detect-stacks): Dieser Job stand als **Fotos scannen** in der Liste.
- [Fotodetails aus Vorschaubildern entfernen](#remove-photo-details-from-thumbnails): Das war nur der Befehl `strip_thumbnail_metadata`.
- [Wo du Informationen über früher gelaufene Jobs bekommst](#where-to-get-information-about-previous-run-jobs): Die Detailseite eines Jobs hatte weder **Abbrechen** noch **Entfernen**.
