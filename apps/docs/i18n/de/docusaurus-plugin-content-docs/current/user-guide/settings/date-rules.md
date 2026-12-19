---
title: "Datumsregeln verwenden"
description: "So verwendest du die Datumsregeln"
sidebar_position: 1
---

## Hintergrundinformationen {#background-information}

### Wozu die Datumsregeln da sind {#goal-of-the-date-rules}

Die meisten Bilder haben Metadaten für Datumsangaben, aber sie sind auf mehrere Stellen verteilt, und bei etwa 10-20% der „echten“ Fotos sind die Metadaten unvollständig. Mit dem einstellbaren Datums- und Zeit-Parser können wir diese Datumsangaben holen und so anzeigen, wie der Benutzer es möchte.

### Wie funktioniert das? {#how-does-it-work}

Die Logik, mit der die Ortszeit ermittelt wird, ist eine Liste von Regeln. Sie werden eine nach der anderen angewendet, bis eine Regel Datum und Uhrzeit ermitteln kann (oder bis alle Regeln erfolglos versucht wurden).

Kann eine Regel die Zeit nicht holen (zum Beispiel weil der Wert des EXIF-Tags nicht vorhanden ist oder der Pfad nicht zur Regel passt), gilt diese Regel als nicht anwendbar.

<Since version="1.8.0" /> Eine Zahl in einem Dateinamen, die kein Datum ist (`IMG_11319041.jpg` wäre Monat 90), macht eine Dateinamenregel unanwendbar, ohne dass etwas im Protokoll steht. Eine eigene Regel, deren regulärer Ausdruck kein brauchbares Jahr, keinen Monat und Tag oder Teile liefert, die keine Zahlen sind, protokolliert eine Warnung. Bis 1.7.0 protokollierten beide einen Fehler und speicherten einen Fehlerbericht.

### Datumsangaben, die du von Hand festlegst {#dates-you-set-by-hand}

