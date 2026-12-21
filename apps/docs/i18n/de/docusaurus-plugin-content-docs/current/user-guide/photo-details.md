---
title: "Foto-Details"
description: "Datum, Ort, Personen, Bildbeschreibung und Tags eines Fotos ansehen und ändern, und die Seite öffnen, die jedes Foto hat."
---

Die Seitenleiste der [Fotoansicht](photo-viewer.md) zeigt, was LibrePhotos über das Foto weiß, und du kannst es dort ändern.

<Screenshot id="lightbox" />

<Since version="1.4.0" /> Während du das Datum, die Bildbeschreibung, die Tags oder den Ort bearbeitest, steht unter dem Editor in grauer Schrift, wo die Änderung gespeichert wird: **Nur in LibrePhotos gespeichert** oder **In LibrePhotos gespeichert und in die Sidecar-Datei geschrieben** (oder **in die Fotodatei**). Das richtet sich nach deiner Einstellung [Änderungen in Dateien schreiben](./settings/index.md#metadata-options). Der Link **Einstellungen** darunter öffnet sie. Alle vier (Datum, Bildbeschreibung, Tags und Ort) werden in Dateien geschrieben.

## Ungespeicherte Änderungen {#unsaved-changes}

<Since version="1.4.0" /> Eine Änderung wird nur behalten, wenn du sie speicherst: mit dem Häkchen (✓) bei den Editoren für Datum und Bildbeschreibung oder mit **Speichern** in der Ortsauswahl. Tags werden sofort gespeichert und fragen nie. Weicht das Datum oder die Bildbeschreibung, die du eingegeben hast, von dem gespeicherten ab, erscheint neben dem Titel des Editors eine orange Markierung **Nicht gespeichert**. Bei einer solchen Änderung, oder wenn du in der Ortsauswahl einen Punkt gewählt, aber noch nicht gespeichert hast, fragt LibrePhotos zuerst nach, bevor du zu einem anderen Foto wechselst (mit den Pfeilen, den Pfeiltasten oder einem Wischen). Das gilt auch, wenn du einen Stapel oder ein ähnliches Foto wählst, die Fotoansicht schließt oder **Zurück** drückst. Die Frage lautet **Ungespeicherte Änderungen verwerfen?**. **Weiter bearbeiten** lässt dich dort, wo du warst, mit deinem Text. **Verwerfen** löscht die Änderung und geht weiter. Ein Editor, den du geöffnet, aber nicht geändert hast, fragt nie. Auf der [Fotoseite](#photo-page) fragt das Verlassen mit einer ungespeicherten Änderung **Ohne Speichern verlassen?**. Beim Neuladen oder Schließen des Tabs fragt der Browser selbst nach. Das gilt an beiden Stellen.

<Since version="1.8.0" /> Wird die Bildbeschreibung geändert, während du sie bearbeitest, etwa in einem anderen Tab, auf einem anderen Gerät oder durch einen Auftrag für Bildbeschreibungen, behält der Editor deinen Text und sagt **Die Bildbeschreibung wurde woanders geändert, während du sie bearbeitet hast.** Klicke auf **Diese Bildbeschreibung verwenden**, um deinen Text durch sie zu ersetzen. Oder speichere deine eigene, um sie zu behalten. Ein Editor, den du geöffnet, aber nicht geändert hast, zeigt die neue Bildbeschreibung sofort.

## Zeitstempel {#timestamp}

Zeigt, wann das Foto aufgenommen wurde. Bei Bedarf kannst du auf die Schaltfläche zum Bearbeiten klicken, um Datum und Uhrzeit zu ändern. <Since version="1.7.0" /> Der Editor hat die Felder **Tag** und **Uhrzeit** (mit Sekunden). Sie nutzen die Datums- und Uhrzeitfelder deines Browsers. Sie folgen also der Sprache und dem Datumsformat deines Browsers. Firefox auf einem Computer bietet für die Uhrzeit keine Auswahl. Tippe sie dort also ein. **Speichern** bleibt ausgegraut, solange das Uhrzeitfeld leer oder unvollständig ist. Der Editor bleibt offen, bis das Datum gespeichert ist. Schlägt das Speichern fehl, sagt LibrePhotos das, und deine Eingabe bleibt erhalten. Nach dem Speichern bringt die Schaltfläche **Änderung des Zeitstempels rückgängig machen** neben dem Datum das vorherige Datum zurück.

<Since version="1.4.0" /> Ein Datum, das du so festlegst, hat Vorrang vor den [Datumsregeln](./settings/date-rules.md). Es wird mit **Von dir festgelegt** markiert. Um es zu entfernen, bearbeite das Datum und klicke auf **Zeitstempel entfernen**. Dann bestimmen die Datumsregeln das Datum des Fotos wieder. Hat die Datei ein Datum, wird dieses verwendet.

## Datum vieler Fotos ändern {#changing-the-date-of-many-photos}

<Since version="1.4.0" /> Eine Kamera mit falscher Uhr, oder eine, die auf Sommerzeit steht, verschiebt eine ganze Reise um denselben Betrag. Um das zu korrigieren, wähle die Fotos in der Übersicht aus (oder **Alle auswählen**). Öffne das Menü der Auswahlaktionen (⋮) und wähle **Infos bearbeiten → Datum und Uhrzeit ändern…**. Der Dialog hat drei Reiter:

- **Verschieben** verschiebt jedes ausgewählte Foto um denselben Betrag. Ihre Reihenfolge und der Abstand zwischen ihnen bleiben also gleich. Wähle **Früher** oder **Später** und gib Tage, Stunden, Minuten und Sekunden ein. Oder klicke auf **1 h früher** oder **1 h später**. Eine Zeile erklärt die Verschiebung ("1 Stunde, 30 Minuten früher"). Eine Tabelle zeigt das älteste und das neueste ausgewählte Foto, jeweils jetzt und nach der Verschiebung. **Verschieben** bleibt ausgegraut, bis der Betrag größer als null ist. Fotos ohne Datum bleiben unverändert. Der Dialog sagt, wie viele es sind.
- **Festlegen** gibt jedem ausgewählten Foto dasselbe Datum und dieselbe Uhrzeit. Du wählst sie mit denselben Feldern für Tag und Uhrzeit wie im Editor [Zeitstempel](#timestamp). Das nutzt du für Scans und Fotos ohne Datum. Die Fotos teilen sich dann eine Zeit. Ihre Reihenfolge in der Zeitleiste geht dabei verloren.
- <Since version="1.7.0" /> **Umwandeln** verschiebt das Datum jedes ausgewählten Fotos von einer Zeitzone in eine andere. Das hilft bei einer Kamera, die auf der Heimatzeit blieb, während du unterwegs warst. Wähle die **Von Zeitzone**, in der die Datumsangaben sind. Sie beginnt mit deiner Standardzeitzone aus den [Einstellungen](./settings/index.md#metadata-options). Dann wählst du die **Nach Zeitzone**, in die sie umgewandelt werden. Dieselbe Vorschautabelle zeigt das älteste und das neueste Foto jetzt und nach der Umwandlung, auf die Minute genau. Solange nicht beide Zeitzonen gewählt sind, steht dort „-“. Die Verschiebung kann bei jedem Foto anders ausfallen, wenn sich der Zeitunterschied zwischen den Zonen je nach Datum ändert. Das kann eine einfache Verschiebung nicht ausdrücken. Eine Uhrzeit, die sich beim Zurückstellen der Uhren zweimal ergibt, wird als Normalzeit gelesen. **Umwandeln** bleibt ausgegraut, bis zwei verschiedene Zeitzonen gewählt sind. Fotos ohne Datum bleiben unverändert. Umgewandelte Fotos behalten den UTC-Abstand der Zielzone. Ein Foto, dessen eingetragener Abstand nicht der Ausgangszone entspricht, weil die Kamera es so angab oder du es schon umgewandelt hast, bleibt ebenfalls unverändert. Umwandeln derselben Fotos ein zweites Mal ändert also nichts.

Wenn du speicherst, sagt eine Meldung, wie viele Fotos ihr neues Datum bekommen haben. Sie sagt auch, wie viele eine Verschiebung oder Umwandlung übersprungen hat, weil sie kein Datum haben. Und wie viele eine Umwandlung übersprungen hat, weil sie schon in einer anderen Zeitzone sind. Die neuen Datumsangaben zählen als von dir festgelegt. Sie haben Vorrang vor den [Datumsregeln](./settings/date-rules.md). Ein erneuter Scan behält sie. **Zeitstempel entfernen** im Editor [Zeitstempel](#timestamp) eines Fotos gibt dieses Foto wieder an die Regeln zurück. Ist [Änderungen in Dateien schreiben](./settings/index.md#metadata-options) aktiv, schreibt LibrePhotos sie im Hintergrund in die Dateien oder Begleitdateien der Fotos, als `XMP:DateCreated`. Ein umgewandeltes Datum trägt dort seinen neuen UTC-Abstand (`2025:10:09 21:14:02+09:00`). Ein erneuter Scan liest es daher in der Zielzone. Die eigenen Felder der Kamera `EXIF:DateTimeOriginal` und `EXIF:OffsetTimeOriginal` bleiben unverändert.

## Die Datei eines Fotos in seinem Ordner zeigen {#show-in-folder}

<Since version="1.8.0" /> Wenn LibrePhotos als Programm für [Windows](../installation/windows-standalone.md) oder [Mac](../installation/macos.md) läuft, oder <Since version="1.9.0" /> unter [Linux](../installation/linux.md), kannst du von einem Foto direkt zu seiner Datei gehen. Wähle **Im Explorer anzeigen** unter Windows, **Im Finder anzeigen** auf dem Mac oder **Im Ordner anzeigen** unter Linux. Der Ordner öffnet sich, und die Datei ist ausgewählt. So kannst du sie kopieren, verschicken oder mit einem anderen Programm öffnen. Du findest die Aktion

- im ⋮ des offenen Fotos,
- im Infobereich des Fotos, unter dem Dateinamen, und auf seiner [Fotoseite](#photo-page), unter dem Ordner,
- im ⋮ der Übersicht, unter **Dateien**, wenn genau ein Foto ausgewählt ist.

Gut zu wissen:

- Die Aktion gibt es nur in einem Browser auf dem Computer, auf dem LibrePhotos läuft, und nur für deine eigenen Fotos. Auf einem Handy, auf einem anderen Computer, auf einer geteilten Seite und bei LibrePhotos in Docker gibt es sie nicht. Nutze dort **Herunterladen**.
- Ein Foto, das du [bearbeitet](./editing-photos.md) hast, zeigt das Original. Die Bearbeitung ist keine eigene Datei. Speichere sie mit **Bearbeitete Fassung herunterladen**.
- Hat ein Foto mehrere Dateien in diesem Ordner, etwa eine RAW-Datei neben ihrer JPEG, sind alle ausgewählt.
- Die Aktion funktioniert auch bei einem Foto im Papierkorb. Seine Datei bleibt in ihrem Ordner, bis der Papierkorb geleert wird.
- Liegt das Foto auf einer Festplatte, die nicht angeschlossen ist, sagt LibrePhotos das. Schließe die Festplatte an und versuche es erneut (siehe [Das Laufwerk mit deinen Fotos ist nicht angeschlossen](photo-viewer.md#drive-not-connected)). Ist an ihrer Stelle eine andere Festplatte angeschlossen, auch eine mit einer Datei gleichen Namens, sagt LibrePhotos *Das sieht nach einer anderen Festplatte aus, nicht nach der mit deinen Fotos.*
- Liegt die Datei nicht mehr dort, wo sie war, weil du sie in einen anderen Ordner deiner Bibliothek verschoben hast, scanne deine Fotos. LibrePhotos findet sie dann wieder.
- Darf LibrePhotos den Ordner nicht lesen, sagt es das. Auf einem Mac sagt es außerdem, wo du den Zugriff erlaubst.
- Ein Foto aus deiner [Nextcloud](./library.md#nextcloud-integration) zeigt die Kopie, die LibrePhotos heruntergeladen hat.

Im Ordner wird nichts verändert, und die Datei wird nicht geöffnet.

## Dateiinfos und Kamerainfos {#file--camera-info}

Oben in der Seitenleiste zeigt LibrePhotos eine Zusammenfassung der aktuellen Datei. Dazu gehören der Dateiname (ein Link, der die Originaldatei in einem neuen Tab öffnet), die Abmessungen des Bildes, die Megapixel und die Dateigröße. Bei einem Video stehen dort die Abmessungen, die Dauer, der Codec und die Größe. Hat das Foto mehr als eine Datei, kommt dazu der Schalter **+N Formate**, der unter [Dateivarianten](#file-variants) beschrieben ist.

Hat das Foto Kamera-EXIF-Daten, folgen zwei Zeilen, wie auf dem Infobildschirm einer Kamera:

- **Kamera**: Hersteller und Modell der Kamera, mit Belichtungszeit, ISO und Belichtungskorrektur (`1/250 · ISO 200 · +0.7 EV`).
- **Objektiv**: das Objektiv, mit Blende und Brennweite, dazu die Brennweite im Kleinbildformat, wenn sie abweicht (`ƒ/5.6 · 23 mm (35 mm equiv.)`).

Eine Zeile, zu der das Foto nichts hat, fehlt. Ohne Objektivnamen gehören Blende und Brennweite zur Zeile Kamera. Zahlen folgen der Sprache deiner Oberfläche. Auf Deutsch zeigt LibrePhotos also `ƒ/5,6` und `8,4 MB`. Eine Belichtungszeit von einer Viertelsekunde oder länger steht in Sekunden (`2.5 s`).

**Mehr anzeigen** zeigt den Rest mit Beschriftung: ob der Blitz gezündet hat, den Weißabgleich, den Messmodus, die Motiventfernung und den digitalen Zoom. Danach kommen der Ordner der Datei und alle doppelten Dateikopien. Die Schaltfläche fehlt, wenn es nichts mehr gibt. Die vollständige Liste der EXIF-Felder findest du unter [EXIF-Daten](./exif-data.md).

## Dateivarianten {#file-variants}

Hat ein Foto mehrere Dateivarianten (etwa RAW+JPEG-Paare, Live Photos mit eingebettetem Video oder bearbeitete Kopien), zeigt die Dateizeile einen Schalter **+N Formate**. Er listet sie mit Typ-Markierungen auf (JPG, RAW, VIDEO, META). Ein Download aus der Übersicht enthält immer alle Dateivarianten des Fotos, in einer ZIP-Datei. Dafür gibt es keine eigene Option (siehe [Fotos herunterladen](photo-viewer.md#downloading-photos)). Das einzige Kontrollkästchen im Download-Dialog, **„Alle Fotos aus Stapeln einbeziehen“**, legt fest, ob die anderen Fotos aus demselben *Stapel* (Serienaufnahmen, Belichtungsreihen, manuelle Stapel) dazukommen. Fotos mit RAW-Dateivarianten zeigen eine RAW-Markierung.

Mehr zu Dateivarianten und Stapeln findest du unter [Stapel und Dateivarianten](./stacks-and-file-variants.md).

## Kategorie {#category}

<Since version="1.3.0" />

LibrePhotos erkennt beim Scannen Screenshots. Dokumente (Quittungen, Briefe, Formulare) erkennt es an ihrem Text. Der Job **Medienkategorien zuordnen** (er steht auf der Seite Jobs) prüft beides für die ganze Bibliothek erneut. Die Kategorie ist die Markierung am Ende der Dateinamenszeile in [Dateiinfos und Kamerainfos](#file--camera-info). Ist sie falsch, klicke auf die Markierung und wähle **Foto**, **Screenshot** oder **Dokument**. Das Menü sagt auch, ob die Kategorie **Automatisch erkannt** oder **Von dir festgelegt** ist. Und es zeigt, wo das Foto mit deinen [Schaltern für die Zeitleiste](viewing-photos.md#filtering-the-timeline) erscheint. Eine Meldung mit **Rückgängig** bestätigt die Änderung. Das gilt auch, wenn du die Fotoansicht schon geschlossen oder zu einem anderen Foto gewechselt hast. Wenn du eine erkannte Kategorie rückgängig machst, gibt LibrePhotos das Foto wieder an die automatische Erkennung zurück. Videos bekommen die Markierung nur, wenn sie fälschlich markiert wurden. Sie lassen sich nur auf **Foto** zurücksetzen.

Eine Kategorie, die du festgelegt hast, bleibt erhalten. Ein erneuter Scan der Bibliothek oder ein erneutes Zuordnen der Medienkategorien überschreibt sie nie. Die Steuerung erscheint nur bei deinen eigenen Fotos.

Um viele Elemente auf einmal zu korrigieren, wähle sie in der Übersicht aus, öffne das Menü der Auswahlaktionen (⋮) und wähle **Markieren als**, dann **Foto**, **Screenshot** oder **Dokument**.

## Ort {#location}

Zeigt den Ort, an dem das Foto aufgenommen wurde, wenn GPS-Daten vorhanden sind. Eine interaktive Karte zeigt, wo die Aufnahme entstand. Du kannst sie mit den Bedienelementen der Karte verschieben und zoomen. Ein Klick auf die Markierung öffnet ein kleines Fenster mit dem Vorschaubild des Fotos. Um einen Ort festzulegen oder zu korrigieren, klicke auf das Stift-Symbol neben dem Ortsnamen. Dann öffnet sich der Dialog **Ort wählen**. (Der Stift ist bei öffentlich geteilten Fotos ausgeblendet.)

<Since version="1.4.0" /> Bei deinen eigenen Fotos stehen die Koordinaten unter dem Ortsnamen (`37.08990, -8.41280`). Eine Schaltfläche kopiert sie in dieser Form für eine Karte oder ein Suchfeld. Hat das Foto eine Höhe, steht sie auch dabei (`31 m above sea level`). Die Kopierschaltfläche braucht HTTPS, genau wie das Kopieren eines Bildes. Personen, mit denen du ein Foto teilst, und Besucher eines öffentlichen Albums sehen diese Zeile nie.

## Personen {#people}

Zeigt die Gesichter, die im Foto erkannt wurden. Du kannst:

- auf ein Gesicht klicken, um alle Fotos dieser Person zu sehen,
- den Namen der Person über die Schaltfläche zum Bearbeiten ändern,
- ein Gesicht als „Nicht diese Person“ markieren, wenn es falsch zugeordnet wurde.

## Bildbeschreibung {#caption}

Die automatisch erstellte oder von Hand eingegebene Bildbeschreibung des Fotos. Du kannst:

- die Dinge ansehen, die OpenCLIP erkannt hat. Sie stehen als grüne Markierungen unter **Dinge**. Klicke auf eines, um danach zu suchen.
- die Bildbeschreibung von Hand bearbeiten. Tippe `#`, um Vorschläge für Album-Tags zu Dingen zu sehen.
- mit der Vorschlagsschaltfläche eine neue Bildbeschreibung per KI erstellen,
- die Schaltfläche **KI-Vorschlag** nutzen, um schnell eine maschinell erstellte Bildbeschreibung einzufügen.

## Tags {#tags}

Deine eigenen Tags für das Foto. Dieser Bereich erscheint in der Seitenleiste immer, wenn du angemeldet bist. <Since version="1.10.0" /> Es gibt keinen Editor zu öffnen und nichts zu speichern: Tippe in **Tag hinzufügen** und drücke Enter, oder wähle einen Vorschlag, und der Tag ist sofort hinzugefügt. Vorhandene Tags werden vorgeschlagen, die mit deiner Eingabe beginnenden zuerst, und ein Tag in einem anderen zeigt seinen Pfad vor dem Namen. Enter nimmt den hervorgehobenen Vorschlag. Ein neuer Name kommt aus der Zeile **Create “…”**. Das **×** an einem Tag entfernt ihn sofort. Du erreichst es mit Tab. Ein Tag, der gerade gespeichert wird, ist blass. Lehnt der Server eine Änderung ab, wird der Tag wieder wie vorher, und eine Meldung sagt es. Escape leert deine Eingabe. In einem leeren Feld schließt es den Viewer. Die Liste öffnet sich, wenn du tippst, in das Feld klickst oder die Pfeiltaste nach unten drückst, und Escape schließt zuerst sie. Ein Tag, den das Foto hat, steht mit Haken darin, und eingefügter Text wartet auf Enter. Ein Klick auf den Namen eines Tags öffnet die Seite dieses Tags.

Tags kommen auch aus der Fotodatei. Beim Scannen wird jedes Schlagwort, das darin steht (XMP `Subject`, IPTC `Keywords`, die Namen aus `PersonInImage` und die letzte Ebene jedes `HierarchicalSubject`-Schlagworts, auch in `.xmp`-Begleitdateien), zu einem Tag. <Since version="1.10.0" /> Ein neues hierarchisches Schlagwort wird entlang seines Pfads ineinandergelegt, siehe [Tags in Tags](./tags.md#nested-tags). Diese Tags tragen ein kleines Datei-Symbol. Fährst du mit der Maus darüber oder wählst du sie aus, steht dort **Aus den Schlüsselwörtern der Datei**. Du bearbeitest sie wie jeden anderen Tag. Steht [Änderungen in Dateien schreiben](./settings/index.md#metadata-options) auf **Aus**, ändert das Entfernen hier die Datei nicht. Ein erneuter Scan fügt den Tag dann wieder hinzu, und eine Zeile unter **Tag hinzufügen** sagt dir das, während du es nutzt. Ist eine Begleitdatei oder die Mediendatei gewählt, werden deine Änderungen an den Tags in die Schlagwörter der Datei geschrieben (siehe [EXIF-Daten](./exif-data.md#what-librephotos-writes)). <Since version="1.4.0" /> Ein entfernter Tag bleibt entfernt.

Das sind nicht dieselben wie die Liste **Dinge** unter der Bildbeschreibung. Die kommt von OpenCLIP und lässt sich hier nicht bearbeiten.

Um viele Fotos auf einmal zu taggen, wähle sie in der Übersicht aus und drücke stattdessen **`t`**. Siehe [Fotos taggen](./tags.md).

<Since version="1.8.0" /> Eine Änderung betrifft nur den Tag, den du hinzugefügt oder entfernt hast.

Auf öffentlichen oder geteilten Album-Seiten werden keine Tags angezeigt.

## Alben {#albums}

Zeigt, in welchen Benutzeralben dieses Foto ist. Jedes Album zeigt:

- **Titelbild** - Eine Vorschau des Titelbilds des Albums
- **Albumtitel** - Klicke darauf, um direkt zu diesem Album zu gelangen
- **Anzahl der Fotos** - Die Zahl der Fotos im Album

So siehst du leicht den Zusammenhang eines Fotos und kommst schnell zu verwandten Alben, ohne die Fotoansicht zu verlassen.

## Ähnliche Fotos {#similar-photos}

Zeigt Fotos, die dem aktuellen optisch ähnlich sind. Das hilft dir,

- Doppelte zu finden,
- verwandte Fotos aus demselben Ereignis zu entdecken,
- Fotos mit ähnlichem Inhalt durchzublättern.

Klicke auf ein ähnliches Foto, um es direkt anzusehen. Um alle Fotos dieser Art nach der besten Übereinstimmung aufzulisten, nutze **Ähnliche Fotos finden** im ⋮ (siehe [Ähnliche Fotos finden](./search.md#find-similar-photos)).

## Fotoseite {#photo-page}

Jedes Foto hat außerdem eine eigene Seite unter `/photo/<id>`. Du gelangst dorthin über einen Link zum Foto, mit `Ctrl` + Klick (`⌘` + Klick auf macOS) auf ein Foto in einer Übersicht und von einem ähnlichen Foto aus den Details.

Das Foto oder Video wird so groß angezeigt, wie das Fenster es erlaubt, auf neutralem Hintergrund. Darüber steht **Zurück** (zu dem Ort, von dem du kamst, oder zur Zeitleiste, wenn du einen Link geöffnet hast). Darunter steht **In Fotoansicht öffnen**. Die [Fotoansicht](photo-viewer.md) zeigt das Foto mit Zoom, Vollbild, Diashow und Tastenkürzeln. Hat die [Texterkennung](./text-recognition.md) in einem deiner Fotos Text gefunden, legt die Schaltfläche **Text im Foto auswählen** den Text auch hier über das Foto. <Since version="1.5.0" /> Eine [Fotokugel](photo-viewer.md#photo-spheres) hat hier ebenfalls eine Schaltfläche **360°-Ansicht**. Sie zeigt das Foto als Kugel auf der Seite. Beim Öffnen der Fotoansicht wird es wieder flach gezeigt.

Neben dem Foto steht der Seitentitel (unter dem Foto auf dem Handy). Er ist das Datum der Aufnahme, darunter stehen Uhrzeit und Ort. Bei deinen eigenen Fotos öffnet der Stift neben dem Datum den Datumseditor aus [Zeitstempel](#timestamp).

Unter dem Titel stehen die Aktionen des Fotos als beschriftete Schaltflächen:

- **Favorit**: Markiert das Foto als Favorit oder entfernt die Markierung. Die Schaltfläche ist gelb, solange es ein Favorit ist. Im Sternemodus ist es eine breitere Kachel **Bewertung** mit fünf Sternen. Sie funktionieren wie in der Fotoansicht (siehe [Fotos mit Sternen bewerten](viewing-photos.md#rating-photos-with-stars)).
- **Teilen**: Erstellt einen widerrufbaren Link zu diesem Foto, wie **Freigabelink** in der Fotoansicht (siehe [Widerrufbare Fotolinks](./public-links.md#revocable-photo-links)). Die Schaltfläche ist grün, solange das Foto einen gültigen Link hat.
- **Album**: Fügt das Foto einem deiner Alben oder einem neuen Album hinzu.
- <Since version="1.7.0" /> **Bearbeiten**: Öffnet den [Fotoeditor](./editing-photos.md) für dieses Foto. Nur für Standbilder.
- **Herunterladen**: Lädt die Originaldatei herunter. Hat das Foto mehrere Dateien (eine RAW-Datei neben ihrer JPEG, das Video eines Live Photos), öffnet sich eine Liste, aus der du die Datei wählst. <Since version="1.7.0" /> Bei einem Foto, das du [bearbeitet](./editing-photos.md#downloads-and-sharing) hast, öffnet sich immer die Liste. Oben stehen **Bearbeitete Fassung herunterladen** und **Original herunterladen**.
- **Mehr**: **Bild kopieren** (nur Standbilder, nur HTTPS), **90° gegen den Uhrzeigersinn drehen** und **90° im Uhrzeigersinn drehen** (nur Standbilder), **Foto ausblenden** / **Foto einblenden**, **Foto archivieren** / **Archivierung aufheben**, **In Fotoansicht öffnen** und **In den Papierkorb verschieben** / **Aus dem Papierkorb wiederherstellen**.

Ein Foto im Papierkorb, ausgeblendet oder archiviert, zeigt das über diesen Schaltflächen. Dazu gibt es eine Schaltfläche, um es wiederherzustellen, wieder einzublenden oder die Archivierung aufzuheben.

Danach hat jeder Bereich eine Karte mit denselben Editoren wie die [Seitenleiste mit Fotodetails](photo-details.md):

- **Personen**: Die Gesichter im Foto. Wenn du mit der Maus auf ein Gesicht zeigst, wird es im Foto markiert. Du kannst ein Gesicht benennen, einen vorgeschlagenen Namen bestätigen, es als „Nicht diese Person“ markieren, es löschen oder ein von der Erkennung übersehenes Gesicht markieren. Dafür gibt es die Schaltfläche oben auf der Karte.
- **Bildbeschreibung**: Deine Bildbeschreibung, darunter die Liste **Dinge**, die im Foto gefunden wurden.
- **Tags**: Deine Tags. Tags aus den Schlagwörtern der Datei sind markiert.
- **Ort**: Die Adresse und eine Karte. Der Stift öffnet **Ort wählen**.
- Die Zeile mit den Koordinaten des **Ortes**, mit Kopierschaltfläche und Höhe, ist dieselbe wie im Abschnitt [Ort](#location).
- **Kamera**: Kamera und Objektiv, mit Blende, Belichtungszeit, Brennweite (und der Brennweite im Kleinbildformat), ISO und Belichtungskorrektur, dazu dieselbe Liste **Mehr anzeigen** wie in der Seitenleiste.
- **Datei**: Der Dateiname (er öffnet das Original), die Abmessungen, Megapixel und Größe (bei einem Video Dauer und Codec), die Kategorie-Markierung ([Kategorie](#category)), die anderen Formate des Fotos mit je einer Download-Schaltfläche, der Ordner unter deinem Bibliotheksordner, Kopien der Datei und ihr Stapel.
- **Alben** und **Ähnliche Fotos**, wenn es welche gibt.

Angaben, die ein Foto noch nicht hat, erscheinen nicht als leere Karten. Sie sind Schaltflächen in einer Karte **Details hinzufügen**: **Bildbeschreibung hinzufügen**, **Tags hinzufügen**, **Ort hinzufügen**, **Gesicht markieren**. Jede öffnet sofort ihren Editor.

Bei einem Foto, das dir jemand geteilt hat, zeigt die Seite das Foto, sein Datum und den Namen seines Ortes, dazu **In Fotoansicht öffnen** und **Bild kopieren**. Sie zeigt auch, wer es geteilt hat. Alles andere bleibt beim Besitzer, wie in der Fotoansicht.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.9.0**

- [Tags](#tags): Der Stift öffnete einen Editor. Der Haken speicherte seine Tags, das X verwarf sie, und ungespeicherte Tags fragten nach, bevor du das Foto verlassen hast.

**Bis 1.7.0**

- [Ungespeicherte Änderungen](#unsaved-changes): Eine Bildbeschreibung, die woanders geändert wurde, ersetzte ohne Hinweis, was du gerade eingetippt hast.
- [Tags](#tags): Ein Tag, den ein Scan oder ein anderes Gerät hinzugefügt hatte, während der Editor offen war, wurde beim Speichern wieder entfernt.

**Bis 1.6.0**

- [Zeitstempel](#timestamp): Der Editor zeigte einen eigenen Kalender.

**Bis 1.3.0**

- [Dateiinfos und Kamerainfos](#file--camera-info): Kamera und Objektiv standen in einer gemeinsamen Zeile, ohne Belichtungskorrektur, Megapixel, Blitz, Weißabgleich und Messmodus.
- [Tags](#tags): Die Schlagwörter der Datei standen in einem eigenen Bereich **Schlagwörter** unter den Tags.
- [Fotoseite](#photo-page): Die Seite trug den Dateinamen mit dem vollständigen Ordnerpfad als Titel und hatte keine Aktionen.
