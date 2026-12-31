---
title: "Tags"
description: "Put your own tags on photos, nest tags inside tags, rename, move, merge and delete them, and let LibrePhotos find more photos for a tag."
---

Tags tippst du selbst: einen Ortsnamen, ein Projekt, „zum Drucken“, was du eben zum Sortieren brauchst. Ein Foto kann beliebig viele Tags haben.

## Eine Auswahl taggen {#tagging-a-selection}

Überall, wo du Fotos auswählen kannst, also in der Zeitleiste, in einem Suchergebnis, bei einer Person, einem Ort, einem Ding oder einem eigenen Album, oder in einem Ordner, kannst du die ganze Auswahl auf einmal taggen:

1. Wähle die Fotos und Videos aus, die du taggen willst.
2. Drücke **`t`**, klicke auf das Tag-Symbol (**Tags hinzufügen**) in der Auswahlleiste, oder öffne das Menü **+** (**Zu Album oder Tags hinzufügen**) und klicke auf **Tags**.
3. Tippe die Tags ein und trenne mehrere mit einem Komma. Während du tippst, werden die Vorschläge enger. Tags, die *mit* deiner Eingabe beginnen, stehen zuerst. Meist reichen ein oder zwei Buchstaben. <Since version="1.10.0" /> Ein Vorschlag passt auf seinen ganzen Pfad, `ital` findet also `Travel › Italy`. Enter oder ein Komma nimmt den hervorgehobenen Vorschlag. Ein neuer Tag kommt aus der Zeile **Create “…”**, die hervorgehoben ist, wenn kein Tag passt. Die Liste öffnet sich, wenn du tippst, in das Feld klickst oder die Pfeiltaste nach unten drückst. Ein Tag, der schon im Feld steht, hat einen Haken, **Create “…”** erscheint nur für einen Namen, den kein Tag hat, egal in welcher Schreibweise, und eine eingefügte Liste fügt jeden Namen hinzu.
4. Klicke auf **Tags hinzufügen** (oder drücke Enter in einem leeren Feld).

Jeder Tag im Feld wird jedem Foto der Auswahl zugewiesen. Taggen fügt nur hinzu. Es entfernt nie einen Tag, den ein Foto schon hat.

<Since version="1.10.0" /> Das Tag-Symbol steht in der Auswahlleiste jeder Fotoliste. Auf einem Handy öffnest du **+** und klickst auf **Tags**.

**Alle auswählen** funktioniert auch: Ist die ganze Ansicht ausgewählt, werden die Tags allem zugewiesen, was die aktuelle Ansicht enthält, egal mit welchen Filtern (einschließlich der Auswahl Fotos / Videos). Ausgenommen sind nur Fotos, bei denen du das Häkchen entfernt hast. Das ist eine einzige Anfrage für die ganze Bibliothek und nicht eine pro Foto. Deshalb bleibt es auch bei einer großen Bibliothek schnell.

:::note
`t` wird statt Ctrl+T verwendet, weil Browser Ctrl+T für das Öffnen eines neuen Tabs reservieren. Eine Webseite kann diese Tastenkombination nicht abfangen.
:::

## Ein einzelnes Foto taggen {#tagging-one-photo}

