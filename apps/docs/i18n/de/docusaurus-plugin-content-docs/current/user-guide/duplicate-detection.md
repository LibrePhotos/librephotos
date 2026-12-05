---
title: "Duplikaterkennung"
description: "Doppelte Fotos in deiner Bibliothek finden und verwalten"
sidebar_position: 15
---

LibrePhotos kann doppelte Fotos in deiner Bibliothek finden. Dafür nutzt es sowohl den genauen Vergleich der Dateien als auch die Ähnlichkeit der Bilder. So gewinnst du Speicherplatz zurück und hältst deine Bibliothek sauber.

## Arten von Duplikaten {#types-of-duplicates}

### Exakte Kopien {#exact-copies}

Fotos, die Byte für Byte gleich sind. Sie werden erkannt, indem die Prüfsummen der Dateien (MD5) verglichen werden. So findet man Dateien, die an mehrere Orte kopiert oder mehr als einmal importiert wurden.

<Since version="1.8.0" /> Zwei exakte Kopien in einem Ordner, die ein Scan im selben Moment verarbeitet hat, konnten zu zwei Fotos derselben Datei werden. Dasselbe Bild erschien dann zweimal. Ein Scan macht jetzt immer ein einziges Foto daraus. Beim Update auf 1.8.0 werden die Fotos, die so ein Scan erzeugt hat, zu einem zusammengeführt. Dabei bleiben die Alben, Tags, Gesichter und die höchste Bewertung jedes Fotos erhalten. Das behaltene Foto behält seine eigene Bildbeschreibung, sein Datum, seinen Standort und seine Bearbeitung. Die Bearbeitung einer weggelassenen Kopie bleibt nur erhalten, wenn das behaltene Foto keine hatte.

### Visuelle Duplikate {#visual-duplicates}

Fotos, die gleich aussehen, sich aber in Auflösung, Qualität, Komprimierung oder kleinen Bearbeitungen unterscheiden können. Sie werden über **Wahrnehmungs-Hashes** erkannt. Das ist ein Verfahren, das einen Fingerabdruck davon erstellt, wie ein Bild aussieht, und nicht seiner rohen Bytes. Zwei Bilder mit ähnlichen Wahrnehmungs-Hashes sehen einander ähnlich, auch wenn die Dateien technisch verschieden sind.

## So funktioniert die Erkennung {#how-detection-works}

### Wahrnehmungs-Hash {#perceptual-hashing}

LibrePhotos berechnet für jedes Bild einen 64-Bit-Wahrnehmungs-Hash (pHash). Dafür nutzt es ein Verfahren auf Basis der diskreten Kosinustransformation (DCT). Dieser Hash erfasst die visuelle Struktur des Bildes. Er ist robust gegen:

- Größenänderung
- kleine Unterschiede bei der Komprimierung
- kleine Farbanpassungen
- Umwandlung des Formats (zum Beispiel JPEG → PNG)

Zwei Bilder gelten als visuell ähnlich, wenn ihr **Hamming-Abstand** (die Anzahl der unterschiedlichen Bits) unter einem Schwellenwert liegt.

:::note Visuelle Duplikate brauchen zuerst einen Wahrnehmungs-Hash
Der Wahrnehmungs-Hash wird beim Scannen eines Fotos aus seiner großen Vorschau berechnet. Visuelle Duplikate werden nur unter Fotos gesucht, die schon einen Hash haben. Fotos, die vor Einführung dieser Funktion erfasst wurden, haben keinen Hash. Ein normaler Scan überspringt Dateien, die schon erfasst sind. Deshalb kann **Duplikate erkennen** bei einer älteren Bibliothek keine visuellen Duplikate melden.

