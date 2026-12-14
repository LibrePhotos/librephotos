---
title: "Copyright und Lizenzen"
description: "Gib deinen Fotos einen Copyright-Vermerk, einen Urheber und eine Lizenz und sag Besuchern, was sie damit tun dürfen"
sidebar_position: 6.5
---

<Since version="1.5.0" /> Jedes Foto hat **Rechte**: einen Copyright-Vermerk, einen Urheber und eine Lizenz. Sie sagen, wer das Foto gemacht hat und was andere damit tun dürfen. LibrePhotos liest sie aus deinen Dateien, lässt dich sie für ein Foto oder für viele festlegen und kann neuen Fotos deinen eigenen Standard geben.

## Die Lizenzen {#the-licenses}

Eine Lizenz ist eine aus dieser festen Liste. Jede Creative-Commons-Lizenz verweist auf ihre offizielle Lizenzseite auf creativecommons.org, die sie vollständig erklärt.

| Lizenz | Was andere tun dürfen |
| --- | --- |
| **Alle Rechte vorbehalten** | Das Foto ansehen, aber ohne deine Erlaubnis nicht weiterverwenden. |
| **CC BY 4.0** | Es teilen und bearbeiten, auch kommerziell, wenn sie dich nennen. |
| **CC BY-SA 4.0** | Es teilen und bearbeiten, auch kommerziell, wenn sie dich nennen und ihre Bearbeitung unter derselben Lizenz weitergeben. |
| **CC BY-NC 4.0** | Es für nicht kommerzielle Zwecke teilen und bearbeiten, wenn sie dich nennen. |
| **CC BY-NC-SA 4.0** | Es für nicht kommerzielle Zwecke teilen und bearbeiten, wenn sie dich nennen und ihre Bearbeitung unter derselben Lizenz weitergeben. |
| **CC BY-ND 4.0** | Es unverändert teilen, auch kommerziell, wenn sie dich nennen. |
| **CC BY-NC-ND 4.0** | Es unverändert für nicht kommerzielle Zwecke teilen, wenn sie dich nennen. |
| **CC0 1.0** | Alles, ohne zu fragen oder dich zu nennen: Du verzichtest auf deine Rechte. |
| **Gemeinfrei** (Public Domain Mark 1.0) | Alles: Das Foto ist frei von bekanntem Urheberrecht, zum Beispiel weil es sehr alt ist. |

Es gibt keine Lizenz mit freiem Text und kein Feld für einen eigenen Lizenzlink: Ein Link zu einer Lizenz führt immer zu der Lizenzseite oben.

## Die Rechte eines Fotos {#the-rights-of-one-photo}

Öffne ein Foto. Der Infobereich (**i**) hat unter den Tags einen Bereich **Rechte**, und die Seite des Fotos hat eine Karte **Rechte**. Er zeigt die Lizenz mit ihren Symbolen und einen Link zu ihrer Lizenzseite (**Was … erlaubt**), den Copyright-Vermerk und den Urheber. Ein Wert, der mit **Aus der Datei** markiert ist, steht in der Datei des Fotos. Die anderen wurden in LibrePhotos festgelegt.

