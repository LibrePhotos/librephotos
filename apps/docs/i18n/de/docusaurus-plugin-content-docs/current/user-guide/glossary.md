---
title: "Wörter aus den Versionshinweisen"
description: "Einfache Erklärungen der Wörter, die die Versionshinweise, Update-Schritte und Hilfeseiten von LibrePhotos verwenden, mit dem Hinweis, wo du jede Sache in der App findest."
sidebar_position: 28
---

Die Versionshinweise, die Update-Schritte und diese Hilfeseiten verwenden einige Wörter, die nicht selbsterklärend sind. Diese Seite erklärt sie in einfachen Worten und sagt dir, wo du jede Sache in der App findest. Die Versionshinweise verlinken ein Wort beim ersten Vorkommen auf den Eintrag hier.

Diese Seite ist für Menschen, die LibrePhotos benutzen. Wenn du Code für LibrePhotos schreibst, listet das [Entwickler-Glossar](../development/glossary.md) die Namen auf, die im Code und in der API verwendet werden.

## Kontomenü (Account menu) {#account-menu}

Das Menü hinter der runden Schaltfläche oben rechts mit deinem Bild oder deinen Initialen. Es enthält **Bibliothek**, **Profil**, **Einstellungen**, **Meine Jobs**, **Neuigkeiten** und **Abmelden**. Für einen Administrator kommt noch **Administration** dazu, und in den Programmen für Windows und Mac **LibrePhotos beenden**. Auf dem Handy tippst du auf dein Bild am rechten Ende der Leiste unten auf dem Bildschirm. Dann öffnen sich dieselben Seiten in einem Bereich, der von unten aufklappt, zusammen mit **Papierkorb** und Hell oder Dunkel. Update-Schritte beschreiben einen Weg durch die App so: **Kontomenü > Bibliothek**.

## Administrator (Admin) {#admin}

