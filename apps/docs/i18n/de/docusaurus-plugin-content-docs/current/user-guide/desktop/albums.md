---
title: "Alben"
description: "In der Desktop-App ohne Server Alben aus den Fotos auf deinem Computer anlegen, sie nach Ereignissen gruppiert sehen und die Alben, Ereignisse, Personen, Orte und Dinge deines LibrePhotos-Servers ansehen."
sidebar_position: 4.5
---

<Since version="1.9.0" /> **Albums** (Alben) in der Seitenleiste enthält die Alben, die du auf diesem Computer anlegst. Sie brauchen weder Server noch Netzwerk: Die App speichert sie in ihrer eigenen Datenbank, nie in deinen Bilddateien, und ein Foto kann in beliebig vielen davon sein, aus jedem Ordner deiner [Bibliothek](./library.md).

![Ein Album auf diesem Computer: seine Fotos nach Tagen, mit Select, Slideshow und dem Menü ⋮ des Albums](/img/shots/desktop/local-album.webp)

## Alben auf diesem Computer {#albums-on-this-computer}

- **New album** (Neues Album) oben auf der Seite **Albums** benennt ein leeres Album und öffnet es.
- **Add to album** (Zum Album hinzufügen): Wähle Fotos in der Bibliothek aus (**Select**, dann klicken oder mit Umschalt klicken) und klicke in der Auswahlleiste auf **+**; oder wähle im Betrachter **Add to album** im Menü **⋮** oder im Infobereich (**i**). Wähle ein Album, oder gib einen Titel ein und wähle **New album "…"**, um eines mit den Fotos anzulegen. Ein Foto, das schon im Album ist, kommt nicht doppelt hinein.
- Ein Album zeigt seine Fotos nach Tagen, das neueste zuerst. Ein Klick öffnet eines im Betrachter: Die Pfeiltasten, der Filmstreifen und **Slideshow** (Diashow) gehen durch das Album. **Slideshow** oben im Album startet eine Diashow ab seinem ersten Foto.
- **Select** auf der Seite des Albums, dann **Remove photos** (Fotos entfernen, die Minus-Schaltfläche, auch im **⋮** der Auswahlleiste) nimmt Fotos aus dem Album. Ihre Dateien bleiben, wo sie sind.
- Das Menü **⋮** des Albums: **Rename** (Umbenennen), **Set as cover…** (Als Cover festlegen: eines seiner Fotos, oder **Automatic**, sein neuestes Foto) und **Delete album** (Album löschen). Ein gelöschtes Album lässt seine Fotos in deiner Bibliothek. Ist genau ein Foto ausgewählt, macht **Set album cover** im **⋮** der Auswahlleiste es zum Cover.
- Der Infobereich zeigt die Alben, in denen ein Foto ist; das **×** neben einem Album nimmt das Foto heraus.

Zwei Alben können nicht denselben Titel haben, auch nicht in anderer Groß- und Kleinschreibung.

Die App erkennt ein Foto in einem Album an Größe und Änderungszeit seiner Datei, daher:

- Ein Foto, das du umbenennst oder in einen anderen Ordner der Bibliothek verschiebst, bleibt in seinen Alben, auch wenn die App dabei geschlossen war.
- Ein Foto, dessen Datei gelöscht wird oder dessen Ordner du aus der Bibliothek entfernst, wird in seinen Alben nicht mehr gezeigt. Es erscheint wieder, wenn dieselbe Datei zurückkommt: aus dem Papierkorb wiederhergestellt oder ihr Ordner wieder zur Bibliothek hinzugefügt.
- Eine andere Datei, die unter dem Namen eines gelöschten Fotos gespeichert wird, kommt nicht in seine Alben. Eine Datei, die du an Ort und Stelle änderst, etwa wenn ein Detail in sie gespeichert wird, bleibt dasselbe Foto.
- Muss die App ihre Datenbank nach einem Update neu aufbauen, bleiben deine Alben, und ihre Fotos kommen zurück, während die App deine Ordner neu liest, außer Fotos, deren Datei sich geändert hat, während die App geschlossen war.
- Ein Foto aus einem Album zu entfernen, entfernt auch eine exakte Kopie davon im selben Album.

Fotos, die von außerhalb der Bibliothek geöffnet wurden (Doppelklick im Explorer oder Finder), lassen sich hinzufügen, sobald ihr Ordner [in der Bibliothek](./library.md) ist.

## Ereignisse auf diesem Computer {#events-on-this-computer}

<Since version="1.9.0" /> **Events** (Ereignisse) auf der Seite **Albums** gruppiert die Fotos deiner Bibliothek danach, wann sie aufgenommen wurden, so wie LibrePhotos es auf dem Server tut, ohne Server und ohne Netzwerk:

![Die Seite Albums ohne Server: Events, jedes mit seinem ersten Foto, Titel, Datum und der Zahl seiner Fotos](/img/shots/desktop/local-events.webp)

