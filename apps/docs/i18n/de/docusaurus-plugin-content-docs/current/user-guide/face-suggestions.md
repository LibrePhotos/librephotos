---
title: "Vorgeschlagene Gesichter prüfen"
description: "Weitere Fotos der Personen finden, die du benannt hast, und sagen, welche der vorgeschlagenen Namen stimmen."
---

Wenn du in der Werkzeugleiste der Seite Gesichter auf **Weitere Fotos dieser Personen finden** klickst (auf dem Handy **Weitere Fotos finden**), oder auf den Knopf **Finden** auf der [Seite Bibliothek](./library.md) (**Kontomenü > Bibliothek**, unter **Gesichter & Personen**), dann fasst das System ähnlich aussehende Gesichter zusammen. Für jedes Gesicht, das wie eine Person aussieht, die du benannt hast, schlägt es einen Namen vor. Eine Gruppe, die niemand kennt, wird zu einer unbenannten Person. Dieser kannst du einen Namen geben.

<Since version="1.5.0" /> Nach Uploads musst du das nicht mehr auslösen. Sobald mindestens 20 neue Gesichter (und 2 % aller deiner Gesichter) dazugekommen sind, gruppiert und trainiert LibrePhotos selbst. Das geschieht eine halbe Stunde nach deinem letzten Upload, höchstens einmal pro Stunde und nicht innerhalb von 15 Minuten, nachdem du ein Gesicht benannt hast (siehe [Ähnliche Gesichter finden](./job-system.md#find-similar-faces)). Deine Namen und Markierungen bleiben, wie sie sind.

<Since version="1.5.0" /> Die Gruppierung ersetzt nur ihre eigenen Gruppen („Unbenannte Person 1“ und ähnliche). Eine Person, die du benannt hast, bleibt bestehen, auch wenn sie keine Gesichter mehr hat. Dazu gehört eine Person, die du von Hand angelegt hast, oder eine, deren Gesichter du alle zu jemand anderem verschoben hast. Sie behält ihren Namen und ihr [Geburtsdatum](./albums.md#birth-date-and-age). Um so eine Person loszuwerden, lösche sie auf ihrer Seite.

Die Seite Gesichter hat vier Reiter: **Vorschläge** (die Treffer aus dem Training), **Noch nicht erkannt** (Gesichter, zu denen es keinen Treffer gibt, oder die du abgelehnt hast), **Benannt** (Gesichter, die du schon benannt hast) und **Gelöscht** (Gesichter, die du gelöscht hast, damit du sie [wiederherstellen](face-recognition.md#restore-deleted-faces) kannst). Um die Empfehlungen zu sehen, gehst du auf den Reiter **Vorschläge**. Dort siehst du bei jedem Gesicht, wie sicher der Treffer ist. Standardmäßig zeigt die Seite Gesichter nur Treffer, die zu mindestens 70 % sicher sind. Willst du diese Grenze senken und schwächere Empfehlungen sehen, öffne in der Werkzeugleiste **Filter** und ändere **Wie sicher ein Vorschlag sein muss**. Das gilt für die Reiter **Vorschläge** und **Noch nicht erkannt**. Im selben Fenster kannst du unter **Anzeigen** zwischen **Alle** und **Personen mit Namen** wechseln. **Alle** zeigt auch Gruppen ähnlich aussehender Gesichter ohne Namen.

<Since version="1.5.0" /> Eine Person mit einem [Geburtsdatum](./albums.md#birth-date-and-age) wird nie für ein Gesicht auf einem Foto vorgeschlagen, das mehr als einen Tag vor ihrer Geburt gemacht wurde. Stattdessen schlägt das Training die nächstwahrscheinliche Person vor oder niemanden. Fotos ohne Datum werden nicht gefiltert, und du kannst jedes Gesicht trotzdem von Hand benennen. Trainiere nach dem Setzen eines Geburtsdatums noch einmal, damit die Vorschläge aktualisiert werden.

Jeder Reiter zeigt an, wie viele Gesichter er enthält. Wenn du mit der Maus über einen Reiter zeigst, siehst du, zu wie vielen Personen diese Gesichter gehören. Die Zahlen folgen den Einstellungen **Sortieren** und **Filter**. Sie stimmen also immer mit den Gesichtern auf dem Bildschirm überein.

<Since version="1.5.0" /> Die Seite Gesichter lässt die Gesichter von Fotos weg, die auch die Fotolisten weglassen. Das sind Fotos im [Papierkorb](./trash.md), ausgeblendete Fotos und [fehlende Fotos](./missing-photos.md). Sie werden auch in den Reitern nicht gezählt, und das Training nutzt sie nicht. Stellst du ein Foto aus dem Papierkorb wieder her, kommen seine Gesichter zurück.

## Viele Gesichter auf einmal beantworten {#answer-many-faces-at-once}

<Since version="1.8.0" /> Auf dem Reiter **Vorschläge** zeigt eine Person mit Namen neben dem Namen **Alle _N_ auswählen** und **Alle _N_ bestätigen**. Beide Knöpfe betreffen alle Gesichter der Gruppe, auch die weiter unten, die noch nicht geladen sind. **Alle _N_ auswählen** wählt alle aus. **Alle _N_ bestätigen** bestätigt alle als diese Person. Bei mehr als 100 Gesichtern fragt **Alle _N_ bestätigen** vorher nach. Während die Gesichter laden, zeigt sich ein Ladesymbol neben dem Kästchen oder auf dem grünen Knopf. Ein zweiter Klick auf den grünen Knopf tut nichts. Ein zweiter Klick auf das Kästchen beendet **Alle auswählen**. Das gilt auch für jede Änderung der Auswahl, bevor die Gesichter angekommen sind. Ein Gesicht, das schon unterwegs ist oder das du beantwortet hast, während die Gesichter geladen wurden, wird ausgelassen. So wird kein Gesicht zweimal beantwortet. Auf dem Handy oder in einer zugeklappten Gruppe sind die Knöpfe kleiner: ein Kästchen und ein grüner Knopf mit der Zahl.

Klicke auf ein Gesicht, um es auszuwählen. Um alle Gesichter vom zuletzt angeklickten bis zu einem anderen auszuwählen, halte **Shift** gedrückt und klicke auf das andere Gesicht. Ein Screenreader liest diesen Hinweis bei jedem Gesicht vor. Ausgewählte Gesichter bekommen einen blauen Haken. Die Werkzeugleiste zeigt dann beschriftete Knöpfe:

- **_N_ ausgewählt** mit einem Kreuz hebt die Auswahl auf.
- **_N_ bestätigen** (grün) bestätigt jedes ausgewählte Gesicht als Person seiner eigenen Gruppe. Sind Gesichter mehrerer Personen ausgewählt, sagt der Tooltip am Knopf, wer welche bekommt, zum Beispiel „5 als Anna, 1 als Peter“. Jede Person bekommt ihre Gesichter in einer einzigen Anfrage. Ein ausgewähltes Gesicht, dessen Gruppe keinen Namen hat (etwa „Unbenannte Person 1“ oder „Noch nicht erkannt“), wird niemandem zugeordnet. Es bleibt ausgewählt, und die Werkzeugleiste sagt, wie viele solche Gesichter es sind.
- **Nicht diese Person** schickt die ausgewählten Gesichter nach **Noch nicht erkannt**. Auf dem Reiter **Noch nicht erkannt** gibt es diesen Knopf nicht, weil die Gesichter dort schon sind.
- **Sag, wer das ist…** öffnet **Wer ist das?** für die ausgewählten Gesichter.
- **Löschen** löscht sie, nachdem du bestätigt hast.

Bei einem ausgewählten Gesicht fragen die Knöpfe nach diesem Gesicht: **Als _Name_ bestätigen**, **Nicht _Name_** und **Foto anzeigen**.

Auf dem Handy oder in einem schmalen Fenster liegen die Auswahlknöpfe in einer Leiste unten auf dem Bildschirm. Sie sind groß genug für den Daumen. Die Leiste zeigt außerdem, wessen Gesichter **Bestätigen** bestätigt.

## Namen von anderen {#names-from-others}

<Since version="1.10.0" /> Wenn ein anderer Benutzer [seine Namen mit dir teilt](./sharing.md#sharing-names), beginnt der Reiter **Vorschläge** mit den Personen, die er auf deinen Fotos kennt. Eine Karte fragt zum Beispiel **Gerda?** und zeigt, um wie viele deiner Gesichter es geht und von wem der Name kommt. Neue Namen von ihm und neue Fotos von dir erscheinen hier nach ein, zwei Minuten von selbst.

- **Ja** benennt alle Gesichter der Karte. Sie gehören dann zu deiner eigenen Person Gerda, wie jedes Gesicht, das du selbst benannt hast.
- **Nein** heißt, dass diese Gesichter nicht Gerda sind. Sie wird für diese Gesichter nicht wieder vorgeschlagen, auch nicht nach dem nächsten **Weitere Fotos dieser Personen finden**.
- Klicke auf den Namen, um vorher einen anderen einzugeben, zum Beispiel *Oma* statt *Gerda*.
- Für einzelne Gesichter nimmst du ihr ✓ und ✕ oder wählst sie aus, wie bei [anderen Vorschlägen](#act-on-one-face).

**Rückgängig** in der Meldung nimmt eine Antwort zurück. Die Karte ist dann wieder wie vorher und fragt nach demselben Namen.

Hast du schon jemanden mit diesem Namen, zeigt LibrePhotos beide Gesichter und fragt zuerst: **Dieselbe Person** fügt die Gesichter zu deiner Person hinzu, bei **Jemand anderes** gibst du einen anderen Namen ein.

Deine eigenen Vorschläge gehen vor: Ein Gesicht, das einer von dir benannten Person ähnlich genug sieht, wird als diese Person vorgeschlagen. Willst du keine Namen mehr von jemandem, öffne **Teilen** und klicke neben **Namen von Anna** auf **Beenden**.

<Since version="1.10.0" /> Die [App fürs Handy](./mobile/librephotos-mobile.md#people-and-faces) zeigt dieselben Karten zuerst unter **Vorgeschlagen**.

## Personen durchsehen {#browse-people}

<Since version="1.4.0" />

Jede Gruppe beginnt mit einer Zeile. Sie zeigt das Gesicht der Person, ihren Namen und wie viele Gesichter sie hat. Das Gesicht ist das Titelbild von der Seite **Personen**. Eine Gruppe wie „Unbenannte Person 1“ zeigt ein schlichtes Personensymbol, denn sie ist noch niemand. Klicke auf den Pfeil neben dem Gesicht, um die Person zuzuklappen. Dann wird sie auf eine einzige Kachel mit Gesicht, Name und Anzahl der Gesichter verkleinert. Zugeklappte Personen stehen nebeneinander. **Alle Gruppen einklappen** im **⋯** der Werkzeugleiste (**Weitere Aktionen**) klappt jede Gruppe auf einmal zu. Der Reiter wird dann zu einem Raster von Personen. Eine zugeklappte Person lädt außer dem Titelbild keine Gesichter. Deshalb öffnet sich eine große Bibliothek so schneller. Klicke auf eine Kachel, um die Gesichter dieser Person wieder zu sehen. Die Seite Gesichter merkt sich pro Reiter, welche Personen du zugeklappt hast.

<Since version="1.8.0" /> Jede Gruppe sitzt auf einer eigenen Karte, damit klar ist, welche Gesichter zu wem gehören. Jede Karte beginnt mit derselben Namenszeile: das Gesicht (oder das Personensymbol), der Name über der Zahl der Gesichter und die Knöpfe rechts. Eine Gruppe, deren Gesichter in eine Zeile passen, und eine zugeklappte Gruppe sind eine Karte, die nur so breit ist wie ihre Gesichter. Diese Karten stehen nebeneinander in Reihen. Fehlt einer Reihe nur ein kleines Stück bis zum rechten Rand, teilen ihre Karten den Rest unter sich auf, sodass die Reihen gleichmäßig enden. Eine Gruppe mit mehr Gesichtern, als in eine Zeile passen, geht über die volle Breite. Auf dem Handy reicht jede Reihe von Karten bis zum rechten Rand.

<Since version="1.8.0" /> Wenn du durch eine lange Gruppe scrollst, bleibt ihre Namenszeile mit **Alle _N_ auswählen**, **Alle _N_ bestätigen** und **⋮** oben in der Liste stehen, bis das Ende der Gruppe sie wegschiebt.

Der Knopf **Sortieren** in der Werkzeugleiste (auf dem Handy ein Symbol) legt zwei Reihenfolgen fest. Unter **Sortieren nach** sortiert **Sicherste zuerst** oder **Älteste zuerst** die Gesichter innerhalb jeder Gruppe. Unter **Personen ordnen** sortiert **A–Z** die Personen nach Namen, und **Meiste Gesichter** setzt die Personen mit den meisten Gesichtern nach vorn. **Noch nicht erkannt** steht immer ganz am Ende. Die Buchstabenleiste rechts erscheint nur bei der Reihenfolge **A–Z**. <Since version="1.8.0" /> Sie zeigt einen Namen nur, solange du darauf zeigst oder sie ziehst. Beim bloßen Scrollen sagt die Namenszeile oben in der Liste, wessen Gesichter du gerade siehst.

<Since version="1.8.0" /> **Neueste zuerst** sortiert die Gesichter nach dem Datum ihres Fotos, das neueste Foto zuerst. So kannst du Gesichter aus den letzten Fotos vor alten benennen ([#3000](https://github.com/LibrePhotos/librephotos/issues/3000)). Fotos ohne Datum kommen zuletzt.

<Since version="1.5.0" /> Die dritte Reihenfolge, **Ähnliche Gesichter zusammen**, stellt Gruppen mit ähnlich aussehenden Gesichtern nebeneinander. Sie beginnt mit der Gruppe, die die meisten Gesichter hat. Danach kommt immer die Gruppe, die der letzten am ähnlichsten sieht. Die Cluster einer Person („Unbenannte Person 14“, „Unbenannte Person 87“) stehen daher meist hintereinander auf dem Reiter **Vorschläge**, oft direkt nach dem Namen dieser Person, wenn sie schon benannt ist. Benenne sie in einem Durchgang oder wähle die Gesichter mehrerer Gruppen gleichzeitig aus. Gruppen ohne Cluster (zum Beispiel Gesichter, die nur das Training vorgeschlagen hat) kommen nach den anderen, nach Namen sortiert. Hat eine Bibliothek mehr als 3.000 Gruppen, bleibt in dieser Ansicht die Namensreihenfolge.

<Since version="1.9.0" /> Sind zwei dieser Gruppen oder zwei Personen, die du benannt hast, ein und dieselbe Person, listet [Vorgeschlagene Zusammenführungen](./albums.md#suggested-merges) auf der Seite **Personen** solche Paare mit ihren Gesichtern nebeneinander. So kannst du sie an einer Stelle zusammenführen oder angeben, dass sie nicht dieselbe Person sind.

<Since version="1.4.0" /> Um einen Kreis von Personen nach dem anderen zu benennen, öffnest du **Filter** und wählst unter **Gruppen** eine Gruppe aus. Solange du keine wählst, steht dort **Alle Personen**. Die Reiter **Benannt** und **Vorschläge** zeigen dann nur die Personen dieser [Gruppe](./albums.md#groups-of-people), und die Zahlen der Reiter folgen dem. **Gruppen verwalten…** darunter benennt Gruppen um, löscht sie und legt neue an. Der Reiter **Noch nicht erkannt** hat keine Personen, deshalb ist das Feld dort ausgeblendet.

## Ein Gesicht bearbeiten {#act-on-one-face}

<Since version="1.8.0" /> Du kannst Gesichter einzeln prüfen, ohne sie vorher auszuwählen. Zeige mit der Maus auf ein Gesicht oder springe mit der Taste **Tab** dorthin. Dann erscheinen seine Knöpfe:

- **✓** (unten rechts, der grüne) ist **Als _Name_ bestätigen**. Das bestätigt das Gesicht mit einem Klick als Person seiner Gruppe. Den Knopf gibt es nur auf dem Reiter Vorschläge, bei Gruppen von Personen mit Namen. Eine Gruppe wie „Unbenannte Person 1“ hat keinen Namen, also gibt es nichts zu bestätigen.
- **✕** (unten rechts, neben dem ✓, rot, wenn du darauf zeigst) ist **Nicht _Name_**. Damit geht ein falsch zugeordnetes Gesicht zurück nach **Noch nicht erkannt**. In einem Cluster heißt der Knopf **Nach „Noch nicht erkannt“ verschieben**. Auf dem Reiter **Benannt** nimmt er den Namen zurück.
- Die Lupe (oben rechts) ist **Foto anzeigen**. Sie öffnet das Foto mit diesem Gesicht im Rahmen, siehe [Ein Gesicht auf seinem Foto prüfen](#check-a-face-on-its-photo).
- **⋮** (oben links) öffnet das Menü des Gesichts mit **Sag, wer das ist…**, **Foto anzeigen** und **Gesicht löschen**. Ein Rechtsklick auf das Gesicht öffnet es auch.

Das Gesicht, auf das du zeigst, bekommt einen blauen Rahmen, und der obere und der untere Rand werden etwas dunkler, damit die Knöpfe hervortreten. Das Gesicht selbst wird nicht abgedunkelt. Das ✓ und das ✕ sind etwas größer als die Lupe und das ⋮, denn du brauchst sie am meisten. Nach kurzer Pause zeigt ein Tooltip unter dem Gesicht in einer Zeile, wie sicher der Vorschlag ist und von wann das Foto ist, zum Beispiel „89 % sicher · 4. März 2019“ (nur am unteren Rand des Fensters öffnet er sich über dem Gesicht). So verdeckt er nie den Namen der Gruppe.

Auf dem Reiter **Noch nicht erkannt** ist der Markierungsknopf (**Sag, wer das ist…**) unten rechts zu sehen, wenn du auf ein Gesicht zeigst oder mit der Taste **Tab** hingehst, und auf einem Touchscreen immer. Auf dem Reiter **Gelöscht** hat ein Gesicht **Gesicht wiederherstellen** und die Lupe. Sind Gesichter ausgewählt, behält ein Gesicht nur die Lupe. Die Knöpfe der Werkzeugleiste wirken dann auf die Auswahl. Die Zeit eines Videos bleibt in der Ecke unten links, solange die Knöpfe zu sehen sind. Wo die Zeit die Knöpfe berühren würde, etwa neben dem ✓ und ✕ eines Vorschlags, zeigt sie dann nur ihr **▶**.

Auf einem Handy oder Tablet gibt es keine Mausbewegung. Die kleinen Knöpfe werden dort nicht angezeigt. Tippe auf ein Gesicht, um es auszuwählen. Die Leiste unten auf dem Bildschirm fragt dann nach diesem Gesicht (**Als _Name_ bestätigen**, **Nicht _Name_**, **Foto anzeigen**). Die Knöpfe sind groß genug für den Daumen. Ein Tippen, das die Seite scrollt, wählt nichts aus.

### Tasten bei einem Gesicht {#keys-on-a-face}

<Since version="1.8.0" /> Solange ein Gesicht den Tastaturfokus hat:

| Taste | Was sie tut |
| --- | --- |
| `C` | Als vorgeschlagene Person bestätigen |
| `X` | Nicht diese Person |
| `Space` | Gesicht auswählen oder abwählen (`Shift+Space` wählt bis zu ihm) |
| `P` oder `Enter` | Foto anzeigen |
| Pfeiltasten | Zum nächsten Gesicht in diese Richtung gehen |

Ist das Gesicht Teil einer Auswahl, beantworten `C` und `X` die ganze Auswahl. Nach einer Antwort wird das Gesicht abgedunkelt, bis der Server es verarbeitet hat. Bis dahin tun `C` und `X` dort nichts. Dann springt der Fokus zum nächsten Gesicht. Auch die Auswahlknöpfe lassen ein abgedunkeltes Gesicht weg. Die Tasten tun nichts, solange du in einem Feld tippst. Die Liste der Tastenkürzel (`?`) zeigt sie ebenfalls.

### Ein Gesicht auf seinem Foto prüfen {#check-a-face-on-its-photo}

<Since version="1.8.0" /> **Foto anzeigen** öffnet die Fotoansicht bei diesem Gesicht. Der Rest des Fotos wird abgedunkelt und das Gesicht bekommt einen farbigen Rahmen. So erkennst du, nach welchem Gesicht gefragt wird, auch auf einem Foto mit mehreren Personen. Der Rahmen folgt dem Foto, wenn du hineinzoomst. Der Titel oben sagt, in welcher Gruppe das Gesicht ist und das wievielte, zum Beispiel „Anna · 3 von 17“ (eine Gruppe ohne Namen heißt wie auf der Seite „Unbenannte Person 7“). Eine Leiste unten fragt genau nach diesem Gesicht. Ihre erste Zeile sagt, was gefragt wird und wo du bist, zum Beispiel „Ist das Anna? · 3 von 17“ („Wer ist das?“ bei einem Gesicht ohne Namen, „Ist das wirklich Anna?“ auf dem Reiter Benannt, „Anna das Gesicht zurückgeben?“ auf dem Reiter Gelöscht). Darunter stehen das Gesicht selbst, mit demselben farbigen Rahmen wie auf dem Foto, und die Knöpfe: **Als _Name_ bestätigen** und **Nicht _Name_** auf dem Reiter Vorschläge, **Nicht _Name_** auf dem Reiter Benannt, **Sag, wer das ist…** auf jedem Reiter außer Gelöscht, und **Gesicht wiederherstellen** auf dem Reiter Gelöscht. `C` und `X` beantworten es ebenfalls.

Nach **Als _Name_ bestätigen**, **Nicht _Name_** oder **Gesicht wiederherstellen** bleibt die Ansicht offen und zeigt das nächste Gesicht: das nächste derselben Gruppe, danach das erste Gesicht der nächsten Gruppe. Sie überspringt Gesichter, die noch laden, und Gesichter, die du schon beantwortet hast. Nach dem letzten Gesicht der Liste geht sie zum nächsten davor zurück. Ist kein Gesicht mehr zu beantworten, schließt sich die Ansicht, und der Fokus liegt auf dem nächsten Gesicht der Seite. Schließt du sie selbst, liegt der Fokus auf dem Gesicht, das sie zuletzt gezeigt hat. **Sag, wer das ist…** schließt die Ansicht und öffnet den Dialog zum Benennen. Die Meldung mit **Rückgängig** erscheint über der Ansicht.

Ein Gesicht, das auf einem späteren Bild eines Videos gefunden wurde, öffnet sich mit dem Video angehalten in der Sekunde, in der das Gesicht gefunden wurde, und um das Gesicht herum abgedunkelt wie bei einem Foto. Drückst du auf Abspielen, blendet der Rahmen aus, sobald das Video eine Sekunde weitergelaufen ist. Er kommt wieder, wenn du zu diesem Zeitpunkt zurückgehst. Ein Gesicht im ersten Bild eines Videos ist während der ersten Sekunde des Videos markiert.

Die Pfeiltasten und die Vorschaubilder gehen von Gesicht zu Gesicht der Liste, nicht von Foto zu Foto. Ein Foto mit zwei Gesichtern in der Liste wird deshalb zweimal gezeigt, jedes Mal mit seinem eigenen Gesicht im Rahmen. Ein Gesicht, das inzwischen jemand beantwortet hat oder das die Liste verlassen hat, zeigt **Zu diesem Gesicht gibt es schon eine Antwort.** statt Antwortknöpfen. Öffnest du die Ansicht aus einer Auswahl, beantwortet sie nur das gezeigte Gesicht. Der Rest der Auswahl bleibt, wie er ist.

Der Rahmen wird auf Fotos gezeichnet. Ein Video zeigt die Leiste ohne Rahmen, weil das Gesicht in einem späteren Bild stecken kann. Gelöschte Gesichter haben ebenfalls keinen Rahmen. Auf dem Handy wird die Leiste ausgeblendet, wenn der Infobereich das Foto verdeckt.

### „Nicht _Name_“ wird gemerkt {#not-name-is-remembered}

<Since version="1.5.0" /> Schickst du ein Gesicht mit **Nicht _Name_** zurück (oder mit **Nicht diese Person** in der Werkzeugleiste oder mit [**Von dieser Person entfernen**](./albums.md) auf den Fotos einer Person), merkt sich LibrePhotos, dass dieses Gesicht nicht diese Person ist. **Weitere Fotos dieser Personen finden** schlägt diese Person für dieses Gesicht nie wieder vor. Es kann aber jemand anderen vorschlagen oder das Gesicht unter **Noch nicht erkannt** lassen. Die Meldung nach **Nicht _Name_** sagt das, zum Beispiel „Anna won't be suggested for this face again“ (Anna wird für dieses Gesicht nicht mehr vorgeschlagen). Um es zurückzunehmen, klicke in der Meldung auf **Rückgängig**. Oder benenne das Gesicht selbst als diese Person. Führst du [Anna mit einer anderen Person zusammen](./albums.md#merging-two-people), wird das Gesicht auch nicht als die zusammengeführte Person vorgeschlagen.

Ein Gesicht, mit dem du etwas gemacht hast, verblasst und verlässt die Gruppe, sobald die Liste neu geladen ist.

<Since version="1.4.0" /> Ein Gesicht ohne Vorschaubild (Gesichter aus alten Versionen oder ein Vorschaubild, das nicht gespeichert werden konnte) zeigt ein graues Personensymbol statt des Gesichts. Es ist ein Gesicht wie jedes andere. Du kannst es auswählen, benennen, sein Foto mit **Foto anzeigen** öffnen, um zu sehen, wer es ist, oder es löschen. Der nächste Gesichtsscan (siehe [Gesichter erneut scannen](face-recognition.md#re-scan-faces)) schneidet ihm das Vorschaubild aus dem Foto neu zu.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Viele Gesichter auf einmal beantworten](#answer-many-faces-at-once): Das Häkchen der Gruppe bestätigte nur die bis dahin geladenen Gesichter, und das Kästchen hatte keinen Text.
- [Personen durchsehen](#browse-people): Eine Gruppe zeigte ihr erstes Gesicht als Bild.
- [Personen durchsehen](#browse-people): Die Gesichter einer offenen Gruppe standen paarweise, kleine Gruppen hatten Name und Zahl in zwei Zeilen, und eine Gruppe mit fünf bis zehn Gesichtern nahm immer die volle Breite.
- [Personen durchsehen](#browse-people): Die Namenszeile scrollte mit den ersten Gesichtern weg.
- [Personen durchsehen](#browse-people): Der Name neben der Leiste konnte über den Gesichtern einer anderen Person stehen.
- [Personen durchsehen](#browse-people): **Älteste zuerst** hieß **Datum** und war die einzige Sortierung nach Datum.
- [Ein Gesicht bearbeiten](#act-on-one-face): Der Knopf zum Benennen im Reiter Noch nicht erkannt war immer zu sehen.
- [Ein Gesicht bearbeiten](#act-on-one-face): Die Knöpfe ✓ und ⋮ waren auf einem Touchscreen immer zu sehen, und ein langer Druck öffnete das Menü.
- [Ein Gesicht bearbeiten](#act-on-one-face): Ein Gesicht hatte einen Knopf zum Prüfen der Person, und **Nicht _Name_** stand in seinem Menü.
- [Tasten bei einem Gesicht](#keys-on-a-face): `Enter` hat das Gesicht ausgewählt.

**Bis 1.4.0**

- Jede Gruppierung löschte alle benannten Personen ohne Gesichter, und zwar die von jedem Benutzer.
- Die Seite Gesichter zeigte auch die Gesichter von Fotos im Papierkorb, von ausgeblendeten und von fehlenden Fotos an. Die Kopien, die du aus einer Duplikatgruppe in den Papierkorb verschoben hattest, hatten deshalb noch Gesichter zum Benennen.
- [„Nicht _Name_“ wird gemerkt](#not-name-is-remembered): Das nächste Training schlug oft wieder dieselbe Person vor, die du abgelehnt hattest.
