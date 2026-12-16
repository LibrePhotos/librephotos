---
title: "Öffentliche Links"
description: "Alben und Fotos mit Menschen teilen, die kein Konto haben: Links, Ablaufdatum, QR-Codes, öffentliche Fotos und die öffentliche Galerie."
---

Mit einem öffentlichen Link können Menschen deine Fotos ansehen, ohne ein Konto auf deiner LibrePhotos-Installation zu haben. Wenn du mit Menschen teilen willst, die ein Konto haben, siehe [Teilen](sharing.md).

## Öffentliches Teilen von Alben über einen Link {#public-album-sharing-via-link}

Du kannst für jedes eigene Album einen öffentlichen Link erstellen. Dann kann es jeder öffnen, auch Personen ohne Konto in deiner LibrePhotos-Installation.

### Einen öffentlichen Link erstellen {#creating-a-public-link}

1. Öffne das Album, das du öffentlich teilen willst.
2. Öffne den Teilen-Dialog (Dreipunkt-Menü → **Teilen**).
3. Schalte **Öffentliches Teilen** ein.
4. Ein eindeutiger Link-Teil (Slug) wird automatisch erzeugt.

Das öffentliche Album ist unter `https://your-instance/public/s/{slug}` erreichbar.

Auf deinem öffentlichen Profil zeigt `https://your-instance/public/<username>?album={slug}` dasselbe Album. Ein Link braucht immer den Slug. Die Nummer des Albums allein öffnet für einen Besucher nichts.

Der Dialog zeigt ihn als **Album-Link**. Daneben gibt es Knöpfe, um ihn zu kopieren und in einem neuen Tab zu öffnen.

### Wer deine Links öffnen kann {#who-can-open-your-links}

<Since version="1.8.0" /> Ein Link beginnt mit der Adresse, unter der du LibrePhotos geöffnet hast. Nicht jede Adresse funktioniert für andere Menschen. Der Dialog sagt das:

| Du hast LibrePhotos unter dieser Adresse geöffnet | Wer den Link öffnen kann | Was der Dialog sagt |
|---|---|---|
| `localhost`, `127.0.0.1` oder `::1`, zum Beispiel in der Windows-App | Nur dieser Computer | *Only this computer can open this link.* (Nur dieser Computer kann diesen Link öffnen.) |
| Eine Adresse in deinem Heimnetzwerk: `192.168.…`, `10.…`, `172.16.…` bis `172.31.…` oder ein Name wie `photos.local` | Alle im selben Heimnetzwerk | *This link only works in your home network.* (Dieser Link funktioniert nur in deinem Heimnetzwerk.) |
| Jede andere Adresse, zum Beispiel `https://photos.example.com` | Wer diese Adresse erreichen kann | Nichts |

