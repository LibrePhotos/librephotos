---
title: "Videos bearbeiten"
description: "Schneide Anfang und Ende eines Videos ab und füge Videos und Fotos zu einem kurzen Film zusammen. Deine Originaldateien werden nie verändert."
sidebar_position: 2.6
---

<Since version="1.10.0" /> LibrePhotos kann Videos trimmen und aus deinen Videos und Fotos kurze Filme machen. Wie beim [Bearbeiten von Fotos](./editing-photos.md#how-editing-works) ändert sich dabei keine deiner Dateien: Ein Trim ist eine Einstellung, die zum Video gespeichert wird, und ein Film ist ein neues Video, das LibrePhotos für dich macht.

## Ein Video trimmen {#trim-a-video}

![Der Trim-Editor: das Video, ein Streifen mit seinen Bildern und gelben Griffen, rechts die behaltene Länge, Anfang und Ende und die Wahl zwischen Schnell und Genau.](/img/guide/trim-video.webp)

1. Öffne eines deiner Videos in der [Fotoansicht](./photo-viewer.md).
2. Klicke in der Werkzeugleiste auf die Schere (Tooltip *Trimmen (E)*) oder drücke `e`. Auf der eigenen [Seite](./photo-details.md#photo-page) eines Videos öffnet auch die Schaltfläche **Trimmen** den Editor.
3. Ziehe die gelben Griffe an den Enden des Streifens dorthin, wo das Video anfangen und aufhören soll. Beim Ziehen siehst du das Bild am Griff. Du kannst die Zeiten auch in **Anfang** und **Ende** eintippen.
4. Wähle, wie geschnitten wird (siehe [Schnell oder genau](#fast-or-exact)).
5. Klicke auf **Speichern**.

**Behalten** zeigt auf eine Zehntelsekunde genau, wie lang das getrimmte Video wird. Klicke oder ziehe im Streifen, um den Abspielkopf zu bewegen, und drücke `Space`, um den behaltenen Teil abzuspielen.

Nach dem Speichern meldet die Fotoansicht kurz, dass das Video geschnitten wird, und spielt dann das getrimmte Video. Das getrimmte Video sehen alle: in den Rastern, bei Downloads und die Personen, mit denen du es teilst. Im Menü **⋮** der Fotoansicht speichert **Getrimmt herunterladen** das getrimmte Video und **Original herunterladen** die unveränderte Datei. Nur du kannst trimmen, und nur deine eigenen Videos: Videos, die jemand mit dir teilt, und Videos über einen öffentlichen Link haben keine Schaltfläche dafür.

Auf dem Handy zeigt der Editor das Video und darunter den Streifen, die Wiedergabe, Rückgängig und Wiederholen und die Wahl des Schnitts. Drehst du das Handy quer, ist das Video links und die Werkzeuge sind rechts.

![Der Trim-Editor auf dem Handy: das Video, darunter die Zeit, der Streifen mit den gelben Griffen, die Wiedergabe und die Wahl zwischen Schnell und Genau.](/img/guide/trim-video-phone.webp)

### Schnell oder genau {#fast-or-exact}

- **Schnell** kopiert das Video, ohne es neu zu kodieren. Das geht rasch und behält die volle Qualität. Ein Video kann aber nur an einem Schlüsselbild anfangen, deshalb beginnt der Schnitt vielleicht etwas vor deinem Griff. Der Editor zeigt, wo er beginnt, markiert diesen Teil im Streifen und zählt ihn bei **Behalten** mit. Ist dieses Schlüsselbild das allererste Bild und behältst du das Ende, wird das Video stattdessen neu kodiert, und der Editor sagt das. Öffnest du den Editor wieder, steht **Anfang** dort, wo der Schnitt wirklich beginnt.
- **Genau** kodiert das Video neu. Es beginnt und endet dann genau an deinen Griffen. Das dauert länger und ergibt ein H.264-Video.

### Einen Trim rückgängig machen {#undo-a-trim}

Öffne den Editor wieder, um den Trim zu ändern. **Zurücksetzen** zeigt wieder das ganze Video. Die Originaldatei wurde nie verändert, es geht also nichts verloren.

### Tasten im Trim-Editor {#keys-in-the-trim-editor}

`?` zeigt diese Liste in der App.

| Taste | Aktion |
|-----|--------|
| `Space` | Abspielen / anhalten |
| `k` / `l` | Anhalten / abspielen |
| `j` | Eine Sekunde zurück |
| `Home` / `End` | Zum Anfang / Ende des behaltenen Teils |
| `i` / `o` | Anfang / Ende auf den Abspielkopf setzen |
| `←` / `→` | Ein Bild zurück / vor; auf einem ausgewählten Griff bewegen sie den Griff |
| `Shift` + `←` / `→` | 30 Bilder zurück / vor, etwa eine Sekunde |
| `Ctrl` + `z` / `Ctrl` + `Shift` + `z` | Rückgängig / wiederholen (`⌘` auf macOS) |
| `Ctrl` + `s` | Speichern |
| `Escape` | Den Editor schließen |

## Einen Film machen {#make-a-movie}

Ein Film fügt mehrere Videos und Fotos zu einem Video zusammen. So fängst du einen an:

- Wähle in einem Raster Fotos und Videos aus, klicke in der Auswahlleiste auf **+** und dann auf **Neuer Film**.
- Öffne in der Fotoansicht das Menü **⋮** eines deiner Fotos oder Videos und wähle **Neuer Film**.
- Klicke im Trim-Editor auf **Neuer Film**.

Der Film ordnet die Clips nach ihrem Aufnahmedatum und heißt nach diesem Datum, zum Beispiel *Juli 2026*. Er öffnet sich im Film-Editor. Dort ordnest du ihn an und machst das Video. Ein Film hat höchstens 200 Clips. **Neuer Film** ist für deine eigenen Fotos: Fotos, die jemand mit dir teilt, werden weggelassen. Nach **Alle auswählen** musst du die Fotos einzeln auswählen.

## Der Film-Editor {#the-movie-editor}

![Der Film-Editor: links die Bibliothek, in der Mitte das Bild, rechts die Einstellungen des ausgewählten Clips und darunter die Zeitleiste mit Clips, einem Titel und Musik.](/img/guide/movie-editor.webp)

Der Editor speichert von selbst. Oben stehen der Name des Films und *Gespeichert*. Links sind deine Videos und Fotos, in der Mitte das Bild, rechts die Einstellungen von dem, was du ausgewählt hast, und unten die Zeitleiste. Auf dem Handy ist das Bild über der Zeitleiste, und die Werkzeuge für das, was du angetippt hast, sind ganz unten.

- **Clips hinzufügen.** Doppelklicke in der Bibliothek auf ein Video oder Foto oder ziehe es an seinen Platz in der Zeitleiste. Auf dem Handy tippe auf **+** und wähle aus. Ein Foto ist zuerst 3 Sekunden lang zu sehen.
- **Ordnen.** Ziehe einen Clip an einen anderen Platz. Die anderen rücken zusammen, ein Film hat also keine Lücken. Auf dem Handy halte den Clip zuerst gedrückt.
- **Trimmen und teilen.** Wähle einen Clip aus und ziehe an seinen gelben Enden, oder gehe zu einer Stelle und wähle **Teilen**.
- **Einen Clip ändern.** Ein Video hat **Tempo** (0,5× bis 2×) und **Lautstärke**, ein Foto hat **Dauer**. **Einpassen** zeigt das ganze Bild, **Füllen** beschneidet es, bis es den Rahmen füllt.
- **Überblenden.** Klicke auf das kleine **+** zwischen zwei Clips, um den einen in den nächsten überzublenden, bis zu 2 Sekunden lang.
- **Titel.** **Titel** legt am Abspielkopf Text über das Bild. Wähle die Größe und ob er oben, in der Mitte oder unten steht. Er bewegt sich mit dem Clip, auf dem er liegt.
- **Musik.** Füge eine Musikdatei von deinem Gerät hinzu, bis 100 MB und 60 Minuten: MP3, M4A, WAV, FLAC oder Ogg. Stelle die Lautstärke ein und ob sie am Ende ausblendet.
- **Seitenverhältnis.** Wähle oben 16:9, 9:16, 1:1 oder 4:3.

Ein Film ist höchstens 60 Minuten lang. Wenn du einen Clip trimmst, teilst oder löschst, ändert sich nur der Film, nie das Foto oder Video in deiner Bibliothek.

### Das Video machen {#make-the-video}

Klicke auf **Film erstellen**. Der Server macht das Video im Hintergrund: Du kannst weiter bearbeiten oder die Seite schließen, und die [Jobliste](./job-system.md#export-movie) zeigt, wie weit er ist. Das fertige MP4 (H.264, 30 Bilder pro Sekunde, 1080p) kommt wie ein Upload in deine Bibliothek, mit dem Zeitpunkt, zu dem du es erstellt hast, als Datum. Was du später änderst, ist nicht darin: Klicke noch einmal auf **Film erstellen**, um ein neues Video zu machen.

Konnte das Video nicht erstellt werden, sagt der Editor, warum, und bietet **Erneut versuchen** an.

### Tasten im Film-Editor {#keys-in-the-movie-editor}

`?` zeigt diese Liste in der App.

| Taste | Aktion |
|-----|--------|
| `Space` | Abspielen / anhalten |
| `j` / `k` / `l` | Eine Sekunde zurück / anhalten / abspielen |
| `←` / `→` | Ein Bild zurück / vor; mit `Shift` zehn Bilder |
| `↑` / `↓` | Voriger / nächster Schnitt |
| `Home` / `End` | Anfang / Ende des Films |
| `b` | Am Abspielkopf teilen |
| `i` / `o` | Anfang / Ende des Clips bis zum Abspielkopf kürzen |
| `Delete` | Das Ausgewählte löschen |
| `Ctrl` + `d` | Den Clip duplizieren |
| `Ctrl` + `t` | Einen Titel hinzufügen |
| `n` | Einrasten an / aus |
| `+` / `-` | Die Zeitleiste vergrößern / verkleinern |
| `Shift` + `z` | Die ganze Zeitleiste zeigen |
| `Ctrl` + `z` / `Ctrl` + `Shift` + `z` | Rückgängig / wiederholen (`⌘` auf macOS) |
| `Escape` | Nichts auswählen |

## Deine Filme {#your-movies}

![Die Seite Filme: Karten in der Form des jeweiligen Films, jede mit Name, Länge und Seitenverhältnis.](/img/guide/movies-page.webp)

Alle deine Filme sind auf der Seite **Filme**: Öffne **Alben** und klicke auf **Filme**. Jede Karte zeigt das Titelbild in der Form des Films, seinen Namen, seine Länge und den Tag der letzten Änderung. Solange ein Film gemacht wird, zeigt die Karte, wie weit er ist. **Fertig** heißt, dass sein Video in deiner Bibliothek ist.

Das **⋮** auf einer Karte hat **Umbenennen**, **Duplizieren** und **Film löschen** und, sobald der Film gemacht ist, **Video öffnen** und **Herunterladen**. Eine Kopie behält die Clips und die Musik. Löschst du einen Film, bleiben die Videos, die schon daraus gemacht wurden, in deiner Bibliothek.
