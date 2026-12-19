---
title: "Bibliotheksverwaltung"
description: "Scannen, Nextcloud-Anbindung, Dienste und Serververwaltung"
sidebar_position: 11
---

Die Seite **Bibliothek** ist deine zentrale Stelle für die Verwaltung deiner Fotobibliothek. Öffne sie über **Kontomenü > Bibliothek** (auf dem Handy tippe rechts unten in der Leiste auf dein Bild) oder über die Schnellsuche (`Ctrl+K` → „Bibliothek“). **Statistiken anzeigen** oben rechts auf der Seite öffnet die [Statistiken](./statistics.md).

## Übersicht {#overview-stats}

Oben auf der Seite Bibliothek siehst du kurze Zahlen zu deiner Bibliothek:

- **Fotos**: Gesamtzahl der Fotos und die Anzahl der verschiedenen Tage, an denen sie aufgenommen wurden. Fotos ohne Datum werden in einer zusätzlichen Gruppe zusammengefasst.
- **Personen**: Anzahl der erkannten Personen und aller erkannten Gesichter. Wenn du mit der Maus darauf zeigst, siehst du die Aufteilung in Vorschläge, benannte Gesichter und noch nicht erkannte Gesichter.
- **Ereignisse**: Anzahl der Ereignisse (Fotos, nach Aufnahmezeit gruppiert)
- **Orte**: Anzahl der Orte, an denen deine Fotos aufgenommen wurden

## Verarbeitungsstatus {#processing-status}

<Since version="1.5.0" />

Nach einem Scan oder einem Upload arbeitet LibrePhotos eine Weile an den neuen Fotos weiter. Es erstellt ihre Vorschaubilder, erkennt Dinge darin, bereitet sie für die Suche vor, schlägt ihre Orte nach und erkennt die Gesichter. Die Karte **Verarbeitungsstatus** unter der Übersicht zeigt, wie weit das ist. Sie hat eine Zeile für jeden Schritt, der eingeschaltet ist. Fotos im Papierkorb und [fehlende Fotos](./missing-photos.md) werden nicht mitgezählt.

