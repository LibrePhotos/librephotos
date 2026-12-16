---
title: "Erinnerungen"
description: "Entdecke die Fotos wieder, die du an diesem Tag in früheren Jahren aufgenommen hast"
sidebar_position: 5
---

# Erinnerungen

Die Seite **Erinnerungen** beantwortet die Frage „Was habe ich vor einem Jahr heute gemacht?“. Sie sammelt die Fotos, die du in jedem früheren Jahr um dieses Datum herum aufgenommen hast. Du kannst sie als Diashow abspielen.

Öffne sie über **Alle ansehen** in der Reihe mit Erinnerungen über der Zeitleiste, über **Erinnerungen** im Auswahlmenü im Titel der Seite **Fotos** oder indem du „Erinnerungen“ in die [Schnellsuche](./search.md) eintippst (die Schnellsuche kennt auch die englischen Wörter „on this day“ und „years ago“). <Since version="1.6.0" /> Damit sie nur einen Klick entfernt ist, heftest du sie an: **Seitenleiste anpassen** unter den Seiten der Seitenleiste. Dann setzt du den Haken bei **Erinnerungen**.

<Since version="1.8.0" /> Wenn du eine ruhigere Zeitleiste bevorzugst, schalte **Erinnerungen über der Zeitleiste anzeigen** unter [**Einstellungen → Sprache und Aussehen**](./settings/index.md#interface) aus. Die eigene Seite **Erinnerungen** bleibt jederzeit erreichbar.

---

## Was du siehst {#what-you-see}

Die Seite zeigt für jedes frühere Jahr, in dem es Fotos nahe am heutigen Datum gibt, eine Kachel. Das nächstliegende Jahr steht zuerst. Jede Kachel zeigt:

- Ein **Titelbild**. Es ist ein Favorit von diesem Tag, wenn es einen gibt. Sonst ist es das früheste Standbild. Videos werden nie als Titelbild genommen. („Favorit“ bedeutet hier die Bewertungsgrenze, die unter **Sterne für einen Favoriten** in den [Einstellungen](./settings/index.md) festgelegt ist.)
- **Wie lange es her ist**: „vor 1 Jahr“, „vor 4 Jahren“.
- **Den genauen Tag** und, wenn das Reverse-Geocoding es ausgefüllt hat, **wo du warst**, zum Beispiel *14. Juli 2022 · Lissabon*.
- **Wie viele Fotos** diese Erinnerung enthält.

Ein Klick auf eine Kachel spielt dieses Jahr als Diashow ab. **Alle abspielen** oben spielt alle Jahre hintereinander ab, das älteste Jahr zuerst. Die Fotos stehen in der Reihenfolge, in der sie aufgenommen wurden.

### Kacheln und Galerie {#tiles-and-gallery}

Der Kopfbereich hat einen Umschalter **Kacheln / Galerie**:

- **Kacheln** (der Standard) zeigt ein Titelbild pro Jahr, als schnelle Übersicht.
- **Galerie** zeigt alle Fotos aus allen Erinnerungen im normalen Fotoraster. So kannst du sie auswählen, favorisieren, teilen oder einem Album hinzufügen, genau wie an jeder anderen Stelle.

Wenn du zur Galerie wechselst oder **Alle abspielen** drückst, werden alle Fotos geladen. Die Kachelansicht braucht nur die Titelbilder. Deshalb bleibt sie bei großen Bibliotheken schnell.

:::note
Eine Erinnerung zeigt höchstens 200 Fotos pro Jahr. Hat ein Tag mehr Fotos, zeigt die Zahl auf der Kachel trotzdem die wahre Gesamtzahl. Die Seite vermerkt dann, dass sie *die ersten 200 Fotos jedes Jahres zeigt*.
:::

---

## Wie Erinnerungen ausgewählt werden {#how-memories-are-chosen}

Eine Erinnerung entsteht aus den Tagen, unter denen die Zeitleiste die Fotos schon gruppiert. Eine Erinnerung umfasst deshalb genau die Tage, die die Zeitleiste zeigt.

- **Das Zeitfenster.** Ein genauer Treffer „an diesem Tag“ ist an den meisten Tagen bei den meisten Bibliotheken leer. Deshalb umfasst eine Erinnerung den Jahrestag **plus oder minus 3 Tage**. Ein Wochenendausflug bleibt so zusammen, ohne eine unverbundene Woche mitzunehmen.
- **Der Monat als Ersatz.** Hat kein Jahr etwas in diesem Zeitfenster, erweitert die Seite die Suche auf ganze Monate. Dann zeigt sie Kacheln wie „August 2019“. Eine Erinnerung für den richtigen Monat ist besser als eine leere Seite.
- **Dieses Jahr ist ausgeschlossen.** Fotos vom Jahrestag in diesem Jahr stehen noch weit oben in deiner Zeitleiste. Deshalb sind sie noch keine Erinnerung.
- **Der 29. Februar** weicht in Jahren ohne diesen Tag auf den 28. aus.
- **Dein Tag, nicht der des Servers.** Der Jahrestag richtet sich nach deiner eigenen Zeitzone (**Einstellungen → Fotos → Erweitert → Zeitzone**). Erinnerungen wechseln also um deine Mitternacht und nicht um die des Servers.

### Geburtstage {#birthdays}

<Since version="1.9.0" /> Jede deiner Personen mit einem [Geburtsdatum](./albums.md#birth-date-and-age) bekommt Geburtstags-Erinnerungen: Von 3 Tagen vor ihrem Geburtstag bis 3 Tage danach beginnen die Reihe der Erinnerungen und die Seite Erinnerungen mit einer Kachel für jedes frühere Jahr, in dem es Fotos dieser Person innerhalb von 3 Tagen um ihren Geburtstag gibt. Das nächstliegende Jahr steht zuerst. Die Kachel nennt den Geburtstag der Person, das Alter, das sie in dem Jahr wurde, und das Jahr („5 Jahre · 2024“). Das Jahr ihrer Geburt heißt „Neugeboren“. Beim Abspielen siehst du nur die Fotos, auf denen die Person ist, und die Diashow zeigt ihr Alter auf jedem Foto.

- Die Fotos kommen aus deiner eigenen Bibliothek, über die Gesichter, die mit dieser Person benannt sind. Ein gelöschtes Gesicht zählt nicht. Eine [ausgeblendete Person](./albums.md#hiding-people) bekommt keine Geburtstags-Erinnerungen.
- Der Geburtstag in diesem Jahr ist noch keine Erinnerung, wie bei den anderen Erinnerungen.
- Ein Geburtstag am 29. Februar ist in anderen Jahren der 28.
- Eine Person ohne Geburtsdatum hat keine Geburtstags-Erinnerungen, und niemand außer dir sieht sie.
- Ein Foto, das in einer Geburtstags-Erinnerung und in einer gewöhnlichen Erinnerung derselben Tage ist, wird in **Galerie** und **Alle abspielen** nur einmal gezeigt und gezählt.

### Was ausgelassen wird {#what-is-left-out}

Erinnerungen nutzen dieselben Fotos wie deine Zeitleiste: deine eigenen Fotos, die nicht ausgeblendet, nicht [archiviert](./viewing-photos.md#archive) und nicht im Papierkorb sind. Außerdem nur das Hauptfoto eines [Stapels](./stacks-and-file-variants.md). So wird ein RAW/JPEG-Paar nicht zweimal gezeigt. Dazu kommt: Fotos, die als **Screenshots** und **Dokumente** erkannt wurden, werden übersprungen. Ein Screenshot von vor vier Jahren ist keine Erinnerung an irgendetwas.

Ortsnamen kommen aus dem Reverse-Geocoding. Hast du **Geodaten hinzufügen** nicht ausgeführt, zeigen die Kacheln einfach keinen Ort. Siehe [Orte](./places.md).

---

## Abspielen {#playback}

Wenn du eine Erinnerung abspielst, öffnet sich die übliche [Fotoansicht](./viewing-photos.md) direkt im Diashow-Modus. Alles, was du dort kennst, funktioniert weiter. Das Auswahlmenü für das Intervall (3, 5, 10, 15 oder 30 Sekunden) steht standardmäßig auf deiner Einstellung **Einstellungen → Sprache und Aussehen → Zeit pro Foto in der Diashow**. `s` startet und stoppt die Diashow. Mit den Pfeiltasten gehst du von Hand weiter. `g` schaltet das Vollbild um, und `Esc` schließt die Ansicht.

Wählst du eine andere Erinnerung, beginnt ihre Diashow immer am Anfang.

---

## Wenn die Seite leer ist {#when-the-page-is-empty}

Siehst du *„Noch keine Erinnerungen“*, geht deine Bibliothek nicht weiter als ein Jahr zurück. Erinnerungen schauen nur auf **frühere** Jahre. Das ist bei einer frisch gescannten Bibliothek mit neuen Fotos normal. Es erscheint auch, wenn alle infrage kommenden Fotos herausgefiltert wurden. Ein Tag, der nur Screenshots enthält, ist ein Beispiel dafür.

Du musst nichts erzeugen oder einplanen. Erinnerungen werden berechnet, wenn du die Seite öffnest. Neu gescannte Fotos erscheinen deshalb sofort.
