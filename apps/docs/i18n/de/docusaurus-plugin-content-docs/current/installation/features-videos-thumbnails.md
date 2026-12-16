---
title: "Funktionen, Videos und Vorschaubilder"
description: "Umgebungsvariablen, die Funktionen ausschalten, Videoumwandlungen begrenzen und die Größe und Qualität der Vorschaubilder festlegen."
---

:::info Für Administratoren
Die Windows- und Mac-Programme funktionieren ohne diese Einstellungen. Diese Seite ist für Leute, die LibrePhotos mit Docker betreiben oder ändern, wie es startet.
:::

Wo eine Variable einen `.env`-Schlüssel hat, setze beim Compose-Setup diesen Schlüssel. Sonst gib die Variable direkt an den Container weiter. [Umgebungsvariablen](environment-variables.md) erklärt beides.

## Funktionen ausschalten {#turning-features-off}

Jeder Teil des Bibliotheksscans, der echte CPU, echten Speicher oder echtes Netzwerk kostet, lässt sich bei der Bereitstellung mit einer Umgebungsvariablen `FEATURE_*` ausschalten. Alle sind standardmäßig **an**, ein Update ändert also nichts, bis du eine setzt.

Als „an“ gelten die Werte `true`, `1`, `yes` und `on`, als „aus“ die Werte `false`, `0`, `no` und `off` (in jeder Groß- und Kleinschreibung). Alles andere zählt auch als aus, und das Backend-Protokoll sagt es mit einer Warnung, die die Variable nennt. Ein leerer Wert (`FEATURE_VIDEO=`) zählt ebenfalls als aus. Jede An/Aus-Variable wird auf dieselbe Weise gelesen, auch `DEMO_SITE`, `NEXTCLOUD_ENABLED` und `LOG_TO_CONSOLE`. `ALLOW_UPLOAD` auch, nur dass ein leerer Wert Uploads eingeschaltet lässt, wie es schon immer war.

Zahlenvariablen (Zahl der Worker, die `TRANSCODE_*`-Limits, `REFRESH_TOKEN_DAYS` und ähnliche) fallen auf ihren Standard zurück, wenn sie leer sind. Ein Wert, der keine Zahl ist, bricht den Start des Backends mit einer Meldung ab, die die Variable nennt.

