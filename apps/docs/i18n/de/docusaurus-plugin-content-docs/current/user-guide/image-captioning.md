---
title: "Bildbeschreibungen"
description: "Was ist eine automatische Bildbeschreibung und wie nutze ich sie?"
sidebar_position: 9
---

## Was ist eine Bildbeschreibung? {#what-is-image-captioning}

Das Ziel der automatischen Bildbeschreibung ist, den Inhalt eines Bildes zu erfassen. Daraus entsteht ein zusammenhängender Satz oder eine Wendung, die beschreibt, was im Bild passiert. Der Satz passt zum Zusammenhang.

Um die Funktion zu nutzen, öffne eines deiner eigenen Fotos und klicke oben in der Leiste auf das Informationssymbol (**Infofenster anzeigen** (Show info panel), oder `i`). Dann öffnet sich das Detailfenster. Auf dem Handy findest du das Symbol in der Leiste unten. Klicke im Bereich **Bildbeschreibung** (Caption) rechts oben im Feld der Bildbeschreibung auf das Stift-Symbol, um mit dem Bearbeiten zu beginnen. Klicke dann auf das Zauberstab-Symbol, das an seiner Stelle erscheint. Sobald eine Bildbeschreibung erzeugt wurde, erscheint sie als Vorschlag direkt über dem Feld. Klicke darauf, um den Text in das Feld zu übernehmen. Dann drückst du auf das grüne Häkchen unter dem Feld, um zu speichern. Wenn für dieses Foto schon eine Bildbeschreibung erzeugt wurde, erscheint der Vorschlag, sobald du mit dem Bearbeiten beginnst. Der Zauberstab, der Abbrechen-Knopf und das Häkchen sind nur beim Bearbeiten zu sehen. Für öffentlich geteilte Fotos kann keine Bildbeschreibung erzeugt werden.

## Schlagwörter in einer Bildbeschreibung {#hashtags}

<Since version="1.7.0" /> Gib im Feld der Bildbeschreibung `#` ein, um das Foto mit einem Schlagwort zu versehen. Unter dem `#` öffnet sich eine Liste. Sie enthält die Schlagwörter, die du schon verwendest und die zu deiner Eingabe passen, und deine Eingabe als neues Schlagwort. Wähle mit den Pfeiltasten und **Enter** oder **Tab** oder klicke oder tippe darauf. **Esc** schließt die Liste und behält, was du getippt hast. Jedes Schlagwort wird beim Tippen im Feld markiert. Beim Speichern wird jedes davon zu einem Album für Schlagwörter. Das Feld der Bildbeschreibung behält Zeilenumbrüche, so wie du sie tippst. Bis 1.6.0 konnte ein Schlagwort aus der Liste mit einem doppelten `##` gespeichert werden.

## Die ganze Bibliothek beschreiben {#captioning-the-whole-library}

<Since version="1.4.0" /> Um viele Fotos auf einmal zu beschreiben, öffne **Kontomenü > Bibliothek**. Unter der Überschrift **Bildbeschreibungen** (Captions) findest du die Zeile **Bildbeschreibungen erstellen** (Generate captions):

- **Erstellen** (**Generate**) beschreibt die Fotos, die noch keine erzeugte Bildbeschreibung haben. Beim ersten Mal sind das alle deine Fotos. Danach sind es die Fotos, die seitdem hinzugekommen sind. Ein Lauf, den du abgebrochen hast, macht beim nächsten Klick auf **Erstellen** dort weiter, wo er aufgehört hat.
- Der Pfeil neben **Erstellen** öffnet **Bildbeschreibungen für alle Fotos neu erzeugen** (Generate captions again for all photos). Das schreibt für jedes Foto eine neue erzeugte Bildbeschreibung. Vorher wird gefragt, denn bei einer großen Bibliothek läuft das stundenlang.

Beides startet einen Auftrag **Bildbeschreibungen erstellen** (Generate captions). Du verfolgst ihn unter **Kontomenü > Meine Jobs** (My jobs) und brichst ihn dort auch ab. Der Auftrag beschreibt nur Fotos, keine Videos. Er überspringt Fotos im Papierkorb und Fotos ohne Vorschaubild. Jeder Benutzer führt ihn für seine eigenen Fotos aus. Eine Bildbeschreibung, die du selbst geschrieben hast, wird nie geändert. Der Auftrag schreibt nur die erzeugte Bildbeschreibung, und die Suche findet sie neben deiner eigenen.

