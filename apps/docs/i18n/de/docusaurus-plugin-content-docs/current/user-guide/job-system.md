---
title: "Jobsystem"
description: "Ein Überblick darüber, was die Worker-Protokolle bedeuten"
sidebar_position: 23
---

## Wie funktioniert es {#how-does-it-work}

Das Jobsystem gibt dir Informationen über die lang laufenden Jobs: welcher Job gerade läuft, welcher in der Warteschlange ist, wie weit er gekommen ist und wann er gestartet und beendet wurde. Das sind die verfügbaren lang laufenden Jobs:

### Fotos scannen {#scan-photos}

„Fotos scannen“ schaut sich alle Mediendateien in deinem Fotoordner an und fügt sie der Bibliothek hinzu.

Ein normaler Scan liest nur die Dateien, die neu oder geändert sind (die Datei oder eine ihrer Sidecar-Dateien), seit der letzte erfolgreiche Scan des ganzen Fotoordners begonnen hat. Ein Scan, der abgebrochen wurde oder fehlschlug, bevor er jede Datei erreicht hat, zählt nicht. Ein Scan einiger ausgewählter Dateien und ein Nextcloud-Scan zählen ebenfalls nicht. Ein vollständiger Scan liest jede Datei noch einmal. <Since version="1.4.0" /> Bis 1.3.0 zählte jeder beendete Scan, auch abgebrochene und Läufe von **Stapel erkennen**, und eine Datei, die während des letzten Scans bearbeitet wurde, konnte übersprungen werden. Der erste normale Scan nach dem Upgrade prüft deshalb einmal jede Datei.

<Since version="1.8.0" /> Eine Datei, die verschoben oder gelöscht wird, während der Scan sie liest, zum Beispiel von einer Sync-App, die ihre Downloads umbenennt, ist eine Warnung im Protokoll und kein Fehlerbericht. Der Scan führt sie trotzdem unter seinen fehlgeschlagenen Dateien auf; der nächste Scan findet sie dort, wo sie hingekommen ist. Bis 1.7.0 speicherte eine solche Datei einen Fehlerbericht.

### Ereignisalben erstellen {#generate-event-albums}

Dieser Job schaut sich alle Mediendateien an, die schon existieren. Er versucht, gemeinsame Ereignisse zu finden, indem er die Zeitstempel ansieht und die Bilder gruppiert. Liegen die Mediendateien in einem Abstand von 1 Tag und 12 Stunden, erscheinen sie im selben Ereignisalbum.

### Ereignistitel neu erstellen {#regenerate-event-titles}

Das erstellt einen Titel für das Ereignisalbum, anhand der Informationen der Mediendateien im Ereignisalbum. Seit 1.3.0 lassen Titel Gesichter mit „Noch nicht erkannt“ weg und enthalten kein doppeltes Leerzeichen mehr, wo ein Teil fehlt. Führe diesen Job einmal aus, um die Titel von Alben zu korrigieren, die eine ältere Version erstellt hat. Er speichert auch, woraus jeder Titel besteht, damit die Web-App ihn in deiner Sprache anzeigen kann. <Since version="1.4.0" /> Bis 1.3.0 waren Titel immer englisch.

### Weitere Fotos der Personen finden, die du benannt hast {#train-faces}

