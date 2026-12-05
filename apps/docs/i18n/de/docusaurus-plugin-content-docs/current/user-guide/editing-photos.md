---
title: "Fotos bearbeiten"
description: "Schneide deine Fotos im eingebauten Editor zu, begradige und verbessere sie, im einfachen oder im erweiterten Modus. Deine Originaldateien werden nie verändert."
sidebar_position: 2.5
---

<Since version="1.7.0" /> LibrePhotos hat einen Foto-Editor. Schneide ein Foto zu und begradige es, wähle einen Filter oder bearbeite Licht und Farbe mit den Reglern, die du aus Foto-Programmen am Computer kennst. Der Editor hat zwei Modi: **Einfach** mit ein paar schlichten Schiebereglern und **Erweitert** mit allen Reglern.

## So funktioniert das Bearbeiten {#how-editing-works}

Beim Bearbeiten wird deine Fotodatei nie verändert. Eine Bearbeitung ist eine Liste von Einstellungen, die LibrePhotos zum Foto speichert. Wenn du speicherst, erstellt der Server aus deinem Original und diesen Einstellungen eine bearbeitete Kopie des Bildes. Die App zeigt diese Kopie überall: in den Rastern, in der Fotoansicht, bei Downloads und für die Personen, mit denen du das Foto teilst.

