---
title: "Suchen über die API"
description: "Deine Fotos aus einem Skript durchsuchen: die Filter- und Sortierparameter des Such-Endpunkts."
---

Diese Seite ist für Leute, die Skripte schreiben. `GET /api/photos/searchlist/` durchsucht die Fotos wie die [Suchseite](search.md). Wie du dich anmeldest, steht unter [API-Authentifizierung](api-authentication.md).

## Filter in der Schnittstelle {#filters-in-the-api}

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

## Reihenfolge {#order-in-the-api}

Der Parameter `sort` legt die Reihenfolge der Ergebnisse fest. Der Standard, `relevance`, listet die besten Treffer zuerst, wenn die semantische Suche eingeschaltet ist. Ist sie ausgeschaltet, listet er die neuesten zuerst. `sort=newest` und `sort=oldest` ordnen dieselben Treffer nach Datum (bei ausgeschalteter semantischer Suche nach Tagen gruppiert). `sort=largest` und `sort=smallest` liefern eine flache Liste `results` mit höchstens 1.000 Fotos, unabhängig von der Einstellung der semantischen Suche. Dazu kommt `count` mit der Anzahl aller Treffer. Bei eingeschalteter semantischer Suche liefern auch Filter ohne Wörter `count`, weil sie höchstens 5.000 Fotos auflisten.

## Fotos wie ein anderes Foto {#similar-photos-in-the-api}

Der Parameter `similar_to` nimmt die `id` eines Fotos und findet die Fotos, die ihm am ähnlichsten sehen, so wie [Ähnliche Fotos finden](search.md#find-similar-photos) es tut. Das Foto muss für dich sichtbar sein: dein eigenes, eines, das dir geteilt wurde, oder ein Foto aus einer Bibliothek, die dir geteilt wurde. Sonst antwortet die Schnittstelle mit einem Fehler 400, der `similar_to` nennt. Die Antwort ist immer die flache Liste der Foto-Zusammenfassungen. Die Einbettung des Fotos und die Einbettung der Wörter, jede auf Länge eins skaliert, werden addiert. Die Fotos werden nach Kosinus-Ähnlichkeit zu dieser Summe sortiert.
