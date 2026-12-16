---
title: "Datenschutzerklärung"
description: "Was die Desktop-App LibrePhotos Viewer speichert, was sie sendet und an wen: keine Telemetrie, keine Analysen, kein Konto. Bilder gehen nur an den LibrePhotos-Server, den du wählst."
sidebar_position: 6
---

Diese Erklärung gilt für den LibrePhotos Viewer, die [Desktop-App](./index.md), in jeder Form, in der sie verteilt wird: den Windows-Installer, das Mac-Disk-Image und die Linux-Pakete von GitHub, das Paket aus dem Microsoft Store und die App aus dem Mac App Store. Zuletzt aktualisiert am 14. Dezember 2026.

## Kurz gesagt {#in-short}

- Die App hat keine Telemetrie, keine Analysen, keine Werbung und kein Konto bei uns.
- Deine Bilder, deine Bibliothek und deine Änderungen bleiben auf deinem Computer.
- Die App verbindet sich nur für Dinge mit dem Internet, die du selbst einschaltest: einen LibrePhotos-Server, an dem du dich anmeldest, die OpenStreetMap-Karte und die einmaligen Downloads der intelligenten Suche und von Text in Bildern.
- Das LibrePhotos-Projekt erhält keine Daten von der App.

## Was auf deinem Computer bleibt {#what-stays-on-your-computer}