Öffne ein Foto und nutze den Bereich **Tags** der [Seitenleiste](./viewing-photos.md). <Since version="1.10.0" /> Änderungen werden sofort gespeichert, ohne Knopf zum Speichern: Tippe einen Namen in **Tag hinzufügen** und drücke Enter, oder wähle einen Vorschlag, um ihn hinzuzufügen. Klicke auf das **×** an einem Tag, um ihn zu entfernen. Ein Tag, den das Foto schon hat, steht mit Haken in der Liste und wird nicht doppelt hinzugefügt. Eingefügter Text wartet im Feld auf Enter. Escape schließt erst die Liste und leert dann das Feld. Ein Klick auf den Namen eines Tags springt zur Seite dieses Tags. Ein Tag, der aus den Schlagwörtern der Datei stammt, hat dort ein kleines Dateisymbol. Siehe [Tags](./photo-details.md#tags).

## Fotos aus einem Tag entfernen {#removing-photos-from-a-tag}

<Since version="1.10.0" /> Wähle auf der Seite eines Tags die Fotos aus und klicke in der Auswahlleiste auf **Remove from tag** (auf einem Handy über sein Symbol in der Auswahlleiste oder als ersten Eintrag im Menü **⋮**). Die Fotos verlassen diesen Tag und die Tags darin. In deiner Bibliothek bleiben sie. **In den Papierkorb** steht weiter im Menü **⋮**.

Eine Meldung sagt, wie viele Fotos entfernt wurden und ob auch die Tags darin Fotos verloren haben. Ihr **Rückgängig** legt sie zurück, in dieselben Tags. Ist ein Tag weg oder scheitert eine Anfrage, bekommen die anderen ihre Fotos trotzdem zurück, und eine Meldung nennt den Tag, bei dem es nicht klappte.

**Alle auswählen** funktioniert auch. Es fragt vorher, mit der Zahl der Fotos und dem Namen des Tags, und sagt, wenn auch die Tags darin sie verlieren. Es hat kein Rückgängig.

## Tags in Tags {#nested-tags}

<Since version="1.10.0" /> Ein Tag kann in einem anderen Tag liegen, wie `Italy` in `Travel`. Die Liste Tags auf der Seite Alben zeigt die Tags der obersten Ebene. Jede Kachel zählt die Fotos des Tags und aller Tags darin, und wie viele Tags er enthält.

Die Seite eines Tags zeigt oben seinen Pfad (**Tags › Travel › Italy**; ein Klick auf einen Schritt führt dorthin), die Tags darin als Reihe von Kacheln über den Fotos, und die Fotos des Tags und aller Tags darin. Klicke in dieser Reihe auf **New tag**, um einen Tag in diesem anzulegen. <Since version="1.10.0" /> **New tag** oben in der Liste Tags legt einen Tag der obersten Ebene an.

<Since version="1.10.0" /> Ein Scan legt neue Tags entlang des Pfads eines hierarchischen Schlagworts ineinander: `Places|Italy|Rome` macht `Rome` zu einem Tag in `Italy` in `Places`. Ist ein Name des Pfads schon ein Tag, legt der Scan nur die Namen nach dem letzten solchen an, in ihm: Mit einem Tag `Italy` fügt er nur `Rome` hinzu, in `Italy`. Tags, die du schon hast, werden nie verschoben.

<Since version="1.10.0" /> Die Suche nach dem Namen eines Tags findet auch die Fotos der Tags darin: `Italy` findet Fotos mit `Rome`, aber `Rome` findet keine Fotos, die nur `Italy` haben.

Ein Tag hat höchstens einen übergeordneten Tag, und ein Tag-Name kommt in deiner ganzen Bibliothek nur einmal vor, egal wo er liegt. Wo du einen Tag wählst, etwa beim Taggen einer Auswahl, zeigt ein Tag in einem anderen seinen Pfad abgeblendet vor dem Namen.

## Tags umbenennen, verschieben, zusammenführen und löschen {#renaming-merging-and-deleting-tags}

<Since version="1.10.0" /> Klicke auf der Seite eines Tags auf seinen Namen, um ihn direkt umzubenennen: Enter speichert, Escape bricht ab. Ein Klick woanders speichert auch und lässt dich dort, wo du geklickt hast. Das Neue ist die ganze Bestätigung, eine Meldung erscheint nicht. Das Menü **⋮** der Seite (**Tag actions**) bietet:

- **Umbenennen**: Der Tag behält seine Fotos.
- **Move to…**: Lege den Tag in einen anderen Tag oder zurück auf die **Top level**. Ein Tag kann nicht in sich selbst oder in einen Tag darin. Tippe zum Filtern: Enter wählt den ersten Treffer, ein zweites Enter verschiebt.
- **Merge into…**: Wähle einen anderen Tag. Die Fotos dieses Tags und die Tags darin wandern hinüber, und dieser Tag wird gelöscht.
- **Delete tag**: Fragt vorher, entfernt dann den Tag und bringt dich zu seinem übergeordneten Tag. Deine Fotos bleiben unverändert, und die Tags darin rücken zu seinem übergeordneten Tag auf.

Das Dreipunkt-Menü einer Kachel in der Liste Tags (Seite Alben, Kachel **Tags** unter **Sammlungen**) bietet dasselbe.

<Since version="1.8.0" /> Eine Tag-Änderung, die läuft, während jemand anderes dieselben Tags ändert, wartet darauf. Ein Foto, das einem Tag während dessen Zusammenführen zugefügt wird, landet im Tag, mit dem du zusammenführst. Oder das Hinzufügen scheitert, weil dieser Tag nicht mehr existiert. Ein Umbenennen, während Fotos hinzugefügt werden, behält die Anzahl der Fotos des Tags. Und ein Tag, der gerade in einen anderen zusammengeführt wurde, lässt sich nicht mehr umbenennen. Das scheitert, statt ihn leer zurückzuholen. Ein Foto, das während eines Zusammenführens hinzugefügt wurde, konnte seinen Tag verlieren.

<Since version="1.4.0" /> Ist [Änderungen in Dateien schreiben](./settings/index.md#metadata-options) eingeschaltet, werden Tags als Schlagwörter in die Dateien geschrieben. Ein Umbenennen, Zusammenführen oder Löschen ändert deshalb im Hintergrund auch das Schlagwort in den Dateien jedes Fotos mit diesem Tag. Das Taggen einer Auswahl oder eines einzelnen Fotos schreibt genauso.

:::note
Tags gehören jedem Benutzer einzeln. Zwei Konten können je einen Tag namens `holiday` haben, ohne dass sie die Tags des anderen sehen.
:::

Ein Tag bleibt, auch wenn seine Fotos weg sind. Verschiebst du das letzte Foto mit diesem Tag in den Papierkorb, blendest es aus oder löschst es, bleibt der Tag bestehen. Er steht dann weiter in der Liste Tags, mit einer Platzhalterkachel. So kannst du ihn noch umbenennen oder löschen. Seine eigene Seite sagt dir, dass er leer ist. Das ist so gewollt. Du willst vielleicht einen Tag anlegen, bevor etwas ihn trägt. Und das Löschen von Fotos soll nie stillschweigend Tags löschen.

:::caution
Ein Tag, den du in LibrePhotos hinzufügst, wird nur dann in die Bilddatei zurückgeschrieben, wenn [Änderungen in Dateien schreiben](./settings/index.md#metadata-options) eingeschaltet ist. Sonst lebt er nur in der Datenbank von LibrePhotos. Ein Tag, der aus den Schlagwörtern einer Datei *stammt*, bleibt in dieser Datei.
:::

---

## Mehr Fotos für einen Tag finden (Smart Tags) {#smart-tags}

<Since version="1.9.0" /> Ein Tag kann lernen, was seine Fotos gemeinsam haben, und weitere davon finden: eine Vogelart, deine alte Wohnung, die Kletterhalle. Das klappt mit allem, was du mit ein paar Fotos zeigen kannst, und in jeder Sprache, denn den Namen des Tags wählst du selbst. Es braucht kein Wort, das OpenCLIP kennt.

1. Tagge ein paar Fotos, die deutlich zeigen, was du meinst. Eins reicht für den Anfang, fünf oder mehr funktionieren viel besser.
2. Öffne den Tag (Seite Alben, Karte **Tags**) und klicke oben auf **Find more** (Mehr finden; auf dem Handy das Funkel-Symbol).
3. LibrePhotos öffnet das Foto, das den Fotos des Tags am ähnlichsten ist, in voller Größe und fragt **Does this belong?** (Gehört das dazu?). Klicke **Belongs** (Gehört dazu, oder drücke **c**) oder **Not this** (Nicht das, **x**): Deine Antwort wird sofort gespeichert und das nächste Foto öffnet sich. Mit den Pfeilen überspringst du eins. Eine Runde hat bis zu 30 Fotos. Schließe die Ansicht, um früher aufzuhören.
4. Fotos, die dazugehören, kommen in den Tag. Am Ende der Runde zeigt **Another round** (Noch eine Runde) neue Vorschläge, die aus all deinen Antworten lernen. Mach also ein paar Runden: Jede wird besser.

Ab fünf Fotos im Tag trainiert LibrePhotos einen kleinen Klassifikator für den Tag und zeigt neben der Frage, wie sicher er ist. Am Ende einer Runde kannst du dann **Add matching photos automatically** (Passende Fotos automatisch hinzufügen) einschalten: Der Tag bekommt jedes Foto, bei dem er sicher genug ist, jetzt und nach jedem Scan. Neue Fotos deines Eisvogels werden so ohne dich getaggt. Der Schalter lässt sich einschalten, sobald du eine Runde Vorschläge beantwortet und mindestens einen mit ✗ markiert hast: Dein ✗ bei Ähnlichem, etwa anderen Vögeln, bringt dem Tag den Unterschied bei. **Strict**, **Balanced** und **Loose** (streng, ausgewogen, locker) legen fest, wie sicher er sein muss. Er fügt nur Fotos hinzu, bei denen er sicher ist: In Tests mit einer echten Bibliothek waren das eine Handvoll pro Tag, neun von zehn davon richtig, während zwei oder drei Runden **Find more** die meisten übrigen fanden. **Loose** fügt auch knappe Fehltreffer hinzu. Ein Foto, das du als unpassend markiert oder selbst aus dem Tag genommen hast, kommt nie wieder hinzu. Ein Foto, das du selbst hinzugefügt hast, wird nie entfernt. Fotos, die der Tag selbst hinzugefügt hat, zählen nicht zu dem, woraus er lernt. Stellst du ihn später strenger ein, nimmt er die Fotos, die nicht mehr reichen, wieder heraus.

Smart Tags lernen aus den Bild-Embeddings, die LibrePhotos für die Suche ohnehin speichert. Sie brauchen also keinen zusätzlichen Download und trainieren in einem Moment auf deinem Server. Nichts verlässt ihn. Sie setzen voraus, dass die [semantische Suche](./search.md) deine Fotos eingebettet hat, und sind so gut, wie das Suchmodell deine Fotos unterscheiden kann: Sehr ähnliche Motive (zwei gleich große, gleich gefärbte Greifvögel) brauchen mehr Beispiele und ein paar Runden Antworten.

<Since version="1.9.0" /> Für Tiere und Pflanzen kann ein Admin das [Natur-Paket](./feature-toggles.md#nature-pack) hinzufügen: ein zweites Modell, das Arten unterscheidet, etwa Habicht und Bussard. Ein Tag mit Tier- oder Pflanzenfotos nutzt es dann von selbst.

Ein Smart Tag ist überall sonst ein normaler Tag: in der Suche, in der Liste der Tags und, mit [Änderungen in Dateien schreiben](./settings/index.md#metadata-options), als Schlagwort in den Dateien der Fotos, die du hinzugefügt hast. Fotos, die er selbst hinzugefügt hat, werden nicht in Dateien geschrieben: Eine Vermutung in einer Datei käme nach dem nächsten Scan als Tag zurück, den du selbst gesetzt hättest.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.9.0**

- [Eine Auswahl taggen](#tagging-a-selection): Enter fügte deine Eingabe als neuen Tag hinzu, auch wenn sie der Anfang eines vorhandenen Tags war.
- [Ein einzelnes Foto taggen](#tagging-one-photo): Der Stift öffnete einen Editor, und der Haken speicherte, was im Feld stehen blieb.
- [Fotos aus einem Tag entfernen](#removing-photos-from-a-tag): Die Seite eines Tags hatte kein Aus Tag entfernen. Die Auswahlleiste bot an seiner Stelle **In den Papierkorb**.
- [Tags in Tags](#nested-tags): Jeder Tag lag auf der obersten Ebene.
- [Tags umbenennen, verschieben, zusammenführen und löschen](#renaming-merging-and-deleting-tags): Die Aktionen gab es nur in der Liste Tags, und ihr **Zusammenführen** ließ den gewählten Tag in diesen übergehen.

**Bis 1.7.0**

- [Tags umbenennen, zusammenführen und löschen](#renaming-merging-and-deleting-tags): Zwei Tags, die gleichzeitig ineinander zusammengeführt wurden, konnten beide verschwinden, und ein Foto, das während einer Zusammenführung hinzugefügt wurde, konnte seinen Tag verlieren.
