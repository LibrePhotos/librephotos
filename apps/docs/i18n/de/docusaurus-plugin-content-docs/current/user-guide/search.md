---
title: "Suche"
description: "Finde deine Fotos mit der Schnellsuche, der semantischen Suche und der Textsuche"
sidebar_position: 3
---

LibrePhotos bietet mehrere Wege, um deine Fotobibliothek zu durchsuchen. Sie reichen von der schnellen Navigation per Tastatur bis zur KI-gestützten semantischen Suche.

## Das Suchfeld {#the-search-field}

<Since version="1.9.0" /> Klicke oben auf einer beliebigen Seite in das Suchfeld (**Fotos, Personen und Orte suchen**. Auf dem Handy steht dort nur **Suche**) und tippe los. Unter dem Feld öffnet sich eine Liste. Auf dem Handy ist sie so breit wie der Bildschirm. Bis 1.8.0 öffnete ein Klick stattdessen die [Schnellsuche](#spotlight-search-cmdk).

- **Ist das Feld leer**, zeigt die Liste deine letzten Suchen und Vorschläge aus deiner Bibliothek.
- **Während du tippst**, zeigt sie die passenden Personen, Orte, Dinge und Alben. Ganz oben steht die Suche nach deinen Wörtern.

Drücke **Enter**, um nach den Wörtern zu suchen, oder wähle einen Vorschlag, um seine Seite zu öffnen. Mit den Pfeiltasten bewegst du dich durch die Liste, mit **Esc** schließt du sie.

Ein Klick neben die Liste wirft nie weg, was du getippt hast. Die Wörter bleiben im Feld, bis du sie mit dem Kreuz löschst oder einen Vorschlag wählst. Nach einer Suche zeigt das Feld ihre Wörter, auch wenn du mit der Zurück-Schaltfläche des Browsers zu ihr zurückkehrst.

Deine letzten fünf Suchen merkt sich dieser Browser, für jeden Benutzer getrennt. **Leeren** neben der Überschrift entfernt sie.

Mit dem Filter-Symbol rechts im Feld findest du Fotos ganz ohne Wörter, siehe [Suchfilter](#search-filters).

## Schnellsuche (Cmd+K) {#spotlight-search-cmdk}

Die Schnellsuche ist eine leistungsstarke Befehlspalette. Sie gibt dir sofort Zugriff auf Suche, Navigation und Aktionen. Alles geht über die Tastatur.

### Die Schnellsuche öffnen {#opening-the-spotlight}

Drücke eine dieser Tastenkombinationen, um die Schnellsuche zu öffnen:

| Tastenkombination | Plattform |
|----------|----------|
| `Ctrl + K` | Windows / Linux |
| `Cmd + K` | macOS |
| `Ctrl + P` | Windows / Linux |
| `Cmd + P` | macOS |
| `/` | Jede Plattform |

:::note
`Ctrl + P` / `Cmd + P` öffnet die Schnellsuche und nicht den Druckdialog des Browsers. Willst du die Seite drucken, nutze das Menü des Browsers.
:::

<Since version="1.9.0" /> Schließt du die Schnellsuche, bleibt dein Text erhalten und steht beim nächsten Mal noch da. Wählst du etwas aus, wird er gelöscht.

### Was du tun kannst {#what-you-can-do}

Die Schnellsuche bietet drei Arten von Aktionen:

#### Suche {#search}

Fang an zu tippen, um deine ganze Bibliothek zu durchsuchen:

- **Personen**: Suche nach dem Namen einer Person
- **Orte**: Suche nach einem Ortsnamen
- **Dinge**: Suche nach erkannten Objekten oder Motivarten
- **Benutzeralben**: Suche nach deinen Albumnamen
- **Freier Text**: Suche nach Bildbeschreibungen und Metadaten

Wähle *Nach „[dein Suchbegriff]“ suchen*, um eine vollständige Suche zu starten und alle passenden Ergebnisse zu sehen.

#### Navigation {#navigation}

Springe schnell zu jeder Seite in LibrePhotos:

- Fotos, Alben, Meine Alben, Personen, Orte, Dinge, Tags, Ereignisse, Ordner
- Erinnerungen, Favoriten, Ausgeblendet, Archiv, Videos, Screenshots, Dokumente, Papierkorb, Kürzlich hinzugefügt, Fotos ohne Zeitstempel, Fotos ohne Ort, Fotos, die in keinem Album sind
- <Since version="1.4.0" /> Fotos filtern: die Suchseite mit [Filtern](#search-filters) und ohne Wörter
- Teilen, Personen benennen (die Seite Gesichter), Statistiken und ihre Unterseiten Ortsbaum, Wortwolken, Zeitleiste, Sozialer Graph und Ähnliche Gesichter
- Einstellungen, Profil, Bibliothek, Administration

Einstellungen und Profil haben außerdem Stichwort-Abkürzungen. Wenn du etwas wie `password`, `language`, `clustering`, `metadata` oder `caption` eintippst, erscheinen Einträge wie Passwort ändern, Sprache ändern, Personen-Einstellungen, Dateien, Favoriten und Zeitzone sowie Bildbeschreibungen. <Since version="1.8.0" /> Jeder Eintrag öffnet den Teil der Seite, den er nennt. Das gilt auch dann, wenn dieser Teil unter **Erweitert** liegt. Bis 1.7.0 öffnete er den Anfang der Seite.

#### Aktionen {#actions}

Starte häufige Aktionen direkt aus der Schnellsuche:

- **Fotos scannen** / **Alle Fotos erneut scannen**: Startet einen Foto-Scan
- **Weitere Fotos dieser Personen finden** / **Gesichter in Fotos erkennen**: Startet die Gesichtserkennung
- **Ereignisalben erstellen**: Gruppiert Fotos zu Ereignissen
- **Fehlende Fotos entfernen**: Räumt fehlende Dateien auf
- **Dunkelmodus umschalten**: Wechselt zwischen hellem und dunklem Modus

## Während deine Fotos vorbereitet werden {#while-your-photos-are-being-prepared}

<Since version="1.8.0" /> Die Suche findet nur Fotos, die LibrePhotos gelesen und angesehen hat. Solange das nicht fertig ist, zum Beispiel beim ersten Scan oder während die Modelle heruntergeladen werden, zeigt eine Suche nach Wörtern den Hinweis **Deine Fotos werden noch vorbereitet** und wie weit es ist. Der Hinweis steht über den Ergebnissen und an der Stelle von „Keine passenden Fotos“. Die Ergebnisse vervollständigen sich von selbst, wenn es fertig ist. Mit [Filtern](#search-filters) steht derselbe Hinweis über den Ergebnissen, und **Filter löschen** bleibt, wo es ist. Wenn du eine Bibliothek, die schon durchsuchbar ist, erneut scannst oder erneut erkennen lässt, erscheint kein Hinweis. Fehlen die Modelle, steht dort **LibrePhotos kann deine Fotos noch nicht erkennen**. Nach einem fehlgeschlagenen Download steht dort **Erneut versuchen**. Wurde noch keiner gestartet, steht dort **Jetzt herunterladen**.

## Textsuche {#text-search}

Wenn du suchst (aus der Schnellsuche oder aus dem Suchfeld), durchsucht LibrePhotos mehrere Felder:

- Bildbeschreibungen (von KI erstellt und von Hand)
- Namen von Personen
- Ortsnamen (aus dem Reverse-Geocoding)
- Schlagwörter und Tags, die im Foto eingebettet sind (XMP `Subject` und IPTC `Keywords`, auch aus `.xmp`-Begleitdateien). Zum Beispiel Tags, die in Lightroom oder digiKam vergeben wurden.
- Dateipfade
- Kamera- und Objektivangaben
- Dateityp
- Text im Foto, wenn die [Texterkennung](./text-recognition.md) eingeschaltet ist und das Foto gelesen hat (Quittungen, Schilder, Screenshots)
- Datumsangaben in ISO-Form (z. B. `2024`, `2024-01`, `2024-01-15`). Das Datum wird als reiner Text gesucht. Monats- oder Wochentagsnamen wie „Januar“ oder „Donnerstag“ treffen deshalb nicht.

Jedes Wort in deiner Suche muss treffen. Es muss aber nicht im selben Feld stehen. Suchst du `beach sunset`, erscheinen nur Fotos, in denen `beach` und `sunset` irgendwo im indexierten Text vorkommen. Das kann die Bildbeschreibung, der Name einer Person, der Ort, der Dateipfad, die Kamera und so weiter sein. Kommas trennen Wörter genauso wie Leerzeichen. Willst du nach einer genauen Wortfolge suchen, setze sie in Anführungszeichen. `"golden gate bridge"` findet nur Fotos, die genau diese ganze Wortfolge enthalten.

Akzente und Groß- und Kleinschreibung spielen keine Rolle, in beide Richtungen. `Zurich` findet Fotos, die in Zürich aufgenommen wurden. `café` findet eine Bildbeschreibung mit „cafe“. `Lodz` findet „Łódź“. Das gilt für alles in der Liste oben, außer dem Datum, und auch für deine Tags. Text, den die Texterkennung im Foto gefunden hat, wird weiterhin so gesucht, wie er geschrieben ist. Die Vorschläge der Schnellsuche ignorieren Akzente genauso. <Since version="1.4.0" /> Bis 1.3.0 musstest du jeden Akzent genau schreiben. Das Update bereitet bestehende Fotos einmal vor, während die Datenbank umzieht.

<Since version="1.8.0" /> Du hast das Foto gefunden und brauchst die Datei? Öffne es und wähle im ⋮ **Im Explorer anzeigen** (unter einem Mac **Im Finder anzeigen**). Ist dieser Eintrag nicht da, nimm **Herunterladen**. Siehe [Die Datei eines Fotos in seinem Ordner zeigen](./viewing-photos.md#show-in-folder).

<Since version="1.9.0" /> Mit der Leiste über den Ergebnissen grenzt du sie nach Person, Kamera, Datum und mehr ein (siehe [Suchfilter](#search-filters)). Bis 1.8.0 gab es dafür im Kopfbereich eine Medien-Schaltfläche und eine Schaltfläche **Filter**.

Mit eingeschalteter [semantischer Suche](#semantic-search) (das ist der Standard) ist das Ergebnis eine einzige Liste mit den besten Treffern zuerst. Ist sie ausgeschaltet, sind die Ergebnisse nach Datum gruppiert, ähnlich wie in der Hauptzeitleiste.

<Since version="1.7.0" /> Die Schaltfläche **Sortieren** im Kopfbereich bestimmt die Reihenfolge der Ergebnisse: **Beste Treffer**, **Neueste zuerst**, **Älteste zuerst**, **Größte Dateien zuerst** oder **Kleinste Dateien zuerst**. Bei eingeschalteter semantischer Suche beginnt eine Suche mit Wörtern bei **Beste Treffer**. Sonst folgen die Ergebnisse deiner [Fotoreihenfolge](./viewing-photos.md#photo-order). Eine Sortierung, die du wählst, merkt sich dieser Browser. **Auf Standard zurücksetzen** bringt die Standardsortierung zurück. Bei eingeschalteter semantischer Suche kommen Fotos ohne Datum in beiden Datumsreihenfolgen ans Ende. Weil die Schaltfläche Sortieren entscheidet, haben die Ansichtsoptionen der Ergebnisse keine **Reihenfolge**.

Die beiden Größen-Reihenfolgen listen die Treffer nach Dateigröße als eine flache Liste auf. Sie werden nicht nach Tagen gruppiert. So findest du, was am meisten Platz braucht. Sie brauchen einen Suchbegriff oder einen Filter. Auf der Suchseite ohne beides bleibt die Seite Entdecken. In einer Größen-Reihenfolge zeigt jede Kachel die Größe der Datei. Eine Datei, deren Größe noch nicht bekannt ist, zeigt keine Größe und steht am Ende. Es werden höchstens die 1.000 größten oder kleinsten Treffer aufgelistet. Gibt es mehr, sagt die Anzahl unter dem Titel das, zum Beispiel *4.250 Fotos · 1.000 größte angezeigt*. <Since version="1.8.0" /> Solange es mehr gibt, bietet die Auswahlleiste **Geladene Fotos auswählen** statt **Alle auswählen** an. Sie zeigt *1.000 von 4.250 ausgewählt*. Eine Aktion wie **In den Papierkorb verschieben** nimmt dann nur die Fotos, die aufgelistet sind. Bis 1.7.0 nahm **Alle auswählen** bei einem Filter ohne Wörter auch die Treffer mit, die nicht aufgelistet waren. Dieselbe Sortierung gibt es auf der [Seite Videos](./viewing-photos.md#videos-only).

In der Schnittstelle bestimmt der Parameter `sort` von `GET /api/photos/searchlist/` die Reihenfolge. Der Standard, `relevance`, listet die besten Treffer zuerst, wenn die semantische Suche eingeschaltet ist. Ist sie ausgeschaltet, listet er die neuesten zuerst. `sort=newest` und `sort=oldest` ordnen dieselben Treffer nach Datum (bei ausgeschalteter semantischer Suche nach Tagen gruppiert). `sort=largest` und `sort=smallest` liefern eine flache Liste `results` mit höchstens 1.000 Fotos, unabhängig von der Einstellung der semantischen Suche. Dazu kommt `count` mit der Anzahl aller Treffer. Bei eingeschalteter semantischer Suche liefern auch Filter ohne Wörter `count`, weil sie höchstens 5.000 Fotos auflisten.

## Suchfilter {#search-filters}

:::note
<Since version="1.4.0" /> Die Filter kommen in derselben Version in die Web-App und in die Schnittstelle.
:::

Eine Suche kannst du danach eingrenzen, wer auf dem Foto ist, nach der Kamera, dem Tag, dem Ort und mehr. Das geht mit Wörtern und ganz ohne.

### Ohne Wörter filtern {#filter-without-words}

<Since version="1.9.0" /> Klicke auf das Filter-Symbol rechts im [Suchfeld](#the-search-field). Wähle links eine Gruppe, zum Beispiel **Objektiv**, und rechts einen Wert. Die Suchseite öffnet sich mit den Fotos, die mit diesem Objektiv aufgenommen wurden. Auf dem Handy öffnen sich die Gruppen als Blatt vom unteren Bildschirmrand. Bis 1.8.0 gab es die Filter nur auf der Suchseite.

Öffnest du den Filter auf einem Album, einer Person, einem Ort, einem Ding, einem Tag, einem Ordner oder einer Liste wie **Favoriten**, umfasst die Suche nur die Fotos dieser Seite. Die Filterleiste nennt dann die Seite. Mit dem Kreuz daran weitest du die Suche auf deine ganze Bibliothek aus. Ein Album, das jemand mit dir geteilt hat, lässt sich nicht einzeln durchsuchen. Dort umfasst die Suche deine Bibliothek.

**Fotos filtern** in der Schnellsuche und die Adresse `/search/` öffnen die Suchseite ohne Filter.

### Die Filterleiste {#the-filter-bar}

<Since version="1.9.0" /> Die Leiste über den Ergebnissen hat eine Schaltfläche pro Gruppe. Eine benutzte Gruppe ist blau und nennt ihren Wert. Klicke darauf, um den Wert zu ändern, oder auf ihr Kreuz, um sie zu entfernen.

- **Personen**: eine oder mehrere Personen, höchstens 20. Bei mehreren bekommst du die Fotos, auf denen alle zusammen sind.
- **Kamera** und **Objektiv**: die deiner eigenen Fotos, die meistgenutzten zuerst. Dazu steht, wie viele Fotos deiner Bibliothek damit aufgenommen wurden.
- **Date** (Datum): am oder nach und am oder vor einem Tag, **Dieses Jahr**, **Letztes Jahr**, **Letzte 12 Monate** oder **No date** (ohne Datum).
- **Standort**: einer der Orte deiner Fotos, **Mit Standort** oder **Ohne Standort**.
- **Type** (Art): **Fotos**, **Videos**, **Screenshots**, **Dokumente**, **Favoriten** (außer du bewertest mit Sternen) oder **In keinem Album**.

**More** (Mehr) öffnet den Rest an der Seite, auf dem Handy als Blatt. Die Zahl daran sagt, wie viele davon du benutzt:

- **Belichtung**: ISO, Blende, Brennweite, Brennweite im Kleinbildformat (35 mm) und <Since version="1.7.0" /> Belichtungszeit. Jeweils mit einem niedrigsten und einem höchsten Wert. Beide Felder dürfen leer bleiben. Ein Wert gilt, sobald du das Feld verlässt oder Enter drückst. Tippe eine Belichtungszeit so ein, wie die Kamera sie anzeigt, zum Beispiel `1/250` oder `2 s` (oder `0.5` Sekunden). Der niedrigste Wert ist der schnellste. Mit Schnellwahlen stellst du gängige Bereiche für ISO, Brennweite und Belichtungszeit mit einem Klick ein. Die Belichtungszeiten sind *1/500 s oder schneller*, *1/500–1/60 s*, *1/60–1 s* und *1 s oder länger*. <Since version="1.9.0" /> Beim Übernehmen eines Werts bleibt der Cursor, wo er ist, sodass **Tab** zum nächsten Feld springt.
- **Bewertung**: Bei Sternbewertungen die kleinste Anzahl Sterne, die ein Foto haben muss.
- **Datei**: der Hersteller der Kamera, **Hat eine RAW-Datei** (findet auch RAW-Dateien, die mit einer JPEG gepaart sind) und die Endung der Hauptdatei, zum Beispiel `cr3`.

Jede Änderung wirkt sofort. **Alle löschen** entfernt alle Filter, behält aber deine Wörter. Die Filter stehen in der Adresse der Seite. Du kannst also eine gefilterte Suche als Lesezeichen speichern oder teilen. Mit Zurück machst du die letzte Änderung rückgängig. Lässt sich ein Filter nicht anwenden, etwa weil eine Person inzwischen gelöscht wurde, sagt die Seite das und bietet an, die Filter zu löschen.

Wenn du alle Ergebnisse auswählst und dann eine Aktion ausführst (favorisieren, ausblenden, taggen, teilen, zu einem Album hinzufügen, herunterladen, in den Papierkorb verschieben), betrifft das genau die Fotos, die die Suche aufgelistet hat.

### Filter in der Schnittstelle {#filters-in-the-api}

Die Filter sind Abfrageparameter von `GET /api/photos/searchlist/`. Sie lassen sich miteinander kombinieren, mit den Suchwörtern und mit dem Medienfilter. Dabei muss jede Bedingung zutreffen. Sie funktionieren auch ohne Suchwörter. `/api/photos/searchlist/?camera=X-T5&iso_min=3200` listet zum Beispiel jedes Foto, das mit dieser Kamera bei ISO 3200 oder mehr aufgenommen wurde.

| Parameter | Findet Fotos … |
|-----------|---------------|
| `camera` | die mit diesem Kameramodell aufgenommen wurden, zum Beispiel `X-T5` (der ganze Name, egal wie groß die Buchstaben sind) |
| `make` | die mit einer Kamera dieses Herstellers aufgenommen wurden, zum Beispiel `FUJIFILM` |
| `lens` | die mit diesem Objektivmodell aufgenommen wurden |
| `iso_min`, `iso_max` | mit einer ISO-Empfindlichkeit in diesem Bereich |
| `aperture_min`, `aperture_max` | mit einer Blendenzahl in diesem Bereich, zum Beispiel `aperture_min=1.4&aperture_max=2` |
| `focal_min`, `focal_max` | mit einer Brennweite in diesem Bereich, in Millimetern |
| `focal35_min`, `focal35_max` | mit einer Brennweite im Kleinbildformat (35 mm) in diesem Bereich |
| <Since version="1.7.0" /> `shutter_min`, `shutter_max` | mit einer Belichtungszeit in diesem Bereich, in Sekunden. `shutter_min=0.004&shutter_max=0.008` findet 1/250 s bis 1/125 s. Eine Grenze trifft den Wert der Kamera, egal wie er gerundet wurde. `shutter_max=0.016666666666666666` (1/60) findet also auch einen gespeicherten Wert `0.0166666666666667` |
| `rating_min` | mit mindestens so vielen Sternen (1 bis 5) |
| `taken_after`, `taken_before` | am oder nach bzw. am oder vor diesem Tag (`2024-03-01`) aufgenommen |
| `has_location` | mit GPS-Koordinaten (`true`) oder ohne sie (`false`, dieselben Fotos wie die Seite **Ohne Ort**) |
| `file_type` | deren Hauptdatei ein `image` oder ein `video` ist, oder die eine RAW-Datei haben (`raw`, die Fotos mit der RAW-Markierung) |
| `extension` | deren Hauptdatei diese Endung hat, zum Beispiel `cr3` oder `.heic` |
| `person` | auf denen diese Person zu sehen ist. Wiederhole den Parameter für mehrere Personen (`person=3&person=7`), um die Fotos zu finden, auf denen alle zusammen sind |
| <Since version="1.9.0" /> `album`, `event` | in diesem Album von dir oder in diesem Ereignis |
| <Since version="1.9.0" /> `place`, `user_place` | in diesem Ortsalbum oder an diesem [eigenen Ort](./places.md) |
| <Since version="1.9.0" /> `thing`, `tag` | die dieses Ding zeigen oder diesen Tag haben |
| <Since version="1.9.0" /> `folder` | in diesem Ordner oder einem darunter, als ganzer Pfad auf dem Server |
| <Since version="1.9.0" /> `no_album` | in keinem deiner Alben (`true`, dieselben Fotos wie auf der Seite **In keinem Album**) |
| <Since version="1.9.0" /> `no_timestamp` | ohne Datum (`true`, dieselben Fotos wie auf der Seite **Ohne Zeitstempel**) |

Bereiche schließen beide Enden mit ein. Ein Ende darf fehlen. Ein Foto ohne den Wert, zum Beispiel eines, dessen Kamera das Objektiv nicht gespeichert hat, trifft einen Filter darauf nie. Ein Wert, den der Server nicht lesen kann, ein Bereich, dessen niedrigster Wert über dem höchsten liegt, eine unbekannte Dateiendung oder eine fremde Person führen zu einer Fehlermeldung. Die Meldung nennt den Parameter. Ein leeres Ergebnis gibt es dafür nicht.

Der Hersteller der Kamera stammt seit dem Release nach 1.3.0 aus den EXIF-Daten des Fotos. Fotos, die davor gescannt wurden, haben ihn nicht, bis du sie erneut scannst. Deshalb findet `make` sie noch nicht.

`GET /api/search/metadata-values/?field=camera` listet die Kameramodelle deiner Fotos mit der Anzahl der Fotos je Modell, die meistgenutzte zuerst. `field=make` listet die Hersteller und `field=lens` die Objektive. Wähle einen Filterwert von dort, dann passt er sicher.

Die Massenaktionen nehmen dieselben Parameter in ihrer `query` für „Alle auswählen“. Sende dabei `show_all_stack_photos: true` mit, denn die Suche listet jedes Foto eines Stapels auf und nicht nur das, das die Zeitleiste zeigt. Die Suchwörter selbst gehören nicht zu „Alle auswählen“. Nach einer Suche mit Wörtern schickt die Web-App deshalb die aufgelisteten Fotos.

## Semantische Suche {#semantic-search}

Die semantische Suche nutzt KI (CLIP-Einbettungen), um Fotos nach ihrer Bedeutung zu finden und nicht nur nach genau passendem Text. Sie versteht das Konzept hinter deiner Suche. Diese Treffer werden zu den normalen Textergebnissen hinzugefügt und ersetzen sie nicht. Eine Suche liefert also beides: die Fotos, deren Bildbeschreibungen oder Metadaten deine Wörter enthalten, und die Fotos, die einfach so aussehen, wie du es beschrieben hast. Deshalb enthält ein Ergebnis nicht unbedingt jedes Wort deiner Suche.

Wenn du etwa „Sonnenuntergang am Strand“ suchst, findest du Fotos, die wie ein Sonnenuntergang am Strand aussehen. Dabei findest du sie auch, wenn keines dieser Wörter in den Metadaten oder der Bildbeschreibung des Fotos vorkommt.

### So werden Ergebnisse sortiert {#how-results-are-ranked}

<Since version="1.7.0" /> Mit eingeschalteter semantischer Suche liest LibrePhotos deine Wörter in drei Schritten:

1. **Datum, Personen und Orte werden zu Filtern.** Ein Jahr (`2022`), ein Monat oder eine Jahreszeit mit oder ohne Jahr (`October 2026`, `summer 2022`, `Dezember 2020`), *dieses Jahr* oder *letztes Jahr*, der Name einer Person, die du benannt hast, und der Name eines deiner [Orte](./places.md) oder eines Ortes, dem ein Foto zugeordnet wurde (`Berlin`, `Provence`, `Zurich`), grenzen die Ergebnisse auf diese Fotos ein. `sea in France` sucht nach *sea* unter den Fotos, die in Frankreich aufgenommen wurden. `Halloween 2022` sucht nach *Halloween* unter den Fotos von 2022. Eine Anfrage, die nur aus einem Datum, einer Person oder einem Ort besteht, listet diese Fotos auf. Die neuesten stehen zuerst, Fotos ohne Datum ganz am Ende. Viele Fotos haben keinen Ort, weil die meisten Kameras keinen aufnehmen. Deshalb kommen die Fotos eines Ortes zuerst. Dieselbe Suche ohne den Ort folgt darauf. So findet `beach in Tenerife` auch die Strandfotos einer Kamera ohne GPS, nur weiter unten. Hat der Ort in den Ergebnissen schon 10 Fotos oder mehr, fügt die zweite Suche nur die Fotos hinzu, die zu den Wörtern passen. Oder sie fügt Fotos hinzu, die deutlich besser nach Bedeutung passen als die übliche Grenze. So zeigt `lake in Zurich` ohne ein Seefoto aus Zürich die Fotos aus Zürich und einige nahe Treffer von anderswo. Es werden nicht hundert Seen aufgelistet.
2. **Der Rest wird als Wörter gesucht.** Jedes Wort muss als ganzes Wort vorkommen. Eine Mehrzahl zählt mit: `dogs` findet *dog*. Wo das Wort vorkommt, bestimmt sein Gewicht. Der Name einer Person zählt am meisten, dann der Ort, die Dinge und deine Tags, die Bildbeschreibungen, der Text im Foto und zuletzt alles andere, etwa der Dateipfad. So findet `car` keinen Ordner namens *cards* mehr. Ein Foto von *Berlin* steht über einem, dessen Pfad den Namen enthält.
3. **Der Rest wird auch nach Bedeutung gesucht**, mit dem CLIP-Modell. Wörter in einer anderen Sprache werden in den übersetzten Namen der Dinge nachgeschlagen, die LibrePhotos erkennt. Das sind dieselben Übersetzungen, die die Seite Dinge zeigt. So sucht `Strand`, `plage` oder `spiaggia` nach *beach*. Das Originalwort trifft weiterhin Bildbeschreibungen und Text in dieser Sprache. <Since version="1.7.0" /> Das Modell liest die Wörter zweimal: so wie du sie eingegeben hast und als *ein Foto von …*. Es sucht nach Fotos, die zu beiden passen. Eine einzige Formulierung übersieht Fotos, die die andere findet.

Beide Listen werden nach Rang zusammengeführt (Reciprocal Rank Fusion). Ein Foto, das in beiden weit oben steht, kommt zuerst. Ein Foto, das nur auf einem Weg gefunden wurde, erscheint trotzdem. Treffer nach Bedeutung, deren Ähnlichkeit zur Anfrage sehr gering ist, fallen weg.

<Since version="1.7.0" /> Eine Bibliothek, die dir jemand [geteilt hat](./sharing.md#a-library-shared-with-you) und die du in deiner Zeitleiste siehst, wird genauso durchsucht. Nach Bedeutung immer, nach Wörtern nur in dem, was der Besitzer teilt. Dinge werden immer geteilt. Orte, Namen von Personen, Bildbeschreibungen und Kameras nur mit ihren Schaltern. Ihre Treffer werden zusammen mit deinen eingeordnet. Ein besserer Treffer aus ihrer Bibliothek kommt also vor einem schwächeren aus deiner. Bis 1.6.0 kamen sie nach allen deinen eigenen Treffern und wurden nur nach Wörtern gesucht.

### Semantische Suche einschalten {#enabling-semantic-search}

<Since version="1.7.0" /> Die semantische Suche ist standardmäßig eingeschaltet, mit **Bis zu 100**. Das Update schaltet sie für jeden Benutzer ein, der sie ausgeschaltet hatte. Bis 1.6.0 war sie standardmäßig aus, und ihre Treffer kamen in keiner bestimmten Reihenfolge.

Sie arbeitet mit CLIP-Einbettungen, die LibrePhotos beim Scan für deine Fotos berechnet, und mit einem Ähnlichkeitsindex, der aus diesen Einbettungen aufgebaut wird. So änderst du die Einstellung:

1. Gehe zu **Einstellungen** und öffne unter **Personen, Dinge und Suche** den Bereich **Erweitert**.
2. Suche die Einstellung **Fotos, die nur so ähnlich aussehen wie deine Suche**.
3. Wähle **Bis zu 100**, **Bis zu 50** oder **Bis zu 10**. Das ist die Anzahl der Treffer nach Bedeutung, die eine Suche hinzufügt. Oder wähle **Keine**, um nur nach Wörtern zu suchen. Die Ergebnisse sind dann nach Datum gruppiert.

Schaltest du die Einstellung ein, startet außerdem ein Job im Hintergrund. Er berechnet CLIP-Einbettungen für alle Fotos, die noch keine haben. Danach baut er den Ähnlichkeitsindex. Semantische Ergebnisse erscheinen erst, wenn dieser Job fertig ist. Das kann bei einer großen Bibliothek, die noch nie eingebettet wurde, eine Weile dauern. Der Dienst für Bildähnlichkeit speichert den Index auf der Festplatte unter `protected_media/similarity/`. Er übersteht deshalb einen Neustart dieses Dienstes. Bei jedem Start des Backend-Containers wird er automatisch neu aufgebaut. Die erste Suche nach einer Pause kann einen Moment dauern, weil das CLIP-Modell erneut geladen wird. Danach sind die Suchen schnell.

:::tip
Damit die semantische Suche funktioniert, muss der Job **CLIP-Embeddings berechnen** abgeschlossen sein. Er läuft automatisch beim Scannen der Fotos. Du kannst ihn auch von der Seite Bibliothek aus von Hand starten.
:::

### Welches Modell sucht {#which-model-searches}

Ein Modell macht aus Fotos und Anfragen Einbettungen und erkennt die Dinge auf deinen Fotos: [OpenCLIP](https://huggingface.co/laion/CLIP-ViT-B-32-DataComp.XL-s13B-b90K) ViT-B/32. LAION hat es auf DataComp-XL trainiert, es steht unter der MIT-Lizenz. Die Erkennung der Dinge eines Fotos liefert die Sucheinbettung im selben Durchlauf. Ein Scan führt also pro Foto ein Bildmodell aus. In den Einstellungen gibt es nichts auszuwählen.

:::note Upgrade auf 1.3.0
Versionen bis 1.2.x suchten mit CLIP ViT-B/32 und erkannten die Dinge mit einem anderen Modell. Nach dem Upgrade berechnet ein Job **CLIP-Embeddings berechnen** jedes Foto im Hintergrund mit OpenCLIP neu. Er gibt ihm dabei neue Dinge aus demselben Durchlauf. Nichts wird vorher gelöscht. Während er läuft, decken semantische Suche und ähnliche Fotos die bisher umgewandelten Fotos ab. Der Index holt nach den ersten 2.000 Fotos auf und danach jedes Mal, wenn sich die Zahl der umgewandelten Fotos verdoppelt. So wird eine große Bibliothek beim Neuaufbau nicht ausgebremst. Bis 1.4.0 holte er alle 2.000 Fotos auf. Die Alben der Dinge füllen sich wieder, wenn die Fotos erneut verarbeitet werden. Das passiert nur einmal.
:::

### So funktioniert es {#how-it-works}

1. Beim Scannen berechnet LibrePhotos für jedes Foto eine CLIP-Einbettung. Das ist eine Zahlenreihe, die den visuellen Inhalt des Bildes beschreibt.
2. Bei einer Suche werden die Wörter, die nach Datum, Personen und Orten übrig bleiben (auf Englisch, siehe oben), in eine CLIP-Einbettung umgewandelt.
3. Der Dienst für Bildähnlichkeit sortiert deine Fotos nach Kosinus-Ähnlichkeit zu ihr, die beste zuerst. (`POST /search/` mit `"metric": "cosine"` und `"with_scores": true` liefert auch die Werte. Die Standardmetrik `ip`, das rohe innere Produkt, dient weiterhin den Ähnlichen Fotos.)
4. Diese Sortierung wird mit den Worttreffern zusammengeführt, wie unter [So werden Ergebnisse sortiert](#how-results-are-ranked) beschrieben. Die zusammengeführte Liste kommt mit dem besten Treffer zuerst zurück.

## Ähnliche Fotos finden {#find-similar-photos}

<Since version="1.7.0" /> Um mit einem Foto statt mit Wörtern zu suchen, öffne es in der Fotoansicht und wähle im ⋮ (**Weitere Aktionen**) **Ähnliche Fotos finden**. Die Suchseite listet deine Fotos auf, die ihm am ähnlichsten sehen. Das beste steht zuerst. Das Foto selbst fehlt in der Liste. Fotos aus Bibliotheken, die dir [geteilt wurden](./sharing.md#a-library-shared-with-you) und die du in deiner Zeitleiste siehst, sind wie bei jeder Suche enthalten. Das funktioniert, egal ob die [semantische Suche](#semantic-search) eingeschaltet ist. Ist sie ausgeschaltet, werden bis zu 100 Fotos aufgelistet.

Das Foto erscheint in der [Filterleiste](#search-filters), **Wie dieses Foto**, mit einem kleinen Bild davon. Das Kreuz entfernt es. **Alle löschen** entfernt es zusammen mit den Filtern. Die Schaltfläche **Sortieren** und die Filter arbeiten damit zusammen. Auch Wörter funktionieren, über die Adresse der Seite. `/search/beach?similar_to=<id>` sortiert die Fotos nach beidem: wie sehr sie dem Foto ähneln und wie gut sie zu *beach* passen (als Wörter und nach Bedeutung). So kommen die Strandfotos, die deinem am ähnlichsten sind, zuerst. Ein Datum, eine Person oder ein Ort in den Wörtern grenzen die Liste wie üblich ein. Eine neue Suche aus dem Suchfeld beginnt ohne das Foto. Ein Foto, das noch keine Sucheinbettung hat (ein neuer Upload, bevor sein Einbettungsjob lief), findet allein nichts.

In der Schnittstelle ist das der Parameter `similar_to` von `GET /api/photos/searchlist/` mit der `id` eines Fotos. Das Foto muss für dich sichtbar sein: dein eigenes, eines, das dir geteilt wurde, oder ein Foto aus einer Bibliothek, die dir geteilt wurde. Sonst antwortet die Schnittstelle mit einem Fehler 400, der `similar_to` nennt. Die Antwort ist immer die flache Liste der Foto-Zusammenfassungen. Die Einbettung des Fotos und die Einbettung der Wörter, jede auf Länge eins skaliert, werden addiert. Die Fotos werden nach Kosinus-Ähnlichkeit zu dieser Summe sortiert.

## Ähnliche Fotos {#similar-photos}

Wenn du ein Foto in der Fotoansicht ansiehst, zeigt der Abschnitt **Ähnliche Fotos** in der Seitenleiste optisch ähnliche Fotos aus deiner Bibliothek. Sie werden mit derselben CLIP-Technik gefunden wie die semantische Suche.

Klicke auf ein ähnliches Foto, um direkt dorthin zu gelangen. Der Abschnitt zeigt nur die wenigen nächsten. [Ähnliche Fotos finden](#find-similar-photos) listet alle auf, das beste zuerst. Das ist nützlich, um:

- Fotos aus derselben Szene oder demselben Ereignis zu finden
- optisch verwandte Inhalte zu entdecken
- mögliche Duplikate aufzuspüren
