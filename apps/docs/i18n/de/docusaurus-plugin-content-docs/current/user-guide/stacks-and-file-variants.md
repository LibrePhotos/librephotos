---
title: "Stapel und Dateivarianten"
description: "Wie LibrePhotos RAW-und-JPEG-Paare, Live Photos, Serienaufnahmen und andere zusammengehörige Fotogruppen behandelt"
sidebar_position: 14
---

LibrePhotos erkennt zusammengehörige Fotos automatisch und fasst sie zusammen. Es gibt zwei Begriffe: **Dateivarianten** (dieselbe Aufnahme in verschiedenen Formaten) und **Stapel** (verschiedene Aufnahmen, die zusammengefasst sind).

## Dateivarianten {#file-variants}

Dateivarianten stehen für denselben Moment in verschiedenen Dateiformaten. Statt doppelte Einträge in deiner Zeitleiste zu zeigen, behandelt LibrePhotos sie als ein einziges Foto mit mehreren angehängten Dateien.

### RAW-und-JPEG-Paare {#rawjpeg-pairs}

Wenn du im RAW-und-JPEG-Modus fotografierst, erzeugt deine Kamera für jede Aufnahme zwei Dateien (zum Beispiel `IMG_001.CR2` und `IMG_001.jpg`). LibrePhotos fasst diese beim Scannen automatisch zusammen. In der Zeitleiste siehst du dann ein Foto mit einer **RAW-Markierung**. Sie zeigt, dass eine RAW-Variante vorhanden ist.

Das passiert, sobald beide Dateien im selben Ordner liegen und den gleichen Namen haben, etwa `IMG_001.CR2` und `IMG_001.jpg`. Dafür gibt es keine Einstellung. Beide Dateien bleiben in deiner Bibliothek, als ein Foto mit einer RAW-Variante. Eine RAW-Datei in einem anderen Ordner, zum Beispiel auf einer zweiten Speicherkarte, wird ein eigenes Foto. Der Schalter **Stack RAW+JPEG pairs** (RAW+JPEG-Paare stapeln), den Version 1.2.1 und älter auf der Seite Bibliothek und im Ersteinrichtungs-Dialog zeigten, hatte keine Wirkung. Seit 1.3.0 ist er entfernt.

