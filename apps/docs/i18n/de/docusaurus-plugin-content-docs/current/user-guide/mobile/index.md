---
title: "Handy-Apps"
description: "Welche Apps hat LibrePhotos?"
sidebar_position: 25
---

## UhuruPhotos {#uhuruphotos}

[UhuruPhotos](https://uhuru.photos/) ist ein nativer Android-Client für LibrePhotos, geschrieben mit den neuesten Android-Techniken. Er ist die Handy-App für LibrePhotos mit den meisten Funktionen.

Er soll ein vollwertiger Ersatz für ein Fotoalbum werden, mit Funktionen wie Offline-Unterstützung, Sicherung und Synchronisierung usw.

:::tip Uploads bleiben „Queued“ (in der Warteschlange)
UhuruPhotos lädt nur hoch, auch die Fotos, die du selbst auswählst, solange **Cloud backup & sync** (Sicherung und Synchronisierung in der Cloud) in seinem Kontomenü an ist und es jede Berechtigung hat, nach der es fragt (voller Zugriff auf Fotos, nicht nur auf ausgewählte Fotos). Prüfe auch seine Anforderungen an Netzwerk und Ladezustand für die Synchronisierung. Bei eingeschalteter Synchronisierung lädt es außerdem jedes Foto seines Feeds hoch, das noch nicht auf dem Server ist. Das Hochladen muss auch auf dem Server erlaubt sein (**Uploads erlauben** in den Einstellungen der Administration), und dein Benutzer braucht ein Scan-Verzeichnis.
:::

Die App ist zurzeit in einer [offenen Beta im Google Play Store](https://play.google.com/apps/testing/com.savvasdalkitsis.uhuruphotos). Du kannst [den Autor](https://github.com/savvasdalkitsis/) auf [Gitter](https://app.gitter.im/#/room/#uhuruphotos:gitter.im) oder [Discord](https://discord.gg/xwRvtSDGWb) für Informationen kontaktieren.

## LibrePhotos Mobile {#librephotos-mobile}

[LibrePhotos Mobile](./librephotos-mobile.md) ist die offizielle App: eine Offline-first-App für **Android und iOS**, die eine lokale Kopie deiner Bibliothek zum Ansehen ohne Verbindung behält und deine Kamerarolle auf deinen Server sichern kann.

*Noch nicht veröffentlicht: LibrePhotos Mobile ist noch nicht im Google Play Store, im App Store, bei F-Droid oder in TestFlight. Du kannst sie ausprobieren, indem du sie aus dem Quellcode ausführst.* Siehe die [Anleitung zu LibrePhotos Mobile](./librephotos-mobile.md) für das Ausprobieren, die erste Anmeldung, den Offline-Modus, die Sicherung und die Synchronisierung.

Sie soll die ursprüngliche React-Native-App ersetzen. Die `.apk`-Builds dieser App auf der [Seite der Veröffentlichungen](https://github.com/LibrePhotos/librephotos-mobile/releases) werden nicht mehr aktualisiert.
