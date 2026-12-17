---
title: "Statistiken und Datenvisualisierung"
description: "Entdecke deine Fotobibliothek mit interaktiven Diagrammen"
sidebar_position: 10
---

LibrePhotos enthält einen Bereich **Statistiken** mit mehreren interaktiven Diagrammen. Sie helfen dir, Muster in deiner Fotobibliothek zu entdecken. Er steht nicht in der Seitenleiste. Öffne ihn mit **Statistiken anzeigen** oben rechts auf der Seite **Bibliothek** (**Kontomenü > Bibliothek**). Oder drücke `Ctrl+K` (`Cmd+K` auf macOS) und suche nach „Statistiken“. Du kannst auch direkt zu `/statistics` gehen. Die Seite beginnt mit denselben Zahlen wie die Seite Bibliothek. Darunter wechselst du mit einer Reihe von Reitern zwischen sechs Ansichten: **Zeitleiste** (hier beginnt die Seite), **Kameras**, **Ortsbaum**, **Wortwolken**, **Sozialer Graph** und **Ähnliche Gesichter**.

## Ortsbaum {#place-tree}

Der Ortsbaum zeigt alle Orte deiner Fotos in einer Hierarchie. Er geht von Ländern über Regionen bis zu Städten. So siehst du auf einen Blick, wo du überall Fotos gemacht hast.

- **Mehrere Layouts**: Wechsle zwischen dem Baum-Layout (waagerecht oder senkrecht) und einem Strahlen-Layout.
- **Linienstil**: Stelle die Verbindungen auf gekrümmte, stufenförmige oder gerade Linien um.
- **Aufklappen / Zuklappen**: Klicke auf einen Knoten, um seine Unterpunkte aufzuklappen oder zuzuklappen.
- **Verschieben**: Ziehe irgendwo auf der Fläche, um dich im Baum zu bewegen.
- **Zoomen**: Scrolle zum Zoomen oder nutze die Schaltflächen zum Vergrößern, Verkleinern und Zurücksetzen. Die Tasten `+`, `-` und `0` (zurücksetzen) funktionieren ebenfalls.
- **Mauszeiger**: Fahre über einen Knoten, um seinen vollständigen Namen und die Anzahl der Fotos zu sehen.

## Zeitleiste {#timeline}

Die Ansicht Zeitleiste enthält drei Diagramme, die festhalten, wie sich deine Gewohnheiten beim Fotografieren über die Zeit verändert haben:

### Fotos pro Monat {#photo-count-per-month}

Ein Balkendiagramm zeigt, wie viele Fotos du in jedem Monat gemacht hast. So fallen volle Monate (Urlaub, Ereignisse) und ruhigere Zeiten leicht auf.

### Fotos pro Tag {#photos-per-day}

<Since version="1.7.0" />

Eine Kalender-Heatmap, ähnlich einem Beitragsdiagramm: Jede Spalte ist eine Woche, jede Zelle ein Tag. Je dunkler die Farbe, desto mehr Fotos hast du an diesem Tag gemacht. Es stellt jeweils ein Kalenderjahr dar, von Januar bis Dezember. Im laufenden Jahr sind die Tage nach heute als umrandete Zellen gezeichnet. So ist jedes Jahr gleich breit, und die kommenden Tage sehen nicht aus wie Tage ohne Fotos. Auf einem breiten Bildschirm füllt das Jahr die Seite. Die Jahresauswahl neben dem Titel listet jedes Jahr, in dem du datierte Fotos hast, auch die Jahre vor 2000. Sie beginnt mit dem neuesten. Die fünf Farbstufen beziehen sich auf das gezeigte Jahr: Der Tag mit den meisten Fotos im Jahr bekommt immer die dunkelste Stufe. So fällt auch ein ruhiges Jahr mit nur einem einzigen Foto auf. Ohne datierte Fotos sagt der Abschnitt *„Noch keine datierten Fotos“*.

Gezählt werden nur die Fotos, die du in deiner Bibliothek siehst. Ausgeblendete Fotos, Fotos im Papierkorb und Fotos ohne Datum bleiben außen vor. So öffnet ein Klick auf einen Tag immer genau die Fotos, die gezählt werden.