Vergleicht jedes Gesicht ohne Namen mit den Personen, die du benannt hast, und mit den Gruppen ähnlicher Gesichter und speichert, wie sicher er sich ist. Die Ergebnisse sind die Vorschläge auf der [Seite Gesichter](./face-recognition.md#train-faces). Bis 1.7.0 hieß dieser Job **Train Faces** (Gesichter trainieren). Der Django-Admin nennt ihn noch so.

### Fehlende Fotos löschen {#delete-missing-photos}

Findet alle fehlenden Mediendateien und entfernt sie aus der Datenbank.

### Fehlende Fotos scannen {#scan-missing-photos}

Geht jedes Foto in der Datenbank durch und markiert die, deren Datei auf dem Datenträger nicht mehr zu finden ist. Er löscht nichts. Dafür gibt es **Fehlende Fotos löschen**. Er läuft automatisch nach einem vollständigen Scan und nach jedem Scan deines eingerichteten Fotoordners. Er wird übersprungen, wenn du einen anderen Ordner scannst oder nur eine bestimmte Liste von Dateien, und wenn der Scan einen Ordner überspringen musste, den er nicht lesen konnte. Er prüft jedes Foto, bevor er etwas ändert. <Since version="1.4.0" /> Er schlägt fehl, ohne etwas zu ändern, wenn der Fotoordner nicht eingebunden zu sein scheint oder mehr als die **Grenze für fehlende Fotos** deiner Fotos als fehlend markiert würde. Siehe [Fehlende Fotos](./missing-photos.md).

### CLIP-Embeddings berechnen {#calculate-clip-embeddings}

Berechnet das OpenCLIP-Such-Embedding jedes Fotos, das noch keins hat, und baut dann den Ähnlichkeitsindex neu auf. Das wird für die semantische Suche und zum Finden ähnlicher Bilder benutzt. **Dinge erkennen** speichert die Embeddings, während es Tags vergibt. Bei eingeschaltetem Tagging füllt dieser Job also nur die Lücken. Nach einem Upgrade von einer Version mit einem anderen Modell berechnet er die Embeddings dieser Fotos an Ort und Stelle neu und gibt ihnen im selben Lauf ihre Tags.

<Since version="1.5.0" /> Auch Uploads starten ihn: Einige Minuten nach deinem letzten Upload erstellt LibrePhotos die Embeddings der hochgeladenen Fotos, die noch keins haben, und baut den Ähnlichkeitsindex neu auf. Dann führt es **Gesichts-Embeddings erstellen** für Gesichter ohne Embedding aus. Eine Folge von Uploads bekommt einen Lauf. Bis 1.4.0 erschienen hochgeladene Fotos erst nach dem nächsten Scan oder Neustart in der semantischen Suche. Der erste Start nach dem Upgrade macht das einmal für jeden Benutzer mit Fotos.

Wenn du die semantische Suche in deinen Einstellungen wieder einschaltest (**Fotos, die nur so ähnlich aussehen wie deine Suche** von **Keine** auf eine Zahl), startet das ihn auch für deine Fotos, damit die Suche Embeddings hat, aus denen sie antworten kann. Der Wechsel zwischen zwei Anzahlen von Ergebnissen startet nichts.

### Dinge erkennen {#find-things}

Findet die Dinge in deinen Fotos (Strand, Hund, Sonnenuntergang, ...) mit OpenCLIP, für die Alben der Dinge und für die Suche. Er läuft nach jedem Scan automatisch und deckt jedes Foto ab, das noch keine Dinge hat, auch die, die ein früherer Lauf nicht erreicht hat, weil er abgebrochen wurde oder fehlschlug. <Since version="1.4.0" /> Bis 1.3.0 deckte ein normaler Scan nur Fotos ab, die seit dem letzten Lauf hinzugekommen waren. Fotos, die ein abgebrochener Lauf übrig ließ, blieben deshalb bis zu einem vollständigen Scan ohne Dinge.

<Since version="1.5.0" /> Du kannst ihn auch über **Kontomenü > Bibliothek** starten, unter der Überschrift **Dinge**: **Finden** deckt die Fotos ohne Dinge ab, und **Dinge für alle Fotos neu finden** (der Pfeil daneben) beschriftet jedes Foto noch einmal mit der aktuellen Liste der Dinge und ersetzt die Dinge, die er vorher gefunden hat. Deine eigenen Tags und Schlagwörter werden nie geändert. Siehe [Alben der Dinge](./albums.md#things-albums). Bis 1.4.0 hieß dieser Job **Generate Tags** (Tags erzeugen).

### Geodaten hinzufügen {#add-geolocation}

Schlägt für die GPS-Koordinaten jedes Fotos Ortsnamen nach (umgekehrte Geokodierung), damit sie in der Ortsansicht und in der Ortssuche erscheinen. Er läuft nach jedem Scan automatisch. Ein normaler Scan bearbeitet die Fotos, die seit dem Start des letzten erfolgreichen Laufs hinzugekommen sind, und dazu jedes Foto, dessen Position noch keinen nachgeschlagenen Ortsnamen hat (sein GPS hat sich in der Datei geändert, oder ein früheres Nachschlagen ist fehlgeschlagen; eine Position, an der der Anbieter keinen Ort gefunden hat, etwa auf offener See, wird erst wieder gefragt, wenn sie sich ändert). Ein vollständiger Scan geht jedes Foto durch. Ein Foto, dessen Ort für seine Position schon nachgeschlagen wurde, wird in beiden Fällen übersprungen. Ein Wechsel des **Kartenanbieters** benennt also nichts um. [Ortsnamen nachschlagen](#look-up-place-names) tut das. Er schlägt die Position nach, die LibrePhotos gespeichert hat. Der Scan hält sie mit der Datei in Einklang, außer du setzt den Ort selbst. Ein Lauf, der abgebrochen wurde oder fehlschlug, bevor er jedes Foto erreicht hat, zählt nicht als erfolgreich.

### Gesichter scannen {#scan-faces}

Sucht in deinen Fotos nach Gesichtern und speichert sie. Er läuft nach jedem Scan automatisch und sieht sich jedes Foto an, bei dem noch nicht nach Gesichtern gesucht wurde: neue Fotos, Fotos, deren Datei ersetzt wurde, und Fotos, bei denen der Dienst zur Gesichtserkennung beim letzten Mal versagt hat, zum Beispiel weil er neu startete oder ihm der Speicher ausging. Jeder solche Fehler steht in den Fehlern des Jobs, und das Foto wird beim nächsten Lauf noch einmal versucht. Ein Bild, das der Dienst gar nicht lesen kann, wird einmal aufgelistet und nicht noch einmal versucht. Wenn der Dienst bei 20 Fotos hintereinander nicht erreichbar ist, hält der Job mit dem Fehler „Face service unreachable“ (Der Gesichtsdienst ist nicht erreichbar) an, und die übrigen Fotos warten auf den nächsten Lauf. **Gesichter erneut scannen** sieht sich jedes Foto noch einmal an.

<Since version="1.8.0" /> Du kannst deine Bibliothek weiter benutzen, während er läuft. Ein Foto, dessen Datei ersetzt wird oder das du drehst oder bearbeitest, während nach seinen Gesichtern gesucht wird, wird noch einmal gelesen. So landen Gesichter des alten Bildes nie auf dem neuen. Ändert es sich währenddessen noch einmal, übernimmt es der nächste Lauf von **Gesichter scannen**. Ein Foto, von dem LibrePhotos kein neues Vorschaubild mehr machen kann (zum Beispiel eine beschädigte Datei), wird so gelesen, wie sein letztes Vorschaubild es zeigt.

<Since version="1.4.0" /> Bis 1.3.0 zählte ein Fehler der Gesichtserkennung als „keine Gesichter in diesem Foto“. Der Job meldete keinen Fehler, und erst **Gesichter erneut scannen** fand diese Gesichter später. Wenn der Dienst zur Gesichtserkennung Probleme hatte, als deine Bibliothek gescannt wurde, führe nach dem Update einmal **Gesichter erneut scannen** aus.

<Since version="1.9.0" /> Bevor er nach Gesichtern sucht, vermisst er deine Gesichter, die noch keine Schärfe oder relative Größe haben (siehe [Gesichter vermessen](#measure-faces)).

### Gesichts-Embeddings erstellen {#generate-face-embeddings}

Berechnet die numerische Kodierung für Gesichter, die erkannt, aber noch nicht kodiert wurden, damit sie gruppiert und zugeordnet werden können. Er läuft automatisch als Teil von **Gesichter scannen**. Wartet kein Gesicht auf die Kodierung, ist er sofort fertig. Du siehst deshalb nicht immer eine Zeile für ihn.

<Since version="1.5.1" /> Ein Gesichtsbereich, in dem das Gesichtsmodell kein Gesicht findet (oft einer, der aus deinen Dateien importiert wurde), ist kein Fehler: Der Job zählt ihn als nicht zugeordnet, behält ihn als Personen-Tag ohne Kodierung und lässt ihn bei späteren Läufen in Ruhe, bis sich die Seiteneinstellung **Modell für Gesichtserkennung** ändert oder du im [Verarbeitungsstatus](./library.md#processing-status) auf **Erneut versuchen** drückst. Bis 1.5.0 fragte jeder Lauf noch einmal und zählte jeden solchen Bereich als fehlgeschlagenen Eintrag. Eine Bibliothek mit vielen davon zeigte den Job deshalb als fehlgeschlagen, und die Jobliste sagte nicht, warum.

### Ähnliche Gesichter finden {#find-similar-faces}

Teilt die Gesichter in bekannte und unbekannte Gruppen ein.

<Since version="1.5.0" /> Auch Uploads starten ihn, sobald genug neue Gesichter dazugekommen sind: mindestens 20 und mindestens 2 % aller deiner Gesichter. Damit er die Gruppen ohne Namen nicht neu nummeriert, während du sie durchgehst, wartet er bis 30 Minuten nach deinem letzten Upload und 15 Minuten nachdem du zuletzt ein Gesicht benannt, gelöscht oder wiederhergestellt hast. Er läuft höchstens einmal pro Stunde und wartet, solange ein Scan, ein Gesichtsscan, **Weitere Fotos dieser Personen finden** oder ein Upload von dir noch läuft. Jeder Lauf zählt als der letzte, auch einer, den ein Scan oder die Schaltfläche **Finden** gestartet hat. Bis 1.4.0 blieben Gesichter hochgeladener Fotos unter den unbekannten Gesichtern, bis du von Hand trainiert hast.

### Modelle herunterladen {#download-models}

Das lädt die nötigen Modelle für maschinelles Lernen nach data/protected_media/data_models/ herunter.

<Since version="1.8.0" /> Ein Modell, das du in den Seiteneinstellungen wählst, während dieser Job läuft, wird immer auch heruntergeladen, vom selben Job oder von einem, der gleich danach startet. Bis 1.7.0 konnte es sein, dass ein anderes Modell, das gewählt wurde, als der Job schon bei seinen letzten Downloads war, bis zum nächsten Scan ausgelassen wurde. Wenn Modelle fehlen, startet ein Scan diesen Job neben sich: Deine Fotos erscheinen sofort, und die Jobs des Scans für Tags, Gesichter, Text und Suche warten auf die Modelle. Bis 1.7.0 wartete der Scan selbst. Schlägt der Download fehl, enden die Jobs für Tags und Suche sofort als fehlgeschlagen, statt jedes Foto ohne ihr Modell zu versuchen. Der nächste Scan oder **Erneut versuchen** auf der Suchseite lädt es noch einmal herunter. Sobald das Suchmodell da ist, egal wie es heruntergeladen wurde, werden die Jobs für Tags, Suche und Gesichter, die ohne es endeten, von selbst wieder eingereiht. Jobs, die Modelle brauchen, warten auf den Download, der schon in der Liste steht, statt einen weiteren hinzuzufügen. Ein Download, auf den andere Jobs warten, steht jetzt von Anfang an in der Liste, und einer, den ein Neustart abgebrochen hat, beginnt von vorn. Bis 1.7.0 blieb er einen Tag lang als laufend in der Liste, und ein Modell, das in der Zwischenzeit gewählt wurde, wurde nicht heruntergeladen.

### Ausgewählte Fotos herunterladen {#download-selected-photos}

Packt einen Download im Hintergrund in eine ZIP-Datei. Er startet, wenn du Fotos auswählst und **Herunterladen** wählst, und die App speichert die ZIP-Datei, sobald der Job fertig ist. <Since version="1.8.0" /> Ein Foto mit einer Datei braucht keinen Job: Die App speichert die Datei selbst.

<Since version="1.8.0" /> Wenn einige Dateien nicht gefunden werden konnten, endet der Job als teilweise fehlgeschlagen. Er listet bis zu 100 der fehlenden Dateien auf und zählt alle. Wenn keine gefunden werden konnte, schlägt der Job fehl, und es gibt keine ZIP-Datei. Ein Laufwerk, das nicht angeschlossen ist, ist der übliche Grund: Schließe es an und lade noch einmal herunter. Bis 1.7.0 wurde ein solcher Job als abgeschlossen gemeldet.

### Dateivarianten reparieren {#repair-file-variants}

Läuft nach jedem Scan, um RAW-Dateien zu reparieren, die als eigene Fotos gescannt wurden. Für jedes Foto, dessen Hauptdatei eine RAW-Datei ist, führt er es entweder mit dem passenden Bildfoto (etwa einem JPEG oder HEIC) im selben Ordner zusammen und entfernt den übrig gebliebenen Eintrag nur mit RAW, oder er macht, wenn schon eine Bilddatei angehängt ist, dieses Bild zur Hauptdatei. Er ordnet Videos von Live Photos, die getrennt gescannt wurden, nicht neu zu. Diese werden nur während eines Scans zugeordnet. Mehr dazu unter [Stapel und Dateivarianten](./stacks-and-file-variants.md).

<Since version="1.8.0" /> Ein Eintrag nur mit RAW, den du in ein Album gelegt, mit Tags versehen, bewertet, bearbeitet, geteilt oder kommentiert hast, dessen Kategorie du korrigiert hast, der das Cover eines Albums, eines Ereignisses oder einer Person ist, oder der im Papierkorb, ausgeblendet, archiviert oder öffentlich ist, während das Bildfoto es nicht ist, bleibt ein eigenes Foto. Bis 1.7.0 wurde er trotzdem zusammengeführt, und was du ihm gegeben hattest, ging verloren.

### Uploads importieren {#import-uploads}

<Since version="1.5.0" /> Zeigt die Fotos und Videos, die du aus der Web-App, der Mobile-App oder einem anderen Client hochgeladen hast, während LibrePhotos sie verarbeitet: Vorschaubilder, Datumsangaben, Tags, Orte und Gesichter. Uploads, die kurz nacheinander gemacht werden, zählen in einem Job, sein Fortschritt lautet also „12 von 40“ für alle zusammen. Er endet einige Minuten nach deinem letzten Upload, sobald jeder Upload verarbeitet ist, und startet dann die Schritte für Suche und Gesichter, die unter **CLIP-Embeddings berechnen** beschrieben sind. Ein Foto, dessen Verarbeitung fehlgeschlagen ist, steht im Job mit dem Dateinamen und dem Schritt, der fehlgeschlagen ist. Er läuft neben anderen Jobs und hindert dich nie daran, einen Scan zu starten, und er kann nicht abgebrochen oder entfernt werden, solange er läuft. Bis 1.4.0 zeigten Uploads gar keinen Job.

### Videos analysieren {#probe-videos}

Prüft die Videos, die deiner Bibliothek hinzugefügt wurden, bevor LibrePhotos beim Scan Farbe, Codec und Pixelformat jedes Videos festgehalten hat. Er läuft nach einem Scan von selbst, nur solange solche Videos übrig sind, die meisten Scans zeigen ihn also nie. Er baut die Vorschaubilder jedes HDR-Videos neu auf, die eine ältere Version ausgewaschen gemacht hat (siehe [HDR-Videos](./viewing-photos.md#hdr-videos)). Dasselbe tut er für jedes Video, das nicht als gewöhnliches 8-Bit-4:2:0 gespeichert ist, etwa 10-Bit-Clips oder die 4:2:2-Motion-JPEG-Dateien, die ältere Kameras aufnehmen, deren animierte Vorschaubilder eine ältere Version in einer Form gemacht hat, die kein Browser abspielt. Bei jedem dieser Videos verwirft er außerdem jede umgewandelte Kopie, die noch von früher aufbewahrt wird, damit sie bei der nächsten Wiedergabe neu umgewandelt wird. Schlägt ein Neuaufbau fehl, bleibt das alte Vorschaubild. Ein Video, dessen Datei im Moment nicht gelesen werden kann, zum Beispiel auf einem Laufwerk, das nicht eingebunden ist, wird nach dem nächsten Scan einfach noch einmal versucht. Seit 1.3.0.

<Since version="1.4.0" /> Nach einem Update kann ein Admin ihn auch für die älteren Videos aller Benutzer starten, mit **Starten** auf der [Karte „Upgrade abschließen“](../installation/upgrading.md#finish-the-upgrade).

### Text erkennen (OCR) {#extract-text-ocr}

Liest den Text auf deinen Fotos, damit die Suche ihn finden kann, und benutzt ihn, um Dokumente zu erkennen. Er läuft nur, solange ein Administrator ein Modell für Texterkennung gewählt hat: wenn du auf der Seite Bibliothek auf **Erkennen** klickst (oder auf **Text für alle Fotos neu erkennen**) und <Since version="1.5.0" /> von selbst nach einem Scan oder einem Upload, für die Fotos, die noch keinen Text haben. Bis 1.4.0 lief er nie von selbst. Siehe [Texterkennung](./text-recognition.md).

### Bildbeschreibungen erstellen {#generate-captions}

<Since version="1.4.0" /> Gestartet mit **Erstellen** (oder **Bildbeschreibungen für alle Fotos neu erzeugen**) unter **Bildbeschreibungen** auf der Seite Bibliothek. Schreibt eine erzeugte Bildbeschreibung für jedes deiner Fotos, das keine hat, oder für jedes Foto noch einmal. Eine Bildbeschreibung, die du selbst geschrieben hast, wird nie geändert. Er läuft nach einem Scan nie von selbst. Siehe [Die ganze Bibliothek mit Bildbeschreibungen versehen](./image-captioning.md#captioning-the-whole-library).

### Stapel erkennen {#detect-stacks}

Gruppiert Serienaufnahmen zu Stapeln, mit deinen [Regeln zur Erkennung von Serienaufnahmen](./settings/index.md#set-burst-detection-rules). Er startet, wenn du auf der Seite Organisieren → Stapel auf **Stapel erkennen** klickst. Siehe [Stapel und Dateivarianten](./stacks-and-file-variants.md). <Since version="1.4.0" /> Bis 1.3.0 stand er als **Fotos scannen** in der Liste.

### Doppelte Fotos erkennen {#detect-duplicate-photos}

Findet doppelte Fotos in deiner Bibliothek mit Perceptual Hashing. Er erkennt sowohl exakte Kopien (per Hash-Vergleich) als auch visuelle Duplikate (mit einem Algorithmus in zwei Durchgängen). Die Ergebnisse werden auf der Seite Organisieren angezeigt, wo du sie prüfen und verwalten kannst. Die Schaltfläche, die diesen Job dort startet, heißt **Duplikate erkennen**. Mehr dazu unter [Duplikate erkennen](./duplicate-detection.md).

### Fotodetails aus Vorschaubildern entfernen {#remove-photo-details-from-thumbnails}

Entfernt EXIF und XMP des Fotos (GPS-Position, Seriennummer der Kamera, Schlagwörter) und den Ort eines Videos aus den Vorschaubildern, die LibrePhotos 1.2.1 und älter geschrieben haben, in der Bibliothek jedes Benutzers. Ein Admin startet ihn mit **Fotodetails aus alten Vorschaubildern entfernen** unter **Administration > Verwaltungswerkzeuge**. Siehe [Nach dem Upgrade von 1.2.1 oder älter](../installation/upgrading.md#strip-thumbnail-metadata). Er schreibt nur Vorschaubilder neu, die noch Metadaten enthalten. Ihn noch einmal auszuführen ist also schnell und gefahrlos. <Since version="1.4.0" /> Bis 1.3.0 war das nur der Befehl `strip_thumbnail_metadata`.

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

`--chunk-size` (Standard 500) ist die Anzahl der Fotos, die auf einmal verglichen werden. Bis 1.4.0 tat das nur die Aktion **Deduplicate faces** (Doppelte Gesichter entfernen) für ausgewählte Fotos im Django-Admin.

### Video-Vorschaubilder erstellen {#make-video-posters}

<Since version="1.5.0" /> Gibt den Videos, die vor 1.5.0 hinzugefügt wurden, das Standbild, das das Fotoraster zeigt, bis du auf ein Video zeigst, in der Bibliothek jedes Benutzers. Er läuft nach dem Update einmal von selbst und steht auf der [Karte „Upgrade abschließen“](../installation/upgrading.md#finish-the-upgrade). Jedes Bild wird aus dem großen Vorschaubild des Videos gemacht. Das geht schnell, und kein Video wird dekodiert oder geändert. Ein Video ohne großes Vorschaubild wird übersprungen, und eines, dessen Bild nicht gemacht werden kann, steht im Job. Beide spielen ihren Clip im Raster weiter ab wie bisher. Siehe [Video-Vorschauen im Raster](./feature-toggles.md#animated-video-previews).

### Dateiinhalte prüfen {#check-file-contents}

<Since version="1.5.0" /> Liest jede Datei der Bibliothek jedes Benutzers noch einmal und vergleicht sie mit dem, was LibrePhotos hat. So findet er Dateien, die ersetzt wurden und dabei ihr altes Änderungsdatum behalten haben (`cp -p`, `rsync --times`, einige Sync-Apps), was ein Scan nicht bemerkt. Ein Admin startet ihn mit **Dateiinhalte prüfen** unter **Administration > Verwaltungswerkzeuge**, für alle Benutzer oder einen Benutzer und, wenn du willst, einen Ordner der Bibliothek dieses Benutzers. Der Befehl `rehash_files` tut dasselbe. Eine geänderte Datei wird wieder importiert, wie es ein Scan täte (siehe [An Ort und Stelle ersetzte Dateien](./library.md#files-replaced-in-place)), und die Fotos, die sie enthalten, liest dann ein Scan ihres Besitzers noch einmal. Die Seite des Jobs zeigt pro Benutzer, wie viele Dateien gelesen wurden, was aus den geänderten wurde, und die Dateien, die nicht gelesen werden konnten. Er liest jedes Byte, braucht bei einer großen Bibliothek also Stunden, und andere Jobs warten, bis er fertig ist.

<Since version="1.8.0" /> Wenn ein Neustart diesen Job abbricht, liest der nächste Scan die Dateien, die er schon als geändert gefunden hatte. Bis 1.7.0 behielten ihre Fotos das Datum, den Ort und die Größe des alten Bildes.

### Fotos umbenennen {#rename-photos}

<Since version="1.5.0" /> Gestartet mit **Dateien umbenennen…** bei einer Auswahl von mehr als 100 Fotos. Gibt deinen Fotos mit allen ihren Dateien den Namen, der aus ihrem Aufnahmedatum gemacht wird, ein Foto nach dem anderen. Ein vergebener Name bekommt ` (1)`, ` (2)`. Ein Abbruch stoppt nach dem Foto, bei dem er gerade ist, und die Fotos, die bis dahin umbenannt wurden, behalten ihre neuen Namen. Er endet mit der Angabe, wie viele Fotos umbenannt wurden, wie viele ihre Namen behalten haben und wie viele nicht umbenannt werden konnten (ihre Dateien behalten ihre alten Namen). Siehe [Fotos nach ihrem Datum umbenennen](./library.md#renaming-photos-by-their-date).

### Gedrehte Gesichter reparieren {#repair-turned-faces}

<Since version="1.5.1" /> Manche Apps drehen die Pixel eines Fotos, wenn sie es exportieren, behalten aber die Gesichts-Tags, die sie für das Bild vor der Drehung geschrieben haben. Bis 1.5.0 setzte LibrePhotos ein solches Gesicht eine Vierteldrehung neben das Gesicht: Es bekam nie eine Kodierung, und **Gesichter scannen** fand das Gesicht noch einmal als zweites Gesicht ohne Namen. Dieser Job schiebt diese Gesichter auf das Gesicht, in der Bibliothek jedes Benutzers. Ein Admin startet ihn auf der [Karte „Upgrade abschließen“](../installation/upgrading.md#finish-the-upgrade).

Ein Gesicht wird nur verschoben, wenn genau eine der beiden Vierteldrehungen auf einem Gesicht landet, das LibrePhotos auf dem Foto gefunden hat, und dieses Gesicht keinen Namen oder denselben Namen hat. Das Gesicht übernimmt dann den Platz und die Kodierung dieses Gesichts, und die Kopie wird gelöscht. Sie kommt nicht in den Reiter **Gelöscht**. Alles andere bleibt, wie es ist, zum Beispiel ein dort gefundenes Gesicht, das du als jemand anderen benannt hast. Deine Dateien werden nicht geändert, und es wird nicht erneut nach den Gesichtern des Fotos gesucht. Er endet mit der Angabe, wie viele Gesichter er repariert und wie viele er gelassen hat. Dieselbe Arbeit läuft über die Befehlszeile. `--dry-run` zählt nur die Gesichter:

```bash
docker compose exec backend python manage.py repair_turned_faces --dry-run
docker compose exec backend python manage.py repair_turned_faces
```

### Gesichter vermessen {#measure-faces}

<Since version="1.9.0" /> Gibt den Gesichtern, die vor 1.9.0 gefunden wurden, die Schärfe ihres Vorschaubilds und ihre relative Größe im Foto (siehe [Gesichtsqualität](./face-recognition.md#face-quality)). Das ist kein eigener Job: Jeder Lauf von **Gesichter scannen** erledigt es zuerst, für die Gesichter des Benutzers, für den er scannt, bevor er nach neuen Gesichtern sucht. Die Schärfe kommt aus dem Vorschaubild jedes Gesichts, die relative Größe aus seinem Rahmen auf der großen Vorschau des Fotos. Deshalb braucht es keinen Gesichtsdienst und ändert keine Datei. Ein Gesicht, das schon beide Werte hat, wird übersprungen. Nur der erste Gesichtsscan nach dem Update auf 1.9.0 braucht deshalb merklich länger, bevor er mit den Fotos beginnt. Ein Gesicht ohne Vorschaubild bekommt nur seine relative Größe, ein Gesicht aus einem späteren Bild eines Videos nur seine Schärfe. Ein Gesicht, dessen Vorschaubild oder Foto sich nicht lesen lässt oder dessen Foto währenddessen gedreht oder bearbeitet wird, bleibt für den nächsten Lauf. Die Sicherheit des Detektors lässt sich so nicht messen. [Gesichter erneut scannen](./face-recognition.md#re-scan-faces) gibt sie den Gesichtern, die es wiederfindet.

Ein Admin kann die Gesichter aller Benutzer auch auf einmal über die Befehlszeile vermessen, oder mit `--user` die eines Benutzers. Am Ende steht, wie viele Gesichter vermessen wurden und wie viele nicht:

```bash
docker compose exec backend python manage.py measure_faces
docker compose exec backend python manage.py measure_faces --user anna
```

## Wo du Informationen über früher gelaufene Jobs bekommst {#where-to-get-information-about-previous-run-jobs}

Wenn du als Admin angemeldet bist, klicke oben rechts auf das Profilbild und gehe dann zur **Administration**. Die Jobs siehst du unten auf der Seite in einer Tabelle namens **Worker-Protokolle**.

Klicke auf eine Zeile der Tabelle **Worker-Protokolle**, um die Detailseite dieses Jobs zu öffnen. Sie zeigt die ID und den Status des Jobs, wann er eingereiht, gestartet und beendet wurde, wie lange er lief, wer ihn gestartet hat und den aktuellen Fortschrittsschritt. Wenn der Job fehlgeschlagen ist, zeigt ein Bereich **Fehlerdetails** die erfasste Fehlermeldung und die vollständigen Ergebnisdaten. Die Seite hat dieselbe Schaltfläche **Abbrechen** (solange der Job nicht beendet ist) wie seine Zeile und eine Schaltfläche **Entfernen**, die die Zeile als **Eintrag entfernen** in ihrem **⋮**-Menü anbietet, mit derselben Bestätigung. Nach **Entfernen** geht es zurück zur Liste. <Since version="1.4.0" /> Bis 1.3.0 hatte die Detailseite keine der beiden Schaltflächen.

## Was tun, wenn ein Job hängt {#what-to-do-when-a-job-gets-stuck}

LibrePhotos prüft jede Stunde, welche Jobs einen Tag lang keinen Fortschritt gemacht haben, und markiert sie als fehlgeschlagen, mit dem Fehler „Job made no progress for 24 hours“ (Der Job hat 24 Stunden lang keinen Fortschritt gemacht). Der Job behält die Fehler, die er schon aufgezeichnet hatte. Ein Job, der tagelang läuft, aber weiter Fortschritte macht, wie der erste Scan einer großen Bibliothek, wird in Ruhe gelassen. Die Schwelle ist die Variable `STUCK_JOB_HOURS` (siehe [Umgebungsvariablen](../installation/environment-variables.md#stuck-jobs)). <Since version="1.4.0" /> Bis 1.3.0 wurde jeder Job 24 Stunden nach seinem Start als fehlgeschlagen markiert, auch wenn er noch arbeitete.

<Since version="1.5.0" /> Auch ein Job, mit dem ein laufender Worker noch beschäftigt ist, wird in Ruhe gelassen, egal wie lange er ohne Fortschritt bleibt: **Ähnliche Gesichter finden** meldet keinen, während er die Gesichter einer großen Bibliothek gruppiert. Bis 1.4.0 konnte ein solcher Job als fehlgeschlagen markiert werden, während er arbeitete, und wurde auch dann noch als fehlgeschlagen angezeigt, nachdem er erfolgreich war.

<Since version="1.7.0" /> Das gilt auch für einen Job, dessen Arbeit noch in der Warteschlange wartet, zum Beispiel hinter dem Scan einer großen Bibliothek eines anderen Benutzers: Er startet, wenn er an der Reihe ist. Bis 1.6.0 wurde ein solcher Job nach einem Tag des Wartens als fehlgeschlagen markiert und tat dann nichts, wenn er an der Reihe war.

<Since version="1.7.0" /> Ein Job führt jetzt immer genau die Fotos aus, die er beim Start gezählt hat, und erreicht mit dem letzten von ihnen 100 %. Fotos, die die Arbeit erst brauchen, nachdem er gestartet ist, warten auf den nächsten Lauf. Bis 1.6.0 konnte ein Job unter 100 % stehen bleiben, wenn ein anderer Job in der Zwischenzeit einige seiner Fotos erledigt hatte (er zählte dann einen Tag lang als laufend und hielt den nächsten Start auf), oder 100 % erreichen und seine Folgejobs starten, bevor alle seine Fotos fertig waren. Arbeit, die nach einem Neustart noch einmal läuft, wird auch nicht mehr doppelt gezählt.

<Since version="1.7.0" /> Einige Jobs betreffen den ganzen Server und nicht die Bibliothek eines Benutzers: **Ortsnamen nachschlagen**, **Dateiinhalte prüfen**, **Modelle herunterladen** und die Upgrade-Aufgaben (etwa **Fotodetails aus Vorschaubildern entfernen**). Davon läuft jeweils nur einer zugleich, egal welcher Admin ihn startet. Ein zweiter Start antwortet, dass der Job schon läuft. Ein Scan startet nicht, solange ein Verschieben oder Umbenennen deiner Fotos läuft, ebenso wie ein Verschieben auf einen Scan wartet. Ein Verschieben oder Umbenennen weniger Fotos auf einmal erscheint deshalb in der Jobliste als kurzer Job **Fotos verschieben** oder **Fotos umbenennen**. Ein Job, der in der Warteschlange wartet, bis er an der Reihe ist, zählt als laufend, egal wie lange er wartet, damit derselbe Job in der Zwischenzeit nicht zweimal gestartet wird. Bis 1.6.0 konnten zwei Admins denselben serverweiten Job nebeneinander laufen lassen, und ein Scan konnte mitten in einem Verschieben starten.

<Since version="1.5.0" /> Wenn LibrePhotos neu startet, während Jobs laufen (ein Update, eine geänderte Compose-Datei, ein Neustart des Computers, ein Worker, der wegen zu hohen Speicherverbrauchs beendet wurde), läuft die Arbeit, die das alte Backend schon aus der Warteschlange genommen hatte, etwa 10 Minuten nach dem Neustart noch einmal. Ein Scan, der so unterbrochen wurde, erreicht trotzdem 100 % und startet seine Folgejobs. Bis 1.4.0 blieb diese Arbeit monatelang in der Warteschlange: Der Scan blieb knapp vor 100 % stehen, wurde einen Tag später als fehlgeschlagen markiert und startete seine Folgejobs nie.

Wenn ein Job noch läuft und du ihn anhalten willst, benutze die Schaltfläche **Abbrechen** in seiner Zeile der **Worker-Protokolle** oder auf seiner Detailseite, oder die unter dem Fortschrittsbalken im Kontomenü. Ein Dialog fragt zuerst nach. **Weiterlaufen lassen** lässt den Job in Ruhe. Das Abbrechen markiert den Job als abgebrochen und beendet und entfernt alle seine Schritte, die noch in der Warteschlange warten. Jobs prüfen beim Arbeiten, ob abgebrochen wurde, und halten an ihrem nächsten Kontrollpunkt an. Es kann also einige Sekunden dauern, bis ein laufender Job tatsächlich anhält. Fotos, die ein Scan schon aus der Warteschlange genommen hat, werden übersprungen. Ein Modell-Download oder ein Download ausgewählter Fotos läuft weiterhin bis zum Ende. **Ähnliche Gesichter finden** ist die eine Ausnahme, während er die Gesichtsgruppen neu aufbaut: Er beendet den Neuaufbau, damit du nicht ohne Gruppen dastehst, startet aber danach nicht **Weitere Fotos dieser Personen finden**. Das Abbrechen gibt die Warteschlange sofort für einen neuen Job frei. Du musst den Eintrag danach also nicht entfernen. <Since version="1.4.0" /> Bis 1.3.0 importierte ein abgebrochener Scan die Fotos weiter, die er eingereiht hatte, und die Erkennung von Duplikaten und Stapeln, das Gesichtstraining, die Such-Embeddings, die Reparatur der Dateivarianten und die Ereignisalben liefen bis zum Ende. Der nächste Scan holt nach, was ein abgebrochener oder fehlgeschlagener Scan, ein Tagging, eine Geolokalisierung oder ein Gesichtsscan übrig gelassen hat.

Die Schaltfläche **Entfernen** (oder **Eintrag entfernen** im **⋮**-Menü einer Zeile) löscht nur den Protokolleintrag aus der Datenbank: Sie hält einen laufenden Job **nicht** an. Benutze sie für einen Job, der wirklich abgestürzt ist (nichts kommt voran, und die Protokolle zeigen einen unsauberen Fehler), damit die Warteschlange wieder neue Jobs annimmt.

Wenn du einen beendeten Job entfernst, werden sein Eintrag und sein Ergebnis gelöscht. In deiner Bibliothek ändert sich nichts. Zwei Läufe sind anders, weil ein späterer Lauf von ihnen ausgeht:

- Der neueste Scan des ganzen Fotoordners, der jede Datei erreicht hat, ist der Bezugspunkt für den nächsten normalen Scan, der nur die Dateien neu liest, die sich seitdem geändert haben (siehe [Fotos scannen](#scan-photos)). Ohne ihn liest der nächste normale Scan jede Datei deiner Bibliothek noch einmal, wie es ein vollständiger Scan tut. Deshalb sind **Entfernen** und **Eintrag entfernen** bei ihm ausgegraut, und wenn du darauf zeigst, steht dort „Dieser Scan ist die Referenz für den nächsten inkrementellen Scan“. LibrePhotos lehnt es auch auf jedem anderen Weg ab, ihn zu entfernen, auch für einen Admin. Er kann entfernt werden, sobald ein neuerer Scan der ganzen Bibliothek beendet ist. Ein abgebrochener Scan, ein Scan einiger ausgewählter Dateien oder ein Nextcloud-Scan ersetzt ihn nicht. Dieser Scan bleibt auch bei der automatischen Bereinigung alter Jobs erhalten.
- Der neueste vollständige Lauf von **Geodaten hinzufügen**: Der nächste schlägt die Fotos nach, die seit seinem Start hinzugekommen sind. Entfernst du ihn, schlägt der nächste Lauf die Orte jedes Fotos nach, das seit dem Lauf davor hinzugekommen ist, oder aller deiner Fotos, wenn keiner übrig ist. Der Bestätigungsdialog warnt davor.

<Since version="1.6.0" /> Um eine lange Liste auf einmal zu leeren, öffne **Kontomenü > Meine Jobs** und klicke auf **Abgeschlossene Jobs entfernen**. Ein Dialog sagt, wie viele Jobs wegfallen. Es entfernt die Einträge deiner beendeten Jobs, egal ob sie abgeschlossen, fehlgeschlagen oder abgebrochen wurden. Es behält einen Job, der noch läuft oder in der Warteschlange ist, den Scan, an dem der nächste normale Scan gemessen wird, und jeden Lauf von **Geodaten hinzufügen**, der alle seine Fotos durchlaufen hat. In deiner Bibliothek ändert sich also nichts, und die nächsten Scans funktionieren wie bisher. Die Schaltfläche ist mit Begründung ausgegraut, wenn nichts zu entfernen ist. Sie ist nicht in der Tabelle **Worker-Protokolle** der Administration, die die Jobs aller Benutzer auflistet. Entferne diese einzeln. Bis 1.5.1 konnte **Meine Jobs** nur einen Job pro Klick entfernen.

<Since version="1.4.0" /> Bis 1.3.0 konnte der Bezugs-Scan entfernt werden, und der nächste Scan las dann die ganze Bibliothek noch einmal. Der Bestätigungsdialog konnte nicht erkennen, welcher Scan der Bezugspunkt war, und warnte auch bei **Gesichter scannen**, das die Fotos wählt, bei denen noch nicht nach Gesichtern gesucht wurde, egal was vorher lief.

<Since version="1.4.0" /> Bis 1.3.0 handelten **Abbrechen** und **Entfernen** beim ersten Klick, ohne zu fragen.