Das Konto, das ein LibrePhotos betreut. Es kann jede Einstellung ändern, die Fotoordner wählen und Konten für andere anlegen. Das erste Konto, das mit den [ersten Fragen](./first-steps.md#first-time-setup-wizard) angelegt wird, ist der Administrator. In den Programmen für Windows und Mac bist das du.

## Administration (Admin area) {#admin-area}

Die Seite, auf der ein [Administrator](#admin) die Einstellungen für das ganze LibrePhotos ändert, zum Beispiel **Seiteneinstellungen**, **Benutzer** und die **Dienste**. Du öffnest sie mit **Kontomenü > Administration**. Nur Administratoren sehen sie. Ein Schritt, der mit „Admins:“ beginnt (sinngemäß: mit Administratoren:), wird hier erledigt, andere Benutzer können ihn überspringen. Siehe [Einstellungen](./settings/index.md#admin-area).

## Backup {#backup}

Eine Kopie dessen, was LibrePhotos über deine Fotos weiß: Alben, Namen von Personen, Favoriten, Bildbeschreibungen und Einstellungen. Es lohnt sich, vor einem Update eine zu machen, damit du zurückgehen kannst, wenn etwas schiefgeht. Deine Fotodateien sind nicht darin. Sichere sie wie gewohnt. Ein Update verändert sie nie.

- **Programm für Windows:** Beende LibrePhotos, und kopiere dann den Ordner `%LOCALAPPDATA%\LibrePhotos` an einen sicheren Ort, zum Beispiel auf eine externe Festplatte. Siehe [Wie sichere ich meine Bibliothek?](../installation/windows-standalone.md#backing-up)
- **Programm für Mac:** Time Machine sichert sie zusammen mit deinem Benutzerordner. Für eine eigene Kopie siehe [Wie sichere ich meine Bibliothek?](../installation/macos.md#backing-up)
- **Docker:** Siehe [Aktualisieren](../installation/upgrading.md) für den einen Befehl, der die Sicherung schreibt.

## Container {#container}

Nur für LibrePhotos auf einem Server mit Docker. Docker führt LibrePhotos in Containern aus: kleinen, getrennten Umgebungen, die das Programm und alles enthalten, was es braucht. Die Standardeinrichtung nutzt mehrere Container (die App, die Datenbank, den Webserver). Die [Einrichtung mit einem einzigen Container](../installation/unified-deployment.md) führt alles in einem Container aus. Update-Schritte für Docker führen ihre Befehle in dem Ordner aus, der deine `docker-compose.yml` enthält. Mit dem Programm für Windows oder Mac gibt es keine Container, dort kannst du diese Schritte überspringen.

## Datenbank-Update (Database update) {#database-update}

Eine neue Version ändert manchmal, wie LibrePhotos speichert, was es weiß. Entwickler nennen diese Änderungen Migrationen. LibrePhotos führt sie beim ersten Start der neuen Version selbst aus, du musst nichts tun. Dieser erste Start kann länger dauern. Sehr alte Versionen müssen manchmal in zwei Schritten aktualisiert werden, das steht dann in den Versionshinweisen. Siehe [Aktualisieren](../installation/upgrading.md).

## Bearbeitung (Edit) {#edit}

<Since version="1.7.0" />

Die Änderungen, die du in der Fotobearbeitung an einem Foto machst: ein Zuschnitt, ein Filter, mehr Helligkeit und so weiter. LibrePhotos speichert sie zusammen mit dem Foto und zeigt eine bearbeitete Kopie des Bildes. Deine Originaldatei wird nie verändert. **Zum Original zurück...** in der Bearbeitung nimmt eine Änderung zurück. Siehe [Fotos bearbeiten](./editing-photos.md).

## EXIF und XMP {#exif-and-xmp}

Zwei verbreitete Arten von [Metadaten](#metadata). **EXIF** schreibt die Kamera oder das Handy in die Fotodatei: das Datum und die Uhrzeit, die Kamera und das Objektiv, die Einstellungen und oft auch, wo das Foto gemacht wurde. **XMP** enthält Angaben, die Menschen oder Programme später hinzufügen, etwa Schlagwörter, Bewertungen, Personen und Bildbeschreibungen. Diese Angaben stehen in der Fotodatei oder in einer eigenen `.xmp`-Datei daneben. Siehe [EXIF-Daten](./exif-data.md).

## Job {#job}

Arbeit, die LibrePhotos im Hintergrund erledigt, etwa das Einlesen deiner Fotos, das Finden von Gesichtern oder das Lesen des Textes in Fotos. Du kannst LibrePhotos weiter benutzen, während ein Job läuft. Ein Ring um die runde Schaltfläche oben rechts zeigt, wie weit er ist. Behalte deine Jobs unter **Kontomenü > Meine Jobs** im Blick. Administratoren sehen die Jobs aller Benutzer unter **Worker-Protokolle** in der Administration. Siehe [Job-System](./job-system.md).

## Metadaten (Metadata) {#metadata}

Was über ein Foto bekannt ist, im Unterschied zum Bild selbst: wann und wo es aufgenommen wurde, mit welcher Kamera, wer darauf zu sehen ist, seine Schlagwörter und seine Bewertung. LibrePhotos liest sie aus deinen Dateien und kann Änderungen wieder in sie schreiben. Siehe [EXIF und XMP](#exif-and-xmp).

## Fehlendes Foto (Missing photo) {#missing-photo}

Ein Foto, dessen Datei nicht mehr dort liegt, wo sie war, zum Beispiel weil du sie im Explorer oder im Finder gelöscht oder verschoben hast. LibrePhotos behält es mit allem, was du damit gemacht hast, bis du es entfernst. Ein Foto auf einer externen Festplatte, die abgezogen ist, gilt nicht als fehlend. Siehe [Fehlende Fotos](./missing-photos.md).

## Modell (Model) {#model}

Eine Datei, mit der LibrePhotos erkennt, was auf Fotos zu sehen ist: Gesichter, Dinge und Orte wie ein Hund oder ein Strand, den Text auf einem Foto oder eine Bildbeschreibung. Modelle laufen auf deinem eigenen Computer oder Server, deine Fotos werden also nie zur Auswertung irgendwohin geschickt. LibrePhotos lädt die Modelle, die es braucht, selbst herunter, einmalig. Das zeigt sich als [Job](#job) **Modelle herunterladen**. Administratoren wählen einige davon in den **Seiteneinstellungen**.

## Fotoordner (Photo folder) {#photo-folder}

Der Ordner mit deinen Fotos, mit allen Ordnern darin. Du wählst ihn beim ersten Öffnen von LibrePhotos. Einen anderen kannst du unter **Einstellungen** bei **Konto und Fotoordner** wählen. LibrePhotos liest die Fotos darin, verschiebt oder kopiert sie aber nicht. Siehe [Wo sind deine Fotos?](./first-steps.md#photo-folder)

## Öffentlicher Link (Public link) {#public-link}

Eine Webadresse, die ein Album oder ein Foto jedem zeigt, der sie hat, ohne Konto. Du erstellst sie im Dialog **Teilen** des Albums oder mit der Schaltfläche für den Freigabelink in der Fotoansicht. Einen öffentlichen Link kannst du jederzeit wieder abschalten. Siehe [Teilen](./sharing.md#public-album-sharing-via-link).

## Erneut scannen (Rescan) {#rescan}

Ein [Scan](#scan), der jedes Foto erneut liest, nicht nur die neuen und geänderten. Er dauert viel länger als ein normaler Scan. Öffne **Kontomenü > Bibliothek**. Klicke in der Zeile **Bibliothek scannen** auf den Pfeil neben **Jetzt nach neuen Fotos suchen** (oder **Scannen**) und wähle **Erneut scannen**. Versionshinweise verlangen ein erneutes Scannen, wenn eine Korrektur nur Fotos erreicht, die erneut gelesen werden. Siehe [Bibliotheksverwaltung](./library.md#library-actions).

## Scan {#scan}

LibrePhotos durchsucht deinen Fotoordner nach neuen und geänderten Dateien und liest sie: Es erstellt kleine Vorschaubilder und findet Aufnahmedaten, Orte, Gesichter und Dinge.

<Since version="1.8.0" /> Neue Fotos erscheinen meist von selbst, ohne einen Scan, den du startest. Siehe [Neue Fotos von selbst](./auto-scan.md). Um selbst einen zu starten, öffne **Kontomenü > Bibliothek** und klicke auf **Jetzt nach neuen Fotos suchen**, oder auf **Scannen**, wenn ein Administrator das ausgeschaltet hat.

## Semantische Suche (Semantic search) {#semantic-search}

Suche nach dem, was ein Foto zeigt, und nicht nach den Wörtern, die zum Foto gespeichert sind. Wenn du „Hund am Strand“ suchst, findet die Suche solche Fotos, auch wenn keine Bildbeschreibung und kein Schlagwort das sagt. Ein [Modell](#model) vergleicht deine Wörter mit den Fotos. Nach einem Update, das dieses Modell ändert, liest LibrePhotos alle Fotos im Hintergrund erneut. Die Suche findet währenddessen schon mehr Fotos. Siehe [Semantische Suche](./search.md#semantic-search).

## Dienst (Service) {#service}

Ein Hilfsprogramm, das neben LibrePhotos läuft und eine Art Arbeit erledigt, zum Beispiel das Erstellen kleiner Bilder oder das Finden von Gesichtern. LibrePhotos startet seine Dienste selbst und startet sie bei Bedarf neu. Administratoren sehen sie unter **Dienste** in der Administration. Siehe [Dienstverwaltung](./library.md#service-management).

## Vorschaubild (Thumbnail) {#thumbnail}

Eine kleinere Kopie eines Fotos, die LibrePhotos beim Lesen des Fotos erstellt, damit die Seiten und die Fotoansicht schnell laden. LibrePhotos bewahrt Vorschaubilder getrennt von deinen Fotos auf. Ein Vorschaubild zu ändern oder zu entfernen verändert nie deine Fotodatei.

## Version {#version}

Die Version, die du gerade benutzt, zum Beispiel 1.8.0. Sie steht unten in der Seitenleiste unter **Speicherplatz** als **Version: 1.8.0**. Bei einem Entwicklungsbuild steht dort **dev**.

## Windows-App (Windows app) {#windows-app}

LibrePhotos als Programm für einen einzelnen Windows-PC, ohne Docker. Du lädst `LibrePhotos-Setup.exe` herunter und startest es, oder du entpackst eine ZIP-Datei und doppelklickst auf `librephotos.exe`. Die Versionshinweise haben eigene Update-Schritte dafür unter „Windows app“ (sinngemäß: Windows-App). Siehe [Windows](../installation/windows-standalone.md). Das Programm für den Mac heißt **LibrePhotos Server**, siehe [Mac](../installation/macos.md).