- **Deine Bilder** werden dort gelesen, wo sie liegen. Die App verschiebt sie nie an einen anderen Ort, außer du bittest sie darum, zum Beispiel indem du ein Bild löschst. Das verschiebt es in den Papierkorb.
- **Die Bibliothek**, die Liste deiner Bibliotheksordner mit dem, was die App über jedes Bild gelernt hat (Datumsangaben, Größen, Metadaten, Vorschaubilder), ist eine Datenbank im Datenordner der App.
- **Deine Änderungen** (Favoriten, Bewertungen, Bildbeschreibungen, Schlagwörter, Datumsangaben, Standorte) werden dort gespeichert, wo du es in den [Einstellungen](./settings.md#where-edits-are-saved) wählst: in XMP-Sidecar-Dateien neben den Bildern, in JPEG-Dateien oder nur in der Datenbank der App.
- <Since version="1.9.0" /> **Bearbeitungen** aus dem [Foto-Editor](./photo-editor.md) werden in der Datenbank der App auf diesem Computer gespeichert und nirgendwohin gesendet. Bearbeitete Bilder, die sie gezeigt hat, behält die App in ihrem Bildzwischenspeicher.
- **Einstellungen** werden im Datenordner der App gespeichert.
- **Ortsnamen** werden auf deinem Computer nachgeschlagen, in einer Liste von Orten, die mit der App kommt ([GeoNames](https://www.geonames.org) mit Stand vom 12. Dezember 2026, lizenziert unter [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Das Benennen des Orts eines Bilds sendet nichts irgendwohin.
- <Since version="1.9.0" /> **Die intelligente Suche** schaut sich deine Bilder auf deinem Computer an, wenn du sie einschaltest. Was sie findet (eine Liste von Zahlen pro Bild und seine [Dinge](./library.md#smart-search)), steht in der Datenbank der App, nie in deinen Dateien. Kein Bild, kein Suchwort und kein Ergebnis verlässt deinen Computer.
- <Since version="1.9.0" /> **Text in Bildern** liest den Text in deinen Bildern auf deinem Computer, wenn du es einschaltest. Der Text und welche Bilder [Dokumente](./library.md#views) sind, steht in der Datenbank der App, nie in deinen Dateien. Er wird nirgendwohin gesendet, auch nicht an deinen LibrePhotos-Server.

Wenn du das Microsoft-Store-Paket deinstallierst, wird sein Datenordner gelöscht. Wenn du die Installer-Version deinstallierst, bleibt er erhalten. Sidecar-Dateien und geänderte Bilder bleiben in beiden Fällen neben deinen Bildern.

## Wenn du einen LibrePhotos-Server verbindest {#when-you-connect-a-librephotos-server}

Das Anmelden an einem [LibrePhotos-Server](./server.md) ist freiwillig. Ein LibrePhotos-Server ist Software, die du oder jemand, dem du vertraust, betreibt. Das LibrePhotos-Projekt betreibt keine Server für dich.

- **Anmeldung:** Dein Benutzername und dein Passwort werden nur an die Serveradresse gesendet, die du eingibst. Die App speichert das Anmelde-Token in der Windows-Anmeldeinformationsverwaltung (auf einem Mac im Schlüsselbund „Anmeldung“, unter Linux im Schlüsselbund deines Desktops). **Sign out** (Abmelden) löscht es.
- **Sicherung und Uploads:** Bilder und Videos, die du sichern oder hochladen möchtest, werden an diesen Server gesendet. Damit Dateien übersprungen werden, die der Server schon hat, sendet die App ihm eine Prüfsumme jeder Datei.
- **Änderungen:** Änderungen an Bildern, die auch auf dem Server liegen, werden an ihn gesendet.
- **Serverinformationen:** Die App lädt Personen, Alben, Orte und Suchergebnisse für deine Bilder von diesem Server.

Was der Server mit diesen Daten macht, liegt bei dem, der ihn betreibt. Bei einem Server, den du selbst betreibst, bist das du.

## Wenn du die Karte einschaltest {#when-you-turn-on-the-map}

Die Karte im Infobereich ist aus, bis du in den [Einstellungen](./settings.md#maps) **Show a map from OpenStreetMap** (eine Karte von OpenStreetMap anzeigen) einschaltest. Ist sie an, lädt die App Kartenkacheln von `tile.openstreetmap.org`. Die OpenStreetMap Foundation sieht dann deine IP-Adresse und aus den angefragten Kacheln ungefähr, wo die Bilder aufgenommen wurden, die du ansiehst. Ihre [Datenschutzerklärung](https://osmfoundation.org/wiki/Privacy_Policy) gilt.

<Since version="1.9.0" /> Derselbe Schalter zeigt die [Karte deiner Fotos](./library.md#map) unter **Places** (Orte); ihre Kacheln zeigen der OpenStreetMap Foundation ungefähr, wo deine Fotos aufgenommen wurden. Die App fragt die Kacheln selbst an, wie es die [Nutzungsrichtlinie für Kacheln](https://operations.osmfoundation.org/policies/tiles/) verlangt: Sie nennt sich (LibrePhotos-Viewer), lädt höchstens zwei Kacheln gleichzeitig und behält jede Kachel mindestens eine Woche auf deinem Computer (bis zu 256 MB, geleert mit **Clear thumbnail cache** im **⋮**-Menü des Betrachters), damit ein Ort, den du wieder ansiehst, nicht erneut angefragt wird. Kacheln eines Ausschnitts, den du schon verlassen hast, lädt sie nicht, eine Kachel, die älter als eine Woche ist, lädt sie nur neu, wenn sie sich geändert hat, und wenn openstreetmap.org die App bittet zu warten, wartet sie und zeigt die Kacheln, die sie schon hat.

Bei ausgeschalteter Karte öffnet **Open in map** (in Karte öffnen) den Ort nur dann in deinem Webbrowser, wenn du darauf klickst.

## Wenn du die intelligente Suche einschaltest {#when-you-turn-on-smart-search}

<Since version="1.9.0" /> Die [intelligente Suche](./settings.md#smart-search) ist aus, bis du sie in den Einstellungen einschaltest. Beim Einschalten lädt die App ihre Dateien einmal herunter: das Suchmodell von `huggingface.co` und unter Windows ONNX Runtime aus den Veröffentlichungen von Microsoft auf `github.com` (unter Linux aus dem Paket von Microsoft auf `nuget.org`). Diese Seiten sehen deine IP-Adresse und welche Dateien geladen werden; es gelten die [Datenschutzerklärung](https://huggingface.co/privacy) von Hugging Face und die [Datenschutzerklärung](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) von GitHub. Jede Datei wird vor der Nutzung mit einer Prüfsumme verglichen, die mit der App kommt.

Nach dem Download arbeitet die intelligente Suche ohne Internet. Sie sendet nie ein Bild, deine Suchwörter oder das, was sie gefunden hat. Ausschalten mit **Delete files** (Dateien löschen) löscht die heruntergeladenen Dateien und das in deinen Bildern Gefundene.

## Wenn du Text in Bildern einschaltest {#when-you-turn-on-text-in-pictures}

<Since version="1.9.0" /> [Text in Bildern](./settings.md#text-in-pictures) ist aus, bis du es in den Einstellungen einschaltest. Die App lädt seine Dateien einmal von denselben Stellen wie die der intelligenten Suche herunter (die Lesemodelle von `huggingface.co`, ONNX Runtime von `github.com`, unter Linux von `nuget.org`), mit denselben Prüfungen, und arbeitet danach ohne Internet. Ausschalten mit **Delete files** (Dateien löschen) löscht die heruntergeladenen Dateien und den gefundenen Text.

## Microsoft und Windows {#microsoft-and-windows}

Die App läuft in Microsoft Edge WebView2, einem Teil von Windows. Wenn du die App aus dem Microsoft Store installierst, kümmert sich Microsoft um den Download und die Updates. Microsoft kann nach seiner eigenen [Datenschutzerklärung](https://privacy.microsoft.com/privacystatement) und deinen Windows-Datenschutzeinstellungen Diagnosedaten erheben. Über das Partner Center gibt Microsoft App-Herausgebern zusammengefasste Statistiken, etwa Installationszahlen und Absturzberichte, die dich nicht erkennbar machen.

## Apple und macOS {#apple-and-macos}

Auf einem Mac läuft die App in WebKit, einem Teil von macOS. Wenn du die App aus dem Mac App Store installierst, kümmert sich Apple um den Download und die Updates. macOS hält die App in einer Sandbox, die sie nur die Bilder und Ordner lesen lässt, die du öffnest oder auswählst, und deinen Ordner „Bilder“. Apple kann nach seiner eigenen [Datenschutzrichtlinie](https://www.apple.com/legal/privacy/) und deinen macOS-Datenschutzeinstellungen Diagnosedaten erheben. Über App Store Connect gibt Apple App-Herausgebern zusammengefasste Statistiken, die dich nicht erkennbar machen, etwa Installationszahlen und Absturzberichte von Nutzern, die der Weitergabe zugestimmt haben.

## Kinder {#children}

Die App erhebt von niemandem personenbezogene Daten, auch nicht von Kindern.

## Änderungen und Kontakt {#changes-and-contact}

Änderungen an dieser Erklärung werden auf dieser Seite mit einem neuen Datum veröffentlicht. Den Verlauf der Erklärung findest du im [LibrePhotos-Repository](https://github.com/LibrePhotos/librephotos/commits/dev/apps/docs/docs/user-guide/desktop/privacy.md).

Fragen gehen an den [LibrePhotos-Issue-Tracker](https://github.com/LibrePhotos/librephotos/issues). Melde Sicherheitsprobleme privat über die [GitHub-Sicherheitshinweise](https://github.com/LibrePhotos/librephotos/security/advisories/new).
