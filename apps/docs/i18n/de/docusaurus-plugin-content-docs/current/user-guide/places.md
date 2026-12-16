---
title: "Orte"
description: "Ein Überblick, wie Standorte und Orte in LibrePhotos funktionieren"
sidebar_position: 8
---

LibrePhotos kann deine Fotos anhand ihrer GPS-Koordinaten auf einer interaktiven Karte zeigen. Diese Seite erklärt, wie die Standortbestimmung funktioniert, und wie du die Funktion Orte am besten nutzt.

<Screenshot id="places" />

## So funktioniert es {#how-it-works}

### 1. GPS-Koordinaten aus den Fotos {#1-gps-coordinates-from-photos}

Wenn du ein Foto mit einem Gerät machst, das GPS hat (Smartphone, Kamera mit GPS usw.), wird der Standort als Breiten- und Längengrad in den EXIF-Daten des Fotos gespeichert. LibrePhotos liest diese Koordinaten beim Scannen:

- `Composite:GPSLatitude`: die Breitenkoordinate
- `Composite:GPSLongitude`: die Längenkoordinate

Der Scan speichert die Position sofort, auch wenn die Ortsnamensuche ausgeschaltet ist. So erscheint das Foto auf der Karte, bevor (oder ohne) dass ein Ortsname da ist. Die Datumsregeln nutzen die Position im selben Scan: Die Aufnahmezeit eines Videos oder die GPS-Zeit eines Fotos wird in UTC gespeichert. Die Position des Fotos zeigt, in welche Zeitzone diese Zeit umgerechnet werden soll. <Since version="1.4.0" /> Bis 1.3.0 wurde die Position erst vom Auftrag zur Ortsnamensuche nach dem Scan gespeichert. Beim ersten Scan fielen diese Zeiten deshalb auf deine Standardzeitzone zurück. **Erneut scannen** repariert Fotos, die vorher gescannt wurden.