<Since version="1.7.0" /> Der [Fotoeditor](./editing-photos.md#raw-files) arbeitet mit der Hauptdatei des Fotos. Ein RAW-und-JPEG-Paar wird deshalb über seine JPEG-Datei bearbeitet. Eine RAW-Datei, die ein eigenes Foto ist, wird über ihre RAW-Daten bearbeitet.

### Live Photos {#live-photos}

Live Photos (häufig auf dem iPhone) bestehen aus einem Standbild und einem kurzen Videoclip. LibrePhotos erkennt sie und fasst Bild und Video als Dateivarianten eines einzigen Fotos zusammen.

<Since version="1.9.0" /> Ein Video gehört zu dem Foto mit demselben Namen im selben Ordner, wenn es eine `.mov`- oder `.mp4`-Datei von höchstens 5 Sekunden ist. Tragen beide Dateien Apples Kennung für Live Photos, muss es außerdem dieselbe sein. Jedes andere Video ist ein eigener Eintrag: `IMG_1.MP4` mit einer Minute Länge erscheint neben `IMG_1.JPG`. Bis 1.8.0 war jedes Video mit dem Namen eines Fotos in diesem Foto versteckt und kam mit ihm in den Papierkorb. Der erste Scan oder Upload nach dem Update zeigt diese Videos wieder.

Du kannst die beiden Hälften eines Live Photos in beliebiger Reihenfolge hochladen. Kommt das Video zuerst, ist es bis einige Minuten nach dem Upload ein eigener Eintrag.

### Wie der Scan Varianten zusammenfasst {#how-scanning-groups-variants}

LibrePhotos nutzt einen Scan in zwei Phasen, um Dateivarianten zusammenzufassen:

1. **Phase 1, Gruppieren**: Vor der Verarbeitung werden alle Bild- und Videodateien nach Ordner und Dateinamen ohne Endung gruppiert. Zum Beispiel werden `IMG_001.jpg` und `IMG_001.CR2` im selben Ordner eine Gruppe. <Since version="1.9.0" /> Ein Video, das mit einem Foto nur den Namen teilt, bekommt eine eigene Gruppe. XMP-Sidecar-Dateien werden in dieser Phase beiseitegelegt.

2. **Phase 2, Verarbeitung**: Jede Gruppe wird zusammen verarbeitet. Daraus entsteht ein Foto mit allen Dateien als Varianten. Die Hauptdatei für die Anzeige wird automatisch nach dieser Rangfolge gewählt: JPEG, dann Video, dann RAW. Sind alle Bildgruppen fertig, werden die XMP-Sidecar-Dateien verarbeitet und dem Foto zugeordnet, zu dem sie gehören.

Die Metadaten werden aus der Hauptdatei und aus den XMP-Sidecar-Dateien jeder Variante gelesen. Auch eine Sidecar-Datei, die nach der RAW-Datei benannt ist (`IMG_001.CR2.xmp`, so schreiben darktable und andere RAW-Editoren sie), zählt. So kommen Bewertung, Schlagwörter, Beschreibung oder Gesichtsbereiche, die im RAW-Editor gesetzt wurden, am Foto an. Gibt es beide, gewinnt die Sidecar-Datei mit dem Namen der Hauptdatei (`IMG_001.xmp` oder `IMG_001.jpg.xmp`) gegenüber der des RAW. <Since version="1.4.0" /> Bis 1.3.0 wurden nur Sidecar-Dateien gelesen, deren Name zur Hauptdatei passte. Ein **Erneut scannen** auf der Seite Bibliothek holt die anderen nach.

Nach jedem Scan läuft automatisch ein Auftrag **Dateivarianten reparieren**. Er sucht RAW-Dateien, die als eigenes Foto gelandet sind, und führt sie mit dem passenden Bildfoto zusammen. Gleicher Ordner und gleicher Dateiname ohne Endung gelten als passend, also JPEG, HEIC, PNG oder TIFF. Außerdem korrigiert er die Hauptdatei für die Anzeige, wenn eine RAW-Datei noch als Hauptdatei markiert ist. <Since version="1.9.0" /> Er macht auch aus einem Live Photo, dessen Video ein eigenes Foto ist, ein einziges Foto, und er zeigt Videos wieder, die in einem Foto mit demselben Namen versteckt waren. Dasselbe passiert nach einem Upload.

<Since version="1.8.0" /> Ein RAW-Foto (<Since version="1.9.0" /> oder das Video eines Live Photos), das etwas Eigenes hat, das dem Bildfoto fehlt (ein Album, einen Tag, eine Bewertung, <Since version="1.9.0" /> eine Auswahl, Ablehnung oder Farbmarkierung, eine Bildbeschreibung, die du geschrieben hast, eine Bearbeitung, ein benanntes Gesicht, einen manuellen Stapel oder eine Kategorie, die du korrigiert hast), bleibt unverändert. Das gilt auch für ein RAW-Foto, das Titelbild eines Albums, eines Ereignisses oder einer Person ist. Entfernst du das oder gibst es auch dem Bildfoto, führt der nächste Scan beide zusammen.

### Dateivarianten anzeigen {#viewing-file-variants}

Wenn du ein Foto mit Dateivarianten ansiehst:

- Eine **RAW-Markierung** erscheint auf der Vorschau im Fotoraster.
- In der Seitenleiste der Fotoansicht erscheint neben dem Dateinamen (neben Maßen und Dateigröße) bei einem Foto mit weiteren Formaten der Link **+N Formate**. Beim Aufklappen erscheinen die Nicht-Hauptvarianten, jede mit einer Formatmarkierung (**JPG**, **RAW**, **VIDEO**, **META** oder **FILE**).
- Wenn du Fotos aus dem Raster herunterlädst, werden automatisch alle Dateivarianten jedes Fotos in einer ZIP-Datei mitgeliefert. <Since version="1.8.0" /> Ein einzelnes Foto, das nur eine Datei hat, kommt als diese Datei. Siehe [Fotos herunterladen](./photo-viewer.md#downloading-photos). <Since version="1.4.0" /> Dazu gehören auch deren XMP-Sidecar-Dateien. Siehe [Sidecar-Dateien im Download](./exif-data.md#sidecars-in-a-download).

<Since version="1.8.0" /> Jede Datei wird nur einmal aufgeführt. Bis 1.7.0 konnte auf einer PostgreSQL-Datenbank ein und dieselbe Sidecar-Datei oder ein Bewegungsclip zweimal angehängt werden, wenn zwei Scans oder Uploads zusammentrafen. Dann zeigte die Liste sie zweimal. Das Update entfernt, was doppelt vorhanden ist. Dabei geht kein Foto, keine Freigabe und keine Datei auf dem Datenträger verloren.

## Stapel {#stacks}

Stapel fassen verschiedene, aber zusammengehörige Aufnahmen zusammen. Anders als Dateivarianten (dieselbe Aufnahme, anderes Format) enthalten Stapel eigenständige Fotos, die inhaltlich zusammengehören.

:::note
Sind Fotos gestapelt, erscheint in deiner Zeitleiste nur das Titelfoto des Stapels. Die anderen Fotos bleiben in deiner Bibliothek, sind aber hinter dem Stapel eingeklappt. Öffne den Stapel, um an sie zu kommen. Mit **Als Cover festlegen** änderst du, welches Foto gezeigt wird. Mit **Stapel auflösen** holst du sie alle zurück.
:::

### Stapelarten {#stack-types}

| Art | Beschreibung | Erkennung |
|------|-------------|-----------|
| **Serienaufnahme** | Eine schnelle Folge von Fotos im Serienmodus | Automatisch (regelbasiert: standardmäßig EXIF-Serien- und Sequenzmarkierungen sowie Dateinamensmuster) |
| **Belichtungsreihe** | Belichtungsreihen für HDR | Vorbehalten: Sie werden im Moment nicht erstellt. Es gibt keine Erkennung für Belichtungsreihen, und **Stapel erstellen** erzeugt immer einen manuellen Stapel |
| **Manueller Stapel** | Beliebige Fotos, die du zusammenfassen willst | Manuell |

### Automatische Stapelerkennung {#automatic-stack-detection}

<Since version="1.9.0" /> Serienaufnahmen unter neuen Fotos werden nach einem Scan oder Upload von selbst gestapelt. LibrePhotos betrachtet dafür die neuen Fotos und die, die direkt davor und danach aufgenommen wurden. Eine Serie, die in mehreren Uploads ankommt, wird so ein einziger Stapel. Ein Titelbild, das du gewählt hast, bleibt das Titelbild, und Fotos in einem Stapel, den du selbst erstellt hast, bleiben dort. Fotos, die schon vor dem Update in der Bibliothek waren, werden nur gestapelt, wenn du auf **Fotostapel erkennen** klickst oder wenn ein neues Foto zur selben Serie gehört. Archivierte Fotos bleiben außen vor. Damit nichts von selbst gestapelt wird, schalte in den Einstellungen alle Regeln aus. Die Regel **Visual Similarity** (visuelle Ähnlichkeit) läuft nur über die Schaltfläche.

Die Erkennung von Serien arbeitet mit einer Liste von Regeln, die für jeden Benutzer gespeichert ist. Standardmäßig sind diese harten Kriterien eingeschaltet:

- **EXIF Burst Mode Tag** (EXIF-Markierung für den Serienmodus): Markierungen der Kamera für Serien- oder Dauerauslösung
- **EXIF Sequence Number** (EXIF-Sequenznummer): Sequenzdaten, die die Kamera schreibt
- **Filename Burst Pattern** (Dateinamensmuster für Serien): Dateinamen, die „burst“ enthalten. Dazu gehören Google- und andere Android-Kameras (`IMG_20151009_143426_BURST1`), Pixel (`00001IMG_00001_BURST20200302155220435`) und Samsung (`20200115_123456_001`, das Titelbild `..._COVER`). Bilder mit demselben Serienname in einem Ordner bilden einen Stapel

Die beiden EXIF-Regeln bilden eine Serie aus aufeinanderfolgenden Bildern derselben Kamera. Dabei zählen Modell und, wenn das Foto sie hat, die Seriennummer. Ein Bild, das gescannt wurde, bevor LibrePhotos Seriennummern las, hat keine. Es gehört trotzdem zu den anderen Bildern seines Modells, wenn alle von einem Gehäuse stammen. Die Bilder dürfen höchstens 2 Sekunden auseinander aufgenommen sein. Dafür wird die Aufnahmezeit mit Sekundenbruchteilen (`SubSecTimeOriginal`) genutzt. Eine Serie, die über eine Sekundengrenze läuft, bleibt ein Stapel. Zwei Kameras, die im selben Moment fotografieren, bekommen je einen Stapel. Beginnt eine Sequenznummer neu, fängt eine neue Serie an. Ein Bild, dessen Sequenznummer „Einzelaufnahme“ (0) sagt, ist kein Serienbild. Die Bilder werden nach Aufnahmezeit sortiert. Das Titelbild des Stapels ist das mittlere Bild.

<Since version="1.4.0" /> Bis 1.3.0 fassten diese Regeln Bilder nach ganzen Sekunden zusammen. Ein Canon-Foto im Dauerauslösermodus ließ **Stapel erkennen** scheitern. Führe **Stapel erkennen** erneut aus, um vorhandene Serien neu zu gruppieren.

Der Dateizähler einer Kamera (`IMG_0001`, `DSC_0815`) oder eine Kopie beim Herunterladen (`photo (1)`) macht standardmäßig keine Serie. Jede Kamera nummeriert ihre Dateien. Eine Dateinamensregel mit Zählermuster (`sequence_suffix`, `bracketed_sequence`, `iphone_burst`) oder mit einem eigenen Muster trifft sie trotzdem. Dann müssen die Bilder aber auch von derselben Kamera kommen, fortlaufend um eins hochzählen und innerhalb des Intervalls der Regel aufeinanderfolgen (standardmäßig 2 Sekunden).

<Since version="1.4.0" /> Bis 1.3.0 fasste die Standardregel für Dateinamen jede Datei `IMG_xxxx` eines Ordners zu einer Serie zusammen. Führe **Stapel erkennen** erneut aus, um vorhandene Serien neu zu gruppieren.

Verfügbar, aber **standardmäßig ausgeschaltet** sind diese weichen Kriterien. Sie schätzen nur und können auch unzusammengehörige Fotos gruppieren:

- **Timestamp Proximity** (Nähe des Zeitstempels): Fotos, die innerhalb eines einstellbaren Intervalls voneinander aufgenommen wurden (standardmäßig 2 Sekunden, auf Sekundenbruchteile genau) mit derselben Kamera
- **Visual Similarity** (visuelle Ähnlichkeit): Vergleich der Wahrnehmungs-Hashes aufeinanderfolgender Fotos

Öffne **Einstellungen** und darin **Erweitert** unter **Fotos**. Dort kannst du mit **Kurz hintereinander aufgenommene Fotos** diese Regeln einschalten, ausschalten, umsortieren, hinzufügen oder entfernen. Dazu gehören auch zusätzliche Voreinstellungen, etwa eine lockerere Zeitstempelregel mit 5 Sekunden oder ein eigenes Dateinamensmuster. Änderungen gelten beim nächsten Lauf von **Stapel erkennen**.

Du kannst die Erkennung von Stapeln auch selbst starten: auf der Seite **Organisieren → Fotostapel**, indem du auf **Fotostapel erkennen** klickst und die Arten wählst, nach denen gesucht werden soll. Das baut alle Serienstapel deiner Bibliothek neu auf, auch die, die du aufgelöst hast.

### Die Seite Organisieren {#the-organizing-page}

Die Seite **Organisieren** ist deine zentrale Stelle für Stapel und Duplikate. Du öffnest sie über das Auswahlmenü neben dem Titel der Seite **Fotos** unter **Organisieren** (**Duplikate** oder **Stapel**). Sie hat zwei Reiter, **Doppelte Fotos** und **Fotostapel**:

#### Reiter Stapel {#stacks-tab}

- Alle erkannten Stapel durchsehen
- Nach Stapelart filtern. Das Auswahlmenü bietet **Alle Arten** und jede Art, von der du tatsächlich Stapel hast
- Klicke auf einen Stapel, um das **Stapelfenster** zu öffnen. Es zeigt alle Fotos der Gruppe mit Details (Auflösung, Dateigröße, Kamera, Datum)
- **Als Cover festlegen**: Wähle, welches Foto den Stapel in der Zeitleiste vertritt
- **Stapel auflösen**: Hebt die Gruppierung auf. Vorher wird gefragt. Die Fotos bleiben in deiner Bibliothek. Ein Serienstapel kommt nur zurück, wenn du auf **Fotostapel erkennen** klickst (bis 1.8.0 war das die einzige Erkennung). Ein manueller Stapel muss dagegen von Hand neu erstellt werden
- **In voller Größe anzeigen**: Durchblättere die Fotos des Stapels in der großen Fotoansicht

#### Manuelle Stapel erstellen {#creating-manual-stacks}

1. Wähle mehrere Fotos aus einer beliebigen Ansicht aus.
2. Öffne das Menü der Auswahlaktionen (Dreipunkt-Menü).
3. Klicke auf **Stapel erstellen**.
4. Die ausgewählten Fotos werden zu einem manuellen Stapel zusammengefasst. In der Zeitleiste bleibt nur das Titelfoto sichtbar.

#### Stapel verwalten {#managing-stacks}

Im Menü der Auswahlaktionen kannst du außerdem:

- **Stapel zusammenführen**: Mehrere Stapel zu einem machen
- **Stapel auflösen**: Entfernt die ausgewählten Fotos aus jedem manuellen Stapel, zu dem sie gehören. Ein Stapel wird automatisch gelöscht, wenn weniger als 2 Fotos übrig bleiben.

<Since version="1.8.0" /> Änderungen an einem Stapel von zwei Tabs oder Geräten im selben Moment laufen nacheinander ab. Bis 1.7.0 konnte ein Foto, das hinzugefügt wurde, während der Stapel zusammengeführt oder gelöscht wurde, in gar keinem Stapel landen. Ein Stapel aus Fotos, die in mehreren manuellen Stapeln sind, führt diese Stapel zusammen. Bis 1.7.0 waren danach manche seiner Fotos in zwei Stapeln.

### Stapel in der Fotoansicht {#stacks-in-the-lightbox}

Wenn du ein Foto ansiehst, das zu einem Stapel gehört:

- Der Bereich **Stapel** in der Seitenleiste zeigt Vorschaubilder der anderen Fotos im Stapel.
- Klicke auf ein Vorschaubild, um zu diesem Foto zu wechseln.
- Klicke auf **Ganzen Stapel ansehen**, um das Stapelfenster zu öffnen.
- Ist ein Foto in mehreren Stapeln, werden sie in aufklappbaren Abschnitten nach Art gruppiert angezeigt.