- Fotos, die weniger als 36 Stunden nach dem vorigen aufgenommen wurden, gehören zum selben Ereignis; eine längere Pause beginnt ein neues. Ein Ereignis hat mindestens zwei Fotos. Fotos ohne Aufnahmedatum gehören zu keinem Ereignis.
- Ein Ereignis heißt nach der Zeit, zu der es war, und nach den ein oder zwei Orten, in denen die meisten seiner Fotos [aufgenommen wurden](./library.md), etwa **Samstagmorgen in Lissabon**, **Wochenende in Zermatt** oder **4 Tage in Rom und Florenz**, in der Sprache der App.
- Seine Karte zeigt sein erstes Foto, sein Datum und wie viele Fotos es hat. Ein Klick zeigt seine Fotos nach Tagen, das älteste zuerst; ein Klick auf ein Foto öffnet es im Betrachter, wo die Pfeiltasten, der Filmstreifen und **Slideshow** durch das Ereignis gehen. **Select** funktioniert wie in der Bibliothek.
- [Ausgeblendete Fotos und Fotos im Papierkorb](./library.md#hidden-archived-trash) bestimmen weiter mit, wo ein Ereignis anfängt und endet, wie auf dem Server, aber seine Karte, seine Anzahl und seine Fotos lassen sie aus, und ein Ereignis nur aus solchen Fotos wird nicht gezeigt. Archivierte Fotos bleiben in ihrem Ereignis.
- Eine [Serienaufnahme oder ein RAW+JPEG-Paar](./library.md#duplicates-and-stacks) zählt einmal, wie in der Zeitleiste: Das Ereignis zeigt das oberste Foto des Stapels.

Die App hält die Ereignisse selbst aktuell: wenn sie neue Fotos liest, wenn du Datum oder Ort eines Fotos änderst und wenn eine Datei oder ein Ordner die Bibliothek verlässt. Die Statuszeile unter der Seitenleiste zeigt währenddessen **Grouping events…** (Ereignisse werden gruppiert). Ein Foto, dessen Datum du änderst, wandert in das Ereignis seines neuen Datums.

Ist die App bei deinem Server angemeldet, heißen diese Ereignisse **Events on this computer** (Ereignisse auf diesem Computer), neben den **Events** des Servers weiter unten.

## Dinge auf diesem Computer {#things-on-this-computer}

<Since version="1.9.0" /> Mit eingeschalteter [intelligenter Suche](./library.md#smart-search) und ohne verbundenen Server zeigt **Albums** auch die **Things** (Dinge), die in deinen Bildern gefunden wurden; ein Klick zeigt ihre Bilder.

## Alben von deinem Server {#albums-from-your-server}

Solange die App [bei deinem LibrePhotos-Server angemeldet](./server.md#signing-in) ist, zeigt die Seite **Albums** außerdem, wonach der Server deine Fotos sortiert hat, wie die Seite **Albums** der Web-App. Deine Alben auf diesem Computer kommen dann zuerst, als **My albums on this computer** (Meine Alben auf diesem Computer), dann deine Ereignisse als **Events on this computer**, danach die Reihen des Servers. **Add to album** fragt, wo das Album ist: **This computer** (Dieser Computer) oder **LibrePhotos**. Beim Hinzufügen zu einem Album auf dem Server kommen die Fotos hinein, die der Server hat, und die App sagt, wie viele sie ausgelassen hat.

![Die Seite Albums der Desktop-App: Reihen von Albumcovern unter My albums, Porträts unter People, darunter Events](/img/shots/desktop/albums-hub.webp)

### Die Alben des Servers {#the-albums-page}

Die Seite hat eine Reihe für jede Art von Album, mit ihren Covern und ihrer Anzahl:

- **My albums** (Meine Alben): die Alben, die du angelegt hast.
- **People** (Personen): alle, die LibrePhotos erkannt hat und denen du einen Namen gegeben hast, mit ihrem Gesicht.
- **Events** (Ereignisse): die Alben, die LibrePhotos aus Fotos macht, die zeitlich und räumlich nah beieinander aufgenommen wurden.
- **Places** (Orte): deine Fotos nach dem Ort, an dem sie aufgenommen wurden.
- **Things** (Dinge): deine Fotos nach den Gegenständen und Szenen, die LibrePhotos darin gefunden hat.

Ein Klick auf den Titel einer Reihe (**View all**, Alle anzeigen) zeigt alle, ein Klick auf ein Cover seine Fotos.

### Die Fotos eines Albums {#an-albums-photos}

Ein Album, eine Person, ein Ort oder ein Ding zeigt seine Fotos nach Tagen, wie die Bibliothek. Ein Klick öffnet ein Foto im Betrachter: Die Pfeiltasten und der Filmstreifen gehen durch das Album, und der Betrachter arbeitet wie bei jedem [Foto, das nur auf dem Server liegt](./server.md#photos-only-on-the-server). Eine Person mit vielen Fotos zeigt sie, während sie ankommen; die Zahl unter dem Namen sagt, wie viele noch kommen.

**Open in the web app** (In der Web-App öffnen) öffnet dieselbe Seite in deinem Browser. Die Alben des Servers umbenennen, teilen und löschen, Personen benennen und zusammenführen und die Karte der Orte gibt es dort; die Desktop-App zeigt sie nur. Im Betrachter öffnet **Open in the web app** im Menü **⋮** das Foto dort.

### Wenn der Server nicht erreichbar ist {#when-the-server-cant-be-reached}

Eine Reihe oder Seite, auf die der Server nicht geantwortet hat, zeigt **Could not load this** (Konnte nicht geladen werden) mit **Retry** (Erneut versuchen). Seiten, die du schon einmal geöffnet hattest, zeigen ihren letzten Stand, während die App erneut fragt. Ein gelöschtes Album oder eine Person, die mit jemand anderem zusammengeführt wurde, sagt das und bietet stattdessen die Liste an.

Nach dem Abmelden sind die Reihen des Servers ausgeblendet, und nach der Anmeldung mit einem anderen Konto leer, bis dessen Alben gelesen sind, damit die Alben eines Kontos nie unter einem anderen erscheinen. Deine Alben auf diesem Computer bleiben.
