---
title: "Gesichtserkennung"
description: "So legst du fest, wer auf deinen Fotos zu sehen ist, auf der Seite Gesichter"
sidebar_position: 7
---

Diese Seite handelt vom Benennen der Personen auf deinen Fotos. Die Namen, die LibrePhotos vorschlägt, gehst du unter [Vorgeschlagene Gesichter prüfen](face-suggestions.md) durch, und was dahinter passiert, steht unter [So funktioniert die Gesichtserkennung](how-face-recognition-works.md).

## So funktioniert das Benennen von Personen {#how-naming-works}

<Since version="1.8.0" /> Die Seite **Gesichter** erklärt es einmal, über den Gesichtern. Wähle **Verstanden**, um die Erklärung zu schließen. **So funktioniert das Benennen von Personen** im Menü **⋯** der Seite zeigt sie wieder an. Dieser Browser merkt sich das.

1. Wähle unter **Vorschläge** dort **Namen hinzufügen**, wo die Gruppe ihren Namen hat (oben auf der Karte der Gruppe). Tippe dann ein, wer es ist. Gibt es noch keine solche Gruppe, wähle die Markierung an einem Gesicht unter **Noch nicht erkannt**. LibrePhotos zeigt dir den Schritt, der zu deinen Gesichtern passt.
2. Wähle **Weitere Fotos dieser Personen finden** (auf dem Handy **Weitere Fotos finden**). LibrePhotos sucht in allen deinen Fotos nach denselben Personen.
3. Schau dir die **Vorschläge** an. Wähle das grüne Häkchen, wenn der Name stimmt, oder das Kreuz, wenn er nicht stimmt. Auf dem Handy tippst du vorher auf ein Gesicht.

## Die Seite Gesichter öffnen {#open-the-face-dashboard}

Auf der Seite **Gesichter** benennst, prüfst und räumst du Gesichter auf.

<Since version="1.6.0" /> Öffne sie auf einem dieser Wege:

- Unter **Alben** › **Personen** klickst du auf den Link in der Zeile unter dem Titel. Er lautet **_N_ Gesichter zu prüfen**, solange Vorschläge auf dich warten, und sonst **Personen benennen**. Er öffnet den Reiter **Vorschläge**, eingeschränkt auf die Gruppe, die du gerade ansiehst, falls du eine offen hast.
- Auf der Seite einer Person öffnest du das **⋮** (**Personenaktionen**) und wählst **Gesichter prüfen**. Die Seite Gesichter öffnet sich auf dem Reiter **Benannt** mit nur den Gesichtern dieser Person. In der Werkzeugleiste steht ein Chip mit ihrem Namen. Entferne den Chip, um die Gesichter aller Personen zu sehen.
- Du kannst die Seite an die Seitenleiste heften. Klicke dazu unter den Seiten der Seitenleiste auf **Seitenleiste anpassen** und setze den Haken bei **Gesichter**. Die angeheftete Zeile zeigt, wie viele Gesichter auf deine Prüfung warten.
- Drücke `Ctrl+K` (`Cmd+K` auf dem Mac) und tippe „Personen benennen“ ein.

Auf dem Handy findest du Personen unten auf dem Reiter **Alben**.

## Ein Gesicht benennen {#label-a-face}

Um ein Gesicht zu benennen, wähle es aus und klicke in der Werkzeugleiste auf **Sag, wer das ist…**. Du kannst auch **Sag, wer das ist…** im **⋮**-Menü des Gesichts wählen. Es öffnet sich ein Dialog mit dem Titel **Wer ist das?**. Dort suchst du eine schon vorhandene Person oder legst eine neue an. Wir wollen eine neue Person anlegen. Tippe deshalb den Namen in das Feld **Name** unter **Neue Person** ein und klicke auf **Person hinzufügen**. Der Knopf bleibt ausgegraut, bis du einen Namen eingibst, den es noch nicht gibt. Jetzt gehört das Gesicht zu dieser Person.

