---
title: "Bibliothek und Suche"
description: "Die Bibliothek der Desktop-App: Ordner hinzufügen, die Zeitleiste, die Änderungen mitverfolgt, und die Suche nach Name, Ordner, Datum, Kamera, Objektiv, Belichtung, Ort, Bildbeschreibung und Schlagwort, mit Vorschlägen, Filtern und Sortierung."
sidebar_position: 3
---

Die Bibliothek zeigt die Bilder und Videos in den Ordnern, die du hinzufügst, die neuesten zuerst, nach Tagen gruppiert. Die Dateien bleiben, wo sie sind: Nichts wird kopiert oder verschoben, und die Bibliothek bleibt auf dem Laufenden, wenn du in diesen Ordnern Dateien hinzufügst, änderst, umbenennst oder löschst.

<Since version="1.8.0" /> Die Bibliothek bleibt auch dann auf dem Laufenden, wenn eine andere App ein Bild speichert, indem sie eine neue Datei schreibt und an die Stelle der alten setzt, wie es viele Bildbearbeitungs-Programme tun. Das Bild bleibt in der Bibliothek, mit der Bewertung, der Bildbeschreibung, den Schlagwörtern und dem Datum, die du ihm mit **Only in this app** (nur in dieser App) gegeben hast. Ein Download, der unter seinem endgültigen Namen fertig wird, erscheint. Eine Bewertung oder ein Schlagwort, das eine andere App in einer XMP-Sidecar-Datei neben dem Bild speichert, wird sichtbar. Und wenn dein Computer meldet, dass er nicht jede Änderung in einem Ordner verfolgen konnte (zum Beispiel nach dem Kopieren von Tausenden Dateien auf einmal), liest die App diesen Ordner noch einmal. Windows meldet das nicht immer. Deshalb liest die App unter Windows außerdem alle 15 Minuten jeden Ordner noch einmal und sucht dabei nur nach Dateien, die sich geändert haben. Wenn du ein Bild nur in der Groß- und Kleinschreibung umbenennst (`IMG_1.JPG` in `img_1.jpg`), bleibt es mit seinen Details einmal in der Bibliothek.

## Ordner hinzufügen {#adding-folders}

Klicke auf **Add a folder** (Ordner hinzufügen), in der Seitenleiste oder auf der Seite **Folders** (Ordner), und wähle einen Ordner. Seine Unterordner gehören dazu. Ein Ordner innerhalb eines Ordners, den du schon hinzugefügt hast, wird nicht doppelt hinzugefügt. Wenn du einen Ordner hinzufügst, der Ordner enthält, die du vorher hinzugefügt hast, werden sie in ihn zusammengeführt.

**Folders** listet deine Ordner auf und sagt, wie viele Bilder jeder hat. **Remove from library** (aus der Bibliothek entfernen) nimmt die Bilder eines Ordners aus der Bibliothek und ihrer Suche heraus. Die Dateien selbst bleiben.

Während die App einen neuen Ordner liest, erscheinen die Bilder, sobald sie gefunden werden. Danach füllen sich ihre Datumsangaben, Größen, Kameras, Bewertungen, Bildbeschreibungen und Schlagwörter. Ein Bild ohne Aufnahmedatum wird nach dem Zeitpunkt einsortiert, zu dem die Datei zuletzt geändert wurde.

Bei einem Bild im Betrachter fügt **Add this folder to library** (diesen Ordner zur Bibliothek hinzufügen) im Menü **⋮** den Ordner hinzu, in dem es liegt.