Fahre mit der Maus über eine Zelle oder wähle sie aus, um das Datum und die Anzahl zu sehen. Ein Klick auf einen Tag (oder `Enter` darauf) öffnet die Fotos dieses Tages in der Suchansicht. Mit der Tastatur bewegen dich die Pfeiltasten links und rechts um eine Woche, oben und unten um einen Tag. `Home` und `End` springen zum ersten und zum letzten Tag. Auf einem schmalen Bildschirm behalten die Zellen eine Größe, die du antippen kannst. Das Jahr scrollt seitlich und beginnt mit seiner neuesten Woche. Die Namen der Wochentage bleiben links an ihrem Platz.

### Orte-Zeitleiste {#location-duration}

Ein einzelner waagerechter gestapelter Balken, der deine ganze Bibliothek umfasst und zeitlich geordnet ist. Jedes farbige Segment ist ein durchgehender Aufenthalt an einem Ort. Die **Breite** des Segments zeigt, wie lange dieser Aufenthalt gedauert hat. Fahre mit der Maus über ein Segment, um den Ortsnamen und den Zeitraum in Monat und Jahr zu sehen. Die Farblegende darunter listet jedes Segment auf. Jeder Aufenthalt bekommt eine eigene Farbe. Ein Ort, den du mehr als einmal besucht hast, erscheint deshalb auch mehrfach. Das ist ideal, um Reisemuster auf einen Blick zu sehen.

## Kameras {#cameras}

<Since version="1.7.0" />

Die Ansicht Kameras zeigt, mit welchen Kameras und Objektiven deine Fotos gemacht wurden, und wie sich deine Belichtungseinstellungen verteilen. Die Schnellsuche (`Ctrl+K`) findet sie unter „Kameras“.

- **Kameras** und **Objektive**: Die Kamera- und Objektivmodelle deiner Fotos, die meisten Fotos zuerst. Zuerst siehst du die zwölf meistgenutzten. Mit **Alle anzeigen** erscheinen alle (mit der Anzahl der Modelle). Mit **Weniger anzeigen** klappst du sie wieder zusammen. Namen, die sich nur durch Groß- und Kleinschreibung unterscheiden, zählen als einer, genau wie die Suche sie zusammenfasst. Eine Kamera wird mit ihrem Hersteller gezählt. Denselben Modellnamen von zwei Herstellern gibt es deshalb zweimal. Haben einige Fotos eines Modells keinen Hersteller (Fotos, die vor 1.4.0 gescannt wurden, haben keinen, bis du sie erneut scannst), steht das Modell einmal mit allen seinen Fotos da.
- **Belichtungsdiagramme**: je ein Balkendiagramm für ISO, Blende, Brennweite, Brennweite im Kleinbildformat (35 mm) und Belichtungszeit. Nahe beieinanderliegende Werte teilen sich einen Balken. So bekommen ISO 51 und 64 oder 1/121 s und 1/125 s eines Handys nicht jeweils einen eigenen Balken. ISO und Blende sind in Drittelstufen zusammengefasst (ISO 100, 125, 160, f/1.8, f/2, f/2.2). Belichtungszeiten sind in ganzen Stufen zusammengefasst (1/250, 1/125, 1/60). Brennweiten sind in Millimeterbereichen zusammengefasst (24–28 mm, 28–35 mm).

Jede Zeile und jeder Balken öffnet die Suche, aus der seine Zahl stammt. Eine Kamerazeile sucht nach diesem Modell und nach seinem Hersteller, wenn jedes Foto des Modells einen nennt. Ein Balken sucht nach dem Bereich seiner eigenen Fotos, vom niedrigsten bis zum höchsten Wert, den sie haben. Die Suche findet also genau die Fotos, die der Balken zählt. Auf einem Handy zeigt der erste Tipp auf einen Balken seine Anzahl. Ein zweiter Tipp auf denselben Balken öffnet die Suche.