Du kannst einen solchen Link trotzdem erstellen und kopieren. Um jemandem ein Foto zu geben, der den Link nicht öffnen kann, [lade das Foto herunter](./photo-viewer.md#downloading-photos) und schicke es, zum Beispiel per E-Mail. Der Dialog **Freigabelink** eines geöffneten Fotos hat dafür den Knopf **Foto herunterladen**. Bei einem [bearbeiteten](./editing-photos.md#downloads-and-sharing) Foto speichert er das bearbeitete Bild, nie das Original. Solange das bearbeitete Bild nicht fertig ist, ist der Knopf grau und sagt, warum.

Der Hinweis steht im Teilen-Dialog des Albums, im Dialog **Freigabelink** eines Fotos, über deinen Fotolinks unter [Öffentliche Links](#public-links) und im Bereich des QR-Codes. **Öffentlich machen** sagt ihn ebenfalls, wenn es die Links kopiert.

Läuft LibrePhotos auf deinem eigenen Server mit einer Internetadresse, öffne es unter dieser Adresse, bevor du einen Link erstellst (siehe [Hinter einem Reverse Proxy](../installation/unified-deployment.md#behind-a-reverse-proxy)).

### Diashow-Link {#slideshow-link}

<Since version="1.4.0" /> Unter dem Album-Link zeigt der Dialog auch einen **Diashow-Link**. Das ist dieselbe Adresse mit `?slideshow=1` (`https://your-instance/public/s/{slug}?slideshow=1`), mit eigenen Knöpfen zum Kopieren und Öffnen. Wer ihn öffnet, sieht das Album als Diashow ab dem ersten Foto in der [Fotoansicht](./viewing-photos.md), statt im Fotoraster. Das ist praktisch für einen Bilderrahmen, einen Fernseher oder einen Bildschirm auf einer Feier.

- Der Diashow-Link ist der Album-Link mit einem anderen Start. Er zeigt dieselben Fotos und dieselben Fotodetails. Er läuft mit dem Album-Link ab und hört auf zu funktionieren, wenn du das öffentliche Teilen ausschaltest. Einen eigenen Link zum Widerrufen gibt es nicht.
- Besucher haben keine LibrePhotos-Einstellungen. Ein Foto bleibt deshalb 5 Sekunden auf dem Bildschirm. In der Fotoansicht können sie den Abstand ändern, mit dem Abspielknopf oder `s` pausieren und mit den Pfeiltasten weiterblättern.
- Die Diashow endet beim letzten Foto. Schließt man die Fotoansicht, erscheint das Fotoraster des Albums, und die Adresse wird wieder der einfache Album-Link.
- <Since version="1.8.0" /> **Bilderrahmen-Anzeige** im ⋮-Menü hat **QR-Code anzeigen**, standardmäßig aus. Es zeigt in der Ecke einen wechselnden QR-Code. Wer ihn scannt, öffnet das aktuelle Foto des Albums auf dem Handy.
- Verlangt das Gerät des Besuchers reduzierte Bewegung, werden die Fotos überblendet statt herangezoomt.

Nur ganze Alben lassen sich als Diashow teilen. Für eine handverlesene Auswahl von Fotos gibt es keinen Diashow-Link. Lege die Fotos in ein Album und teile dieses.

### QR-Codes {#qr-codes}

<Since version="1.7.0" /> Jeder öffentliche Link hat neben seinem Kopierknopf einen Knopf **QR-Code anzeigen**. Das gilt für den **Album-Link** und den **Diashow-Link** im Teilen-Dialog des Albums, für den Dialog **Freigabelink** eines Fotos aus der Fotoansicht und für jeden Fotolink im Reiter **Fotos** deiner Seite **Öffentliche Links**. Er zeigt den ganzen Link als QR-Code. Halte die Kamera eines Handys darauf, um den Link auf dem Handy zu öffnen. Oder klicke auf **SVG herunterladen**, um den Code als Bild zu speichern. Das kannst du drucken oder auf eine Folie setzen. Der Code bleibt im dunklen Design schwarz auf weiß, weil Handykameras genau das lesen. Solange ein neuer Album-Link noch erstellt wird, ist der Knopf grau und sagt das.

### Einen öffentlichen Link widerrufen {#revoking-a-public-link}

Schalte **Öffentliches Teilen** wieder aus, und der Link funktioniert sofort nicht mehr. Der Slug wird im selben Moment verbrannt. Wenn du das öffentliche Teilen wieder einschaltest, entsteht deshalb eine ganz neue Adresse, und die alte wird nicht wiederbelebt. Wer den widerrufenen Link noch hat, auch jemand, mit dem du ihn aus Versehen geteilt hast, bekommt weiter eine Seite „nicht gefunden“.

Das heißt auch: Ein eigener Slug bleibt nach einem Widerruf nicht erhalten. Wenn du ihn zurückhaben willst, stelle ihn nach dem erneuten Einschalten des Links wieder ein.

<Since version="1.8.0" /> Ein widerrufener Link bleibt widerrufen, auch wenn im selben Moment eine andere Änderung desselben Links gespeichert wird, etwa neue Einstellungen für die Fotodetails oder ein neues Ablaufdatum.

### Einstellungen für öffentliche Links anpassen {#configuring-public-link-settings}

Ist das öffentliche Teilen eingeschaltet, klicke im Teilen-Dialog auf **Einstellungen anzeigen**, um den Bereich mit den Einstellungen zu öffnen. Dort kannst du einstellen:

#### Eigener Slug {#custom-slug}
Ändere den Link-Teil in etwas, das man sich merken kann: 3 bis 64 Zeichen, nur Kleinbuchstaben, Ziffern und Bindestriche. Große Buchstaben, die du tippst, werden automatisch in Kleinbuchstaben umgewandelt. Leerzeichen, Unterstriche und andere Satzzeichen werden abgelehnt. Slugs müssen auf der ganzen Installation eindeutig sein. Das Feld prüft beim Tippen, ob der Slug frei ist. Zum Beispiel: `summer-vacation-2025` wird zu `/public/s/summer-vacation-2025`.

#### Ablaufdatum {#expiration}
Das Ablaufdatum ist optional. Wähle in dem Feld ein beliebiges Datum und eine Uhrzeit (auf die Minute genau). Es nutzt die Datums- und Zeitauswahl deines Browsers. Ein Ablaufdatum, das eine ältere Version mit Sekunden gespeichert hat, wird ohne Sekunden angezeigt. Oder klicke darunter auf **7 Tage**, **30 Tage** oder **90 Tage** für eine schnelle Auswahl. Klicke auf **Nie** (oder leere das Feld), um das Ablaufdatum zu entfernen, damit der Link nie abläuft. Nach dem Ablauf funktioniert der Link nicht mehr. Ein Besucher sieht dieselbe Seite „Album nicht gefunden oder der Link ist abgelaufen“ wie bei einem widerrufenen Link, mit einem Knopf **Zur Startseite**.

#### Fotodetails {#photo-details}

Der Bereich **Fotodetails** legt genauer fest, welche Informationen Besucher sehen, wenn sie ein Foto in einem öffentlichen Album öffnen:

| Einstellung | Was sie steuert |
|---------|-----------------|
| **Aufnahmezeitpunkte teilen** | Ob Datum und Uhrzeit der Fotos sichtbar sind. Ohne diese Einstellung werden Fotos nicht nach Tagen gruppiert. Sie stehen in einer Reihenfolge, die nichts darüber sagt, wann sie aufgenommen wurden. |
| **Ortsinformationen teilen** | Ob GPS-Koordinaten und Ortsnamen angezeigt werden |
| **Kamerainformationen teilen** | Ob Kameramodell, Objektiv, Brennweite, Blende, ISO und Belichtungszeit angezeigt werden |
| **Bildbeschreibungen teilen** | Ob Bildbeschreibungen sichtbar sind: deine und die Tags. Eine Bildbeschreibung, die das Modell erzeugt hat, kann die Person und den Ort nennen (siehe [Bildbeschreibungen](./settings/index.md#caption-context)). Deshalb wird sie nur gezeigt, wenn auch Ortsinformationen und erkannte Gesichter geteilt werden. |
| **Erkannte Gesichter teilen** | Ob die Namen der Personen angezeigt werden, die du benannt hast. Nicht benannte Gesichter und Gruppen werden nie gezeigt. |

<Since version="1.5.0" /> Die [Urheberrechte, der Urheber und die Lizenz](./rights.md#on-public-pages) eines Fotos folgen keiner dieser Einstellungen. Ein Foto mit Lizenz zeigt sie auf jeder öffentlichen Seite, damit Besucher wissen, was sie damit tun dürfen. Ein Foto ohne Lizenz zeigt Besuchern keine davon, auch nicht ein Urheberrecht oder einen Urheber, den seine Datei enthält.

Jede dieser Einstellungen lässt sich für jedes Album unabhängig schalten. Ist eine nicht gesetzt, gelten die **Standardwerte des Benutzers** aus deinen Einstellungen. Du legst sie unter **Einstellungen → Teilen → Erweitert → Was deine öffentlichen Links zeigen** fest.

<Since version="1.9.0" /> **Ein neues Konto startet mit den Datumsangaben an und den anderen vier aus.** Konten, die 1.8.0 oder älter angelegt hat, behalten, was sie hatten: alle fünf aus, außer du hast sie eingeschaltet. Bei einem neuen öffentlichen Link sehen Besucher deshalb, wann ein Foto aufgenommen wurde, aber nicht, wo, mit welcher Kamera oder wer darauf ist, bis du das einschaltest.

Diese Einstellungen betreffen, was die Seite zeigt, und die Dateien dahinter. Vorschaubilder werden ohne das EXIF und XMP des Fotos gespeichert (GPS-Position, Seriennummer der Kamera, Schlagwörter). Nur das Farbprofil bleibt. Vorschaubilder, die Version 1.2.1 und älter erstellt hat, können diese Daten noch enthalten. Eine Administration bereinigt sie einmal nach dem Update mit **Fotodetails aus alten Vorschaubildern entfernen** unter **Administration > Verwaltungswerkzeuge** oder mit dem Befehl `strip_thumbnail_metadata`. Siehe [Nach dem Update von 1.2.1 oder älter](../installation/upgrading.md#strip-thumbnail-metadata).

Eine Originaldatei enthält alle ihre Metadaten auf einmal (Ort, Kamera, Datum, Schlagwörter, Personen). Ein Besucher bekommt die Originaldatei eines Fotos oder Videos deshalb nur, wenn **alle fünf** Einstellungen an sind. Sonst ist ein Download eine Kopie in voller Größe ohne Metadaten. Ein Foto wird als JPEG mit nur seinem Farbprofil geliefert. Ein Video behält seine Streams, aber ohne den aufgezeichneten Ort und andere Container-Metadaten. Das Video eines Bewegungsfotos ist nicht verfügbar. Der Text, in dem LibrePhotos sucht, Dateinamen und Ordner, Bewertungen, Favoriten und Stapel werden Besuchern unabhängig von den Einstellungen nie gezeigt.

Dieselben Regeln gelten überall, wo ein Besucher das Foto erreichen kann: auf der Seite des öffentlichen Albums, bei einem [öffentlich gemachten Foto](#making-individual-photos-public), auf deinem öffentlichen Profil und bei einem [Fotolink](#revocable-photo-links). Nutzer deiner Installation, die ein öffentliches Foto öffnen, das nicht mit ihnen geteilt ist, sehen es so, wie ein Besucher es sieht.

:::caution
Änderungen am Slug, am Ablaufdatum und an den Fotodetails werden **erst übernommen, wenn du unten im Einstellungsbereich auf „Link-Einstellungen speichern“** klickst. Dieser Knopf bleibt deaktiviert, bis du etwas änderst. Der Schalter **Öffentliches Teilen** speichert nur den Zustand an oder aus.
:::

### Die Ansicht des öffentlichen Albums {#the-public-album-experience}

Besucher eines öffentlichen Album-Links sehen:

- ein Fotoraster mit den Fotos des Albums
- einen Knopf **Diashow abspielen** über dem Raster (auf dem Handy ein Abspielsymbol). Er startet dieselbe Diashow wie der [Diashow-Link](#slideshow-link)
- eine Fotoansicht zum Durchblättern einzelner Fotos. Das geöffnete Foto steht in der Adresse, deshalb kann ein Besucher [auf ein einzelnes Foto des Albums verlinken](./photo-viewer.md#photo-link)
- die Fotodetails (abhängig von den Fotodetails-Einstellungen des Albums)
- keine Anmeldung nötig

## Einzelne Fotos öffentlich machen {#making-individual-photos-public}

Außer ganze Alben zu teilen, kannst du einzelne Fotos öffentlich machen, ohne sie in ein Album zu legen:

1. Wähle ein oder mehrere Fotos aus einer beliebigen Ansicht aus.
2. Klicke auf das Dreipunkt-Menü (⋮, **Fotoaktionen**) und wähle **Öffentlich machen**.

Wenn du Fotos einzeln auswählst, werden direkte Bildlinks (`https://your-instance/media/photos/<hash>.jpg`) in deine Zwischenablage kopiert. Dann kannst du sie sofort einfügen. Im Modus *Alle auswählen* werden die Fotos trotzdem öffentlich gemacht, aber es wird kein Link kopiert.

Das sind direkte URLs zur Bilddatei. Sie verhalten sich anders als öffentliche Album-Links. Es gibt keine Albumseite, keinen eigenen Slug und kein Ablaufdatum. Wer den Link hat, kann die Bilddatei direkt öffnen. Was sie zeigt, folgt deinen **Einstellungen → Teilen → Erweitert → Was deine öffentlichen Links zeigen**. Die Originaldatei nur, wenn alle fünf Details geteilt werden. Sonst eine Kopie ohne Metadaten (siehe [Fotodetails](#photo-details)). Brauchst du Steuerung pro Link, teile lieber ein öffentliches Album.

Öffentliche Fotos erscheinen im Reiter **Fotos** deiner Seite **Öffentliche Links**, auf deinem öffentlichen Profil unter `https://your-instance/public/<username>` und in deiner eigenen Ansicht [Meine öffentlichen Fotos](./viewing-photos.md#my-public-photos). Dein öffentliches Profil zeigt die Details, die deine Einstellungen für öffentliche Links erlauben. Ohne **Aufnahmezeitpunkte teilen** bilden seine Fotos eine Gruppe ohne Datum und keine Tage.

Um das rückgängig zu machen, wähle die Fotos erneut und wähle im selben Menü **Privat machen**.

### Widerrufbare Fotolinks {#revocable-photo-links}

Der Knopf **Freigabelink** in der Fotoansicht (das Teilen-Symbol, Tastenkürzel **P**; auf dem Handy in der Leiste unten) macht etwas anderes als die Sammelaktion [*Öffentlich machen*](#making-individual-photos-public). Er erstellt einen *Freigabelink* nur für dieses eine Foto und öffnet einen Dialog, der ihn zeigt. Ein Knopf kopiert ihn. Der Link sieht so aus: `https://your-instance/public/p/{slug}`. Der Slug besteht aus 12 zufälligen Zeichen und gehört zur Freigabe, nicht zum Foto. Einen Link zu erstellen macht das Foto **nicht** öffentlich. Es erscheint nicht auf deinem öffentlichen Profil oder unter *Öffentlich machen*. Die eigenen `/media/...`-Adressen des Fotos brauchen weiter eine Anmeldung.

Weil der Slug zufällig ist, lässt sich der Link zurückziehen:

- **Link ersetzen** erzeugt einen neuen Slug. Die alte Adresse und die Bild- und Video-Adressen dahinter funktionieren sofort nicht mehr.
- **Widerrufen** schaltet die Freigabe aus und verbrennt den Slug. Wer den Link noch hat, bekommt eine Seite „nicht gefunden“. Teilst du das Foto erneut, entsteht ein ganz neuer Link. Die alte Adresse wird nicht wiederbelebt.

<Since version="1.8.0" /> Ein Widerruf bleibt Widerruf, wenn im selben Moment ein neues Ablaufdatum oder eine andere Freigabe desselben Fotos gespeichert wird. Das gilt auch bei langsamer Verbindung, wenn du das Ablaufdatum kurz vorher geändert hast. Änderst du das Ablaufdatum eines Links, den du in einem anderen Tab widerrufen hast, wird das gemeldet, und der Link wird nicht wieder geöffnet, auch wenn du ihn im selben Moment widerrufst. **Ablaufdatum ändern** auf deiner Seite **Öffentliche Links** zeigt den Link so, wie er dort steht, und ändert nichts, bis du ein neues Ablaufdatum wählst. Dasselbe gilt für Album-Links.

Deine aktiven Fotolinks stehen im Reiter **Fotos** deiner Seite **Öffentliche Links**. Jeder hat seinen eigenen Kopierknopf, QR-Code, Knöpfe zum Ändern des Ablaufdatums, zum Ersetzen und zum Widerrufen. Auf dem Handy liegen die Knöpfe unter dem Link. Wenn ein Ablaufdatum gesetzt ist, steht dort, wann der Link abläuft („Ablauf in 3 Tagen“), oder dass er schon abgelaufen ist („Abgelaufen vor 2 Tagen“) in Orange.

<Since version="1.7.0" /> Ein Fotolink kann wie ein Album-Link ablaufen. Der Dialog **Freigabelink** hat ein Feld **Ablaufdatum (optional)** mit derselben Datums- und Zeitauswahl und den Voreinstellungen **7 Tage**, **30 Tage**, **90 Tage** und **Nie**. Die Änderung wird gespeichert, sobald du sie machst. Unter den Voreinstellungen sagt der Dialog, wann der Link abläuft („Ablauf in 30 Tagen“), oder dass er **Läuft nie ab**. Die Voreinstellungen zählen ab jetzt, auf die Minute genau. Auf der Seite **Öffentliche Links** öffnet der Uhr-Knopf eines Links denselben Dialog.

- Bis zum Ablauf funktioniert der Link wie gewohnt. Ab diesem Moment funktionieren seine Seite, sein Bild und sein Video nicht mehr. Ein Besucher sieht „This link has expired“ (Dieser Link ist abgelaufen) statt des Fotos.
- Ein abgelaufener Link behält seine Adresse und bleibt in deiner Liste. Der Dialog sagt, dass er abgelaufen ist. Wählst du ein neues Datum (oder **Nie**), wird derselbe Link wieder geöffnet. Sein QR-Code öffnet weiter diese Adresse. Er zeigt also auch den Hinweis zum Ablauf, und der QR-Bereich sagt das.
- **Link ersetzen** behält das Ablaufdatum. **Widerrufen** entfernt es zusammen mit dem Slug. Teilst du das Foto erneut, beginnt ein neuer Link ohne Ablaufdatum.

Was ein Besucher mit dem Link sehen kann:

- Das Foto als große Vorschau (nicht die Originaldatei). Bei einem Video das Video selbst, damit es abgespielt werden kann. Die Originaldatei nur, wenn alle fünf Schalter für öffentliche Links an sind. Sonst eine Kopie ohne Metadaten.
- Die Fotodetails, die du unter **Einstellungen → Teilen → Erweitert → Was deine öffentlichen Links zeigen** erlaubst (Datum, Ort, Kamera, Bildbeschreibungen, Namen von Personen). Fotolinks haben keine eigenen Einstellungen pro Link.

Was sie nicht sehen können: die Originaldatei eines Fotos, Gesichtsvorschaubilder, andere Fotos oder alles, was den Hash des Dateiinhalts verrät. Solange das Foto ausgeblendet oder im Papierkorb ist, zeigt sein Link ebenfalls „nicht gefunden“.

Passwortgeschützte Links gibt es für Fotofreigaben nicht.

:::caution
Ein Foto nicht mehr öffentlich zu machen, stoppt, dass es über die öffentlichen Ansichten ausgeliefert wird. Es kann aber einen direkten Link nicht rückwirkend ungültig machen, den jemand schon geöffnet oder von dem er eine Kopie des Bildes gespeichert hat.
:::

## Öffentliche Links {#public-links}

Öffne **Teilen** und klicke auf die Kachel **Öffentliche Links**. Dort siehst du alles, was du öffentlich zugänglich gemacht hast. Die Seite hat zwei Reiter: **Alben** (Alben mit einem öffentlichen Link) und **Fotos** (einzelne Fotos, die du öffentlich gemacht hast).

Die Zeile **Öffentliche Links** auf der Seite Teilen zeigt deine neuesten öffentlichen Fotos und zählt alle.

Der Reiter Fotos listete außerdem öffentliche Fotos anderer Benutzer auf.

## Öffentliche Profile {#public-user-profiles}

Benutzer können ihr Profil öffentlich machen. Dafür schalten sie in den Profileinstellungen **Öffentliches Teilen** unter **Kontomenü > Profil** ein. Andere Benutzer der Installation finden sie dann im Abschnitt **Öffentliche Fotos** auf der Seite **Teilen**. Dort steht jeder Benutzer mit aktiviertem öffentlichem Teilen und der Anzahl seiner öffentlichen Fotos. Die öffentlichen Fotos eines Benutzers durchsuchst du unter `https://your-instance/public/<username>`.

<Since version="1.5.0" /> Diese Seite und die API dahinter funktionieren nur, solange das öffentliche Profil des Benutzers eingeschaltet ist. Der Benutzer sieht seine eigenen öffentlichen Fotos weiter unter **Öffentliche Links**.

## Öffentliche Galerie {#public-gallery}

<Since version="1.5.0" />

Die öffentliche Galerie stellt die öffentlichen Fotos aller mitmachenden Benutzer auf einer Seite unter der Adresse deines Servers zusammen. Sie ist aus, bis eine Administration sie unter **Administration > Öffentliche Galerie** einschaltet ([Einstellungen](./settings/admin-area.md#public-gallery)). **Nur Mitglieder** zeigt sie jedem angemeldeten Benutzer unter **Teilen**. **Alle** öffnet sie unter der Adresse des Servers für Besucher ohne Konto. Solange sie aus ist, öffnet die Adresse des Servers wie bisher die Anmeldeseite.

Standardmäßig macht niemand mit. Um deine öffentlichen Fotos dort zu zeigen, schalte unter **Einstellungen > Öffentliche Galerie > Meine öffentlichen Fotos in der öffentlichen Galerie zeigen** ein. Nur du kannst das für dich ein- oder ausschalten, eine Administration nicht. Die Karte zeigt, was Besucher von deinen Fotos sehen. Schaltest du es aus, verschwinden sie wieder aus der Galerie. Sie bleiben trotzdem auf ihren eigenen Links und auf deinem [öffentlichen Profil](#public-user-profiles). Nur Fotos, die du öffentlich gemacht hast ([Öffentlich machen](#making-individual-photos-public)), werden gezeigt. Nie Fotos, die nur in einem öffentlichen Album liegen oder hinter einem Fotolink.

Die Galerie hat vier Reiter:

- **Zeitleiste**: die Tage der Fotos aller, neueste zuerst. Jedes Foto zeigt, wessen es ist. Fotos von Personen, die kein Datum teilen (oder die kein Datum haben), stehen am Ende, in einer Gruppe ohne Datum und in keiner bestimmten Reihenfolge. So verrät die Reihenfolge nicht, wann sie aufgenommen wurden. Ein Tag nennt seine Stadt nur, wenn alle Fotos des Tages von Personen stammen, die ihre Orte teilen.
- **Orte**: die Städte, in denen die Fotos entstanden sind, mit den Fotografen, die sie gemacht haben. Nur Städte, nie eine Straße oder ein Punkt auf der Karte, und nur bei Personen, die teilen, wo ihre Fotos entstanden sind. Eine Stadt öffnet ihre Fotos in der Zeitleiste.
- **Personen**: die Personen, die jeder Fotograf benannt hat, für Fotografen, die die Namen der Personen auf ihren Fotos teilen. Zwei *Mia* von zwei Fotografen bleiben zwei Kacheln, und jede zeigt, wessen Fotos es sind. Eine Person öffnet ihre Fotos in der Zeitleiste. Nicht benannte Gesichter werden nie gezeigt.
- **Fotografen**: alle, die mitmachen. Jeder öffnet seine Fotos in der Zeitleiste.

Die Chips über den Reitern grenzen Zeitleiste, Orte und Personen auf einen Fotografen ein. Die Adresse behält den Reiter und die Filter. So zeigt ein Link allen dieselbe Ansicht.

Was ein Besucher von jedem Foto sieht, folgt den [Einstellungen für öffentliche Links](./settings/index.md#public-sharing-defaults) seines Besitzers, Besitzer für Besitzer, wie bei einem Fotolink. Das Foto selbst, der Name seines Besitzers, und Datum, Städte, benannte Personen, Kamerainformationen und Bildbeschreibungen nur dort, wo der Besitzer sie teilt. Die Listen der Galerie enthalten nie die Koordinaten oder Adresse eines Fotos, auch nicht bei Besitzern, die ihren Standort teilen. Dateinamen und Ordner, ausgeblendete, archivierte und private Fotos, Alben, Tags, Favoriten und Bewertungen werden nie gezeigt. Ein angemeldeter Benutzer sieht die Galerie genauso wie ein Besucher, auch seine eigenen Fotos.

Suchmaschinen sollen die Galerie nicht indexieren, außer die Administration erlaubt es.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Einen öffentlichen Link widerrufen](#revoking-a-public-link): Eine Änderung der Linkeinstellungen, die gespeichert wurde, während du den Link widerrufen hast, konnte den widerrufenen Link wieder zurückbringen.
- [Widerrufbare Fotolinks](#revocable-photo-links): Eine Änderung, die gespeichert wurde, während du einen Fotolink widerrufen hast, konnte den widerrufenen Link wieder zurückbringen.

**Bis 1.6.0**

- [QR-Codes](#qr-codes): Links hatten keinen QR-Code.
- [Ablaufdatum](#expiration): Diese Voreinstellungen standen im Auswahlmenü des Datumsfeldes.

**Bis 1.4.0**

- [Öffentliche Profile](#public-user-profiles): Die API antwortete auch ohne Benutzernamen und zeigte die öffentlichen Fotos aller Benutzer zusammen, unabhängig von der Profileinstellung. Die öffentlichen Fotos aller zusammen sind jetzt die [öffentliche Galerie](#public-gallery). Sie ist aus, bis ein Admin sie einschaltet, und zeigt nur Benutzer, die mitmachen.

**Bis 1.3.0**

- [Diashow-Link](#slideshow-link): Ein öffentlicher Album-Link öffnete immer das Fotoraster.
- [Öffentliche Links](#public-links): Öffentliche Fotos wurden auf der Seite Teilen oder im Reiter Fotos kaum gezeigt oder gezählt, und der Reiter Fotos listete auch die öffentlichen Fotos anderer Benutzer auf.