Der Auftrag läuft nach einem Scan nicht von selbst. Hast du neue Fotos hinzugefügt, klicke erneut auf **Erstellen**. Er braucht pro Foto die Zeit für eine Bildbeschreibung (siehe unten). Bei einer Bibliothek mit 30.000 Fotos und etwa 2 Sekunden pro Foto hält der Auftrag die Warteschlange etwa 17 Stunden lang belegt. Andere Aufträge, etwa ein Scan, warten, bis er fertig ist oder du ihn abbrichst. Ein Auftrag, der weiter vorankommt, wird von der [Prüfung auf hängende Aufträge](./job-system.md#what-to-do-when-a-job-gets-stuck) nicht gestoppt, egal wie lange er läuft.

Der Bereich **Bildbeschreibungen** erscheint nur, solange die Bildbeschreibung eingeschaltet ist. Dazu muss der Schalter **Bildbeschreibungen** (Image captioning) in der [Karte Funktionen](./feature-toggles.md#site-settings-switches) an sein, und **Modell für Bildbeschreibungen** (Captioning model) darf nicht **Keine** (None) sein. Ist das Modell noch nicht heruntergeladen, lädt der Auftrag es zuerst herunter und fängt danach an zu beschreiben.

## Welches Modell schreibt die Bildbeschreibungen? {#which-model-writes-the-captions}

Die Bildbeschreibungen kommen von [LFM2.5-VL](https://huggingface.co/LiquidAI/LFM2.5-VL-450M). Das ist ein kleines Bild-Sprach-Modell von Liquid AI, das wie jedes andere Modell in LibrePhotos mit ONNX Runtime läuft. Du musst nichts auswählen: Die Dateien (etwa 370 MB) werden mit den anderen Modellen geladen, solange die Bildbeschreibung eingeschaltet ist. <Since version="1.4.0" /> Ist die Bildbeschreibung ausgeschaltet, werden die Dateien nicht geladen. Schaltest du sie wieder ein, laden sie beim Speichern der Seiteneinstellungen oder wenn du eine Bildbeschreibung anforderst. Das Modell braucht beim Beschreiben etwa 0,9 GB Arbeitsspeicher. Auf einer älteren Desktop-CPU braucht es ein paar Sekunden pro Foto, auf einer neueren weniger als eine Sekunde.

Es schreibt einen natürlichen Satz, zum Beispiel „A rocket is taking off from a launch pad at night, with two tall metal towers flanking the launch site.“ (Eine Rakete hebt nachts von einer Startrampe ab, zwei hohe Metalltürme flankieren den Startplatz.). Weil es ein Bild-Sprach-Modell ist, nimmt es auch Anweisungen an. Das nutzen die Einstellungen für den Kontext der Bildbeschreibung weiter unten.

Um die automatische Bildbeschreibung auszuschalten, setze **Modell für Bildbeschreibungen** in der **Administration** auf **Keine** (None). Eine Administration kann die Funktion auch für die ganze Installation mit der Umgebungsvariable `FEATURE_IMAGE_CAPTIONING` abschalten. Die früheren Modelle für Bildbeschreibungen (im2txt, BLIP, Florence-2 und Moondream) und das eigene Sprachmodell Mistral wurden abgeschafft. Eine Installation, die eines davon gewählt hatte, wird automatisch auf LFM2.5-VL umgestellt.

## Kontext der Bildbeschreibung: Namen und Orte {#caption-context-names-and-places}

Eine Bildbeschreibung ist besser, wenn sie sagen kann, wer auf dem Foto ist und wo es aufgenommen wurde. LibrePhotos weiß beides schon, durch die Gesichtserkennung und die umgekehrte Geokodierung. Es gibt beides dem Modell für Bildbeschreibungen in seiner Anweisung mit. Jeder Benutzer steuert das in den eigenen **Einstellungen** unter **Personen, Dinge und Suche → Erweitert → Bildbeschreibungen**:

- **Nutzen, was LibrePhotos über ein Foto weiß** (Use what LibrePhotos knows about a photo) schaltet den Kontext ein. Standard **An** (On).
- **Sagen, wer auf dem Foto ist** (Say who is in the photo) fügt die erkannte, benannte Person in die Anweisung ein. Das Modell wird gebeten, den Namen direkt zu verwenden, so wie ein Freund ein Foto beschriften würde („Grace in a simple gray shirt, standing against a blue background“ (Grace in einem schlichten grauen Hemd vor einem blauen Hintergrund)). Das wirkt nur, wenn auf dem Foto eine erkannte, benannte Person ist. Standard **An** (On).
- **Sagen, wo das Foto aufgenommen wurde** (Say where the photo was taken) fügt den geokodierten Ort des Fotos hinzu. Das wirkt nur, wenn das Foto einen Ort hat. Standard **An** (On).

Ist der Kontext ausgeschaltet, wird das Modell einfach gebeten, das Foto zu beschreiben.