| Variable | `.env`-Schlüssel | Was das Ausschalten anhält |
| --- | --- | --- |
| `FEATURE_VIDEO` | `featureVideo` | Videodateien werden nicht mehr importiert. Ein Scan überspringt sie so, wie er eine Datei überspringt, die er nicht lesen kann, es wird also kein `Photo` angelegt und kein Video-Vorschaubild erzeugt. Das Bewegtbild in einem „Live Photo“ wird auch nicht extrahiert, diese bleiben also gewöhnliche Standbilder. |
| `FEATURE_FACE_DETECTION` | `featureFaceDetection` | Aus Fotos werden keine Gesichter extrahiert, weder bei einem Scan noch beim Hochladen eines Fotos. Der Gesichtsscan wird aus der Scan-Pipeline herausgenommen, und **Gesichter scannen** in der Oberfläche meldet einen Fehler, statt einen Auftrag zu starten. Der Dienst für die Gesichtserkennung wird nicht gestartet, sein Modell wird also nie geladen. <Since version="1.4.0" /> Das Modell wird auch nicht heruntergeladen. |
| `FEATURE_FACE_DETECTION_IN_VIDEOS` | `featureFaceDetectionInVideos` | <Since version="1.5.0" /> Videos werden wie bis 1.4.0 nur auf ihrem ersten Bild nach Gesichtern durchsucht, statt auf bis zu 8 weiteren Bildern quer durch das Video (siehe [Gesichter in Videos](../user-guide/how-face-recognition-works.md#faces-in-videos)). Der Gesichtsscan eines Videos braucht dann einen Aufruf der Gesichtserkennung statt bis zu neun. `FEATURE_FACE_DETECTION` muss auch an sein. |
| `FEATURE_FACE_CLUSTER` | `featureFaceCluster` | Gesichter werden weiterhin erkannt, aber nie zu Personen gruppiert, die du benennen kannst. Das Gruppieren wird am Ende eines Gesichtsscans übersprungen, und **Weitere Fotos dieser Personen finden** meldet einen Fehler. |
| `FEATURE_IMAGE_CAPTIONING` | `featureImageCaptioning` | Es werden keine Bildbeschreibungen erzeugt, weder für ein einzelnes Foto noch für die ganze Bibliothek. Bildbeschreibungen, die du selbst getippt hast, bleiben unberührt. Der Dienst für Bildbeschreibungen wird nicht gestartet. <Since version="1.4.0" /> Das Modell für Bildbeschreibungen wird auch nicht heruntergeladen. |
| `FEATURE_REVERSE_GEOCODING` | `featureReverseGeocoding` | GPS-Koordinaten werden nicht mehr in Ortsnamen umgewandelt, es laufen also keine Abfragen, weder offline noch bei einem Online-Kartenanbieter. Fotos behalten ihre Koordinaten und erscheinen weiterhin auf der Karte eines Albums und eines einzelnen Fotos, aber ohne Ortsnamen erscheinen sie nicht auf der Seite Orte, bekommen kein Ortsalbum und lassen sich nicht nach Ort durchsuchen. Die Suche nach einem Ort in der Suchleiste funktioniert weiterhin. |
| `FEATURE_SCENE_CLASSIFICATION` | `featureSceneClassification` | Fotos werden nicht mehr danach getaggt, was auf ihnen zu sehen ist (Strand, Küche, Sonnenuntergang, ...), die Alben unter „Dinge“ bleiben also für neue Fotos leer. Der Dienst für Tags läuft weiter: Dasselbe Modell erzeugt die Embeddings für die semantische Suche. |
| `FEATURE_VIDEO_PREVIEWS` | `featureVideoPreviews` | <Since version="1.4.0" /> Videos bekommen keine animierte Vorschau im Fotoraster. Ein Scan macht zwei WebP-Standbilder aus dem ersten Bild des Videos, statt zwei kurze mp4-Clips zu kodieren, was der langsamste Schritt beim Import eines Videos ist und den größten Teil seines Platzes für Vorschaubilder braucht. Videos werden in der Fotoansicht weiterhin vollständig abgespielt. Vorschauen, die vorher gemacht wurden, bleiben, bis das Video erneut gescannt wird. |
| `FEATURE_PROCESS_EMBEDDED_MEDIA` | `featureProcessEmbeddedMedia` | Das kurze Video, das in einem „Live Photo“ oder Bewegungsfoto gespeichert ist, wird nicht mehr extrahiert, diese Dateien bleiben also gewöhnliche Standbilder. `FEATURE_VIDEO` muss auch an sein, damit extrahiert wird. In [Funktionen ein- und ausschalten](../user-guide/feature-toggles.md) steht, worin sich dieser Schalter von den anderen unterscheidet. |

Eine Funktion auszuschalten löscht nie etwas, das schon erzeugt wurde: Die vorhandenen Bildbeschreibungen, Gesichter und Ortsnamen bleiben in der Datenbank und bleiben sichtbar. Sie wieder einzuschalten macht dort weiter, wo der Scan aufgehört hat.

<Since version="1.4.0" /> Alle außer `FEATURE_PROCESS_EMBEDDED_MEDIA` haben auch einen Schalter in der Karte Funktionen der Seiteneinstellungen, den ein Admin ohne Neustart umlegen kann. Eine Variable, die auf aus gesetzt ist, ist ein hartes Aus, das die Seiteneinstellung nicht überschreiben kann. Siehe [Funktionen ein- und ausschalten](../user-guide/feature-toggles.md#site-settings-switches).

Beim mitgelieferten Compose-Setup setze die lowerCamelCase-Schlüssel in deiner `.env`:

```bash
# A machine without much CPU: keep the photos, skip the machine learning
featureFaceDetection=false
featureFaceCluster=false
featureImageCaptioning=false
featureSceneClassification=false
```

Wenn du deine eigene Compose-Datei oder Kubernetes-Manifeste benutzt, gib die `FEATURE_*`-Namen direkt an den Backend-Container weiter:

```yaml
services:
  backend:
    environment:
      - FEATURE_VIDEO=false
```

:::note
`FEATURE_PROCESS_EMBEDDED_MEDIA` wird nur in dem Moment geprüft, in dem eine Datei zum ersten Mal importiert wird. Es für eine Bibliothek einzuschalten, die schon gescannt wurde, extrahiert für die Fotos, die schon da sind, nichts, auch nicht mit **Alle Fotos erneut scannen**. Es sind also nur Dateien betroffen, die danach hinzukommen.
:::

### Die Dienste für maschinelles Lernen folgen den Schaltern {#the-machine-learning-services-follow-the-switches}

:::note
<Since version="1.2.0" /> Unter 1.1.0 halten die Schalter die Verarbeitung an, aber die Dienste starten trotzdem.
:::

Das Backend führt seine schweren Modelle in getrennten Sidecar-Prozessen aus, und ein Watchdog startet jeden davon neu, der stirbt. Ein Schalter, der aus ist, verhindert, dass sein Dienst überhaupt gestartet wird, und der Watchdog lässt ihn in Ruhe, statt ihn eine Minute später zurückzuholen. Genau daher kommt die Speicherersparnis, denn ein geladenes Modell kostet seinen Speicher, egal ob ihm jemand eine Frage stellt.

<Since version="1.7.0" /> Ein Dienst, dessen Schalter ausgeschaltet wird, während er läuft, wird bei der nächsten Prüfung des Watchdogs beendet, innerhalb einer Minute. Ein Dienst, der noch läuft, aber drei Minuten lang keine Gesundheitsprüfung beantwortet, länger als eine Anfrage an ihn dauern darf, gilt als hängend und wird neu gestartet. Einer, der nur beschäftigt ist, antwortet rechtzeitig und wird in Ruhe gelassen.

<Since version="1.7.0" /> Wenn der Dienst für Dinge (`tags`) zum ersten Mal nach Dingen gefragt wird, baut er seine Tag-Embeddings: ein paar Minuten auf einem Desktop, bis zu einer halben Stunde auf einem kleinen Arm-Server, einmal pro Tag-Liste. Er baut sie im Hintergrund, beantwortet weiter seine Gesundheitsprüfung (als beschäftigt und ladend, sodass der Watchdog ihn weder neu startet noch sein Modell entlädt) und speichert seinen Fortschritt laufend, ein Neustart macht also dort weiter, wo er aufgehört hat. Fotos, die währenddessen getaggt werden, werden übersprungen und bekommen ihre Dinge beim nächsten Scan. Embeddings für die Suche und die Suche selbst funktionieren weiter.

| Schalter | Dienst, der nicht mehr gestartet wird |
| --- | --- |
| `FEATURE_FACE_DETECTION` | `face_recognition` |
| `FEATURE_IMAGE_CAPTIONING` | `image_captioning` |
| `FEATURE_NATURE_PACK` | `nature` |

Die übrigen Dienste, `exif`, `thumbnail`, `tags` und `image_similarity`, tragen das Scannen und die Suche, auf denen der Rest von LibrePhotos aufbaut, sie haben also keinen Schalter und laufen immer. `tags` führt OpenCLIP aus, das die Tags und die Embeddings für die semantische Suche gleichermaßen erzeugt, deshalb hält `FEATURE_SCENE_CLASSIFICATION` das Taggen an, aber nicht den Dienst (seit 1.3.0). Die anderen Feature-Flags (`FEATURE_VIDEO`, `FEATURE_VIDEO_PREVIEWS`, `FEATURE_FACE_DETECTION_IN_VIDEOS`, `FEATURE_FACE_CLUSTER`, `FEATURE_REVERSE_GEOCODING`, `FEATURE_PROCESS_EMBEDDED_MEDIA`) steuern Arbeit, die im Backend selbst stattfindet, und haben keinen eigenen Dienst, den sie anhalten könnten.

`ocr` hat auch keine Umgebungsvariable, ist aber nicht immer an: Es folgt der Wahl **Modell für Texterkennung (OCR)** in den Seiteneinstellungen. <Since version="1.9.0" /> Standardmäßig ist ein Modell gewählt; bis 1.8.0 war es keines. Der Dienst wird nicht mehr gestartet, wenn die Wahl auf **Keine** gesetzt wird, und startet, sobald wieder ein Modell gewählt ist. Der Watchdog liest die Einstellung jede Minute neu, keine der beiden Richtungen braucht also einen Neustart. Eine Konfiguration, die das Backend nicht lesen kann, zählt als ausgewähltes Modell, sodass eine Datenbank, die noch startet, den Dienst nie wegnehmen kann.

<Since version="1.4.0" /> `image_captioning` folgt der Wahl **Modell für Bildbeschreibungen** auf dieselbe Weise: Mit **Keine** wird der Dienst nicht gestartet und das Modell nicht heruntergeladen, auch wenn `FEATURE_IMAGE_CAPTIONING` Bildbeschreibungen erlaubt.

<Since version="1.9.0" /> `nature` führt das Modell des Naturpakets für Tiere und Pflanzen aus. Es ist aus, bis eine Administration das Naturpaket in den Seiteneinstellungen einschaltet, und startet erst, wenn dieses Modell heruntergeladen ist. Der Watchdog prüft beides jede Minute, keins von beiden braucht also einen Neustart.

Ein übersprungener Dienst wird beim Start einmal im Backend-Protokoll genannt, `docker logs backend` sagt dir also, warum etwas nicht läuft. Die Liste **Dienste** der Administration zeigt ihn als **Deaktiviert** statt als nicht gesund und bietet dafür keine Schaltfläche zum Starten an.

## Zwischengespeicherte Videoumwandlungen {#cached-video-conversions}

Ein Video wird beim Abspielen umgewandelt, wenn der Browser des Betrachters sagt, dass er es nicht abspielen kann, oder wenn sich herausstellt, dass es sich nicht dekodieren lässt (siehe [Videos, die dein Browser nicht abspielen kann](../user-guide/photo-viewer.md#videos-your-browser-cannot-play)). Bei einem Benutzer, der **Jedes Video vor dem Abspielen umwandeln** einschaltet (Einstellungen → Experimentelle Optionen), wird jedes Video umgewandelt. Eine Umwandlung, die live geschieht, hat keine bekannte Länge, trägt also kein `Content-Length` und kein `Accept-Ranges`, und man kann in ihr überhaupt nicht spulen: keine Dauer, keine Suchleiste, kein Springen. Dieselbe Umwandlung wird deshalb einmal in eine Datei geschrieben, und jedes spätere Abspielen dieses Videos wird stattdessen aus der Datei bedient, als gewöhnliches mp4, in dem man spulen kann. Das erste Abspielen wird weiterhin live gestreamt und startet genau so schnell wie heute: Die Kopie startet nie neben einer Live-Umwandlung, die erst begonnen hat oder Mühe hat, dem Abspielen voraus zu bleiben, weil diese Umwandlung einen Teil der Maschine an ein zweites ffmpeg verlieren würde. Sie startet, sobald die Live-Umwandlung fertig ist, oder, solange diese Umwandlung auf `TRANSCODE_LIVE_READRATE` gehalten wird, sobald sie eine Minute weiter ist als alles, was der Betrachter erreicht haben kann, was bei den Standardeinstellungen nach etwa einer halben Minute der Fall ist. Sonst (ein Host, der zu langsam ist, um so weit voraus zu kommen, die Readrate auf `0` oder ein ffmpeg ohne `-readrate`) wartet sie, bis die Live-Umwandlung fertig ist oder der Betrachter das Video schließt, je nachdem, was zuerst eintritt. Die Kopie läuft außerdem mit niedriger Priorität (nice) und ist auf die Hälfte der Kerne begrenzt, sodass Abspielen, Vorschaubilder und ein laufender Scan alle Vorrang vor ihr haben.

Der Cache kostet zwischen 10 und 20 MB pro Minute Video (wie viel Bewegung im Material ist, entscheidet, wo in diesem Bereich), und das nur für die umgewandelten Videos, die jemand wirklich öffnet. Dafür muss keine Einstellung an sein: Seit 1.3.0 füllt eine Bibliothek mit HEVC-Handyvideos, die in Firefox angesehen wird, den Cache von selbst. Eine Bibliothek, deren Videos alle in den Browsern deiner Benutzer laufen, ohne dass jemand **Jedes Video vor dem Abspielen umwandeln** benutzt, schreibt nichts.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `TRANSCODE_CACHE_MAX_GB` | `transcodeCacheMaxGb` | `10` | Wie groß der Cache werden darf, in GB. Etwa eine Stunde Video pro GB. Setze es auf `0`, um das Zwischenspeichern ganz auszuschalten und nur das Live-Streaming zu behalten. |
| `TRANSCODE_CACHE_MIN_FREE_GB` | `transcodeCacheMinFreeGb` | `2` | Wie viel freier Platz auf dem Volume in Ruhe gelassen wird, in GB. Der Cache schreibt nie in diesen Platz, und eine Umwandlung, die schon läuft, wird abgebrochen, wenn der freie Platz in ihn hineinsinkt. |
| `TRANSCODE_CACHE_MAX_CONCURRENT` | `transcodeCacheMaxConcurrent` | `1` | Wie viele Umwandlungen gleichzeitig geschrieben werden dürfen. Jede ist ein ffmpeg-Prozess, mehr davon tauscht also CPU dagegen ein, dass mehr Videos früher spulbar werden. |
| `TRANSCODE_CACHE_NICE` | `transcodeCacheNice` | `10` | Wie weit die Umwandlung im Hintergrund hinter allem anderen zurücksteht, als `nice`-Wert. `0` schaltet diese Rücksicht aus. |

Wenn eine der beiden Obergrenzen erreicht ist, werden die am längsten nicht abgespielten Einträge gelöscht, bis der neue passt. Wenn selbst das nicht reicht, wird das Video einfach nicht zwischengespeichert und wie bisher live abgespielt. Nichts wird je ausgeliefert, bevor seine Umwandlung fertig ist, eine unterbrochene hinterlässt also keine halb abspielbare Datei.

Die Dateien liegen unter `protected_media/transcoded/`, nach dem Bild-Hash benannt, und werden zusammen mit dem Foto gelöscht. Das Verzeichnis von Hand zu löschen ist jederzeit sicher: Es kostet nur die CPU, um diese Videos erneut umzuwandeln.

<Since version="1.8.0" /> Eine laufende Umwandlung schreibt in ihre eigene `<image hash>.mp4.<token>.part` neben einer Markierung `<image hash>.mp4.claim`, und der Ordner enthält eine Datei `.transcode-cache.lock`, die die Webprozesse nehmen, während sie eine Umwandlung starten, beenden oder verwerfen. `TRANSCODE_CACHE_MAX_CONCURRENT` zählt die `.part`-Dateien.

## Was eine Live-Umwandlung nehmen darf {#what-a-live-conversion-may-take}

Auch die Umwandlung, auf die ein Betrachter wartet, ist begrenzt, und aus einem anderen Grund als die zwischengespeicherte Kopie. Sich selbst überlassen benutzt ffmpeg jeden Kern und wandelt so schnell um, wie die Hardware es erlaubt, sodass eine Person, die ein Video öffnet, die Web-Oberfläche, einen laufenden Scan und jeden anderen Benutzer aushungern kann, während das Abspielen nur eine Ausgabe braucht, die etwas schneller als Echtzeit ist. Der zusätzliche Durchsatz bringt nichts: Auf einem schnellen Host rast er durch Material, das der Betrachter vielleicht nie erreicht.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `TRANSCODE_LIVE_CPU_FRACTION` | `transcodeLiveCpuFraction` | `2` | Begrenzt die Umwandlung auf 1/N der Kerne der Maschine. `2` ist die Hälfte, `1` lässt sie alle benutzen. Nie weniger als ein Kern, egal welche Zahl. Die Begrenzung ist ungefähr statt exakt: Dekodieren, Filtern und Kodieren werden jeweils darauf gehalten, Lesen und Muxen aber nicht. |
| `TRANSCODE_LIVE_READRATE` | `transcodeLiveReadrate` | `2` | Hält die Umwandlung auf dieses Vielfache der Echtzeit, sodass eine Minute Video etwa eine halbe Minute zur Umwandlung braucht. Setze es auf `0`, um so schnell umzuwandeln, wie der Host kann. |
| `TRANSCODE_LIVE_BURST_SECONDS` | `transcodeLiveBurstSeconds` | `30` | Wie viel Video mit voller Geschwindigkeit umgewandelt wird, bevor die Ratenbegrenzung greift, damit das Abspielen sofort startet und der Browser noch einen Puffer vor sich hat. |

Anders als die zwischengespeicherte Kopie läuft die Live-Umwandlung **nicht** mit niedriger Priorität (nice): Jemand sieht ihr zu, sie sollte also Vorrang vor der Arbeit im Hintergrund haben, statt ihr zu weichen.

`TRANSCODE_LIVE_READRATE` und `TRANSCODE_LIVE_BURST_SECONDS` brauchen ein neueres ffmpeg: `-readrate` kam mit ffmpeg 5.0 und `-readrate_initial_burst` mit 6.1. Die Images haben beides. Ein Host, der sein eigenes älteres ffmpeg mitbringt (oder das GPU-Image der Versionen bis 1.4.0, dessen ffmpeg 4.4 war), hat es nicht: Dort haben diese beiden Einstellungen keine Wirkung, und nur `TRANSCODE_LIVE_CPU_FRACTION` gilt. Dafür muss nichts eingestellt werden: Die Option wird einfach nicht übergeben, und die Begrenzung der Kerne gilt weiter.

`TRANSCODE_LIVE_CPU_FRACTION` ist ein Divisor, eine **größere** Zahl bedeutet also weniger Kerne: `4` ist strenger als `2`. Sie zu erhöhen oder die Readrate zu senken macht einen ausgelasteten Server reaktionsfähiger, während ein Video abgespielt wird. Der andere Weg begünstigt die Person, die zuschaut. Wenn ein Video auf einer langsamen Maschine ruckelt, setze zuerst `TRANSCODE_LIVE_CPU_FRACTION` auf `1`: Ein Ruckeln heißt, dass die Umwandlung dem Abspielen nicht voraus bleiben kann, und es ist die Begrenzung der Kerne, die entscheidet, wie schnell sie sein kann. Die Readrate ist eine Obergrenze, die sie nie erreicht hat. Zum Maßstab: Ein Kern wandelt 1080p in 720p mit etwa 1,5-facher Echtzeit um, zwei mit etwa 2-facher, eine Maschine mit wenigen Kernen hat bei 1080p also wenig Spielraum und keinen für einen zweiten Betrachter.

## Größe und Qualität der Vorschaubilder {#thumbnail-size-and-quality}

Jedes Foto bekommt drei WebP-Vorschaubilder: ein großes, standardmäßig 1080 px hoch, das die Fotoansicht zeigt und das die Duplikaterkennung, die Gesichtserkennung und die Suche lesen, und zwei Quadrate von 500 und 250 px, die die Raster der Zeitleiste und der Alben zu Hunderten zeigen. Das große wird mit Qualität 95 kodiert. Die Quadrate werden seit 1.3.0 mit 80 kodiert (davor 95): Sie werden 60–70 % kleiner und lassen sich ein Drittel schneller kodieren, sodass ein Raster weniger Bytes lädt und der Server mehr davon pro Sekunde sendet, für einen Unterschied, der bei ihrer Größe schwer zu sehen ist. Ein Video bekommt ein großes Standbild als Vorschaubild und statt der Quadrate zwei kurze stumme mp4-Vorschauen seiner ersten Sekunden, 500 und 250 px hoch, die die Raster abspielen. <Since version="1.4.0" /> Bei ausgeschalteten animierten Vorschauen (`FEATURE_VIDEO_PREVIEWS` oben oder **Animierte Vorschauen** in der Karte Funktionen) bekommt ein Video stattdessen zwei WebP-Quadrate seines ersten Bildes.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `SQUARE_THUMBNAIL_QUALITY` | `squareThumbnailQuality` | `80` | WebP-Qualität (1–100) der quadratischen Vorschaubilder mit 500 und 250 px. `95` bringt die alte Größe und das alte Aussehen zurück. |
| `BIG_THUMBNAIL_QUALITY` | `bigThumbnailQuality` | `95` | <Since version="1.4.0" /> WebP-Qualität (1–100) des großen Vorschaubilds. |
| `BIG_THUMBNAIL_HEIGHT` | `bigThumbnailHeight` | `1080` | <Since version="1.4.0" /> Höhe in Pixeln (500–4320) des großen Vorschaubilds. Ein Foto, das kleiner ist, wird nie vergrößert. |
| `VIDEO_PREVIEW_SECONDS` | `videoPreviewSeconds` | `5` | <Since version="1.4.0" /> Länge in Sekunden (1–30) der animierten Video-Vorschauen. |
| `VIDEO_PREVIEW_CRF` | `videoPreviewCrf` | `20` | <Since version="1.4.0" /> x264-Qualität (CRF, 0–51) der animierten Video-Vorschauen. Niedriger sieht besser aus und braucht mehr Platz. Je 6 Punkte verdoppeln oder halbieren die Dateigröße etwa. |

Ein Wert außerhalb seines Bereichs wird auf die nächste Grenze gesetzt. Die Vorschaubilder bleiben WebP und die Vorschauen mp4: Jeder Client und die Medienauslieferung des Servers verlassen sich auf diese Formate, es gibt also keine Einstellung für das Format, außer die Vorschauen auszuschalten.

Ein größeres oder höherwertiges großes Vorschaubild sieht in der Fotoansicht schärfer aus, besonders auf einem 4K-Bildschirm, braucht aber mehr Speicherplatz und macht jeden Scan und die Jobs, die es lesen (Gesichter, Suche, Bildbeschreibungen), langsamer. Ein höheres großes Vorschaubild heißt auch, dass weniger RAW-Dateien die Vorschau nutzen können, die ihre Kamera eingebettet hat, und mehr von ihnen durch die langsamere RAW-Umwandlung gehen. Längere Video-Vorschauen brauchen länger in der Herstellung und mehr Platz, und die Raster laden sie vollständig herunter. <Since version="1.7.0" /> Eine Vorschau spielt höchstens 30 Bilder pro Sekunde ab, egal mit wie vielen das Video gefilmt wurde: Ein Zeitlupenclip mit 120 oder 240 fps wurde früher Bild für Bild kodiert, vier- bis achtmal so viel Arbeit für eine Vorschau, die im Raster gleich aussieht, und auf einem langsamen Server konnte es länger dauern als die fünf Minuten, die ffmpeg bekommt.

Diese Einstellungen gelten für Vorschaubilder, die ab dann erzeugt werden: die neu gescannter Fotos und die eines Fotos, das du drehst oder dessen Datei sich auf der Festplatte geändert hat. Vorhandene Vorschaubilder behalten Größe und Qualität, bis sie neu erzeugt werden. Es gibt keinen Job, der jedes Vorschaubild neu erzeugt. Wenn ein großes Vorschaubild mit einer neuen Höhe neu erzeugt wird, werden die Gesichtsrahmen, die auf dem alten gefunden wurden, mit skaliert. Lösche Dateien mit Vorschaubildern nicht von Hand, damit sie neu erzeugt werden: Ein Gesichtsrahmen wird in Pixeln des großen Vorschaubilds gespeichert, auf dem sein Gesicht gefunden wurde, und würde dann nicht mehr zum Gesicht passen.

## Deine eigenen Wörter für Dinge {#your-own-words-for-things}

<Since version="1.5.0" /> Die Wörter, die LibrePhotos in einem Foto für die Alben unter „Dinge“ finden kann, kommen aus einer Liste, die mitgeliefert wird. Ein Admin kann in einer Textdatei weitere hinzufügen, ein Wort oder eine kurze Wendung pro Zeile. Siehe [LibrePhotos neue Dinge beibringen](../user-guide/albums.md#teaching-librephotos-new-things).

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `OPENCLIP_CUSTOM_TAGS` | `$BASE_DATA/protected_media/data_models/openclip_vitb32/custom_tags.txt` | Wo diese Datei liegt. Ohne die Variable liest LibrePhotos `custom_tags.txt` im Ordner des OpenCLIP-Modells. In den Docker-Images ist das `/protected_media/data_models/openclip_vitb32/custom_tags.txt`. Eine fehlende Datei fügt nichts hinzu. |

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Zwischengespeicherte Videoumwandlungen](#cached-video-conversions): Zwei Umwandlungen eines Videos konnten sich eine `.part`-Datei teilen. Ein Video, das gelöscht oder erneut gescannt wurde, während es umgewandelt wurde, konnte deshalb eine halb geschriebene Kopie im Cache hinterlassen, und zwei Wiedergaben im selben Moment konnten beide an der Begrenzung für Gleichzeitigkeit vorbeikommen.

**Bis 1.6.0**

- [Die Dienste für maschinelles Lernen folgen den Schaltern](#the-machine-learning-services-follow-the-switches): Der Aufbau der Liste der Dinge hat den Dienst blockiert. Der Watchdog hat ihn für hängend gehalten und alle paar Minuten neu gestartet, und auf einem langsamen Server wurde der Aufbau nie fertig.

**Bis 1.3.0**

- [Funktionen ausschalten](#turning-features-off): `NEXTCLOUD_ENABLED=t` hat die Nextcloud-Integration auch eingeschaltet. Jetzt zählt es als aus, schreibe also `true`.
