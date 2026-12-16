---
title: "Fotos bearbeiten"
description: "Fotos in der Desktop-App zuschneiden, begradigen und anpassen, ohne Server. Die Originaldatei wird nie geändert, und „Kopie exportieren“ speichert das bearbeitete Foto als neue Datei."
sidebar_position: 1.5
---

<Since version="1.9.0" /> Die Desktop-App hat den [Foto-Editor](../editing-photos.md) der Web-App, mit denselben Reglern unter **Einfach** und **Erweitert**. Er arbeitet mit den Dateien auf deinem Computer, ohne Server und ohne Internetverbindung.

![Der Foto-Editor in der Desktop-App: links das Foto, rechts die Regler, oben der Knopf zum Speichern](/img/shots/desktop/photo-editor.webp)

## Ein Foto bearbeiten {#edit-a-photo}

Öffne ein Foto und drücke `E`, oder klicke oben auf **Bearbeiten**. Die Regler, der Verlauf, der Vergleich und die Tasten sind unter [Fotos bearbeiten](../editing-photos.md#simple-mode) beschrieben. **Speichern** behält die Bearbeitung und führt zurück zur Ansicht.

Du kannst jedes Standbild bearbeiten, das die Ansicht zeigt, auch RAW-Dateien. Videos lassen sich nicht bearbeiten. Fotos, die nur auf deinem Server liegen, bearbeitest du in der Web-App.

## Dein Original bleibt, wie es ist {#your-original-stays-as-it-is}

Eine Bearbeitung ist eine Liste von Einstellungen in der Datenbank der App. Die Fotodatei wird nie geändert. Die Ansicht und die Bibliothek zeigen das bearbeitete Bild, und im Infobereich steht **Auf diesem Computer bearbeitet**.

Öffne den Editor noch einmal, um weiterzumachen, oder wähle in seinem Menü **⋮** das Zurücksetzen auf das Original, um die Bearbeitung zu entfernen.

Solange ein Foto eine Bearbeitung hat, gilt:

- Das Drehen dreht die Bearbeitung, nicht die Datei.
- Das Kopieren in die Zwischenablage kopiert das bearbeitete Bild.
- Das Zeigen im Ordner zeigt die Originaldatei.
- Die Gesichtsrahmen deines Servers werden nicht eingezeichnet, weil die Bearbeitung die Gesichter verschoben haben kann.

Andere Programme öffnen das Original, denn die Bearbeitung gibt es nur in dieser App.

## Eine Kopie exportieren {#export-a-copy}

**Kopie exportieren** im Menü **⋮** der Ansicht speichert das bearbeitete Foto in voller Größe als neues JPEG neben dem Original: Aus `IMG_1.jpg` wird `IMG_1-edited.jpg`, danach `IMG_1-edited-2.jpg`. Eine vorhandene Datei wird nie ersetzt.

Die Kopie bekommt die Details, die der Infobereich zeigt: Datum, Ort, Bildbeschreibung, Bewertung und Schlagwörter, auch solche, die du nur in dieser App aufbewahrst. Hast du den Ort entfernt, hat die Kopie keinen, auch wenn er in der Originaldatei noch steht. Kamera, Objektiv und Belichtung kommen aus dem Original.

## Wenn sich die Datei ändert {#when-the-file-changes}

Speicherst du eine Bewertung oder ein anderes Detail in die Datei, oder benennst oder verschiebst du das Foto innerhalb deiner Bibliothek, bleibt die Bearbeitung erhalten. Ein Foto, das du bei geschlossener App verschoben hast, bekommt seine Bearbeitung zurück, sobald die Bibliothek es wiederfindet. Fotos auf einem Laufwerk, das gerade nicht angeschlossen ist, behalten ihre Bearbeitungen, bis du es wieder anschließt.

Ändert ein anderes Programm das Foto, oder ist nicht sicher, dass eine Datei das bearbeitete Foto ist, zeigt die App die Datei ohne die Bearbeitung. Öffne den Editor und klicke auf **Frühere Bearbeitung verwenden**, um sie anzuwenden. Eine Bearbeitung wird nur entfernt, wenn du sie zurücksetzt oder für dasselbe Foto eine neue speicherst.

## Fotos, die auch auf deinem Server liegen {#photos-also-on-your-server}

Bearbeitungen von hier bleiben auf diesem Computer. LibrePhotos zeigt weiter das Original oder die Bearbeitung, die du dort gemacht hast, und der Editor sagt dir das. Die Sicherung lädt die Originaldatei hoch.

Soll das bearbeitete Foto auch auf den Server, exportiere eine Kopie in einen Ordner, der gesichert wird, oder bearbeite das Foto in der Web-App.