| Schritt | Was noch fehlt |
| --- | --- |
| **Vorschaubilder** | Fotos ohne Vorschaubild oder deren Vorschaubild noch keine Größe hat. Solche Fotos zeigen ein graues Quadrat oder fehlen in der Zeitleiste. **Jetzt ausführen** liest ihre Dateien erneut (wie ein [erneuter Scan](#rescan-some-photos)), und das tut auch der nächste Scan. <Since version="1.7.0" /> Wird eine Vorschaubild-Datei von der Festplatte gelöscht, bevor das Foto seine Größe bekommen hat, wird sie auf die gleiche Weise neu erstellt. Bis 1.6.0 hat jeder Scan das auch als Fehler protokolliert. |
| **Dinge** | Fotos, die noch nicht auf Dinge geprüft wurden (nur, wenn [Dinge](./feature-toggles.md) eingeschaltet sind). |
| **Suche** | Fotos ohne Suchdaten für das aktuelle Suchmodell. |
| **Orte** | Fotos mit GPS-Position, deren Ortsname noch nicht nachgeschlagen wurde (nur, wenn die Ortssuche eingeschaltet ist). |
| **Gesichtserkennung** | Fotos, die noch nicht auf Gesichter geprüft wurden (nur, wenn die Gesichtserkennung eingeschaltet ist). |
| **Daten für die Gesichtszuordnung** | Gesichter, die noch nicht zu Personen gruppiert werden können. **Jetzt ausführen** bereitet sie vor und gruppiert sie, solange die Gruppierung der Gesichter eingeschaltet ist. |
| **Text in Fotos** | Fotos, die das gewählte Modell der [Texterkennung](./text-recognition.md) noch nicht gelesen hat. Ein Foto, bei dem es dreimal gescheitert ist, bleibt außen vor. Auf der Seite Bibliothek versucht **Erkennen** es erneut. |
| **Bildbeschreibungen** | Fotos ohne erstellte Bildbeschreibung (nur, wenn [Bildbeschreibungen](./image-captioning.md) eingeschaltet sind). |

Die Überschrift sagt, wie viele Schritte fertig sind. **Jetzt ausführen** startet den Job, der den Rest dieses Schritts erledigt, und zwar nur für deine Fotos. Es ist derselbe Job, den der Scan danach ausführt, und er fängt nie von vorn an. Solange der Job des Schritts läuft, zeigt seine Zeile stattdessen den Fortschritt und einen Link **Job anzeigen**. Hat der letzte Lauf eines Schritts einige Fotos nicht verarbeiten können, nennt die Zeile die Anzahl und verlinkt auf die [Job-Liste](./job-system.md). Dort listet der Job sie auf. Wie jede Jobschaltfläche wartet **Jetzt ausführen**, während ein anderer Job läuft.

Wenn alle Schritte fertig sind, ist die Karte nur noch eine Zeile: „Alle N Fotos sind verarbeitet“. **Details anzeigen** öffnet die Zeilen wieder. Eine Bibliothek ohne Fotos hat keine Karte.

<Since version="1.5.1" /> Ein Gesichtsbereich, der aus deinen Dateien importiert wurde und in dem das Gesichtsmodell kein Gesicht findet (oder ein Rahmen, den du um etwas gezeichnet hast, das das Modell nicht als Gesicht erkennt), bleibt eine Personenmarkierung ohne Erkennungsdaten. So wird er nie mit einem Fremden gruppiert. **Daten für die Gesichtszuordnung** zählt solche Bereiche nicht als noch offen. Die Zeile sagt „N Gesichtsbereiche ohne passendes Gesicht (als Personen-Tags behalten)“. Das steht auch in der einzelnen Zeile, wenn alles andere fertig ist. LibrePhotos fragt das Gesichtsmodell für sie nicht erneut, bis ein Administrator in den Seiteneinstellungen ein anderes **Modell für Gesichtserkennung** wählt. Oder du drückst neben dieser Zeile auf **Erneut versuchen**. Das fragt noch einmal und führt dann den Schritt aus. Bis 1.5.0 zählten sie für immer als offen. Jeder Lauf fragte erneut, und bei genug davon wurde der Job als fehlgeschlagen angezeigt.

Wenn deine Fotos nur aus Uploads stammen (du hast keinen Fotoordner), zählen Fotos, die vor LibrePhotos 1.4.0 hochgeladen wurden und keine Gesichter haben, als nicht auf Gesichter geprüft. Das gilt, bis ein Gesichtsscan sie einmal angesehen hat. Drücke dafür bei **Gesichtserkennung** auf **Jetzt ausführen**. Die Zeile sagt das.

Für Skripte: Die Karte liest `GET /api/library/processing-status/`. **Jetzt ausführen** ist `POST /api/library/processing-status/run/` mit dem Schlüssel des Schritts, zum Beispiel `{"stage": "places"}` (Schlüssel: `thumbnails`, `things`, `search`, `places`, `face_detection`, `face_recognition`, `text`, `captions`). Ein ausgeschalteter Schritt ergibt eine 403. Ein Schritt, dessen Job schon läuft, ergibt eine 409, die den Job nennt.

## Scannen {#scanning}

<Since version="1.8.0" /> Neue Fotos in deinen Ordnern [erscheinen von selbst](./auto-scan.md#by-themselves). Deshalb musst du selten scannen. Starte einen Scan, wenn du nicht warten willst oder wenn ein Administrator das automatische Erscheinen ausgeschaltet hat.

### Fotos scannen (Dateisystem) {#scan-photos-file-system}

Klicke in der Zeile **Bibliothek scannen** auf **Scannen**. Dann durchsucht LibrePhotos deinen eingerichteten Fotoordner nach neuen Fotos. <Since version="1.8.0" /> Solange [neue Fotos von selbst erscheinen](./auto-scan.md#by-themselves), heißt die Schaltfläche **Jetzt nach neuen Fotos suchen**. Sie startet denselben Scan. Der Scan läuft so ab:

1. Er findet neue Bild- und Videodateien.
2. Er fasst zusammengehörige Dateien zusammen (RAW+JPEG-Paare, Live Photos) als [Dateivarianten](./stacks-and-file-variants.md). Eine RAW-Datei und eine JPEG mit gleichem Namen im selben Ordner werden ein Foto mit einer RAW-Variante. Dafür gibt es keine Einstellung.
3. Er erstellt Vorschaubilder. Bei einem Video erstellt er außerdem eine kurze animierte Vorschau für die Übersicht. Die kannst du [ausschalten](./feature-toggles.md#animated-video-previews).
4. Er liest die EXIF-Metadaten aus.
5. Er führt die Gesichtserkennung aus.
6. Er erkennt mit OpenCLIP die Dinge in jedem Foto. Dabei bekommt jedes Foto auch seine Einbettung für die semantische Suche.
7. Er schlägt die Ortsnamen nach (Reverse-Geocoding).
8. Er berechnet die Sucheinbettungen, die die Erkennung der Dinge nicht schaffen konnte.

Der Scan importiert Bilder, Videos, RAW-Dateien und XMP-Begleitdateien. Andere Dateien in deinen Ordnern, etwa eine Begleitdatei eines Bildbearbeitungsprogramms (`.pp3`, `.aae`) oder `Thumbs.db`, werden übersprungen. Sie gelten nicht als Fehler. Die `.json`-Dateien eines Google-Takeout-Exports werden für Datum, Ort und Beschreibung ihres Fotos gelesen. Sie sind selbst keine Fotos (siehe [Einen Google-Takeout-Export importieren](./google-takeout.md)). <Since version="1.4.0" /> Bis 1.3.0 wurden auch sie übersprungen. Eine Datei, die wie ein Foto oder Video aussieht, aber nicht gelesen werden kann, etwa eine leere `.jpg` oder eine mit beschädigtem Kopfteil, steht weiterhin in den Fehlern des Scan-Jobs (siehe [Job-System](./job-system.md)). <Since version="1.7.0" /> Eine EPS-Datei (`.eps`, Encapsulated PostScript) wird übersprungen wie jede andere Datei, die kein Foto ist. Nur [Ghostscript](https://www.ghostscript.com) kann sie zeichnen, und weder die Docker-Images noch die Windows-App enthalten es. Bis 1.6.0 wurde eine EPS-Datei als Foto genommen und scheiterte bei jedem Scan bei ihren Vorschaubildern. Ein Server, den du aus dem Quellcode mit Ghostscript im `PATH` betreibst, importiert sie weiterhin.

<Since version="1.8.0" /> Eine Windows-Metadatei (`.wmf`, `.emf`) wird unter Linux genauso übersprungen, weil dort nichts sie zeichnen kann; die Windows-App importiert sie weiterhin. Ein Foto, das LibrePhotos gar nicht dekodieren kann, etwa eines, das schon aus einer solchen Datei importiert wurde, oder ein beschädigtes HEIC, erzeugt bei jedem Versuch, sein Vorschaubild zu erstellen, eine Warnung im Protokoll statt eines Fehlerberichts, ebenso ein Vorschaubild, das sich beim Suchen nach Gesichtern oder beim Messen des Seitenverhältnisses nicht lesen lässt. Bis 1.7.0 speicherte jeder Versuch einen Fehlerbericht. <Since version="1.9.0" /> Eine RAW-Datei, die der RAW-Decoder nicht lesen kann (eine Kamera, die er noch nicht kennt, eine beschädigte Datei), bekommt dieselbe Warnung mit dem Grund des Decoders statt eines Fehlerberichts. Eine Windows-Metadatei, die 1.7.0 oder älter unter Linux importiert hat, bleibt als Kachel ohne Bild in der Bibliothek: Lösche sie in LibrePhotos, und ein späterer Scan nimmt sie nicht wieder auf.

<Since version="1.8.0" /> Eine leere Datei (0 Byte) wird nie importiert, egal welche Endung sie hat. Eine Datei, die wie ein Foto, ein Video oder eine Begleitdatei aussieht, etwa eine leere `.dng`, `.cr3` oder `.xmp`, wird abgelehnt. Sie steht wie eine leere `.jpg` in den Fehlern des Scan-Jobs. Bis 1.7.0 wurde eine leere RAW-Datei oder XMP-Begleitdatei allein wegen ihrer Endung importiert.

<Since version="1.9.0" /> Ein QuickTime-Video (`.mov`) im klassischen Aufbau, mit den Mediendaten zuerst, der Filmbeschreibung am Ende und ohne Dateityp-Kopf am Anfang, wie ältere Digitalkameras es schreiben, wird als Video importiert. LibrePhotos folgt dem Aufbau der Datei bis zur Filmbeschreibung. Eine beschädigte Datei, die nur die Endung `.mov` hat, oder eine QuickTime-Datei mit nur einer Tonspur gilt deshalb weiterhin nicht als Video. Ein paar Bytes oder Nullen nach der Filmbeschreibung, wie manche Kameras und Kopierprogramme sie hinterlassen, sind erlaubt. Bis 1.8.0 wurde ein solches Video nicht importiert: Der Scan-Job führte es mit dem Fehler "No valid files in group" auf.

Ein Scan verarbeitet neue und geänderte Dateien. Außerdem verarbeitet er jedes Foto, dessen Metadaten beim letzten Mal nicht gelesen werden konnten. Das passiert zum Beispiel, wenn der EXIF-Dienst gerade neu startete oder eine Zeitüberschreitung hatte. Ein solches Foto steht in den Fehlern des Jobs. Der nächste Scan liest es erneut, auch wenn sich die Datei nicht geändert hat. <Since version="1.4.0" /> Bis 1.3.0 hat nur ein **Erneutes Scannen** diese Fotos erneut gelesen. Nach dem Update liest der erste Scan auch die Fotos, die frühere Scans ohne Metadaten gelassen haben.

Um alle vorhandenen Fotos erneut zu verarbeiten, öffne das Auswahlmenü neben **Scannen** (das Dreieck) und wähle **Erneut scannen**.

### Ordner, die immer ausgelassen werden {#system-folders}

<Since version="1.9.0" /> Ein NAS und Windows legen in einem Fotoordner eigene Ordner an: kleine Kopien deiner Fotos, einen Papierkorb, ältere Versionen. LibrePhotos sieht nie in sie hinein, egal was **Ausschlussmuster** sagt: `@eaDir`, `#recycle` und `#snapshot` (Synology), `@Recycle`, `@Recently-Snapshot` und `@__thumb` (QNAP), `$RECYCLE.BIN` und `System Volume Information` (Windows). Ein Admin kann mit den [Ausschlussmustern](./settings/admin-area.md#site-settings) weitere auslassen.

### Ordner, die nicht gelesen werden können {#unreadable-folders}

<Since version="1.4.0" /> Ein Ordner, den LibrePhotos nicht lesen darf, etwa ein `lost+found`-Ordner von root oder der Papierkorb eines NAS, wird übersprungen. Der Rest der Bibliothek wird trotzdem gescannt. Der Scan endet dann als teilweiser Fehler, und sein Job nennt den Ordner und den Grund. Weil die Fotos in diesem Ordner nicht angesehen wurden, prüft dieser Scan nicht auf [fehlende Fotos](./missing-photos.md). Kann der Fotoordner selbst nicht gelesen werden, schlägt der Scan fehl.

### Bibliotheksordner {#library-folders}

<Since version="1.5.0" /> Eine Bibliothek kann aus mehr als einem Ordner bestehen. Die Karte **Bibliotheksordner** über **Fotos** listet sie auf. Dazu gehören der Fotoordner (markiert als **Hauptordner**), die weiteren Ordner, die ein Administrator hinzugefügt hat, und der Upload-Ordner, wenn er außerhalb von ihnen liegt. Jede Zeile sagt, wie viele deiner Fotos darin liegen. Ihr Menü (⋮) öffnet den Ordner auf der Seite Ordner. Ein Scan liest jeden Ordner der Bibliothek.

Administratoren fügen einen Ordner mit **Ordner hinzufügen** unter der Liste hinzu. Entfernen geht über **Entfernen…** im Menü des Ordners. Siehe [Mehrere Bibliotheksordner pro Benutzer](./managing-users.md#several-library-folders-per-user). Andere Benutzer sehen hier ihre Ordner und bitten einen Administrator um Änderungen.

Ein Ordner, der gerade nicht gelesen werden kann, etwa einer auf einer Festplatte, die nicht angeschlossen ist, zeigt **Nicht gefunden**. Scans überspringen ihn und arbeiten mit dem Rest der Bibliothek weiter. Sie listen ihn in den Fehlern des Jobs auf und markieren seine Fotos nicht als [fehlend](./missing-photos.md). Sie kommen so zurück, wie sie waren, sobald die Festplatte wieder da ist.

### Fotos auf einer externen Festplatte {#external-drive}

<Since version="1.8.0" /> Das gilt für das Programm für [Windows](../installation/windows-standalone.md) und [Mac](../installation/macos.md). Du darfst die Festplatte mit deinen Fotos abziehen. Du kannst deine Fotos trotzdem durchsehen und durchsuchen, siehe [Das Laufwerk mit deinen Fotos ist nicht angeschlossen](./photo-viewer.md#drive-not-connected).

**Wenn du die Festplatte anschließt**, bemerkt LibrePhotos sie nach wenigen Sekunden und scannt sie einmal nach neuen Fotos. Du musst nichts anklicken. Der Fortschritt ist derselbe wie bei jedem Scan. LibrePhotos scannt die Festplatte auch, wenn das Programm startet und die Festplatte angeschlossen ist. Nach einem Scan wartet es fünf Minuten, bevor der nächste kommt. So startet ein lockeres Kabel nicht Scan um Scan.

**Wenn die Festplatte einen anderen Buchstaben oder Namen hat.** Windows gibt der Festplatte manchmal den Buchstaben F: statt E:. Ein Mac nennt sie vielleicht „Photos 1“. LibrePhotos findet deine Fotos trotzdem:

- Ist es die Festplatte, die LibrePhotos kennt, wechselt es von selbst und sagt *Deine Fotofestplatte ist jetzt F:*. Deine Alben, Personen und Bewertungen bleiben erhalten. Mit **Ordner ändern** kannst du einen anderen Ordner wählen.
- Ist sich LibrePhotos nicht sicher, fragt es nach: *Deine Fotos liegen jetzt auf F:*. Klicke dann auf **Diesen Ordner verwenden**.
- Ist es eine andere Festplatte mit einer Kopie deiner Fotos, etwa einem Backup, sagt LibrePhotos das. Es wechselt nie von selbst. Fehlen auf ihr einige Fotos, sagt es, wie viele. Nutzt du so eine Kopie, markiert der nächste Scan diese Fotos als fehlend.
- Haben zwei angeschlossene Festplatten deine Fotos, wählst du eine aus.

Die Festplatte, die LibrePhotos kennt, wird auch wiedergefunden, nachdem du auf einem anderen Computer einige Fotos in andere Ordner verschoben hast. Jede andere Festplatte braucht die Fotos in denselben Ordnern wie vorher. LibrePhotos folgt einer Bibliothek auf einem Netzlaufwerk nicht zu einem anderen Buchstaben. Wähle den Ordner neu, wenn du den Buchstaben änderst. LibrePhotos wartet, bis es mit anderer Arbeit an deinen Fotos fertig ist. Haben mehrere Personen ihre Fotos auf der Festplatte, werden entweder alle umgestellt oder niemand. Die Meldungen richten sich an Administratoren.

**Wenn du Fotos bearbeitest, während die Festplatte fehlt.** Deine Bewertungen, Tags, Bildbeschreibungen, Daten und Orte werden sofort in LibrePhotos gespeichert. Hast du [Änderungen in Dateien schreiben](./settings/index.md#metadata-options) eingeschaltet, schreibt LibrePhotos sie in die Dateien, sobald die Festplatte zurück ist. Du musst nichts tun. Verschieben und Umbenennen von Dateien braucht die Festplatte. Schließe sie dann an und versuche es erneut.

LibrePhotos erkennt eine Festplatte an der Nummer und dem Namen, die sie beim Formatieren bekommen hat. Es liest sie, solange die Festplatte angeschlossen ist, und behält sie auf deinem Computer. Auf deine Festplatte schreibt es nichts.

**Wenn eine andere Festplatte den Buchstaben oder Namen deiner Festplatte hat**, etwa eine Kamerakarte, scannt LibrePhotos sie nicht. Es fügt ihre Bilder nicht hinzu, und deine eigenen Fotos bleiben, wie sie sind. Das gilt auch, wenn die Bilder gleiche Namen haben. Es zeigt, ändert, verschiebt oder lädt diese Bilder nicht als deine herunter. Die Scan-Schaltfläche sagt dann *Das sieht nach einer anderen Festplatte aus, nicht nach der mit deinen Fotos. Schließe die Festplatte mit deinen Fotos an und versuche es erneut.* Ist es trotzdem deine Festplatte, siehe [Wenn eine externe Festplatte abgezogen ist](./missing-photos.md#when-an-external-drive-is-unplugged).

### Unterordner ausschließen {#leaving-subfolders-out}

<Since version="1.5.0" /> Du kannst Ordner innerhalb deiner Bibliotheksordner aus deiner Bibliothek ausschließen. Ein Beispiel sind die Reisen eines Verwandten in einem gemeinsamen Familienordner. Wähle **Unterordner ausschließen…** im Menü (⋮) eines Ordners. Der Dialog zeigt seine Unterordner, jeweils mit einem Kontrollkästchen und der Anzahl deiner Fotos darin. Entfernst du den Haken bei einem Ordner, wird er samt allem, was darin liegt, ausgeschlossen. Mit dem Pfeil öffnest du einen Ordner, um zu den Ordnern darin zu gelangen. **Speichern** wendet die Änderung auf alle Ordner gleichzeitig an.

- Scans überspringen die ausgeschlossenen Ordner ab dann. Das gilt auch für Scans ausgewählter Dateien und für [Ordnerbeobachter](./auto-scan.md#tell-librephotos-about-new-files). Die Zeile des Bibliotheksordners sagt, wie viele Unterordner ausgeschlossen sind.
- <Since version="1.8.0" /> Ein Scan, der beim Speichern schon läuft, überspringt sie auch. Bis 1.7.0 importierte er die Dateien darin, die er schon gefunden hatte.
- Fotos, die schon aus diesen Ordnern importiert wurden, bleiben in deiner Bibliothek, bis du sie in den Papierkorb verschiebst. Setze dafür vor dem Speichern den Haken bei **Auch meine Fotos außerhalb meiner Bibliothek in den Papierkorb verschieben**. Das verschiebt jedes deiner Fotos, das außerhalb deiner Bibliotheksordner liegt, in den Papierkorb. Dazu gehören auch die aus den ausgeschlossenen Ordnern. Du kannst sie aus dem [Papierkorb](./trash.md) wiederherstellen, bis er geleert wird. Dateien auf der Festplatte werden nie angerührt.
- Fotos in einen ausgeschlossenen Ordner zu verschieben, wird abgelehnt.
- Setze den Haken bei einem Ordner erneut, um ihn wieder aufzunehmen. Der nächste Scan importiert seine Fotos erneut.

Einen Bibliotheksordner selbst kannst du nicht ausschließen. Bitte einen Administrator, ihn zu entfernen. Ebenso wenig kannst du einen Ordner ausschließen, der deinen Upload-Ordner enthält. Ausgeschlossene Ordner ändern nur deine eigene Bibliothek. Dieselben Ordner bleiben in den Bibliotheken anderer.

Es läuft immer nur ein Job, für alle Benutzer zusammen. Solange einer läuft, sind die Jobschaltflächen auf dieser Seite ausgegraut. Ein Hinweis darüber sagt das. Er nennt den Job und verlinkt auf die Job-Liste, wenn es dein Job ist (oder du Administrator bist). Andernfalls steht dort „Ein Job eines anderen Benutzers läuft“. <Since version="1.4.0" /> Fahre mit der Maus über eine ausgegraute Schaltfläche oder wähle sie mit der Tabulatortaste an, um zu sehen, warum sie nicht verfügbar ist.

:::note
KI-*Bildbeschreibungen* werden beim Scannen nicht erstellt. Sie entstehen für jedes Foto einzeln, wenn du sie anforderst. Öffne ein Foto, zeige das Detailfeld, und klicke auf das Zauberstab-Symbol im Abschnitt **Bildbeschreibung**. Siehe [Bildbeschreibungen](./image-captioning.md).
:::

### Dateien, die an Ort und Stelle ersetzt wurden {#files-replaced-in-place}

Überschreibst du eine Datei mit einem anderen Bild, behält sie aber den Namen, nimmt der nächste Scan die Änderung auf und indiziert sie neu. Die Vorschaubilder werden aus dem neuen Bild neu erstellt. Das Foto kommt zurück in die Warteschlange für Gesichtserkennung, Dinge und Ortsnamen. Es behält seine Zugehörigkeit zu Alben, seine Freigaben und seinen Link. Alles, was darauf verweist, funktioniert also weiter.

<Since version="1.5.0" /> Was LibrePhotos aus dem alten Bild erkannt hat, wird entfernt: seine Dinge, seine erstellte Bildbeschreibung, seine Suchdaten und der darin gefundene Text. Die Jobs nach diesem Scan finden die Dinge und erstellen die Suchdaten aus dem neuen Bild neu. Der Text und eine erstellte Bildbeschreibung entstehen erneut, wenn das nächste Mal **Text erkennen** oder **Bildbeschreibungen erstellen** läuft. Was du eingegeben hast, bleibt erhalten: deine eigene Bildbeschreibung, deine Tags, deine Bewertung, deine Alben und ein Datum oder ein Ort, das du von Hand festgelegt hast. Bis 1.4.0 blieben die alten Dinge, die Bildbeschreibung und der Text beim neuen Bild. <Since version="1.8.0" /> Das gilt auch dann, wenn ein Job das alte Bild gerade beschrieb, während der Scan lief. Was er gefunden hat, wird verworfen. Bis 1.7.0 landeten solche Bildbeschreibungen oder Dinge auf dem neuen Bild und blieben dort.

Ändern sich die Bytes einer Datei, das Bild aber bleibt gleich, wird die Datei nur intern neu zugeordnet. Das betrifft eine Bewertung oder eine Gesichtsmarkierung, die LibrePhotos in das Original geschrieben hat, und Metadaten, die ein anderes Programm direkt in der Datei geändert hat. Dabei wird nichts neu erstellt, und nichts, was du von Hand korrigiert hast, geht verloren.

<Since version="1.5.0" /> Dasselbe gilt für ein Bild, das eine andere App erneut gespeichert, neu komprimiert oder leicht bearbeitet hat, etwa eine etwas hellere Version. Es behält seine Gesichter, Dinge, Bildbeschreibung und seinen Platz in der Zeitleiste. Nur seine Vorschaubilder werden neu erstellt, damit sie die Datei zeigen, wie sie jetzt ist. Lädst du so eine Datei erneut hoch, wird sie als Foto erkannt, das du schon hast. Bis 1.4.0 zählte jede Änderung am Fingerabdruck des Bildes als neues Bild, und das Foto verlor seine Gesichter.

<Since version="1.5.0" /> Ein Scan liest eine Datei nur dann erneut, wenn sich ihr Änderungsdatum geändert hat. Eine Datei, die durch eine Kopie mit dem alten Datum ersetzt wurde (`cp -p`, `rsync --times`, manche Synchronisations-Apps), fällt nicht auf. Ein Administrator findet solche Dateien mit **Dateiinhalte prüfen** im Administrationsbereich (siehe [Dateiinhalte prüfen](./job-system.md#check-file-contents)). Oder mit `python manage.py rehash_files` (`--user <name>` für eine Bibliothek, `--path <folder>` für einen Ordner darin).

Bei einem Video und bei einem Foto, das du in LibrePhotos gedreht hast, lassen sich beide Fälle nicht unterscheiden. Der Scan geht dann den vorsichtigen Weg. Die Vorschaubilder werden einmal neu erstellt, und die zwischengespeicherte Videoumwandlung wird verworfen. Die Gesichter, die du benannt hast, bleiben erhalten, und das Foto bleibt an seinem Platz in der Zeitleiste.

<Since version="1.8.0" /> Ein Video behält seine alten Vorschaubilder, bis die neuen fertig sind. Das gilt auch dann, wenn seine Datei verschoben wird oder ein anderer Job es gleichzeitig neu erstellt. Bis 1.7.0 konnte ein Video, dessen Vorschaubilder zweimal gleichzeitig neu erstellt wurden oder das inzwischen verschoben war, mit dem Vorschaubild des ersetzten Videos oder mit gar keinem Vorschaubild dastehen. Die Fotos jedes Benutzers, der einen Ordner teilt, folgen jetzt einer ersetzten Datei. Ein Bild, das du in einem anderen Programm bearbeitest, wird auch nach einer Änderung seiner Metadaten aufgenommen. Bis 1.7.0 reichte eine einzige Bewertung oder ein Schlagwort, das in die Datei geschrieben wurde, damit LibrePhotos nach einer späteren Bearbeitung weiterhin das alte Bild zeigte.

:::note
Der erste Scan nach einem Update kann Dateien neu zuordnen, in die LibrePhotos früher Metadaten geschrieben hat. Das ist reine Buchführung ohne sichtbare Änderung an deiner Bibliothek. Es passiert nur einmal pro Datei.
:::

### Einige Fotos erneut einlesen {#rescan-some-photos}

<Since version="1.4.0" />

Ist ein einzelnes Foto falsch (ein schlechtes Vorschaubild, ein Datum, das nicht zur Datei passt, nachdem eine andere App sie bearbeitet hat, oder eine Datei, die durch eine mit der alten Änderungszeit ersetzt wurde), kannst du nur seine Dateien erneut einlesen. Du musst dafür nicht die ganze Bibliothek scannen:

- **Mehrere Fotos**: Wähle sie aus, öffne das **⋮** (Fotoaktionen) und wähle **Dateien erneut scannen** in der Gruppe **Dateien**. Es sind höchstens 1.000 Fotos auf einmal. Nach **Alle auswählen** wählst du die Fotos einzeln aus.
- **Ein Foto**: Öffne in der Fotoansicht das **⋮** (**Weitere Aktionen**) rechts in der Werkzeugleiste und wähle **Datei erneut scannen**. Auf der Seite des Fotos steht es unter **Mehr**.

Ein erneuter Scan liest jede Datei des Fotos neu, auch wenn sie sich nicht geändert hat. Das sind die Hauptdatei, ihre [Varianten](./stacks-and-file-variants.md) und ihre Begleitdateien. Er erstellt die Vorschaubilder neu (die alten bleiben, wenn das misslingt), liest die Metadaten und das Datum und prüft den Hash der Datei. Was du in LibrePhotos geändert hast, bleibt: ein Datum, das du von Hand festgelegt hast, ein Ort, den du gesetzt hast, Bildbeschreibungen und Alben (für jedes Feld siehe [Wie ein erneuter Scan deine Bearbeitungen behandelt](./exif-data.md#how-a-rescan-treats-your-edits)). Die folgenden Jobs für Dinge, Orte und Gesichter sehen sich nur das Neue an, wie nach einem Scan. Ein erneuter Scan erkennt die Gesichter deshalb nicht neu. Dafür nutze **Gesichter erneut erkennen** daneben (siehe [Gesichtserkennung](./face-recognition.md#detect-faces-again-in-some-photos-or-a-folder)).

Die Aktionen gibt es nur für deine eigenen Fotos, nicht für Fotos, die dir jemand geteilt hat. Wie jeder Job wartet ein erneuter Scan, während ein anderer Job läuft. Er ist nie der Vergleich, mit dem der nächste Scan die Bibliothek abgleicht. Eine Datei, die woanders in der Bibliothek geändert wurde, wird deshalb trotzdem beim nächsten Scan aufgenommen.

### Scanfortschritt {#scan-progress}

Den Fortschritt eines Scans siehst du im [Job-System](./job-system.md). Der Scan ist in kleinere Aufgaben aufgeteilt. Zuerst kommen die Vorschaubilder, damit die Fotos in der Oberfläche schnell erscheinen. Aufwendigere Arbeit (Gesichter, Dinge) läuft im Hintergrund.

## Fotos in einen anderen Ordner verschieben {#moving-photos-to-another-folder}

<Since version="1.4.0" />

Du kannst deine eigenen Fotos in einen anderen Ordner deiner Bibliothek verschieben, ohne LibrePhotos zu verlassen. Wähle die Fotos aus und klicke im Menü der Fotoaktionen (⋮) auf **Mehr → In Ordner verschieben…**. Oder öffne ein Foto und wähle **Weitere Aktionen → In Ordner verschieben…**.

Der Dialog zeigt die Ordner deiner Bibliothek: deinen Fotoordner und, wenn er woanders liegt, deinen Upload-Ordner. Ordner, die der Scan überspringt (versteckte Ordner und die, die zu den Mustern zum Überspringen passen), werden nicht angezeigt. Fotos kannst du nicht außerhalb deiner Bibliothek verschieben. Wähle einen Ordner im Baum oder tippe seinen vollständigen Pfad ein. **Neuer Ordner** legt einen Ordner im gewählten Ordner an. Er wird erst angelegt, wenn die Fotos verschoben werden.

Bevor du verschiebst, sagt der Dialog, wie viele Fotos und Dateien umziehen und welche Fotos an ihrem Platz bleiben:

- Fotos, die schon in diesem Ordner sind;
- lokale Kopien von Nextcloud-Dateien. Der nächste Nextcloud-Scan würde sie an den alten Platz zurückladen;
- Fotos, die sich eine Datei mit einem anderen Foto teilen;
- Fotos, deren Dateien auf der Festplatte fehlen.

Ein Foto zieht mit all seinen Dateien um: der Hauptdatei, seiner RAW- oder JPEG-Variante, dem Video eines Live Photos und seinen XMP-Begleitdateien (sowohl `IMG_1.xmp` als auch `IMG_1.jpg.xmp`). Es zieht ganz oder gar nicht um. Kann eine Datei nicht verschoben werden, werden die anderen zurückgesetzt. Ein Bewegungsfoto-Video, das LibrePhotos in seinen eigenen Datenordner entpackt hat, bleibt dort.

<Since version="1.8.0" /> Wird LibrePhotos mitten in einem Verschieben angehalten, beendet es das Verschieben beim nächsten Start. Oder es macht es rückgängig, wenn eine Datei im Zielordner im Weg ist. So landen eine RAW-Datei und ihre JPEG nie in zwei Ordnern. Ein Verschieben, das weder beendet noch rückgängig gemacht werden kann, etwa weil ein Ordner schreibgeschützt wurde, bleibt bestehen. Es wird jede Stunde erneut versucht und erscheint als fehlgeschlagener Job **Fotos verschieben**, bis es sich erledigt. Beim Verschieben auf eine andere Festplatte wird jede Datei kopiert. Dann wird geprüft, dass die Kopie auf der Festplatte liegt. Erst danach wird das Original entfernt. Bis 1.7.0 konnte ein Abbruch auf halber Strecke die Dateien eines Fotos auf beide Ordner verteilen.

Liegt im Ordner schon eine Datei mit demselben Namen, zeigt ein zweiter Dialog die Namen und lässt dich wählen:

- **Umbenennen, beide behalten**: Das verschobene Foto bekommt einen freien Namen, etwa `IMG_1 (1).jpg`. Das gilt für alle seine Dateien, damit sie zusammenbleiben.
- **Überspringen**: Diese Fotos bleiben, wo sie sind.

Eine Datei im Ordner wird nie überschrieben.

<Since version="1.8.0" /> Ein Verschieben und ein Umbenennen können nicht gleichzeitig laufen. Startest du das eine, während das andere läuft, heißt es, dass schon ein Job läuft. Bis 1.7.0 konnte ein Umbenennen in den Zielordner während eines Verschiebens die Datei eines Fotos durch die eines anderen ersetzen.

<Since version="1.8.0" /> Ein Foto, dessen Datei LibrePhotos in diesem Moment schreibt, etwa eine Bewertung oder Tags, die zurück in die Datei geschrieben werden, wartet auf dieses Schreiben. Beim Verschieben oder Umbenennen von bis zu 100 Fotos bittet dich LibrePhotos, es gleich noch einmal zu versuchen. Bei mehr Fotos zieht dieses Foto in einem neuen Job **Fotos verschieben** oder **Fotos umbenennen** um, sobald das Schreiben fertig ist. Beim Verschieben auf eine andere Festplatte bleiben die Änderungszeiten und Rechte der Dateien erhalten. Fotos im Papierkorb werden nicht verschoben oder umbenannt.

Alben, Gesichter, Tags, Bewertungen und Freigaben bleiben beim Foto. Die Ordneransichten zeigen es sofort in seinem neuen Ordner. Der nächste Scan liest ein verschobenes Foto nicht erneut. Eine Auswahl von mehr als 100 Fotos wird im Hintergrund als Job **Fotos verschieben** verschoben (siehe [Job-System](./job-system.md)). Ein Verschieben kann nicht starten, während ein Scan deiner Bibliothek läuft.

### Nach Datum in Ordner sortieren {#sorting-into-folders-by-date}

<Since version="1.5.0" />

Schalte im selben Dialog **Nach Datum in Ordner sortieren** ein. Dann bekommt jedes Foto einen eigenen Ordner nach seinem Aufnahmedatum im Ziel. Zum Beispiel `/photos/sorted/2025/06` und `/photos/sorted/2025/07`. Wähle die Ordner mit `{year}`, `{year}/{month}` oder `{year}/{month}/{day}`. Fehlende Ordner werden beim Verschieben angelegt.

Der Dialog listet die Ordner, in die die Fotos kommen, wie viele Fotos jeder bekommt und wo ein Name schon vergeben ist. Er zeigt einen Beispielpfad mit den Datumsordnern in Farbe. Fotos ohne Aufnahmedatum bleiben, wo sie sind. **Datum und Uhrzeit ändern…** neben ihrer Anzahl gibt ihnen ein Datum, ohne dass du den Dialog verlässt. Alles andere funktioniert wie bei einem Ordner: vergebene Namen, die Fotos, die bleiben, und der Job für mehr als 100 Fotos. Ein Datumsordner, den der Scan überspringen würde, wird abgelehnt.

## Fotos nach ihrem Datum umbenennen {#renaming-photos-by-their-date}

<Since version="1.5.0" />

Du kannst deinen eigenen Fotos Dateinamen geben, die aus ihrem Aufnahmedatum gebildet werden. Ein Beispiel ist `20250601_233000.jpg` statt `IMG_4711.jpg`. So findest du sie leichter und kannst sie außerhalb von LibrePhotos teilen. Wähle die Fotos aus und klicke im Menü der Fotoaktionen (⋮) auf **Mehr → Dateien umbenennen…**. Oder öffne ein Foto und wähle **Weitere Aktionen → Dateien umbenennen…**.

Wähle eine Vorlage (**Datum und Uhrzeit**, **Datum, Uhrzeit und alter Name**, **Datum und alter Name**). Oder schreibe deinen eigenen Namen mit diesen Platzhaltern. Die Schaltflächen unter dem Feld setzen einen Platzhalter an die Stelle des Cursors:

| Platzhalter | Wird zu |
| --- | --- |
| `{year}` `{month}` `{day}` | dem Aufnahmedatum, etwa `2025` `06` `01` |
| `{hour}` `{minute}` `{second}` | der Aufnahmezeit an dem Ort, an dem das Foto gemacht wurde, etwa `23` `30` `00` |
| `{name}` | dem aktuellen Dateinamen ohne Endung, etwa `IMG_4711` |

Die Endung bleibt. Ein Name darf nicht `\ / : * ? " < > |` enthalten und nicht mit einem Punkt beginnen. So bleibt eine umbenannte Datei auf jedem System in ihrem Ordner.

Bevor du umbenennst, listet der Dialog die ersten Fotos mit Vorschaubild auf, mit ihrem jetzigen Namen und dem neuen Namen. Die übrigen zählt er:

- Fotos, die diesen Namen schon haben, behalten ihn;
- Fotos ohne Aufnahmedatum werden übersprungen (**Datum und Uhrzeit ändern…** gibt ihnen eines);
- Für dieselben Fotos wie beim Verschieben bleiben die Namen gleich: lokale Kopien von Nextcloud-Dateien, Fotos, die sich eine Datei mit einem anderen Foto teilen, und Fotos, deren Dateien auf der Festplatte fehlen.

Ein Foto wird mit allen seinen Dateien umbenannt, wie beim Verschieben. Dazu gehören seine RAW- oder JPEG-Variante, das Video eines Live Photos und seine XMP-Begleitdateien. Aus `IMG_1.CR2` wird `20250601_233000.CR2` und aus `IMG_1.jpg.xmp` wird `20250601_233000.jpg.xmp`. So erkennt der Scan weiterhin ein einziges Foto. Ist ein Name schon vergeben, etwa durch zwei Fotos aus derselben Sekunde, bekommt das Foto den nächsten freien: `20250601_233000 (1).jpg`. Nichts wird überschrieben. Ein Foto, das nicht umbenannt werden kann, behält alle seine Dateien unter dem alten Namen. Alben, Gesichter, Tags, Bewertungen und Freigaben bleiben beim Foto.

Eine Auswahl von mehr als 100 Fotos wird im Hintergrund als Job **Fotos umbenennen** umbenannt. Ein Umbenennen kann nicht starten, während ein Scan deiner Bibliothek läuft.

## Nextcloud-Anbindung {#nextcloud-integration}

Wenn du eine Nextcloud hast, kannst du Fotos direkt von dort scannen. Du musst die Dateien nicht von Hand übertragen.

### Anbindung einschalten {#enabling-the-integration}

Die Anbindung ist standardmäßig aus. Der Abschnitt **Nextcloud** auf der Seite Bibliothek ist ausgeblendet, bis ein Administrator sie einschaltet. Öffne **Kontomenü > Administration** → **Seiteneinstellungen** und schalte **Nextcloud-Integration aktivieren** ein. Bei einer neuen Installation kannst du sie auch vorab einschalten. Dazu setzt du `nextcloudEnabled=true` in `librephotos.env`, bevor du das erste Mal startest.

### Einrichtung {#setup}

1. Finde auf der Seite Bibliothek den Abschnitt **Nextcloud**.
2. Gib die Adresse deines Nextcloud-Servers, deinen Benutzernamen und dein Passwort ein.
3. Speichere deine Änderungen, wenn das Fenster **Änderungen speichern** erscheint (klicke auf **Aktualisieren**). Die Zeile **Status** oben im Abschnitt Nextcloud zeigt dann eine grüne Markierung **Verbunden**. Solange die Verbindung nicht eingerichtet ist, im Aufbau oder fehlgeschlagen ist, steht dort **Zugangsdaten fehlen**, **Wird verbunden** oder **Getrennt**.
4. Klicke auf **Durchsuchen** (Ordner-Symbol), um den Ordner deiner Nextcloud-Fotos auszuwählen.

Ein Nextcloud-Scan erscheint als Job **Fotos scannen**. Er zählt die neuen und geänderten Dateien, die er importiert. Wenn er fertig ist, startet er dieselben Folgeaufträge wie ein lokaler Scan: Tags, Orte, Sucheinbettungen und Gesichter. <Since version="1.5.0" /> Bis 1.4.0 zeigte der Job schon nach dem ersten Foto „fertig“. Die importierten Fotos bekamen Tags, Orte und Gesichter erst beim nächsten lokalen Scan.

<Since version="1.8.0" /> Eine Datei, die auf dem Server geändert wurde und die ein Scan heruntergeladen, aber nicht mehr importiert hat, weil du den Scan abgebrochen hast oder der Server anhielt, importiert der nächste Scan. Bis 1.7.0 übersprang jeder spätere Scan sie. Das Foto behielt dann die alte Version, bis sich die Datei auf dem Server erneut änderte.

<Since version="1.8.0" /> Ein Abbruch eines Nextcloud-Scans stoppt auch seine Downloads, nach der Datei, bei der er gerade ist. Bis 1.7.0 lud er jede neue und geänderte Datei herunter, bevor er den Abbruch bemerkte. Speicherst du während eines Scans eine andere Serveradresse, ein anderes Konto oder einen anderen Ordner, ändert das diesen Scan nicht. Der nächste Scan nutzt sie.

### Nextcloud mit einem selbstsignierten Zertifikat {#nextcloud-with-a-self-signed-certificate}

LibrePhotos prüft das Zertifikat eines Nextcloud-Servers mit `https://` und lehnt einen Server ab, dessen Zertifikat es nicht anerkennt. Eine Nextcloud mit einem selbstsignierten Zertifikat (zum Beispiel dem Standardzertifikat von TrueNAS) oder mit einem Zertifikat deiner eigenen Zertifizierungsstelle zeigt dann **Getrennt**. LibrePhotos hat keinen Schalter, der diese Prüfung abschaltet. <Since version="1.4.0" /> Stattdessen sagt ein Administrator ihm, welchem Zertifikat es vertrauen soll:

1. Speichere das Zertifikat als PEM-Datei. Das ist eine Textdatei, die mit `-----BEGIN CERTIFICATE-----` beginnt. Nimm das Zertifikat der Stelle, die das Nextcloud-Zertifikat signiert hat. Bei einem selbstsignierten Zertifikat nimmst du das Zertifikat selbst. Exportiere es dort, wo es erstellt wurde. Bei TrueNAS ist das **Credentials** → **Certificates**.
2. Gib LibrePhotos die Datei und setze `NEXTCLOUD_CA_BUNDLE` auf ihren Pfad, wie unten beschrieben.
3. Öffne die Seite Bibliothek erneut. Der Abschnitt Nextcloud zeigt jetzt **Verbunden**.

**Docker:** Lege die Datei neben `docker-compose.yml`, zum Beispiel als `certs/nextcloud-ca.pem`. Binde sie in den Dienst `backend` ein, indem du eine Zeile zu seinen `volumes` hinzufügst:

```yaml
  backend:
    volumes:
      - ./certs/nextcloud-ca.pem:/certs/nextcloud-ca.pem:ro
```

Danach setzt du den Pfad im Container in `librephotos.env` und startest mit `docker compose up -d` neu:

```bash
nextcloudCaBundle=/certs/nextcloud-ca.pem
```

**Windows-Programm:** Speichere die Datei irgendwo auf dem PC, zum Beispiel unter `C:\LibrePhotos\nextcloud-ca.pem`. Starte LibrePhotos dann über eine kleine `.cmd`-Datei neben `librephotos.exe`, die die Variable setzt. So wie [Einen anderen Port verwenden](../installation/windows-administrators.md#using-another-port) einen Dienst umstellt:

```bat
@echo off
set NEXTCLOUD_CA_BUNDLE=C:\LibrePhotos\nextcloud-ca.pem
start "" "%~dp0librephotos.exe"
```

Das solltest du wissen:

- Die Serveradresse, die du eingibst, muss ein Name sein, für den das Zertifikat ausgestellt wurde. Ein Zertifikat für `nextcloud.lan` wird nicht akzeptiert, wenn du dich mit `https://192.168.1.10` verbindest.
- Ist `NEXTCLOUD_CA_BUNDLE` gesetzt, wird jeder Nextcloud-Server nur gegen diese Datei geprüft, nicht gegen die öffentlichen Zertifizierungsstellen. Verbinden sich andere Benutzer deiner LibrePhotos-Installation mit einer Nextcloud, die ein öffentliches Zertifikat hat (zum Beispiel von Let's Encrypt), dann mache die Datei zu einer Kopie eines öffentlichen Bündels wie `/etc/ssl/certs/ca-certificates.crt`, an deren Ende dein Zertifikat steht.
- Fehlt die Datei oder enthält sie kein PEM-Zertifikat, verbindet sich LibrePhotos gar nicht. Der Abschnitt Nextcloud zeigt **Getrennt**, und **Scannen** antwortet mit einer Meldung, die `NEXTCLOUD_CA_BUNDLE` nennt.

### Scannen aus Nextcloud {#scanning-from-nextcloud}

Klicke im Abschnitt **Nextcloud** auf **Scannen**. Dann werden Fotos aus deinem eingerichteten Nextcloud-Ordner heruntergeladen und gescannt. Die Dateien werden vor der Verarbeitung in `nextcloud_media/<username>/` auf dem lokalen Dateisystem kopiert. <Since version="1.8.0" /> Jedes Konto hat einen eigenen Ordner und behält ihn, auch wenn es umbenannt wird. Gibt es schon einen Ordner mit diesem Namen, heißt der neue `nextcloud_media/<username>~<number>/`.

Nach dem Update auf 1.8.0 behalten die meisten Konten den Ordner, den sie haben. Wenn LibrePhotos nicht erkennen kann, wessen Dateien darin liegen, legt der nächste Scan einen neuen Ordner an und lädt alles noch einmal herunter. Plane dafür Speicherplatz ein. Die meisten Fotos, die schon in deiner Bibliothek sind, erscheinen nicht doppelt. Die [Erkennung von Duplikaten](./duplicate-detection.md) findet die, die doppelt sind. Der alte Ordner bleibt, wie er ist. Ein Administrator kann ihn löschen, wenn niemand mehr Fotos darin hat. Fotos, die früher daraus importiert wurden, können noch auf ihn zeigen.

<Since version="1.8.0" /> Diese Downloads gehören dem Benutzer, aus dessen Nextcloud sie stammen. Ein Bibliotheksscan importiert sie nie, auch dann nicht, wenn sein Fotoordner `nextcloud_media` enthält (zum Beispiel wenn der Fotoordner auf das Datenverzeichnis gesetzt ist). Ein Fotoordner, Upload-Ordner oder Bibliotheksordner innerhalb von `nextcloud_media` wird abgelehnt. Eine symbolische Verknüpfung nach `nextcloud_media` wird ebenfalls nicht hineinverfolgt. Bis 1.7.0 ging ein Scan des Datenordners in den Download-Ordner von Nextcloud hinein.

<Since version="1.5.0" /> Wird ein Download durch einen Verbindungsfehler, eine Zeitüberschreitung oder eine unvollständige Antwort unterbrochen, versucht LibrePhotos ihn insgesamt bis zu dreimal. Vor dem zweiten Versuch wartet es eine Sekunde, vor dem dritten zwei Sekunden. Jeder Versuch beginnt von vorn. Unvollständige Downloads werden entfernt. Eine vorhandene lokale Kopie wird erst ersetzt, wenn der neue Download fertig ist. Schlagen alle drei Versuche fehl, schlägt der Scan-Job fehl. Behebe dann die Verbindung zu Nextcloud und starte **Scannen** erneut. Fehler bei Zertifikat, Anmeldung und lokalem Dateisystem werden nicht wiederholt.

<Since version="1.4.0" /> Ein wiederholter Scan hält die lokalen Kopien mit dem Server abgeglichen:

- Eine Datei, die auf dem Server neu ist, wird heruntergeladen und importiert.
- Eine Datei, die sich auf dem Server geändert hat (sie ist neuer oder hat eine andere Größe), wird erneut heruntergeladen und erneut verarbeitet. Eine geänderte XMP-Begleitdatei sorgt dafür, dass ihr Foto erneut verarbeitet wird. So kommen Bewertungen und Schlagwörter an, die in einer anderen App bearbeitet wurden.
- Eine unveränderte Datei wird weder heruntergeladen noch erneut verarbeitet.
- <Since version="1.5.0" /> Eine unveränderte, genau gleiche Kopie an einem anderen Pfad wird ebenfalls übersprungen. So wird dasselbe Foto nicht bei jedem Scan erneut verarbeitet.
- Eine Datei, die auf dem Server gelöscht wurde, wird als fehlend markiert, wie eine Datei, die aus einer lokalen Bibliothek gelöscht wurde. Sie erscheint unter **Fehlende Fotos entfernen**. Das Foto und die lokale Kopie bleiben, bis du sie entfernst. Kommt die Datei zurück, hängt sie der nächste Scan wieder an. <Since version="1.7.0" /> Der Scan markiert sie als letzten Schritt, nachdem alle neuen Dateien importiert wurden. Ein abgebrochener oder fehlgeschlagener Scan markiert deshalb nichts. Eine Datei, die auf dem Server verschoben wurde, wird an ihrem neuen Platz angehängt, bevor sie den alten verlässt. Bis 1.6.0 markierte ein Scan diese Dateien, bevor er etwas importierte.

Eine heruntergeladene Kopie behält das Änderungsdatum der Datei auf dem Server. Deshalb datiert die [Datumsregel](./settings/date-rules.md) „Änderungsdatum der Datei“ sie nach der Zeit des Servers und nicht nach dem Tag des Downloads. Kopien, die eine ältere Version heruntergeladen hat, bekommen diese Zeit beim nächsten Scan. Dann werden sie noch einmal verarbeitet, um ihr Datum erneut zu lesen.

„Änderungen in Dateien schreiben“ schreibt nicht in Nextcloud-Fotos. Siehe [Einstellungen](./settings/index.md).

:::note
Das Scannen aus Nextcloud erfasst dieselben Medien wie ein lokaler Scan: Bilder, Videos, RAW-Dateien und XMP-Begleitdateien.
:::

:::info Doppelte Fotos aus früheren Nextcloud-Scans
<Since version="1.4.0" /> Bis Version 1.3.0 fügte jeder Nextcloud-Scan jedem Foto, das er schon importiert hatte, eine weitere Kopie hinzu. Der erste Start nach dem Update fasst diese Kopien zu einem Foto pro Datei zusammen. Das zusammengeführte Foto behält die Alben, Tags, Gesichter, Freigaben und den Bearbeitungsverlauf jeder Kopie sowie die höchste Bewertung unter ihnen. Seine Bildbeschreibung, sein Datum und sein Ort kommen von einer einzigen Kopie. Das ist eine, die nicht im Papierkorb liegt. Bevorzugt wird die Kopie, die du am meisten bearbeitet hast. Danach kommt die älteste.
:::

## Aktionen der Bibliothek {#library-actions}

Die Seite Bibliothek bietet schnellen Zugriff auf übliche Wartungsaktionen:

| Zeile | Schaltfläche | Beschreibung |
|-----|--------|-------------|
| **Bibliothek scannen** | **Scannen** (**Jetzt nach neuen Fotos suchen**, solange neue Fotos von selbst erscheinen) | Nach neuen Fotos im Dateisystem suchen |
| **Bibliothek scannen** (Auswahlmenü) | **Erneut scannen** | Alle vorhandenen Fotos erneut verarbeiten |
| **Ereignisalben erstellen** | **Erstellen** | Fotos nach ihrem Aufnahmezeitpunkt zu Ereignissen gruppieren |
| **Ereignistitel neu erstellen** | **Erstellen** | Die Titel vorhandener Ereignisse neu erstellen |
| **Weitere Fotos dieser Personen finden** | **Finden** | Nach den Personen suchen, die du benannt hast, in allen Fotos. Dazu die anderen Gesichter gruppieren, die sich ähnlich sehen |
| **Gesichter erneut scannen** | **Erneut scannen** | Gesichter in allen Fotos neu erkennen. Für einige Fotos oder einen Ordner siehe [Gesichter erneut erkennen](./face-recognition.md#detect-faces-again-in-some-photos-or-a-folder) |
| **Nextcloud** | **Scannen** | Fotos aus einer angeschlossenen Nextcloud scannen |
| **Text erkennen** | **Erkennen** | Den Text auf Fotos lesen, die noch nicht gelesen wurden (siehe [Texterkennung](./text-recognition.md#extracting-text)) |
| **Text erkennen** (Auswahlmenü) | **Text für alle Fotos neu erkennen** | Den Text auf jedem Foto neu lesen |
| **Datumsregeln auf vorhandene Fotos anwenden** | **Anwenden** | <Since version="1.4.0" /> Das Datum jedes Fotos mit deinen aktuellen [Datumsregeln](./settings/date-rules.md#applying-the-rules) erneut lesen. Ein Datum, das du von Hand festgelegt hast, bleibt. |

Erkennt LibrePhotos Fotos, die nicht mehr auf der Festplatte liegen, erscheint neben der Überschrift **Fotos** eine rote Markierung **N Fehlende Fotos**. Klicke darauf, um den Dialog **Fehlende Fotos entfernen** zu öffnen. Bestätige dort, dass diese Einträge aus der Datenbank entfernt werden. Die Markierung ist ausgeblendet, wenn nichts fehlt.

## Dienstverwaltung {#service-management}

LibrePhotos läuft mit mehreren Hintergrunddiensten für maschinelles Lernen. Administratoren können sie in der **Administration** überwachen und steuern:

| Dienst | Beschreibung |
|---------|-------------|
| **image_similarity** | Index zur Bildähnlichkeit auf Basis von CLIP |
| **thumbnail** | Erstellung der Vorschaubilder |
| **face_recognition** | Gesichtserkennung und -zuordnung |
| **image_captioning** | Erstellung von Bildbeschreibungen |
| **exif** | Auslesen der EXIF-Metadaten |
| **tags** | Dinge und Sucheinbettungen (OpenCLIP). Er läuft immer, weil die Suche ihn braucht |
| **ocr** | [Texterkennung](./text-recognition.md). Er startet nicht, solange das Modell für die Texterkennung (OCR) in den Seiteneinstellungen auf **Keine** steht |

Für jeden Dienst kannst du:

- den **Zustand** ansehen
- den Dienst **starten** oder **anhalten**. Anhalten fragt zuerst nach, weil der Dienst für alle Benutzer des Servers stoppt
- Dienste werden automatisch mit Django gestartet und von einem Cron-Job überwacht

## Serverinformationen {#server-information}

### Serverstatistiken {#server-stats}

Administratoren können im Administrationsbereich einen Bericht mit Serverstatistiken herunterladen (**Verwaltungswerkzeuge** → **Serverstatistiken herunterladen**). Er speichert eine Datei `serverstats.json` mit diesen Angaben:

- **CPU**: Modell, Anzahl der Kerne, Architektur und Befehlssatz-Merkmale
- **RAM**: gesamter Arbeitsspeicher des Systems
- **GPU**: Modell und Speicher der GPU (nur, wenn der Container eine NVIDIA-GPU über `nvidia-smi` sieht)
- **Speicher**: gesamter, belegter und freier Festplattenplatz
- **Statistiken pro Benutzer**: genaue Zahlen pro Benutzer (Fotos, Videos, Alben, Gesichter und mehr)

<Since version="1.7.0" /> Anzahl der Kerne und RAM zeigen, was LibrePhotos nutzen darf. In einem Container mit Speicher- oder CPU-Grenze (Docker `mem_limit`/`cpus`, eine Pod-Grenze in Kubernetes, cgroup v1 oder v2) sind das diese Grenzen und nicht die des Hosts. Unter Windows zählt ein Speicherlimit eines Job-Objekts genauso. Bis 1.6.0 waren es die Werte des Hosts.

Die Statistiken werden in der Oberfläche nicht angezeigt. Lade die JSON-Datei herunter, um sie anzusehen. Die Fotozahlen pro Benutzer stehen außerdem direkt in der Benutzertabelle des Administrationsbereichs.

### Speicheranzeige {#storage-display}

Eine Karte **Speicherplatz** unten in der Seitenleiste zeigt einen Balken für die Festplatte, auf der dein LibrePhotos-Datenordner liegt (`/data` in der Standard-Docker-Einrichtung). Darunter steht `<used> of <total> used`. Der Balken wird bei 75 % orange und bei 90 % rot. Er zeigt, wie voll der ganze Datenträger ist. Dazu gehören also auch das Betriebssystem und alles andere auf derselben Festplatte, nicht nur deine Fotos.

### Serverprotokolle {#server-logs}

Der Administrationsbereich zeigt ein Feld **Serverprotokolle** mit den neuesten Protokollzeilen (1–1000, standardmäßig 100) und eine Schaltfläche **Aktualisieren**. Das Herunterladen-Symbol speichert die vollständige Datei `librephotos.log` (in 1.3.0 und älteren Versionen `ownphotos.log`).

### Image-Version {#image-version}

Unten in der Seitenleiste steht die Version als **Version: _tag_** (`dev`, wenn `IMAGE_TAG` nicht gesetzt ist). Daneben stehen die Links **Dokumentation** und **Unterstütze uns**. Fährst du mit der Maus über die Version, siehst du den Git-Hash des Backends.

## Verwaltungsbefehle {#management-commands}

Für fortgeschrittene Benutzer mit Shell-Zugang stellt LibrePhotos mehrere Verwaltungsbefehle bereit:

```bash
# Scan all users' photo directories (users without a scan directory are skipped)
python manage.py scan

# Full rescan (re-process all photos)
python manage.py scan -f

# Scan specific files, given by full path; each file goes to every user whose
# library folders contain it (normally exactly one; /data/alice2/x.jpg is not
# in /data/alice), and a file outside every library is ignored.
# Since 1.5.0 a folder is scanned too, with its subfolders
python manage.py scan -s /path/to/file.jpg /path/to/folder

# Scan Nextcloud directories for every user that has one configured
# (users without a Nextcloud scan directory are skipped; -n cannot be combined with -f or -s)
python manage.py scan -n

# Build similarity index for all users
python manage.py build_similarity_index

# Write the edits already in LibrePhotos to XMP sidecars or image files, as each
# owner's "Write edits to files" setting says (users with it Off are skipped;
# --sidecar or --media-file overrides it for the one user named with --user;
# --types limits what is written, --dry-run only counts). The same writes as
# Settings > Photos > Advanced > Write now.
python manage.py save_metadata

# Start all ML services (individual services are managed from the Admin Area)
python manage.py start_service all

# Clear site-wide cache
python manage.py clear_cache

# Back up an SQLite database into db/backups next to it and keep the newest 3
# (--keep N, or DB_BACKUP_KEEP); --if-pending-migrations only does it when
# migrate has work to do. On PostgreSQL it does nothing: use pg_dump.
python manage.py backup_database

# Remove the original's metadata (EXIF incl. GPS, XMP, a video's location) from
# thumbnails created by 1.2.1 and older; pixels and colour profiles are kept,
# clean files are not touched, so it is safe to run again (--dry-run only counts)
python manage.py strip_thumbnail_metadata

# Read every indexed file again and import the ones whose contents changed while
# their modification date stayed (cp -p, rsync --times); --user <name> for one
# library, --path <folder inside it> for one folder. Reads every byte: slow.
python manage.py rehash_files

# Read the exposure time again where 1.3.0 and older stored the shutter speed
# wrongly ("0" for anything faster than about 1/2000 s, "1/1000" for 1/1250 to
# 1/2000 s, "5/2" for 2.5 s); only that tag is read (--dry-run only counts)
python manage.py refresh_exposure_time

# Measure the sharpness and the relative size of the faces found before 1.9.0,
# from their thumbnails and boxes, without the face service; --user <name> for
# one library. The Measure Faces upgrade task does it once after the update
python manage.py measure_faces

# Queue the automatic tasks an update left (the Admin Area's Finish the
# upgrade card), each once; the Docker image and the Windows app run it at start
python manage.py start_upgrade_tasks

# Create a new user (username and email are required; the password is
# autogenerated unless --password is given, and --admin grants admin rights)
python manage.py createuser <username> <email>

# Create an admin user; the password is read from the ADMIN_PASSWORD
# environment variable, otherwise a random one is generated and not printed
ADMIN_PASSWORD=... python manage.py createadmin <username> <email>
```
