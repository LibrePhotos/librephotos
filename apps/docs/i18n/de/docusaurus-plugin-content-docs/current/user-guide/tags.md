---
title: "Tags"
description: "Put your own tags on photos, rename, merge and delete them, and let LibrePhotos find more photos for a tag."
---

Tags tippst du selbst: einen Ortsnamen, ein Projekt, „zum Drucken“, was du eben zum Sortieren brauchst. Ein Foto kann beliebig viele Tags haben.

## Eine Auswahl taggen {#tagging-a-selection}

Überall, wo du Fotos auswählen kannst, also in der Zeitleiste, in einem Suchergebnis, bei einer Person, einem Ort, einem Ding oder einem eigenen Album, oder in einem Ordner, kannst du die ganze Auswahl auf einmal taggen:

1. Wähle die Fotos und Videos aus, die du taggen willst.
2. Drücke **`t`**, oder öffne das Menü **+** (**Zu Album oder Tags hinzufügen**) in der Auswahlleiste und klicke auf **Tags**.
3. Tippe die Tags ein und trenne mehrere mit einem Komma. Während du tippst, werden die Vorschläge enger. Tags, die *mit* deiner Eingabe beginnen, stehen zuerst. Meist reichen ein oder zwei Buchstaben. Alles Neue wird für dich angelegt.
4. Klicke auf **Tags hinzufügen** (oder drücke Enter in einem leeren Feld).

Jeder Tag im Feld wird jedem Foto der Auswahl zugewiesen. Taggen fügt nur hinzu. Es entfernt nie einen Tag, den ein Foto schon hat.

**Alle auswählen** funktioniert auch: Ist die ganze Ansicht ausgewählt, werden die Tags allem zugewiesen, was die aktuelle Ansicht enthält, egal mit welchen Filtern (einschließlich der Auswahl Fotos / Videos). Ausgenommen sind nur Fotos, bei denen du das Häkchen entfernt hast. Das ist eine einzige Anfrage für die ganze Bibliothek und nicht eine pro Foto. Deshalb bleibt es auch bei einer großen Bibliothek schnell.

:::note
`t` wird statt Ctrl+T verwendet, weil Browser Ctrl+T für das Öffnen eines neuen Tabs reservieren. Eine Webseite kann diese Tastenkombination nicht abfangen.
:::

## Ein einzelnes Foto taggen {#tagging-one-photo}

Öffne ein Foto und nutze den Bereich **Tags** der [Seitenleiste](./viewing-photos.md). Der Stift-Knopf öffnet denselben Editor mit Komma-Trennung. Hier fügst du hinzu und entfernst zugleich: Was du im Feld stehen lässt, hat das Foto am Ende. Klicke auf die Markierung eines Tags, um zum Album dieses Tags zu springen. Ein Tag, der aus den Schlagwörtern der Datei stammt, hat dort ein kleines Dateisymbol. Siehe [Tags](./photo-details.md#tags).

## Tags umbenennen, zusammenführen und löschen {#renaming-merging-and-deleting-tags}

Klicke auf der Seite Alben auf die Kachel **Tags** unter **Sammlungen**. Das Dreipunkt-Menü bei jedem Tag bietet:

- **Umbenennen**: Der Tag behält seine Fotos.
- **Zusammenführen**: Wähle einen anderen Tag, der in diesen übergeht. Seine Fotos wandern herüber, und er wird gelöscht.
- **Löschen**: Entfernt den Tag. Deine Fotos bleiben unverändert.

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

**Bis 1.7.0**

- [Tags umbenennen, zusammenführen und löschen](#renaming-merging-and-deleting-tags): Zwei Tags, die gleichzeitig ineinander zusammengeführt wurden, konnten beide verschwinden, und ein Foto, das während einer Zusammenführung hinzugefügt wurde, konnte seinen Tag verlieren.