Ein Datum, das du von Hand im Infobereich eines Fotos festlegst oder für viele Fotos auf einmal mit
[Datum und Uhrzeit ändern…](../photo-details.md#changing-the-date-of-many-photos), ist keine Regel: Es gewinnt immer gegen jede Regel der Liste, bei jedem Scan und jedem erneuten Scan, egal wie du deine Regeln ordnest oder bearbeitest. Der Infobereich sagt **Von dir festgelegt** unter so einem Datum. Um das Foto wieder den Regeln zu überlassen, öffne es, bearbeite sein Datum und klicke auf **Zeitstempel entfernen**. Dann entscheiden wieder die Regeln über sein Datum, das Foto behält also ein Datum, das aus seiner Datei gelesen wird, wenn es eins hat. <Since version="1.4.0" /> Bis Version 1.3.0 galt ein von Hand festgelegtes Datum nur über eine Regel namens *Vom Benutzer festgelegter Zeitstempel*. Es hielt nicht mehr, sobald diese Regel gelöscht oder unter eine andere verschoben wurde. Diese Regel ist nach dem Update aus jeder gespeicherten Liste verschwunden.

### Fotos ohne Datum {#photos-without-a-date}

<Since version="1.9.0" /> Bei einem Scan oder einem Screenshot steht oft nirgends, wann er entstanden ist. Die letzte Standardregel, "File modified time in user default timezone" (Änderungszeit der Datei in der Standardzeitzone des Benutzers, ID 7), datiert ihn dann nach dem Zeitpunkt, an dem seine Datei zuletzt geändert wurde, in deiner Zeitzone. So erscheint er an einem wahrscheinlichen Tag in der Zeitleiste statt unter **Ohne Zeitstempel**. Jedes bessere Datum gewinnt gegen sie: ein Datum in der Datei oder in ihrem Namen und ein Datum, das du festlegst.

- Der Tag bleibt, wenn LibrePhotos oder ein anderes Programm später in die Datei schreibt: Ein erneuter Scan und das erneute Anwenden der Regeln behalten die frühere der beiden Zeiten.
- Ein Foto, das du im Browser hochlädst, wird nach der Zeit datiert, die dein Computer für die Datei hat, nicht nach der Zeit des Uploads, solange eine Regel in deiner Liste die Zeit der Datei liest.
- Konten, die 1.8.0 oder älter angelegt hat, behalten ihre Liste. Um die Regel dort zu bekommen, klicke auf **Regel hinzufügen** und wähle sie, oder auf **Auf Standard zurücksetzen**, und [wende die Regeln an](#applying-the-rules).
- Willst du solche Fotos ohne Datum behalten, lösche die Regel aus deiner Liste.

### Die Zeitzone herausfinden {#figuring-out-the-timezone}

Manche Datenquellen liefern uns sehr reiche Informationen, zum Beispiel Zeitstempel + Zeitzone, andere erlauben nur die Ortszeit (ohne den echten Zeitstempel zu kennen).

Aus historischen Gründen wird erwartet, dass es einen Zeitstempel und eine Zeitzone gibt.

In manchen Fällen ist bekannt, dass die Ortszeit, die die Regel holen würde, nicht in der gewünschten Zeitzone liegt. Zum Beispiel wird das Datums-Tag QuickTime:CreateDate von Videos laut Standard in UTC geschrieben und nicht als Ortszeit. Für solche Fälle kann jede Regel optional die Einstellung "transform_tz" auf "1" haben. Dann soll diese Regel auch die Einstellungen "source_tz" und "report_tz" angeben. "source_tz" beschreibt die Zeitzone, die die Regel erhält, und "report_tz" beschreibt die Zeitzone des Ortes, an dem das Foto oder Video aufgenommen wurde. "source_tz" und "report_tz" sollen beide einer der folgenden Werte sein:

- "utc" - die Zeitzone UTC
- "gps_timezonefinder" - die Zeitzone des GPS-Standorts, der zum Foto oder Video gehört. <Since version="1.7.0" /> Es ist die Zeitzone des nächsten Ortes in der Offline-Geolocation-Datenbank von ExifTool (Orte mit 2.000 Einwohnern oder mehr) innerhalb von 200 km um die Position. Weiter von jedem Ort entfernt, wie auf offener See oder nahe den Polen, ist es die nautische Zeitzone des Längengrads (`Etc/GMT+3` mitten im Atlantik, eine Stunde pro 15 Grad). Der Name bleibt für bestehende Regeln: Bis 1.6.0 schlug die Bibliothek timezonefinder die Position in den Grenzen der Zeitzonen nach. Beide können sich unterscheiden: wo ein Ort einer anderen Zone näher liegt als jeder Ort der eigenen Zone der Position (Little Diomede in Alaska bekommt die Zone Russlands), auf See innerhalb von 200 km von einem Ort (die Zone der Küste mit ihrer Sommerzeit statt der nautischen Zone, zum Beispiel in der Floridastraße oder im Ärmelkanal), mehr als 200 km von jedem Ort entfernt (das Innere von Grönland, das Outback von Australien und die Linieninseln bekommen die nautische Zone) und am Südpol.
- "user_default" - die **Zeitzone** in deinen Benutzereinstellungen. Mehrere der eingebauten Regeln verlassen sich darauf, darunter "Video creation datetime in user default timezone" (Erstellungszeit des Videos in der Standardzeitzone des Benutzers)
- "server_local" - die lokale Zeitzone des Rechners, auf dem LibrePhotos läuft (in Docker ist das normalerweise UTC, solange du für den Container kein `TZ` setzt)
- "name:&lt;timezone_name&gt;" - die Zeitzone mit dem Namen &lt;timezone_name&gt;, z. B. "name:Europe/Berlin"

<Since version="1.9.0" /> Die Windows-App konnte bis 1.8.0 die Zeitzonen in einem Unterordner nicht laden (`America/Argentina/Cordoba`, `America/Indiana/Knox`, `America/Kentucky/Louisville`, `America/North_Dakota/Center`). Ein Foto, das in einer davon datiert wird, über seine GPS-Position, deine Standardzeitzone oder eine Regel, die die Zone nennt, wurde deshalb mit "No time zone found with key ..." nicht importiert. Die Datei bekommt kein Datum in einer anderen Zone; nach dem Update liest der nächste Scan sie erneut und datiert sie in ihrer eigenen Zone.

Die vordefinierten Regeln verwenden "utc" für "source_tz" und "gps_timezonefinder" oder "user_default" für "report_tz". <Since version="1.5.0" /> Eine Regel, die du selbst schreibst (siehe [Eigene Regeln schreiben](#writing-your-own-rules)), kann auch in eine Zeitzone umrechnen, die du wählst. "server_local" funktioniert nur in einer Regelliste, die über die API gespeichert wurde (die `datetime_rules` deines Benutzers). Bis 1.4.0 konnte die Einstellungsseite eine Regel überhaupt nicht ändern.

Kann "source_tz" oder "report_tz" nicht ermittelt werden, gilt die Regel als nicht anwendbar.

### Videos {#videos}

Videos halten ihr Datum in anderen Tags als Fotos, und die Standardregeln lesen drei davon:

- **Handy-Videos** (iPhone, viele Android-Handys) nennen in `QuickTime:CreationDate` die Ortszeit, zu der sie aufgenommen wurden, mit ihrem UTC-Versatz. Die Regel "Local time from the video's QuickTime:CreationDate tag (phones)" (Ortszeit aus dem Tag QuickTime:CreationDate des Videos (Handys)) verwendet diese Zeit, wie sie ist, es muss also keine Zeitzone geraten werden. Sie steht über den Regeln, die das UTC-Tag `QuickTime:CreateDate` umrechnen.
- **Andere MP4- und MOV-Dateien** haben nur das UTC-Tag `QuickTime:CreateDate`. Es wird mit der Zeitzone der Position des Videos umgerechnet, oder, wenn es keine hat, mit deiner Standardzeitzone.
- **MKV- und WebM-Dateien** haben ein UTC-Tag `Matroska:DateTimeOriginal`, das von den beiden Regeln "MKV/WebM creation date" (Erstellungsdatum von MKV/WebM) auf dieselbe Weise umgerechnet wird.

<Since version="1.4.0" /> Nach dem Update bekommen Konten, deren Regeln noch sowohl "Get Video creation tag in UTC + figure out timezone using GPS coordinates" (Erstellungs-Tag des Videos in UTC + Zeitzone anhand der GPS-Koordinaten bestimmen; ID 2) als auch "Video creation datetime in user default timezone" (ID 4) enthalten, die drei neuen Regeln (IDs 17, 18 und 19) daneben. Eine Liste ohne eine dieser beiden Regeln bleibt, wie du sie eingestellt hast, und **Auf Standard zurücksetzen** fügt sie hinzu. Videos, die schon in deiner Bibliothek sind, bekommen die neuen Datumsangaben mit [Datumsregeln auf vorhandene Fotos anwenden](#applying-the-rules) oder mit **Erneut scannen**.

### Was gespeichert wird und warum Zeiten nicht für dich umgerechnet werden {#what-gets-stored-and-why-times-are-not-converted-for-you}

Sobald eine Regel erfolgreich ist, speichert LibrePhotos die **Ortszeit, die die Kamera aufgezeichnet hat**: die Zeit, die du beim Aufnehmen an der Kamera hättest ablesen können.

Das ist Absicht. Ein Foto, das um 14:00 Uhr in Tokio aufgenommen wurde, und eines, das um 14:00 Uhr in Berlin aufgenommen wurde, werden beide mit 14:00 Uhr angezeigt, weil das die Zeit ist, zu der jedes tatsächlich aufgenommen wurde. LibrePhotos rechnet deine Bibliothek **nicht** in die Zeitzone um, in der du gerade stöberst. Täte es das, würde sich jedes Foto verschieben, sobald du reist, und Fotos aus einem Urlaub im Ausland würden nicht mehr zu dem Tag passen, an den du dich erinnerst.

<Since version="1.5.0" /> Neben der Ortszeit speichert LibrePhotos ihren UTC-Versatz, wenn die Regel, die sie gelesen hat, einen kennt: der Versatz, der nach der Zeit steht (`2024:04:03 03:00:00-07:00`), sonst das Versatz-Tag, das zum Datums-Tag gehört (`EXIF:OffsetTimeOriginal` für `EXIF:DateTimeOriginal` und `XMP:DateCreated`, `EXIF:OffsetTime` für `EXIF:ModifyDate`), oder bei einer Regel, die eine UTC-Zeit umrechnet, der Versatz der Zeitzone, in die sie umgerechnet hat, an diesem Tag. Der Infobereich zeigt ihn nach der Zeit, zum Beispiel „Sonntag, 23:30 (UTC-07:00)“. Ein Datum, das aus einem Dateinamen gelesen wurde, und ein Datum, das du von Hand festgelegt hast, haben keinen Versatz. Fotos, die schon in deiner Bibliothek sind, bekommen ihn mit [Datumsregeln auf vorhandene Fotos anwenden](#applying-the-rules) oder mit **Erneut scannen**.

:::note
Intern wird die Ortszeit vor dem Speichern als UTC gekennzeichnet. Das ist ein internes Speicherdetail und keine Aussage, dass das Foto in UTC aufgenommen wurde. Es hält die Uhrzeit, wie die Uhr sie zeigte, für jeden Betrachter stabil. Wenn du die Datenbank direkt abfragst, lies die Zeitstempel so, wie sie sind, und rechne sie nicht um.
:::

### Die verschiedenen Regeltypen {#the-different-rule-types}

Zurzeit werden diese Regeltypen unterstützt:

- "exif" - Die Ortszeit wird mit dem EXIF-Tag params["exif_tag"] genommen, wie ExifTool es liefert.
  Eine XMP-Sidecar-Datei neben dem Foto gewinnt gegen die Datei (siehe
  [Welche Sidecar-Dateien gelesen werden](../exif-data.md#which-sidecars-are-read)). Bei `EXIF:DateTimeOriginal` und
  `Composite:GPSDateTime` wird die Sidecar-Datei auch unter ihrem XMP-Namen gelesen (`exif:DateTimeOriginal`,
  `exif:GPSTimeStamp`). Jedes andere EXIF-Tag in einer Regel wird in der Sidecar-Datei nicht nachgeschlagen. Um
  eine Eigenschaft zu verwenden, die nur eine Sidecar-Datei enthält, nenne also direkt ihr XMP-Tag (zum Beispiel `XMP:<tag>`).
  `XMP:DateCreated`, wohin LibrePhotos die Datumsangaben schreibt, die du festlegst, wenn
  [Änderungen in Dateien schreiben](./index.md#metadata-options) an ist, ist die erste Regel der Standardliste. Konten, die vor 1.1.0 erstellt wurden, haben diese Regel nicht, außer
  sie fügen sie mit **Regel hinzufügen** oder **Auf Standard zurücksetzen** hinzu.
  <Since version="1.5.0" /> Diese Datums-Tags enthalten Ortszeit: `XMP:DateCreated`,
  `EXIF:DateTimeOriginal`, `EXIF:ModifyDate` und `QuickTime:CreationDate`. Manche Apps schreiben
  sie trotzdem in UTC, mit einem angehängten `Z` (`2025:06:02 06:30:00Z`). So ein Wert wird in Ortszeit umgerechnet,
  mit dem Versatz-Tag des Datums (siehe oben), sonst mit der Zeitzone der Position des Fotos, sonst mit deiner
  Standardzeitzone. Bis 1.4.0 wurde das `Z` ignoriert, sodass so ein Foto um seinen UTC-Versatz falsch lag
  und an einem anderen Tag landen konnte. [Wende die Regeln noch einmal an](#applying-the-rules), um die Fotos zu korrigieren, die schon
  in deiner Bibliothek sind. Eine Regel mit "transform_tz" sagt selbst, in welcher Zone ihr Tag ist, und
  wird dadurch nicht verändert.
- "path" - Die Zeit wird aus dem Dateinamen genommen, mit einem regulären Ausdruck. Ist
  "path_part" auf "full_path" gesetzt, wird statt des Dateinamens der ganze Pfad durchsucht.
  <Since version="1.5.0" /> Eine Regel, die du selbst schreibst, nennt mit einem
  "date_pattern" wie `YYYY-MM-DD HH.mm.ss`, wo das Datum steht (siehe [Eigene Regeln schreiben](#writing-your-own-rules)).
  Eine ältere Regel, die über die API mit einem eigenen regulären Ausdruck ("custom_regexp") gespeichert wurde, funktioniert
  weiter, aber eine neue oder geänderte Regel kann keinen mehr setzen.
- "filesystem" - Die Zeit wird aus einer Dateieigenschaft genommen. params["file_property"] muss "mtime"
  (Änderungszeit der Datei) oder "ctime" (Erstellungszeit der Datei) sein. Da das UNIX-Zeitstempel ohne
  Zeitzone sind, werden sie immer mit UTC in Ortszeit umgerechnet.
- "takeout_json" - die Aufnahmezeit im Google-Takeout-JSON neben der Datei
  (`photoTakenTime`). Sie ist ein UTC-Zeitstempel, deshalb rechnen die vordefinierten Regeln sie in die Zeitzone
  der Position des Fotos um (ID 20) oder in deine Standardzeitzone (ID 21). Sie stehen direkt vor der Regel für den Dateinamen.
  Siehe [Einen Google-Takeout-Export importieren](../google-takeout.md). <Since version="1.4.0" />
  Nach dem Update bekommt ein Konto, dessen Regelliste noch eine Standardliste ist (nur Standardregeln, in der
  Standardreihenfolge), beide Regeln vor der Regel für den Dateinamen. Eine Liste, die du geändert hast, bleibt, wie sie ist.
- "user_defined" - die alte Regel *Vom Benutzer festgelegter Zeitstempel*. Sie passt auf nichts mehr, denn ein
  von Hand festgelegtes Datum gewinnt immer (siehe oben), und die Einstellungsseite bietet sie nicht mehr an.

## So verwendest du sie {#how-to-use-it}

### Optionale Regeln hinzufügen {#adding-optional-rules}

Um eine neue Regel hinzuzufügen, gehe in die Einstellungen und dort zu den Regeln für das Lesen von Datum und Uhrzeit. Klicke auf die Schaltfläche **Regel hinzufügen**. Jetzt kannst du optionale Regeln hinzufügen, zum Beispiel die Erstellungszeit der Datei zu verwenden.

Um eine Regel wieder zu entfernen, klicke auf das X (**Regel löschen**) am rechten Ende ihrer Zeile. Die Schaltfläche **Auf Standard zurücksetzen** neben **Regel hinzufügen** stellt die Liste auf die Regeln zurück, die LibrePhotos mitbringt. Sie ist ausgegraut, solange deine Liste schon den Standardregeln in ihrer Standardreihenfolge entspricht.

### Eigene Regeln schreiben {#writing-your-own-rules}

<Since version="1.5.0" /> Wenn keine vordefinierte Regel die Datumsangaben deiner Dateien liest, schreibe deine eigene. Klicke auf
**Neue Regel** neben **Regel hinzufügen**, oder auf **Duplizieren und bearbeiten** (das Kopiersymbol) bei einer vordefinierten Regel,
um von ihr auszugehen. Eine Regel, die du geschrieben hast, hat stattdessen einen Stift **Regel bearbeiten**. Die vordefinierten Regeln bleiben,
wie sie sind. Im Formular:

- **Datum lesen aus**: ein **Metadaten-Tag**, der **Dateiname** oder die **Dateizeit**.
- **Tag**: eines der Datums-Tags, die LibrePhotos lesen kann, zum Beispiel `EXIF:CreateDate`,
  `QuickTime:MediaCreateDate` oder `Composite:SubSecDateTimeOriginal`. Tags, die die Zeit meist
  in UTC enthalten, sagen das. Andere Tags kann man nicht wählen: Ein Tag-Name, den ExifTool nicht kennt, liest nichts, und eine
  Regel dafür würde nie greifen.
- **Wo das Datum steht** (Dateiname): irgendwo im Namen, ein WhatsApp-Name oder **Eigenes Muster**,
  geschrieben mit `YYYY` (Jahr), `MM` (Monat), `DD` (Tag), `HH` (Stunde), `mm` (Minute), `ss` (Sekunde) und
  `?` (ein beliebiges Zeichen). Jedes andere Zeichen steht für sich selbst. Für Dateien mit dem Namen
  `2023-01-01 12.00.00 (2).jpg` ist das `YYYY-MM-DD HH.mm.ss`, und `DD.MM.YYYY` liest ein Datum mit dem Tag zuerst.
  Jahr, Monat und Tag sind Pflicht. **An einem Dateinamen ausprobieren** zeigt das Datum, das das Muster
  liest. **Den vollständigen Pfad prüfen, nicht nur den Dateinamen** durchsucht auch die Ordner, zum Beispiel `YYYY/MM/DD`.
- **Zeitzone**: **Wie aufgezeichnet** behält die Zeit als die Ortszeit, die sie ist. **In UTC aufgezeichnet** rechnet
  sie in die Zeitzone am Ort des Fotos um, in deine Standardzeitzone oder in eine, die du wählst.
- **Nur wenn…**: Die Regel wird nur angewendet, wenn der Ordnerpfad, der Dateiname oder ein Tag (zum Beispiel das Kameramodell)
  einen Text enthält.
- **Name**: wird aus deinen Wahlen ausgefüllt, bis du einen eigenen schreibst.

**Regel speichern** prüft die Regel zuerst mit dem Server und zeigt alles, was er ablehnt, neben dem Feld an. Die Regel wird dann
am Ende der Liste hinzugefügt. Wie jede Änderung an der Liste wird sie gespeichert, sobald du
**Änderungen speichern?** bestätigst, und Fotos, die schon in deiner Bibliothek sind, bekommen ihre Datumsangaben mit
[Datumsregeln auf vorhandene Fotos anwenden](#applying-the-rules).

### Sehen, warum ein Foto sein Datum hat {#seeing-why-a-photo-has-its-date}

<Since version="1.5.0" /> Öffne ein Foto von dir und klicke unter seinem Datum im
Infobereich auf **Warum dieses Datum?**. Es listet jede gespeicherte Regel der Reihe nach auf, mit dem, was sie aus diesem Foto liest (ein Datum,
**Trifft nicht zu** oder warum sie nicht laufen kann), und markiert mit
**Verwendet** diejenige, aus der ein Scan das Datum nimmt. Es sagt auch, wenn das Foto jetzt ein anderes Datum zeigt, was das Anwenden der Regeln oder ein erneuter Scan
ändern würde, und wenn das Datum von Hand festgelegt wurde, was gegen jede Regel gewinnt. Nichts wird geändert.
Speichere die Regeln zuerst, um eine Änderung zu testen.

### Die Reihenfolge ändern {#changing-the-order}

Die obersten Regeln werden zuerst angewendet und die untersten zuletzt. Um die Reihenfolge zu ändern, ziehe die Regeln mit der Maus an eine andere Stelle. Regeln hinzufügen, löschen, umordnen und zurücksetzen wirkt erst, wenn du deine Einstellungen speicherst: LibrePhotos fragt dich mit **Änderungen speichern?**, und du bestätigst mit einem Klick auf **Aktualisieren**.

### Die Regeln anwenden {#applying-the-rules}

Die Datumsregeln werden bei jedem Scan angewendet, Fotos, die nach einer Änderung gescannt werden, verwenden also die neuen Regeln. <Since version="1.4.0" /> Um sie auf die Fotos anzuwenden, die schon in deiner Bibliothek sind, verwende **Datumsregeln auf vorhandene Fotos anwenden**.

- Direkt nachdem du geänderte Regeln gespeichert hast, zeigt die Karte der Datumsregeln **Deine Datumsregeln haben sich geändert** mit einer Schaltfläche **Auf vorhandene Fotos anwenden**.
- Öffne jederzeit die Seite **Bibliothek** (wähle im Kontomenü oben rechts **Bibliothek**, oder drücke Ctrl+K und suche nach „Bibliothek“) und klicke im Bereich **Datumsangaben** auf **Anwenden**.

Beide starten denselben Hintergrundjob, **Datumsregeln anwenden**. Er liest mit deinen aktuellen Regeln das Datum jedes Fotos noch einmal und verschiebt jedes Foto, dessen Datum sich geändert hat, auf seinen neuen Tag. Mehr tut er nicht: Es werden keine Vorschaubilder, Gesichter oder anderen Metadaten neu erstellt, und nichts wird in deine Dateien geschrieben. Ein Datum, das du von Hand festgelegt hast, wird nie geändert. Wenn er fertig ist, sagt eine Meldung, wie viele Fotos auf einen anderen Tag gewandert sind und wie viele das Datum behalten, das du von Hand festgelegt hast. Die Jobliste zeigt die Fotos, deren Datum nicht gelesen werden konnte. Ereignisalben werden dadurch nicht neu aufgebaut: Klicke danach auf der Seite Bibliothek unter **Ereignisalben erstellen** auf **Erstellen**, damit deine Ereignisse den neuen Datumsangaben folgen.

Bis Version 1.3.0 ging das nur mit einem vollständigen **Erneut scannen**: Klicke im Bereich **Bibliothek scannen** auf den Pfeil neben der Schaltfläche **Scannen** und wähle **Erneut scannen** (oder **Alle Fotos erneut scannen** in der Befehlspalette). Das funktioniert weiterhin, verarbeitet aber jede Datei neu, was viel länger dauert. Ein einfacher Scan (**Scannen**) wendet geänderte Regeln nicht auf Fotos an, die er schon gesehen hat: Er schaut nur auf Dateien, die seit dem letzten Scan neu oder geändert sind.

### Fehlersuche {#troubleshooting}

**Jedes Foto liegt um dieselbe Zahl von Stunden daneben.**

Wenn deine ganze Bibliothek um einen gleichbleibenden Betrag verschoben ist, und dieser Betrag zufällig deinem eigenen UTC-Versatz entspricht, hilft keine Datumsregel, denn an den Regeln liegt es nicht. Das war ein Anzeigefehler: Die Zeiten waren richtig gespeichert, aber die Weboberfläche rechnete sie in die Zeitzone des Browsers um, in dem du gerade geschaut hast. Jemand bei UTC+3 sah also jedes Foto drei Stunden zu spät. In aktuellen Versionen ist das behoben. Aktualisiere und lade die Seite neu, dann werden die gespeicherten Zeiten so angezeigt, wie sie immer waren. Ein erneuter Scan ist nicht nötig.

**Eine Änderung an einer Regel hatte überhaupt keine Wirkung.**

Prüfe, dass du die Regeln auf die Fotos, die schon in deiner Bibliothek sind, mit **Datumsregeln auf vorhandene Fotos anwenden** oder **Erneut scannen** angewendet hast und nicht mit einem normalen Scan (siehe oben). Prüfe auch, dass die Regel, die gewinnen soll, über der steht, die gerade passt: Die erste Regel, die eine Zeit liefern kann, ist die, die verwendet wird. Eine Regel, die ein EXIF-Tag nennt, das deine Dateien nicht haben, wird stillschweigend übersprungen. Es lohnt sich also zu prüfen, ob das Tag in deinen Fotos wirklich vorkommt: **Warum dieses Datum?** zeigt bei einem von ihnen, was jede Regel liest.

**Ein bestimmtes Foto ignoriert jede Regel.**

Wenn du das Datum dieses Fotos einmal von Hand korrigiert hast, hat LibrePhotos sich das gemerkt, und ein von Hand festgelegtes Datum gewinnt gegen jede Regel (der Infobereich zeigt **Von dir festgelegt** darunter). Um das Foto wieder den Regeln zu überlassen, öffne es, bearbeite sein Datum und klicke auf **Zeitstempel entfernen**.
