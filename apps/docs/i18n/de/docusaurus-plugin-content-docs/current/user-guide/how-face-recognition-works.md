---
title: "So funktioniert die Gesichtserkennung"
description: "Wie LibrePhotos Gesichter in Fotos und Videos findet, gruppiert und Namen vorschlägt."
---

Du brauchst diese Seite nicht, um Personen zu benennen. Sie erklärt Schritt für Schritt, was LibrePhotos mit deinen Fotos macht. Um Personen zu benennen, fang mit [Gesichtserkennung](face-recognition.md) an.

## Gesichtserkennung {#face-detection}

Gesichter werden mit [InsightFace](https://github.com/deepinsight/insightface) erkannt. Dessen Erkennung (SCRFD) findet die Gesichter auf jedem Foto und liefert für jedes gesehene Gesicht einen Rahmen. Sie ersetzt die älteren dlib-Erkennungen. Deshalb gibt es keine Wahl mehr zwischen `hog` und `cnn`. Für alle wird eine einzige Erkennung genutzt.

Fotos, die schon XMP-`RegionInfo`-Gesichtsbereiche in der Datei oder ihrer XMP-Sidecar-Datei haben, werden zuerst gelesen. Solche Bereiche schreiben zum Beispiel digiKam, Lightroom oder XnView. Jeder Bereich mit `Type="Face"` und brauchbaren Koordinaten wird so übernommen. Trägt der Bereich einen `Name`, wird die passende Person angelegt und das Gesicht automatisch benannt. Die InsightFace-Erkennung schaut sich das Foto trotzdem an, denn andere Fotoprogramme speichern Bereiche meist nur für die Gesichter, die jemand dort markiert hat. Ein erkanntes Gesicht, das sich mit einem Bereich überschneidet, ist dasselbe Gesicht. Es wird nicht noch einmal hinzugefügt, und es bekommt seine ArcFace-Einbettung. Jedes andere erkannte Gesicht wird wie üblich hinzugefügt. Bereiche ohne überschneidende Erkennung bekommen ihre Einbettung beim nächsten Training oder erneuten Scan. So funktionieren Gruppierung und Klassifizierung auch bei ihnen normal.

<Since version="1.7.0" /> Ein Foto, dessen Datei nicht mehr bekannt ist, etwa weil die Datei während des Gesichtsscans gelöscht wurde, bekommt die Gesichter, die die Erkennung in seiner Vorschau findet. Seine Gesichtsbereiche werden nicht gelesen.

<Since version="1.5.0" /> Die Erkennung speichert jedes Gesicht, das sie findet. Außer du stellst unter [Einstellungen](./settings/index.md#face-options) → Personen, Dinge und Suche → Erweitert eine Größe unter **Kleine Gesichter auslassen** ein. Dann werden bei neuen Scans Gesichter übersprungen, die kleiner sind als dieser Anteil der kürzeren Seite des Fotos. Gesichtsbereiche aus der Datei bleiben immer erhalten.

## Gesichter in Videos {#faces-in-videos}

<Since version="1.5.0" /> Ein Video wird nicht nur auf seinem ersten Bild gelesen, dem Bild, das seine Vorschau zeigt. Der Gesichtsscan liest auch bis zu 8 Bilder, verteilt von 5 % bis 95 % des Videos (höchstens eines pro Sekunde, deshalb bekommt ein kurzer Clip weniger), und sucht darin nach Gesichtern. Eine Person, die auf mehreren Bildern zu sehen ist, bekommt für das Video ein einziges Gesicht, das größte, das gefunden wurde. Ein Gesicht, das einem Gesicht des Videos schon ähnlich sieht (dem vom ersten Bild oder einem, das ein früherer Scan gefunden hat), ist dieselbe Person und wird nicht noch einmal hinzugefügt. Das Video erscheint dann im Album dieser Person, sobald das Gesicht benannt oder erkannt ist. Videos, die kürzer als 2 Sekunden sind oder deren Länge der Scan nicht lesen konnte, werden wie bisher nur auf dem ersten Bild gelesen.

Das Lesen der Bilder kostet ein paar Sekunden pro Video, bei einem langen Video höchstens zwei Minuten. Willst du Videos nur auf dem ersten Bild scannen, schalte **Gesichter in Videos** unter **Gesichtserkennung** in der Karte Funktionen aus (siehe [Funktionsschalter](./feature-toggles.md#site-settings-switches)).

### Ein Video dort öffnen, wo ein Gesicht erscheint {#open-a-video-where-a-face-appears}

<Since version="1.5.0" /> Ein Gesicht, das auf einem späteren Bild gefunden wurde, zeigt seine Zeit im Video, zum Beispiel **▶ 0:42**, in der Ecke seiner Vorschau auf der Seite Gesichter. Öffnest du das Foto von diesem Gesicht (**Foto anzeigen**), startet das Video eine Sekunde vor diesem Zeitpunkt. Ein Hinweis über dem Video sagt das einige Sekunden lang: „Ab 0:42 gestartet, wo Anna zu sehen ist“. Dazu gibt es den Knopf **Von Anfang an abspielen**. Auf der Seite einer Person zeigt ein Video, in dem die Person später erscheint, diese Zeit in der Ecke seiner Kachel. Es öffnet sich dort ebenfalls. <Since version="1.8.0" /> Von der Seite Gesichter aus öffnet sich das Video jetzt angehalten in der Sekunde des Gesichts, mit markiertem Gesicht (siehe [Ein Gesicht auf seinem Foto prüfen](face-suggestions.md#check-a-face-on-its-photo)), und **Von Anfang an abspielen** spielt es ab 0:00. Ein Video, das man an anderer Stelle öffnet, etwa aus der Zeitleiste oder einem Album, startet wie bisher bei 0:00.

In der Liste **Personen** der Seitenleiste hat ein Gesicht aus einem späteren Bild neben seinem Namen einen Zeitknopf. Klicke darauf, um das Video ab dieser Stelle abzuspielen. Wird das Video beim Abspielen gerade umgewandelt (siehe [Im Video springen](./photo-viewer.md#seeking-in-videos)), kann der Player nicht vorspringen. Der Hinweis sagt dann, wo das Gesicht ist, und dass das Video nur von Anfang an abspielbar ist.

Ein Gesicht aus einem späteren Bild hat sein Vorschaubild und seine Einbettung aus dem Scan, denn das Bild selbst wird nicht aufbewahrt. **Weitere Fotos dieser Personen finden** kodiert es nicht noch einmal. Ein verlorenes Vorschaubild wird nicht neu geschnitten. **Namen von Personen in deine Fotodateien schreiben** schreibt es nicht als Gesichtsbereich in das Video. Sein Rahmen liegt in einem anderen Bild als dem, das andere Programme zeigen würden.

## Gesichtsqualität {#face-quality}

Momentan wird, welche Erkennungsmethode wir auch nutzen, immer etwas als Gesicht erkannt, das gar keins ist. Der Benutzer muss diese Gesichter von Hand löschen. Künftig soll ein neuer Klassifikator bestimmen, ob es ein Gesicht ist und wie wahrscheinlich das ist.

<Since version="1.9.0" /> Jedes Gesicht behält drei Messwerte. Sie helfen, echte Gesichter von Fehlerkennungen, Fremden im Hintergrund und schlechten Vorschaubildern zu unterscheiden:

- **Sicherheit des Detektors**: wie sicher sich der Detektor war, dass in seinem Rahmen ein Gesicht ist, von 0,5 (dem niedrigsten Wert, den er behält) bis 1. Gesichter mit einem niedrigen Wert sind öfter gar keine Gesichter. Jedes Modell für Gesichtserkennung hat seinen eigenen Detektor, der anders bewertet. Vergleiche den Wert deshalb nur zwischen Gesichtern, die mit demselben Modell gefunden wurden.
- **Schärfe**: wie scharf das Vorschaubild des Gesichts ist. Gemessen wird die Varianz des Laplace-Filters über das Vorschaubild in Graustufen, skaliert auf 112 × 112 Pixel. Verwackelte und unscharfe Gesichter bekommen niedrige Werte, ebenso sehr kleine Gesichter, deren Vorschaubilder auf diese Größe vergrößert werden. Nach oben gibt es keine Grenze.
- **Relative Größe**: die Höhe des Gesichts als Anteil der kürzeren Seite des Fotos, dasselbe Maß wie bei **Kleine Gesichter auslassen**. 0,04 ist ein Gesicht, das 4 % so hoch ist wie diese Seite. Auf einem Foto im Hochformat kann ein Gesicht höher sein, als das Foto breit ist. Der Wert kann dann über 1 liegen.

Die Seite Gesichter zeigt sie noch nicht an und sortiert noch nicht danach. Die Gesichtsliste der API liefert sie mit jedem Gesicht (`det_score`, `sharpness` und `relative_size` bei `GET /api/faces/`, leer, wo ein Gesicht keinen Wert hat).

Gesichter, die vor 1.9.0 gefunden wurden, haben zunächst keinen der drei Werte. Einmal nach dem Update gibt der Job **Gesichter vermessen** jedem Gesicht, das noch keine hat, seine Schärfe und seine relative Größe, aus seinem Vorschaubild und seinem Rahmen. Den Gesichtsdienst braucht er dafür nicht (siehe [Gesichter vermessen](./job-system.md#measure-faces)). Die Sicherheit des Detektors braucht den Detektor: [Gesichter erneut scannen](face-recognition.md#re-scan-faces) oder **Gesichter erneut erkennen** für einige Fotos gibt sie jedem Gesicht, das dabei wiedergefunden wird. Nach einem Wechsel des Modells für Gesichtserkennung ersetzt sie dort die Sicherheit des früheren Modells. Ein Gesicht aus den Gesichtsbereichen deiner Datei bekommt die Sicherheit der Erkennung an derselben Stelle. Ein Gesicht, das du eingezeichnet hast, bekommt die Sicherheit des Gesichts, das in deinem Rahmen gefunden wurde. Ein Rahmen, der bleibt, wie du ihn gezeichnet hast, hat keine, bis ein späterer Scan des Fotos dort ein Gesicht findet. Ein Gesicht aus einem späteren Bild eines Videos hat seine relative Größe in diesem Bild. Wurde es vor 1.9.0 gefunden, bekommt es keine, denn das Bild wird nicht aufbewahrt.

Drehst oder bearbeitest du ein Foto, wird die relative Größe jedes Gesichts auf dem neuen Bild neu gemessen. Neue Vorschaubilder in einer anderen Größe, aber derselben Form behalten sie. Werden die Vorschaubilder eines Fotos ohne Bearbeitung in einer anderen Form neu erstellt, bleiben die Rahmen seiner Gesichter, wo sie waren, und ihre relative Größe wird geleert.

## Gesichtserkennung {#face-recognition}

Für jedes erkannte Gesicht entsteht eine 512-dimensionale [ArcFace](https://github.com/deepinsight/insightface)-Einbettung. Dadurch lassen sich Gesichter miteinander vergleichen. Welches Modell genutzt wird, wählst du unter **Administration → Seiteneinstellungen → Modell für Gesichtserkennung**. Kleine Pakete (wie das Standardpaket `buffalo_sc`) sind schneller und brauchen weniger Speicher. Große Pakete (`buffalo_l`, `antelopev2`) sind genauer, brauchen aber mehr Speicher.

:::warning Modell später wechseln
Ein Wechsel des Modells betrifft nur Gesichter, die noch keine Einbettung haben. Gesichter, die schon kodiert wurden, behalten die Einbettung des bisherigen Modells. **Weitere Fotos dieser Personen finden** kodiert nur Gesichter ohne Einbettung neu. **Gesichter erneut scannen** überspringt Gesichter, die sich mit gespeicherten überschneiden. Einbettungen aus verschiedenen InsightFace-Paketen sind nicht vergleichbar, auch wenn alle 512-dimensional sind. Bis jedes Gesicht neu kodiert ist, mischen Gruppierung und Klassifizierung deshalb zwei Einbettungsräume. Um heute ganz auf ein anderes Paket umzustellen, musst du die betroffenen Gesichter löschen und neu scannen.
:::

:::note Upgrade von einer älteren Version
Ältere Versionen von LibrePhotos nutzten dlib mit 128-dimensionalen Kodierungen. Beim Upgrade auf die ArcFace-Engine werden diese alten Kodierungen und die vorhandenen Gesichtsgruppen automatisch gelöscht. Sie sind mit den neuen 512-dimensionalen Einbettungen nicht kompatibel. Führe einfach einmal **Weitere Fotos dieser Personen finden** / **Gesichter erneut scannen** aus. Dann werden deine Gesichter mit dem neuen Modell neu kodiert.
:::

## Gesichtsgruppierung {#face-clustering}

Gruppierung löst das Problem eines Systems, in dem es noch keine benannten Personen gibt. Benutzer bekommen so Gruppen, die sie benennen können. Sie müssen nicht viele Gesichter einzeln durchgehen. Die Gruppierung ist stabil. Das heißt, du bekommst dieselben Gruppen, wenn du dieselben Daten hineingibst. Benennungen gehen nicht in den Gruppierungsalgorithmus selbst ein. Die Kodierungen werden gleich gruppiert, egal welche Gesichter du schon benannt hast. Die Benennungen verändern aber, welche Gruppen herauskommen: Jede Gruppe, die mindestens ein benanntes Gesicht enthält, wird in einen Cluster pro benannter Person aufgeteilt. Es entsteht also keine neue unbekannte Gruppe, die du erst noch benennen musst.

Willst du die Gruppierung selbst ändern, Bilder hinzufügen, falsche Gesichter löschen oder die Einstellungen der Gruppierung ändern, geh zu **[Einstellungen](./settings/index.md#face-options) → Personen, Dinge und Suche → Erweitert**:

- **Gesichter für eine Gruppe** (Standard **Automatisch**): die kleinste Gruppe, die der Algorithmus als Cluster behandelt. **Automatisch** gilt auch, wenn der gespeicherte Wert 0 oder 1 ist. Der Wert wächst von 2 auf 4, 8 und 16, sobald deine Bibliothek 1.000, 10.000 und 100.000 kodierte Gesichter überschreitet.
- **Wie streng die Gruppen sind** (Standard **1**): wie vorsichtig die Gruppierung ist. Ein höherer Wert ist vorsichtiger und lässt mehr Gesichter ohne Gruppe.
- **Gruppen zusammenführen, die wie dieselbe Person aussehen** (Standard **0.95**, angezeigt als „Normal“): wie leicht nahe Cluster zusammengeführt werden. Ein höherer Wert führt mehr Cluster zusammen. Die Gruppierung vergleicht Gesichtskodierungen, die auf die Länge 1 skaliert sind. Zwei Gesichter liegen dann zwischen 0 und 2 auseinander, zwei Fotos derselben Person etwa bei 0,9. **Klein** bis **Sehr hoch** (0,9 bis 1,05) führen immer mehr Cluster einer Person zusammen. **Sehr hoch** kann auch Menschen, die sich ähneln, wie Geschwister, in einen Cluster stecken.

<Since version="1.8.0" /> In einer großen Bibliothek werden **Ähnliche Gesichter finden** und der Job **Weitere Fotos der Personen finden, die du benannt hast** danach jetzt mit dem Speicher fertig, den ein Hintergrund-Worker nutzen darf.

Um die Gruppierung zu verbessern, kann man sehr ähnliche Gesichter zusammenfassen, zum Beispiel aus einer Serie oder einem Fotoshooting. So werden nicht zu viele kleine Bilder gruppiert.

## Zusammenführen von Gesichtsgruppen {#face-cluster-merging}

Wir könnten einen Klassifikator trainieren, der Gesichter aufgrund früherer Zusammenführungen zusammenführt. Das könnte die Cluster noch besser machen.

## Gesichtsklassifizierung {#face-classification}

Die Klassifizierung ordnet unbekannte Gesichter schon bekannten Personen zu. Anders als die Gruppierung, die alle Gesichter von Grund auf ordnet, berücksichtigt die Klassifizierung deine bisherigen Benennungen. Sie versucht nur, Gesichter zu Personen zuzuordnen, die du schon bestimmt hast. Dadurch ist sie bei großen Beständen, in denen die meisten Personen schon bekannt sind, deutlich genauer. Auf der Seite Gesichter kannst du zwischen den Ergebnissen der Gruppierung und der Klassifizierung wählen (**Alle** oder **Personen mit Namen** unter **Anzeigen** im Filter). Außerdem siehst du die Wahrscheinlichkeit jeder Zuordnung. Die Wahrscheinlichkeiten der Klassifizierung werden zusammen mit denen der Gruppierung gespeichert. So kannst du beide Verfahren vergleichen.

## Namen von anderen Benutzern {#shared-names}

<Since version="1.10.0" /> Wenn ein anderer Benutzer [seine Namen mit dir teilt](./sharing.md#sharing-names), vergleicht LibrePhotos deine Gesichter ohne Namen mit den Personen, die er benannt hat. Das geschieht auf eurem Server, und du siehst einen Namen nur, wenn er zu einem deiner eigenen Fotos passt.

- Ein Gesicht, das eindeutig dieselbe Person ist, bekommt den Namen vorgeschlagen, auch wenn es dein einziges Foto von ihr ist.
- Ein weniger eindeutiges Gesicht bekommt ihn, wenn die [Gruppe](#face-clustering), in der es ist, dieser Person ähnlich sieht und das Gesicht selbst nicht zu verschieden ist.
- Personen, die du selbst benannt hast, bleiben außen vor. Das gilt nicht für jemanden, den du mit einem **Ja** benannt hast: Die anderen Gesichter unter diesem Namen bleiben, bis du sie beantwortest. Deine eigenen Vorschläge gehen vor.
- Gesichter werden nur verglichen, wenn dasselbe Modell zur Gesichtserkennung beide Embeddings erstellt hat. Nach einem Wechsel des Modells bekommen ältere Gesichter keine geteilten Namen, bis du sie löschst und neu scannst (siehe die Warnung unter [Gesichtserkennung](#face-recognition)).

Die Grenzen sind streng, denn ein Fremder mit falschem Namen ist schlimmer als ein fehlender Vorschlag. In einem Test mit öffentlichen Fotos bekamen etwa 99 % der Gesichter den richtigen Namen und etwa 1 von 2.000 Fremden einen falschen. Verwandte, die sich ähnlich sehen, und kleine Kinder können häufiger verwechselt werden. Deshalb bekommt nichts einen Namen ohne dein **Ja**.

Ein neuer Name kommt etwa eine Minute, nachdem er vergeben wurde, an, und neue Fotos werden verglichen, sobald ihre Gesichter gefunden sind. Für beides ist **Weitere Fotos dieser Personen finden** nicht nötig.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Gesichtsgruppierung](#face-clustering): Das Speichern der Gruppen lud alle Gesichter, die in keine Gruppe passen, auf einmal, oft die meisten Gesichter der Bibliothek. In einer Bibliothek mit etwa 200.000 Gesichtern wurde der Worker deshalb nach Stunden des Gruppierens über seiner Speichergrenze gestoppt, und der Job schlug einen Tag später mit „Job made no progress for 24 hours“ fehl ([#3257](https://github.com/LibrePhotos/librephotos/issues/3257)). In der Windows-App und bei anderen SQLite-Installationen schlug derselbe Schritt mit „too many SQL variables“ fehl, sobald es mehr als 32.766 solche Gesichter waren.

**Bis 1.6.0**

- [Gesichtserkennung](#face-detection): Ein Foto, dessen Datei nicht mehr bekannt war, ist beim Gesichtsscan fehlgeschlagen und wurde bei jedem Lauf erneut versucht.

**Bis 1.4.0**

- [Gesichter in Videos](#faces-in-videos): Nur das erste Bild eines Videos wurde gelesen. Nach dem Update liest der nächste Gesichtsscan (nach einem Fotoscan oder **Gesichter scannen** auf der Seite Bibliothek) die übrigen Bilder jedes Videos einmal. Die Gesichter, die die Videos schon haben, bleiben, wie sie sind.

**Bis 1.3.0**

- [Gesichtserkennung](#face-detection): Ein Foto mit auch nur einem Gesichtsbereich wurde gar nicht an die Erkennung gegeben. Die anderen Personen darauf wurden deshalb nie gefunden, auch nicht von **Gesichter erneut scannen**. Führe nach dem Update einmal **Gesichter erneut scannen** aus, um sie zu finden.
- [Gesichtserkennung](#face-detection): Die Gesichtsbereiche eines HEIC- oder AVIF-Fotos, dessen EXIF-Ausrichtung nicht zur eigenen Drehung der Datei passt (zum Beispiel weil es in einer früheren Version mit **In Mediendatei speichern** gedreht wurde), wurden aus dem falschen Teil des Fotos gelesen und dorthin geschrieben.
