---
title: "Einen Google-Takeout-Export importieren"
description: "Hole deine Google-Fotos-Bibliothek mit Datum, Orten und Beschreibungen in LibrePhotos"
sidebar_position: 13.5
---

<Since version="1.4.0" /> Bis Version 1.3.0 hat LibrePhotos die JSON-Dateien eines Google-Takeout-Exports übersprungen. Fotos, denen eigene Metadaten fehlten, hatten deshalb am Ende kein Datum, keinen Ort und keine Beschreibung.

[Google Takeout](https://takeout.google.com) exportiert deine Google-Fotos-Bibliothek als ZIP-Dateien. Neben jedes Foto und jedes Video legt es eine kleine JSON-Datei mit dem, was Google Fotos darüber wusste: wann es aufgenommen wurde, wo, und die Beschreibung, die du dort vergeben hast. Vielen exportierten Dateien fehlt davon etwas in ihren eigenen Metadaten. Screenshots und Bilder, die aus anderen Apps gespeichert wurden, hatten es nie, und ein Ort oder ein Datum, die du in Google Fotos geändert hast, steht nur in der JSON-Datei.

LibrePhotos liest diese JSON-Dateien beim Scan. Es ändert deine Fotos nie: Die JSON-Datei ist eine weitere Quelle mit der niedrigsten Priorität, neben den eigenen Metadaten der Datei.

## Einen Export importieren {#importing-an-export}

1. Exportiere **Google Fotos** aus [Google Takeout](https://takeout.google.com) und lade jede ZIP-Datei des Exports herunter.
2. Entpacke sie alle in einen Ordner innerhalb deiner Bibliothek (der Fotoordner deines Benutzers, siehe [Bibliotheksverwaltung](./library.md)), zum Beispiel `Takeout`. Lass jede JSON-Datei neben ihrem Foto liegen: LibrePhotos findet die JSON-Datei über ihren Namen und ihren Ordner.
3. Klicke auf der Seite **Bibliothek** auf **Scannen**.

Du musst vorher kein Werkzeug laufen lassen, das die JSON-Werte in die Dateien kopiert.

## Was gelesen wird {#what-is-read}

| In LibrePhotos | Aus der JSON-Datei | Wann |
| --- | --- | --- |
| Datum und Uhrzeit | `photoTakenTime` | Wenn keiner der eigenen Tags der Datei ein Datum hat. Die Zeit in der JSON-Datei ist in UTC und wird in der Zeitzone der Position des Fotos angezeigt, oder in deiner **Zeitzone**, wenn es keine hat (siehe [Datumsregeln](#the-date-rules)). Sie geht einem Datum im Dateinamen vor. |
| Ort | `geoData`, sonst `geoDataExif` | Wenn die Datei keine GPS-Position hat. Eine Position `0, 0`, die Google für „kein Ort“ schreibt, wird ignoriert. Der Ortsname wird dann wie bei jedem Foto nachgeschlagen. |
| Höhe | die Höhe derselben Position | Zusammen mit dem Ort aus der JSON-Datei. |
| Bildbeschreibung | `description` | Wenn die Datei keine eigene Beschreibung hat (XMP, IPTC und EXIF kommen zuerst). Sie wird zur Bildbeschreibung wie eine Beschreibung in der Datei, siehe [Wie ein erneuter Scan mit deinen Änderungen umgeht](./exif-data.md#how-a-rescan-treats-your-edits). |

Ein Ort oder eine Bildbeschreibung, die du in LibrePhotos festlegst, bleibt erhalten, wie bei jedem Foto. Alben, Personen, Favoriten und die anderen Felder der JSON-Datei werden nicht gelesen. Eine JSON-Datei, die größer als 512 KB ist, oder eine, die kein gültiges JSON ist, wird mit einer Warnung in den Protokollen übersprungen, und der Scan läuft weiter. Eine JSON-Datei ohne `photoTakenTime`, etwa die `metadata.json` eines Albums, ist nicht die JSON-Datei eines Fotos und wird ignoriert.

## Wie die JSON-Datei gefunden wird {#how-the-json-is-found}

Google benennt die JSON-Datei nach der Datei, und LibrePhotos folgt dieser Benennung:

- `IMG_1234.jpg.json`, oder `IMG_1234.jpg.supplemental-metadata.json` in neueren Exporten;
- bei einem langen Dateinamen wird der Name vor `.json` auf 46 Zeichen gekürzt, zum Beispiel `IMG_20180214_171835513.jpg.supplemental-metada.json` oder `PXL_20230715_181512345.PORTRAIT.ORIGINAL-01.jp.json`;
- bei einer zweiten Datei mit demselben Namen, `IMG_1234(1).jpg`, rutscht die Nummer ans Ende: `IMG_1234.jpg(1).json`;
- eine bearbeitete Kopie, `IMG_1234-edited.jpg`, benutzt die JSON-Datei des Originals, `IMG_1234.jpg.json`.

Eine Datei, deren JSON-Datei sich nicht von der einer anderen Datei unterscheiden lässt (zwei lange Namen, die Google auf denselben Text gekürzt hat), bekommt keine, damit kein Foto das Datum eines anderen übernimmt.

## Die JSON-Datei später ändern {#changing-the-json-later}

Ein Scan liest ein Foto noch einmal, wenn seine JSON-Datei nach dem letzten Scan geändert oder hinzugefügt wurde (nach ihrer Änderungszeit), wie bei einer XMP-Sidecar-Datei. Beim Entpacken bleiben die Zeiten erhalten, die die Dateien im Export hatten. Eine JSON-Datei, die später entpackt wird, kann also älter aussehen als dieser Scan. Um jede JSON-Datei noch einmal zu lesen, nutze **Erneut scannen** (der Pfeil neben **Scannen**). Die JSON-Dateien sind keine Fotos: Sie erscheinen nicht in deiner Bibliothek und zählen nicht als Fehler.

## Die Datumsregeln {#the-date-rules}

Das Datum aus der JSON-Datei lesen zwei [Datumsregeln](./settings/date-rules.md#the-different-rule-types), direkt vor der Regel für den Dateinamen:

- „Google Takeout JSON capture time in UTC + figure out timezone using GPS coordinates“ (ID 20) (Aufnahmezeit aus der Google-Takeout-JSON-Datei in UTC, Zeitzone anhand der GPS-Koordinaten ermitteln);
- „Google Takeout JSON capture time in user default timezone (can't find out actual timezone)“ (ID 21) (Aufnahmezeit aus der Google-Takeout-JSON-Datei in der Standard-Zeitzone des Benutzers, die tatsächliche Zeitzone lässt sich nicht ermitteln).

Neue Konten haben sie. Nach dem Update bekommt sie auch ein Konto, dessen Regelliste noch die Standardliste seiner LibrePhotos-Version ist. Eine Liste, die du geändert hast (Regeln hinzugefügt, entfernt oder verschoben), bleibt so, wie du sie festgelegt hast: Füge die beiden Regeln mit **Regel hinzufügen** hinzu oder nutze **Auf Standard zurücksetzen**. Für Fotos, die du vorher gescannt hast, nutze [Datumsregeln auf vorhandene Fotos anwenden](./settings/date-rules.md#applying-the-rules) für die Datumsangaben oder **Erneut scannen** für Datumsangaben, Orte und Bildbeschreibungen.