Wie die App Ordner liest und beobachtet, steht für Entwickler unter [Entwicklung: Desktop-App](../../development/desktop.md#file-seams).

## Die Zeitleiste {#the-timeline}

**Photos** (Fotos) zeigt jedes Bild der Bibliothek (andere [Ansichten](#views) sind einen Klick auf den Titel entfernt). Ein Ordner in der Seitenleiste zeigt nur diesen Ordner. Klicke auf ein Bild, um es im [Betrachter](./viewer.md) zu öffnen. Dort blätterst du mit `←` und `→` durch dieselbe Liste.

<Since version="1.9.0" /> Die Zeitleiste funktioniert wie die der LibrePhotos-Web-App:

- **Tagesüberschriften** bleiben oben stehen, während du durch einen Tag scrollst.
- **Die Bildlaufleiste** rechts erscheint, wenn du auf sie zeigst oder ein großes Stück scrollst. Zieh sie, um durch die Jahre zu springen: Sie zeigt Jahres- oder Monatsmarken und den Tag, an dem du gerade bist. Ein Klick auf eine Marke springt dorthin.
- **Filter** zeigt nur Fotos oder nur Videos, nur deine Favoriten (Bilder, deren Bewertung mindestens die Favoriten-Bewertung deines Server-Kontos hat, ohne Server 4 Sterne) oder nur RAW-Dateien. **Save as default** (als Standard speichern) behält den Filter für das nächste Öffnen der App; **Reset to default** (auf Standard zurücksetzen) kehrt zu ihm zurück.
- **Sort** (Sortierung) zeigt die neuesten oder ältesten zuerst, oder die größten oder kleinsten Dateien zuerst. Nach Größe sortiert, sind die Bilder nicht nach Tagen gruppiert, und eine Datei, deren Größe die App noch nicht gelesen hat, fehlt, bis sie gelesen ist. Die App merkt sich die Reihenfolge.
- **View options** (Ansichtsoptionen, der Knopf mit den Schiebereglern) stellt die **Photo size** (Fotogröße) ein: Ein niedrigerer Wert macht die Vorschaubilder größer. Die App merkt sie sich.
- **Kennzeichen auf den Kacheln**: ein Stern auf einem Favoriten, `RAW` auf einer RAW-Datei, die Länge eines Videos und, solange ein Server verbunden ist, ob das Bild gesichert ist. Bilder, die nur auf dem Server sind, zeigen eine unscharfe Vorschau, bis ihr Vorschaubild geladen ist.
- <Since version="1.9.0" /> **Stapel**: ein Bild und seine RAW-Datei zeigen sich als eine Kachel, ebenso eine Serienaufnahme; siehe [Duplikate und Stapel](#duplicates-and-stacks).

Die Länge eines Videos wird aus MP4- und MOV-Dateien gelesen. Videos, die schon in der Bibliothek waren, werden einmal im Hintergrund neu gelesen.

## Fotos auswählen {#selecting-photos}

<Since version="1.9.0" /> Wähle Fotos aus, um viele auf einmal zu ändern, wie in der LibrePhotos-Web-App:

- **Select** (Auswählen) in der Werkzeugleiste startet die Auswahl; danach wählt ein Klick auf ein Foto es aus oder wieder ab. Zeigst du auf ein Foto, erscheint in seiner Ecke ein runder Haken: Ein Klick darauf startet die Auswahl mit diesem Foto. `Shift`+Klick (Umschalt) wählt alle Fotos zwischen dem zuletzt gewählten und diesem aus. `Ctrl+A` (Strg+A; `⌘A` auf dem Mac) wählt alle angezeigten Fotos aus, und `Esc` oder **Done selecting** (Auswahl beenden, das ✕) beendet die Auswahl. Die Auswahl bleibt beim Scrollen erhalten, und Fotos, die aus der Liste verschwinden (durch einen Filter oder eine gelöschte Datei), verlassen auch die Auswahl.
- **Die Auswahlleiste** zeigt, wie viele Fotos ausgewählt sind, dazu **Select all** (Alle auswählen) oder **Deselect all** (Alle abwählen) und die Aktionen: **Favourite** (Favorit, der Stern), **Add to album** (Zu Album hinzufügen, das +), **Move to trash** (in den Papierkorb verschieben) und **Photo actions** (Foto-Aktionen, ⋮) mit **Favourite** oder **Unfavourite** (kein Favorit mehr), **Set rating** (Bewertung setzen: 5 bis 1 Stern oder **No rating**, keine Bewertung), **Change date and time…** (Datum und Uhrzeit ändern), **Set location…** (Standort festlegen), **Show in Explorer** (im Explorer zeigen; auf dem Mac **Show in Finder**) für ein einzelnes Foto, <Since version="1.9.0" /> **Hide** oder **Unhide** (ausblenden, einblenden), **Archive** oder **Unarchive** (archivieren, Archivierung aufheben) und **Move to trash**.
- **Change date and time…** verschiebt alle ausgewählten Fotos um denselben Betrag (**Shift**: Tage, Stunden, Minuten und Sekunden, früher oder später; **1 h earlier** und **1 h later** korrigieren eine Kamera, die noch auf Sommerzeit steht), wobei ihre Reihenfolge bleibt, oder gibt allen dasselbe Datum und dieselbe Uhrzeit (**Set**). Der Dialog zeigt das älteste und das neueste Foto vor und nach der Änderung. Ein Foto ohne Datum lässt **Shift** unverändert.
- **Speichern**: Jede Änderung läuft über dieselbe Speicherung wie die Änderung eines einzelnen Bildes im Viewer: an den Ort, den die [Einstellungen](./settings.md) festlegen (neben dem Foto, in die Fotodatei oder nur in dieser App), und an deinen LibrePhotos-Server, solange du angemeldet bist. Es werden zwei Fotos gleichzeitig gespeichert; ein Balken zeigt den Fortschritt, und **Stop** beendet das Speichern nach den Fotos, die gerade gespeichert werden. Solange es läuft, bleibt die Leiste, auch wenn du die Bibliothek verlässt und zurückkommst. Fotos, die den Wert schon haben, bleiben, wie sie sind, ebenso Videos, deren Details die App nicht bearbeitet. Danach bleiben nur die Fotos ausgewählt, die sich nicht speichern ließen oder nicht mehr drankamen, sodass ein neuer Versuch kein Foto zweimal ändert. Fotos, die sich eine Begleitdatei teilen, etwa `IMG_1.CR2` und `IMG_1.JPG` mit `IMG_1.xmp`, werden einmal geändert, sodass eine Verschiebung ihr Datum nicht zweimal verschiebt. Ein Foto, das eine andere App nach dem Lesen geändert hat, wird nicht gespeichert; versuch es noch einmal. Wurde ein Foto gespeichert, ließ sich aber noch nicht an die Bibliothek oder an LibrePhotos weitergeben, sagt die Meldung das, und die App versucht es etwa eine Viertelstunde lang erneut, solange sie offen bleibt. Ändert eine andere App das Foto in der Zwischenzeit oder schlägt der letzte Versuch fehl, sagt dir eine Meldung das; bearbeite das Foto dann noch einmal, um es zu senden.
- <Since version="1.9.0" /> **Add to album** fügt die ausgewählten Fotos einem deiner [Alben auf diesem Computer](./albums.md#albums-on-this-computer) oder einem neuen hinzu, ohne Server. Solange ein Server verbunden ist, fragt es, ob das Album auf **This computer** (Dieser Computer) oder auf **LibrePhotos** ist; auf dem Server fügt es die ausgewählten Fotos, die auf deinem LibrePhotos-Server sind, einem deiner Alben oder einem neuen Album hinzu, auch Fotos, die du nach der Sicherung bearbeitet hast. Beim Nachschlagen zeigt sich dieselbe Leiste mit **Stop**. Fotos, die LibrePhotos nicht hat, werden ausgelassen, und die Meldung am Ende sagt, wie viele hinzugefügt wurden, wie viele nicht auf LibrePhotos sind und wie viele fehlschlugen.
- <Since version="1.9.0" /> **Move to trash** verschiebt die Fotos ohne Nachfrage in den [Papierkorb der App](#trash); **Undo** (Rückgängig) in der Meldung holt sie zurück. Auch **Hide**, **Unhide**, **Archive** und **Unarchive** haben **Undo**. Siehe [Ausgeblendete, archivierte und gelöschte Fotos](#hidden-archived-trash).

## Ansichten {#views}

<Since version="1.9.0" /> Ein Klick auf den Titel **Photos** wechselt die Ansicht, wie im Web:

- **Photos** (Fotos): jedes Bild der Bibliothek.
- **Without timestamp** (ohne Zeitstempel): Bilder und Videos ohne Aufnahmedatum, in einer Liste ohne Tagesüberschriften. Eine Datei erscheint hier, sobald ihre Details gelesen sind.
- <Since version="1.9.0" /> **Without location** (ohne Ort): Bilder und Videos ohne Position, um die zu finden, denen du mit **Set location…** einen Ort gibst. Eine Datei erscheint hier, sobald ihre Details gelesen sind.
- **Recently added** (kürzlich hinzugefügt): die neuesten Dateien deiner Bibliothek zuerst, gruppiert nach dem Tag, an dem sie hinzukamen (*Added on ...*). Eine Datei behält diesen Tag, wenn sie sich ändert, umbenannt oder in einen anderen Ordner der Bibliothek verschoben wird, auch während die App geschlossen ist. Dateien, die schon vor 1.9.0 in der Bibliothek waren, gelten als an dem Tag hinzugefügt, an dem ihr Ordner hinzugefügt wurde.
- **Memories** (Erinnerungen): siehe [Erinnerungen](#memories).
- <Since version="1.9.0" /> **Hidden** (ausgeblendet) und **Archive** (Archiv): siehe [Ausgeblendete, archivierte und gelöschte Fotos](#hidden-archived-trash).
- **Favourites** (Favoriten): die Bilder, deren Bewertung mindestens die Favoriten-Bewertung hat.
- **Videos**: nur Videos.
- <Since version="1.9.0" /> **Screenshots**: Bilder, die nach den Regeln des Servers Screenshots sind. Eine Datei zählt, wenn ihr Name wie der eines Screenshots auf Englisch, Deutsch, Spanisch, Französisch, Russisch oder Japanisch beginnt (`Screenshot_2024-…`, `Screen Shot …`, `Bildschirmfoto …`, `Captura de pantalla …`, `Снимок экрана …`, `スクリーンショット …`), wenn sie in einem Ordner namens `Screenshots` liegt oder wenn sie ein PNG ohne Kamera, Belichtung und Ort in den Metadaten ist. Eine Datei erscheint hier, sobald ihre Details gelesen sind.

Filter, Sortierung (nicht bei Recently added) und Fotogröße gelten in jeder Ansicht. Ein Klick auf **Photos** in der Seitenleiste führt zurück zu allen Fotos.

## Ausgeblendete, archivierte und gelöschte Fotos {#hidden-archived-trash}

<Since version="1.9.0" /> Wie in der LibrePhotos-Web-App kannst du Fotos ohne Server beiseitelegen. Die App speichert diese Markierungen in ihrer eigenen Datenbank, nie in deinen Dateien, und behält sie, wenn eine Datei innerhalb der Bibliothek umbenannt oder verschoben wird (eine Kopie übernimmt sie nicht).

- **Hide** (ausblenden) nimmt ein Foto aus dem Blick: Es verschwindet aus der Zeitleiste, allen Ansichten, der Suche, den Erinnerungen, den Orten und deinen Alben und erscheint nur in der Ansicht **Hidden** (Titel Photos > **Hidden**). **Unhide** (einblenden) holt es zurück.
- **Archive** (archivieren) ist für Fotos, die du sortiert hast: Sie verschwinden aus der Zeitleiste und den Erinnerungen und bleiben in ihrem Ordner, in den anderen Ansichten (**Favourites**, **Videos**, **Recently added**, **Screenshots**), in der Suche, bei den Orten und in Alben. Die Ansicht **Archive** zeigt archivierte Fotos; **Unarchive** (Archivierung aufheben) bringt eines zurück in die Zeitleiste.
- Beides steht in den **Photo actions** (⋮) der Auswahlleiste und im Menü **⋮** des Viewers (**Hide photo**, **Archive photo**). Sie blenden das Foto auch auf deinem LibrePhotos-Server aus oder archivieren es dort, sodass es auch in der Web-App und auf dem Handy ausgeblendet ist; was du abgemeldet änderst, wird gesendet, sobald du dich wieder anmeldest; ein Foto, das erst später gesichert wird, wird dort direkt nach dem Hochladen ausgeblendet oder archiviert. Fotos im Papierkorb werden nicht gesichert.

### Papierkorb {#trash}

**Delete** (Löschen) im Viewer (`D` oder `Del`) und **Move to trash** in der Auswahlleiste verschieben ein Foto der Bibliothek in den **Trash** (Papierkorb) der App, in der Seitenleiste. Die Datei bleibt, wo sie ist, und das Foto verschwindet aus Zeitleiste, Ansichten, Suche, Erinnerungen, Orten und Alben. Direkt nach dem Löschen holt **Undo** (Rückgängig) in der Meldung es zurück.

- Im Papierkorb wählst du Fotos aus und nimmst **Restore photo** (Foto wiederherstellen, der Pfeil) oder **Move to Recycle Bin** (auf dem Mac **Move to Trash**), um ihre Dateien sofort in den Papierkorb des Systems zu verschieben. Ein Foto aus dem Papierkorb zeigt im Viewer **Restore photo** (`D`) statt **Delete**.
- **Empty trash** (Papierkorb leeren) verschiebt die Dateien aller Fotos im Papierkorb in den Papierkorb des Systems, aus dem du sie noch wiederherstellen kannst, auch die Fotos, die ein Filter ausblendet. Es fragt vorher nach.
- Fotos, die seit 30 Tagen im Papierkorb liegen, kommen von selbst in den Papierkorb des Systems: beim Start der App und alle 6 Stunden, solange sie läuft. Solange die Uhr des Computers zurückgestellt ist (bis zu einem Tag vor die Zeit, zu der ein Foto gelöscht wurde), wird nichts verschoben. Ein Foto, dessen Datei in einer anderen App gelöscht wurde, verlässt den Papierkorb.
- Die Bereinigung löscht nie eine Datei endgültig: Sie verschiebt nur Dateien, von denen die App bestätigen kann, dass der Papierkorb des Systems sie aufnimmt. Unter Windows kommt eine Datei vielleicht nicht in den Papierkorb, wenn ihr Laufwerk keinen hat (USB-Sticks, Speicherkarten, Netzlaufwerke und -ordner, CDs, mit `subst` angelegte Laufwerke), wenn der Papierkorb für das Laufwerk ausgeschaltet ist oder wenn die Datei größer als der Papierkorb ist. Diese bleiben im Papierkorb, damit du ihn selbst leerst: **Empty trash** und **Move to Recycle Bin** sagen, wie viele Dateien vielleicht endgültig gelöscht werden und dass es nicht rückgängig zu machen ist. Ein Bild außerhalb der Bibliothek, aus dem Explorer geöffnet, fragt in so einem Fall immer, bevor es gelöscht wird.
- Speichert eine andere App eine andere Datei unter dem Namen eines Fotos im Papierkorb, verlässt die neue Datei den Papierkorb und wird nicht geleert.

Ein ausgeblendetes und gelöschtes Foto erscheint im Papierkorb. Eine Datei, die verschoben wurde, während die App sie nicht beobachtete (die App war geschlossen), behält **Hide** und **Archive**, verlässt aber den Papierkorb.

## Erinnerungen {#memories}

<Since version="1.9.0" /> Über der Zeitleiste zeigt **Memories** (Erinnerungen) eine Reihe von Karten mit den Bildern, die du um diesen Tag herum in früheren Jahren aufgenommen hast, eine Karte pro Jahr (*2 years ago*), jede mit Titelbild, Tag und Anzahl der Fotos. Ein Favorit, der kein Video ist, wird das Titelbild. Hat kein früheres Jahr Bilder innerhalb von drei Tagen um heute, zeigen die Karten stattdessen diesen Monat in früheren Jahren (*August 2019*). Es zählen nur Bilder mit Aufnahmedatum.

Ein Klick auf eine Karte öffnet ihre Bilder im Betrachter. **See all** (alle ansehen) öffnet die Ansicht **Memories** mit den Bildern aller Karten in der Zeitleiste. Um die Reihe auszublenden, schalte **Show memories above the timeline** (Erinnerungen über der Zeitleiste anzeigen) in den [Einstellungen](./settings.md#photos) aus.

## Duplikate und Stapel {#duplicates-and-stacks}

<Since version="1.9.0" /> Die App findet Kopien, ähnliche Bilder, RAW+JPEG-Paare und Serienaufnahmen in deinen Ordnern selbst, ohne Server, so wie der LibrePhotos-Server:

- **RAW+JPEG-Paare**: Eine RAW-Datei neben einem Bild mit demselben Namen im selben Ordner (`IMG_1.CR3` und `IMG_1.JPG`) zeigt sich als eine Kachel, das Bild, mit dem Kennzeichen `RAW`. Im Infobereich des Betrachters listet **+1 Format** unter **Datei** die andere Datei. Nur RAW-Dateien bilden so ein Paar: Ein Live-Photo-Video oder ein PNG neben einem JPEG mit demselben Namen bleibt eine eigene Kachel.
- **Serienaufnahmen**: Bilder, die deine Kamera als Serie oder nummerierte Folge markiert hat (gelesen bei Kameras von Canon, Panasonic, Sony und Fujifilm), oder deren Namen das sagen (`IMG_20151009_143426_BURST1.jpg`, `00001IMG_00001_BURST20200302155220435_COVER.jpg`, `20200115_123456_001.jpg`), zeigen sich als eine Kachel mit einem Stapel-Kennzeichen und der Zahl der Bilder. Aufnahmen, die mehr als 2 Sekunden auseinanderliegen, sind getrennte Serien, ebenso zwei Kameras und zwei Ordner, sodass eine Sicherungskopie einer Serie ihren eigenen Stapel bildet. Von zwei Kopien derselben Datei in einem Ordner gehört nur eine zur Serie. Die Kachel zeigt die mittlere Aufnahme; öffne sie, um alle Aufnahmen nacheinander zu sehen. Der Infobereich zeigt die Aufnahmen unter **Stapel**. Eine Ansicht, die die Stapel-Kachel nicht zeigt, listet weiterhin die Aufnahmen, die hineingehören, etwa eine favorisierte Aufnahme unter **Favoriten** oder eine einzeln bewertete RAW-Datei. Wenn du eine Stapel-Kachel in den Papierkorb verschiebst, ausblendest, archivierst, bewertest oder favorisierst, gilt das für jede Aufnahme und RAW-Datei des Stapels; nach Papierkorb, Ausblenden oder Archivieren holt **Undo** (Rückgängig) sie alle zurück. Ausgeblendete Fotos und Fotos im Papierkorb gehören zu keinem Stapel.
- **Doppelte Fotos** in der Seitenleiste listet exakte Kopien (derselbe Dateiinhalt, erkannt an seiner MD5) und visuelle Duplikate (Bilder, die gleich aussehen, etwa eine kleinere Kopie, erkannt am Vergleich eines Fingerabdrucks jedes Bildes). Klicke auf eine Gruppe, um ihre Bilder nebeneinander mit Größe, Auflösung, Kamera, Datum und Dateityp zu vergleichen. Die App wählt die Kopie, die bleibt: die größte Auflösung, dann das Originalformat (RAW vor TIFF oder PNG, vor HEIC, vor JPEG), dann die größte Datei. Mit **Auswählen** nimmst du eine andere; **Auswahl behalten, Rest in den Papierkorb** verschiebt die anderen in den [Papierkorb der App](#trash); **Undo** (Rückgängig) in der Meldung holt sie zurück. Eine Datei, die sich seit dem Vergleich geändert hat, wird übersprungen. Ausgeblendete Fotos und Fotos im Papierkorb gehören zu keiner Gruppe. **Keine Duplikate** blendet die Gruppe aus; sie bleibt unter **Verworfen**, auch wenn eine ihrer Dateien fehlt. Kommt ein neues ähnliches Bild dazu, zeigt sich die Gruppe wieder. Ein Bild mit einer Kopie zeigt in seinem Infobereich **Duplikate** mit dem Pfad der anderen Kopie.

Die App liest dafür jedes Bild einmal im Hintergrund, was ein Balken auf **Doppelte Fotos** zeigt. Bilder, die schon in der Bibliothek waren, liest sie nach dem Update noch einmal.

## Suchen {#searching}

Tippe oben in das Suchfeld. Jedes Wort muss mit dem Anfang eines Worts übereinstimmen, unter dem das Bild bekannt ist:

- sein Dateiname und seine Endung (`IMG_2041`, `cr3`),
- seine Art (`raw`, `video`, `photo`),
- die Ordnerwörter unterhalb des Ordners, den du hinzugefügt hast (`holiday 2019`),
- das Aufnahmedatum (`2023`, `march`, `mar`, `2023-03`, `2023-03-15`) oder `undated`,
- das Format, die Kamera und das Objektiv (`heic`, `canon`, `r5`, `24-105`),
- die Bildbeschreibung und die Schlagwörter, die du oder eine andere App ihm gegeben hat (siehe [Details eines Bilds bearbeiten](./editing.md)).

So findet `march 2023 canon` die Bilder, die im März 2023 mit einer Canon-Kamera aufgenommen wurden, und `birthday` findet die, deren Bildbeschreibung oder Schlagwörter das sagen.

Ohne [intelligente Suche](#smart-search) schaut die App nicht auf das, was auf einem Bild zu sehen ist: Ohne Server findet `dog` nur Bilder, bei denen ein Wort in Dateiname, Ordner, Bildbeschreibung oder Schlagwörtern mit *dog* beginnt. Monatsnamen sind auf Englisch.

Ist ein Server verbunden, läuft zusätzlich die Suche des Servers. Sie findet Personen, Dinge, Orte und Bildbeschreibungen, die der Server kennt. **All** (Alle), **This computer** (Dieser Computer) und **LibrePhotos** wählen, welche Ergebnisse angezeigt werden.

<Since version="1.9.0" /> Ein Bild, das nur auf dem Server liegt, öffnet sich im Betrachter wie eines auf diesem Computer: siehe [Fotos, die nur auf dem Server liegen](./server.md#photos-only-on-the-server).

### Vorschläge, Filter und Sortierung {#search-filters}

<Since version="1.9.0" /> Die Suche funktioniert wie in der LibrePhotos-Web-App:

- **Vorschläge** öffnen sich beim Tippen unter dem Suchfeld. Ohne Server sind es die passenden Ordner, Orte, Dinge (mit [intelligenter Suche](#smart-search)), Dateinamen, Schlagwörter und Kameras; mit Server die **People** (Personen), **Places** (Orte), **Things** (Dinge) und **Albums** (Alben) des Servers und ein paar Beispielsuchen. **Search for "…"** (Suchen nach „…“) steht immer oben. Pfeiltasten und Enter wählen einen aus; Esc schließt die Liste, ein zweites Esc leert die Suche.
  - Ein Schlagwort oder ein Beispiel sucht nach seinen Wörtern. Ein Ordner setzt einen Filter **Folder** (Ordner): nur die Bilder in diesem Ordner, auf diesem Computer. Ein Dateiname öffnet dieses Bild. Eine Kamera setzt einen Filter **Camera** (Kamera), eine Person setzt **With Anna** (Mit Anna): nur Fotos mit dieser Person, vom Server.
  - Ein Ort, ein Ding oder ein Album zeigt seine Fotos, die auf diesem Computer zuerst, mit einem Chip unter dem Titel, der es wieder schließt.
- **Filter** grenzt die Ergebnisse ein nach **Camera** (Kamera), **Rating** (Bewertung: **Favorites only**, nur Favoriten, oder ab einer Anzahl Sterne), **Taken** (Aufgenommen: **This year**, dieses Jahr, **Last year**, letztes Jahr, **Last 12 months**, letzte 12 Monate, oder **On or after**, am oder nach, und **On or before**, am oder vor) und **File** (Datei: **Photos**, Fotos, **Videos** oder **RAW**). Jeder aktive Filter steht als Chip unter dem Titel, mit einem Knopf, der ihn entfernt; **Clear all** (Alle entfernen) entfernt alle und behält die Wörter. Filter funktionieren auch ohne Wörter, zum Beispiel alle RAW-Dateien vom letzten Jahr. Sie gelten für die Bilder auf diesem Computer und, mit Server, für die Suche des Servers. **Camera** ist das Kameramodell, wie auf dem Server. **Taken** lässt Bilder ohne Datum weg. **Photos** und **Videos** richten sich nach der Hauptdatei; **RAW** findet auf diesem Computer die RAW-Dateien selbst und auf dem Server die Fotos, die eine RAW-Datei haben. Lehnt der Server einen Filter ab, zum Beispiel ein Startdatum nach dem Enddatum, sagt die Seite warum und bietet **Clear filters** (Filter entfernen) an.
- <Since version="1.9.0" /> Das Panel **Filter** hat die Abschnitte der Web-App, in ihrer Reihenfolge: **People** (Personen; mit Server **Add a person**, Person hinzufügen: Fotos mit allen zusammen), **Camera** (Kamera: **Maker**, Hersteller, **Camera** und **Lens**, Objektiv, mit den Werten deiner Bilder auf diesem Computer und auf dem Server, die häufigsten zuerst), **Exposure** (Belichtung: **ISO**, **Aperture**, Blende, **Focal length**, Brennweite, **35 mm equivalent**, Kleinbild-Äquivalent, und **Shutter speed**, Belichtungszeit, jeweils mit **Min** und **Max**, manche mit Bereichen zum Anklicken wie **400 to 1,600** oder **1/500 s or faster**), **Rating**, **Taken**, **Location** (Ort: **Has location**, mit Ort, oder **No location**, ohne Ort) und **File** (mit **File extension**, Dateiendung, zum Beispiel `cr3`). Ein Bereich schließt beide Enden ein; gib die Blende als Blendenzahl ein (`2.8`) und die Belichtungszeit als Zeit (`1/250` oder `2 s`). Jeder Filter bedeutet auf diesem Computer dasselbe wie auf dem Server: **Maker**, **Camera** und **Lens** passen auf den ganzen Wert, Groß- und Kleinschreibung egal; ein Bild ohne den Wert, zum Beispiel ohne ISO, passt nie zu einem Bereich; **Has location** braucht beide Koordinaten, und eine Position von genau 0, 0 zählt als keine; **File extension** ist das Ende des Dateinamens. Den Ort eines Videos liest dieser Computer aus seiner MP4- oder MOV-Datei, wie der Server. Aus Videos liest dieser Computer keine Kamera- und Belichtungswerte, diese Filter finden Videos also nur auf dem Server. Nach dem Update liest die App die Kameradaten der Bilder, die schon in der Bibliothek sind, und den Ort von Videos ohne Ort noch einmal, ohne sie neu zu hashen oder hochzuladen; bis dahin finden die Belichtungsfilter sie nur auf dem Server.
- <Since version="1.9.0" /> Mit Server erscheinen die Personen, Orte und Dinge, deren Namen zu deinen Wörtern passen, als Chips über den Ergebnissen (*beach* zeigt das Ding **Beach**). Ein Klick auf eine Person zeigt nur Fotos mit ihr, ein Klick auf einen Ort oder ein Ding seine Fotos.
- **Sort** (Sortierung) zeigt die **Best match** (beste Übereinstimmung) zuerst, die Voreinstellung, wenn du Wörter getippt hast, oder **Newest first** (neueste zuerst) oder **Oldest first** (älteste zuerst). Nach bester Übereinstimmung sortiert, sind die Ergebnisse nicht nach Tagen gruppiert.
- **Explore** (Entdecken): Klicke in das leere Suchfeld und wähle **Explore**. Ist ein Server verbunden, zeigt es die Personen, Orte und Dinge, die der Server in deiner Bibliothek gefunden hat; ein Klick zeigt ihre Fotos. <Since version="1.9.0" /> Ohne Server zeigt es die [Orte](#places) der Bilder auf diesem Computer und mit [intelligenter Suche](#smart-search) ihre Dinge.

### Intelligente Suche {#smart-search}

<Since version="1.9.0" /> Schalte **Smart search** (intelligente Suche) in den [Einstellungen](./settings.md#smart-search) ein, um Bilder nach ihrem Inhalt zu finden, ohne Server: `dog on a beach` findet solche Bilder, auch wenn kein Wort in Name, Ordner oder Schlagwörtern davon spricht. Sie nutzt dasselbe Modell wie ein LibrePhotos-Server (OpenCLIP ViT-B/32) und findet daher, was der Server findet. Suchwörter funktionieren am besten auf Englisch.

- Nach dem Download schaut sich die App jedes Bild der Bibliothek einmal an, die neuesten zuerst, aus seiner Datei auf deinem Computer, unter Windows auch ein Einzelbild jedes Videos. Die Fußzeile der Bibliothek zeigt dabei **Looking at … photos…** (sieht sich … Fotos an); ein geändertes Bild wird erneut angesehen. Ausgeblendete und gelöschte Bilder werden übersprungen, und Bilder auf einem nicht verbundenen Laufwerk warten, bis es wieder da ist. Auf einem Windows-Laptop im Akkubetrieb arbeitet sie langsamer.
- Eine Suche zeigt die Bilder, deren Wörter passen, und die Bilder, die wie deine Wörter aussehen, in einer Liste, die besten Treffer zuerst (**Best match**), wie auf dem Server: Beide Listen werden nach ihren Rängen zusammengeführt, und ein Bild, das den Wörtern zu wenig ähnelt, fällt weg. **Newest first** und **Oldest first** sortieren dieselben Bilder nach Datum.
- **Things** (Dinge): Die App benennt die Gegenstände und Szenen, die sie in jedem Bild sieht (*beach*, *dog*, *receipt*), mit der Liste der Dinge des Servers und seinen Regeln. Sie erscheinen im [Infobereich](./viewer.md#the-info-panel), unter **Explore** und **Albums**, in den Vorschlägen beim Tippen und als Suchwort. Ein Klick auf ein Ding zeigt seine Bilder. Die Namen der Dinge sind auf Englisch.
- **Similar photos** (ähnliche Fotos): Der Infobereich eines Bilds der Bibliothek zeigt die Bilder, die ihm am meisten ähneln, mit der Schwelle des Servers.

Ist ein Server verbunden, zeigen **Explore** und **Albums** seine Personen, Orte und Dinge, und ein Bild auf dem Server zeigt die ähnlichen Fotos des Servers.

### Orte {#places}

<Since version="1.9.0" /> Die App benennt den Ort jedes Bilds mit Position, auf deinem Computer und ohne Server: den nächsten Ort im Umkreis von 50 km, wie es ein LibrePhotos-Server standardmäßig tut (siehe [Standort](./viewer.md#location)). Nach einem Update oder wenn du einen Ordner hinzufügst, zeigt die Fußzeile der Bibliothek **Naming places…** (Orte werden benannt), während sie die Bilder durchgeht; ein Bild, dem du einen anderen Standort gibst, wird neu benannt. Bringt ein Update eine neuere Liste der Orte, benennt die App alle Bilder neu und zeigt bis dahin die älteren Namen. Können die Namen nicht nachgeschlagen werden, zeigt die Fußzeile **Place names could not be looked up** (Ortsnamen konnten nicht ermittelt werden). Wie auf dem Server sind die Ländernamen englisch, und Orte und Regionen behalten ihre GeoNames-Namen (*Zürich*, *Île-de-France*); die Suche findet sie mit oder ohne Akzente (*zurich*).

- **Die Suche** findet Bilder nach ihrem Ort, Bezirk, ihrer Region oder ihrem Land (*zermatt*, *valais*), und die Vorschläge zeigen die passenden Orte und Länder unter **Places** (Orte). Ein Klick fügt einen Orts-Chip hinzu: nur die Bilder, die dort aufgenommen wurden.
- **Explore** zeigt ohne Server **Places**: deine Länder mit einem Titelbild und der Zahl ihrer Fotos. Ein Klick auf ein Land zeigt seine Orte, ein Klick auf einen Ort seine Fotos; **All photos** (alle Fotos) zeigt das ganze Land. Zwei gleichnamige Orte eines Landes zeigen ihre Region (*Paris, Texas*).

### Die Karte {#map}

<Since version="1.9.0" /> **Places** (Orte) in der Seitenleiste zeigt, wo deine Bilder aufgenommen wurden, ohne Server: eine Karte aller Bilder auf diesem Computer mit Position und darunter deine Länder und Orte, wie die Seite Orte der Web-App.

- Die Karte zeigt deine Fotos als Kreise, die sie zählen; nahe beieinander liegende werden zu einem Kreis. Ein Klick auf einen Kreis zoomt hinein, bis er sich teilt; mit dem Mausrad zoomst du, durch Ziehen verschiebst du die Karte. Die Zielscheibe zeigt wieder alle Fotos. Ein Stapel, oder ein Bild mit seiner RAW-Datei, zählt einmal, so wie er unter **Photos** eine Kachel ist.
- Ein Klick auf einen einzelnen Punkt, oder auf einen Kreis, wenn die Karte nicht weiter hineinzoomen kann, öffnet eine Karte mit den Fotos von dort: Ein Klick auf ein Foto oder **Open N photos** (N Fotos öffnen) blättert sie im Betrachter durch, **Show in grid** (im Raster zeigen) zeigt sie als Suchergebnis.
- **Photos in this area** (Fotos in diesem Gebiet) zeigt die Fotos im sichtbaren Kartenausschnitt als Suchergebnis, mit einem Chip **In this area** (in diesem Gebiet). Das lässt sich mit Wörtern und den anderen Filtern kombinieren: Füge unter **Filters** ein Datum oder eine Kamera hinzu oder tippe ein Wort, um es einzugrenzen. Schließt du den Chip, sucht die Suche wieder überall.
- Die Länder und Orte unter der Karte zählen nur die Fotos im Kartenausschnitt.

Die Kartenbilder kommen von OpenStreetMap aus dem Internet, deshalb ist die Karte aus, bis du sie einschaltest. Ist sie aus, zeigt **Places** deine Länder und Orte und **Show map tiles** (Kartenkacheln zeigen), das in den [Einstellungen](./settings.md#maps) **Show a map from OpenStreetMap** einschaltet (siehe [Datenschutz](./privacy.md#when-you-turn-on-the-map)).
