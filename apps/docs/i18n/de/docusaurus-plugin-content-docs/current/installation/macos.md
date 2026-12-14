---
title: "LibrePhotos für Mac"
description: "LibrePhotos für Macs mit Apple-Chip, Schritt für Schritt: installieren, der erste Start, wo die App ist, beenden, dein Fotoordner, aktualisieren, sichern und entfernen. Für Administratoren: Befehle, Ports und Dateien."
sidebar_position: 6
---

:::tip Download
<Since version="1.7.0" /> [**LibrePhotos für Mac herunterladen**](https://github.com/LibrePhotos/librephotos/releases/latest/download/LibrePhotos-Server-macos-arm64.dmg)

Für Macs mit Apple-Chip (M1 oder neuer) und macOS 14 Sonoma oder neuer. [Welchen Chip hat mein Mac?](index.md#mac-chip)
:::

## Was ist das? {#what-it-is}

LibrePhotos für Mac ist eine App namens **LibrePhotos Server**. Sie hält deine Fotobibliothek auf deinem Mac. Sie liest
deine Fotos, erkennt, was darauf zu sehen ist, und lässt dich danach suchen, zum Beispiel nach „Hund“ oder „Strand“.

Du nutzt LibrePhotos in einem eigenen Fenster. Das Fenster zeigt LibrePhotos so, wie es ein Webbrowser tut: Deine
Fotos bleiben auf deinem Mac, und LibrePhotos lädt sie nicht hoch. Wenn du das Fenster schließt, läuft die App weiter,
mit einem kleinen Symbol in der Menüleiste oben am Bildschirm, siehe [Wo ist LibrePhotos?](#menu-bar).

<Since version="1.8.0" /> Bis 1.7.0 öffnete sich LibrePhotos in deinem Webbrowser, und die App hatte kein Fenster und
kein Symbol im Dock, siehe [Warum ein eigenes Fenster?](#app-window)

Willst du nur die Bilder in deinen Ordnern ansehen und nicht danach suchen, was darauf zu sehen ist, reicht der [LibrePhotos
Viewer](../user-guide/desktop/index.md). [Welches Programm brauche ich?](/download) hilft dir bei der Wahl.

## Wie installiere ich es? {#installing}

1. Lade `LibrePhotos-Server-macos-arm64.dmg` herunter (siehe oben) und öffne die Datei.
2. Ziehe **LibrePhotos Server** in dem Fenster, das sich öffnet, auf den Ordner **Programme**. <Since version="1.9.0" />
   Ein Pfeil zeigt, wohin.

   ![Das Fenster des Disk-Image: links LibrePhotos Server, in der Mitte ein Pfeil, rechts der Ordner Programme. Darüber steht: LibrePhotos auf den Ordner ziehen](/img/guide/mac-disk-image.webp)

3. Wirf das Disk-Image aus: Klicke in der Seitenleiste des Finders neben **LibrePhotos Server** auf die Auswerfen-Taste.
4. Öffne **LibrePhotos Server** aus dem Ordner Programme oder aus Launchpad. Beim ersten Mal siehe [Beim ersten Mal öffnen](#first-start).

Um es schnell wiederzufinden, ziehe **LibrePhotos Server** aus dem Ordner Programme in das Dock.

<Since version="1.9.0" /> Statt zu ziehen kannst du **LibrePhotos Server** in diesem Fenster auch doppelklicken. Es fragt
dann **LibrePhotos auf diesem Mac installieren?** Klicke auf **Installieren**: LibrePhotos legt sich selbst in den Ordner
Programme, öffnet sich von dort und wirft das Disk-Image aus. Dieselbe Frage kommt, wenn du es im Ordner Downloads öffnest.

Bis 1.8.0 fragte es nicht. Es startete vom Disk-Image und war weg, sobald das Disk-Image ausgeworfen oder der Mac neu
gestartet wurde, siehe [Ich habe LibrePhotos schon einmal geöffnet und finde es nicht mehr](#cannot-find-it).

Bist du auf deinem Mac kein Administrator, ziehe die App stattdessen in den Ordner **Programme** in deinem Benutzerordner
(`~/Applications`). Dann kann sich LibrePhotos selbst aktualisieren. Im allgemeinen Ordner Programme kann es das ohne
Administrator nicht.

### Kann ich es benutzen, ohne es zu installieren? {#without-installing}

<Since version="1.9.0" /> Ja. Doppelklicke im Fenster des Disk-Image auf **LibrePhotos Server** und wähle **Nur dieses Mal
öffnen**. Deine Bibliothek bleibt auf deinem Mac. Sie ist beim nächsten Mal wieder da, auch wenn du LibrePhotos später
installierst. Solange du es nicht installierst:

- brauchst du jedes Mal das Disk-Image, um es zu öffnen,
- kann es sich nicht selbst aktualisieren und
- kann es nicht [mit deinem Mac starten](#open-at-login).

### Beim ersten Mal öffnen {#first-start}

Beim ersten Mal fragt macOS, ob du eine App aus dem Internet öffnen willst. Klicke auf **Öffnen**. Bei Updates fragt es
nicht noch einmal.

Die App ist vom LibrePhotos-Projekt signiert und von Apple geprüft. macOS öffnet sie deshalb wie jede andere App, die du
heruntergeladen hast.

## Was passiert, wenn ich es zum ersten Mal öffne? {#running-it}

LibrePhotos öffnet sich von selbst. Der erste Start dauert ein bis zwei Minuten. Die Seite sagt **LibrePhotos wird vorbereitet** und
wird zu LibrePhotos, wenn es fertig ist. <Since version="1.8.0" /> Bis 1.7.0 sagte sie
„LibrePhotos wird aktualisiert“.

![Die Seite, die LibrePhotos beim ersten Start zeigt: LibrePhotos wird vorbereitet. Das ist der erste Start. Er dauert ein bis zwei Minuten. Danach öffnet sich LibrePhotos hier von selbst.](/img/guide/first-start-getting-ready.webp)

Sagt die Seite etwas anderes, siehe [Was ist, wenn es nicht startet?](#if-it-does-not-start)

<Since version="1.8.0" /> Dann stellt LibrePhotos dir drei kurze Fragen:

![Die erste Frage: Was möchtest du mit deinen Fotos tun? Meine Fotos wiederfinden, Auch auf meinem Handy ansehen oder Mit meiner Familie teilen](/img/guide/first-start-question.webp)

1. Was du mit deinen Fotos tun möchtest.
2. Wie du heißt. Auf deinem eigenen Mac brauchst du kein Passwort, siehe [Ohne Passwort](../user-guide/other-devices.md#without-a-password).
3. Wo deine Fotos sind, siehe [Welchen Ordner wähle ich?](#photo-folder)

<Since version="1.8.0" /> LibrePhotos liest dann deine Fotos. Die ersten erscheinen nach ein paar Sekunden, die anderen folgen von selbst.
Du kannst sie ansehen, während es liest. [Erste Schritte](../user-guide/first-steps.md#first-time-setup-wizard) sagt mehr
zu den Fragen.

Um zu erkennen, was auf deinen Fotos zu sehen ist, lädt LibrePhotos einmalig etwa 1 GB herunter. Danach kannst du oben ins
Suchfeld eintippen, was du suchst:

<Screenshot id="search-results" />

## Wo ist LibrePhotos? Ich sehe kein Fenster. {#menu-bar}

LibrePhotos läuft im Hintergrund. Sein Symbol, das LibrePhotos-Logo, ist in der Menüleiste oben rechts am
Bildschirm. Klicke darauf, um sein Menü zu sehen:

- Oben, in Grau, was LibrePhotos gerade tut, zum Beispiel **LibrePhotos läuft**.
- **Meine Fotos öffnen** öffnet das [Fenster von LibrePhotos](#app-window) oder holt es nach vorn.
- <Since version="1.8.0" /> **Im Browser öffnen** öffnet LibrePhotos stattdessen in einem Tab deines Webbrowsers.
- **Beim Start des Computers öffnen**, siehe [Soll LibrePhotos mit meinem Mac starten?](#open-at-login)
- **Hilfe** öffnet diese Seite.
- **Mehr** hat **Nach Updates suchen**, **Datenordner öffnen** und **Protokolle öffnen**.
- **LibrePhotos beenden**.

Gibt es ein Update, hat das Menü auch einen Eintrag dafür, siehe [Wie aktualisiere ich?](#updating)

<Since version="1.8.0" /> Bis 1.7.0 hieß **Meine Fotos öffnen** **Open LibrePhotos** (LibrePhotos öffnen), **Beim Start des Computers öffnen**
hieß **Open at Login** (Bei der Anmeldung öffnen), es gab kein **Hilfe**, und die Einträge von **Mehr** standen im Menü selbst.

## Warum ein eigenes Fenster? {#app-window}

<Since version="1.8.0" /> LibrePhotos öffnet sich in einem eigenen Fenster, gebaut mit der Technik von Safari. Solange
das Fenster offen ist, hat LibrePhotos ein Symbol im Dock und eigene Menüs, **Bearbeiten**, **Darstellung** und
**Fenster**: Kopieren und Einsetzen, Vollbild und **Cmd+W** funktionieren wie in anderen Apps. Das Fenster merkt sich
seine Größe und seinen Platz. Downloads landen in deinem Ordner Downloads, und Links zu anderen Websites öffnen sich
in deinem Webbrowser.

Das Fenster zu schließen beendet LibrePhotos nicht: Das Symbol im Dock verschwindet, und das Symbol in der Menüleiste
bleibt. Klicke darauf oder öffne **LibrePhotos Server** noch einmal, um das Fenster zurückzubekommen. **Cmd+Q** beendet
LibrePhotos, während sein Fenster vorn ist.

Um LibrePhotos einmal in einem Tab deines Browsers zu benutzen, wähle **Im Browser öffnen** im Menü in der Menüleiste.
Damit sich LibrePhotos immer in einem Tab öffnet, starte die App mit `run --browser-tab` oder mit der Umgebungsvariable `LIBREPHOTOS_OPEN_IN` auf
`browser`, siehe [Einen Befehl ausführen](#running-a-command). Wenn sich das Fenster nicht öffnen lässt, nimmt
LibrePhotos ein App-Fenster von Microsoft Edge, Google Chrome oder Brave, und ohne alle drei einen Tab deines
Webbrowsers.

## Wie benutze ich ein Passwort aus Apple Passwörter? {#saved-passwords}

<Since version="1.9.0" /> Klicke im Feld für den Namen oder das Passwort auf den Schlüssel und wähle deine Anmeldung für
LibrePhotos. macOS fragt vorher nach Touch ID oder dem Passwort deines Macs. Die Liste zeigt alle deine Anmeldungen; suche nach `127.0.0.1` oder
nach dem Namen, unter dem du sie gesichert hast.

Ein neues Passwort kann das Fenster nicht für dich sichern. Trage es in der App **Passwörter** ein, oder wähle **Im
Browser öffnen** im Menü in der Menüleiste und melde dich einmal mit Safari an: Safari bietet an, es zu sichern.

## Wie beende ich LibrePhotos? {#quitting}

Klicke in der Menüleiste auf das LibrePhotos-Symbol und wähle **LibrePhotos beenden**.

<Since version="1.8.0" /> Du kannst es auch in LibrePhotos selbst beenden. Klicke oben rechts in LibrePhotos auf die runde Taste mit deinen Initialen
und wähle **LibrePhotos beenden**:

<Screenshot id="account-menu" />

Die Seite sagt dann **LibrePhotos ist geschlossen** und wie du es wieder öffnest. LibrePhotos fragt zuerst nach, wenn es noch an
deinen Fotos arbeitet oder Fotos noch hochgeladen werden. Nur Admins, wie die Person, die LibrePhotos eingerichtet hat, sehen den Eintrag,
und nur in einem Browser auf diesem Mac.

Das Fenster oder den Browser zu schließen beendet LibrePhotos nicht. Dich an deinem Mac abzumelden tut es.

Das Beenden kann bis zu einer halben Minute dauern, während LibrePhotos an einem Foto arbeitet. Das Symbol in der Menüleiste sagt **Wird beendet...**,
bis es fertig ist. LibrePhotos macht mit dieser Arbeit beim nächsten Start weiter. <Since version="1.8.0" /> Bis 1.7.0
verschwand das Symbol sofort.

## Wie öffne ich es wieder? {#opening-again}

Öffne **LibrePhotos Server** aus dem Ordner Programme, aus Launchpad, aus Spotlight oder aus dem Dock. Es öffnet das Fenster mit deinen
Fotos oder holt es nach vorn.

<Since version="1.8.0" /> Das geht auch, während LibrePhotos schon offen ist oder gerade startet. Öffnest du es, während
es sich gerade beendet, beendet es sich erst ganz und startet dann wieder. Bis 1.7.0 passierte nichts, wenn du die laufende
App noch einmal geöffnet hast.

<Since version="1.8.0" /> Öffnest du ein Lesezeichen von LibrePhotos, während es geschlossen ist, sagt die Seite **LibrePhotos ist
geschlossen** und wie du es öffnest. Sie macht von selbst weiter, sobald LibrePhotos wieder läuft. Das funktioniert in einem Browser auf diesem Mac,
in dem du LibrePhotos schon einmal geöffnet hast. Jeder andere Browser zeigt seine eigene Fehlerseite.

## Ich habe LibrePhotos schon einmal geöffnet und finde es nicht mehr {#cannot-find-it}

Sieh im Ordner **Programme** nach, oder drücke **Cmd+Leertaste** und tippe **LibrePhotos** ein. Die App heißt **LibrePhotos
Server**. Der LibrePhotos Viewer ist [ein anderes Programm](/download).

Ist sie dort nicht, wurde sie vom Disk-Image geöffnet und nie installiert. [Installiere sie](#installing) jetzt. Deine
Bibliothek liegt getrennt von der App. Deine Alben, Personen und Einstellungen sind also wieder da, und du musst nichts
noch einmal einrichten.

## Welchen Ordner wähle ich? {#photo-folder}

<Since version="1.8.0" /> Die Liste zeigt deinen Ordner Bilder, jedes angeschlossene Laufwerk mit seinem Namen, deine Ordner Schreibtisch,
Dokumente und Downloads und die anderen Ordner deines Benutzerordners. Klicke auf den Ordner mit deinen Fotos. Die
Ordner darin sind eingeschlossen. Bis 1.7.0 konnten nur Ordner in deinem Benutzerordner gewählt werden.

Einen anderen Ordner kannst du später unter **Administration > Benutzer** wählen. Das geht auch, während das Laufwerk mit dem alten Ordner
nicht angeschlossen ist.

### Meine Fotos sind auf einem externen Laufwerk {#external-drive}

<Since version="1.8.0" /> Schließe das Laufwerk an. Es erscheint nach ein paar Sekunden in der Liste. Klicke auf den Ordner mit deinen
Fotos darauf.

Du kannst das Laufwerk danach abziehen. Du kannst deine Fotos trotzdem noch durchsehen und durchsuchen, denn LibrePhotos
hält kleinere Kopien davon auf deinem Mac. Nichts wird gelöscht. Schließt du das Laufwerk wieder an, bemerkt LibrePhotos
das und fügt deine neuen Fotos von selbst hinzu. Hat das Laufwerk einen anderen Namen bekommen, zum Beispiel „Photos 1“, wechselt LibrePhotos von selbst dorthin
oder fragt dich einmal: **Your photos are now on Photos 1** (Deine Fotos sind jetzt auf Photos 1), mit **Diesen Ordner verwenden**. Siehe [Fotos auf einem
externen Laufwerk](../user-guide/library.md#external-drive).

### Warum fragt macOS, ob LibrePhotos einen Ordner öffnen darf? {#privacy-prompts}

macOS fragt nach, bevor eine App deine Ordner Schreibtisch, Dokumente und Downloads, externe Laufwerke oder Netzlaufwerke liest.
Klicke auf **Erlauben**. Andere Ordner, wie **Bilder**, brauchen keine Frage. <Since version="1.8.0" /> macOS fragt, wenn du
einen solchen Ordner in der Liste öffnest oder wählst. Bis 1.7.0 fragte es beim ersten Scan.

Hast du es nicht erlaubt, sagt LibrePhotos, dass macOS ihm das Lesen des Ordners nicht erlaubt. Öffne **Systemeinstellungen >
Datenschutz & Sicherheit > Dateien und Ordner** und schalte den Ordner für **LibrePhotos Server** ein.

## Soll LibrePhotos mit meinem Mac starten? {#open-at-login}

Das ist deine Entscheidung. Es ist aus, solange du es nicht einschaltest. <Since version="1.8.0" /> Wenn du LibrePhotos zum
zweiten Mal öffnest und es Fotos hat, fragt es dich einmal: **LibrePhotos beim Start des Computers von selbst öffnen?**

Du kannst es jederzeit ändern:

- im Menü in der Menüleiste mit **Beim Start des Computers öffnen**, oder
- in der **Administration** unter **Seiteneinstellungen** mit **LibrePhotos beim Start dieses Computers von selbst öffnen**.

Startet es mit deinem Mac, öffnet es sein Fenster nicht. Öffne **LibrePhotos Server**, wenn du deine Fotos sehen willst.
Bis 1.7.0 hieß der Menüeintrag **Open at Login** (Bei der Anmeldung öffnen) und war die einzige Möglichkeit.

## Was ist, wenn es nicht startet? {#if-it-does-not-start}

<Since version="1.8.0" /> Die Seite in deinem Browser sagt, was passiert ist. In allen diesen Fällen sind deine Fotos sicher.

| Die Seite sagt | Was zu tun ist |
| --- | --- |
| **LibrePhotos konnte nicht starten** | Öffne **LibrePhotos Server** noch einmal. Dieselbe Seite macht dann von selbst weiter. Sagt sie das wieder, starte den Mac neu und versuche es noch einmal. |
| **LibrePhotos ist nicht mehr geöffnet** | Es wurde geschlossen oder hat sich von selbst beendet. Öffne **LibrePhotos Server** noch einmal. |
| **Auf diesem Computer ist nicht genug Platz frei** | Lösche Dinge, die du nicht mehr brauchst, leere den Papierkorb und öffne **LibrePhotos Server** noch einmal. |
| **Ein anderes Programm ist im Weg** | Starte den Mac neu und öffne **LibrePhotos Server** vor anderen Programmen. Bleibt es, siehe [Einen anderen Port nutzen](#using-another-port). |

Ist keine Seite offen, sagt eine Meldung dasselbe.

Startet es trotzdem nicht, steht der Grund in einer Datei namens `console.log`:

1. Wähle im Finder in der Menüleiste oben **Gehe zu > Gehe zum Ordner …**.
2. Füge `~/Library/Application Support/LibrePhotos/logs` ein und drücke die Return-Taste.
3. Öffne `console.log`. Der Grund steht nahe am Ende. Hast du LibrePhotos seitdem noch einmal geöffnet,
   steht er in `console.previous.log`.

Um Hilfe zu bitten, sende das Ende dieser Datei mit deiner Frage. Lies es vorher: Es kann Namen deiner
Fotos und Ordner enthalten.

## Kann ich meine Fotos auf meinem Handy sehen? {#other-devices}

<Since version="1.8.0" /> LibrePhotos öffnet sich nur auf diesem Mac, bis du andere hineinlässt. Für ein Handy, ein
Tablet oder einen anderen Computer in deinem Heimnetzwerk:

1. <Since version="1.9.0" /> Klicke auf diesem Mac oben rechts auf das Handy-Symbol (**Phone and family**, Handy und Familie). Bis 1.8.0 öffnest du
   **Kontomenü > Administration** und klickst unter **Handy und andere Geräte** auf **Zeig mir, wie**.
2. Wähle ein Passwort, falls du keins hast, und klicke auf **Für andere Geräte öffnen**. Fragt macOS, ob
   **LibrePhotos Server** eingehende Netzwerkverbindungen annehmen darf, klicke auf **Erlauben**.
3. Richte die Kamera deines Handys auf den Code auf der Seite und melde dich mit deinem Namen und deinem Passwort an. Die
   Seite sagt auch, wie du das [Handy sicherst](../user-guide/other-devices.md#back-up-your-phone).

Das bleibt so, auch mit **Beim Start des Computers öffnen**. [Handy und andere
Geräte](../user-guide/other-devices.md) sagt, was du tun kannst, wenn sich das Handy nicht verbinden lässt, wie du es wieder
schließt und was du tun kannst, wenn du dein Passwort vergessen hast.

Bis 1.7.0 brauchte das `run --host 0.0.0.0` in einem Terminal (siehe [Einen Befehl
ausführen](#running-a-command)), und **Open at Login** (Bei der Anmeldung öffnen) ignorierte es. Dieser Befehl funktioniert weiterhin.

## Wie aktualisiere ich? {#updating}

Ein Update ersetzt die App und behält deine Bibliothek: Deine Fotos, Alben, Personen, Benutzer und Einstellungen sind danach alle noch
da.

### Aus LibrePhotos aktualisieren {#update-from-the-app}

Ist eine neuere Version erschienen, zeigt die **Administration** eine Karte **Update verfügbar**, und das Menü in der Menüleiste hat einen
Eintrag für das Update.

1. Klicke auf der Karte auf **Update herunterladen** oder wähle im Menü in der Menüleiste **LibrePhotos 1.8.0 herunterladen**.
   LibrePhotos lädt die neue Version herunter und läuft dabei weiter.
2. Ist sie bereit, klicke auf der Karte oder im Menü auf **Neu starten und aktualisieren**. Arbeitet LibrePhotos noch an
   deinen Fotos, fragt es zuerst nach. Diese Arbeit geht nach dem Neustart weiter.
3. LibrePhotos beendet sich, legt die neue App an ihren Platz und öffnet sich wieder. Die Seite in deinem Browser lädt sich von selbst neu.

Das Update ist nicht möglich, und die Karte verweist stattdessen auf diese Schritte, wenn LibrePhotos nicht neben die App
schreiben kann (ein Standardbenutzer und `/Applications`) oder wenn der Datenordner oder ein Fotoordner
in der App liegt. Was ein Update neben der App tut, steht unter [Die Dateien eines Updates](#update-files).

### Von Hand aktualisieren {#update-by-hand}

1. Beende LibrePhotos (Menüleiste: **LibrePhotos beenden**).
2. Lade das neue Disk-Image herunter und ziehe **LibrePhotos Server** noch einmal auf **Programme**. Wähle
   **Ersetzen**. <Since version="1.9.0" /> Oder doppelklicke es in diesem Fenster und klicke auf **Ersetzen**. Die ältere
   Version bleibt daneben liegen, damit du [zurück](#going-back) kannst.
3. Öffne es. Eine Version, die die Datenbank verändert, sichert sie zuerst in `db/backups` im Datenordner.

### Zur vorherigen Version zurückgehen {#going-back}

1. Beende LibrePhotos.
2. Benenne in `/Applications` `LibrePhotos Server.app` in `LibrePhotos Server new.app` um und
   `LibrePhotos Server.app-old` in `LibrePhotos Server.app`.
3. Hat die neue Version die Datenbank aktualisiert, lege die Kopie von vor dem Update zurück: die neueste
   in `db/backups` im Datenordner, wie [Ein Backup zurückspielen](upgrading.md#restore) zeigt.
4. Öffne **LibrePhotos Server**.

## Wie sichere ich meine Bibliothek? {#backing-up}

Deine Fotos bleiben in deinen eigenen Ordnern: Sichere sie wie immer. Was LibrePhotos über sie weiß, wie
Alben, Namen von Personen und Favoriten, steht in seinem Datenordner. Time Machine sichert ihn mit dem Rest deines Benutzerordners.

Für eine eigene Kopie:

1. Beende LibrePhotos.
2. Wähle im Finder **Gehe zu > Gehe zum Ordner …**, füge `~/Library/Application Support` ein und drücke die Return-Taste.
3. Kopiere den Ordner **LibrePhotos**, zum Beispiel auf ein externes Laufwerk.

Der Ordner `db` und `protected_media/secret.key` darin sind die Teile, die du nicht zurückbekommst, indem du deine Fotos
noch einmal liest.

## Wie entferne ich LibrePhotos? {#uninstalling}

1. Beende LibrePhotos (Menüleiste: **LibrePhotos beenden**).
2. Hat **Beim Start des Computers öffnen** im Menü in der Menüleiste ein Häkchen, schalte es zuerst aus.
3. Öffne den Ordner **Programme** und ziehe **LibrePhotos Server** in den Papierkorb. Liegt daneben ein **LibrePhotos
   Server.app-old**, ziehe es auch in den Papierkorb.

Deine Fotos in deinen eigenen Ordnern werden nicht angerührt. Deine Bibliothek bleibt im Datenordner, damit LibrePhotos sie
wiederfindet, wenn du es später installierst. Um auch die Bibliothek zu löschen: Wähle im Finder **Gehe zu > Gehe zum Ordner …**, füge
`~/Library/Application Support` ein und drücke die Return-Taste, und ziehe dann den Ordner **LibrePhotos** in den Papierkorb.

| Was | Was damit passiert |
| --- | --- |
| Deine Fotos in deinen eigenen Ordnern | Sie bleiben immer. |
| Deine Bibliothek: Alben, Namen von Personen, Einstellungen, kleine Kopien deiner Fotos | Sie bleibt, bis du den Ordner **LibrePhotos** wie oben löschst. |
| Das Disk-Image im Ordner Downloads | Du kannst es löschen. |

Sagt macOS, dass die App benutzt wird, ist LibrePhotos noch geöffnet: Beende es in der Menüleiste und versuche es noch
einmal. Hast du LibrePhotos immer nur vom Disk-Image geöffnet, gibt es keine App zu entfernen, nur die Bibliothek.

Es gibt auch [ein Deinstallationsprogramm für das Terminal](#uninstaller).

## Für Administratoren {#administrators}

Der Rest dieser Seite ist technisch. Du brauchst ihn nicht, um LibrePhotos zu nutzen.

### Was in der App steckt {#inside-the-app}

`LibrePhotos Server.app` ist dasselbe Programm wie die [Windows-App](windows-standalone.md): der API-Server,
das Web-Frontend, die Job-Worker, jeder Dienst für maschinelles Lernen, ExifTool und ffmpeg,
kompiliert mit [Nuitka](https://nuitka.net/). Es müssen also weder Python noch Docker noch ein Datenbankserver
installiert sein. Die Datenbank ist SQLite, wie bei der [Installation mit einem einzigen Container](unified-deployment.md).
Sie antwortet unter `http://127.0.0.1:8000/` oder unter einer [anderen Adresse](#using-another-port), wenn ein anderes Programm
diese nutzt.

Es ist ein Server: Andere Geräte in deinem Netzwerk, zum Beispiel ein Handy mit einer [mobilen
App](../user-guide/mobile/index.md), können ihn auch nutzen, sobald du sie [hineinlässt](#other-devices).

ExifTool läuft auf dem Perl, das macOS mitbringt. ffmpeg ist der eigene minimale Build von LibrePhotos, unter der GPL
lizenziert (Version 2 oder später), derselbe Build, den die [Windows-App](windows-standalone.md) hat.

Die Dienste, bei denen du kein Modell wählen musst, laufen von Anfang an, wie unter Windows: Metadaten (ExifTool),
Vorschaubilder, ähnliche Fotos und das Modell für Tags, Suche und Ähnlichkeit. Gesichter und Bildbeschreibungen sind
standardmäßig auch an. Die Texterkennung startet, sobald du in der **Administration** ein Modell dafür wählst.

<Since version="1.8.0" /> Die Menüleiste, die Benachrichtigungen, die Meldungsfenster und die Seiten, die LibrePhotos beim Start
oder nach einem fehlgeschlagenen Start zeigt, nutzen die Sprache des Mac, bisher Englisch oder Deutsch. Jede andere Sprache bekommt Englisch.
`LIBREPHOTOS_LANGUAGE=en` oder `=de` überschreibt das. Die Sprache von LibrePhotos selbst steht in den **Einstellungen**, und die Logs
bleiben auf Englisch. Bis 1.7.0 gab es das alles nur auf Englisch. So fügst du eine Sprache hinzu:
[Texte außerhalb der Web-App](../development/contribution/app-texts.md).

### Wo was liegt {#where-things-go}

| Was | Wo |
| --- | --- |
| Die App | `/Applications/LibrePhotos Server.app` |
| Die Datenbank, Vorschaubilder, Modelle, geheimer Schlüssel | `~/Library/Application Support/LibrePhotos` |
| Logs (`console.log`, `update.log`, ...) | `~/Library/Application Support/LibrePhotos/logs` |
| <Since version="1.8.0" /> Der Port, den es nutzt, wenn 8000 belegt ist | `web-port.json` im Datenordner (siehe [Einen anderen Port nutzen](#using-another-port)) |
| <Since version="1.8.0" /> Was LibrePhotos ohne Passwort in deinem Browser öffnet; bei jedem Start neu | `open.key` im Datenordner (siehe [Ohne Passwort](../user-guide/other-devices.md#without-a-password)) |
| <Since version="1.8.0" /> Die Anmeldung und die Websitedaten des [Fensters](#app-window) | `~/Library/WebKit/com.librephotos.server` und `~/Library/HTTPStorages/com.librephotos.server`, die macOS für die App aufbewahrt |
| Beim Start des Computers öffnen | `~/Library/LaunchAgents/com.librephotos.server.plist` |
| Deine Fotos | dort, wo sie sind; LibrePhotos verschiebt oder kopiert sie nicht |

Die App schreibt nie in ihr eigenes Bundle, damit ihre Code-Signatur gültig bleibt. `--data-dir` wählt
einen anderen Datenordner, zum Beispiel auf einem externen Laufwerk (siehe [Einen Befehl ausführen](#running-a-command)).

**Beim Start des Computers öffnen** ist ein Launch Agent, `~/Library/LaunchAgents/com.librephotos.server.plist`. macOS
listet ihn unter **Systemeinstellungen > Allgemein > Anmeldeobjekte & Erweiterungen** als **LibrePhotos Server** auf. Er startet die
App mit dem Datenordner, mit dem sie läuft. Ist LibrePhotos schon offen, wenn das Anmeldeobjekt läuft, zählt macOS das als
erneutes Öffnen, sodass sich das Fenster öffnen kann.

### Einen Befehl ausführen {#running-a-command}

Das Programm in der App nimmt dieselben Optionen wie `librephotos.exe` unter Windows:

```bash
cd "/Applications/LibrePhotos Server.app/Contents/MacOS"
./"LibrePhotos Server" --help
./"LibrePhotos Server" manage createadmin admin admin@example.com
./"LibrePhotos Server" --data-dir "/Volumes/Photos/LibrePhotos" run
./"LibrePhotos Server" run --browser-tab
./"LibrePhotos Server" start-at-login on
"/Volumes/LibrePhotos Server/LibrePhotos Server.app/Contents/MacOS/LibrePhotos Server" install
```

Beende die App zuerst über die Menüleiste, wenn du sie von Hand startest, oder nutze einen anderen Datenordner.
`manage <command>` führt jeden `manage.py`-Befehl mit demselben Datenordner aus. Optionen wie
`--data-dir` stehen vor `manage`. `start-at-login` nimmt `on`, `off` oder `status`.

<Since version="1.9.0" /> `install`, aus der App auf dem Disk-Image gestartet, macht dasselbe wie **Installieren**, aber ohne
zu fragen: Es kopiert die App nach `/Applications`, oder nach `~/Applications`, wenn du dort nicht schreiben darfst,
öffnet sie und wirft das Disk-Image aus. Eine ältere Version dort wird zu `LibrePhotos Server.app-old`. Solange diese
ältere Version geöffnet ist, tut es nichts.

<Since version="1.8.0" /> `run --browser-tab` oder die Umgebungsvariable `LIBREPHOTOS_OPEN_IN=browser` öffnet LibrePhotos
in einem Tab deines Webbrowsers statt in [einem eigenen Fenster](#app-window). Damit das bei jedem Start gilt, führe
`launchctl setenv LIBREPHOTOS_OPEN_IN browser` aus und öffne die App noch einmal. Das gilt, bis du dich abmeldest.

Nicht in der Liste der Ordner angeboten werden die Ordner von macOS, `~/Library` und der Datenordner von LibrePhotos selbst.
Ein Ordner in `~/Library` lässt sich trotzdem eintippen, zum Beispiel ein Cloud-Laufwerk in `~/Library/CloudStorage`. Um nur einen
Ordner und das, was darin ist, zu erlauben, starte die App mit `--photos`, zum Beispiel `--photos "/Volumes/Photos"`. Bis 1.7.0 konnten ohne `--photos` nur
Ordner im Benutzerordner gewählt werden.

### Einen anderen Port nutzen {#using-another-port}

LibrePhotos zeigt seine Seiten auf Port 8000. <Since version="1.8.0" /> Nutzt ein anderes Programm diesen
Port, nimmt LibrePhotos von selbst einen freien, öffnet die richtige Adresse und behält diesen Port für das
nächste Mal. Ist Port 8000 wieder frei, antwortet LibrePhotos auf beiden, sodass jedes Lesezeichen, das du gespeichert hast,
funktioniert. [Wie der Port gewählt wird](windows-administrators.md#using-another-port), ist dasselbe wie unter Windows. Bis 1.7.0
startete LibrePhotos nicht, solange ein anderes Programm Port 8000 nutzte.

Um den Port selbst zu wählen, zum Beispiel für ein Lesezeichen, das sich nie ändern darf:

```bash
"/Applications/LibrePhotos Server.app/Contents/MacOS/LibrePhotos Server" run --port 8080
```

LibrePhotos ersetzt nie einen Port, den du angegeben hast: Ist er belegt, sagt LibrePhotos das und startet nicht.
Mit `--host 0.0.0.0` und ohne `--port` nutzt es immer 8000, weil
die anderen Geräte diese Adresse haben.

Die Dienste haben auf diesem Mac eigene Ports, ab 8001 aufwärts. Die Variablen `SIDECAR_PORT_*` in den
[Umgebungsvariablen](environment-variables.md) verschieben sie.

### Mit Homebrew {#homebrew}

Das Repository hat ein Homebrew-Cask, `deploy/homebrew/librephotos-server.rb`. Es installiert das Disk-Image
in `/Applications`, und `brew uninstall --cask librephotos-server` entfernt die App, ihre ältere
Kopie und das Anmeldeobjekt, während `--zap` auch die Bibliothek löscht. Es ist noch in keinem
Tap veröffentlicht, installiere es also aus der Datei. Das Cask
sagt `auto_updates true`: Die App [aktualisiert sich selbst](#update-from-the-app), und `brew upgrade` lässt sie
in Ruhe.

### Die Dateien eines Updates {#update-files}

LibrePhotos lädt die Version von GitHub herunter und prüft sie mit der `SHA256SUMS-macos-arm64` der Version. Neben
der App (in `/Applications` oder wo du sie hingelegt hast):

- Der Download kommt in `LibrePhotos Server.app-1.8.0.partial` und wird in
  `LibrePhotos Server.app-1.8.0` entpackt, mit einer kleinen `LibrePhotos Server.app-1.8.0.librephotos-update.json`
  daneben, die sagt, dass er geprüft wurde. Beides ist für macOS keine App, also taucht keines davon in Launchpad auf.
  <Since version="1.8.0" /> Die Datei `.librephotos-update.json` wird geschrieben, bevor die entpackte App ihren
  Namen bekommt. Wenn du LibrePhotos in diesem Moment beendest, bleibt also keine `LibrePhotos Server.app-1.8.0` mehr übrig, die jeder
  spätere Versuch als „im Weg“ ablehnte, bis du sie von Hand gelöscht hast (bis 1.7.0).
- Bei **Neu starten und aktualisieren** wird `LibrePhotos Server.app` in `LibrePhotos Server.app-old` umbenannt und
  die neue Kopie in `LibrePhotos Server.app`. Das Dock, Launchpad und das Anmeldeobjekt starten weiter
  denselben Pfad.
- `LibrePhotos Server.app-old` bleibt als Weg [zurück zur vorherigen Version](#going-back). Die
  vom Update davor wird gelöscht, sobald die neue Version antwortet, aber nur, wenn sie nichts
  außer dieser Version enthält. Jedes Update schreibt `update.log` in den Ordner mit den Logs.

### Das Deinstallationsprogramm {#uninstaller}

Die App hat ein Deinstallationsprogramm, das LibrePhotos beendet, die App, ihre älteren Kopien daneben und
das Anmeldeobjekt entfernt und deine Bibliothek behält:

```bash
"/Applications/LibrePhotos Server.app/Contents/Resources/uninstall.sh"
```

Füge `--delete-data` hinzu, um auch die Bibliothek in `~/Library/Application Support/LibrePhotos` zu löschen.

### Deinen Download prüfen {#checking-your-download}

Jede Version enthält das Disk-Image als `LibrePhotos-Server-macos-arm64.dmg` und als
`LibrePhotos-Server-<version>-macos-arm64.dmg`, die Zip-Datei, die der eingebaute Updater herunterlädt
(`librephotos-macos-arm64.zip`), und `SHA256SUMS-macos-arm64`. Im Terminal, im Ordner mit dem Download und
`SHA256SUMS-macos-arm64` aus derselben Version:

```bash
shasum -a 256 -c SHA256SUMS-macos-arm64 --ignore-missing
```

`OK` hinter dem Dateinamen bedeutet, dass es die Datei ist, die die Version hat.

### Von Docker umsteigen {#coming-from-docker}

Es gibt keinen Import aus einer Docker-Installation. Die Standard-Docker-Installation hält ihre Bibliothek in
PostgreSQL, die Mac-App in SQLite, und die Datenbank speichert die Pfade der Fotos so, wie der Container sie sieht
(`/data/...`), nicht wie dein Mac. Du kannst LibrePhotos weiter in Docker Desktop betreiben oder
in der Mac-App mit einer leeren Bibliothek anfangen und dieselben Ordner noch einmal scannen: Fotos, Daten, Orte,
Dinge und Gesichter kommen aus den Dateien zurück, aber Alben, Namen von Gesichtern, Favoriten und andere in
LibrePhotos gemachte Änderungen nicht.

### Intel-Macs und der Mac App Store {#limits}

Es gibt keinen Build für Intel-Macs: ONNX Runtime, das die Modelle für maschinelles Lernen ausführt, und die RAW-Decoder- und Kryptografie-Pakete, die LibrePhotos nutzt, veröffentlichen dafür keine Pakete mehr.

LibrePhotos Server ist nicht im Mac App Store und ist dort auch nicht geplant. Apps dort müssen in
Apples Sandbox laufen. Sie lässt eine App nur Ordner lesen, die du jedes Mal in ihrem eigenen Dialog wählst, Apps können sich nicht
selbst aktualisieren, und sie dürfen die Modelle für maschinelles Lernen nach der Installation nicht herunterladen. Der ffmpeg-Build, den LibrePhotos mitliefert, steht unter der GPL, und die Bedingungen des App Store erlauben die GPL nicht.

### Selbst bauen {#building-it-yourself}

Siehe [die Seite für Entwickler](../development/contribution/backend/macos-app.md).