Klicke auf den Stift, um sie zu bearbeiten: **Copyright** (zum Beispiel `© 2026 Anna Berger`), **Urheber** und **Lizenz**. Klicke dann auf das Häkchen zum Speichern. Ein leeres Feld entfernt den Wert. Jede Änderung wird im Bearbeitungsverlauf des Fotos festgehalten und, wenn [Änderungen in Dateien schreiben](./exif-data.md#what-librephotos-writes) an ist, in die Datei oder ihre Sidecar-Datei geschrieben.

Ein Foto ohne Rechte sagt das. Wenn du [Standardrechte](#default-rights-for-your-photos) festgelegt hast, bietet der Bereich **Meine Standardrechte verwenden** an. Das füllt die leeren Felder des Fotos damit aus.

## Die Rechte vieler Fotos {#the-rights-of-many-photos}

Wähle Fotos aus, öffne **Fotoaktionen** (das **⋮** in der Auswahlleiste) und wähle **Infos bearbeiten → Rechte festlegen…**. Der Dialog zeigt die Lizenz, den Urheber und das Copyright, die die ausgewählten Fotos gemeinsam haben. Wo sie sich unterscheiden, sagt das Feld **Unterschiedlich: Wert jedes Fotos bleibt**. Gesetzt werden nur die Felder, die du änderst. Die anderen bleiben, wie sie bei jedem Foto sind, und ein Feld, das du leerst, wird bei jedem Foto entfernt.

`{year}` im Copyright wird zum Jahr, in dem jedes Foto aufgenommen wurde. `© {year} Anna Berger` ergibt also bei einem Foto von 2019 `© 2019 Anna Berger` (ein Foto ohne Datum bekommt das Jahr, in dem es hinzugefügt wurde).

Werte, die in der Datei eines Fotos stehen, bleiben erhalten. Ein Foto, das mit dem Copyright eines anderen kam, behält es also. Wenn einige der ausgewählten Fotos Rechte aus ihren Dateien haben, bietet der Dialog **Auch N Fotos ändern, deren Rechte aus ihren Dateien stammen** an, um auch diese zu ersetzen.

## Standardrechte für deine Fotos {#default-rights-for-your-photos}

**Einstellungen > Fotos > Erweitert > Rechte für deine Fotos** enthält einen Urheber, einen Copyright-Vermerk (mit `{year}`) und eine Lizenz, gespeichert mit deinen anderen Einstellungen.

- **Neue Fotos** bekommen sie beim Scan, für jedes Feld, das ihre Datei nicht angibt. Das wird als deine Änderung festgehalten, aber ein Scan schreibt nie in deine Dateien: Nutze [Bisherige Änderungen in Dateien schreiben](./exif-data.md#writing-the-edits-of-a-whole-library), um sie dorthin zu bringen.
- **Fotos, die du schon hast**, behalten ihre Rechte, bis du auf **Auf meine Fotos anwenden…** klickst. Der Dialog sagt, wie viele Fotos er erreicht, und fragt, ob du **Nur Fehlendes ergänzen** willst (ein Copyright, ein Urheber oder eine Lizenz, die ein Foto schon hat, bleibt) oder **Jedes Foto** ändern willst. Wenn du den Standard später änderst, ändert das keine Fotos, die ihn schon haben. Ein veröffentlichtes Foto bekommt also nie hinter deinem Rücken eine neue Lizenz.

## Auf öffentlichen Seiten {#on-public-pages}

Eine Lizenz ist deine bewusste Aussage darüber, was andere mit einem Foto tun dürfen. Ein öffentliches Album, ein [öffentliches Foto](./public-links.md#making-individual-photos-public) und ein [Fotolink](./public-links.md#revocable-photo-links) zeigen deshalb die Rechte eines Fotos, **das eine Lizenz hat**, egal was die Schalter zum Teilen sagen: die Lizenz und mit ihr den Copyright-Vermerk und den Urheber. Ein Foto ohne Lizenz zeigt Besuchern überhaupt keine Rechte, auch kein Copyright und keinen Urheber, den seine Datei enthält: Kameras und Apps schreiben dort oft deinen vollen Namen hin, und du hast nie gewählt, ihn zu veröffentlichen. Die Lizenz kann eine sein, die du festgelegt hast, deine [Standardrechte](#default-rights-for-your-photos) oder eine, die die Datei angibt.

Personen, mit denen du [deine Bibliothek teilst](./sharing.md#sharing-your-whole-library), sehen die Rechte eines Fotos wie du, mit oder ohne Lizenz.

Besucher sehen zuerst einen Bereich **Lizenz** in den Details des Fotos (bei einem Fotolink unter dem Foto):

- die Lizenz mit ihren Symbolen, den Copyright-Vermerk und den Urheber;
- einen Satz dazu, was sie tun dürfen, und je eine Zeile für Teilen, Ändern und kommerzielle Nutzung, mit dem, was die Lizenz von ihnen verlangt (Namensnennung, dieselbe Lizenz für Bearbeitungen);
- einen Link zur Lizenzseite;
- bei einer Lizenz, die eine Namensnennung verlangt, **So nennst du den Urheber**: eine Zeile, die den Urheber, die Seite und die Lizenz mit ihrer Lizenzseite nennt, mit einer Kopieren-Schaltfläche (bei reinem HTTP, wo Browser das Kopieren nicht erlauben, kann die Zeile ausgewählt werden).

Ein Foto ohne Lizenz zeigt Besuchern keinen Bereich Lizenz.

## In deinen Dateien {#in-your-files}

LibrePhotos liest die Rechte aus diesen Tags, dem ersten, den ein Foto hat:

| Feld | Tags, der beste zuerst |
| --- | --- |
| Copyright | `XMP:Rights`, `IPTC:CopyrightNotice`, `EXIF:Copyright` |
| Urheber | `XMP:Creator`, `IPTC:By-line`, `EXIF:Artist` |
| Lizenz | `XMP-cc:License`, dann `XMP-xmpRights:WebStatement`, wenn es eine Creative-Commons-Lizenzseite ist. `XMP-xmpRights:Marked` auf wahr, ohne eins von beiden, ergibt **Alle Rechte vorbehalten** (in Lightroom „Copyrighted“) |

Ein `WebStatement`, das auf etwas anderes verweist, etwa auf deine eigene Seite zu den Rechten, ist keine Lizenz und bleibt unberührt.

Wenn [Änderungen in Dateien schreiben](./exif-data.md#what-librephotos-writes) an ist, wird eine Änderung zurückgeschrieben:

| Feld | **In Sidecar-Datei speichern** | **In Mediendatei speichern** |
| --- | --- | --- |
| Copyright | `XMP-dc:Rights` | `XMP-dc:Rights` und `EXIF:Copyright`, und `IPTC:CopyrightNotice`, wenn die Datei schon IPTC-Daten hat |
| Urheber | `XMP-dc:Creator` | `XMP-dc:Creator` und `EXIF:Artist`, und `IPTC:By-line`, wenn die Datei schon IPTC-Daten hat |
| Lizenz | `XMP-cc:License` und `XMP-xmpRights:WebStatement` (die Lizenzseite), `XMP-xmpRights:UsageTerms` (der Name der Lizenz und ihre Lizenzseite), `XMP-xmpRights:Marked` (wahr, falsch bei CC0 und der Public Domain Mark) | dasselbe |

Lightroom, digiKam und andere Apps lesen diese Tags, die Lizenz reist also mit dem Foto. Ein Copyright oder ein Urheber wird in einer Zeile geschrieben: Zeilenumbrüche werden zu Leerzeichen.

Ein erneuter Scan behält die Rechte, die du in LibrePhotos festgelegt hast, wie deine anderen Änderungen. Stellst du das Foto über die Metadaten-API aus seiner Datei wieder her, werden die Rechte wieder aus der Datei gelesen (siehe [Wie ein erneuter Scan mit deinen Änderungen umgeht](./exif-data.md#how-a-rescan-treats-your-edits)).
