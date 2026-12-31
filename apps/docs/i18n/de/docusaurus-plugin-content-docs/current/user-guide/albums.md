---
title: "Alben"
description: "Deine Fotoalben in LibrePhotos verwalten"
sidebar_position: 4
---

# Alben

LibrePhotos unterstützt mehrere Arten von Alben, die dir helfen, deine Fotobibliothek zu ordnen.

<Screenshot id="albums" />

## Albumarten {#album-types}

### Eigene Alben (Meine Alben) {#user-albums-my-albums}
Alben, die du von Hand anlegst, um Fotos zu ordnen, wie du willst. Du kannst beliebige Fotos in diese Alben legen. Damit viele davon übersichtlich bleiben, fasst du sie in [Sammlungen](#grouping-albums-into-collections) zusammen.

### Personenalben {#people-albums}
Automatisch erstellte Alben, die auf der Gesichtserkennung beruhen. Jede erkannte Person bekommt ihr eigenes Album.

Die Seite **Personen** zeigt jede Person als runden Kreis mit ihrem Titelgesicht, also dem Gesicht, das auch die Seite Alben zeigt. Darunter stehen ihr Name und die Anzahl ihrer Gesichter. Wählst du auf der Seite einer Person **Als Cover festlegen…**, wird das Gesicht dieser Person im Foto auch ihr Titelgesicht. Hat das Gesicht einer Person noch kein Bild, zeigt die Kachel stattdessen das ganze Titelfoto. Eine Person ohne Gesichter zeigt einen Platzhalter.

<Screenshot id="faces" />

Auf der Seite einer Person ist rechts neben der Überschrift eine Schaltfläche **⋮** (**Personenaktionen**):

- **Umbenennen** ändert den Namen der Person. Hat schon eine andere Person diesen Namen, bietet das Feld stattdessen **Mit _Name_ zusammenführen** an (siehe unten).
- **Geburtsdatum hinzufügen…** (**Geburtsdatum…**, sobald es eins gibt) legt das Geburtsdatum der Person fest, ändert es oder entfernt es (siehe unten).
- **Gruppen…** ordnet die Person deinen Personengruppen zu (siehe unten).
- **Zusammenführen mit…** führt diese Person mit einer anderen Person zusammen, die du aus deinen Personen wählst. Danach öffnet sich die Seite dieser Person.
- **Gesichter prüfen** öffnet die [Seite Gesichter](./face-recognition.md#open-the-face-dashboard) auf dem Reiter **Benannt**. Dort siehst du nur die Gesichter dieser Person. Entferne den Chip der Person in der Werkzeugleiste, um wieder die Gesichter aller Personen zu sehen.
- **Person löschen** entfernt die Person aus den Personen und bringt dich dorthin zurück. Die Fotos bleiben in deiner Bibliothek. Die Gesichter, die diesen Namen hatten, werden wieder zu unbekannten Gesichtern. Dort kannst du sie erneut benennen.

Ein Foto, das unter der falschen Person erscheint, kannst du von der Seite dieser Person entfernen. Wähle es aus (oder mehrere), öffne das **⋮**-Menü der Auswahl und wähle unter **Albumaktionen** die Option **Von dieser Person entfernen**. Nach der Bestätigung werden die Gesichter dieser Person auf diesen Fotos wieder zu unbekannten Gesichtern auf der Seite [Gesichter](./face-recognition.md). Die Fotos verschwinden von der Seite der Person. Sie bleiben in deiner Bibliothek und in allen Alben. Das funktioniert bei Fotos, die du einzeln ausgewählt hast, nicht nach **Alle auswählen**. Schreibst du Gesichtsmarkierungen in deine Dateien, werden die Dateien ebenfalls aktualisiert.

#### Geburtsdatum und Alter {#birth-date-and-age}

<Since version="1.5.0" /> Eine Person kann ein Geburtsdatum haben. Lege es mit **Geburtsdatum hinzufügen…** im **⋮**-Menü der Person fest. Oder klicke auf die Zeile unter ihrem Namen, sobald es eins gibt. Der Dialog hat auch **Geburtsdatum entfernen**. Ein Datum in der Zukunft wird abgelehnt. Der Dialog warnt, wenn einige Fotos der Person älter sind als das Datum. Das sind oft ein falsches Datum oder ein falsches Gesicht.

Mit einem Geburtsdatum zeigt die Seite der Person unter ihrem Namen „Geboren am _Datum_ · _N_ Jahre alt“. Bei jedem Tag steht neben dem Datum ihr Alter, zum Beispiel „6 Jahre“, „4 Monate“ oder „Neugeboren“. Fotos ohne Datum oder von vor der Geburt zeigen kein Alter. Eine Person ohne Geburtsdatum sieht wie bisher aus.

<Since version="1.8.0" /> Dasselbe Alter steht auch im Bereich **Personen** eines Fotos, unter dem Namen jedes Gesichts, so wie es am Tag der Aufnahme war („6 Jahre“, „4 Monate“, „Neugeboren“). Es gelten dieselben Regeln: kein Alter bei einer Person ohne Geburtsdatum, bei einem Foto ohne Datum oder bei einem Foto von vor der Geburt. Öffentliche Links, geteilte Alben und Fotos, die ein anderer Benutzer mit dir teilt, zeigen es nie.

<Since version="1.9.0" /> Während eine [Diashow](./photo-viewer.md#toolbar) läuft, zeigt die linke untere Ecke die Personen auf dem Foto, die ein Geburtsdatum haben, jede mit ihrem Alter auf diesem Foto („Emma · 3 Jahre“), nach denselben Regeln. Rund um den Geburtstag einer Person holen [Erinnerungen](./memories.md#birthdays) außerdem ihre Fotos von jedem früheren Geburtstag zurück.

Nur du siehst ein Geburtsdatum. Es gehört nicht zu geteilten Alben, öffentlichen Links oder dem, was andere Benutzer an einem Foto sehen. Auch das [Training der Gesichter](./face-suggestions.md) nutzt es: Eine Person wird nie für ein Gesicht auf einem Foto vorgeschlagen, das vor ihrem Geburtsdatum aufgenommen wurde.

#### Gruppen von Personen {#groups-of-people}

<Since version="1.4.0" /> Gruppen fassen Personen zusammen, zum Beispiel „Familie“, „Arbeit“ oder „Kletterverein“. So kannst du immer einen Kreis nach dem anderen ansehen. Eine Person kann in mehreren Gruppen sein. Nur du siehst deine Gruppen.

- Um eine Person in Gruppen zu legen, öffne das **⋮** auf ihrer Kachel auf der Seite Personen (oder auf ihrer Seite) und wähle **Gruppen…**. Setze einen Haken bei den Gruppen, zu denen sie gehört. Jeder Haken wird sofort gespeichert. Tippe unter der Liste einen Namen ein und klicke auf **Hinzufügen**, um eine neue Gruppe mit dieser Person anzulegen. <Since version="1.8.0" /> Bekommt das Speichern innerhalb von 30 Sekunden keine Antwort, sagt LibrePhotos das und liest die Person erneut. Ein Haken, den du inzwischen setzt, bleibt.
- Um nur eine Gruppe zu zeigen, nutze den Gruppenknopf in der Kopfzeile der Personen. Dort steht **Alle Personen**, bis du eine wählst. Auf dem Handy findest du ihn im **⋮** der Kopfzeile unter **Gruppen**. Die Liste zeigt jede Gruppe mit der Anzahl ihrer Personen. Die Seite merkt sich die Wahl in ihrer Adresse. Mit **Zurück** von einer Person kommst du deshalb zur selben Gruppe zurück.
- **Gruppen verwalten…** ganz unten in dieser Liste benennt Gruppen um, löscht sie und legt neue an. Beim Löschen einer Gruppe bleiben ihre Personen erhalten.

Führst du zwei Personen zusammen, tritt die Person, mit der du zusammenführst, jeder Gruppe bei, in der die andere Person war. Die [Seite Gesichter](./face-suggestions.md#browse-people) hat dieselbe Auswahl unter **Gruppen** im **Filter**. Dort kannst du immer einen Kreis nach dem anderen benennen.

#### Zwei Personen zusammenführen {#merging-two-people}

<Since version="1.4.0" /> Dieselbe Person kann unter zwei Namen auftauchen. Zum Beispiel durch einen Tippfehler, einen Spitznamen oder zwei Gesichtsgruppen, die du getrennt benannt hast. Zwei Personen können nicht denselben Namen haben. Gibst du einer Person einen Namen, den schon jemand anderes hat, ist es dieselbe Person. Im Dialog zum Umbenennen (auf der Seite Personen, auf der Seite der Person oder auf der Seite Gesichter) steht dann **Mit _Name_ zusammenführen** statt **Umbenennen**. Auf der Seite einer Person macht **Zusammenführen mit…** im **⋮**-Menü dasselbe mit einer Person, die du aus einer Liste wählst.

Bevor etwas geändert wird, bestätigst du das Zusammenführen. Danach passiert Folgendes:

- Alle Gesichter der zusammengeführten Person wandern zu der Person, mit der du zusammenführst. Dazu gehören auch die Gesichter, die LibrePhotos ihr nur vorgeschlagen hat. So erscheinen die Fotos auf der Seite dieser Person und bei einer Suche nach ihrem Namen.
- Die zusammengeführte Person verschwindet aus den Personen.
- Die Person, mit der du zusammengeführt hast, behält ihren Namen und ihr Titelfoto.

Ein Zusammenführen kann nicht rückgängig gemacht werden. Schreibst du Gesichtsmarkierungen in deine Dateien, werden die Dateien der verschobenen Fotos im Hintergrund aktualisiert. Der Gesichtsklassifikator übernimmt die zusammengeführten Benennungen beim nächsten Lauf von [Weitere Fotos dieser Personen finden](./face-suggestions.md).

<Since version="1.8.0" /> Auch der Server hält sich an eine Person pro Name. Ein Umbenennen auf einen Namen, den schon eine andere deiner Personen hat, wird abgelehnt. Zwei Benennungen oder Scans, die im selben Moment eine neue Person anlegen, ergeben eine Person, nicht zwei. Beim Update auf 1.8.0 werden Personen, die schon denselben Namen haben, so zusammengeführt, wie es **Mit _Name_ zusammenführen** tun würde. Es bleibt die Person, die mit jemandem geteilt ist. Ist keine geteilt, bleibt die mit den meisten Gesichtern. Ist auch das gleich, bleibt die älteste. Sie behält ihren Namen, ihr Cover, ihr Geburtsdatum und ihre Freigaben und übernimmt die Gesichter und Gruppen der anderen. Wie bei **Mit _Name_ zusammenführen** gehen auch die Freigaben der anderen verloren. Hast du nur eine der anderen mit jemandem geteilt, teile die behaltene Person mit diesem Menschen erneut.

<Since version="1.10.0" /> Groß- und Kleinschreibung und Leerzeichen um einen Namen zählen nicht: „Anna“, „anna“ und „Anna “ sind eine Person, egal ob der Name von dir oder aus den Gesichtsmarkierungen eines Fotos kommt. `ß` zählt wie `ss`. Beim Update auf 1.10.0 werden Personen zusammengeführt, deren Namen sich nur darin unterscheiden. Welche Person bleibt, entscheidet dieselbe Regel:

- Das Zusammenführen kann nicht rückgängig gemacht werden. Mit PostgreSQL [mache vor dem Update eine Sicherung](../installation/upgrading.md). Mit SQLite und unter Windows [macht LibrePhotos sie selbst](../installation/upgrading.md#sqlite-backups).
- Zwei Personen, bei denen du **Nicht dieselbe Person** gewählt hast, bleiben zwei. Die mit weniger Gesichtern bekommt eine Nummer, zum Beispiel „anna (2)“. Du kannst sie umbenennen, wie du möchtest.
- Die zusammengeführte Person ist nur ausgeblendet, wenn alle ausgeblendet waren.
- Niemand sieht mehr Fotos als vorher. Die behaltene Person bleibt mit denselben Personen geteilt, die Freigaben der anderen enden. Wer beide Personen sehen konnte, sieht weiterhin die Fotos von beiden. Sonst warten die Fotos, die von den anderen kommen, bei der behaltenen Person auf deine Zustimmung.

#### Vorgeschlagene Zusammenführungen {#suggested-merges}

<Since version="1.9.0" /> LibrePhotos kann dir Personen zeigen, die wahrscheinlich dieselbe Person sind ([#3037](https://github.com/LibrePhotos/librephotos/issues/3037)). Wähle auf der Seite **Personen** in der Werkzeugleiste **Vorgeschlagene Zusammenführungen** (auf dem Smartphone steht es im Menü **⋯**, **Personen sortieren, filtern und verwalten**). Der Dialog listet Paare deiner Personen, deren Gesichter sich ähneln, die ähnlichsten zuerst. Jedes Paar zeigt bis zu vier Gesichter beider Personen nebeneinander, ihre Anzahl an Gesichtern und wie ähnlich sie sich sind, zum Beispiel „92 % ähnlich“. Über der Liste wählst du, welche Personen verglichen werden: **Benannt** vergleicht die Personen, die du benannt hast, untereinander. **Unbenannt** vergleicht die Gruppen, die [Ähnliche Gesichter finden](./face-suggestions.md) gebildet hat, etwa „Unbenannte Person 14“, untereinander. **Alle** vergleicht außerdem eine solche Gruppe mit einer Person, die du benannt hast. Der Dialog zeigt die 50 ähnlichsten Paare. Hast du sie beantwortet, öffne ihn erneut, um die nächsten zu sehen.

Um zwei Personen zu vergleichen, mittelt LibrePhotos die Gesichter jeder Person zu einem Gesicht. Bei einer benannten Person sind das bis zu 32 ihrer zuletzt hinzugekommenen Gesichter. Bei einer unbenannten Person sind es die Gesichter ihrer Gruppe, so wie **Ähnliche Gesichter finden** sie zuletzt gruppiert hat. Zwei Personen werden vorgeschlagen, wenn sich ihre gemittelten Gesichter zu mindestens 60 % ähneln. Gelöschte Gesichter und die Gesichter von Fotos im Papierkorb, von ausgeblendeten und von fehlenden Fotos zählen nicht mit. Eine unbenannte Person wird nur vorgeschlagen, solange sie noch ein Gesicht hat, das du nicht benannt hast. Eine Gruppe, deren Gesichter du alle benannt oder gelöscht hast, wird also nicht vorgeschlagen. In einer großen Bibliothek vergleicht LibrePhotos höchstens 3.000 Personen: die benannten Personen mit den meisten Gesichtern, dann die unbenannten Personen mit den meisten noch nicht benannten Gesichtern.

Für jedes Paar gibt es zwei Schaltflächen:

- **Zusammenführen** führt die Person rechts mit der Person links zusammen, nachdem du es bestätigt hast, wie es **Mit _Name_ zusammenführen** tut (siehe oben). Die Person links bleibt: eine benannte Person eher als eine unbenannte, dann die mit mehr Gesichtern, dann die ältere. Sie behält ihren Namen und ihr Titelfoto. Führst du eine unbenannte Person mit einer benannten zusammen, werden ihre Gesichter zu Vorschlägen für diese Person auf der [Seite Gesichter](./face-suggestions.md#answer-many-faces-at-once), die du dort bestätigst. Benannt sind sie damit noch nicht. Zwei unbenannte Personen werden zu einer unbenannten Person.
- **Nicht dieselbe Person** nimmt das Paar von der Liste, und LibrePhotos schlägt es nicht wieder vor. Die Antwort gilt auch nach einem Zusammenführen: Hast du gesagt, dass Ana und Ben nicht dieselbe Person sind, und führst danach Ana mit Anna zusammen, werden auch Anna und Ben nicht vorgeschlagen. Löschst du eine Person, werden ihre Antworten mit gelöscht. Dasselbe tut **Ähnliche Gesichter finden** für die unbenannten Personen, die es neu gruppiert.

Um mehrere Paare auf einmal zusammenzuführen, hake sie an und wähle **_N_ ausgewählte zusammenführen**, oder wähle **Alle _N_ sicheren Paare zusammenführen** für jedes Paar der Liste, das sich zu 90 % oder mehr ähnelt. Ein Dialog fragt vorher nach. Auch diese Zusammenführungen können nicht rückgängig gemacht werden. Die Paare werden nacheinander zusammengeführt. Ein Paar, dessen Person schon zusammengeführt oder gelöscht wurde, auch durch ein früheres Paar derselben Auswahl, wird übersprungen. Ein Paar, das sich nicht zusammenführen ließ, etwa weil jemand währenddessen dieselben Personen geändert hat, hält die anderen nicht auf. Die Meldung danach sagt, wie viele Paare zusammengeführt, übersprungen und nicht zusammengeführt wurden. Versuche die nicht zusammengeführten noch einmal.

#### Personen ausblenden und die Seite Personen filtern {#hiding-people}

<Since version="1.9.0" /> Blende die Personen aus, die du auf der Seite **Personen** nicht sehen willst, etwa eine fremde Person, die du einmal benannt hast, oder jemanden von früher ([#3038](https://github.com/LibrePhotos/librephotos/issues/3038)). Eine ausgeblendete Person verschwindet von der Seite **Personen**, aus der Personenreihe der Seiten **Alben** und **Entdecken**, aus den Suchvorschlägen, aus der Personenliste des Suchfilters, aus den Erinnerungen [Geburtstage](./memories.md#birthdays) und aus dem Jahresrückblick **Rewind**. Sonst ändert sich nichts: Ihre Gesichter behalten ihren Namen, ihre Fotos bleiben in der Zeitleiste, in Alben und auf ihrer eigenen Seite, und eine Suche nach ihrem Namen findet sie weiterhin.

- Um eine Person auszublenden, öffne das **⋮** auf ihrer Kachel und wähle **Ausblenden**.
- Um mehrere auszublenden, hake das runde Kästchen in der Ecke jeder Kachel an. Eine Leiste über den Personen sagt, wie viele ausgewählt sind, und bietet **Ausblenden**, **Alle auswählen** (alle, die die Seite zeigt) und **Auswahl aufheben**. Eine Meldung bestätigt, wie viele Personen ausgeblendet wurden, und bietet **Rückgängig**.
- Um die ausgeblendeten Personen zu sehen, öffne **Filter** in der Kopfzeile der Seite **Personen** und wähle **Ausgeblendet**. Dort holt **Wieder zeigen** (im **⋮** einer Kachel oder für eine Auswahl) Personen zurück.
- **Mindestens so viele Fotos** im selben **Filter** lässt die Personen weg, die auf weniger deiner Fotos sind. Es zählt Fotos, nicht Gesichter, und nur die Fotos, die die Zeitleiste zeigt.

Die Seite behält den Filter in ihrer Adresse, sodass **Zurück** von einer Person zur selben Liste führt. Ein Punkt auf der Schaltfläche **Filter** zeigt, dass die Liste eingeschränkt ist. Ausblenden geht für die Personen, die du benannt hast. Die unbenannten Gruppen der [Seite Gesichter](./face-recognition.md) stehen nicht auf der Seite **Personen**. Die Mobil-App zeigt ausgeblendete Personen weiterhin.

### Ereignisse {#events}

<Screenshot id="events" />

Alben, die deine Fotos nach dem Aufnahmezeitpunkt zu Ereignissen gruppieren. Die Gruppierung ist rein zeitlich. Ein Foto gehört zum aktuellen Ereignis, wenn es weniger als **1 Tag und 12 Stunden** nach dem vorherigen Foto in diesem Ereignis aufgenommen wurde. So bleibt eine durchgehende Reise ein einziges Ereignis, egal wie lange sie dauert. Ein Ereignis braucht mindestens zwei Fotos. Ein einzelnes Foto ergibt kein Album. Ort und erkannte Personen werden für die Gruppierung selbst nicht genutzt. Sie fließen nur in den erzeugten Titel des Albums (zum Beispiel „Weekend in Paris“ (Wochenende in Paris)) und in seine Position auf der Karte ein.

<Since version="1.9.0" /> Auf der Seite eines Ereignisses hat ein Foto mit einer RAW-Datei das Abzeichen **RAW**, wie in der Zeitleiste, und ein Bildschirmleser liest vor, wann es aufgenommen wurde.

:::note
Anders als Personen-, Orts- und Dinge-Alben werden Ereignisalben **nicht** beim Scan erstellt. Um sie zu erstellen, öffne **Kontomenü > Bibliothek**, finde den Bereich **Ereignisalben** und klicke neben **Ereignisalben erstellen** auf **Erstellen**. Alternativ führst du den Befehl **Ereignisalben erstellen** aus der Suche (Spotlight) aus. Führe ihn nach dem Import neuer Fotos erneut aus. **Ereignistitel neu erstellen** aktualisiert nur die Titel vorhandener Alben. Das ist nützlich, wenn du Gesichter benannt hast oder die umgekehrte Geokodierung Ortsnamen eingetragen hat. Außerdem räumt es Titel auf, die Version 1.2.1 und älter gemacht haben. Diese konnten „with Unknown - Other“ (mit Unknown - Other) enthalten oder ein doppeltes Leerzeichen haben. Die zugrunde liegenden Aufträge stehen unter [Auftragssystem](./job-system.md).
:::

Ereignistitel folgen der Sprache, die du für die Web-App gewählt hast. „Wednesday Afternoon with Anna in Berlin“ wird auf Deutsch zu „Mittwochnachmittag mit Anna in Berlin“, sobald diese Sprache die Übersetzung hat. Orts- und Personennamen bleiben, wie sie sind. Ein Ereignis, das vor dieser Änderung entstanden ist, behält seinen englischen Titel bis zum nächsten Lauf von **Ereignisalben erstellen** oder **Ereignistitel neu erstellen**. Die Handy-App und die Suche nutzen weiterhin den englischen Titel.

Das Titelbild eines Ereignisses auf der Seite **Ereignisse** ist das erste Foto. Du kannst es mit **Ereignisaktionen** (⋮) → **Als Cover festlegen…** auf der Seite des Ereignisses ändern (siehe [Albumcover festlegen](#setting-an-album-cover)). Führst du **Ereignisalben erstellen** erneut aus, bleibt deine Wahl erhalten. Ereignisse werden an Ort und Stelle aktualisiert und bekommen nur neue Fotos dazu. Entstehen durch neue Fotos aus zwei Ereignissen eines, behält das zusammengeführte Ereignis das Cover des älteren. Hatte das ältere keins, nimmt es das des anderen. **Alle Ereignisalben löschen** (Administration, **Verwaltungswerkzeuge**) entfernt die Wahl zusammen mit den Ereignissen. Ein Cover, das du später ausblendest oder in den Papierkorb verschiebst, wird wieder durch das erste Foto ersetzt.

<Since version="1.8.0" /> Ein Cover, das du wählst, während **Ereignisalben erstellen** oder **Ereignistitel neu erstellen** läuft, bleibt erhalten. Die Wahl eines Covers setzt nie einen älteren Titel zurück. Ein Ereignis, das du während eines dieser Läufe löschst, bleibt gelöscht, und der Lauf wird trotzdem fertig.

### Ordner {#folders}

Die Seite **Ordner** listet die Ordner in deinem Fotoordner. Jede Kachel zeigt das neueste Foto im Ordner oder darunter (nach dem Aufnahmedatum). In der Ecke steht ein kleines Ordnersymbol, damit Ordner nicht wie Alben aussehen. Ausgeblendete Fotos, Fotos im Papierkorb und Fotos anderer Benutzer werden nie als Titelbild eines Ordners verwendet. Die Liste **Alle Unterordner** auf der Seite eines Ordners zeigt neben jedem Ordner dasselbe Foto.

<Since version="1.7.0" /> Ein Ordner, in den der Server nicht schauen darf, fehlt in der Liste. Die anderen Ordner werden trotzdem angezeigt. Unter Windows betrifft das zum Beispiel den versteckten Link `My Documents` im Profilordner eines Benutzers.

<Since version="1.9.0" /> Unter Windows zählt ein Ordner seine Fotos, egal ob sein Pfad mit `\` oder mit `/` geschrieben ist. Vorher blieb die Seite leer, wenn der Fotoordner als `C:/Photos` eingestellt war, der Scan die Dateien aber als `C:\Photos\...` gespeichert hatte.

### Alben für Orte {#places-albums}
Automatisch erstellte Alben, die auf den GPS-Standortdaten deiner Fotos beruhen.

Die Kachel **Orte** unter **Sammlungen** auf der Seite Alben zeigt eine kleine Karte, die deine Orte einpasst. Hast du noch keine, zeigt sie die ganze Welt. Klicke auf die Kachel, um die [Seite Orte](./places.md#the-places-page) zu öffnen.

### Tags {#tags}
Alben für **deine eigenen Tags**. Das sind die Schlagwörter, die du selbst eintippst. Im Gegensatz dazu stehen die Dinge, die OpenCLIP erkennt. Jeder Tag bekommt ein Album. Die Kachel **Tags** unter **Sammlungen** auf der Seite Alben öffnet die Liste aller Tags, jeweils mit Anzahl der Fotos. Tags kommen auch aus deinen Dateien. Schlagwörter, die in einem XMP-`Subject` oder IPTC-`Keywords` eines Fotos stehen (auch in `.xmp`-Sidecar-Dateien, so werden Tags aus Lightroom oder digiKam übernommen), werden beim Scan zu Tags. Wie du sie vergibst, steht unten unter [Fotos taggen](tags.md). Wie du Fotos nach Tag findest, steht unter [Suche](./search.md).

### Dinge-Alben {#things-albums}
Automatisch erstellte Alben, die auf erkannten Objekten und Szenen in deinen Fotos beruhen. LibrePhotos erkennt Dinge mit OpenCLIP. Ein Modell zum Auswählen gibt es nicht.

<Since version="1.5.0" /> Um die Dinge in deinen Fotos noch einmal zu finden, öffne **Kontomenü > Bibliothek**. Klicke im Bereich **Dinge** neben **Finden** auf den Pfeil und wähle **Dinge für alle Fotos neu finden**. Es wird vorher gefragt, denn bei einer großen Bibliothek läuft das stundenlang. Jedes Foto wird mit der aktuellen Liste der Dinge neu beschriftet. Die Dinge-Alben folgen. Deine eigenen Tags, Schlagwörter und Bildbeschreibungen bleiben, wie sie sind. **Finden** allein erfasst nur Fotos, die noch keine Dinge haben. Das macht ein Scan ohnehin selbst. Jeder Benutzer startet es für seine eigenen Fotos. Alben, die aus `#hashtags` in deinen Bildbeschreibungen entstehen, werden immer angezeigt, egal welches Modell aktiv ist.

<Since version="1.6.0" /> Ein Foto bekommt weniger Dinge und deutlich weniger falsche. Es sind höchstens fünf, und jedes nur, wenn das Modell für diese Art von Ding sicher genug ist. Personen und Bildarten (Screenshot, Chat, Mem, Diagramm, Zeichnung) zählen schon bei wenigen Prozent. Aktivitäten, Sportarten und Anlässe brauchen fast Gewissheit, denn das Modell rät sie meist nur.

<Since version="1.5.0" /> Dinge werden in der Sprache angezeigt, die du unter **Einstellungen > Sprache und Aussehen > Sprache** gewählt hast. Das gilt für die Dinge-Alben, der Infobereich des Fotos und die Wortwolke der Statistiken, soweit diese Sprache übersetzt ist. Ein Ding ohne Übersetzung wird auf Englisch angezeigt. Fährst du im Infobereich oder in der Wortwolke über ein übersetztes Ding, siehst du sein englisches Wort. Die Suche findet Dinge nur über ihr englisches Wort. Nach *Strand* findest du nichts, nach *beach* schon. Klickst du auf ein Ding, sucht LibrePhotos automatisch nach seinem englischen Wort. Deine eigenen Wörter (siehe unten) und Hashtag-Alben zeigen sich so, wie du sie geschrieben hast.

#### LibrePhotos neue Dinge beibringen {#teaching-librephotos-new-things}

<Since version="1.5.0" /> LibrePhotos erkennt Dinge, indem es jedes Foto mit einer Liste von etwa 500 Wörtern vergleicht, die mitgeliefert wird (beach, dog, birthday cake, screenshot, ...). Um ein neues Ding zu lernen, braucht es kein Training. Es reicht, das Wort in die Liste zu schreiben. Ein Administrator kann eigene Wörter hinzufügen, zum Beispiel „tortoise“ (Schildkröte), „sourdough“ (Sauerteigbrot) oder „climbing wall“ (Kletterwand):

1. Lege im Ordner des OpenCLIP-Modells eine Textdatei namens `custom_tags.txt` an. Dieser Ordner heißt `protected_media/data_models/openclip_vitb32/` auf deinem Datenvolume (`/protected_media/data_models/openclip_vitb32/custom_tags.txt` in den Docker-Containern). Willst du die Datei woanders ablegen, zeige mit `OPENCLIP_CUSTOM_TAGS` darauf (siehe [Umgebungsvariablen](../installation/features-videos-thumbnails.md#your-own-words-for-things)).
2. Schreibe pro Zeile ein Wort oder eine kurze Wendung. Leere Zeilen und Zeilen, die mit `#` beginnen, werden übersprungen. Ein Wort, das die Liste schon hat, wird ebenfalls übersprungen, unabhängig von Groß- und Kleinschreibung.
3. Starte das Backend neu oder warte ein paar Minuten, bis niemand mehr scannt oder sucht. Der Dienst `tags` liest die Datei jedes Mal, wenn er sein Modell lädt. Er entlädt das Modell, wenn es untätig ist. Das Backend-Protokoll sagt dann, wie viele deiner Wörter hinzugefügt wurden.

Das solltest du wissen:

- Nur Fotos, die von jetzt an beschriftet werden, bekommen deine Wörter. Um die Fotos, die du schon hast, damit zu beschriften, führe **Dinge für alle Fotos neu finden** aus (siehe oben).
- Jedes Foto bekommt die Wörter aus der ganzen Liste, die am besten passen. Ein genaues Wort („tortoise“) funktioniert gut. Ein sehr allgemeines Wort („thing“, „photo“, „outdoors“) konkurriert mit den eingebauten Wörtern und kann sie von Fotos verdrängen, auf denen sie besser passen.
- <Since version="1.6.0" /> Ein Foto bekommt höchstens zwei deiner Wörter, und nur solche, bei denen das Modell ziemlich sicher ist. Insgesamt bekommt ein Foto höchstens fünf Dinge. Es sind weniger, wenn das Modell unsicher ist. Ein Wort, das nie auftaucht, ist vielleicht schwer zu sehen. Beschreibe es dann: Schreibe `word = description`, zum Beispiel `sourdough = a loaf of sourdough bread with a dark crust`. Das Album heißt trotzdem nach dem Wort vor dem `=`. Mehrere Beschreibungen, durch `|` getrennt, werden gemittelt: `tortoise = a tortoise | a tortoise shell on grass`.
- <Since version="1.8.0" /> Ein Neustart, während der Dienst `tags` eine geänderte Liste vorbereitet, ist sicher. Er fängt dann von vorn an.
- Die Datei bleibt beim Update von LibrePhotos erhalten. Sie liegt in deinem Datenvolume neben dem heruntergeladenen Modell.

---

## Alben-Listen sortieren {#sorting-album-lists}

<Since version="1.4.0" /> **Meine Alben**, **Ereignisse**, **Dinge**, **Orte**, **Personen**, **Tags** und **Ordner** haben einen Knopf **Sortieren** rechts in der Kopfzeile. Auf dem Handy oder wenn die Kopfzeile [zu schmal für die Namen ist](./viewing-photos.md#header-buttons), ist es ein Symbol (bei **Personen** steht er im **⋮** der Kopfzeile). Der Knopf nennt die aktuelle Reihenfolge, zum Beispiel **Sortierung: Name**. Klicke darauf und wähle:

- unter **Sortieren nach**, wonach sortiert wird;
- unter **Reihenfolge**, in welche Richtung: **A bis Z** oder **Z bis A** für Namen, **Meiste zuerst** oder **Wenigste zuerst** für Zahlen, **Neueste zuerst** oder **Älteste zuerst** für Daten;
- **Auf Standard zurücksetzen**, um zur üblichen Reihenfolge der Seite zurückzukehren. Die Option erscheint nur, solange du eine andere Reihenfolge nutzt. Dann hat auch der Knopf einen farbigen Hintergrund.

| Seite | Übliche Reihenfolge | Weitere Reihenfolgen |
| --- | --- | --- |
| Meine Alben | Name, A bis Z | Anzahl Fotos; Aufnahmedatum |
| Ereignisse | Aufnahmedatum, neueste zuerst | Name; Anzahl Fotos |
| Dinge, Tags, Ordner | Name, A bis Z | Anzahl Fotos |
| Orte | Größe des Orts, größte zuerst (zuerst Länder, dann die Orte mit den meisten Fotos) | Name; Anzahl Fotos |
| Personen | Name, A bis Z | Anzahl Gesichter |

**Aufnahmedatum** bei Meine Alben ist der Zeitpunkt des ältesten Fotos im Album. Nicht der Zeitpunkt, an dem du das Album angelegt hast. Fotos im Papierkorb oder ausgeblendete Fotos zählen nicht. Alben ohne datiertes Foto stehen ganz hinten. Personen werden nach der Anzahl ihrer Gesichter sortiert, also der Zahl unter jedem Namen auf der Seite Personen. Namen werden so sortiert, wie Menschen sie lesen: „Album 2“ kommt vor „Album 10“. Groß- und Kleinschreibung spielen keine Rolle.

Jede Seite merkt sich ihre Reihenfolge in deinem Browser. Gehst du von einem Album mit **Zurück** zurück, siehst du dieselbe Liste an derselben Stelle. Die Reihenfolge ändert nur, was du in der Web-App siehst. Die Handy-App hat ihre eigene.

---

## Albumcover festlegen {#setting-an-album-cover}

Du kannst das Titelbild für **Personenalben**, **Eigene Alben** und **Ereignisse** ändern. Dafür gibt es zwei Wege:

### Methode 1: Mit der Coverauswahl (empfohlen) {#method-1-using-the-cover-picker-recommended}

1. Öffne das Album, das du ändern willst (eine Person, ein eigenes Album oder ein Ereignis).
2. Klicke rechts in der Kopfzeile des Albums auf das **Dreipunkt-Menü** (⋮) (**Albumaktionen**, auf der Seite einer Person **Personenaktionen**, auf der Seite eines Ereignisses **Ereignisaktionen**).
3. Klicke auf **„Als Cover festlegen…“**.
4. Es öffnet sich ein Fenster mit allen Fotos des Albums.
5. Klicke auf das Foto, das als Titelbild dienen soll.
6. Das Cover wird sofort gesetzt.

Bei einem Ereignis markiert die Auswahl das Cover, das gerade genutzt wird. Sie beginnt mit **Automatisch**. Damit kehrst du zum ersten Foto des Ereignisses zurück.

<Since version="1.8.0" /> Das Cover eines eigenen Albums ist immer ein Foto, das im Album zu sehen ist. Ein Cover, das du ausblendest, in den Papierkorb verschiebst oder aus dem Album nimmst, wird auf der Karte des Albums durch das erste Foto des Albums ersetzt. Das gilt für dich, für Personen, mit denen du das Album geteilt hast, und für den öffentlichen Link. Stellst du das Foto wieder her oder legst es zurück, kommt das Cover zurück. Ein Cover festzulegen, das nicht im Album ist oder ausgeblendet oder im Papierkorb ist, wird abgelehnt.

:::tip
Die Coverauswahl lädt Fotos in Paketen zu je 50, damit alles schneller geht. Klicke auf „50 weitere Fotos laden“, um weitere Fotos zu sehen, wenn dein Album groß ist.
:::

### Methode 2: Schnellauswahl (Abkürzung) {#method-2-quick-selection-shortcut}

Wenn du schon weißt, welches Foto du willst:

1. Öffne das Album.
2. **Wähle genau ein Foto aus.** Klicke rechts in der Kopfzeile auf **Auswählen** und dann auf das Foto. Oder fahre mit der Maus darüber und klicke auf das Kästchen oben links. Außerhalb des Auswahlmodus öffnet ein einfacher Klick auf ein Foto es in der Fotoansicht, statt es auszuwählen.
3. Klicke auf das Dreipunkt-Menü (⋮) in der Auswahlleiste.
4. Klicke auf „Albumcover festlegen“.
5. Das ausgewählte Foto wird sofort zum Cover.

:::note
„Als Cover festlegen…“ und „Albumcover festlegen“ erscheinen nur bei einem Personenalbum, einem eigenen Album oder einem Ereignis. Auf anderen Seiten wie der Zeitleiste, bei Dingen oder Orten sind sie nicht zu sehen. Das Cover von Ordnern ist immer das neueste Foto.
:::

---

## Eigene Alben anlegen {#creating-user-albums}

### Ein leeres Album {#an-empty-album}

<Since version="1.4.0" /> Klicke auf **Meine Alben** auf **Neues Album** (auf dem Handy das **+**). Gib ihm einen Titel, den noch keins deiner Alben hat, und klicke auf **Album erstellen**. Das neue Album öffnet sich sofort. Es ist leer und zeigt eine Ablagezone. Lege Fotos und Videos dort ab oder klicke auf **Fotos hochladen**, um sie [in das Album hochzuladen](./upload.md#uploading-into-an-album). Du kannst es auch wie unten aus deiner Bibliothek füllen.

Zeigt **Meine Alben** eine Sammlung (siehe [Alben in Sammlungen ordnen](#grouping-albums-into-collections)), kommt das neue Album in diese Sammlung. Das Fenster sagt das. Hast du es unter **Alle** oder **In keiner Sammlung** angelegt, gehört es zu keiner Sammlung und steht unter **In keiner Sammlung**.

Leere Alben bleiben auf **Meine Alben** mit einer Kachel ohne Cover. Das gilt auch, wenn du das letzte Foto aus einem Album entfernst.

### Aus ausgewählten Fotos {#from-photos-you-select}

1. Wähle ein oder mehrere Fotos aus einer beliebigen Ansicht aus. Klicke rechts in der Kopfzeile der Seite auf **Auswählen** (auf dem Handy oder [in einer schmalen Kopfzeile](./viewing-photos.md#header-buttons) ein Symbol) und klicke die Fotos an. Oder setze das Häkchen beim Kästchen eines Fotos. Die Auswahlleiste erscheint unter der Kopfzeile, solange du auswählst. Mit ihrem **✕** oder der Taste **Escape** beendest du die Auswahl und leerst sie. Auf dem Handy hat die Leiste nur die Knöpfe **+** und **⋮**. Favorisieren, Teilen, Herunterladen und In den Papierkorb verschieben sind im **⋮**. Menüs öffnen sich als Fenster vom unteren Bildschirmrand.
2. Klicke in der Auswahlleiste auf den Knopf **+** (**Zu Album oder Tags hinzufügen**).
3. Klicke auf **„Album“**.
4. Entweder:
   - Gib einen Namen für ein neues Album ein und klicke auf „Erstellen“.
   - Oder klicke auf ein vorhandenes Album, um die Fotos hinzuzufügen.

---

## Eigene Alben umbenennen und löschen {#renaming-and-deleting-user-albums}

Auf der Seite **Alben** hat jede Karte eines eigenen Albums oben rechts ein **Dreipunkt-Menü** (⋮). Darüber kannst du:

- **Umbenennen**: Gib einen neuen Titel ein und bestätige. Titel müssen eindeutig sein. Der Dialog lehnt einen Namen ab, den schon eines deiner anderen Alben hat.
- **Teilen**: Öffne den Dialog zum Teilen des Albums (siehe die [Anleitung zum Teilen](./sharing.md)).
- **Sammlungen…**: Lege das Album in Sammlungen (siehe [Alben in Sammlungen ordnen](#grouping-albums-into-collections)).
- **Löschen**: Vor dem Entfernen des Albums erscheint ein Bestätigungsdialog.

Die Seite des Albums selbst hat dieselben Aktionen. Der Knopf **⋮** (**Albumaktionen**) rechts in der Kopfzeile bietet **Hochladen in dieses Album…** (siehe [In ein Album hochladen](./upload.md#uploading-into-an-album)), **Umbenennen**, **Teilen**, **Sammlungen…**, **Album sperren** oder **Album entsperren** (siehe [Eigene Alben sperren](#locking-user-albums-since-130)) und **Album löschen**. Ein neuer Titel erscheint sofort auf der Seite. Nach **Album löschen** landest du auf **Meine Alben**. Das Menü gibt es nur für deine eigenen Alben. Bei einem Album, das dir jemand geteilt hat, steht dort **Album verlassen** (siehe [Ein mit dir geteiltes Album verlassen](./sharing.md#leaving-an-album-shared-with-you)).

:::caution
Das Löschen eines Albums ist endgültig und kann nicht rückgängig gemacht werden. Es entfernt aber nur das Album selbst. Die Fotos darin bleiben in deiner Bibliothek.
:::

---

## Mehrere Alben zusammenführen und löschen {#merging-and-deleting-albums-in-bulk}

<Since version="1.8.0" /> Auf **Meine Alben** hat jede Albumkarte unten rechts ein Kästchen. Hake Alben an, um die Auswahlleiste zu zeigen. Sind zwei oder mehr angehakt, wähle **Merge...** und such unter ihnen das **Album to keep** aus (das Album, das bleibt): Die Fotos und Mitglieder der anderen angehakten Alben wandern hinein, und diese Alben werden gelöscht, alles in einem Schritt. Fotos, die schon im bleibenden Album sind, kommen nicht doppelt hinein. Ein gesperrtes Album kann nicht das bleibende sein, aber ein gesperrtes Album kann in ein anderes zusammengeführt werden.

- Ein Mitglied eines zusammengeführten Albums kommt mit seiner Rolle dort in das bleibende Album. Wer in einem zusammengeführten Album Fotos hinzufügen darf, darf das auch im bleibenden Album. Durfte er es dort vorher nur ansehen, werden die Fotos, die er darin zurückgelassen hat, zuerst herausgenommen, wie wenn du seine Rolle selbst änderst.
- Fotos, die ein Mitglied hinzugefügt hat, kommen nur mit, solange dieses Mitglied im zusammengeführten Album noch Fotos hinzufügen darf. Fotos, die nach einer Änderung seiner Rolle zurückgeblieben sind, bleiben draußen.
- Kommentare und Likes zu den Fotos eines zusammengeführten Albums und sein öffentlicher Link verschwinden mit ihm.

Um mehrere Alben zu löschen, hake sie an und wähle **Delete** in der Auswahlleiste. Ein Bestätigungsdialog sagt, wie viele Alben gelöscht werden. Die Fotos und Videos darin bleiben in deiner Bibliothek.

Nur deine eigenen Alben lassen sich auswählen, zusammenführen oder gesammelt löschen.

---

## Alben in Sammlungen ordnen {#grouping-albums-into-collections}

Eine Sammlung ist eine Bezeichnung für Alben, zum Beispiel „Reisen“, „Familie“ oder „2000er“. Ein Album kann in beliebig vielen Sammlungen sein. Eine Familienreise von 2004 kann also gleichzeitig in „Reisen“, „Familie“ und „2000er“ liegen. Sammlungen gruppieren nur Alben. Ein Album bleibt ein Album. Das Löschen einer Sammlung löscht nie ihre Alben oder Fotos.

### Eigene Alben filtern {#filtering-my-albums}

Sobald du eine Sammlung hast, zeigt **Meine Alben** unter der Kopfzeile eine Reihe von Schaltflächen: **Alle**, eine Schaltfläche pro Sammlung mit der Anzahl ihrer Alben und **In keiner Sammlung**. Klicke auf eine Schaltfläche, um nur diese Alben zu zeigen. Die Kopfzeile sagt dann, wie viele Alben darin sind. Die gewählte Sammlung bleibt in der Seitenadresse. Gehst du von einem Album mit **Zurück** zurück, siehst du dieselbe gefilterte Liste.

### Ein Album in Sammlungen legen {#putting-an-album-into-collections}

1. Öffne das **⋮**-Menü auf der Karte des Albums unter **Meine Alben**. Oder öffne das **⋮** (**Albumaktionen**) rechts in der Kopfzeile des Albums.
2. Wähle **Sammlungen…**.
3. Setze Haken bei den Sammlungen, in die das Album gehört, und entferne die Haken bei den anderen. Jeder Haken wird sofort gespeichert. <Since version="1.8.0" /> Bekommt das Speichern innerhalb von 30 Sekunden keine Antwort, sagt LibrePhotos das und liest das Album erneut. Ein Haken, den du inzwischen setzt, bleibt.
4. Um eine neue Sammlung anzulegen, tippe ihren Namen unter **Neue Sammlung** ein und klicke auf **Hinzufügen**. Sie wird angelegt, und das Album kommt hinein.
5. Klicke auf **Fertig**.

<Since version="1.8.0" /> Schnelle Haken werden nacheinander gespeichert. Das Album landet deshalb genau in den Sammlungen, die angehakt sind. Scheitert ein Speichern, springt die Liste zurück zu dem, was gespeichert ist. Das schließt Haken ein, die während des Speicherns gesetzt wurden. Setze sie dann erneut. Die Liste **Gruppen…** einer Person funktioniert genauso.

### Sammlungen umbenennen und löschen {#renaming-and-deleting-collections}

Öffne das **⋮** am Ende der Reihe der Schaltflächen und wähle **Sammlungen verwalten…**. Solange du noch keine Sammlung hast, klicke stattdessen auf **Meine Alben** auf **Neue Sammlung**. Der Dialog listet deine Sammlungen mit der Anzahl ihrer Alben:

- Der Stift-Knopf benennt eine Sammlung um.
- Der Papierkorb-Knopf löscht sie, nachdem du bestätigt hast. Ihre Alben bleiben unter **Meine Alben**.
- **Neue Sammlung** unten fügt eine hinzu.

Sammlungsnamen müssen pro Benutzer eindeutig sein. Groß- und Kleinschreibung spielen dabei keine Rolle. Du kannst also nicht sowohl „Reisen“ als auch „reisen“ haben.

:::note
Sammlungen sind privat. Wenn du ein Album teilst, sehen die Personen, mit denen du es teilst, das Album, aber nicht deine Sammlungen. Sie können dein Album auch nicht in ihre eigenen Sammlungen legen.
:::

---

## Ein Fotobuch aus einem Album machen {#photo-book-from-an-album}

<Since version="1.10.0" /> Klicke in einem deiner Alben rechts im Kopf auf das **Drei-Punkte-Menü** (⋮) und wähle **Fotobuch machen**. LibrePhotos legt die Fotos des Albums auf die Seiten eines Buchs, das du ändern und als PDF herunterladen kannst. Siehe [Fotobücher](./photo-books.md).

---

## Alben teilen {#sharing-albums}

Eigene Alben kannst du mit anderen Benutzern deiner LibrePhotos-Installation teilen oder öffentlich über einen Link. Alle Einzelheiten zu den Teilen-Funktionen stehen in der [Anleitung zum Teilen](./sharing.md).

1. Öffne das eigene Album, das du teilen willst.
2. Klicke rechts in der Kopfzeile des Albums auf das Dreipunkt-Menü (⋮) und wähle **Teilen**. Oder wähle beim Auswählen von Fotos in der Auswahlleiste im ⋮ unter „Albumaktionen“ den Eintrag **Teilen**.
3. Suche die Benutzer, mit denen du teilen willst, und wähle sie aus.

---

## Öffentlich teilen über einen Link {#public-sharing-via-link}

Du kannst ein Album öffentlich mit jedem teilen, über einen eindeutigen Link. Der Empfänger braucht kein Konto in deiner LibrePhotos-Installation:

1. Öffne das eigene Album, das du öffentlich teilen willst.
2. Klicke rechts in der Kopfzeile des Albums auf das Dreipunkt-Menü (⋮) und wähle **„Teilen“**.
3. Schalte im Dialog **„Öffentliches Teilen“** ein. Es wird automatisch ein eindeutiger Link-Teil erzeugt, den du mit jedem teilen kannst.
4. Klicke auf **„Einstellungen anzeigen“**, um den Link-Teil anzupassen (3 bis 64 Zeichen), eine Ablaufzeit festzulegen (7, 30 oder 90 Tage oder nie) und zu bestimmen, was Besucher sehen dürfen:
   - Standortdaten
   - Kamerainformationen
   - Zeitstempel
   - Bildbeschreibungen
   - Erkannte Gesichter

Schaltest du **„Öffentliches Teilen“** aus, wirst du vorher gefragt. Denn dann wird der Link endgültig widerrufen. Die alte Adresse funktioniert nie wieder. Schaltest du das Teilen wieder ein, entsteht ein neuer Link. Wer den alten Link hatte, braucht den neuen.

Ist ein Album öffentlich, erscheint es unter **Teilen → Öffentliche Links**. Dort kannst du den Link kopieren, ihn öffnen oder den Teilen-Dialog wieder öffnen, um die Einstellungen zu ändern. Alben, die noch nicht öffentlich sind, stehen dort nicht.

Die Standardeinstellungen für den Datenschutz neuer öffentlicher Links legst du unter **Einstellungen → Teilen → Erweitert → Was deine öffentlichen Links zeigen** fest.

Öffentliche Alben sind unter `/public/s/{slug}` erreichbar. Sie enthalten eine Fotoansicht mit derselben Bedienung wie die Hauptanwendung.

---

## Fotos aus Alben entfernen {#removing-photos-from-albums}

So entfernst du Fotos aus einem eigenen Album:

1. Öffne das eigene Album.
2. Wähle die Fotos aus, die du entfernen willst.
3. <Since version="1.10.0" /> Klicke in der Auswahlleiste auf **Remove from album**, oder öffne das Dreipunkt-Menü (⋮) und klicke unter **Albumaktionen** auf **Remove from album**.

<Since version="1.10.0" /> Die Meldung danach hat einen Knopf **Rückgängig**, der die Fotos zurücklegt.

:::caution
Das entfernt die Fotos nur aus dem Album. Die Originalfotos bleiben in deiner Bibliothek.
:::

## Eigene Alben sperren {#locking-user-albums-since-130}

<Since version="1.3.0" />

Öffne in der Liste der eigenen Alben das Dreipunkt-Menü eines Albums und wähle **Album sperren**. Auf der Seite des Albums steht derselbe Eintrag im **⋮** rechts in der Kopfzeile. In der Liste zeigt ein Schloss-Symbol gesperrte Alben. Auf der Seite des Albums steht nach dem Titel die graue Markierung **Gesperrt**. Wähle **Album entsperren** in denselben Menüs, um wieder Änderungen zu erlauben.

Sperren verhindert, dass Fotos ins Album kommen oder aus dem Album entfernt werden. Gesperrte Alben sind im Auswahlfenster „Zum Album hinzufügen“ deaktiviert. **Fotos entfernen** ist im Auswahlmenü eines gesperrten Albums deaktiviert. Dort steht, dass das Album gesperrt ist und zuerst entsperrt werden muss. Die Sperre schützt, welche Fotos im Album sind, nicht die Fotos selbst. Du kannst sie trotzdem favorisieren, ausblenden, teilen, taggen oder löschen. Du kannst das Album umbenennen, sein Cover ändern und das Teilen des Albums verwalten.

Die Schnittstelle erzwingt die Sperre der Album-Mitgliedschaft. Sie schützt die zugrunde liegenden Fotos nicht vor Änderungen an anderer Stelle in deiner Bibliothek. Und sie verhindert nicht, dass das Album selbst gelöscht wird.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.9.0**

- [Fotos aus Alben entfernen](#removing-photos-from-albums): Die Aktion stand nur im **⋮**-Menü, hieß **„Fotos entfernen“** und ließ sich nicht rückgängig machen.

**Bis 1.7.0**

- [Geburtsdatum und Alter](#birth-date-and-age): Das Alter stand nur auf der Seite der Person.
- [Ereignisse](#events): Während **Ereignisalben erstellen** oder **Ereignistitel neu erstellen** lief, konnte der Job das von dir gewählte Cover rückgängig machen, die Wahl konnte einen neuen Titel rückgängig machen, und das Löschen eines Ereignisses konnte den Job fehlschlagen lassen oder das Ereignis zurückbringen.
- [LibrePhotos neue Dinge beibringen](#teaching-librephotos-new-things): Nach einem Neustart, während der Dienst `tags` eine geänderte Liste vorbereitete, konnte er die Zahlen einer anderen Liste behalten, und Fotos bekamen falsche Dinge.
- [Methode 1: Mit der Coverauswahl (empfohlen)](#method-1-using-the-cover-picker-recommended): Die Karte eines Albums behielt ein Cover, das du ausgeblendet, gelöscht oder aus dem Album genommen hattest, und die Personen, mit denen du das Album geteilt hast, konnten darauf Datum, Bewertung und Ausgeblendet-Status dieses Fotos sehen.
- [Ein Album in Sammlungen legen](#putting-an-album-into-collections): Zwei schnelle Haken konnten ein Kästchen angehakt lassen, das nie gespeichert wurde, und ein Kästchen, das du angehakt hast, während **Hinzufügen** eine Sammlung anlegte, konnte wieder abgehakt werden.

**Bis 1.6.0**

- [Ordner](#folders): Ein Ordner, in den der Server nicht schauen darf, ließ die ganze Seite mit „Error scanning directory“ (Fehler beim Scannen des Verzeichnisses) scheitern.

**Bis 1.5.x**

- [Dinge-Alben](#things-albums): Ein Foto bekam bis zu zehn Dinge aus einer längeren Liste. Die meisten waren falsch oder sagten wenig, etwa „teenager“, „meditating“, „bachelor party“ oder „receipt“ bei einem Chat-Screenshot. Fotos behalten ihre alten Dinge, bis du **Dinge für alle Fotos neu finden** ausführst.
- [LibrePhotos neue Dinge beibringen](#teaching-librephotos-new-things): Jede Zeile war ein einfaches Wort, und ein Foto bekam bis zu zehn Dinge, viele davon falsch.

**Bis 1.3.0**

- [Personenalben](#people-albums): Die Seite Personen zeigte für alle das ganze Titelfoto.
- [Gruppen von Personen](#groups-of-people): Personen konnten nicht in Gruppen eingeteilt werden.
- [Zwei Personen zusammenführen](#merging-two-people): Zwei Personen konnten nicht zusammengeführt werden, die Seite einer Person hatte kein Menü, ein Foto konnte nur auf der Seite Gesichter von einer Person genommen werden, und die Seite einer gelöschten oder unbekannten Person zeigte für immer „Loading“ statt „Person not found“.
- [Ereignisse](#events): Ereignistitel waren immer englisch.
- [Ordner](#folders): Jeder Ordner zeigte dasselbe Ordnersymbol.
- [Alben für Orte](#places-albums): Die Karte auf der Kachel **Orte** zeigte immer die ganze Welt.
- [Alben-Listen sortieren](#sorting-album-lists): Die Alben-Listen konnten nicht sortiert werden.
- [Methode 2: Schnellauswahl (Abkürzung)](#method-2-quick-selection-shortcut): Das Cover eines Ereignisses konnte nicht geändert werden.
- [Methode 2: Schnellauswahl (Abkürzung)](#method-2-quick-selection-shortcut): Die Coverauswahl war der Eintrag „Album-Cover festlegen“ im ⋮ der Auswahlleiste, wenn nichts ausgewählt war.
- [Ein leeres Album](#an-empty-album): Ein Album ohne Fotos war auf **Meine Alben** ausgeblendet.
- [Eigene Alben umbenennen und löschen](#renaming-and-deleting-user-albums): Ein Album konnte nur auf seiner Karte umbenannt, gesperrt oder gelöscht werden.
- [Sammlungen umbenennen und löschen](#renaming-and-deleting-collections): Alben konnten nicht gruppiert werden.

**Bis 1.2.1**

- [Dinge-Alben](#things-albums): Die Einstellung **Tagging Model** (Tagging-Modell) in den Seiteneinstellungen wählte das Modell, und die Dinge-Alben zeigten nur die Dinge dieses Modells. Das Update auf 1.3.0 hat die Dinge der abgeschafften Modelle entfernt und beschriftet deine Fotos im Hintergrund neu mit OpenCLIP, solange Dinge eingeschaltet sind.