Weil das Original unverändert bleibt, kannst du den Editor jederzeit wieder öffnen. Du kannst eine Bearbeitung ändern, im Verlauf Schritt für Schritt zurückgehen oder sie mit **Zum Original zurück...** entfernen. Die bearbeiteten Kopien liegen im [Ordner `/edits`](./internal-files.md#edits) in den eigenen Dateien von LibrePhotos, neben den Vorschaubildern. In deinen Fotoordnern liegen sie nicht.

## Welche Fotos du bearbeiten kannst {#which-photos-you-can-edit}

- **Deine eigenen Fotos.** Fotos, die jemand mit dir teilt, und Fotos über einen öffentlichen Link haben keine Bearbeiten-Schaltfläche.
- **Standbilder:** JPEG, PNG, HEIC, WebP und die anderen Bildformate, die LibrePhotos anzeigt, sowie RAW-Dateien (siehe [RAW-Dateien](#raw-files)).
- **Keine Videos.**

Der Editor läuft in deinem Browser und braucht WebGL 2. Das haben alle aktuellen Browser. In einem Browser ohne WebGL 2 bleibt die Bearbeiten-Schaltfläche sichtbar, tut aber nichts. Ihr Hinweistext sagt *This browser can't run the editor: it needs WebGL 2* (Dieser Browser kann den Editor nicht ausführen: Er braucht WebGL 2). Oft hilft es, in den Einstellungen des Browsers die Hardwarebeschleunigung einzuschalten.

## Den Editor öffnen {#opening-the-editor}

Öffne ein Foto in der [Fotoansicht](./viewing-photos.md#photo-viewer-lightbox) und klicke in der Werkzeugleiste auf die Bearbeiten-Schaltfläche neben **Freigabelink** (Hinweistext *Edit (E)*, auf Deutsch „Bearbeiten (E)“). Oder drücke `e`. Auf dem Handy ist die Schaltfläche in der Leiste am unteren Bildschirmrand. Auf der eigenen [Seite](./viewing-photos.md#photo-page) eines Fotos öffnet auch die Schaltfläche **Bearbeiten** unter dem Titel den Editor. Wenn du den Editor schließt, springt die Auswahl zurück auf die Bearbeiten-Schaltfläche.

Bei einem Foto, das du schon bearbeitet hast, ist die Schaltfläche hervorgehoben. Ihr Hinweistext sagt *Edit (E). This photo is edited* (Bearbeiten (E). Dieses Foto ist bearbeitet). In den Rastern gibt es keine Markierung für bearbeitete Fotos: Sie zeigen das bearbeitete Bild.

Der Editor füllt das ganze Fenster. Die Leiste oben enthält den Zurück-Pfeil (*Close (Escape)*, auf Deutsch „Schließen (Escape)“), den Dateinamen, den Schalter **Einfach** | **Erweitert**, Rückgängig und Wiederholen, die Vergleichstasten, *Reset all edits* (Alle Bearbeitungen zurücksetzen), das **⋮** (*Weitere Aktionen*) und **Speichern**. Die Regler sind rechts, auf dem Handy unter dem Foto. Dort liegt der Modusschalter über den Reglern, und du kannst die Regler ausblenden, um mehr vom Foto zu sehen. Der Editor merkt sich in diesem Browser den Modus, den du zuletzt benutzt hast. Beide Modi ändern dieselbe Bearbeitung. Du kannst also jederzeit wechseln, ohne etwas zu verlieren.

Um genauer hinzusehen, scrolle oder ziehe mit zwei Fingern zum Zoomen. Ziehe, um dich im Bild zu bewegen. Mit einem Doppelklick wechselst du zwischen dem ganzen Foto und 100 %. In der Ecke des Fotos steht der Zoom, mit **Einpassen** und **100%**.

## Einfacher Modus {#simple-mode}

Der einfache Modus hat drei Reiter:

| Reiter | Was du dort findest |
| --- | --- |
| **Anpassen** | **Automatisch**, dann **Helligkeit**, **Kontrast**, **Lichter**, **Tiefen**, **Sättigung**, **Wärme**, **Tönung**, **Schärfe** und **Vignette**. **Anpassungen zurücksetzen** stellt alle wieder zurück. |
| **Filter** | Eine kleine Vorschau des Fotos mit jedem Look: **Original**, **Lebhaft**, **Warm**, **Kühl**, **Verblassen**, **Matt**, **Kräftig**, **Golden**, **Kino**, **Mono**, **Mono Kontrast**, **Sepia** und **Film**. **Stärke** macht den gewählten Look schwächer oder stärker. |
| **Zuschneiden und drehen** | Der Zuschneiderahmen, **Seitenverhältnis**, **Begradigen** und **Drehen und spiegeln**. **Zuschnitt und Drehung zurücksetzen** nimmt sie zurück. |

**Automatisch** stellt das Licht des Fotos anhand seines Histogramms ein, als Ausgangspunkt, den du ändern kannst. Es liest das Foto so, wie du es zugeschnitten hast. Deshalb steht es nicht zur Verfügung, solange das Zuschneide-Werkzeug offen ist. **Helligkeit** deckt etwa zwei Blendenstufen in jede Richtung ab. Eine hellere oder dunklere Einstellung, die du im erweiterten Modus mit **Belichtung** gemacht hast, wird so angezeigt, wie sie ist, und der Regler geht von dort aus weiter. Wenn du einen Filter wählst, ersetzt er den Filter, den du vorher gewählt hast, statt dazuzukommen. **Original** nimmt ihn wieder weg. Ein Filter ändert den Zuschnitt nie.

Ziehe unter **Zuschneiden und drehen** den Rahmen oder eine seiner Kanten oder Ecken über das Foto. Ist der Rahmen ausgewählt, bewegen ihn die Pfeiltasten, und `Shift` + eine Pfeiltaste bewegt ihn weiter. **Seitenverhältnis** sperrt den Rahmen auf **Frei** (keine Sperre), **Original** (die eigene Form des Fotos), 1:1, 5:4, 7:5, 3:2, 4:3, 16:9 oder 16:10. *Swap orientation* (Ausrichtung wechseln) dreht ein Verhältnis zwischen Querformat und Hochformat. **Begradigen** dreht das Foto um bis zu 45° in jede Richtung, zum Beispiel um einen Horizont auszurichten. Dabei wird der Zuschnitt kleiner, sodass keine leere Ecke zu sehen ist. Die Schaltflächen neben **Drehen und spiegeln** sind *Rotate left* (Nach links drehen), *Rotate right* (Nach rechts drehen), *Flip horizontally* (Horizontal spiegeln) und *Flip vertically* (Vertikal spiegeln). Verlasse den Reiter (oder drücke `Escape`), um das zugeschnittene Foto wieder zu sehen.

Jeder Schieberegler zeigt seinen Wert in einem Feld, in das du tippen kannst. Mache einen Doppelklick auf einen Regler oder seinen Namen, um ihn auf den Anfangswert zurückzustellen.

## Erweiterter Modus {#advanced-mode}

Der erweiterte Modus zeigt oben das Histogramm und die Regler in Bereichen, die du auf- und zuklappen kannst. Ein Bereich, den du geändert hast, hat eine Zurücksetzen-Schaltfläche (*Reset* und der Name des Bereichs). Sie setzt nur diesen Bereich zurück.

| Bereich | Wofür er da ist |
| --- | --- |
| Histogramm | Wie die Helligkeit des bearbeiteten Fotos verteilt ist, in Rot, Grün, Blau und insgesamt. Eine Markierung in der linken oder rechten oberen Ecke leuchtet auf, wenn Tiefen oder Lichter auf reines Schwarz oder reines Weiß abgeschnitten sind. |
| **Vorlagen** | Dieselben Looks wie im Reiter **Filter**, als Liste, mit **Stärke**. |
| **Licht** | **Automatisch**, **Belichtung**, **Kontrast**, **Lichter**, **Tiefen**, **Weiß** und **Schwarz**: die Helligkeit des ganzen Fotos und seiner hellen und dunklen Teile. |
| **Gradationskurve** | Eine Kurve für alle Kanäle zusammen (**Alle**) oder für **Rot**, **Grün** oder **Blau** allein. Klicke auf die Kurve, um einen Punkt hinzuzufügen, und ziehe ihn. Mache einen Doppelklick auf einen Punkt oder ziehe ihn von der Kurve weg, um ihn zu entfernen. |
| **Farbe** | Oben **Farbe** oder **Schwarzweiß**, dann der Weißabgleich (**Temperatur**, **Tönung**) sowie **Dynamik** und **Sättigung**. Dynamik verstärkt schwache Farben mehr als starke und schont Hauttöne. |
| **Farbmischer** | Jeweils ein Farbband (Rot, Orange, Gelb, Grün, Aqua, Blau, Lila, Magenta) mit seinem **Farbton**, seiner **Sättigung** und seiner **Luminanz**. Ein Punkt auf einem Band zeigt, dass es eine Änderung enthält. Wird bei Farbfotos angezeigt. |
| **Schwarzweiß-Mischung** | Wie hell oder dunkel jedes Farbband in Grau wird. Wird statt des Farbmischers angezeigt, wenn du **Schwarzweiß** gewählt hast. |
| **Farbkorrektur** | Vier Farbräder, **Tiefen**, **Mitteltöne**, **Lichter** und **Gesamt**, jedes mit seiner **Luminanz**, um die dunklen, mittleren und hellen Teile des Fotos zu tönen. **Überblendung** legt fest, wie weit sich die drei Bereiche überlappen, und **Balance** verschiebt die Grenze zwischen ihnen. |
| **Effekte** | **Struktur** und **Klarheit** holen feine Details und mittelgroße Kontraste hervor. **Dunst entfernen** schneidet durch Dunst (oder fügt ihn hinzu). **Vignette** dunkelt die Ecken ab oder hellt sie auf, geformt durch **Mittelpunkt**, **Weiche Kante** und **Rundheit**. **Körnung** fügt Filmkorn hinzu, mit **Korngröße** und **Rauheit**. |
| **Detail** | **Schärfen** mit seinem **Radius** sowie **Rauschminderung** und **Farbrauschen** für Fotos, die bei wenig Licht aufgenommen wurden. |
| **Zuschneiden und drehen** | Dasselbe Zuschneide-Werkzeug wie im einfachen Modus. Wenn du den Bereich öffnest, siehst du das ganze Foto mit dem Zuschneiderahmen. |
| **Verlauf** | Jeder Schritt der Bearbeitung (siehe unten). |

### Eine Bearbeitung auf andere Fotos übertragen {#copying-an-edit-to-other-photos}

**Einstellungen kopieren** und **Einstellungen einfügen** im **⋮** (*Weitere Aktionen*) des Editors, oder `Ctrl` + `Shift` + `c` und `Ctrl` + `Shift` + `v`, übertragen den Look eines Fotos auf ein anderes. Übertragen wird alles außer dem Zuschnitt, der Drehung, dem Winkel zum Begradigen und den Spiegelungen. Diese gehören zu dem Foto, für das sie gemacht wurden. Öffne das nächste Foto im Editor und füge die Einstellungen ein. Die kopierten Einstellungen bleiben nur in diesem Browser erhalten.

## Verlauf, Rückgängig und Wiederholen {#history-undo-and-redo}

Jede Änderung ist ein Schritt: einen Regler bewegen, einen Filter wählen, ein Zuschnitt, **Automatisch**, ein Einfügen oder ein Zurücksetzen. Rückgängig und Wiederholen in der Leiste oben, oder `Ctrl` + `z` und `Ctrl` + `Shift` + `z`, gehen einen Schritt zurück und vor. Der Bereich **Verlauf** des erweiterten Modus listet jeden Schritt auf, den neuesten oben und **Original** ganz unten. Klicke auf einen Schritt, um zu ihm zurückzugehen. Die Schritte danach bleiben abgeblendet in der Liste, bis du eine neue Änderung machst.

Der Verlauf wird mit der Bearbeitung gespeichert, bis zu den letzten 200 Schritten. Wenn du den Editor wieder öffnest, auf diesem oder einem anderen Gerät, ist der Verlauf noch da, und du kannst zu jedem Schritt zurückgehen.

## Vorher und nachher vergleichen {#comparing-before-and-after}

- **Zum Vergleichen halten**: Halte die Vergleichstaste in der Leiste oben gedrückt (Hinweistext *Hold to see the photo before its adjustments, with its crop and rotation (\)*, auf Deutsch „Halten, um das Foto vor seinen Anpassungen zu sehen, mit Zuschnitt und Drehung“) oder die Taste `\`. Dann siehst du das Foto ohne seine Anpassungen. Zuschnitt und Drehung bleiben erhalten, du vergleichst also denselben Ausschnitt.
- **Vorher und nachher nebeneinander**: Die Taste daneben, oder `y`, teilt das Foto in **Vorher** links und **Danach** rechts. Ziehe die Trennlinie oder bewege sie mit den Pfeiltasten. Die geteilte Ansicht gibt es nicht, solange du zuschneidest.

## Speichern {#saving}

Am Foto ändert sich nichts, bis du auf **Speichern** klickst. Während der Server speichert, sagt der Editor *Saving the edit…* (Die Bearbeitung wird gespeichert…) und nimmt keine Eingaben an, damit das Gespeicherte dem entspricht, was du siehst. Wenn der Server geantwortet hat, schließt sich der Editor, sagt *Edit saved* (Bearbeitung gespeichert), und du bist wieder in der Fotoansicht:

- Die Vorschaubilder und die Fotoansicht zeigen die Bearbeitung sofort.
- Der Server erstellt das bearbeitete Bild im Hintergrund in voller Größe. Bei einem großen Foto oder einer RAW-Datei kann das ein paar Sekunden dauern. Bis es fertig ist, zeigt der Zoom die Version in Anzeigegröße, mit dem Hinweis *The edited photo is still being prepared at full size* (Das bearbeitete Foto wird noch in voller Größe vorbereitet).

Wenn das Speichern fehlschlägt, sagt der Editor warum und bleibt mit deinen Änderungen offen, sodass du es noch einmal versuchen kannst.

<Since version="1.8.0" /> Wurde die Bearbeitung des Fotos woanders gespeichert, nachdem du den Editor geöffnet hast (in einem anderen Tab, in einem anderen Browser oder durch Drehen des Fotos), hält das Speichern an und fragt *Replace the edit saved elsewhere?* (Anderswo gespeicherte Bearbeitung ersetzen?). **Durch meine ersetzen** speichert deine Bearbeitung darüber. **Weiter bearbeiten** lässt beide, wie sie sind. So kannst du den Editor ohne Speichern schließen und noch einmal öffnen, um die andere Bearbeitung zu sehen. Klickst du stattdessen noch einmal auf **Speichern**, fragt es noch einmal. Bis 1.7.0 ersetzte das spätere Speichern die andere Bearbeitung und ihren Verlauf, ohne zu fragen.

Wenn du den Editor schließt (oder `Escape` drückst, zurückgehst oder einem Link folgst), obwohl es ungespeicherte Änderungen gibt, fragt er *Save your changes?* (Änderungen speichern?): **Verwerfen** wirft sie weg, **Weiter bearbeiten** bleibt im Editor und **Speichern** speichert sie.

*Reset all edits* (Alle Bearbeitungen zurücksetzen) in der Leiste oben (auf dem Handy im **⋮**) setzt in einem Schritt alle Regler zurück. Wie jeden Schritt kannst du es rückgängig machen. Es bleibt nur erhalten, wenn du speicherst.

### Zum Original zurückkehren {#reverting-to-the-original}

**Zum Original zurück...** im **⋮** des Editors entfernt die Bearbeitung endgültig: ihre Einstellungen, ihren Verlauf und die bearbeiteten Kopien. LibrePhotos fragt vorher nach (*Revert to the original?*, auf Deutsch „Zum Original zurückkehren?“). Während es zurückgeht, sagt der Editor *Reverting to the original…* (Es wird zum Original zurückgekehrt…). Danach zeigt das Foto überall wieder sein Original. Die Option wird angezeigt, sobald ein Foto eine gespeicherte Bearbeitung hat.

Wenn du ein bearbeitetes Foto mit den Dreh-Befehlen in der Fotoansicht drehst, dreht sich seine Bearbeitung mit, den Zuschnitt eingeschlossen, und die Drehung kommt in den Verlauf.

## Downloads und Teilen {#downloads-and-sharing}

Bei einem Foto, das du bearbeitet hast, haben das **⋮** (*Weitere Aktionen*) der Fotoansicht und die Schaltfläche **Herunterladen** auf der [Seite](./viewing-photos.md#photo-page) des Fotos zwei Downloads:

- **Bearbeitete Fassung herunterladen**: das bearbeitete Bild in voller Größe, als JPEG, benannt nach dem Original mit angehängtem `-edited`. Es ist verfügbar, sobald der Server es erstellt hat.
- **Original herunterladen**: deine unveränderte Originaldatei.

**Herunterladen** bei einer Auswahl in einem Raster gibt dir die Originaldateien, wie unter [Fotos herunterladen](./viewing-photos.md#downloading-photos) beschrieben.

Alle anderen bekommen immer nur das bearbeitete Bild: Benutzer, mit denen du das Foto oder ein Album teilst, Mitglieder eines Albums, Personen, mit denen du [deine ganze Bibliothek teilst](./sharing.md#sharing-your-whole-library), und Besucher eines öffentlichen Links. Das gilt auch dann, wenn du ihnen erlaubst, Originaldateien herunterzuladen. Es gilt auch, solange das Bild in voller Größe noch erstellt wird. Dann bekommen sie die kleinere Version. Das bearbeitete Bild enthält keine Metadaten aus der Originaldatei, zum Beispiel nicht die GPS-Position.

## RAW-Dateien {#raw-files}

:::note
Eine RAW-Datei entwickelt der Server aus den RAW-Daten, mit einem neutralen Ausgangslook. Während der Editor sich öffnet, zeigt er das Foto so, wie es die Fotoansicht gezeigt hat. Das bearbeitbare Bild folgt innerhalb von ein, zwei Sekunden. Es kann anders aussehen als das JPEG, das deine Kamera macht. Dieses hat die eigenen Farben und den eigenen Kontrast des Kameraherstellers. Es gibt noch keine Objektivkorrekturen und keine Kameraprofile. RAW-Daten enthalten in den Lichtern mehr Details als ein JPEG. Deshalb können **Lichter** und **Belichtung** helle Bereiche zurückholen, die zuerst weiß aussehen.

Wenn ein Foto eine RAW-Datei und ein JPEG derselben Aufnahme hat ([ein RAW+JPEG-Paar](./stacks-and-file-variants.md#rawjpeg-pairs)), arbeitet der Editor am JPEG, der Hauptdatei des Fotos. Eine einzelne RAW-Datei wird aus ihren RAW-Daten bearbeitet.
:::

## Gesichter und erkannter Text {#faces-and-recognised-text}

[Gesichter](./face-recognition.md) und ihre Rahmen folgen einem Zuschnitt, einer Drehung oder einer Spiegelung: Sie bleiben auf den Gesichtern. Ein weggeschnittenes Gesicht behält seinen Namen und kommt wieder, wenn du den Zuschnitt wieder erweiterst. Beim Zurückgehen zum Original kommen die Rahmen wieder dorthin, wo sie waren.

Bei einem Foto, dessen Zuschnitt oder Drehung du geändert hast, wird **Text im Foto auswählen** nicht angeboten. Der im Foto gefundene Text bleibt aber durchsuchbar.

## Wenn sich die Fotodatei ändert {#when-the-photo-file-changes}

Wenn ein Scan feststellt, dass die Datei eines bearbeiteten Fotos auf dem Datenträger ersetzt wurde:

- **Nur ihre Metadaten haben sich geändert** (zum Beispiel ein in die Datei geschriebenes Datum): Die Bearbeitung bleibt, wie sie ist.
- **Dasselbe Bild, noch einmal gespeichert** (zum Beispiel nach einer kleinen Korrektur in einem anderen Programm): Die Bearbeitung wird auf die neue Datei angewendet.
- **Ein anderes Bild**: Die Bearbeitung wird entfernt, weil ein Zuschnitt, der für ein Bild gemacht wurde, nicht zu einem anderen passt.

## Grenzen {#limits}

- Keine lokalen Anpassungen: keine Pinsel, keine Masken, kein Retuschieren und keine Rote-Augen-Entfernung. Jeder Regler wirkt auf das ganze Foto.
- Videos können nicht bearbeitet werden.
- Die [Mobile-App](./mobile/index.md) zeigt bearbeitete Fotos, hat aber noch keinen Editor.
- Während du bearbeitest, ist die Vorschau eine kleinere Version des Fotos (bis zu 2560 Pixel an der langen Seite). Das gespeicherte Foto wird in voller Größe erstellt. Deshalb können sehr feine Details, etwa die Wirkung von Schärfen oder Rauschminderung, etwas anders aussehen.
- Der Editor braucht WebGL 2 im Browser (siehe [Welche Fotos du bearbeiten kannst](#which-photos-you-can-edit)).

## Tastenkürzel {#keyboard-shortcuts}

| Taste | Aktion |
| --- | --- |
| `e` | Den Editor öffnen (in der Fotoansicht) |
| `Ctrl` + `z` (`⌘` + `z` auf macOS) | Rückgängig |
| `Ctrl` + `Shift` + `z` oder `Ctrl` + `y` | Wiederholen |
| `\` (halten) | Das Foto ohne seine Anpassungen zeigen |
| `y` | Vorher und nachher nebeneinander |
| `Ctrl` + `Shift` + `c` | Einstellungen kopieren |
| `Ctrl` + `Shift` + `v` | Einstellungen einfügen |
| Pfeiltasten | Den Zuschneiderahmen oder die Trennlinie der geteilten Ansicht bewegen; `Shift` bewegt weiter |
| `Escape` | Das Zuschneide-Werkzeug verlassen oder den Editor schließen |

Die Tasten tun nichts, solange du in ein Wertefeld tippst.

Wie der Editor innen funktioniert, steht auf der Entwicklerseite [Photo editing pipeline](../development/photo-editing.md).