GPS-Daten, die in einem anderen Programm bearbeitet wurden, übernimmt der nächste Scan. Ein Foto, dem du in digiKam, darktable oder einem GPX-Programm einen neuen Standort gibst, bekommt die neue Position und, sobald der Auftrag zur Ortsnamensuche gelaufen ist, seinen neuen Ort. Wird das GPS aus der Datei entfernt (zum Beispiel mit `exiftool -gps:all=`, bevor du einen Ordner teilst), verliert das Foto seine Position, seinen Ort und seine Alben für Orte. Einen Standort, den du in LibrePhotos selbst festgelegt hast (siehe [Einen Standort von Hand festlegen](#setting-a-location-manually)), behält es in beiden Fällen. Fotos, die vor dieser Änderung erfasst wurden, behalten eine Position, die die Datei nicht mehr hat. LibrePhotos kann nicht erkennen, ob du sie festgelegt hast. Neues GPS in ihren Dateien ersetzt sie aber weiterhin. <Since version="1.4.0" /> Bis 1.3.0 hat ein Scan eine Position, die ein Foto einmal hatte, nie geändert oder entfernt.

### 2. Umgekehrte Geokodierung {#2-reverse-geocoding}

GPS-Koordinaten sind allein nur Zahlen. Um aussagekräftige Ortsnamen anzuzeigen (wie „Paris, Frankreich“ oder „Central Park, New York“), nutzt LibrePhotos die **umgekehrte Geokodierung**. Dabei werden Koordinaten in lesbare Adressen umgewandelt.

Deinen bevorzugten Anbieter für die Geokodierung stellst du unter **Administration → Seiteneinstellungen** ein:

| Anbieter | API-Schlüssel nötig | Hinweise |
|----------|-----------------|-------|
| **ExifTool** (offline, eingebaut) | Nein | Standard bei neuen Installationen. Funktioniert offline. Nennt die nächste Stadt, keine Straßen (siehe [Ortsnamen offline mit ExifTool](#offline-place-names-with-exiftool)) |
| **Nominatim** (OpenStreetMap) | Nein | Kostenlos und quelloffen. Nennt Straßen. Etwa eine Abfrage pro Sekunde |
| **Mapbox** | Ja | Kommerzieller Dienst mit kostenlosem Kontingent |
| **MapTiler** | Ja | Kommerzieller Dienst mit kostenlosem Kontingent |
| **OpenCage** | Ja | Kommerzieller Dienst mit kostenlosem Kontingent |
| **TomTom** | Ja | Kommerzieller Dienst mit kostenlosem Kontingent |

:::tip Empfohlene Einrichtung
**ExifTool** ist die empfohlene Option. Es ist eingebaut, braucht keinen API-Schlüssel und keinen Internetzugang, und die Koordinaten deiner Fotos verlassen nie deinen Server. Es nennt Städte statt Straßen. <Since version="1.4.0" /> Neue Installationen starten damit. Eine Installation, die schon Ortsnamen nachgeschlagen hat, behält den Anbieter, den sie hatte (Nominatim, sofern du nichts anderes gewählt hast). Siehe [Den Anbieter wechseln](#switching-the-provider).

Wenn du Straßen- und Sehenswürdigkeitennamen willst, wähle **Nominatim**. Er ist kostenlos und braucht keinen API-Schlüssel, bekommt aber die Koordinaten deiner Fotos. Um die Nutzungsbedingungen des öffentlichen Nominatim-Dienstes einzuhalten, begrenzt LibrePhotos diesen Anbieter auf etwa eine Abfrage pro Sekunde. Diese Grenze gilt für alle Hintergrund-Worker zusammen. Mehr Worker machen es nicht schneller. Der erste Scan einer großen Bibliothek mit Standortdaten dauert deshalb eine Weile, und die Orte werden auch nach der Meldung „fertig“ des Scans noch ergänzt. Hast du zehntausende Fotos mit Standort, geht ein kommerzieller Anbieter mit API-Schlüssel viel schneller.
:::

#### Ortsnamen offline mit ExifTool {#offline-place-names-with-exiftool}

<Since version="1.4.0" />

Wähle **ExifTool (offline, eingebaut)** als **Kartenanbieter**, um Ortsnamen auf deinem eigenen Server nachzuschlagen. ExifTool, das LibrePhotos schon zum Lesen der Metadaten nutzt, bringt eine Datenbank mit Städten der Welt mit. Die Suche braucht deshalb keine Internetverbindung und keinen API-Schlüssel. Sie hat keine Abfragegrenze (etwa 9 ms pro Foto statt mehr als einer Sekunde bei Nominatim). Die Koordinaten deiner Fotos verlassen den Server nie.

Das solltest du erwarten:

- **Stadtebene.** Ein Foto bekommt die nächste Stadt oder den nächsten Stadtteil (Städte mit mindestens 2.000 Einwohnern), dazu den Bezirk, die Region und das Land. Zum Beispiel *Zermatt, Visp District, Valais, Switzerland*. Straßen-, Park- oder Sehenswürdigkeitennamen gibt es nicht. Willst du sie, wähle Nominatim oder einen kommerziellen Anbieter. Ein Name, der auf mehreren Ebenen vorkommt, wird nur einmal angezeigt. Lissabon heißt deshalb *Lisbon, Portugal*.
- **Namen auf Englisch oder in lateinischer Schrift.** Die Namen kommen von GeoNames und sind für alle Benutzer gleich (*Germany*, *Tokyo*). Sie stehen nicht in der Sprache des jeweiligen Landes.
- **Nichts innerhalb von 50 km heißt kein Ort.** Ein Foto, das mehr als 50 km von jeder Stadt entfernt ist (offenes Meer, ein großer Nationalpark, die Antarktis), behält seine Position und bleibt auf der Karte. Es bekommt aber keinen Ortsnamen und kommt in kein Album für Orte. Das ist besser als der Name einer weit entfernten Stadt.
- **Grenzen.** Die Datenbank kennt Städte, keine Grenzen. Ein Foto nahe einer Grenze kann den Namen einer Stadt jenseits der Grenze bekommen. Auf dem Kilimandscharo liegt die nächste Stadt zum Beispiel in Kenia.
- **Ortssuche im Standort-Auswahlfenster** nutzt weiterhin Nominatim, weil ExifTool keine Adressen suchen kann. Gesendet wird nur der Text, den du tippst, nie die Position eines Fotos. Auf einem Server ohne Internetzugang schlägt die Suche fehl. Klicken auf die Karte und Einfügen von Koordinaten funktionieren aber trotzdem.

Die Ortsnamen von ExifTool stammen von [GeoNames](https://www.geonames.org/) und stehen unter der Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

#### Den Anbieter wechseln {#switching-the-provider}

Wenn du den **Kartenanbieter** wechselst, werden Fotos, die schon einen Ort haben, nicht umbenannt. Neue Fotos und Fotos, deren Position sich ändert, bekommen Namen vom neuen Anbieter. Deine Alben für Orte mischen dann die Namen beider Anbieter.

<Since version="1.4.0" /> Damit jedes Foto die Namen des neuen Anbieters bekommt, öffnet ein Administrator **Administration → Verwaltungswerkzeuge** und klickt neben **Ortsnamen erneut abrufen** auf **Starten**. Dann bestätigt er die Abfrage. Ein Auftrag **Ortsnamen nachschlagen** fragt den jetzt eingestellten Anbieter für den Ort jedes Fotos mit Standort ab, für alle Benutzer. Du kannst ihn unter **Worker-Protokolle** verfolgen:

- Jedes Foto wandert in die Alben für Orte mit seinen neuen Namen. Alben für Orte mit den alten Namen werden leer. Das gilt auch für favorisierte und geteilte Alben.
- Die Tagesalben (und die Erinnerungen, die daraus entstehen) bekommen ihre Ortsnamen neu, sobald der Auftrag ihre Fotos erreicht.
- Ereignistitel behalten ihren Wortlaut, bis die Ereignisalben erneut erstellt werden (**Ereignistitel neu erstellen**).
- Mit ExifTool dauert es bei einer großen Bibliothek Minuten. Mit einem Online-Anbieter dauert es etwa eine Sekunde pro Foto (die Grenze von Nominatim). Bei zehntausenden Fotos sind das Stunden.
- Schlägt die Suche für ein Foto fehl, behält es seinen alten Ort. Der nächste Lauf versucht es erneut.

#### Ortsnamen in deiner Sprache {#place-names-in-your-language}

<Since version="1.5.0" /> Online-Anbieter nennen Orte in ihrer Standardsprache. Manche nutzen Englisch, Nominatim den lokalen Namen (*Wien* statt *Vienna*, *Москва* statt *Moscow*). Um eine andere Sprache zu verlangen, wählt ein Administrator sie unter **Administration → Seiteneinstellungen → Sprache der Ortsnamen**. Das Feld steht direkt unter dem Kartenanbieter. **Standard des Anbieters** ist die Voreinstellung. Dann wird keine Sprache verlangt, wie bisher.

- Nominatim, OpenCage, TomTom und MapTiler antworten in der Sprache, die du wählst. Nominatim nimmt auch eine Liste in Reihenfolge der Vorliebe. Tippe `de,en` in das Feld, um deutsche Namen zu bekommen, und englische dort, wo ein Ort keinen deutschen hat.
- Mapbox und der Offline-Anbieter ExifTool antworten immer in ihrer eigenen Sprache. Das Feld ist deaktiviert, solange einer von beiden der Kartenanbieter ist. Deine Wahl bleibt gespeichert, wenn du wieder wechselst.
- Die Sprache gilt für neue Abfragen. Fotos, die schon einen Namen haben, behalten ihn, bis du sie erneut nachschlägst. Nach einer Änderung bietet die Einstellung **Ortsnamen erneut abrufen** an. Das ist derselbe Auftrag wie in den Verwaltungswerkzeugen (siehe [Den Anbieter wechseln](#switching-the-provider)).
- Die Sprache gilt für den ganzen Server. Die Umgebungsvariable `GEOCODE_LANGUAGE` setzt sie bei der ersten Einrichtung.

#### Unter welchem Namen ein Foto eingeordnet wird {#which-name-a-photo-is-filed-under}

Jeder Anbieter liefert mehrere Namen, von der Straße oder Stadt bis zum Land. Die Tagesalben, Erinnerungen, Ereignistitel und der Kartenknopf eines Ereignisses („Zermatt auf der Karte“) nutzen die Stadt (Zermatt, nicht den Kanton Valais). Der Ortsbaum nutzt das Land, die Region und die Stadt. Die Standortzeitleiste nutzt das Land. <Since version="1.4.0" /> Diese Stellen lesen die Ebene, die jeder Name hat. Bis 1.3.0 nahmen sie den Namen an einer festen Stelle der Liste. Bei manchen Anbietern war das die Region. Der Ortsbaum ließ außerdem Orte mit weniger als drei Namen aus (*Lisbon, Portugal*). Fotos, die vor 1.4.0 geokodiert wurden, behalten die Namen, die sie hatten, bis du die Ortsnamen erneut nachschlägst.

### 3. Kartenansicht {#3-map-display}

LibrePhotos zeichnet Karten mit **MapLibre GL**. Standardmäßig kommt der Kartenhintergrund (die „Kacheln“) vom kostenlosen Kachelserver von PhotoPrism. Er bietet:

- glatte, hochwertige Vektorkarten
- schnelles Zeichnen und Zoomen
- keinen API-Schlüssel für die Kartenanzeige
- Funktioniert offline, sobald die Kacheln zwischengespeichert sind

Administratoren können unter **Administration → Seiteneinstellungen → Kartenkacheln** ändern, woher die Kacheln kommen. Das Feld steht direkt unter der Auswahl des Kartenanbieters. Es gibt drei Möglichkeiten:

- **PhotoPrism (Standard)**: MapLibre-Vektorkacheln von `cdn.photoprism.app` und `maps.photoprism.app`.
- **OpenStreetMap**: Rasterkacheln von `tile.openstreetmap.org` (Schriftzeichen der Beschriftung von `fonts.openmaptiles.org`).
- **Keine (Karte ausblenden)**: Keine Karte wird angezeigt. Stattdessen erscheint ein Platzhalter.

<Since version="1.9.0" /> Die [Mobil-App](./mobile/librephotos-mobile.md) kann keine Vektorkarten zeichnen. Deshalb lädt sie bei **PhotoPrism** wie bei **OpenStreetMap** Rasterkacheln von `tile.openstreetmap.org` und fragt dabei als `LibrePhotos-mobile`, wie es die Kachel-Richtlinie von OpenStreetMap verlangt. Bei **Keine** zeigt auch die App keine Karte.

Im Dunkelmodus werden alle Karten abgedunkelt angezeigt. LibrePhotos kehrt die helle Karte im Browser um und dreht die Farben zurück. So bleibt Wasser blau und Parks bleiben grün, und die Markierungen der Orte behalten ihre Farben. Das funktioniert für beide Kachelquellen und lädt nichts Zusätzliches. <Since version="1.4.0" /> Bis 1.3.0 blieben Karten im Dunkelmodus hell.

Diese Einstellung gilt überall. Wählst du **Keine**, ist die Karte in jeder Kartenansicht ausgeblendet. Dazu gehören die Seite Orte, die Standortkarten der Alben, die kleine Karte in den Fotoinformationen und das Auswahlfenster für den Standort. Der Anfangswert kommt aus der Umgebungsvariable `MAP_TILE_PROVIDER` (Standard `photoprism`). Danach ist es eine Seiteneinstellung, die ein Administrator ändern kann. Du musst also nicht neu starten, um sie zu ändern.

## Die Seite Orte {#the-places-page}

Die Seite Orte (`/album/places`) zeigt deine Fotos auf einer interaktiven Karte. Jedes Foto erscheint dort, wo es aufgenommen wurde. Unter der Karte stehen die Orte (Alben für Orte), die ein Foto im sichtbaren Ausschnitt der Welt haben.

<Since version="1.5.0" /> Die Karte zeigt Fotos, keine Ortsnamen:

- **Fotos dort, wo sie aufgenommen wurden**: Jedes Foto mit Position ist ein Punkt an dieser Position. Fotos, die höchstens etwa einen Meter auseinander entstanden sind, bilden einen Punkt. Auf dem Punkt steht ihre Anzahl.
- **Gruppen zählen Fotos**: Herausgezoomt werden nahe Punkte zu einer Gruppe zusammengefasst. Die Zahl darauf ist die Anzahl der Fotos darin. Ein Foto zählt einmal, egal wie viele Ortsnamen es hat.
- **Zum Zoomen klicken**: Klicke auf eine Gruppe, um hineinzuzoomen, bis sie sich aufteilt.
- **Zum Öffnen klicken**: Klicke auf einen Punkt oder, wenn du auf Straßenebene zoomst, auf eine Gruppe. Dann siehst du, wie viele Fotos dort aufgenommen wurden, und die neuesten paar. Klicke auf ein Vorschaubild oder auf **N Fotos öffnen**, um sie in der Fotoansicht durchzublättern.
- **Orte im Ausschnitt**: Wenn du die Karte verschiebst oder zoomst, listet das Raster unter der Karte die Orte mit mindestens einem Foto auf der Karte. Ein Land oder eine Region bleibt in der Liste, solange eines ihrer Fotos im Ausschnitt ist. Die Zeile unter dem Titel sagt, wie viele Fotos auf der Karte sind und wie viele Orte im Ausschnitt liegen.
- **Eine höhere Karte**: Ziehe den Griff unter der Karte nach unten, um sie höher zu machen (bis 560 Pixel). Oder setze den Fokus darauf und nutze die Pfeiltasten. Die Seite merkt sich die Höhe.
- **Heatmap**: <Since version="1.7.0" /> Der Schalter **Kartenansicht** unten links auf der Karte (auf einer eigenen weißen Fläche, damit er auf jeder Karte lesbar ist) macht aus den Markierungen eine Dichtekarte. Je mehr Fotos an einer Stelle entstanden sind, desto kräftiger ist die Farbe (auf einer dunklen Karte heller). Jeder Fotostandort zählt einzeln und nicht als Teil einer Gruppe. Er wird nach der Zahl der Fotos gewichtet. Die Wärme bleibt also beim Zoomen gleich und ist von der ganzen Welt bis zu einer Straße sichtbar. Herausgezoomt zeigt sich jeder Ort als weicher Fleck. Nur echte Ballungen erreichen die dunkelste Farbe. Stark hineingezoomt in eine Stadt fließen nahe Stellen zu einer Fläche zusammen. Wechselst du zur Heatmap, schließt sich die offene Karte eines Ortes. Wechsle zurück zu **Gruppen**, um Orte wieder zu zählen und zu öffnen. Die Seite merkt sich deine Wahl.

Bis 1.4.0 zeichnete die Karte eine Markierung pro Ortsname, in der Mitte dieses Ortes. Ein Foto erschien deshalb einmal für seine Straße, einmal für seine Stadt und einmal für seine Region. Eine Gruppe zählte Ortsnamen statt Fotos, und die Markierungen lagen in der Mitte eines Landkreises, wo kein Foto aufgenommen wurde.

Die Karte und ihre Zahlen zeigen nur deine eigenen Fotos. Ausgeblendete Fotos und Fotos im Papierkorb fehlen. Fotos, die andere Benutzer mit dir geteilt haben, sind nicht auf der Karte.

## Deine Orte {#your-places}

<Since version="1.5.0" /> Benenne die Orte, die dir wichtig sind, zum Beispiel *Zuhause*, *Büro* oder *Omas Haus*. LibrePhotos ordnet jedes Foto, das dort aufgenommen wurde, unter diesem Namen ein. Das gilt egal, wie der Kartenanbieter die Straße nennt.

### Einen Ort hinzufügen {#adding-a-place}

1. Öffne **Alben → Orte** und klicke über der Karte auf **Ort hinzufügen**. Die Karte wird größer, damit du Platz zum Zeichnen hast.
2. Klicke auf die Karte an die Stelle des Ortes. Um diese Stelle erscheint ein Kreis. Ist die Karte zu klein, zoomt sie hinein. Klicke woanders hin, um den Kreis zu verschieben.
3. Ziehe den weißen Punkt am Rand des Kreises oder den Schieber **Radius**, bis der Kreis die Größe des Ortes hat: von 25 m (ein Haus) bis 2 km (ein Dorf).
4. Gib unter **Name** einen Namen ein, wähle ein Symbol und lass **Namen in Ereignistiteln verwenden** eingeschaltet. Dann heißen Ereignisse, die dort stattfinden, „Sonntag zu Hause“ und nicht „Sonntag in München“.
5. Während du zeichnest, zeigt der Editor an, wie viele deiner Fotos im Kreis aufgenommen wurden, und die neuesten paar. Überlappt der Kreis einen anderen deiner Orte, zeigt er an, wie viele Fotos in beiden liegen.
6. Klicke auf **Ort speichern**. Die Fotos, die drinnen aufgenommen wurden, werden sofort unter dem Ort eingeordnet.

Deine Orte erscheinen als blaue Kreise mit ihrem Namen auf der Karte. Sie stehen unter **Deine Orte** über den Orten im Ausschnitt, egal welchen Teil der Karte du ansiehst. Klicke auf einen Ort, um seine Seite zu öffnen. Dort siehst du seine Fotos nach Tagen und seinen Kreis auf einer kleinen Karte. **Ort bearbeiten** öffnet dort wieder den Editor auf der Karte Orte. **⋮ → Ort löschen** löscht ihn. Beim Löschen eines Ortes bleiben seine Fotos und ihre Ortsnamen vom Kartenanbieter erhalten.

### Welche Fotos in einem Ort sind {#which-photos-are-in-a-place}

- Ein Foto ist in einem Ort, wenn seine Position im Kreis liegt. Liegt ein Foto in zwei deiner Orte, gehört es zum kleineren. Ein Foto vom Garten ist also in *Zuhause* und nicht in der Nachbarschaft drumherum.
- Fotos kommen und gehen von selbst: Wenn ein Scan in einer Datei eine neue oder geänderte Position findet, und wenn du einen Standort von Hand setzt oder entfernst (für ein Foto oder viele). Wenn du einen Ort verschiebst oder seine Größe änderst, werden deine Fotos neu eingeordnet. <Since version="1.8.0" /> Diese Änderungen laufen für jeden Benutzer nacheinander. Ein Foto, dessen Standort sich ändert, während ein Ort verschoben wird, landet deshalb trotzdem am richtigen Ort. Bis 1.7.0 konnte ein solches Foto bis zur nächsten Änderung aus seinem Ort fehlen. Außerdem konnte das Speichern eines Ortes mit einem Serverfehler scheitern.
- Ein Foto ohne Position ist in keinem Ort. Gib ihm zuerst einen Standort (siehe [Einen Standort von Hand festlegen](#setting-a-location-manually)).
- Ein Foto in einem deiner Orte zeigt den Namen des Ortes zuerst in den Details des Fotos. Darunter steht der Name des Kartenanbieters. Suchst du nach dem Namen des Ortes, wird das Foto gefunden.
- Ein Ereignis, das größtenteils in einem deiner Orte stattfand (mindestens die Hälfte seiner Fotos), wird danach benannt, zum Beispiel „Sonntag zu Hause“ oder „Samstag mit Anna zu Hause“. Das passiert, sobald sein Titel erstellt wird: bei neuen Ereignissen sofort, bei vorhandenen nach **Ereignistitel neu erstellen**. Schaltest du **Namen in Ereignistiteln verwenden** aus, bleibt die Stadt im Titel. Die Web-App zeigt diese Titel. Die Handy-App zeigt weiterhin die Stadt.
- Du kannst bis zu 100 Orte haben.

### Deine Orte bleiben deine {#your-places-stay-yours}

Ein Ort namens *Zuhause* verrät, wo du wohnst. Deshalb sind deine Orte privat. Ihre Namen und Kreise werden nie anderen gezeigt. Sie erscheinen nicht in Alben oder Ereignissen, die du teilst, nicht in Fotos, die du mit anderen Benutzern teilst (ihre Seite **Mit dir geteilt** gruppiert nur nach den Ortsnamen des Kartenanbieters), nicht auf öffentlichen Links und nicht in der Suche eines anderen Benutzers. Die Titel geteilter Ereignisse behalten die Stadt. Deine Orte werden auch nicht in deine Fotodateien geschrieben.

## Orte einrichten {#setting-up-places}

### Schritt 1: Kartenanbieter einstellen (optional) {#step-1-configure-map-providers-optional}

1. Gehe zu **Administration → Seiteneinstellungen**.
2. Wähle deinen bevorzugten **Kartenanbieter**. Das ist der Dienst für die Geokodierung, der Koordinaten in Ortsnamen umwandelt.
3. Nutzt du einen kommerziellen Anbieter, trägst du deinen Schlüssel in das Feld **API-Schlüssel für den Kartenanbieter** ein.
4. Optional wählst du direkt darunter die Quelle für **Kartenkacheln** (PhotoPrism, OpenStreetMap oder Keine). Sie steuert den Kartenhintergrund, nicht die Geokodierung.
5. Speichere die Einstellungen.

### Schritt 2: Deine Fotos scannen {#step-2-scan-your-photos}

1. Klicke oben rechts auf dein Profilbild und wähle **Bibliothek**.
2. Klicke in der Karte **Bibliothek scannen** auf **Scannen**, um neu hinzugefügte Fotos zu übernehmen. Sind deine Fotos schon erfasst, öffne das Auswahlmenü neben dem Knopf und wähle **Erneut scannen**. Ein einfacher Scan überspringt Dateien, die sich nicht geändert haben.
3. Der Scan liest die GPS-Koordinaten und führt die umgekehrte Geokodierung aus.

Eine vollständige Liste der Aktionen auf der Seite Bibliothek findest du unter [Bibliotheksverwaltung](./library.md).

### Schritt 3: Deine Orte ansehen {#step-3-view-your-places}

Öffne **Alben → Orte**, um deine Fotos auf der Karte zu sehen.

## Was die Standortdaten ermöglichen {#features-enabled-by-geolocation}

Sobald deine Fotos Standortdaten haben:

- **Suche nach Standort**: Suche Fotos nach Ortsnamen (zum Beispiel „Paris“ oder „Strand“)
- **Ereignisse mit Orten**: Ereignistitel enthalten den Standort
- **Standortzeitleiste**: Sieh, wo du im Laufe der Zeit warst
- **Ortsbaum**: Eine hierarchische Ansicht aller deiner Standorte
- **Fotoinformationen**: Einzelne Fotos zeigen ihren Standort auf einer kleinen Karte (wenn die Kartenansicht eingeschaltet ist). Dort kannst du den Standort eines Fotos festlegen oder korrigieren.

## Einen Standort von Hand festlegen {#setting-a-location-manually}

Wenn ein Foto keine GPS-Daten hat oder den falschen Standort, kannst du ihn von Hand festlegen:

1. Öffne das Foto und suche die Zeile mit dem Standort im Infobereich.
2. Klicke auf den Stift (**Ort aktualisieren**) daneben. Dann öffnet sich der Dialog **Ort wählen**.
3. Lege die Position fest. Du kannst einen Ortsnamen suchen. Du kannst Koordinaten wie `48.8566, 2.3522` in das Suchfeld einfügen und **Koordinaten 48.8566, 2.3522 verwenden** wählen. Du kannst auf die Markierung auf der Karte klicken oder sie ziehen. Oder du klickst auf den Fadenkreuz-Knopf, um den aktuellen Standort deines Browsers zu nutzen.
4. Prüfe den Ortsnamen unter der Karte. Das ist der Name, den das Foto beim Speichern bekommt. Steht dort **Ortsname nicht verfügbar**, hat der Server für diese Stelle keinen Namen. Die Koordinaten werden trotzdem gespeichert. Die Anzeige sagt das auch, wenn die Ortsnamen auf dem Server ausgeschaltet sind.
5. Klicke auf **Speichern**.

Das Foto wird sofort umgekehrt geokodiert und den passenden Alben für Orte hinzugefügt. Ein neuer Scan ist nicht nötig. Der Stift wird bei öffentlich geteilten Fotos nicht angezeigt. Sind Karten in den Seiteneinstellungen ausgeschaltet, ist der Kartenbereich ausgeblendet. Die Suche nach Ortsnamen, eingefügte Koordinaten und „Meinen aktuellen Standort verwenden“ funktionieren trotzdem. <Since version="1.5.0" /> Bis 1.4.0 fand die Suche nach Ortsnamen nichts, wenn der Kartenanbieter OpenCage, Mapbox oder MapTiler war.

Bei einem Foto ohne Standort öffnet sich der Dialog dort, wo das zeitlich nächste Foto mit Standort aufgenommen wurde, das innerhalb eines Tages davor oder danach entstand. Gibt es keins, zeigt der Dialog eine Weltkarte. Der Browser fragt nur nach deiner Position, wenn du auf den Fadenkreuz-Knopf klickst. <Since version="1.4.0" /> Bis 1.3.0 fragte er gleich beim Öffnen des Dialogs und begann ohne Erlaubnis in Paris.

<Since version="1.4.0" /> Über dem Suchfeld zeigt **Von einem zeitnah aufgenommenen Foto übernehmen** bis zu 20 deiner Fotos mit Standort, die innerhalb eines Tages davor oder danach aufgenommen wurden. Das nächstliegende steht zuerst. Jedes zeigt seinen Ort und wie lange vor oder nach der Aufnahme es entstand. Klicke auf eines, um die Markierung auf seinen Standort zu setzen. Sein Ortsname wird sofort angezeigt. Das ist praktisch für Kamerafotos, die neben einem Handy entstanden sind, das GPS aufgezeichnet hat.

### Den Standort vieler Fotos festlegen {#setting-the-location-of-many-photos}

<Since version="1.4.0" /> Fotos von einer Kamera ohne GPS, Scans und Screenshots brauchen oft denselben Standort. Wähle sie in der Zeitleiste oder auf einer Fotoseite aus (oder nutze **Alle auswählen**). Öffne dann das Menü **⋮** (Fotoaktionen) und wähle **Infos bearbeiten → Ort festlegen…**:

1. Der Dialog sagt, wie viele der ausgewählten Fotos schon einen Standort haben. Standardmäßig ist **Nur die _N_ Fotos ohne Standort** gewählt. Nur diese bekommen den neuen. Wähle **Alle _N_ Fotos, ihre _M_ Standorte werden ersetzt**, um auch die anderen zu ersetzen. Der Dialog nennt dann die Orte, die ersetzt würden. Haben alle ausgewählten Fotos einen Standort, ersetzt das Speichern alle, und der Dialog sagt das.
2. Wähle die Stelle wie bei einem einzelnen Foto: suchen, Koordinaten einfügen, auf die Karte klicken, den aktuellen Standort nutzen oder auf ein Foto unter **Von einem zeitnah aufgenommenen Foto übernehmen** klicken. Das sind deine Fotos mit Standort, die innerhalb eines Tages davor oder danach entstanden.
3. Klicke auf **Standort für _N_ Fotos festlegen**.

Der Ortsname wird einmal für alle nachgeschlagen. Jedes Foto bekommt die Position, seine Alben für Orte und die Suche nach dem Standort. Außerdem bekommt es einen eigenen Eintrag im Bearbeitungsverlauf. Die Bestätigung sagt, wie viele Fotos den Standort bekommen haben und wie viele ihren eigenen behalten haben. Lässt sich der Ortsname nicht nachschlagen, werden die Koordinaten trotzdem gespeichert, und die Bestätigung sagt das. Ist [Änderungen in Dateien schreiben](./settings/index.md#metadata-options) eingeschaltet, wird der neue Standort in einem einzigen Hintergrundauftrag in die Fotodateien oder Sidecar-Dateien geschrieben. Um den Standort von Fotos zu entfernen, nutze bei jedem Foto **Standort entfernen**.

### Einen Standort entfernen {#removing-a-location}

<Since version="1.4.0" /> Hat ein Foto einen falschen Standort (ein Handy, das eine alte GPS-Position wiederverwendet hat, oder ein Scan, der die Position des Scanners übernommen hat), öffne den Dialog **Ort wählen** und klicke auf **Standort entfernen**. Bestätige dann. Das Foto verschwindet von der Karte, aus seinen Alben für Orte und aus der Suche nach dem Standort. Ein erneuter Scan bringt den Standort nicht zurück. Lege im selben Dialog wieder einen Standort fest. Ist [Änderungen in Dateien schreiben](./settings/index.md#metadata-options) auf **In Mediendatei speichern** gestellt, wird der Standort auch aus der Fotodatei entfernt. Bei **In Sidecar-Datei speichern** wird er aus der Sidecar-Datei entfernt. Ein Standort, der in der Fotodatei selbst steht, bleibt dort. Bei **Aus** bleibt die Fotodatei unverändert. Der Dialog sagt, welche Regel gilt. **Standort entfernen** erscheint nur bei Fotos, die einen Standort haben.

Lässt sich für die neue Position kein Ortsname finden (die umgekehrte Geokodierung ist ausgeschaltet, der Anbieter scheitert oder begrenzt die Anfragen, oder die Stelle hat keine Adresse, zum Beispiel auf offenem Meer), werden die neuen Koordinaten trotzdem gespeichert. Das Foto verliert dann seinen bisherigen Ort. Es verlässt seine alten Alben für Orte, wird über den alten Ortsnamen nicht mehr gefunden, und der Infobereich zeigt die Koordinaten statt eines Ortsnamens. Ist die Suche fehlgeschlagen, sagt ein Hinweis, dass der Ortsname nicht nachgeschlagen werden konnte. Hat die Suche funktioniert, aber es gibt an dieser Stelle keinen Ort, sagt das die Bestätigung. <Since version="1.4.0" /> Bis 1.3.0 behielt das Foto in diesem Fall den alten Ortsnamen und die alten Alben. Der Dialog meldete dann einfach Erfolg.

## Fehlersuche {#troubleshooting}

### Der Reiter Orte ist leer {#places-tab-is-empty}

1. **Prüfe, ob die Fotos GPS-Daten haben**: Öffne den Infobereich eines Fotos und suche nach GPS-Koordinaten.
2. **Suche nach neuen Fotos**: Hast du kürzlich Fotos hinzugefügt, starte auf der Seite Bibliothek einen **Scan**.
3. **Prüfe den Geokodierungsanbieter**: Stelle sicher, dass er unter **Administration → Seiteneinstellungen** richtig eingerichtet ist. Ein kommerzieller Anbieter mit fehlendem oder ungültigem API-Schlüssel scheitert stillschweigend. Der Scan meldet Erfolg, aber es werden keine Ortsnamen gespeichert.
4. **Scanne nach der Korrektur des Anbieters erneut**: Gehe zu **Bibliothek → Bibliothek scannen** und klicke auf **Scannen**. Der anschließende Auftrag zur Geokodierung sucht für jedes Foto einen Ort, dessen Position noch keinen Ortsnamen hat. Dazu gehören auch Fotos, deren Suche vorher fehlschlug. Fotos, bei denen der Anbieter keinen Ort gefunden hat, etwa auf offenem Meer, gehören nicht dazu. <Since version="1.4.0" /> Bis 1.3.0 wurden nur Fotos nachgeschlagen, die seit dem letzten Geolokalisierungslauf hinzugekommen waren. Deshalb war ein vollständiges **Erneut scannen** nötig.
5. **Gib der Geokodierung Zeit**: Die Geokodierung läuft nach dem Scan als Hintergrundauftrag. Mit Nominatim kann das bei einer großen Bibliothek dauern. Die Orte werden auch nach der Meldung „fertig“ des Scans noch ergänzt. Warte, bevor du erneut scannst.

### Manche Fotos zeigen keinen Standort {#some-photos-dont-show-locations}

- Nicht alle Geräte speichern GPS-Daten in den Fotos.
- Fotos in Innenräumen haben möglicherweise keine genauen GPS-Daten.
- Bei manchen Kameras muss GPS ausdrücklich eingeschaltet werden.
- Prüfe, ob die Standortdienste beim Aufnehmen des Fotos eingeschaltet waren.

Ein erneuter Scan kann keine Koordinaten hinzufügen, die nie in der Datei waren. Um ein solches Foto selbst zu platzieren, siehe [Einen Standort von Hand festlegen](#setting-a-location-manually).

### Kartenkacheln laden nicht {#map-tiles-not-loading}

- Prüfe deine Internetverbindung.
- Prüfe **Administration → Seiteneinstellungen → Kartenkacheln**. Steht es auf **Keine**, sind Karten absichtlich ausgeschaltet.
- Bei **PhotoPrism (Standard)** kommen die Kacheln von `cdn.photoprism.app` und `maps.photoprism.app`.
- Bei **OpenStreetMap** kommen sie stattdessen von `tile.openstreetmap.org` und `fonts.openmaptiles.org`.
- Stelle sicher, dass die passenden Domains nicht von deiner Firewall oder einem Werbeblocker gesperrt sind. Sind die PhotoPrism-Domains nicht erreichbar, ist die Alternative, **Kartenkacheln** auf **OpenStreetMap** zu stellen (oder auf **Keine**, um die Karte auszublenden).

## Datenschutz {#privacy-considerations}

- GPS-Koordinaten in Fotos können sensible Standortdaten verraten.
- Wenn du Fotos teilst und Datenschutz dir wichtig ist, überlege, die EXIF-Daten zu entfernen.
- LibrePhotos hält deine Standortdaten innerhalb deiner Installation privat.
- Beim Öffnen einer Karte werden Kacheln für den Bereich um deine Fotos geladen. Dadurch erfährt der gewählte Kachelanbieter ungefähr, wo deine Fotos entstanden sind. Die kleine Karte in den Fotoinformationen ist stark hineingezoomt. Deshalb verraten die angefragten Kacheln die Stelle dieses Fotos ziemlich genau.
- Du steuerst das mit **Kartenkacheln** unter **Administration → Seiteneinstellungen**: *PhotoPrism* (Standard, Kacheln von `cdn.photoprism.app` und `maps.photoprism.app`), *OpenStreetMap* (Kacheln von `tile.openstreetmap.org`, was die Daten nur zu einem anderen Anbieter verschiebt und sie nicht verbirgt), oder *Keine*, um die Kartenanzeige ganz abzuschalten. Dann gehen keine Anfragen an Kachelanbieter von Dritten.