Über der Liste der Personen zeigt **Zuletzt benannt** die letzten zehn Personen, denen du Gesichter zugeordnet hast. Jede steht als kleines Gesicht mit dem Namen darunter. Klicke auf eine, um das Gesicht dieser Person zuzuordnen, ohne den Namen zu suchen. Der Bereich verschwindet, sobald du einen Namen tippst. Beim Tippen stehen die Personen, deren Namen passen, mit den meisten Gesichtern zuerst, danach nach Namen. Ist nichts getippt, steht die Liste in alphabetischer Reihenfolge.

### Dasselbe Gesicht in einer Serie oder Duplikatgruppe {#the-same-face-in-a-burst-or-duplicate-group}

<Since version="1.5.0" />

Bilder einer Serienaufnahme, Belichtungsreihen und Duplikate sind eigene Fotos. Dasselbe Gesicht wird deshalb in jedem Bild einzeln gefunden. Wenn du eines davon benennst, benennt LibrePhotos dieses Gesicht auch auf den anderen Fotos derselben [Serien- oder Belichtungsreihe](./stacks-and-file-variants.md) oder [Duplikatgruppe](./duplicate-detection.md). Die Meldung lautet dann zum Beispiel „Außerdem 4 passende Gesichter in derselben Serienaufnahme oder Duplikatgruppe benannt“. Mit **Rückgängig** nimmst du alle zurück.

Mitgenommen wird nur ein Gesicht, das eindeutig dasselbe ist. Es hat noch keinen Namen, steht fast an derselben Stelle im Bild und sieht dem Gesicht, das du benannt hast, fast gleich aus. Andere Personen auf diesen Bildern bleiben unberührt. Das gilt auch für Gesichter, die du schon benannt oder gelöscht hast, und für ein Gesicht, bei dem du gesagt hast, dass es nicht diese Person ist (**Nicht _Name_**). Ein manueller Stapel und eine Duplikatgruppe, die du als keine Duplikate verworfen hast, zählen nicht. Wenn du ein Gesicht nach **Noch nicht erkannt** schickst, ändert sich nur dieses eine Gesicht.

### Gesichtsmarkierungen in deine Dateien schreiben {#writing-face-tags-to-your-files}

Standardmäßig ändert das Benennen eines Gesichts nur die Datenbank von LibrePhotos. Deine Bilddateien bleiben unberührt.

Wenn du **Einstellungen → Personen, Dinge und Suche → Erweitert → Namen von Personen in deine Fotodateien schreiben** einschaltest, schreibt LibrePhotos bei jedem benannten Gesicht zusätzlich den Bereich des Gesichts und den Namen der Person in das Foto. Das geschieht als XMP-MWG-RS-Regionen. So bleiben deine Gesichtsdaten auch in anderen Fotoprogrammen nutzbar, zum Beispiel in Lightroom, digiKam und XnView.

Der Schalter wirkt nur zusammen mit **Einstellungen → Fotos → Erweitert → Änderungen in Dateien schreiben**. Dort legst du fest, wohin die Markierungen kommen:

- **In Sidecar-Datei speichern**: Die Bereiche kommen in die `.xmp`-Sidecar-Datei des Fotos. Das Originalbild bleibt unverändert.
- **In Mediendatei speichern**: Die Bereiche werden in die Originaldatei des Bildes selbst geschrieben.
- **Aus** (Standard): Es wird nichts geschrieben. Der Schalter ist ausgegraut, bis du eine der beiden anderen Möglichkeiten wählst.

LibrePhotos entfernt sie nicht.

## Die Benennung eines Gesichts ändern {#change-the-label-of-a-face}

Um ein Gesicht einer anderen Person zuzuordnen, wähle es aus und klicke in der Werkzeugleiste auf **Sag, wer das ist…**. Du kannst auch im **⋮**-Menü des Gesichts **Sag, wer das ist…** wählen. Suche die gewünschte Person und klicke auf sie. Jetzt gehört das Gesicht zu dieser neuen Person.

