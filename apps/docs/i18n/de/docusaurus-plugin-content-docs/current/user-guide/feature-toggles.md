---
title: "Funktionsschalter"
description: "Funktionsschalter von LibrePhotos"
sidebar_position: 20
---

## Funktionsschalter von LibrePhotos {#librephotos-feature-toggles}

In manchen Fällen willst du bestimmte Funktionen von LibrePhotos ein- oder ausschalten, um Hardware-Ressourcen zu schonen oder um erweiterte Funktionen zu nutzen. Das geht mit der folgenden Tabelle.

Funktionsschalter sind als Umgebungsvariablen umgesetzt, die du einstellen musst, bevor du das Backend startest.

<table>
  <tr>
    <th>Funktion</th>
    <th>Beschreibung</th>
    <th>Status</th>
    <th>Umgebungsvariable</th>
  </tr>
  <tr>
    <td>Eingebettete Medien</td>
    <td>
      Eingebettete Medien aus „Live Photos“ herausholen
    </td>
    <td>🟢</td>
    <td>
      FEATURE_PROCESS_EMBEDDED_MEDIA=true
    </td>
  </tr>
  <tr>
    <td>Video</td>
    <td>
      Videodateien bei einem Scan importieren
    </td>
    <td>🟢</td>
    <td>
      FEATURE_VIDEO=true
    </td>
  </tr>
  <tr>
    <td>Animierte Video-Vorschauen</td>
    <td>
      <Since version="1.4.0" /> Im Fotoraster einen kurzen stummen Clip jedes Videos abspielen
    </td>
    <td>🟢</td>
    <td>
      FEATURE_VIDEO_PREVIEWS=true
    </td>
  </tr>
  <tr>
    <td>Gesichtserkennung</td>
    <td>
      Gesichter in deinen Fotos finden
    </td>
    <td>🟢</td>
    <td>
      FEATURE_FACE_DETECTION=true
    </td>
  </tr>
  <tr>
    <td>Gesichter in Videos</td>
    <td>
      <Since version="1.5.0" /> Gesichter in einigen Einzelbildern quer durch jedes Video finden, nicht nur in seinem ersten Bild
    </td>
    <td>🟢</td>
    <td>
      FEATURE_FACE_DETECTION_IN_VIDEOS=true
    </td>
  </tr>
  <tr>
    <td>Tiere und Pflanzen (Natur-Paket)</td>
    <td>
      <Since version="1.9.0" /> Ein zweites Bildmodell herunterladen, das Tiere und Pflanzen für Smart Tags unterscheidet; aus, bis ein Admin es hinzufügt
    </td>
    <td>🟢</td>
    <td>
      FEATURE_NATURE_PACK=true
    </td>
  </tr>
  <tr>
    <td>Gesichtergruppierung</td>
    <td>
      Die gefundenen Gesichter zu Personen gruppieren, die du benennen kannst
    </td>
    <td>🟢</td>
    <td>
      FEATURE_FACE_CLUSTER=true
    </td>
  </tr>
  <tr>
    <td>Bildbeschreibungen</td>
    <td>
      Fotos mit einer automatisch erzeugten Bildbeschreibung beschreiben
    </td>
    <td>🟢</td>
    <td>
      FEATURE_IMAGE_CAPTIONING=true
    </td>
  </tr>
  <tr>
    <td>Umgekehrte Geokodierung</td>
    <td>
      GPS-Koordinaten in Ortsnamen umwandeln
    </td>
    <td>🟢</td>
    <td>
      FEATURE_REVERSE_GEOCODING=true
    </td>
  </tr>
  <tr>
    <td>Dinge (Szenenerkennung)</td>
    <td>
      Erkennen, was auf Fotos zu sehen ist (Strand, Küche, Sonnenuntergang, ...), für die Alben der Dinge
    </td>
    <td>🟢</td>
    <td>
      FEATURE_SCENE_CLASSIFICATION=true
    </td>
  </tr>