`GET /api/camera-stats/` liefert dieselben Listen für deine eigenen Fotos (nicht für ausgeblendete, im Papierkorb liegende oder fehlende). Jede Kamera und jedes Objektiv hat ein `label`, den `value` für die Suche und seine `count`. Eine Kamera hat außerdem das `make`, mit dem gesucht wird. Es ist leer, wenn die Zeile das Modell mit jedem Hersteller zählt. Jeder Belichtungsbalken hat ein `label`, seine `count` und das `min` und `max` seiner Fotos. Diese passen direkt zu den Suchfiltern `iso_min`/`iso_max`, `aperture_min`/`aperture_max`, `focal_min`/`focal_max`, `focal35_min`/`focal35_max` und `shutter_min`/`shutter_max`. Belichtungszeiten stehen dabei in Sekunden.

## Wortwolken {#word-clouds}

Drei interaktive Wortwolken, aus deiner Fotobibliothek erstellt:

| Wolke | Grundlage |
|-------|----------|
| **Orte** | Ortsnamen aus dem Reverse-Geocoding (Postleitzahlen und Sehenswürdigkeiten werden übersprungen) |
| **Dinge** | Was OpenCLIP in deinen Fotos erkannt hat. Damit werden auch deine Alben der Dinge gefüllt. |
| **Personen** | Namen erkannter Personen in deinen Fotos |

Jede Wolke zeigt höchstens die 100 wichtigsten Begriffe. Größere Wörter kommen in deiner Bibliothek häufiger vor. **Klicke auf ein Wort**, um nach Fotos mit diesem Begriff zu suchen.

## Sozialer Graph {#social-graph}

Ein kräftebasiertes Netzdiagramm, das die Beziehungen zwischen Personen in deinen Fotos zeigt. Jeder Knoten ist eine Person. Verbindungen ziehen zwischen Personen, die auf denselben Fotos zusammen zu sehen sind.

- **Knoten** sind alle gleich groß und tragen den Namen der Person. Der Rand eines Knotens wird orange, wenn du mit der Maus darüberfährst.
- **Linien** verbinden Personen, die mindestens auf einem Foto zusammen zu sehen sind. Das Diagramm ist ungewichtet. Alle Knoten und Verbindungen sind deshalb gleich groß gezeichnet.
- **Ziehen**: Verschiebe Knoten, um das Layout zu ändern.
- **Zoomen**: Zoome, um dichte Bereiche des Diagramms zu erkunden.

So siehst du spielerisch, wer auf Fotos gemeinsam zu sehen ist.

## Ähnliche Gesichter {#face-clusters}

Ein Streudiagramm aller erkannten Gesichter in deiner Bibliothek. Jeder Punkt ist ein Gesicht. Seine Position ergibt sich aus einer Projektion seiner Gesichtseinbettung. Gesichter, die sich ähnlich sehen, liegen deshalb nah beieinander. So erhältst du einen Überblick, wie gut die Gesichtserkennung Personen getrennt hat.

- **Farbe** kennzeichnet die Person. Gesichter ohne Namen erscheinen als kleine graue Punkte.
- **Mauszeiger**: Fahre über einen Punkt, um das Vorschaubild des Gesichts und den Namen der Person zu sehen.
- **Klick** auf einen Punkt öffnet dieses Foto in der Fotoansicht.
- **Nach Person filtern**: Klicke auf einen Namen über dem Diagramm. Dann werden die Gesichter dieser Person hervorgehoben, und alle anderen werden abgedunkelt. Die Namen listen die Personen mit den meisten erkannten Gesichtern auf. Dazu kommen **Alle**, um den Filter zu löschen, und **Noch nicht erkannt** für Gesichter, die noch niemandem zugeordnet sind. **Noch nicht erkannt** erscheint nur, wenn du unbenannte Gesichter hast. Klicke auf den aktiven Namen erneut, um die Auswahl aufzuheben.
- **Zusammenfassung**: Die Karten unter dem Diagramm zeigen, wie viele Personen erkannt wurden und wie viele Gesichter im Diagramm insgesamt vorkommen.
- Nützlich, um Fehler bei der Gruppierung zu finden oder unbenannte Gesichter aufzuspüren.

<Since version="1.9.0" /> Im dunklen Design hat der ausgewählte Chip **Alle** dunkle Schrift auf seinem hellen Hintergrund. Bis 1.8.0 war seine weiße Schrift nicht lesbar. Dasselbe gilt für jede gefüllte Schaltfläche und jedes gefüllte Abzeichen in einer eigenen Farbe.
