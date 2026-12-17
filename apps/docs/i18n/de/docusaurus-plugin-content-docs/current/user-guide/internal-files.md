---
title: "Interne Dateien"
description: "Welche Ordner und Dateien LibrePhotos auf dem Datenträger anlegt"
sidebar_position: 19
---

## /logs {#logs}

In diesem Ordner liegen viele Protokolldateien. Die wichtigste ist `librephotos.log`, mit ihren älteren Teilen in `librephotos.log.1`, `librephotos.log.2` und so weiter. Hier sollten mögliche Fehlerspuren stehen, die du im GitHub-Repository melden kannst.

LibrePhotos 1.3.0 und älter nennen sie `ownphotos.log`. Beim ersten Start einer neueren Version wird sie mit ihren älteren Teilen umbenannt; siehe [Upgrade](../installation/upgrading.md#log-file-renamed).

LibrePhotos 1.3.0 und älter legen hier auch `secret.key` ab. Packe deshalb nicht diesen ganzen Ordner für einen Fehlerbericht in eine ZIP-Datei; siehe [secret.key](#secretkey) weiter unten.

## /protected_media {#protected_media}

### secret.key {#secretkey}

⚠ Lösche diese Datei nicht, und gib sie nicht weiter.

Django signiert jede Sitzung, jedes Anmelde-Token und jeden Link zum Zurücksetzen von Passwörtern mit einem geheimen Schlüssel. Außerdem verschlüsselt es damit das SMTP-Passwort, das in der **Administration** gespeichert ist. Beim ersten Start erzeugt LibrePhotos den Schlüssel und legt ihn in dieser Datei ab. Sie wird dann bei jedem Start benutzt: `/protected_media/secret.key` im Backend-Container, was die mitgelieferte Docker-Compose-Datei auf dem Host auf `${data}/protected_media/secret.key` abbildet (`%LOCALAPPDATA%\LibrePhotos\protected_media\secret.key` bei [LibrePhotos für Windows](../installation/windows-standalone.md)). Sichere sie zusammen mit dem Rest dieses Ordners.

Wenn du sie löschst, wird ein neuer Schlüssel erzeugt: Jeder Benutzer wird abgemeldet, und das SMTP-Passwort muss neu eingegeben werden. Jeder, der eine Kopie der Datei hat, kann eine Anmeldung bei deiner Instanz fälschen.

<Since version="1.8.0" /> Der erste Start von 1.8.0 verschlüsselt das gespeicherte SMTP-Passwort und die Nextcloud-App-Passwörter in einem neuen Format, mit einem Schlüssel, der aus demselben geheimen Schlüssel abgeleitet wird. 1.7.0 liest dieses Format. 1.6.0 und älter können es nicht lesen, und jedes Konto enthält einen solchen Wert, auch einen leeren. Wenn du also von 1.6.0 oder älter direkt auf 1.8.0 aktualisierst und dein Host den neuen Container startet, bevor er den alten anhält (Coolify, Kubernetes), schlägt nach dem ersten Start des Updates jede Anfrage und jede Aufgabe des alten Containers, die ein Konto lädt, mit einem Fehler fehl, auch Anmeldungen und die Seiten nach der Anmeldung, bis er anhält. Aktualisiere über 1.7.0, oder halte den alten Container an, bevor du 1.8.0 startest. Um zu einer älteren Version zurückzukehren, spiele das Backup ein, das vor dem Update angelegt wurde (siehe [Zu einer älteren Version zurückgehen](../installation/upgrading.md#downgrade)). Bricht das Update ab, weil ein gespeichertes Passwort nicht mit dem geheimen Schlüssel entschlüsselt werden kann (der Schlüssel wurde geändert, seit es gespeichert wurde), starte wieder mit dem alten Schlüssel, oder führe den Befehl aus, den die Meldung zeigt. Er leert dieses eine Passwort, und du gibst es nach dem Update in LibrePhotos neu ein.

Wenn du `shhhhKey` in deiner `.env`-Datei setzt (`SECRET_KEY` für den Backend-Container), wird stattdessen dieser Wert als geheimer Schlüssel benutzt, und diese Datei wird nie angelegt oder gelesen.

LibrePhotos 1.3.0 und älter legen die Datei stattdessen in `/logs` ab. Beim ersten Start einer neueren Version wird sie hierher verschoben, und LibrePhotos schreibt eine Warnung ins Protokoll, die das sagt. Wenn beide Dateien existieren, wird die in `/protected_media` benutzt. Eine alte Datei mit demselben Schlüssel ist der Rest eines unfertigen Verschiebens und wird entfernt. Eine mit einem anderen Schlüssel bleibt unberührt, mit einer Warnung im Protokoll: Lösche sie, sobald du geprüft hast, dass du dich anmelden kannst.

### /avatars {#avatars}

Wenn du einen Avatar für einen Benutzer hochlädst, findest du ihn in diesem Ordner.

### /square_thumbnails_small {#square_thumbnails_small}

<Since version="1.7.0" /> Wird nicht mehr erzeugt oder angezeigt: Das Fotoraster zeigt beim Laden einen unscharfen Platzhalter, der aus dem Vorschaubild berechnet wird. Die Aufgabe **Die kleinen Vorschaubilder entfernen** auf der Karte [„Upgrade abschließen“](../installation/upgrading.md#finish-the-upgrade) löscht die Dateien dieses Ordners. Bis 1.6.0 waren das sehr kleine Vorschaubilder, nicht wirklich quadratisch, statisch oder animiert, die als unscharfe Vorschau angezeigt wurden, während die größeren geladen wurden.

### /square_thumbnails {#square_thumbnails}

Die Vorschaubilder, nicht wirklich quadratisch. Du siehst sie in der Übersicht, wenn du durch deine Zeitleiste scrollst. Sie können animiert oder statisch sein.

### /thumbnails_big {#thumbnails_big}

Damit alle Dateien angezeigt werden können, erstellen wir Vorschaubilder für sie. Diese sind nur statisch, weil sie auch für alle ML-Algorithmen und die Gesichtserkennung benutzt werden, damit sie ein einheitliches Format haben. Das sind die Dateien, die du in der Fotoansicht tatsächlich siehst.

### /edits {#edits}

<Since version="1.7.0" />

Die bearbeiteten Bilder der Fotos, die du in LibrePhotos bearbeitet hast: `<hash>.jpg` ist das bearbeitete Foto in voller Größe, das die Fotoansicht, Downloads eines einzelnen Fotos und Freigaben zeigen, und `<hash>.preview.jpg` ein kleineres Bild, aus dem die Vorschaubilder gemacht werden, solange das in voller Größe erstellt wird. Deine Originaldateien werden nie geändert. Die Dateien eines Fotos hier verschwinden, wenn du seine Bearbeitung rückgängig machst oder das Foto löschst. Die Bearbeitungen selbst sind in der Datenbank: Wenn du diesen Ordner löschst, werden die Vorschaubilder neu erstellt, sobald sie das nächste Mal gemacht werden. Die Ansicht in voller Größe zeigt aber das Original, bis das Foto im Editor erneut gespeichert wird. <Since version="1.10.0" /> `<hash>.trim<number>.mp4` ist die getrimmte Kopie eines [Videos, das du getrimmt hast](./editing-videos.md#trim-a-video). Sie verschwindet, wenn du den Trim zurücksetzt.

### /movies {#movies}

<Since version="1.10.0" />

Ein Ordner für jeden deiner [Filme](./editing-videos.md#make-a-movie), mit seiner Musik und, solange sein Video gemacht wird, den Teilen dieses Videos. Ein Ordner verschwindet, wenn du seinen Film löschst. Die fertigen Videos sind in deiner Bibliothek, nicht hier.

### /chunked_uploads {#chunked_uploads}

Wenn du eine Datei hochlädst, wird sie in Teilen hochgeladen. Solange der Upload nicht abgeschlossen ist, werden die Dateien in diesem Ordner gespeichert.

### /faces {#faces}

Hier speichern wir die Vorschaubilder aller Gesichter, damit ihre Anzeige schneller geht.

### /data_models {#data_models}

Hier liegen alle Modelle für maschinelles Lernen: das Modell LFM2.5-VL für Bildbeschreibungen, OpenCLIP ViT-B/32 für Tags und die semantische Suche und die InsightFace-Modelle zur Gesichtserkennung und die PP-OCRv6-Modelle zur Texterkennung. Sie sind nicht im Image eingebaut, sondern werden vom Job „Modelle herunterladen“ heruntergeladen, oder wenn du in der **Administration** ein neues Modell wählst (zum Beispiel bei der Einstellung **Modell für Bildbeschreibungen**). Deshalb wächst dieser Ordner nur, wenn du Funktionen einschaltest. Er ist aber meistens mit Abstand der größte Ordner in `/protected_media`: mit den Standardmodellen etwa 650 MB, und 370 MB mehr, sobald jemand eine Bildbeschreibung angefordert hat.

Du kannst ihn gefahrlos löschen: Die Modelle werden beim nächsten Bedarf einfach wieder heruntergeladen. Wenn dein Server keinen Internetzugang hat, siehe [Offline-Nutzung](./offline-setup.md), wie du die Dateien von Hand ablegst.

<Since version="1.8.0" /> Ein Download, der durch einen Neustart oder einen Absturz abbricht, hinterlässt eine unfertige Datei oder einen unfertigen Ordner, dessen Name mit einem Punkt beginnt. Eine tägliche Aufgabe löscht die, in die einen Tag lang nichts geschrieben wurde, außer denen eines Modells, das gerade heruntergeladen wird. Wenn der Computer mitten in einem Download in den Ruhezustand geht und die Datei danach nicht vollständig ist, beginnt der Download von vorn. So wird nie ein halb fertiges Modell installiert. Bis 1.7.0 blieben sie bestehen, jeweils mehrere hundert Megabyte groß. Du kannst sie auch von Hand löschen.

### /embedded_media {#embedded_media}

Manche Handys speichern ein kurzes Video im JPEG eines Bewegtfotos (Google und Samsung tun das beide). Wenn eine solche Datei gescannt wird, holt LibrePhotos dieses Video heraus und speichert es hier als `<hash>_motion.mp4`. Das wird abgespielt, wenn du das Bewegtfoto ansiehst, während das ursprüngliche JPEG seine eingebettete Kopie behält. Das steuert die Einstellung `FEATURE_PROCESS_EMBEDDED_MEDIA`, die standardmäßig an ist.

### /zip {#zip}

Wenn du mehrere Fotos auf einmal herunterlädst, baut LibrePhotos das Archiv hier auf und liefert es dir aus. Jedes Archiv wird etwa einen Tag nach seiner Erstellung automatisch gelöscht. Dieser Ordner bleibt also normalerweise klein und braucht keine Aufräumarbeit von Hand.

### /matplotlib {#matplotlib}

<Since version="1.5.0" /> Wird nicht mehr benutzt: Er enthielt einen Schriftart-Cache für matplotlib, das bis 1.4.0 mit dem Code zur Gesichtserkennung mitkam. Du kannst ihn gefahrlos löschen.

## /db {#db}

Das ist der Ordner der Postgres-Datenbank. Du solltest ihn nicht verschieben. Wenn du umziehen willst, melde dich stattdessen an der Datenbank an, mache einen pgdump und importiere ihn, wenn du die Datenbank an einem anderen Ort einbindest. Postgres mag es nicht, wenn Ordner verschoben werden.
