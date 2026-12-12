---
title: "Gesichtserkennung"
description: "So legst du fest, wer auf deinen Fotos zu sehen ist, auf der Seite Gesichter"
sidebar_position: 7
---

## So funktioniert das Benennen von Personen {#how-naming-works}

<Since version="1.8.0" /> Die Seite **Gesichter** erklärt es einmal, über den Gesichtern. Wähle **Verstanden**, um die Erklärung zu schließen. **So funktioniert das Benennen von Personen** im Menü **⋯** der Seite zeigt sie wieder an. Dieser Browser merkt sich das.

1. Wähle unter **Vorschläge** dort **Namen hinzufügen**, wo die Gruppe ihren Namen hat (oben auf der Karte der Gruppe). Tippe dann ein, wer es ist. Gibt es noch keine solche Gruppe, wähle die Markierung an einem Gesicht unter **Noch nicht erkannt**. LibrePhotos zeigt dir den Schritt, der zu deinen Gesichtern passt.
2. Wähle **Weitere Fotos dieser Personen finden** (auf dem Handy **Weitere Fotos finden**). LibrePhotos sucht in allen deinen Fotos nach denselben Personen.
3. Schau dir die **Vorschläge** an. Wähle das grüne Häkchen, wenn der Name stimmt, oder das Kreuz, wenn er nicht stimmt. Auf dem Handy tippst du vorher auf ein Gesicht.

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

## Die Seite Gesichter öffnen {#open-the-face-dashboard}

Auf der Seite **Gesichter** benennst, prüfst und räumst du Gesichter auf.

<Since version="1.6.0" /> Öffne sie auf einem dieser Wege:

- Unter **Alben** › **Personen** klickst du auf den Link in der Zeile unter dem Titel. Er lautet **_N_ Gesichter zu prüfen**, solange Vorschläge auf dich warten, und sonst **Personen benennen**. Er öffnet den Reiter **Vorschläge**, eingeschränkt auf die Gruppe, die du gerade ansiehst, falls du eine offen hast.
- Auf der Seite einer Person öffnest du das **⋮** (**Personenaktionen**) und wählst **Gesichter prüfen**. Die Seite Gesichter öffnet sich auf dem Reiter **Benannt** mit nur den Gesichtern dieser Person. In der Werkzeugleiste steht ein Chip mit ihrem Namen. Entferne den Chip, um die Gesichter aller Personen zu sehen.
- Du kannst die Seite an die Seitenleiste heften. Klicke dazu unter den Seiten der Seitenleiste auf **Seitenleiste anpassen** und setze den Haken bei **Gesichter**. Die angeheftete Zeile zeigt, wie viele Gesichter auf deine Prüfung warten.
- Drücke `Ctrl+K` (`Cmd+K` auf dem Mac) und tippe „Personen benennen“ ein.

Auf dem Handy findest du Personen unten auf dem Reiter **Alben**. Bis 1.5.x öffnete man die Seite Gesichter über **Manage Faces** (Gesichter verwalten) im Menü der Seite Personen.

## Ein Gesicht benennen {#label-a-face}

Um ein Gesicht zu benennen, wähle es aus und klicke in der Werkzeugleiste auf **Sag, wer das ist…**. Du kannst auch **Sag, wer das ist…** im **⋮**-Menü des Gesichts wählen. Es öffnet sich ein Dialog mit dem Titel **Wer ist das?**. Dort suchst du eine schon vorhandene Person oder legst eine neue an. Wir wollen eine neue Person anlegen. Tippe deshalb den Namen in das Feld **Name** unter **Neue Person** ein und klicke auf **Person hinzufügen**. Der Knopf bleibt ausgegraut, bis du einen Namen eingibst, den es noch nicht gibt. Jetzt gehört das Gesicht zu dieser Person.

Über der Liste der Personen zeigt **Zuletzt benannt** die letzten zehn Personen, denen du Gesichter zugeordnet hast. Jede steht als kleines Gesicht mit dem Namen darunter. Klicke auf eine, um das Gesicht dieser Person zuzuordnen, ohne den Namen zu suchen. Der Bereich verschwindet, sobald du einen Namen tippst. Beim Tippen stehen die Personen, deren Namen passen, mit den meisten Gesichtern zuerst, danach nach Namen. Ist nichts getippt, steht die Liste in alphabetischer Reihenfolge. <Since version="1.5.0" /> Bis 1.4.0 blieben die Treffer in alphabetischer Reihenfolge.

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

<Since version="1.4.0" /> Bis 1.3.0 wurden Gesichtsmarkierungen in die Originaldatei geschrieben, während die Synchronisierung auf **Aus** stand. Wenn du den Schalter damals eingeschaltet hattest und die Synchronisierung auf **Aus** stand, können deine Originale schon Gesichtsbereiche und Namen von Personen enthalten. LibrePhotos entfernt sie nicht.

## Die Benennung eines Gesichts ändern {#change-the-label-of-a-face}

Um ein Gesicht einer anderen Person zuzuordnen, wähle es aus und klicke in der Werkzeugleiste auf **Sag, wer das ist…**. Du kannst auch im **⋮**-Menü des Gesichts **Sag, wer das ist…** wählen. Suche die gewünschte Person und klicke auf sie. Jetzt gehört das Gesicht zu dieser neuen Person.

## Ein Gesicht direkt auf dem Foto benennen {#name-a-face-from-the-photo-itself}

Du musst nicht über die Seite Gesichter gehen. Öffne ein Foto und schau dir den Bereich **Personen** in der Seitenleiste an. Er zeigt jedes Gesicht, das auf dem Foto gefunden wurde, als kleine Kachel mit dem Namen darunter. Dazu gehören auch Gesichter, die noch niemand benannt hat. Zeigst du mit der Maus auf eine Kachel, legt sich ein Rahmen um das Gesicht auf dem Foto. So siehst du, zu welchem Gesicht die Kachel gehört.