</table>

Alle diese Funktionen sind standardmäßig an. Unter [Umgebungsvariablen](../installation/environment-variables.md) steht, was das Ausschalten jeder einzelnen tatsächlich stoppt, und welche `.env`-Schlüssel dazu im mitgelieferten Compose-Setup gehören.

Wenn du Gesichtserkennung, Bildbeschreibungen oder Dinge ausschaltest, startet auch der passende Dienst für maschinelles Lernen nicht, sein Modell wird also nie geladen und nie vom Watchdog neu gestartet. Daher kommt der Speicher, den diese Schalter tatsächlich sparen. (Seit 1.2.0. Bei 1.1.0 stoppen die Schalter die Verarbeitung, aber die Dienste starten trotzdem.)

<Since version="1.4.0" /> Wenn du die Gesichtserkennung oder die Bildbeschreibungen ausschaltest, werden auch ihre Modell-Downloads übersprungen: Der Job **Modelle herunterladen** holt das Modell für die Gesichtserkennung und das Modell für Bildbeschreibungen nicht mehr, und nach einem Scan wartet nichts auf sie. Das spart Speicherplatz, und ein Server ohne Internet scheitert nicht mehr an einem Download für ein Modell, das er nie benutzt. Wenn du die Funktion wieder einschaltest, wird das Modell dann heruntergeladen: Das Speichern der Seiteneinstellungen startet den Download, ebenso der nächste Scan. <Since version="1.9.0" /> Das Modell für Bildbeschreibungen wartet, bis jemand eine Bildbeschreibung anfordert. Modelle, die schon heruntergeladen wurden, bleiben auf dem Datenträger. Lösche ihren Ordner unter `data_models/` von Hand, wenn du den Platz zurückhaben willst (siehe [Offline-Nutzung](./offline-setup.md#step-2-place-the-models-in-the-correct-location), wo jedes liegt).

### Schalter in den Seiteneinstellungen {#site-settings-switches}

<Since version="1.4.0" /> Jede Funktion in der Tabelle außer **Eingebettete Medien** hat auch einen Schalter in der Karte **Funktionen**, unter **Kontomenü > Administration > Seiteneinstellungen**, den ein Admin umlegen kann, ohne etwas neu zu starten. Die beiden Ebenen wirken so zusammen:

- Eine Umgebungsvariable, die auf `false` steht, ist ein hartes Aus. Die Funktion bleibt aus, egal was die Seiteneinstellungen sagen, und ihr Schalter in der Karte Funktionen ist deaktiviert, mit einer Markierung **Gesperrt** und dem Namen der Variablen. Um die Funktion einzuschalten, ändere die Variable in deiner Compose-Datei oder `.env` und starte neu.
- Solange die Umgebungsvariable eine Funktion erlaubt (der Standard), entscheidet ihr Schalter. Anfangs sind alle an, außer <Since version="1.9.0" /> **Tiere und Pflanzen**, das ein Admin hinzufügt.

| Funktion | Name in der Karte Funktionen | Seiteneinstellung |
| --- | --- | --- |
| Video | Videos | `VIDEO_ENABLED` |
| Animierte Video-Vorschauen | Animierte Vorschauen, unter Videos | `VIDEO_PREVIEWS_ENABLED` |
| Gesichtserkennung | Gesichtserkennung | `FACE_DETECTION_ENABLED` |
| Gesichter in Videos | Gesichter in Videos, unter Gesichtserkennung | `FACE_DETECTION_IN_VIDEOS_ENABLED` |
| Gesichtergruppierung | Gesichtergruppierung | `FACE_CLUSTER_ENABLED` |
| Bildbeschreibungen | Bildbeschreibungen | `IMAGE_CAPTIONING_ENABLED` |
| Umgekehrte Geokodierung | Ortsnamen | `REVERSE_GEOCODING_ENABLED` |
| Dinge (Szenenerkennung) | Dinge | `SCENE_CLASSIFICATION_ENABLED` |
| Tiere und Pflanzen (Natur-Paket) | Tiere und Pflanzen | `NATURE_PACK_ENABLED` |

Ein Schalter speichert, sobald du ihn umlegst, wie die anderen Seiteneinstellungen. Eine Änderung gilt für die nächste Datei, das nächste Foto oder den nächsten Job. Die Hintergrund-Worker brauchen bis zu eine Minute, um sie zu sehen, ebenso der Watchdog, der die Dienste für Gesichtserkennung und Bildbeschreibungen startet und stoppt. Wenn du eine Funktion ausschaltest, werden die Gesichter, Bildbeschreibungen, Dinge oder Ortsnamen, die sie schon erzeugt hat, nicht gelöscht.

### Tiere und Pflanzen (Natur-Paket) {#nature-pack}

<Since version="1.9.0" /> [Smart Tags](./tags.md#smart-tags) lernen aus demselben Bildmodell wie die Suche. Es kennt „einen Vogel“ gut, verwechselt aber Habicht und Bussard. Das Natur-Paket fügt ein zweites Modell hinzu, BioCLIP-2, das auf dem Stammbaum des Lebens trainiert wurde und Arten unterscheidet. Es ist aus, bis ein Admin es hinzufügt, weil es etwa 300 MB herunterlädt und bei jedem Scan etwas Zeit braucht.

In der Karte **Funktionen** zeigt die Zeile **Tiere und Pflanzen** eine Download-Schaltfläche mit der Größe. Ein Klick lädt das Modell herunter; die Zeile zeigt dann den Fortschritt und schließlich **Installiert**. Danach schaut LibrePhotos sich die Fotos an, die es schon als Tier oder Pflanze erkannt hat (ein **Ding** wie Vogel, Hund, Blume oder Baum), in einer Familienbibliothek etwa jedes zwanzigste Foto, und nach jedem Scan auch die neuen. Der Job heißt **Tier- und Pflanzenfotos ansehen** und braucht etwa 0,8 Sekunden Rechenzeit pro Foto: 10.000 Fotos mit 500 Tieren und Pflanzen dauern etwa 7 Minuten. Solange er läuft, belegt das Modell etwa 750 MB Arbeitsspeicher; nach zwei Minuten ohne Arbeit wird es entladen.

Ein Smart Tag nimmt das Natur-Modell von selbst, sobald mindestens 8 von 10 seiner Fotos angesehen wurden; jeder andere Tag bleibt beim Suchmodell. Du musst nichts auswählen.

Das Menü **⋯** der Zeile hat **Ausschalten** und **Entfernen**. **Ausschalten** schaut keine neuen Fotos mehr an und behält das Modell und was es gefunden hat: Ein Tag, der es nutzt, funktioniert weiter, und Einschalten braucht keinen neuen Download. **Entfernen** löscht das Modell und was es gefunden hat; die Tags, die es genutzt haben, lernen neu aus dem Suchmodell. Fotos, die ein Tag selbst hinzugefügt hat, können dann wieder herausfallen, wenn das Suchmodell sie nicht findet.

Die Modellgewichte stehen unter der MIT-Lizenz; einige der Fotos, mit denen es trainiert wurde, dürfen nur nicht-kommerziell genutzt werden. `FEATURE_NATURE_PACK=false` sperrt die Zeile für die ganze Installation.

### Animierte Video-Vorschauen {#animated-video-previews}

<Since version="1.4.0" /> Standardmäßig spielt das Fotoraster einen kurzen stummen Clip jedes Videos ab, während du darauf zeigst, und ein Scan kodiert zwei solche Clips pro Video (500 und 250 px hoch, `VIDEO_PREVIEW_SECONDS` lang). Bei einer großen Bibliothek mit hochauflösenden Videos macht dieses Kodieren den größten Teil der Scan-Zeit und des Platzes aus, den Video-Vorschaubilder belegen. Schalte **Animierte Vorschauen** aus, den Schalter unter **Videos** in der Karte Funktionen. Dann macht ein Scan stattdessen zwei WebP-Standbilder vom ersten Bild jedes Videos, aus dem großen Vorschaubild, das er ohnehin macht: kein Lauf von ffmpeg und einige zehn Kilobyte pro Video, wo die Clips oft Hunderte brauchen. Das Raster zeigt dann das Standbild mit dem Wiedergabesymbol und der Länge in der Ecke, ein Video sieht also weiterhin wie ein Video aus, und beim Öffnen wird das ganze Video wie bisher abgespielt. Der Schalter ist deaktiviert, solange **Videos** aus ist.

Videos, die schon eine animierte Vorschau haben, behalten sie: Wenn du den Schalter ausschaltest, ändert sich auf dem Datenträger nichts. **Erneut scannen** (im Aufklappmenü neben **Scannen**) gibt jedem Video die Art von Vorschau, die der Schalter verlangt. Ein erneuter Scan, nachdem du den Schalter ausgeschaltet hast, löscht also die Clips und gibt ihren Platz frei, und einer, nachdem du ihn wieder eingeschaltet hast, kodiert die Clips noch einmal.

<Since version="1.5.0" /> Bis 1.4.0 lud jedes sichtbare Video seinen Clip, und die Standbilder wurden nur bei ausgeschaltetem Schalter gemacht.

Bei eingeschaltetem Schalter macht ein Scan die beiden WebP-Standbilder auch. Das Raster zeigt das Standbild eines Videos mit seiner Länge, bis du den Zeiger darauf ruhen lässt (oder es mit der Tastatur erreichst): Erst dann lädt und spielt sein Clip, und er hält an, wenn du weitergehst. Eine Seite voller Videos lädt so kleine Bilder statt eines Videoplayers für jedes davon. Handys und Tablets zeigen das Standbild, weil es keinen Zeiger gibt, der ruhen könnte. Wenn auf deinem Gerät reduzierte Bewegung eingestellt ist, spielt das Raster die Clips nie ab. Die Videos, die vor 1.5.0 hinzugefügt wurden, bekommen ihre Standbilder vom Job [Video-Vorschaubilder erstellen](./job-system.md#make-video-posters), der nach dem Update von selbst läuft. Bis dahin spielen sie ihren Clip wie bisher ab.

<Since version="1.7.0" /> Ein Clip, den ffmpeg nicht innerhalb von fünf Minuten kodieren kann, etwa ein langes Zeitlupenvideo auf einem langsamen Server, lässt die Vorschaubilder des Videos nicht mehr fehlschlagen: Das Video behält sein Standbild im Raster, das Protokoll sagt, dass es keine animierte Vorschau bekommen hat, und der Scan läuft weiter. Ein **Erneut scannen** versucht den Clip noch einmal.

Gesichtserkennung, Bildbeschreibungen und Dinge laufen mit einem Modell für maschinelles Lernen. Unter jedem dieser Schalter sagt eine Zeile, ob sein Modell bereit ist. Fehlt ein Modell, startet das Speichern eines Schalters den Job **Modelle herunterladen**, und die Zeile zeigt seinen Fortschritt mit einem Link zum Job. Schlägt der Download fehl, sagt die Zeile das und bietet **Erneut versuchen** an.

:::note Eingebettete Medien
Der Schalter **Eingebettete Medien** wird nur beim ersten Import einer Datei geprüft. Wenn du ihn bei einer Bibliothek einschaltest, die schon gescannt wurde, wird für die Fotos, die schon da sind, nichts herausgeholt, auch nicht mit **Alle Fotos erneut scannen**, das die Extraktion für Dateien überspringt, die es schon importiert hat. Nur Dateien, die danach hinzukommen, sind betroffen. Wenn du ihn ausschaltest, werden Clips, die schon herausgeholt wurden, nie entfernt: Sie bleiben unter `protected_media/embedded_media/` auf dem Datenträger.
:::

#### Legende {#legend}

<table>
  <tr>
    <td>🟢</td>
    <td>Umgesetzt</td>
  </tr>
  <tr>
    <td>🔴</td>
    <td>Geplant, nicht umgesetzt</td>
  </tr>
  <tr>
    <td>🟡</td>
    <td>In Arbeit</td>
  </tr>
  <tr>
    <td>⚪</td>
    <td>Nicht geplant</td>
  </tr>
</table>

## Schalter in den Seiteneinstellungen {#switches-in-site-settings}

Neben der Karte Funktionen [oben](#site-settings-switches) werden einige Funktionen durch die Wahl eines Modells in der App geschaltet, unter **Kontomenü > Administration > Seiteneinstellungen**. Eine Änderung dort gilt ohne Neustart.

- **Modell für Bildbeschreibungen**: **Keine** schaltet die automatischen Bildbeschreibungen aus. <Since version="1.4.0" /> Außerdem bleibt der Dienst für Bildbeschreibungen gestoppt, und das Modell für Bildbeschreibungen wird nicht heruntergeladen. Siehe [Bildbeschreibungen](./image-captioning.md). Die Variable `FEATURE_IMAGE_CAPTIONING` oben schaltet sie stattdessen für die ganze Installation aus.
- **Modell für Texterkennung (OCR)**: **Keine** schaltet die Texterkennung aus und hält ihren Dienst gestoppt. <Since version="1.9.0" /> `PP-OCRv6 Small` ist der Standard, bis 1.8.0 war es **Keine**. Text, der schon gelesen wurde, bleibt durchsuchbar. Siehe [Texterkennung (OCR)](./text-recognition.md#turning-it-off).
- **Kartenkacheln**: **Keine (Karte ausblenden)** blendet die Karten aus, sodass Kartenhintergründe nie von einem fremden Server geladen werden. Siehe [Seiteneinstellungen](./settings/admin-area.md#site-settings).

Single Sign-on ist kein Funktionsschalter: Es wird in der Gruppe **Single Sign-on** derselben Karte Seiteneinstellungen eingeschaltet, sobald ein Identitätsanbieter eingerichtet ist. Siehe [Single Sign-on](./settings/single-sign-on.md).

## Mit minimalem maschinellem Lernen laufen {#minimal-machine-learning}

<Since version="1.4.0" /> Auf einem kleinen Server oder einem ohne Internetzugang kannst du das maschinelle Lernen ausschalten, das du nicht brauchst. Stelle diese in deiner `.env` ein (oder mit den Schaltern der Seiteneinstellungen oben):

- `FEATURE_FACE_DETECTION=false`: keine Gesichtserkennung, kein Dienst zur Gesichtserkennung, kein Download des Modells zur Gesichtserkennung.
- `FEATURE_IMAGE_CAPTIONING=false` (oder **Modell für Bildbeschreibungen** auf **Keine**): keine automatischen Bildbeschreibungen, kein Dienst für Bildbeschreibungen, kein Download des Modells für Bildbeschreibungen (etwa 370 MB, sonst mit der ersten Bildbeschreibung).
- `FEATURE_SCENE_CLASSIFICATION=false`: keine Tags für die Alben der Dinge.
- Setze **Modell für Texterkennung (OCR)** auf **Keine**: kein OCR-Dienst und kein Download eines OCR-Modells.

Was weiter läuft und weiter heruntergeladen wird: OpenCLIP ViT-B/32 (etwa 600 MB). Es erzeugt die Embeddings hinter der semantischen Suche und den ähnlichen Fotos. Der Dienst `tags` läuft also auch bei ausgeschalteten Dingen weiter, und dafür gibt es keinen Schalter. Auch die Dienste für Vorschaubilder, EXIF und Ähnlichkeit laufen weiter. Sie enthalten keine großen Modelle. Es gibt kein separates Image ohne die Laufzeit für maschinelles Lernen.