## Ein Gesicht direkt auf dem Foto benennen {#name-a-face-from-the-photo-itself}

Du musst nicht über die Seite Gesichter gehen. Öffne ein Foto und schau dir den Bereich **Personen** in der Seitenleiste an. Er zeigt jedes Gesicht, das auf dem Foto gefunden wurde, als kleine Kachel mit dem Namen darunter. Dazu gehören auch Gesichter, die noch niemand benannt hat. Zeigst du mit der Maus auf eine Kachel, legt sich ein Rahmen um das Gesicht auf dem Foto. So siehst du, zu welchem Gesicht die Kachel gehört.

Ein Gesicht, das die Gruppierung und die Klassifizierung noch keiner Person zugeordnet haben, steht als **Wer ist das?**. Klicke auf die Kachel (oder auf **Gesicht benennen** im **⋮**) und du öffnest denselben Dialog **Wer ist das?** wie auf der Seite Gesichter. Dort wählst du eine Person oder legst eine neue an. Klickst du auf ein benanntes Gesicht, sucht LibrePhotos nach dieser Person. Das **⋮** in der Ecke jeder Kachel erscheint, wenn du mit der Maus darauf zeigst, auf einem Touchscreen immer. Es enthält die Aktionen für das Gesicht: **Als _Name_ bestätigen** für einen Namen, den die Klassifizierung vermutet hat, **Sag, wer das ist…**, um eine andere Person zu wählen, **Nicht _Name_**, um den Vorschlag abzulehnen, und **Gesicht löschen**, um eine Erkennung zu entfernen, die gar kein Gesicht ist. **Gesicht löschen** fragt vorher nach, genauso wie auf der Seite Gesichter (siehe [Gesichter löschen](#delete-faces)).

<Since version="1.8.0" /> Vor einem Namen, den die Klassifizierung geraten hat, steht ein farbiger Punkt. Er sagt, wie sicher die Vermutung ist: grün über 90 %, orange von 70 bis 90 %, rot darunter. Zeige auf den Punkt, um die Zahl zu sehen. Unter so einem Namen stehen zwei Knöpfe: Das Häkchen ist **Als _Name_ bestätigen** und das Kreuz **Nicht _Name_**. So beantwortest du die Vermutung mit einem Klick, ohne das **⋮** zu öffnen. Beide Knöpfe verschwinden beim ersten Klick, damit ein Gesicht nur eine Antwort bekommt. Lehnt der Server sie ab, kommen sie wieder. Der Punkt verschwindet, sobald die Personen des Fotos aktualisiert sind.

Eine Zeile mit **Unbenannte Person 1** oder einer ähnlichen Nummer ist ein Gesicht, das die Gruppierung mit anderen ähnlichen zusammengefasst hat. Niemand hat die Gruppe benannt. Diese Bezeichnung ist der Name der Gruppe, nicht einer Person. Es gibt also nichts zu bestätigen und keinen Eintrag **Als … bestätigen**. Benenne ein solches Gesicht mit **Sag, wer das ist…**.

## Ein Gesicht hinzufügen, das der Scan übersehen hat {#add-a-face-the-scan-missed}

Die Erkennung findet nicht jedes Gesicht. Jemand, der sich von der Kamera abwendet, ein Kind, ein Gesicht unter einem Hut oder mit Sonnenbrille, ein Gesicht, das zu klein oder zu verwischt ist, bekommt keinen Gesichtseintrag. Dann gibt es nichts zu benennen, und die Person erscheint nie auf dem Foto.

Öffne das Foto und klicke oben im Bereich **Personen** der Seitenleiste auf den Knopf mit Person und Pluszeichen (**Ein beim Scan übersehenes Gesicht hinzufügen**). Das Foto wird dunkler, und der Mauszeiger wird zu einem Fadenkreuz. Ziehe einen Rahmen um das Gesicht. Dann öffnet sich der Dialog **Wer ist das?**, und du kannst eine vorhandene Person wählen oder einen neuen Namen tippen. Drücke **Escape** oder klicke in der Seitenleiste auf **Abbrechen**, um abzubrechen, ohne etwas hinzuzufügen.

<Since version="1.5.0" /> Der Rahmen muss nicht genau sein. Solange im Bereich **Personen** „Gesicht in deinem Rahmen wird gesucht…“ steht, schaut sich der Gesichtserkennungsdienst diesen Teil des Fotos allein und vergrößert an. Dort findet er Gesichter, die im ganzen Foto zu klein oder zu schräg sind. Das gefundene Gesicht wird mit eigenem, genauem Rahmen gespeichert. Es bekommt eine Kodierung wie jedes erkannte Gesicht und wird deshalb zu den anderen Gesichtern dieser Person gruppiert. Die Meldung lautet dann „Das Gesicht wurde in deinem Rahmen gefunden und als Person Anna benannt“. Nur ein Gesicht, dessen Mitte im Rahmen liegt, wird übernommen. Liegt kein Gesicht im Rahmen, steht im Bereich **Kein Gesicht im Rahmen gefunden**. Dann kannst du **Meinen Rahmen behalten** wählen. Das Gesicht wird dann wie bisher mit deinem Rahmen und dem Namen gespeichert. Oder du wählst **Neu zeichnen**. Ist der Gesichtserkennungsdienst aus oder antwortet er nicht, wird dein Rahmen so gespeichert, wie du ihn gezeichnet hast.

Ein paar Dinge sind gut zu wissen:

- **Das Gesicht, das du hinzufügst, zählt als deine eigene Benennung.** Es wird genauso gespeichert wie ein Gesicht, das du auf der Seite Gesichter benennst. Die Klassifizierung lernt daraus. Wenn du also ein paar übersehene Gesichter hinzufügst, erkennt LibrePhotos diese Person auch an anderen Stellen besser. Ein solches Gesicht startet nie eine eigene Gruppe.
- **Es wird sofort kodiert** vom Gesichtserkennungsdienst. Ist der Dienst nicht erreichbar, bleibt das Gesicht mit seinem Namen gespeichert. Beim nächsten Lauf von **Weitere Fotos dieser Personen finden** bekommt es eine Einbettung.
- **Du kannst kein zweites Gesicht über ein vorhandenes zeichnen.** Liegt dein Rahmen über einem Gesicht, das schon erfasst ist, sagt LibrePhotos das und bittet dich, dieses Gesicht zu benennen. Ein Gesicht, das du _gelöscht_ hast, blockiert dich aber nicht. Wenn du dort einen Rahmen zeichnest, hebst du die Löschung bewusst auf.
- **Zoomen und Verschieben geht, Drehen nicht.** Du kannst hineinzoomen, um einen Rahmen um ein kleines Gesicht zu ziehen. Ist das Foto gedreht, ist der Knopf deaktiviert. Der Rahmen ließe sich dann nicht zuverlässig am Foto ausrichten. Dreh das Foto deshalb zuerst gerade.
- <Since version="1.8.0" /> **Ein Foto, das sich beim Zeichnen ändert, wird nicht benannt.** Wurde die Datei ersetzt oder das Foto gedreht oder bearbeitet, bevor das Gesicht gespeichert wurde, etwa in einem anderen Tab, meldet LibrePhotos, dass sich das Bild geändert hat. Das Foto wird neu geladen. Zeichne den Rahmen dann noch einmal auf dem, was du jetzt siehst.
- **Das Foto braucht eine Vorschau.** Rahmen werden an der großen Vorschau des Fotos gemessen. Ein Foto, das noch nicht ganz verarbeitet ist, kann deshalb kein Gesicht bekommen.

Ist **Einstellungen → Personen, Dinge und Suche → Erweitert → Namen von Personen in deine Fotodateien schreiben** eingeschaltet, wird ein Gesicht, das du von Hand hinzufügst, wie jedes andere als XMP-Bereich in das Foto (oder seine Sidecar-Datei) geschrieben. So bleibt die Arbeit auch in anderen Fotoprogrammen nutzbar.

## Gesichter löschen {#delete-faces}

Manchmal findet die Gesichtserkennung etwas, das gar kein Gesicht ist. Um es zu entfernen, wähle das Gesicht aus und klicke in der Werkzeugleiste auf **Löschen**. Du kannst auch **Gesicht löschen** im ⋮-Menü des Gesichts wählen. Vorher erscheint ein Bestätigungsdialog. Danach ist das Gesicht überall in LibrePhotos ausgeblendet. Es verschwindet von der Seite Gesichter, aus der Gesichterliste der Person und aus der Gesichterliste des Fotos. Es wird nicht mehr fürs Training, die Gruppierung oder die Klassifizierung genutzt. Beachte: Das Ausblenden gibt keinen Speicherplatz frei. Der zugeschnittene Gesichtsausschnitt und seine Einbettung bleiben erhalten. So wird dieselbe Stelle bei einem späteren Scan nicht wieder erkannt, und das Gesicht kann [wiederhergestellt](#restore-deleted-faces) werden.

Ist **Namen von Personen in deine Fotodateien schreiben** eingeschaltet, nimmt das Löschen von Gesichtern sie auch aus den Dateien heraus. Die Gesichtsbereiche jedes betroffenen Fotos werden in einem Hintergrundauftrag aus den übrigen Gesichtern neu geschrieben. Der Name der gelöschten Person wird aus den Schlagwörtern des Fotos entfernt. Wird das letzte Gesicht eines Fotos gelöscht, werden seine Bereiche komplett geleert. Dazu gehören auch Bereiche, die ein anderes Fotoprogramm wie digiKam geschrieben hat und die LibrePhotos übernommen hat. Die Mediendatei verliert dann `XMP-mwg-rs:RegionInfo`. Bei **In Sidecar-Datei speichern** bekommt die Sidecar-Datei eine leere Bereichsliste. Die Bereiche, die noch in der Originaldatei stehen, werden dadurch verdeckt. Ein Name, den du auch als Tag am Foto hinzugefügt hast, bleibt als Schlagwort. Geändert werden nur die XMP-MWG-Bereiche. Microsoft-Fotobereiche (`XMP-MP:RegionInfo`) und die Einträge `People/…` von digiKam in `XMP-digiKam:TagsList` bleiben in der Datei.

Ein Gesicht, das zweimal auf demselben Foto gespeichert ist (zwei überlappende Rahmen, etwa aus einem alten Scan und aus Gesichtsbereichen in der Datei), kann ein Administrator für die ganze Installation mit [Doppelte Gesichter entfernen](./job-system.md#remove-duplicate-faces) bereinigen.

## Eine Gesichtsaktion rückgängig machen {#undo-a-face-action}

<Since version="1.4.0" />

Die Meldung, die ein Löschen oder eine Benennung bestätigt (**Sag, wer das ist…**, **Als _Name_ bestätigen**, **_N_ bestätigen**, **Alle _N_ bestätigen**) oder eine falsche Zuordnung (**Nicht _Name_**, **Nicht diese Person**), hat einen Knopf **Rückgängig**. <Since version="1.8.0" /> Dasselbe gilt für `C` und `X` und für die Antworten in der Fotoansicht. Die Meldung bleibt 8 Sekunden lang, länger, wenn du mit der Maus darauf zeigst. **Rückgängig** setzt die Gesichter genau so zurück, wie sie waren. Gelöschte Gesichter kommen zu ihrer Person zurück. Benannte Gesichter kommen auf den Reiter zurück, von dem sie kamen, mit dem Vorschlag, den sie hatten. Ein Gesicht, das du auf dem Reiter Vorschläge bestätigt hast, ist also wieder ein Vorschlag auf dem Reiter Vorschläge. Handelst du nacheinander mit mehreren Gesichtern, zählt die Meldung sie zusammen. Ihr **Rückgängig** nimmt alle zurück.

<Since version="1.8.0" /> Die 8 Sekunden beginnen neu bei jedem Gesicht, das die Meldung zusammenzählt. Die Meldung bleibt, solange ihr Knopf **Rückgängig** den Tastaturfokus hat. **Rückgängig** lässt ein Gesicht in Ruhe, das du (oder jemand in einem anderen Tab) seitdem neu benannt hast. Wenn du zum Beispiel fünf Gesichter als Anna benennst, eines davon in Ben änderst und dann Anna rückgängig machst, behält Ben sein Gesicht. Eine Meldung sagt dann: „1 face was named again since and stays as it is“ (1 Gesicht wurde seitdem neu benannt und bleibt so). Kann ein Gesicht nicht zurückgesetzt werden, sagt LibrePhotos das und setzt trotzdem die übrigen zurück.

### Gelöschte Gesichter wiederherstellen {#restore-deleted-faces}

Der Reiter **Gelöscht** listet jedes Gesicht, das du gelöscht hast. Gruppiert wird nach der Person, zu der das Gesicht gehörte. Gelöschte Gesichter ohne Person stehen unter „Noch nicht erkannt“. Um Gesichter zurückzuholen:

- wähle sie aus und klicke in der Werkzeugleiste auf **_N_ Gesichter wiederherstellen**,
- klicke neben dem Namen einer Person auf den Wiederherstellen-Knopf, um alle Gesichter dieser Person zurückzuholen, oder
- zeige auf ein Gesicht und klicke auf seinen Knopf **Gesicht wiederherstellen**.

Ein wiederhergestelltes Gesicht geht zurück zu seiner Person (oder zu den unbekannten Gesichtern). Es zählt dann wieder für diese Person und wird bei der Suche unter ihrem Namen gefunden. Ist **Namen von Personen in deine Fotodateien schreiben** eingeschaltet, wird der Gesichtsbereich und der Name der Person wieder in das Foto geschrieben.

## Gesichter erneut scannen {#re-scan-faces}

Gesichter erneut scannen geht noch einmal durch alle deine Fotos. Jedes Gesicht, das dabei gefunden wird und noch keinen Gesichtseintrag hat, wird hinzugefügt. Das dauert eine Weile, weil alle Fotos erneut angesehen werden.

<Since version="1.7.0" /> Ein Gesichtsscan arbeitet die Fotos in Paketen zu je 64 ab. So können mehrere Hintergrund-Worker gleichzeitig daran arbeiten. Ist das letzte Paket fertig, laufen **Gesichts-Embeddings erstellen** und danach **Ähnliche Gesichter finden** einmal durch. Das geschieht aber nur, wenn kein solcher Auftrag von dir schon wartet oder läuft. Brichst du den Scan ab oder schlägt er fehl, weil der Gesichtsdienst nicht erreichbar ist, läuft keiner von beiden.

<Since version="1.4.0" /> Jeder Gesichtsscan gibt jedem Gesicht ohne Vorschaubild ein neues. Das gilt für den Scan nach einem Fotoscan genauso wie für Gesichter erneut scannen. Das neue Vorschaubild wird aus dem Foto geschnitten, auf dem das Gesicht gefunden wurde. Hat ein Foto kein Vorschaubild, bleibt das graue Personensymbol, bis das Foto eines hat.

<Since version="1.9.0" /> Danach misst jeder Gesichtsscan die Schärfe und die relative Größe deiner Gesichter, die noch keine haben. Ein Gesicht, das Gesichter erneut scannen wiederfindet, bekommt die Sicherheit des Detektors, wenn es noch keine hat. Siehe [Gesichtsqualität](how-face-recognition-works.md#face-quality).

:::note
Ein erneuter Scan bringt Gesichter nicht zurück, die du mit der Aktion Gesicht löschen entfernt hast. Ein Löschen markiert das Gesicht als gelöscht und behält seinen Bereich in der Datenbank. Der erneute Scan überspringt jedes neu erkannte Gesicht, das sich mit einem vorhandenen Eintrag überschneidet. Dazu gehören auch gelöschte. Um ein gelöschtes Gesicht zurückzuholen, stelle es auf dem Reiter **Gelöscht** wieder her (siehe [Gelöschte Gesichter wiederherstellen](#restore-deleted-faces)).
:::

### Gesichter in einigen Fotos oder einem Ordner erneut erkennen {#detect-faces-again-in-some-photos-or-a-folder}

<Since version="1.4.0" />

Gesichter erneut scannen auf der Seite Bibliothek sieht sich jedes Foto an. Bei einer großen Bibliothek dauert das Stunden. Um nur ein paar Fotos oder einen Ordner anzusehen:

- **Einige Fotos**: Wähle sie aus, öffne das **⋮** (**Fotoaktionen**) und wähle **Gesichter erneut erkennen** in der Gruppe **Dateien** (bis zu 1.000 Fotos). In der Fotoansicht steht es im **⋮** nach den Drehknöpfen. Auf der Seite eines Fotos steht es unter **Mehr**.
- **Ein Ordner**: Öffne auf der Seite des Ordners (du erreichst sie über **Ordner**) das **⋮** (**Ordneraktionen**) und wähle **Gesichter in diesem Ordner erneut erkennen**. Das gilt für den Ordner und seine Unterordner. Vorher fragt LibrePhotos nach und sagt, wie viele Fotos das sind.

<Since version="1.5.0" /> Bei einem einzelnen Foto (aus der Fotoansicht oder von der Seite des Fotos) folgt der Bereich **Personen** des Fotos dem Scan. Während der Scan läuft, steht dort „Gesichter werden erneut gesucht…“. Danach markiert er die gefundenen Gesichter mit **Neu**, oder er sagt **Kein neues Gesicht gefunden**. Der Scan nutzt denselben Detektor wie vorher. Ein Gesicht, das er übersehen hat, bleibt also übersehen. Nutze dort **Gesicht einzeichnen**, um einen Rahmen um das Gesicht zu ziehen (siehe [Ein Gesicht hinzufügen, das der Scan übersehen hat](#add-a-face-the-scan-missed)).

Das funktioniert wie Gesichter erneut scannen, nur für diese Fotos. Gefundene und benannte Gesichter bleiben, wie sie sind. Ein Gesicht, das du gelöscht hast, wird nicht wieder gefunden. Stelle es stattdessen auf dem Reiter **Gelöscht** wieder her. Die anderen Fotos bleiben unberührt. Der nächste Gesichtsscan nach einem Fotoscan prüft weiterhin jedes Foto, dessen Gesichter noch nicht gesucht wurden. Gescannt werden nur deine eigenen Fotos. Ein Ordner muss in deinem Fotoordner oder im Upload-Ordner liegen.

<Since version="1.8.0" /> Drehst du ein Foto, wandern die Gesichtsrahmen mit.

## Ablauf {#workflow}

Wenn der erste Scan fertig ist, geh auf die Seite Gesichter. Benenne ein paar Gesichter pro Person. Wähle dann **Weitere Fotos dieser Personen finden**. Prüfe die Vorschläge, bestätige die richtigen und wähle den Knopf noch einmal. Die besten Ergebnisse erzielst du, wenn alle Personen auf den Bildern bekannt sind und jede Person mindestens ein paar Gesichter hat.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Ein Gesicht direkt auf dem Foto benennen](#name-a-face-from-the-photo-itself): Der Punkt, der zeigt, wie sicher ein Vorschlag ist, saß an der Ecke des Gesichts, wo auch das **⋮** ist, und ein Klick neben das **⋮** suchte stattdessen nach der Person.
- [Ein Gesicht hinzufügen, das der Scan übersehen hat](#add-a-face-the-scan-missed): Wenn das Foto gedreht wurde, während du den Namen getippt hast, wurde der Name am Ort des alten Bildes gespeichert.
- [Eine Gesichtsaktion rückgängig machen](#undo-a-face-action): Die 8 Sekunden zählten ab dem ersten Gesicht, **Rückgängig** ersetzte auch neuere Benennungen, und es hörte beim ersten fehlgeschlagenen Gesicht auf.
- [Gesichter in einigen Fotos oder einem Ordner erneut erkennen](#detect-faces-again-in-some-photos-or-a-folder): Die Rahmen blieben an ihrer alten Stelle, als das Foto gedreht wurde. Bei einem Foto, das um eine Viertelumdrehung gedreht war, lagen sie deshalb neben den Gesichtern. Das Update verschiebt diese Rahmen nicht: **Gesichter erneut scannen** findet das Gesicht wieder an seiner Stelle, und du kannst den Rahmen daneben löschen.

**Bis 1.6.0**

- [Gesichter erneut scannen](#re-scan-faces): Ein einziger Worker hat jedes Foto der Reihe nach angesehen.

**Bis 1.5.x**

- [Die Seite Gesichter öffnen](#open-the-face-dashboard): Die Seite Gesichter öffnete man über **Manage Faces** (Gesichter verwalten) im Menü der Seite Personen.

**Bis 1.4.0**

- [Ein Gesicht benennen](#label-a-face): Während du einen Namen getippt hast, blieben die Treffer in alphabetischer Reihenfolge.
- [Ein Gesicht hinzufügen, das der Scan übersehen hat](#add-a-face-the-scan-missed): Der gezeichnete Rahmen wurde unverändert gespeichert.
- [Gesichter löschen](#delete-faces): Gelöschte Gesichter wurden trotzdem gruppiert. Ein Gemälde oder ein Muster, das du gelöscht hattest, konnte so die Gruppen echter Gesichter weiter zusammenführen oder teilen.

**Bis 1.3.0**

- [Gesichtsmarkierungen in deine Dateien schreiben](#writing-face-tags-to-your-files): Gesichtsmarkierungen wurden in die Originaldatei geschrieben, während die Synchronisierung auf **Aus** stand. Wenn du den Schalter damals eingeschaltet hattest und die Synchronisierung auf **Aus** stand, können deine Originale schon Gesichtsbereiche und Namen von Personen enthalten. LibrePhotos entfernt sie nicht.
- [Gesichter löschen](#delete-faces): Beim Löschen eines Gesichts blieben sein Bereich und sein Name in der Datei.

### Die Namen bis 1.7.0 {#the-names-up-to-170}

<Since version="1.8.0" /> Die Seite sagt, was sie tut, in alltäglichen Worten. Nur die Wörter haben sich geändert. Deine Namen, Vorschläge und gelöschten Gesichter sind noch da, und Links zur Seite funktionieren weiter.

| Bis 1.7.0 | Jetzt |
| ----------- | --- |
| Abgeleitet | **Vorschläge** |
| Unbekannt, Unknown - Other | **Noch nicht erkannt** |
| Benannt | **Benannt** |
| Unknown 001 | **Unbenannte Person 1** |
| Gesichter trainieren | **Weitere Fotos dieser Personen finden** |
| Gesichter kennzeichnen, Kennzeichnen als… | **Wer ist das?**, **Sag, wer das ist…** |
| Cluster, Klassifizierungen (im Filter) | **Alle**, **Personen mit Namen** |
| Sicherheit (im Filter) | **Wie sicher ein Vorschlag sein muss** |
| Gesichtscluster (in Statistiken) | **Ähnliche Gesichter** |