Ein Gesicht, das die Gruppierung und die Klassifizierung noch keiner Person zugeordnet haben, steht als **Wer ist das?**. Klicke auf die Kachel (oder auf **Gesicht benennen** im **⋮**) und du öffnest denselben Dialog **Wer ist das?** wie auf der Seite Gesichter. Dort wählst du eine Person oder legst eine neue an. Klickst du auf ein benanntes Gesicht, sucht LibrePhotos nach dieser Person. Das **⋮** in der Ecke jeder Kachel erscheint, wenn du mit der Maus darauf zeigst, auf einem Touchscreen immer. Es enthält die Aktionen für das Gesicht: **Als _Name_ bestätigen** für einen Namen, den die Klassifizierung vermutet hat, **Sag, wer das ist…**, um eine andere Person zu wählen, **Nicht _Name_**, um den Vorschlag abzulehnen, und **Gesicht löschen**, um eine Erkennung zu entfernen, die gar kein Gesicht ist. **Gesicht löschen** fragt vorher nach, genauso wie auf der Seite Gesichter (siehe [Gesichter löschen](#delete-faces)).

<Since version="1.8.0" /> Vor einem Namen, den die Klassifizierung geraten hat, steht ein farbiger Punkt. Er sagt, wie sicher die Vermutung ist: grün über 90 %, orange von 70 bis 90 %, rot darunter. Zeige auf den Punkt, um die Zahl zu sehen. Unter so einem Namen stehen zwei Knöpfe: Das Häkchen ist **Als _Name_ bestätigen** und das Kreuz **Nicht _Name_**. So beantwortest du die Vermutung mit einem Klick, ohne das **⋮** zu öffnen. Beide Knöpfe verschwinden beim ersten Klick, damit ein Gesicht nur eine Antwort bekommt. Lehnt der Server sie ab, kommen sie wieder. Der Punkt verschwindet, sobald die Personen des Fotos aktualisiert sind. Bis 1.7.0 saß der Punkt an der Ecke des Gesichts, wo auch das **⋮** ist, und ein Klick neben das **⋮** suchte stattdessen nach der Person.

Eine Zeile mit **Unbenannte Person 1** oder einer ähnlichen Nummer ist ein Gesicht, das die Gruppierung mit anderen ähnlichen zusammengefasst hat. Niemand hat die Gruppe benannt. Diese Bezeichnung ist der Name der Gruppe, nicht einer Person. Es gibt also nichts zu bestätigen und keinen Eintrag **Als … bestätigen**. Benenne ein solches Gesicht mit **Sag, wer das ist…**.

## Ein Gesicht hinzufügen, das der Scan übersehen hat {#add-a-face-the-scan-missed}

Die Erkennung findet nicht jedes Gesicht. Jemand, der sich von der Kamera abwendet, ein Kind, ein Gesicht unter einem Hut oder mit Sonnenbrille, ein Gesicht, das zu klein oder zu verwischt ist, bekommt keinen Gesichtseintrag. Dann gibt es nichts zu benennen, und die Person erscheint nie auf dem Foto.

Öffne das Foto und klicke oben im Bereich **Personen** der Seitenleiste auf den Knopf mit Person und Pluszeichen (**Ein beim Scan übersehenes Gesicht hinzufügen**). Das Foto wird dunkler, und der Mauszeiger wird zu einem Fadenkreuz. Ziehe einen Rahmen um das Gesicht. Dann öffnet sich der Dialog **Wer ist das?**, und du kannst eine vorhandene Person wählen oder einen neuen Namen tippen. Drücke **Escape** oder klicke in der Seitenleiste auf **Abbrechen**, um abzubrechen, ohne etwas hinzuzufügen.

<Since version="1.5.0" /> Der Rahmen muss nicht genau sein. Solange im Bereich **Personen** „Gesicht in deinem Rahmen wird gesucht…“ steht, schaut sich der Gesichtserkennungsdienst diesen Teil des Fotos allein und vergrößert an. Dort findet er Gesichter, die im ganzen Foto zu klein oder zu schräg sind. Das gefundene Gesicht wird mit eigenem, genauem Rahmen gespeichert. Es bekommt eine Kodierung wie jedes erkannte Gesicht und wird deshalb zu den anderen Gesichtern dieser Person gruppiert. Die Meldung lautet dann „Das Gesicht wurde in deinem Rahmen gefunden und als Person Anna benannt“. Nur ein Gesicht, dessen Mitte im Rahmen liegt, wird übernommen. Liegt kein Gesicht im Rahmen, steht im Bereich **Kein Gesicht im Rahmen gefunden**. Dann kannst du **Meinen Rahmen behalten** wählen. Das Gesicht wird dann wie bisher mit deinem Rahmen und dem Namen gespeichert. Oder du wählst **Neu zeichnen**. Ist der Gesichtserkennungsdienst aus oder antwortet er nicht, wird dein Rahmen so gespeichert, wie du ihn gezeichnet hast. Bis 1.4.0 wurde der gezeichnete Rahmen unverändert gespeichert.

Ein paar Dinge sind gut zu wissen:

- **Das Gesicht, das du hinzufügst, zählt als deine eigene Benennung.** Es wird genauso gespeichert wie ein Gesicht, das du auf der Seite Gesichter benennst. Die Klassifizierung lernt daraus. Wenn du also ein paar übersehene Gesichter hinzufügst, erkennt LibrePhotos diese Person auch an anderen Stellen besser. Ein solches Gesicht startet nie eine eigene Gruppe.
- **Es wird sofort kodiert** vom Gesichtserkennungsdienst. Ist der Dienst nicht erreichbar, bleibt das Gesicht mit seinem Namen gespeichert. Beim nächsten Lauf von **Weitere Fotos dieser Personen finden** bekommt es eine Einbettung.
- **Du kannst kein zweites Gesicht über ein vorhandenes zeichnen.** Liegt dein Rahmen über einem Gesicht, das schon erfasst ist, sagt LibrePhotos das und bittet dich, dieses Gesicht zu benennen. Ein Gesicht, das du _gelöscht_ hast, blockiert dich aber nicht. Wenn du dort einen Rahmen zeichnest, hebst du die Löschung bewusst auf.
- **Zoomen und Verschieben geht, Drehen nicht.** Du kannst hineinzoomen, um einen Rahmen um ein kleines Gesicht zu ziehen. Ist das Foto gedreht, ist der Knopf deaktiviert. Der Rahmen ließe sich dann nicht zuverlässig am Foto ausrichten. Dreh das Foto deshalb zuerst gerade.
- <Since version="1.8.0" /> **Ein Foto, das sich beim Zeichnen ändert, wird nicht benannt.** Wurde die Datei ersetzt oder das Foto gedreht oder bearbeitet, bevor das Gesicht gespeichert wurde, etwa in einem anderen Tab, meldet LibrePhotos, dass sich das Bild geändert hat. Das Foto wird neu geladen. Zeichne den Rahmen dann noch einmal auf dem, was du jetzt siehst. Bis 1.7.0 wurde der Name am Ort des alten Bildes gespeichert.
- **Das Foto braucht eine Vorschau.** Rahmen werden an der großen Vorschau des Fotos gemessen. Ein Foto, das noch nicht ganz verarbeitet ist, kann deshalb kein Gesicht bekommen.

Ist **Einstellungen → Personen, Dinge und Suche → Erweitert → Namen von Personen in deine Fotodateien schreiben** eingeschaltet, wird ein Gesicht, das du von Hand hinzufügst, wie jedes andere als XMP-Bereich in das Foto (oder seine Sidecar-Datei) geschrieben. So bleibt die Arbeit auch in anderen Fotoprogrammen nutzbar.

## Weitere Fotos der Personen finden, die du benannt hast {#train-faces}

Wenn du in der Werkzeugleiste der Seite Gesichter auf **Weitere Fotos dieser Personen finden** klickst (auf dem Handy **Weitere Fotos finden**), oder auf den Knopf **Finden** auf der [Seite Bibliothek](./library.md) (**Kontomenü > Bibliothek**, unter **Gesichter & Personen**), dann fasst das System ähnlich aussehende Gesichter zusammen. Für jedes Gesicht, das wie eine Person aussieht, die du benannt hast, schlägt es einen Namen vor. Eine Gruppe, die niemand kennt, wird zu einer unbenannten Person. Dieser kannst du einen Namen geben.

<Since version="1.5.0" /> Nach Uploads musst du das nicht mehr auslösen. Sobald mindestens 20 neue Gesichter (und 2 % aller deiner Gesichter) dazugekommen sind, gruppiert und trainiert LibrePhotos selbst. Das geschieht eine halbe Stunde nach deinem letzten Upload, höchstens einmal pro Stunde und nicht innerhalb von 15 Minuten, nachdem du ein Gesicht benannt hast (siehe [Ähnliche Gesichter finden](./job-system.md#find-similar-faces)). Deine Namen und Markierungen bleiben, wie sie sind.

<Since version="1.5.0" /> Die Gruppierung ersetzt nur ihre eigenen Gruppen („Unbenannte Person 1“ und ähnliche). Eine Person, die du benannt hast, bleibt bestehen, auch wenn sie keine Gesichter mehr hat. Dazu gehört eine Person, die du von Hand angelegt hast, oder eine, deren Gesichter du alle zu jemand anderem verschoben hast. Sie behält ihren Namen und ihr [Geburtsdatum](./albums.md#birth-date-and-age). Um so eine Person loszuwerden, lösche sie auf ihrer Seite. Bis 1.4.0 löschte jede Gruppierung alle benannten Personen ohne Gesichter, und zwar die von jedem Benutzer.

Die Seite Gesichter hat vier Reiter: **Vorschläge** (die Treffer aus dem Training), **Noch nicht erkannt** (Gesichter, zu denen es keinen Treffer gibt, oder die du abgelehnt hast), **Benannt** (Gesichter, die du schon benannt hast) und **Gelöscht** (Gesichter, die du gelöscht hast, damit du sie [wiederherstellen](#restore-deleted-faces) kannst). Um die Empfehlungen zu sehen, gehst du auf den Reiter **Vorschläge**. Dort siehst du bei jedem Gesicht, wie sicher der Treffer ist. Standardmäßig zeigt die Seite Gesichter nur Treffer, die zu mindestens 70 % sicher sind. Willst du diese Grenze senken und schwächere Empfehlungen sehen, öffne in der Werkzeugleiste **Filter** und ändere **Wie sicher ein Vorschlag sein muss**. Das gilt für die Reiter **Vorschläge** und **Noch nicht erkannt**. Im selben Fenster kannst du unter **Anzeigen** zwischen **Alle** und **Personen mit Namen** wechseln. **Alle** zeigt auch Gruppen ähnlich aussehender Gesichter ohne Namen.

<Since version="1.5.0" /> Eine Person mit einem [Geburtsdatum](./albums.md#birth-date-and-age) wird nie für ein Gesicht auf einem Foto vorgeschlagen, das mehr als einen Tag vor ihrer Geburt gemacht wurde. Stattdessen schlägt das Training die nächstwahrscheinliche Person vor oder niemanden. Fotos ohne Datum werden nicht gefiltert, und du kannst jedes Gesicht trotzdem von Hand benennen. Trainiere nach dem Setzen eines Geburtsdatums noch einmal, damit die Vorschläge aktualisiert werden.

Jeder Reiter zeigt an, wie viele Gesichter er enthält. Wenn du mit der Maus über einen Reiter zeigst, siehst du, zu wie vielen Personen diese Gesichter gehören. Die Zahlen folgen den Einstellungen **Sortieren** und **Filter**. Sie stimmen also immer mit den Gesichtern auf dem Bildschirm überein.

<Since version="1.5.0" /> Die Seite Gesichter lässt die Gesichter von Fotos weg, die auch die Fotolisten weglassen. Das sind Fotos im [Papierkorb](./trash.md), ausgeblendete Fotos und [fehlende Fotos](./missing-photos.md). Sie werden auch in den Reitern nicht gezählt, und das Training nutzt sie nicht. Stellst du ein Foto aus dem Papierkorb wieder her, kommen seine Gesichter zurück. Bis 1.4.0 zeigte die Seite Gesichter sie trotzdem an. Die Kopien, die du aus einer Duplikatgruppe in den Papierkorb verschoben hattest, hatten dann noch Gesichter zum Benennen.

### Viele Gesichter auf einmal beantworten {#answer-many-faces-at-once}

<Since version="1.8.0" /> Auf dem Reiter **Vorschläge** zeigt eine Person mit Namen neben dem Namen **Alle _N_ auswählen** und **Alle _N_ bestätigen**. Beide Knöpfe betreffen alle Gesichter der Gruppe, auch die weiter unten, die noch nicht geladen sind. **Alle _N_ auswählen** wählt alle aus. **Alle _N_ bestätigen** bestätigt alle als diese Person. Bei mehr als 100 Gesichtern fragt **Alle _N_ bestätigen** vorher nach. Während die Gesichter laden, zeigt sich ein Ladesymbol neben dem Kästchen oder auf dem grünen Knopf. Ein zweiter Klick auf den grünen Knopf tut nichts. Ein zweiter Klick auf das Kästchen beendet **Alle auswählen**. Das gilt auch für jede Änderung der Auswahl, bevor die Gesichter angekommen sind. Ein Gesicht, das schon unterwegs ist oder das du beantwortet hast, während die Gesichter geladen wurden, wird ausgelassen. So wird kein Gesicht zweimal beantwortet. Auf dem Handy oder in einer zugeklappten Gruppe sind die Knöpfe kleiner: ein Kästchen und ein grüner Knopf mit der Zahl. Bis 1.7.0 bestätigte das Häkchen der Gruppe nur die bis dahin geladenen Gesichter, und das Kästchen hatte keinen Text.

Klicke auf ein Gesicht, um es auszuwählen. Um alle Gesichter vom zuletzt angeklickten bis zu einem anderen auszuwählen, halte **Shift** gedrückt und klicke auf das andere Gesicht. Ein Screenreader liest diesen Hinweis bei jedem Gesicht vor. Ausgewählte Gesichter bekommen einen blauen Haken. Die Werkzeugleiste zeigt dann beschriftete Knöpfe:

- **_N_ ausgewählt** mit einem Kreuz hebt die Auswahl auf.
- **_N_ bestätigen** (grün) bestätigt jedes ausgewählte Gesicht als Person seiner eigenen Gruppe. Sind Gesichter mehrerer Personen ausgewählt, sagt der Tooltip am Knopf, wer welche bekommt, zum Beispiel „5 als Anna, 1 als Peter“. Jede Person bekommt ihre Gesichter in einer einzigen Anfrage. Ein ausgewähltes Gesicht, dessen Gruppe keinen Namen hat (etwa „Unbenannte Person 1“ oder „Noch nicht erkannt“), wird niemandem zugeordnet. Es bleibt ausgewählt, und die Werkzeugleiste sagt, wie viele solche Gesichter es sind.
- **Nicht diese Person** schickt die ausgewählten Gesichter nach **Noch nicht erkannt**. Auf dem Reiter **Noch nicht erkannt** gibt es diesen Knopf nicht, weil die Gesichter dort schon sind.
- **Sag, wer das ist…** öffnet **Wer ist das?** für die ausgewählten Gesichter.
- **Löschen** löscht sie, nachdem du bestätigt hast.

Bei einem ausgewählten Gesicht fragen die Knöpfe nach diesem Gesicht: **Als _Name_ bestätigen**, **Nicht _Name_** und **Foto anzeigen**.

Auf dem Handy oder in einem schmalen Fenster liegen die Auswahlknöpfe in einer Leiste unten auf dem Bildschirm. Sie sind groß genug für den Daumen. Die Leiste zeigt außerdem, wessen Gesichter **Bestätigen** bestätigt.

### Personen durchsehen {#browse-people}

<Since version="1.4.0" />

Jede Gruppe beginnt mit einer Zeile. Sie zeigt das Gesicht der Person, ihren Namen und wie viele Gesichter sie hat. Das Gesicht ist das Titelbild von der Seite **Personen**. Eine Gruppe wie „Unbenannte Person 1“ zeigt ein schlichtes Personensymbol, denn sie ist noch niemand. <Since version="1.8.0" /> Bis 1.7.0 zeigte eine solche Gruppe dort ihr erstes Gesicht. Klicke auf den Pfeil neben dem Gesicht, um die Person zuzuklappen. Dann wird sie auf eine einzige Kachel mit Gesicht, Name und Anzahl der Gesichter verkleinert. Zugeklappte Personen stehen nebeneinander. **Alle Gruppen einklappen** im **⋯** der Werkzeugleiste (**Weitere Aktionen**) klappt jede Gruppe auf einmal zu. Der Reiter wird dann zu einem Raster von Personen. Eine zugeklappte Person lädt außer dem Titelbild keine Gesichter. Deshalb öffnet sich eine große Bibliothek so schneller. Klicke auf eine Kachel, um die Gesichter dieser Person wieder zu sehen. Die Seite Gesichter merkt sich pro Reiter, welche Personen du zugeklappt hast.

<Since version="1.8.0" /> Jede Gruppe sitzt auf einer eigenen Karte, damit klar ist, welche Gesichter zu wem gehören. Jede Karte beginnt mit derselben Namenszeile: das Gesicht (oder das Personensymbol), der Name über der Zahl der Gesichter und die Knöpfe rechts. Eine Gruppe, deren Gesichter in eine Zeile passen, und eine zugeklappte Gruppe sind eine Karte, die nur so breit ist wie ihre Gesichter. Diese Karten stehen nebeneinander in Reihen. Fehlt einer Reihe nur ein kleines Stück bis zum rechten Rand, teilen ihre Karten den Rest unter sich auf, sodass die Reihen gleichmäßig enden. Eine Gruppe mit mehr Gesichtern, als in eine Zeile passen, geht über die volle Breite. Auf dem Handy reicht jede Reihe von Karten bis zum rechten Rand. Bis 1.7.0 standen die Gesichter einer offenen Gruppe paarweise, kleine Gruppen hatten Name und Zahl in zwei Zeilen, und eine Gruppe mit fünf bis zehn Gesichtern nahm immer die volle Breite.

<Since version="1.8.0" /> Wenn du durch eine lange Gruppe scrollst, bleibt ihre Namenszeile mit **Alle _N_ auswählen**, **Alle _N_ bestätigen** und **⋮** oben in der Liste stehen, bis das Ende der Gruppe sie wegschiebt. Bis 1.7.0 scrollte die Namenszeile mit den ersten Gesichtern weg.

Der Knopf **Sortieren** in der Werkzeugleiste (auf dem Handy ein Symbol) legt zwei Reihenfolgen fest. Unter **Sortieren nach** sortiert **Sicherste zuerst** oder **Älteste zuerst** die Gesichter innerhalb jeder Gruppe. Unter **Personen ordnen** sortiert **A–Z** die Personen nach Namen, und **Meiste Gesichter** setzt die Personen mit den meisten Gesichtern nach vorn. **Noch nicht erkannt** steht immer ganz am Ende. Die Buchstabenleiste rechts erscheint nur bei der Reihenfolge **A–Z**. <Since version="1.8.0" /> Sie zeigt einen Namen nur, solange du darauf zeigst oder sie ziehst. Beim bloßen Scrollen sagt die Namenszeile oben in der Liste, wessen Gesichter du gerade siehst. Bis 1.7.0 konnte der Name neben der Leiste über den Gesichtern einer anderen Person stehen.

<Since version="1.8.0" /> **Neueste zuerst** sortiert die Gesichter nach dem Datum ihres Fotos, das neueste Foto zuerst. So kannst du Gesichter aus den letzten Fotos vor alten benennen ([#3000](https://github.com/LibrePhotos/librephotos/issues/3000)). Fotos ohne Datum kommen zuletzt. Bis 1.7.0 hieß **Älteste zuerst** noch **Datum** und war die einzige Sortierung nach Datum.

<Since version="1.5.0" /> Die dritte Reihenfolge, **Ähnliche Gesichter zusammen**, stellt Gruppen mit ähnlich aussehenden Gesichtern nebeneinander. Sie beginnt mit der Gruppe, die die meisten Gesichter hat. Danach kommt immer die Gruppe, die der letzten am ähnlichsten sieht. Die Cluster einer Person („Unbenannte Person 14“, „Unbenannte Person 87“) stehen daher meist hintereinander auf dem Reiter **Vorschläge**, oft direkt nach dem Namen dieser Person, wenn sie schon benannt ist. Benenne sie in einem Durchgang oder wähle die Gesichter mehrerer Gruppen gleichzeitig aus. Gruppen ohne Cluster (zum Beispiel Gesichter, die nur das Training vorgeschlagen hat) kommen nach den anderen, nach Namen sortiert. Hat eine Bibliothek mehr als 3.000 Gruppen, bleibt in dieser Ansicht die Namensreihenfolge.

<Since version="1.4.0" /> Um einen Kreis von Personen nach dem anderen zu benennen, öffnest du **Filter** und wählst unter **Gruppen** eine Gruppe aus. Solange du keine wählst, steht dort **Alle Personen**. Die Reiter **Benannt** und **Vorschläge** zeigen dann nur die Personen dieser [Gruppe](./albums.md#groups-of-people), und die Zahlen der Reiter folgen dem. **Gruppen verwalten…** darunter benennt Gruppen um, löscht sie und legt neue an. Der Reiter **Noch nicht erkannt** hat keine Personen, deshalb ist das Feld dort ausgeblendet.

### Ein Gesicht bearbeiten {#act-on-one-face}

<Since version="1.8.0" /> Du kannst Gesichter einzeln prüfen, ohne sie vorher auszuwählen. Zeige mit der Maus auf ein Gesicht oder springe mit der Taste **Tab** dorthin. Dann erscheinen seine Knöpfe:

- **✓** (unten rechts, der grüne) ist **Als _Name_ bestätigen**. Das bestätigt das Gesicht mit einem Klick als Person seiner Gruppe. Den Knopf gibt es nur auf dem Reiter Vorschläge, bei Gruppen von Personen mit Namen. Eine Gruppe wie „Unbenannte Person 1“ hat keinen Namen, also gibt es nichts zu bestätigen.
- **✕** (unten rechts, neben dem ✓, rot, wenn du darauf zeigst) ist **Nicht _Name_**. Damit geht ein falsch zugeordnetes Gesicht zurück nach **Noch nicht erkannt**. In einem Cluster heißt der Knopf **Nach „Noch nicht erkannt“ verschieben**. Auf dem Reiter **Benannt** nimmt er den Namen zurück.
- Die Lupe (oben rechts) ist **Foto anzeigen**. Sie öffnet das Foto mit diesem Gesicht im Rahmen, siehe [Ein Gesicht auf seinem Foto prüfen](#check-a-face-on-its-photo).
- **⋮** (oben links) öffnet das Menü des Gesichts mit **Sag, wer das ist…**, **Foto anzeigen** und **Gesicht löschen**. Ein Rechtsklick auf das Gesicht öffnet es auch.

Das Gesicht, auf das du zeigst, bekommt einen blauen Rahmen, und der obere und der untere Rand werden etwas dunkler, damit die Knöpfe hervortreten. Das Gesicht selbst wird nicht abgedunkelt. Das ✓ und das ✕ sind etwas größer als die Lupe und das ⋮, denn du brauchst sie am meisten. Nach kurzer Pause zeigt ein Tooltip unter dem Gesicht in einer Zeile, wie sicher der Vorschlag ist und von wann das Foto ist, zum Beispiel „89 % sicher · 4. März 2019“ (nur am unteren Rand des Fensters öffnet er sich über dem Gesicht). So verdeckt er nie den Namen der Gruppe.

Auf dem Reiter **Noch nicht erkannt** ist der Markierungsknopf (**Sag, wer das ist…**) unten rechts zu sehen, wenn du auf ein Gesicht zeigst oder mit der Taste **Tab** hingehst, und auf einem Touchscreen immer. Bis 1.7.0 war er immer zu sehen. Auf dem Reiter **Gelöscht** hat ein Gesicht **Gesicht wiederherstellen** und die Lupe. Sind Gesichter ausgewählt, behält ein Gesicht nur die Lupe. Die Knöpfe der Werkzeugleiste wirken dann auf die Auswahl. Die Zeit eines Videos bleibt in der Ecke unten links, solange die Knöpfe zu sehen sind. Wo die Zeit die Knöpfe berühren würde, etwa neben dem ✓ und ✕ eines Vorschlags, zeigt sie dann nur ihr **▶**.

Auf einem Handy oder Tablet gibt es keine Mausbewegung. Die kleinen Knöpfe werden dort nicht angezeigt. Tippe auf ein Gesicht, um es auszuwählen. Die Leiste unten auf dem Bildschirm fragt dann nach diesem Gesicht (**Als _Name_ bestätigen**, **Nicht _Name_**, **Foto anzeigen**). Die Knöpfe sind groß genug für den Daumen. Ein Tippen, das die Seite scrollt, wählt nichts aus. Bis 1.7.0 waren ✓ und ⋮ auf einem Touchscreen immer zu sehen. Ein langer Druck öffnete das Menü.

Bis 1.7.0 hatte ein Gesicht einen Knopf für die Person mit Häkchen. **Nicht _Name_** stand in seinem Menü.

#### Tasten bei einem Gesicht {#keys-on-a-face}

<Since version="1.8.0" /> Solange ein Gesicht den Tastaturfokus hat:

| Taste | Was sie tut |
| --- | --- |
| `C` | Als vorgeschlagene Person bestätigen |
| `X` | Nicht diese Person |
| `Space` | Gesicht auswählen oder abwählen (`Shift+Space` wählt bis zu ihm) |
| `P` oder `Enter` | Foto anzeigen |
| Pfeiltasten | Zum nächsten Gesicht in diese Richtung gehen |

Ist das Gesicht Teil einer Auswahl, beantworten `C` und `X` die ganze Auswahl. Nach einer Antwort wird das Gesicht abgedunkelt, bis der Server es verarbeitet hat. Bis dahin tun `C` und `X` dort nichts. Dann springt der Fokus zum nächsten Gesicht. Auch die Auswahlknöpfe lassen ein abgedunkeltes Gesicht weg. Die Tasten tun nichts, solange du in einem Feld tippst. Die Liste der Tastenkürzel (`?`) zeigt sie ebenfalls. Bis 1.7.0 hat `Enter` das Gesicht ausgewählt.

#### Ein Gesicht auf seinem Foto prüfen {#check-a-face-on-its-photo}

<Since version="1.8.0" /> **Foto anzeigen** öffnet die Fotoansicht bei diesem Gesicht. Der Rest des Fotos wird abgedunkelt und das Gesicht bekommt einen farbigen Rahmen. So erkennst du, nach welchem Gesicht gefragt wird, auch auf einem Foto mit mehreren Personen. Der Rahmen folgt dem Foto, wenn du hineinzoomst. Der Titel oben sagt, in welcher Gruppe das Gesicht ist und das wievielte, zum Beispiel „Anna · 3 von 17“ (eine Gruppe ohne Namen heißt wie auf der Seite „Unbenannte Person 7“). Eine Leiste unten fragt genau nach diesem Gesicht. Ihre erste Zeile sagt, was gefragt wird und wo du bist, zum Beispiel „Ist das Anna? · 3 von 17“ („Wer ist das?“ bei einem Gesicht ohne Namen, „Ist das wirklich Anna?“ auf dem Reiter Benannt, „Anna das Gesicht zurückgeben?“ auf dem Reiter Gelöscht). Darunter stehen das Gesicht selbst, mit demselben farbigen Rahmen wie auf dem Foto, und die Knöpfe: **Als _Name_ bestätigen** und **Nicht _Name_** auf dem Reiter Vorschläge, **Nicht _Name_** auf dem Reiter Benannt, **Sag, wer das ist…** auf jedem Reiter außer Gelöscht, und **Gesicht wiederherstellen** auf dem Reiter Gelöscht. `C` und `X` beantworten es ebenfalls.

Nach **Als _Name_ bestätigen**, **Nicht _Name_** oder **Gesicht wiederherstellen** bleibt die Ansicht offen und zeigt das nächste Gesicht: das nächste derselben Gruppe, danach das erste Gesicht der nächsten Gruppe. Sie überspringt Gesichter, die noch laden, und Gesichter, die du schon beantwortet hast. Nach dem letzten Gesicht der Liste geht sie zum nächsten davor zurück. Ist kein Gesicht mehr zu beantworten, schließt sich die Ansicht, und der Fokus liegt auf dem nächsten Gesicht der Seite. Schließt du sie selbst, liegt der Fokus auf dem Gesicht, das sie zuletzt gezeigt hat. **Sag, wer das ist…** schließt die Ansicht und öffnet den Dialog zum Benennen. Die Meldung mit **Rückgängig** erscheint über der Ansicht.

Ein Gesicht, das auf einem späteren Bild eines Videos gefunden wurde, öffnet sich mit dem Video angehalten in der Sekunde, in der das Gesicht gefunden wurde, und um das Gesicht herum abgedunkelt wie bei einem Foto. Drückst du auf Abspielen, blendet der Rahmen aus, sobald das Video eine Sekunde weitergelaufen ist. Er kommt wieder, wenn du zu diesem Zeitpunkt zurückgehst. Ein Gesicht im ersten Bild eines Videos ist während der ersten Sekunde des Videos markiert.

Die Pfeiltasten und die Vorschaubilder gehen von Gesicht zu Gesicht der Liste, nicht von Foto zu Foto. Ein Foto mit zwei Gesichtern in der Liste wird deshalb zweimal gezeigt, jedes Mal mit seinem eigenen Gesicht im Rahmen. Ein Gesicht, das inzwischen jemand beantwortet hat oder das die Liste verlassen hat, zeigt **Zu diesem Gesicht gibt es schon eine Antwort.** statt Antwortknöpfen. Öffnest du die Ansicht aus einer Auswahl, beantwortet sie nur das gezeigte Gesicht. Der Rest der Auswahl bleibt, wie er ist.

Der Rahmen wird auf Fotos gezeichnet. Ein Video zeigt die Leiste ohne Rahmen, weil das Gesicht in einem späteren Bild stecken kann. Gelöschte Gesichter haben ebenfalls keinen Rahmen. Auf dem Handy wird die Leiste ausgeblendet, wenn der Infobereich das Foto verdeckt.

#### „Nicht _Name_“ wird gemerkt {#not-_name_-is-remembered}

<Since version="1.5.0" /> Schickst du ein Gesicht mit **Nicht _Name_** zurück (oder mit **Nicht diese Person** in der Werkzeugleiste oder mit [**Von dieser Person entfernen**](./albums.md) auf den Fotos einer Person), merkt sich LibrePhotos, dass dieses Gesicht nicht diese Person ist. **Weitere Fotos dieser Personen finden** schlägt diese Person für dieses Gesicht nie wieder vor. Es kann aber jemand anderen vorschlagen oder das Gesicht unter **Noch nicht erkannt** lassen. Die Meldung nach **Nicht _Name_** sagt das, zum Beispiel „Anna won't be suggested for this face again“ (Anna wird für dieses Gesicht nicht mehr vorgeschlagen). Um es zurückzunehmen, klicke in der Meldung auf **Rückgängig**. Oder benenne das Gesicht selbst als diese Person. Führst du [Anna mit einer anderen Person zusammen](./albums.md#merging-two-people), wird das Gesicht auch nicht als die zusammengeführte Person vorgeschlagen. Bis 1.4.0 schlug das nächste Training oft wieder dieselbe Person vor.

Ein Gesicht, mit dem du etwas gemacht hast, verblasst und verlässt die Gruppe, sobald die Liste neu geladen ist.

<Since version="1.4.0" /> Ein Gesicht ohne Vorschaubild (Gesichter aus alten Versionen oder ein Vorschaubild, das nicht gespeichert werden konnte) zeigt ein graues Personensymbol statt des Gesichts. Es ist ein Gesicht wie jedes andere. Du kannst es auswählen, benennen, sein Foto mit **Foto anzeigen** öffnen, um zu sehen, wer es ist, oder es löschen. Der nächste Gesichtsscan (siehe [Gesichter erneut scannen](#re-scan-faces)) schneidet ihm das Vorschaubild aus dem Foto neu zu.

## Gesichter löschen {#delete-faces}

Manchmal findet die Gesichtserkennung etwas, das gar kein Gesicht ist. Um es zu entfernen, wähle das Gesicht aus und klicke in der Werkzeugleiste auf **Löschen**. Du kannst auch **Gesicht löschen** im ⋮-Menü des Gesichts wählen. Vorher erscheint ein Bestätigungsdialog. Danach ist das Gesicht überall in LibrePhotos ausgeblendet. Es verschwindet von der Seite Gesichter, aus der Gesichterliste der Person und aus der Gesichterliste des Fotos. Es wird nicht mehr fürs Training, die Gruppierung oder die Klassifizierung genutzt. Beachte: Das Ausblenden gibt keinen Speicherplatz frei. Der zugeschnittene Gesichtsausschnitt und seine Einbettung bleiben erhalten. So wird dieselbe Stelle bei einem späteren Scan nicht wieder erkannt, und das Gesicht kann [wiederhergestellt](#restore-deleted-faces) werden.

<Since version="1.5.0" /> Bis 1.4.0 wurden gelöschte Gesichter trotzdem gruppiert. Ein gelöschtes Gemälde oder Muster konnte deshalb die Gruppen echter Gesichter zusammenführen oder teilen.

Ist **Namen von Personen in deine Fotodateien schreiben** eingeschaltet, nimmt das Löschen von Gesichtern sie auch aus den Dateien heraus. Die Gesichtsbereiche jedes betroffenen Fotos werden in einem Hintergrundauftrag aus den übrigen Gesichtern neu geschrieben. Der Name der gelöschten Person wird aus den Schlagwörtern des Fotos entfernt. Wird das letzte Gesicht eines Fotos gelöscht, werden seine Bereiche komplett geleert. Dazu gehören auch Bereiche, die ein anderes Fotoprogramm wie digiKam geschrieben hat und die LibrePhotos übernommen hat. Die Mediendatei verliert dann `XMP-mwg-rs:RegionInfo`. Bei **In Sidecar-Datei speichern** bekommt die Sidecar-Datei eine leere Bereichsliste. Die Bereiche, die noch in der Originaldatei stehen, werden dadurch verdeckt. Ein Name, den du auch als Tag am Foto hinzugefügt hast, bleibt als Schlagwort. Geändert werden nur die XMP-MWG-Bereiche. Microsoft-Fotobereiche (`XMP-MP:RegionInfo`) und die Einträge `People/…` von digiKam in `XMP-digiKam:TagsList` bleiben in der Datei. <Since version="1.4.0" /> Bis 1.3.0 blieben beim Löschen eines Gesichts sein Bereich und sein Name in der Datei.

Ein Gesicht, das zweimal auf demselben Foto gespeichert ist (zwei überlappende Rahmen, etwa aus einem alten Scan und aus Gesichtsbereichen in der Datei), kann ein Administrator für die ganze Installation mit [Doppelte Gesichter entfernen](./job-system.md#remove-duplicate-faces) bereinigen.

## Eine Gesichtsaktion rückgängig machen {#undo-a-face-action}

<Since version="1.4.0" />

Die Meldung, die ein Löschen oder eine Benennung bestätigt (**Sag, wer das ist…**, **Als _Name_ bestätigen**, **_N_ bestätigen**, **Alle _N_ bestätigen**) oder eine falsche Zuordnung (**Nicht _Name_**, **Nicht diese Person**), hat einen Knopf **Rückgängig**. <Since version="1.8.0" /> Dasselbe gilt für `C` und `X` und für die Antworten in der Fotoansicht. Die Meldung bleibt 8 Sekunden lang, länger, wenn du mit der Maus darauf zeigst. **Rückgängig** setzt die Gesichter genau so zurück, wie sie waren. Gelöschte Gesichter kommen zu ihrer Person zurück. Benannte Gesichter kommen auf den Reiter zurück, von dem sie kamen, mit dem Vorschlag, den sie hatten. Ein Gesicht, das du auf dem Reiter Vorschläge bestätigt hast, ist also wieder ein Vorschlag auf dem Reiter Vorschläge. Handelst du nacheinander mit mehreren Gesichtern, zählt die Meldung sie zusammen. Ihr **Rückgängig** nimmt alle zurück.

<Since version="1.8.0" /> Die 8 Sekunden beginnen neu bei jedem Gesicht, das die Meldung zusammenzählt. Die Meldung bleibt, solange ihr Knopf **Rückgängig** den Tastaturfokus hat. **Rückgängig** lässt ein Gesicht in Ruhe, das du (oder jemand in einem anderen Tab) seitdem neu benannt hast. Wenn du zum Beispiel fünf Gesichter als Anna benennst, eines davon in Ben änderst und dann Anna rückgängig machst, behält Ben sein Gesicht. Eine Meldung sagt dann: „1 face was named again since and stays as it is“ (1 Gesicht wurde seitdem neu benannt und bleibt so). Kann ein Gesicht nicht zurückgesetzt werden, sagt LibrePhotos das und setzt trotzdem die übrigen zurück. Bis 1.7.0 zählten die 8 Sekunden ab dem ersten Gesicht, **Rückgängig** ersetzte auch neuere Benennungen, und es hörte beim ersten fehlgeschlagenen Gesicht auf.

### Gelöschte Gesichter wiederherstellen {#restore-deleted-faces}

Der Reiter **Gelöscht** listet jedes Gesicht, das du gelöscht hast. Gruppiert wird nach der Person, zu der das Gesicht gehörte. Gelöschte Gesichter ohne Person stehen unter „Noch nicht erkannt“. Um Gesichter zurückzuholen:

- wähle sie aus und klicke in der Werkzeugleiste auf **_N_ Gesichter wiederherstellen**,
- klicke neben dem Namen einer Person auf den Wiederherstellen-Knopf, um alle Gesichter dieser Person zurückzuholen, oder
- zeige auf ein Gesicht und klicke auf seinen Knopf **Gesicht wiederherstellen**.

Ein wiederhergestelltes Gesicht geht zurück zu seiner Person (oder zu den unbekannten Gesichtern). Es zählt dann wieder für diese Person und wird bei der Suche unter ihrem Namen gefunden. Ist **Namen von Personen in deine Fotodateien schreiben** eingeschaltet, wird der Gesichtsbereich und der Name der Person wieder in das Foto geschrieben.

## Gesichter erneut scannen {#re-scan-faces}

Gesichter erneut scannen geht noch einmal durch alle deine Fotos. Jedes Gesicht, das dabei gefunden wird und noch keinen Gesichtseintrag hat, wird hinzugefügt. Das dauert eine Weile, weil alle Fotos erneut angesehen werden.

<Since version="1.7.0" /> Ein Gesichtsscan arbeitet die Fotos in Paketen zu je 64 ab. So können mehrere Hintergrund-Worker gleichzeitig daran arbeiten. Ist das letzte Paket fertig, laufen **Gesichts-Embeddings erstellen** und danach **Ähnliche Gesichter finden** einmal durch. Das geschieht aber nur, wenn kein solcher Auftrag von dir schon wartet oder läuft. Brichst du den Scan ab oder schlägt er fehl, weil der Gesichtsdienst nicht erreichbar ist, läuft keiner von beiden. Bis 1.6.0 hat ein einziger Worker jedes Foto der Reihe nach angesehen.

<Since version="1.4.0" /> Jeder Gesichtsscan gibt jedem Gesicht ohne Vorschaubild ein neues. Das gilt für den Scan nach einem Fotoscan genauso wie für Gesichter erneut scannen. Das neue Vorschaubild wird aus dem Foto geschnitten, auf dem das Gesicht gefunden wurde. Hat ein Foto kein Vorschaubild, bleibt das graue Personensymbol, bis das Foto eines hat.

<Since version="1.9.0" /> Danach misst jeder Gesichtsscan die Schärfe und die relative Größe deiner Gesichter, die noch keine haben. Ein Gesicht, das Gesichter erneut scannen wiederfindet, bekommt die Sicherheit des Detektors, wenn es noch keine hat. Siehe [Gesichtsqualität](#face-quality).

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

<Since version="1.8.0" /> Drehst du ein Foto, wandern die Gesichtsrahmen mit. Bis 1.7.0 blieben die Rahmen an ihrer alten Stelle. Bei einem Foto, das um eine Viertelumdrehung gedreht war, lagen sie deshalb neben den Gesichtern. Das Update verschiebt die alten Rahmen nicht. **Gesichter erneut scannen** findet das Gesicht an seiner Stelle erneut. Den Rahmen daneben kannst du löschen.

## Ablauf {#workflow}

Wenn der erste Scan fertig ist, geh auf die Seite Gesichter. Benenne ein paar Gesichter pro Person. Wähle dann **Weitere Fotos dieser Personen finden**. Prüfe die Vorschläge, bestätige die richtigen und wähle den Knopf noch einmal. Die besten Ergebnisse erzielst du, wenn alle Personen auf den Bildern bekannt sind und jede Person mindestens ein paar Gesichter hat.

## Ablauf der Verarbeitung {#pipeline}

### Gesichtserkennung {#face-detection}

Gesichter werden mit [InsightFace](https://github.com/deepinsight/insightface) erkannt. Dessen Erkennung (SCRFD) findet die Gesichter auf jedem Foto und liefert für jedes gesehene Gesicht einen Rahmen. Sie ersetzt die älteren dlib-Erkennungen. Deshalb gibt es keine Wahl mehr zwischen `hog` und `cnn`. Für alle wird eine einzige Erkennung genutzt.

Fotos, die schon XMP-`RegionInfo`-Gesichtsbereiche in der Datei oder ihrer XMP-Sidecar-Datei haben, werden zuerst gelesen. Solche Bereiche schreiben zum Beispiel digiKam, Lightroom oder XnView. Jeder Bereich mit `Type="Face"` und brauchbaren Koordinaten wird so übernommen. Trägt der Bereich einen `Name`, wird die passende Person angelegt und das Gesicht automatisch benannt. Die InsightFace-Erkennung schaut sich das Foto trotzdem an, denn andere Fotoprogramme speichern Bereiche meist nur für die Gesichter, die jemand dort markiert hat. Ein erkanntes Gesicht, das sich mit einem Bereich überschneidet, ist dasselbe Gesicht. Es wird nicht noch einmal hinzugefügt, und es bekommt seine ArcFace-Einbettung. Jedes andere erkannte Gesicht wird wie üblich hinzugefügt. Bereiche ohne überschneidende Erkennung bekommen ihre Einbettung beim nächsten Training oder erneuten Scan. So funktionieren Gruppierung und Klassifizierung auch bei ihnen normal.

<Since version="1.7.0" /> Ein Foto, dessen Datei nicht mehr bekannt ist, etwa weil die Datei während des Gesichtsscans gelöscht wurde, bekommt die Gesichter, die die Erkennung in seiner Vorschau findet. Seine Gesichtsbereiche werden nicht gelesen. Bis 1.6.0 ist ein solches Foto beim Gesichtsscan fehlgeschlagen und wurde bei jedem Lauf erneut versucht.

<Since version="1.5.0" /> Die Erkennung speichert jedes Gesicht, das sie findet. Außer du stellst unter [Einstellungen](./settings/index.md#face-options) → Personen, Dinge und Suche → Erweitert eine Größe unter **Kleine Gesichter auslassen** ein. Dann werden bei neuen Scans Gesichter übersprungen, die kleiner sind als dieser Anteil der kürzeren Seite des Fotos. Gesichtsbereiche aus der Datei bleiben immer erhalten.

### Gesichter in Videos {#faces-in-videos}

<Since version="1.5.0" /> Ein Video wird nicht nur auf seinem ersten Bild gelesen, dem Bild, das seine Vorschau zeigt. Der Gesichtsscan liest auch bis zu 8 Bilder, verteilt von 5 % bis 95 % des Videos (höchstens eines pro Sekunde, deshalb bekommt ein kurzer Clip weniger), und sucht darin nach Gesichtern. Eine Person, die auf mehreren Bildern zu sehen ist, bekommt für das Video ein einziges Gesicht, das größte, das gefunden wurde. Ein Gesicht, das einem Gesicht des Videos schon ähnlich sieht (dem vom ersten Bild oder einem, das ein früherer Scan gefunden hat), ist dieselbe Person und wird nicht noch einmal hinzugefügt. Das Video erscheint dann im Album dieser Person, sobald das Gesicht benannt oder erkannt ist. Videos, die kürzer als 2 Sekunden sind oder deren Länge der Scan nicht lesen konnte, werden wie bisher nur auf dem ersten Bild gelesen.

Bis 1.4.0 wurde nur das erste Bild eines Videos gelesen. Nach dem Update liest der nächste Gesichtsscan (nach einem Fotoscan oder **Gesichter scannen** auf der Seite Bibliothek) die übrigen Bilder jedes Videos einmal. Die Gesichter, die die Videos schon haben, bleiben, wie sie sind. Das Lesen der Bilder kostet ein paar Sekunden pro Video, bei einem langen Video höchstens zwei Minuten. Willst du Videos nur auf dem ersten Bild scannen, schalte **Gesichter in Videos** unter **Gesichtserkennung** in der Karte Funktionen aus (siehe [Funktionsschalter](./feature-toggles.md#site-settings-switches)).

#### Ein Video dort öffnen, wo ein Gesicht erscheint {#open-a-video-where-a-face-appears}

<Since version="1.5.0" /> Ein Gesicht, das auf einem späteren Bild gefunden wurde, zeigt seine Zeit im Video, zum Beispiel **▶ 0:42**, in der Ecke seiner Vorschau auf der Seite Gesichter. Öffnest du das Foto von diesem Gesicht (**Foto anzeigen**), startet das Video eine Sekunde vor diesem Zeitpunkt. Ein Hinweis über dem Video sagt das einige Sekunden lang: „Ab 0:42 gestartet, wo Anna zu sehen ist“. Dazu gibt es den Knopf **Von Anfang an abspielen**. Auf der Seite einer Person zeigt ein Video, in dem die Person später erscheint, diese Zeit in der Ecke seiner Kachel. Es öffnet sich dort ebenfalls. <Since version="1.8.0" /> Von der Seite Gesichter aus öffnet sich das Video jetzt angehalten in der Sekunde des Gesichts, mit markiertem Gesicht (siehe [Ein Gesicht auf seinem Foto prüfen](#check-a-face-on-its-photo)), und **Von Anfang an abspielen** spielt es ab 0:00. Ein Video, das man an anderer Stelle öffnet, etwa aus der Zeitleiste oder einem Album, startet wie bisher bei 0:00.

In der Liste **Personen** der Seitenleiste hat ein Gesicht aus einem späteren Bild neben seinem Namen einen Zeitknopf. Klicke darauf, um das Video ab dieser Stelle abzuspielen. Wird das Video beim Abspielen gerade umgewandelt (siehe [Im Video springen](./viewing-photos.md#seeking-in-videos)), kann der Player nicht vorspringen. Der Hinweis sagt dann, wo das Gesicht ist, und dass das Video nur von Anfang an abspielbar ist.

Ein Gesicht aus einem späteren Bild hat sein Vorschaubild und seine Einbettung aus dem Scan, denn das Bild selbst wird nicht aufbewahrt. **Weitere Fotos dieser Personen finden** kodiert es nicht noch einmal. Ein verlorenes Vorschaubild wird nicht neu geschnitten. **Namen von Personen in deine Fotodateien schreiben** schreibt es nicht als Gesichtsbereich in das Video. Sein Rahmen liegt in einem anderen Bild als dem, das andere Programme zeigen würden.

<Since version="1.4.0" /> Bis 1.3.0 wurde ein Foto mit auch nur einem Gesichtsbereich gar nicht an die Erkennung gegeben. Die anderen Personen darauf wurden deshalb nie gefunden, auch nicht von **Gesichter erneut scannen**. Führe **Gesichter erneut scannen** nach dem Update einmal aus, um sie zu finden.

<Since version="1.4.0" /> Bis 1.3.0 wurden die Gesichtsbereiche eines HEIC- oder AVIF-Fotos, dessen EXIF-Ausrichtung nicht zur eigenen Drehung der Datei passt, aus dem falschen Teil des Fotos gelesen und dorthin geschrieben. Das betraf zum Beispiel Fotos, die in einer früheren Version mit **In Mediendatei speichern** gedreht wurden.

### Gesichtsqualität {#face-quality}

Momentan wird, welche Erkennungsmethode wir auch nutzen, immer etwas als Gesicht erkannt, das gar keins ist. Der Benutzer muss diese Gesichter von Hand löschen. Künftig soll ein neuer Klassifikator bestimmen, ob es ein Gesicht ist und wie wahrscheinlich das ist.

<Since version="1.9.0" /> Jedes Gesicht behält drei Messwerte. Sie helfen, echte Gesichter von Fehlerkennungen, Fremden im Hintergrund und schlechten Vorschaubildern zu unterscheiden:

- **Sicherheit des Detektors**: wie sicher sich der Detektor war, dass in seinem Rahmen ein Gesicht ist, von 0,5 (dem niedrigsten Wert, den er behält) bis 1. Gesichter mit einem niedrigen Wert sind öfter gar keine Gesichter. Jedes Modell für Gesichtserkennung hat seinen eigenen Detektor, der anders bewertet. Vergleiche den Wert deshalb nur zwischen Gesichtern, die mit demselben Modell gefunden wurden.
- **Schärfe**: wie scharf das Vorschaubild des Gesichts ist. Gemessen wird die Varianz des Laplace-Filters über das Vorschaubild in Graustufen, skaliert auf 112 × 112 Pixel. Verwackelte und unscharfe Gesichter bekommen niedrige Werte, ebenso sehr kleine Gesichter, deren Vorschaubilder auf diese Größe vergrößert werden. Nach oben gibt es keine Grenze.
- **Relative Größe**: die Höhe des Gesichts als Anteil der kürzeren Seite des Fotos, dasselbe Maß wie bei **Kleine Gesichter auslassen**. 0,04 ist ein Gesicht, das 4 % so hoch ist wie diese Seite. Auf einem Foto im Hochformat kann ein Gesicht höher sein, als das Foto breit ist. Der Wert kann dann über 1 liegen.

Die Seite Gesichter zeigt sie noch nicht an und sortiert noch nicht danach. Die Gesichtsliste der API liefert sie mit jedem Gesicht (`det_score`, `sharpness` und `relative_size` bei `GET /api/faces/`, leer, wo ein Gesicht keinen Wert hat).

Gesichter, die vor 1.9.0 gefunden wurden, haben zunächst keinen der drei Werte. Jeder Gesichtsscan misst zuerst die Schärfe und die relative Größe deiner Gesichter, die noch keine haben, aus ihren Vorschaubildern und ihren Rahmen. Den Gesichtsdienst braucht er dafür nicht (siehe [Gesichter vermessen](./job-system.md#measure-faces)). Die Sicherheit des Detektors braucht den Detektor: [Gesichter erneut scannen](#re-scan-faces) oder **Gesichter erneut erkennen** für einige Fotos gibt sie jedem Gesicht, das dabei wiedergefunden wird. Ein Gesicht aus den Gesichtsbereichen deiner Datei bekommt die Sicherheit der Erkennung an derselben Stelle. Ein Gesicht, das du eingezeichnet hast, hat keine, bis ein späterer Scan des Fotos dort ein Gesicht findet. Ein Gesicht aus einem späteren Bild eines Videos hat seine relative Größe in diesem Bild. Wurde es vor 1.9.0 gefunden, bekommt es keine, denn das Bild wird nicht aufbewahrt.

Drehst du ein Foto oder verschiebt eine Bearbeitung den Rahmen eines Gesichts, wird die relative Größe dieses Gesichts geleert. Der nächste Gesichtsscan misst sie neu.

### Gesichtserkennung {#face-recognition}

Für jedes erkannte Gesicht entsteht eine 512-dimensionale [ArcFace](https://github.com/deepinsight/insightface)-Einbettung. Dadurch lassen sich Gesichter miteinander vergleichen. Welches Modell genutzt wird, wählst du unter **Administration → Seiteneinstellungen → Modell für Gesichtserkennung**. Kleine Pakete (wie das Standardpaket `buffalo_sc`) sind schneller und brauchen weniger Speicher. Große Pakete (`buffalo_l`, `antelopev2`) sind genauer, brauchen aber mehr Speicher.

:::warning Modell später wechseln
Ein Wechsel des Modells betrifft nur Gesichter, die noch keine Einbettung haben. Gesichter, die schon kodiert wurden, behalten die Einbettung des bisherigen Modells. **Weitere Fotos dieser Personen finden** kodiert nur Gesichter ohne Einbettung neu. **Gesichter erneut scannen** überspringt Gesichter, die sich mit gespeicherten überschneiden. Einbettungen aus verschiedenen InsightFace-Paketen sind nicht vergleichbar, auch wenn alle 512-dimensional sind. Bis jedes Gesicht neu kodiert ist, mischen Gruppierung und Klassifizierung deshalb zwei Einbettungsräume. Um heute ganz auf ein anderes Paket umzustellen, musst du die betroffenen Gesichter löschen und neu scannen.
:::

:::note Upgrade von einer älteren Version
Ältere Versionen von LibrePhotos nutzten dlib mit 128-dimensionalen Kodierungen. Beim Upgrade auf die ArcFace-Engine werden diese alten Kodierungen und die vorhandenen Gesichtsgruppen automatisch gelöscht. Sie sind mit den neuen 512-dimensionalen Einbettungen nicht kompatibel. Führe einfach einmal **Weitere Fotos dieser Personen finden** / **Gesichter erneut scannen** aus. Dann werden deine Gesichter mit dem neuen Modell neu kodiert.
:::

### Gesichtsgruppierung {#face-clustering}

Gruppierung löst das Problem eines Systems, in dem es noch keine benannten Personen gibt. Benutzer bekommen so Gruppen, die sie benennen können. Sie müssen nicht viele Gesichter einzeln durchgehen. Die Gruppierung ist stabil. Das heißt, du bekommst dieselben Gruppen, wenn du dieselben Daten hineingibst. Benennungen gehen nicht in den Gruppierungsalgorithmus selbst ein. Die Kodierungen werden gleich gruppiert, egal welche Gesichter du schon benannt hast. Die Benennungen verändern aber, welche Gruppen herauskommen: Jede Gruppe, die mindestens ein benanntes Gesicht enthält, wird in einen Cluster pro benannter Person aufgeteilt. Es entsteht also keine neue unbekannte Gruppe, die du erst noch benennen musst.

Willst du die Gruppierung selbst ändern, Bilder hinzufügen, falsche Gesichter löschen oder die Einstellungen der Gruppierung ändern, geh zu **[Einstellungen](./settings/index.md#face-options) → Personen, Dinge und Suche → Erweitert**:

- **Gesichter für eine Gruppe** (Standard **Automatisch**): die kleinste Gruppe, die der Algorithmus als Cluster behandelt. **Automatisch** gilt auch, wenn der gespeicherte Wert 0 oder 1 ist. Der Wert wächst von 2 auf 4, 8 und 16, sobald deine Bibliothek 1.000, 10.000 und 100.000 kodierte Gesichter überschreitet.
- **Wie streng die Gruppen sind** (Standard **1**): wie vorsichtig die Gruppierung ist. Ein höherer Wert ist vorsichtiger und lässt mehr Gesichter ohne Gruppe.
- **Gruppen zusammenführen, die wie dieselbe Person aussehen** (Standard **0.95**, angezeigt als „Normal“): wie leicht nahe Cluster zusammengeführt werden. Ein höherer Wert führt mehr Cluster zusammen. Die Gruppierung vergleicht Gesichtskodierungen, die auf die Länge 1 skaliert sind. Zwei Gesichter liegen dann zwischen 0 und 2 auseinander, zwei Fotos derselben Person etwa bei 0,9. **Klein** bis **Sehr hoch** (0,9 bis 1,05) führen immer mehr Cluster einer Person zusammen. **Sehr hoch** kann auch Menschen, die sich ähneln, wie Geschwister, in einen Cluster stecken.

<Since version="1.8.0" /> In einer großen Bibliothek werden **Ähnliche Gesichter finden** und der Job **Weitere Fotos der Personen finden, die du benannt hast** danach jetzt mit dem Speicher fertig, den ein Hintergrund-Worker nutzen darf. Bis 1.7.0 lud das Speichern der Gruppen alle Gesichter der Gruppe auf einmal, die in keine Gruppe passen, oft die meisten Gesichter der Bibliothek. In einer Bibliothek mit etwa 200.000 Gesichtern wurde der Worker deshalb nach Stunden des Gruppierens über seiner Speichergrenze gestoppt, und der Job schlug einen Tag später mit „Job made no progress for 24 hours“ fehl ([#3257](https://github.com/LibrePhotos/librephotos/issues/3257)). In der Windows-App und anderen Installationen mit SQLite schlug derselbe Schritt mit „too many SQL variables“ fehl, sobald diese Gruppe mehr als 32.766 Gesichter hatte.

Um die Gruppierung zu verbessern, kann man sehr ähnliche Gesichter zusammenfassen, zum Beispiel aus einer Serie oder einem Fotoshooting. So werden nicht zu viele kleine Bilder gruppiert.

### Zusammenführen von Gesichtsgruppen {#face-cluster-merging}

Wir könnten einen Klassifikator trainieren, der Gesichter aufgrund früherer Zusammenführungen zusammenführt. Das könnte die Cluster noch besser machen.

### Gesichtsklassifizierung {#face-classification}

Die Klassifizierung ordnet unbekannte Gesichter schon bekannten Personen zu. Anders als die Gruppierung, die alle Gesichter von Grund auf ordnet, berücksichtigt die Klassifizierung deine bisherigen Benennungen. Sie versucht nur, Gesichter zu Personen zuzuordnen, die du schon bestimmt hast. Dadurch ist sie bei großen Beständen, in denen die meisten Personen schon bekannt sind, deutlich genauer. Auf der Seite Gesichter kannst du zwischen den Ergebnissen der Gruppierung und der Klassifizierung wählen (**Alle** oder **Personen mit Namen** unter **Anzeigen** im Filter). Außerdem siehst du die Wahrscheinlichkeit jeder Zuordnung. Die Wahrscheinlichkeiten der Klassifizierung werden zusammen mit denen der Gruppierung gespeichert. So kannst du beide Verfahren vergleichen.