Um die fehlenden Hashes nachzutragen, führe einmal **Erneut scannen** von der [Seite Bibliothek](./library.md#library-actions) aus. Öffne dafür das Auswahlmenü neben **Scannen** und wähle **Erneut scannen**. Dadurch wird jedes Foto noch einmal verarbeitet. Die exakte Erkennung nutzt die MD5-Prüfsumme der Datei und ist davon nicht betroffen.
:::

### Zwei-Durchgänge-Algorithmus {#two-pass-algorithm}

Bei großen Sammlungen nutzt LibrePhotos einen speichersparenden Algorithmus mit zwei Durchgängen:

1. **Durchgang 1**: Die Fotos werden in Paketen verarbeitet (Standard 10.000). Innerhalb jedes Pakets macht eine BK-Baum-Datenstruktur die Suche nach Hamming-Abständen schnell. So lassen sich Duplikate finden.

2. **Durchgang 2**: Ein Vergleich über die Pakete hinweg stellt sicher, dass auch Duplikate gefunden werden, die über verschiedene Pakete verteilt sind.

Dieses Verfahren hält den Speicherbedarf auch bei hunderttausenden Fotos in Grenzen.

## Duplikaterkennung nutzen {#using-duplicate-detection}

### Duplikate finden {#finding-duplicates}

1. Öffne **Organisieren → Doppelte Fotos**: Wähle im Auswahlmenü neben dem Titel der Seite **Fotos** unter **Organisieren** den Eintrag **Duplikate**. Solange Duplikate auf deine Prüfung warten, öffnet die Karte **_N_ duplicates to review** (_N_ Duplikate zu prüfen) unten in der Seitenleiste dieselbe Seite.
2. Öffne das Auswahlmenü **Erkennungsoptionen** und wähle, wonach gesucht werden soll. Tu das *bevor* du die Erkennung startest. Der Knopf zum Erkennen startet sofort mit den Optionen, die gerade eingestellt sind:
   - **Exakte Dateikopien (identischer Inhalt)**: findet Dateien, die Byte für Byte gleich sind
   - **Visuelle Duplikate (ähnliche Bilder)**: findet visuell ähnliche Fotos
   - **Visuelle Empfindlichkeit**: Streng (weniger Treffer, höhere Sicherheit), Normal oder Großzügig (mehr Treffer, kann auch Fehlalarme enthalten). Diese Option erscheint nur, wenn *Visuelle Duplikate* eingeschaltet ist.
   - **Ausstehende Duplikate entfernen**: löscht vorhandene wartende Gruppen, bevor die Erkennung läuft. <Since version="1.8.0" /> Eine Gruppe, die du während des Entfernens auflöst, bleibt aufgelöst. Sie behält ihre Schaltfläche **Rückgängig machen & Fotos wiederherstellen**. Bis 1.7.0 konnte sie zusammen mit den wartenden gelöscht werden.
3. Klicke auf **„Duplikate erkennen“** („Detect duplicates“). Die Erkennung startet sofort mit den Optionen, die du gewählt hast.

Die Erkennungsoptionen werden zwischen den Läufen nicht gespeichert. Stelle sie deshalb jedes Mal neu ein. Die Standardwerte für **Visuelle Empfindlichkeit** und **Ausstehende Duplikate entfernen** kommen aus **Einstellungen → Fotos → Erweitert → Doppelte Fotos**. Dort heißen sie **Wie ähnlich sich zwei Fotos sein müssen** und **Jede Suche mit einer leeren Liste beginnen**. Du kannst sie dort ändern. Die Kästchen *Exakte Dateikopien* und *Visuelle Duplikate* sind immer von Anfang an eingeschaltet.

Die Erkennung läuft als Hintergrundauftrag. Den Fortschritt kannst du im [Auftragssystem](./job-system.md) verfolgen.

### Duplikate prüfen {#reviewing-duplicates}

Sobald die Erkennung fertig ist, erscheinen Duplikate als Gruppen auf der Seite **Organisieren → Doppelte Fotos**:

- Jede Gruppe zeigt Vorschaubilder der doppelten Fotos.
- Abzeichen zeigen die **Art** (exakte Kopie oder visuelles Duplikat) und den **Prüfstatus**.
- **Mögliche Einsparung** zeigt, wie viel Speicher du freigeben würdest, wenn du nur eine Kopie behältst.

#### Ergebnisse filtern {#filtering-results}

Nutze die Filter oben, um die Ergebnisse einzugrenzen:

- **Status**: **Zur Prüfung ausstehend** (Pending review), **Aufgelöst**, **Verworfen** oder **Alle**
- **Typ** (Type): **Exakte Kopien** (Exact Copies) oder **Visuelle Duplikate** (Visual Duplicates)

:::note
Wenn du eine Gruppe verwirfst, werden ihre Fotos gelöst. Damit fällt sie unter die Mindestgröße von zwei Fotos, die die Liste verlangt. Deshalb liefert der Filter **Verworfen** im Moment keine Gruppen, obwohl der Reiter **Verworfen (N)** sie noch zählt.
:::

#### Eine Duplikatgruppe auflösen {#resolving-a-duplicate-group}

Klicke auf eine Duplikatgruppe, um das Prüffenster zu öffnen:

1. Jedes Foto wird mit seiner **Auflösung**, **Dateigröße**, **Kamera**, **Datum** und seinem **Dateipfad** gezeigt.
2. Das Foto mit der höchsten Auflösung ist automatisch als das vorausgewählt, das behalten wird.
3. Der Knopf des vorausgewählten Fotos heißt **„Behalten“** („Keep this“). Jedes andere Foto hat einen Knopf **„Auswählen“** („Select“). Um ein anderes Foto zu behalten, klicke auf seinen Knopf **„Auswählen“**. Dann wird der Knopf dieses Fotos zu **„Behalten“**.
4. Klicke auf **„Ausgewählte behalten, andere in den Papierkorb“** („Keep selected & trash others“). Die anderen Fotos werden in den Papierkorb verschoben.
5. Der Status der Gruppe wird zu **Aufgelöst**.

<Since version="1.7.0" /> Exakte Kopien haben dasselbe Bild. Deshalb können zwei Fotos einer Gruppe denselben Bild-Hash haben. Das Foto, das du auswählst, ist das, das behalten wird. Bis 1.6.0 scheiterte das Behalten einer dieser Kopien mit „Something went wrong on the server“ (Auf dem Server ist ein Fehler aufgetreten). Wenn man eine auswählte, wurden außerdem beide markiert. Für Skripte nimmt `POST /api/duplicates/{id}/resolve/` die ID des Fotos als `keep_photo_id` entgegen. `keep_photo_hash` funktioniert weiterhin und behält das erste der Fotos mit diesem Hash. <Since version="1.8.0" /> Es behält das erste davon, das nicht im Papierkorb liegt. Wird also die visuelle Gruppe nach der exakten Gruppe über den Hash aufgelöst, bleibt die Kopie erhalten, die die exakte Gruppe behalten hat. Nur wenn alle Fotos mit diesem Hash im Papierkorb liegen, antwortet es mit `409` und `kept_photo_in_trash`. Bis 1.7.0 nahm es das erste Foto mit diesem Hash, auch wenn es im Papierkorb lag.

<Since version="1.8.0" /> Ein Foto ist oft in zwei Gruppen: Eine exakte Kopie ist auch in der visuellen Duplikatgruppe desselben Bildes. Eine Gruppe zeigt deshalb nur ihre Fotos, die nicht im Papierkorb liegen. Dazu kommen die Fotos, die ihre eigene Auflösung dorthin verschoben hat. Ein Foto im Papierkorb wird nie vorausgewählt. Ist das Foto, das du behalten willst, inzwischen im Papierkorb (weil das Auflösen der anderen Gruppe es dorthin verschoben hat, vielleicht in einem anderen Tab), antwortet das Auflösen mit „The photo to keep is in the trash. Restore it first, or keep another photo.“ (Das Foto, das du behalten willst, liegt im Papierkorb. Stelle es zuerst wieder her oder behalte ein anderes Foto.) und ändert nichts. Bis 1.7.0 konnte das Auflösen der exakten Gruppe und danach der visuellen Gruppe jede Kopie eines Fotos in den Papierkorb verschieben. Skripte bekommen einen `409` mit dem Code `kept_photo_in_trash`. <Since version="1.8.0" /> Die Anzahl der Fotos einer Gruppe, in der Liste und in der Gruppe selbst, zählt dieselben Fotos, die die Gruppe zeigt. Eine Gruppe mit weniger als zwei davon wird deshalb nicht mehr aufgeführt. Nach einem abgelehnten Auflösen wird die Gruppe neu geladen. So verschwindet das Foto, das in den Papierkorb ging, aus ihr. Bis 1.7.0 zählte die Liste jedes Foto der Gruppe, auch die im Papierkorb.

#### Weitere Aktionen {#other-actions}

- **„Keine Duplikate“** („Not duplicates“): Verwirft die Gruppe, wenn die Fotos gar keine Duplikate sind. Der Status der Gruppe wird zu **Verworfen** und sie erscheint unter dem Filter **Verworfen** mit ihren Fotos. Die Erkennung bietet diese Fotos nicht noch einmal an. Eine Gruppe, die ein neues Foto bekommt (eine weitere Kopie, die später gefunden wird), wird wieder **Ausstehend**. Beim Verwerfen einer aufgelösten Gruppe werden zuerst die Fotos aus dem Papierkorb geholt, die ihre Auflösung dorthin verschoben hat. <Since version="1.7.0" /> Bis 1.6.0 löste das Verwerfen die Fotos von der Gruppe. Eine verworfene Gruppe stand deshalb nirgends, und die nächste Erkennung bot dieselben Fotos wieder an.
- **„Revert & restore photos“** („Rückgängig machen & Fotos wiederherstellen“): Nur für **aufgelöste** Gruppen. Macht die Auflösung rückgängig, stellt die Fotos wieder her, die das Auflösen in den Papierkorb verschoben hat, und setzt die Gruppe wieder auf **Ausstehend**. Ein Foto der Gruppe, das du selbst in den Papierkorb verschoben hast, vor oder nach dem Auflösen, bleibt im Papierkorb. Verworfene Gruppen können nicht zurückgesetzt werden. <Since version="1.7.0" /> Bis 1.6.0 stellte das Zurücksetzen jedes Foto der Gruppe wieder her, das im Papierkorb lag.
- **Gruppe löschen** (Delete group): Entfernt den Eintrag der Duplikatgruppe komplett.

### Massenaktionen {#batch-operations}

Du kannst mehrere Duplikatgruppen über die Kästchen auswählen und gemeinsam löschen.

## Tipps {#tips}

- **Fang mit exakten Kopien an.** Das sind sichere Duplikate, die du bedenkenlos aufräumen kannst.
- **Prüfe visuelle Duplikate sorgfältig.** Ähnlich aussehende Fotos aus einer Serienaufnahme oder aus anderen Blickwinkeln sind vielleicht keine echten Duplikate.
- **Verwende zuerst die strenge Empfindlichkeit.** Streng liefert Treffer mit hoher Sicherheit, die du prüfen kannst. Ein späterer Lauf kann noch neue Gruppen aus Fotos bilden, die nicht getroffen wurden. Die visuelle Erkennung überspringt aber jedes Foto, das schon in einer visuellen Duplikatgruppe ist. Ein großzügigerer Lauf fügt deshalb keine Mitglieder zu Gruppen hinzu, die der strenge Lauf schon gebildet hat. Um diese Fotos neu zu bewerten, leere zuerst ihre Gruppen. Aktiviere dafür **Ausstehende Duplikate entfernen** beim erneuten Lauf. Das löscht nur wartende Gruppen. Aufgelöste Gruppen bleiben, und ihre Fotos bleiben ausgeschlossen. Oder lösche die einzelnen Gruppen.
- Der Parameter **Paketgröße** (batch size) lässt sich in der Erkennungs-API für Systeme mit wenig Speicher anpassen. Kleinere Pakete brauchen weniger RAM, dauern aber länger.
