---
title: "Einstellungen"
description: "Die Einstellungen der Desktop-App: hell oder dunkel, die Sprache, die Zeit pro Foto in der Diashow, wo Änderungen gespeichert werden (XMP-Sidecar-Datei, die Datei oder nur die App), die OpenStreetMap-Karte und Änderungen, die auf den Server warten."
sidebar_position: 5
---

Öffne **Settings** (Einstellungen) in der Seitenleiste der Bibliothek. Die Einstellungen werden auf diesem Computer gespeichert.

## Aussehen {#look}

<Since version="1.9.0" />

- **Light or dark** (hell oder dunkel): **Light** (hell), **Dark** (dunkel) oder **Like the device** (wie das Gerät), die Voreinstellung, die dem hellen oder dunklen Modus des Systems folgt und mit ihm wechselt. Die Bibliothek, die Einstellungen und Dialoge folgen der Wahl, ebenso die Titelleiste des Fensters. Der Betrachter bleibt dunkel, wie der der Web-App.
- **Time per photo in a slideshow** (Zeit pro Foto in einer Diashow): 3, 5, 10, 15 oder 30 Sekunden (anfangs 5). Die [Diashow](./viewer.md#slideshow) kann sie auch während des Abspielens ändern.

![Die Bibliothek im hellen Farbschema](/img/shots/desktop/library-light.webp)

## Sprache {#language}

<Since version="1.9.0" />

**Language** (Sprache auswählen) in der Karte **Look** (Aussehen) legt die Sprache der App fest: **Like the device** (wie das Gerät), die Voreinstellung, **English**, **Deutsch** oder **Français**. Like the device nimmt die erste von Deutsch, Englisch und Französisch in den Sprachen des Systems und Englisch, wenn keine davon dabei ist. Ändert sich die Sprache dort, folgt die App ohne Neustart. Jede andere Wahl hält die App in dieser Sprache. Datumsangaben und Zahlen folgen der Sprache so, wie deine Region sie schreibt: Deutsch zeigt `1.234` und `24. Dezember 2024`, Französisch `1 234` und `24 décembre 2024`, Schweizer Deutsch und kanadisches Französisch ihre eigenen Zahlen und Datumsangaben und Englisch mit britischen Einstellungen `24 December 2024`. Weicht Like the device auf Englisch aus, weil Windows oder macOS keine dieser Sprachen nutzt, bleiben die Wörter englisch, und Datumsangaben und Zahlen nutzen Reihenfolge und Trennzeichen deiner Region, in Italien etwa `24/12/2024` und `1.234,5`.

Die Seite, die sich nach der [Anmeldung mit Single Sign-On](./server.md#signing-in) im Browser öffnet, und die Meldungen der App folgen ebenfalls der Sprache; einige technische Fehlerdetails bleiben auf Englisch. Die meisten Werte, die der Infobereich aus der Datei eines Bildes liest, etwa der Weißabgleich oder das Belichtungsprogramm, erscheinen auf Englisch, und die Namen der Dinge, die LibrePhotos auf einem Bild findet, kommen vom Server in dessen Sprache.

Die Beschriftungen in dieser Anleitung nennen die englischen Namen der App mit der deutschen Übersetzung in Klammern; mit **Deutsch** zeigt die App die deutschen Namen.

## Wo Änderungen gespeichert werden {#where-edits-are-saved}

Wo Favoriten, Bewertungen, Bildbeschreibungen, Schlagwörter und Datumsangaben gespeichert werden, die du im Betrachter änderst:

- **Next to the photo (XMP sidecar)** (neben dem Foto, in einer XMP-Sidecar-Datei), die Voreinstellung: in einer kleinen `.xmp`-Datei neben dem Bild. Das Bild wird nie geändert. LibrePhotos, digiKam und darktable lesen dieselbe Datei, und eine Lightroom-Sidecar-Datei (`IMG_1234.xmp`), die schon da ist, wird aktualisiert.
- **Into the photo file** (in die Foto-Datei): im Bild selbst, ohne es erneut zu komprimieren. Nur JPEG-Dateien lassen sich so ändern. Bei anderen Formaten wird das Speichern abgelehnt. Eine Sidecar-Datei, die das Bild schon hat, wird auch aktualisiert, weil Apps zuerst die Sidecar-Datei lesen. Eine geänderte Datei ist für eine Sicherung eine neue Datei: Eine gesicherte Bibliothek lädt sie noch einmal hoch. Videos werden nie geändert: Ihre Änderungen kommen in eine Sidecar-Datei.
- **Only in this app** (nur in dieser App): nur in der Datenbank der App. Dateien und andere Apps sehen diese Änderungen nie.

Die Einzelheiten stehen unter [Wo Änderungen gespeichert werden](./editing.md#where-edits-are-saved).

## Fotos {#photos}

<Since version="1.9.0" /> **Show memories above the timeline** (Erinnerungen über der Zeitleiste anzeigen) zeigt die Reihe der [Erinnerungen](./library.md#memories) oben in **Photos**. Die Einstellung ist zuerst an. Die Ansicht **Memories** gibt es immer.

## Karten {#maps}

**Show a map from OpenStreetMap** (eine Karte von OpenStreetMap anzeigen) fügt dem Ort eines Bilds im Infobereich eine kleine Karte hinzu. <Since version="1.9.0" /> Sie zeigt auch die [Karte deiner Fotos](./library.md#map) unter **Places** (Orte). Sie ist zuerst aus: Die Karte wird von `tile.openstreetmap.org` geladen, und dieser Server erfährt dann ungefähr, wo deine Bilder aufgenommen wurden. Ist sie aus, zeigt der Bereich die Koordinaten und **Open in map** (in Karte öffnen). Das öffnet den Ort in deinem Browser.

## Intelligente Suche {#smart-search}

<Since version="1.9.0" /> **Smart search** (intelligente Suche) lässt dich [nach dem Inhalt von Bildern suchen](./library.md#smart-search), auf deinem Computer und ohne Server. Sie ist zuerst aus. Beim Einschalten lädt die App einmal etwa 600 MB herunter (der Schalter zeigt die Größe; unter Windows und Linux ist ONNX Runtime dabei), mit einem Balken, **Cancel** (Abbrechen) und nach einem Abbruch oder einer verlorenen Verbindung **Resume** (Fortsetzen), das dort weitermacht, wo es aufgehört hat. Ein abgebrochener Download bleibt angehalten, bis du **Resume** drückst, auch nach einem Neustart. Jede Datei wird vor der Nutzung mit ihrer Prüfsumme verglichen; danach arbeitet die intelligente Suche offline. Siehe [Datenschutz](./privacy.md#when-you-turn-on-smart-search).

Beim Ausschalten fragt die App, ob sie **Delete files** (die heruntergeladenen Dateien und das in deinen Bildern Gefundene löschen) oder **Keep files** (behalten, um sie ohne neuen Download wieder einzuschalten) soll. Unter Windows musst du die App eventuell neu starten, wenn du sie direkt nach **Delete files** wieder einschaltest; der Download beginnt danach von selbst. Die intelligente Suche braucht einen Windows-PC mit x64-Prozessor (mit dem Microsoft Visual C++ Redistributable, das die meisten PCs haben) einen Mac mit Apple-Chip oder einen Linux-PC mit x64-Prozessor; sonst ist der Schalter ausgegraut.

## Text in Bildern {#text-in-pictures}

<Since version="1.9.0" /> Mit **Text in pictures** (Text in Bildern) kannst du [Bilder nach den Wörtern darin finden](./library.md#text-in-pictures), [Text aus einem Bild kopieren](./viewer.md#select-text-in-a-photo) und deine Quittungen unter [**Documents**](./library.md#views) sehen (Briefe und Formulare brauchen meist auch die [intelligente Suche](#smart-search)). Der Text wird auf diesem Computer gelesen und bleibt hier. Die Funktion ist zuerst aus. Beim Einschalten lädt die App einmal etwa 31 MB herunter und unter Windows und Linux ONNX Runtime (etwa 7 MB mehr, unter Linux 13 MB), falls die intelligente Suche es nicht schon mitgebracht hat. Der Download, seine Prüfung, **Cancel**, **Resume** und das Ausschalten funktionieren wie bei der [intelligenten Suche](#smart-search), und sie läuft auf denselben Computern.

Die beiden Schalter sind unabhängig: Wenn du einen ausschaltest oder seine Dateien löschst, funktioniert der andere weiter. **Delete files** (Dateien löschen) löscht auch den in deinen Bildern gefundenen Text.

## Änderungen für den Server {#changes-for-the-server}

Wie viele deiner Änderungen darauf warten, an deinen LibrePhotos-Server gesendet zu werden, für Bilder, die dort liegen (siehe [Bilder auf deinem LibrePhotos-Server](./editing.md#pictures-on-your-librephotos-server)). **Everything is sent** (alles gesendet) steht dort, wenn keine warten. Änderungen, die der Server abgelehnt hat, bleiben hier. **Try again** (erneut versuchen) sendet sie noch einmal.

<Since version="1.8.0" /> Eine Änderung, an der der Server immer wieder scheitert (acht Serverfehler hintereinander), und Änderungen aus der Zeit vor dem Update auf 1.8.0, die die App dem Konto, bei dem du angemeldet bist, nicht zuordnen kann, werden als nicht gesendet aufgelistet. Die App sendet Letztere nie. **Discard** (verwerfen) entfernt jede Änderung, die nicht mehr gesendet wird. Wenn du offline bist oder der Server ausgefallen oder überlastet ist, zählt das nie zu diesen Fehlern: Diese Änderungen warten weiter und werden immer seltener erneut versucht, mindestens alle 16 Minuten.

## Über die App und Lizenzen {#about-and-licences}

<Since version="1.7.0" />

Die letzte Karte, **About LibrePhotos Viewer** (über LibrePhotos Viewer), zeigt die Version der App und verweist auf ihren **Source code** (Quellcode) und auf ihre [Datenschutzerklärung](./privacy.md).

![Die Karte „About LibrePhotos Viewer“ am Ende der Einstellungen: die Version, die MIT-Lizenz, die Hinweise zu Adobe DNG und Independent JPEG Group und die Knöpfe „Open-source licences“, „Source code“ und „Privacy policy“](/img/shots/desktop/about-card.webp)

**Open-source licences** (Open-Source-Lizenzen) listet jeden Open-Source-Bestandteil auf, aus dem die App gebaut ist, jeweils mit seinem Lizenztext. Dieselbe Liste ist die Datei `THIRD-PARTY-NOTICES.txt` im Installationsordner der App (auf einem Mac in der App: Klicke sie in „Programme“ mit der rechten Maustaste an und wähle **Paketinhalt zeigen**, dann `Contents/Resources`; unter Linux `/usr/share/doc/librephotos-viewer/copyright` oder bei Fedora und openSUSE in `/usr/lib/librephotos-viewer`).

![Der Dialog „Open-source licences“ mit den Bestandteilen, ihren Lizenzen und dem Ort ihres Quellcodes](/img/shots/desktop/open-source-licences.webp)
