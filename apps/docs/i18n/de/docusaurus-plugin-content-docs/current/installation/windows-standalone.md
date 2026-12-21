---
title: "LibrePhotos für Windows"
description: "LibrePhotos für Windows, Schritt für Schritt: installieren, der erste Start, wo das Programm ist, beenden, dein Fotoordner, aktualisieren, sichern und entfernen. Für Administratoren: die Zip-Datei, Befehle, Ports und Dateien."
sidebar_position: 5
---

:::tip Download
<Since version="1.7.0" /> [**LibrePhotos für Windows herunterladen**](https://github.com/LibrePhotos/librephotos/releases/latest/download/LibrePhotos-Setup.exe)
(`LibrePhotos-Setup.exe`, für 64-Bit-Windows 10 und 11). Du brauchst dafür keine Administratorrechte.

Es gibt auch eine Zip-Datei ohne Installationsprogramm, siehe [LibrePhotos aus der Zip-Datei starten](windows-administrators.md#running-it).
:::

## Was ist das? {#what-is-it}

LibrePhotos für Windows ist ein Programm für deinen eigenen PC. Es liest deine Fotos, erkennt, was auf ihnen zu sehen
ist, und lässt dich in ihnen suchen, zum Beispiel nach „Hund“ oder „Strand“.

Du benutzt LibrePhotos in einem eigenen Fenster. Das Fenster zeigt LibrePhotos so, wie es ein Webbrowser tut: Deine
Fotos bleiben auf deinem PC, und LibrePhotos lädt sie nicht hoch. Wenn du das Fenster schließt, läuft LibrePhotos im
Hintergrund weiter, mit einem kleinen Symbol im Infobereich der Taskleiste unten rechts auf dem Bildschirm, siehe [Wo
ist LibrePhotos?](#tray)

Wenn du nur die Bilder in deinen Ordnern ansehen willst und nicht danach suchen, was auf ihnen zu sehen ist, reicht
[LibrePhotos Viewer](../user-guide/desktop/index.md). [Welches Programm brauche ich?](/download) hilft dir bei der
Wahl.

## Wie installiere ich es? {#installing}

<Since version="1.7.0" /> Das Installationsprogramm legt LibrePhotos in dein eigenes Benutzerkonto. Es braucht keine
Administratorrechte und ändert nichts für die anderen Benutzer des PCs.

1. Lade `LibrePhotos-Setup.exe` herunter (siehe oben). Die Datei ist etwa 110 MB groß.
2. Doppelklicke auf die Datei. Windows zeigt vielleicht **Der Computer wurde durch Windows geschützt**, weil das
   Installationsprogramm noch nicht signiert ist: Klicke auf **Weitere Informationen** und dann auf **Trotzdem
   ausführen**.
3. Wähle, wie du LibrePhotos öffnen willst. **LibrePhotos-Symbol auf den Desktop legen** ist angekreuzt,
   **LibrePhotos beim Start des Computers von selbst öffnen** nicht. Klicke auf **Installieren**.
4. Lass **LibrePhotos jetzt öffnen** angekreuzt und klicke auf **Fertigstellen**. LibrePhotos öffnet sich in
   seinem Fenster, siehe [Was passiert, wenn ich es zum ersten Mal öffne?](#first-start)

Das Installationsprogramm spricht die Sprache von Windows, bisher Englisch, Deutsch oder Französisch.

## Was passiert, wenn ich es zum ersten Mal öffne? {#first-start}

LibrePhotos öffnet sich von selbst. Der erste Start dauert ein oder zwei Minuten. Die Seite sagt
**LibrePhotos wird vorbereitet** und wird zu LibrePhotos, wenn es fertig ist.

![Die Seite, die LibrePhotos beim ersten Start zeigt: LibrePhotos wird vorbereitet. Das ist der erste Start. Er dauert ein bis zwei Minuten. Danach öffnet sich LibrePhotos hier von selbst.](/img/guide/first-start-getting-ready.webp)

Wenn die Seite etwas anderes sagt, siehe [Was ist, wenn es nicht startet?](#if-it-does-not-start)

<Since version="1.8.0" /> Dann stellt LibrePhotos dir drei kurze Fragen:

1. Was du mit deinen Fotos machen möchtest.
2. Wie du heißt. Auf deinem eigenen PC brauchst du kein Passwort, siehe [Brauche ich ein
   Passwort?](../user-guide/other-devices.md#without-a-password)

   ![Die zweite Frage: Wie heißt du? LibrePhotos öffnet deine Fotos auf diesem Computer ohne Passwort. Ein Feld mit dem Namen Anna, der Link Windows jedes Mal fragen lassen, wer ich bin, und die Schaltflächen Zurück und Weiter.](/img/guide/first-start-name.webp)

3. Wo deine Fotos sind, siehe [Welchen Ordner wähle ich?](#photo-folder)

<Since version="1.8.0" /> LibrePhotos liest dann deine Fotos. Die ersten erscheinen nach ein paar Sekunden, die
anderen folgen von selbst. Du kannst sie ansehen, während es liest. [Erste
Schritte](../user-guide/first-steps.md#first-time-setup-wizard) sagt mehr zu den Fragen.

Um zu erkennen, was auf deinen Fotos zu sehen ist, lädt LibrePhotos einmalig etwa 650 MB herunter. Dafür brauchst du
eine Internetverbindung. Danach kannst du oben in das Suchfeld eintippen, was du suchst:

<Screenshot id="search-results" />

## Wo ist LibrePhotos? Ich sehe kein Fenster. {#tray}

LibrePhotos läuft im Hintergrund. Sein Symbol ist im Infobereich der Taskleiste, unten rechts auf dem Bildschirm neben der Uhr.
Windows 11 versteckt ein neues Symbol vielleicht hinter dem Pfeil **^** (**Ausgeblendete Symbole anzeigen**). Ziehe es
von dort auf die Taskleiste, damit du es im Blick behältst.

Klicke auf das Symbol, um deine Fotos zu öffnen. Klicke mit der rechten Maustaste darauf, um sein Menü zu öffnen:

| Menüpunkt | Was er macht |
|---|---|
| Die graue erste Zeile | Was LibrePhotos gerade macht |
| **Meine Fotos öffnen** (auch ein einfacher Klick) | Öffnet das [Fenster von LibrePhotos](#app-window) oder holt es nach vorn |
| <Since version="1.8.0" /> **Im Browser öffnen** | Öffnet LibrePhotos stattdessen in einem Tab deines Webbrowsers |
| Ein Update, wenn es eins gibt | [Updates von LibrePhotos aus](#update-from-the-app) |
| **Beim Start des Computers öffnen** | Angekreuzt, wenn LibrePhotos sich von selbst öffnet, nachdem du dich bei Windows angemeldet hast |
| **Hilfe** | Öffnet diese Seite |
| **Mehr** | **Nach Updates suchen** (siehe [Woher weiß ich, dass es ein Update gibt?](#update-notifications)), **Datenordner öffnen** und **Protokolle öffnen** |
| **LibrePhotos beenden** | Siehe [Wie beende ich LibrePhotos?](#quitting) |

<Since version="1.4.0" /> Das Symbol erscheint, sobald LibrePhotos startet. Während es startet, sagt die erste Zeile
seines Menüs, was es gerade macht: **Startet...**, nach einem Update **Datenbank wird aktualisiert (3 von 7)**,
**Dienste werden gestartet...** und schließlich **LibrePhotos läuft**. Beim ersten Start nach einem Update zeigt
LibrePhotos außerdem eine Benachrichtigung, weil das Aktualisieren der Datenbank ein paar Minuten dauern kann.

## Warum ein eigenes Fenster? {#app-window}

<Since version="1.8.0" /> LibrePhotos öffnet sich in einem eigenen Fenster, mit dem LibrePhotos-Symbol in der
Taskleiste und ohne Adressleiste, Tabs und Lesezeichen eines Browsers. Das Fenster ist ein App-Fenster von Microsoft
Edge, das zu Windows gehört. Ohne Edge nimmt LibrePhotos Google Chrome oder Brave, und ohne alle drei einen Tab deines
Webbrowsers.

Das Fenster hat seine eigene Anmeldung und seine eigenen Einstellungen, getrennt von deinem Browser. Es ändert nichts
an deinem Browser, seinen Lesezeichen oder seinem Verlauf, und es wird nicht dein Standardbrowser. Das Fenster zu
schließen beendet LibrePhotos nicht: Klicke auf das Symbol im Infobereich der Taskleiste, um es wieder zu öffnen. Wenn
du LibrePhotos beendest, schließt sich auch das Fenster.

Um LibrePhotos einmal in einem Tab deines Browsers zu benutzen, wähle **Im Browser öffnen** im [Menü des Symbols im
Infobereich der Taskleiste](#tray). Damit sich LibrePhotos immer in einem Tab öffnet, starte `librephotos.exe run --browser-tab` oder
setze die Umgebungsvariable `LIBREPHOTOS_OPEN_IN` auf `browser`, siehe [Optionen](windows-administrators.md#options).

## Wie beende ich LibrePhotos? {#quitting}

<Since version="1.8.0" /> Klicke oben rechts in LibrePhotos auf den runden Knopf mit deinen Initialen und wähle
**LibrePhotos beenden**:

<Screenshot id="account-menu" />

Die Seite sagt dann **LibrePhotos ist geschlossen** und wie du es wieder öffnest. Lass sie ruhig offen: Sie geht von
selbst weiter, sobald LibrePhotos wieder läuft. LibrePhotos fragt zuerst, wenn es noch an deinen Fotos arbeitet oder
wenn noch Fotos hochgeladen werden. Nur Admins, zum Beispiel die Person, die LibrePhotos eingerichtet hat, sehen den
Eintrag, und nur in einem Browser auf diesem PC.

**LibrePhotos beenden** im [Menü des Symbols im Infobereich der Taskleiste](#tray) macht dasselbe. Das Fenster oder den Browser zu schließen beendet LibrePhotos nicht.

Das Beenden kann bis zu einer halben Minute dauern, während LibrePhotos an einem Foto arbeitet. Das Symbol im
Infobereich der Taskleiste sagt **Wird beendet...**, bis es fertig ist, und LibrePhotos macht mit dieser Arbeit beim nächsten Start
weiter.

## Wie öffne ich es wieder? {#opening-again}

Doppelklicke auf das LibrePhotos-Symbol auf deinem Desktop, oder öffne das Startmenü, tippe `LibrePhotos` und drücke
die Eingabetaste. Es öffnet das Fenster mit deinen Fotos oder holt es nach vorn. Das geht auch, während LibrePhotos schon offen ist. Wenn du es
öffnest, während es sich beendet, wartet es darauf und startet dann.

### Was ist, wenn ich ein Lesezeichen öffne, während LibrePhotos geschlossen ist? {#bookmark}

<Since version="1.8.0" /> Wenn du ein Lesezeichen von LibrePhotos öffnest, während es nicht offen ist, sagt die Seite
**LibrePhotos ist geschlossen** und wie du es öffnest. Öffne LibrePhotos, dann geht die Seite von selbst weiter. Wenn
Windows jedes Mal fragt, wer du bist, bestätige es in dem Fenster, das sich öffnet. Die alte Seite geht danach weiter.
Das klappt in einem Browser auf diesem PC, in dem ein Admin LibrePhotos schon einmal geöffnet hat. Jeder andere
Browser zeigt seine eigene Fehlerseite.

Wenn später ein anderes Programm die Adresse benutzt, zeigt der Browser dieses Programm, und die Seite von LibrePhotos
ist für immer weg. Nachdem du LibrePhotos deinstalliert hast, sagt der Browser an der alten Adresse weiter
**LibrePhotos ist geschlossen**, solange niemand sonst sie benutzt. Lösche das Lesezeichen oder die Website-Daten von
`127.0.0.1` in den Einstellungen des Browsers, um das loszuwerden.

## Soll LibrePhotos mit meinem Computer starten? {#open-at-start}

<Since version="1.8.0" /> LibrePhotos öffnet sich nicht von selbst, außer du willst es. Wenn es zum zweiten Mal
geöffnet wird und Fotos hat, fragt es einmal: **LibrePhotos beim Start des Computers von selbst öffnen?** Wähle
**Ja**, dann ist LibrePhotos bereit, sobald du es öffnest. Es bleibt im Hintergrund und öffnet kein Fenster, deshalb
fragt auch Windows nichts, bis du LibrePhotos selbst öffnest. Es fragt nicht noch einmal, und gar nicht, wenn du es im
Installationsprogramm eingeschaltet hast.

Du kannst es jederzeit ändern: in der **Administration** unter **Seiteneinstellungen** (**LibrePhotos beim Start
dieses Computers von selbst öffnen**), im [Menü des Symbols im Infobereich der Taskleiste](#tray) oder unter **Einstellungen > Apps >
Autostart** in Windows. Die Frage und der Schalter werden nur einem Admin gezeigt, in einem Browser auf dem PC, auf dem
LibrePhotos läuft.

## Welchen Ordner wähle ich? {#photo-folder}

<Since version="1.8.0" /> Die Liste zeigt deinen Ordner Bilder, jedes angeschlossene Laufwerk mit seinem Namen, zum
Beispiel **Photos (E:)**, deine Ordner Desktop, Dokumente und Downloads und darunter die anderen Ordner deines
Benutzerordners unter **Weitere Ordner von** und deinem Namen. Klicke auf den Ordner mit deinen
Fotos. Die Ordner darin sind eingeschlossen. Klicke auf den Pfeil vor einem Ordner, um die Ordner darin zu sehen.

<Since version="1.10.0" /> Als Letztes steht in der Liste das Laufwerk, auf dem Windows ist, zum Beispiel
**Windows (C:)**. Klicke darauf, um seine Ordner zu sehen, und dann auf den mit deinen Fotos, zum Beispiel `C:\Photos`.

![Frage 3 von 3, Wo sind deine Fotos? Die Liste zeigt Bilder, die Laufwerke Data (D:) und Photos (E:), Desktop, Dokumente, Downloads, Weitere Ordner von Anna und Windows (C:), mit dem Hinweis: Sind deine Fotos auf einem externen Laufwerk? Schließe es an. Es erscheint hier.](/img/guide/choose-photo-folder.webp)

Du kannst später einen anderen Ordner wählen: Klicke auf den runden Knopf mit deinen Initialen, wähle
**Einstellungen** und klicke unter **Konto und Fotoordner** auf **Anderen Ordner wählen**. Es zeigt dieselbe Liste. Das
geht auch, während das Laufwerk mit dem alten Ordner nicht angeschlossen ist.

Ein Netzlaufwerk erscheint, sobald es einen Laufwerksbuchstaben hat (Explorer → **Dieser PC** → **Netzlaufwerk
verbinden**). Die Ordner von Windows und von deinen Programmen und `AppData` werden nicht angeboten, siehe
[Ordner, die LibrePhotos nicht anbietet](windows-administrators.md#photos-option).

### Meine Fotos sind auf einem externen Laufwerk {#external-drive}

<Since version="1.8.0" /> Schließe das Laufwerk an. Es erscheint nach ein paar Sekunden in der Liste. Klicke auf den
Ordner mit deinen Fotos darauf.

Du kannst das Laufwerk danach abziehen. Du kannst deine Fotos weiterhin durchsehen und durchsuchen, weil LibrePhotos
kleinere Kopien von ihnen auf deinem PC aufbewahrt. Nichts wird gelöscht. Wenn du das Laufwerk wieder anschließt,
bemerkt LibrePhotos das und fügt deine neuen Fotos von selbst hinzu. Wenn das Laufwerk einen anderen Buchstaben
bekommen hat, zum Beispiel F: statt E:, wechselt LibrePhotos von selbst dorthin oder fragt dich einmal: **Deine Fotos liegen
jetzt auf F:**, mit **Diesen Ordner verwenden**. Siehe [Fotos auf einem externen
Laufwerk](../user-guide/library.md#external-drive).

## Was ist, wenn es nicht startet? {#if-it-does-not-start}

<Since version="1.8.0" /> Die Seite in deinem Browser sagt, was passiert ist. Deine Fotos sind in allen diesen Fällen
sicher. LibrePhotos kennzeichnet seine eigenen JavaScript-Dateien richtig, auch wenn Windows für sie einen
anderen Typ eingetragen hat, sodass ein solcher Windows-Eintrag keine leere Seite mehr hinterlässt. Du musst
nichts an der Registry ändern.

| Die Seite sagt | Was du tun kannst |
|---|---|
| **LibrePhotos konnte nicht starten** | Öffne LibrePhotos noch einmal, so wie beim letzten Mal. Dieselbe Seite geht dann von selbst weiter. Wenn sie es noch einmal sagt, starte den Computer neu und versuche es noch einmal. |
| **LibrePhotos ist nicht mehr geöffnet** | Es wurde geschlossen, oder es hat von selbst aufgehört. Öffne LibrePhotos noch einmal. |
| **Auf diesem Computer ist nicht genug Platz frei** | Lösche, was du nicht mehr brauchst, leere den Papierkorb und öffne LibrePhotos noch einmal. |
| **Ein anderes Programm ist im Weg** | Starte den Computer neu und öffne LibrePhotos, bevor du andere Programme öffnest. Wenn es so bleibt, siehe [Einen anderen Port benutzen](windows-administrators.md#using-another-port). |

Wenn keine Seite offen ist, sagt ein Meldungsfenster dasselbe. Du kannst LibrePhotos noch einmal öffnen, ohne das
Fenster vorher zu schließen.

Wenn es immer noch nicht startet, steht der Grund in einer Datei namens `console.log`:

1. Drücke **Windows-Taste + R**.
2. Füge `%LOCALAPPDATA%\LibrePhotos\logs` ein und drücke die Eingabetaste. Ein Ordner öffnet sich.
3. Öffne `console.log`. Der Grund steht weit unten. Wenn du LibrePhotos seitdem noch einmal geöffnet hast, steht er in
   `console.previous.log`.

Wenn du um Hilfe bittest, schicke das Ende dieser Datei mit deiner Frage. Lies es vorher: Es kann Namen deiner Fotos
und Ordner enthalten.

### Meine Videos haben keine Vorschaubilder {#videos-without-thumbnails}

<Since version="1.9.0" /> Wenn Windows ffmpeg blockiert, das Programm, mit dem LibrePhotos Vorschaubilder von Videos
macht, steht das einmal im Log: "Windows does not let ffmpeg run". Das war die intelligente App-Steuerung, eine
Richtlinie deiner Firma oder ein Virenscanner. Erlaube dort `ffmpeg_bin\ffmpeg.exe` im LibrePhotos-Ordner und
durchsuche deine Fotos dann noch einmal.

## Kann ich meine Fotos auf meinem Handy sehen? {#other-devices}

<Since version="1.8.0" /> LibrePhotos öffnet sich nur auf diesem PC, bis du andere hereinlässt. Für ein Handy, ein
Tablet oder einen anderen Computer in deinem Heimnetz:

1. <Since version="1.9.0" /> Klicke auf diesem PC oben rechts auf das Handy-Symbol (**Phone and family**, Handy und Familie). Bis 1.8.0 öffnest du
   **Kontomenü > Administration** und klickst unter **Handy und andere Geräte** auf **Zeig mir, wie**.
2. Wähle ein Passwort, wenn du keins hast, und klicke auf **Für andere Geräte öffnen**. Wenn Windows wegen des
   Netzwerks fragt, klicke auf **Zugriff zulassen**. Es verlangt vielleicht ein Administratorpasswort.
3. Richte die Kamera deines Handys auf den Code auf der Seite und melde dich mit deinem Namen und Passwort an. Die
   Seite sagt auch, wie du das [Handy sicherst](../user-guide/other-devices.md#back-up-your-phone).

Es bleibt so, auch wenn LibrePhotos mit Windows startet. Wenn das Handy sich nicht verbinden kann, ist das Netzwerk
in Windows oft auf **Öffentliches Netzwerk** gestellt. [Handy und andere Geräte](../user-guide/other-devices.md) sagt,
wie du das änderst, wie du LibrePhotos für andere Geräte wieder schließt und was du tust, wenn du dein Passwort
vergessen hast.

## Welche Sprache spricht es? {#language}

<Since version="1.8.0" /> Das Menü im Infobereich der Taskleiste, die Benachrichtigungen, die Meldungsfenster und die Seiten, die LibrePhotos
beim Start oder nach einem fehlgeschlagenen Start zeigt, benutzen die Anzeigesprache von Windows, bisher Englisch, Deutsch
oder Französisch. Jede andere Sprache bekommt Englisch. `LIBREPHOTOS_LANGUAGE=en`, `=de` oder `=fr` überschreibt das. Die Sprache von
LibrePhotos selbst steht in den **Einstellungen**. Die Protokolle bleiben auf Englisch. So fügst du eine Sprache hinzu: [Texte außerhalb der Web-App](../development/contribution/app-texts.md).

## Wie aktualisiere ich? {#updating}

Ein Update ersetzt den Programmordner und lässt den Datenordner in Ruhe: Deine Fotos, Alben, Personen, Benutzer und
Einstellungen sind danach noch alle da. LibrePhotos kann es selbst tun ([Update von LibrePhotos aus](#update-from-the-app));
[von Hand](windows-administrators.md#update-by-hand) geht es bei jeder Version.

### Wie aktualisiert sich LibrePhotos selbst? {#update-from-the-app}

<Since version="1.5.0" /> Wenn eine neuere Version erschienen ist (siehe [Wissen, wann es ein
Update gibt](#update-notifications)), lädt LibrePhotos sie herunter und startet darin neu. Die erste Version, die das
kann, ist 1.5.0: Um von 1.4.0 oder älter auf 1.5.0 zu kommen, aktualisiere einmal [von Hand](windows-administrators.md#update-by-hand).

1. [Sichere](#backing-up) die Datenbank, wenn du eine Kopie auf einem anderen Laufwerk haben willst. LibrePhotos legt
   selbst eine Kopie in `db\backups` an, bevor es die Datenbank aktualisiert.
2. Öffne im Browser die **Administration** und klicke auf der Karte **Update verfügbar** auf **Update herunterladen**.
   Oder klicke mit der rechten Maustaste auf das LibrePhotos-Symbol im Infobereich der Taskleiste und wähle **LibrePhotos 1.5.0
   herunterladen**.
3. LibrePhotos lädt die Version von GitHub herunter und läuft dabei weiter. Die Karte zeigt, wie weit es ist, und das
   Menü im Infobereich der Taskleiste sagt **1.5.0 wird heruntergeladen (42 %)**. Ein unterbrochener Download macht dort weiter, wo
   er aufgehört hat, wenn du es noch einmal versuchst.
4. Wenn die Karte sagt, dass das Update heruntergeladen und geprüft ist (und eine Benachrichtigung „LibrePhotos 1.5.0 ist
   bereit“ sagt), klicke auf der Karte auf **Neu starten und aktualisieren**, oder wähle im Menü im Infobereich der Taskleiste **Neu
   starten und auf 1.5.0 aktualisieren**. Wenn gerade ein Job wie ein Scan läuft, fragt LibrePhotos zuerst. Der
   Job geht nach dem Neustart weiter.
5. LibrePhotos beendet sich, legt die neue Version an ihren Platz und startet sie. Nach ein oder zwei Minuten (länger,
   wenn die Version die Datenbank aktualisiert) lädt sich die Seite im Browser von selbst auf der neuen Version neu.

Wenn die neue Version nicht startet, wird nichts gelöscht, und ein Meldungsfenster sagt, wo die alte Version liegt.
[Zurückgehen](#going-back) hat die Schritte.

Was ein Update auf deiner Festplatte macht, wie LibrePhotos den Download prüft und wann es sich nicht selbst
aktualisieren kann: [Was ein Update macht](windows-administrators.md#update-on-disk).

### Woher weiß ich, dass es ein Update gibt? {#update-notifications}

<Since version="1.5.0" /> LibrePhotos fragt einmal am Tag bei GitHub nach, ob eine neuere Version erschienen ist (was
dabei gesendet wird, steht unter [Nach neuen Versionen suchen](environment-variables.md#update-check)). Wenn eine da
ist und ihre `librephotos-windows-x64.zip` heruntergeladen werden kann:

- Eine Windows-Benachrichtigung sagt einmal pro Version „LibrePhotos 1.5.0 ist verfügbar“;
- das Menü im Infobereich der Taskleiste hat **LibrePhotos 1.5.0 herunterladen**, was [von LibrePhotos aus
  aktualisiert](#update-from-the-app) (wo LibrePhotos sich nicht selbst aktualisieren kann: **Update auf 1.5.0
  verfügbar...**, was diese Schritte öffnet);
- Admins sehen oben in der Administration eine Karte **Update verfügbar**, mit **Update herunterladen** (oder **So
  aktualisierst du die Windows-App**), **Versionshinweise** und **Diese Version überspringen**.

**Mehr** > **Nach Updates suchen** im Menü im Infobereich der Taskleiste fragt sofort nach und antwortet mit einer Benachrichtigung, auch wenn
LibrePhotos aktuell ist. Eine Version, die du auf der Seite der Administration übersprungen hast, wird nicht noch
einmal gemeldet. Die nächste schon. Um die Suche auszuschalten, schalte **Nach neuen Versionen suchen** unter
**Administration > Seiteneinstellungen** aus.

## Wie sichere ich meine Bibliothek? {#backing-up}

Die vollständigste Sicherung ist eine Kopie des ganzen Datenordners, `%LOCALAPPDATA%\LibrePhotos`. Er kann viele GB groß
sein, meist Vorschaubilder und Modelle für maschinelles Lernen, die LibrePhotos durch einen erneuten Scan neu erstellt
oder neu herunterlädt. Wenn das zu viel ist, sichere mindestens diese zwei, die sich durch nichts neu erstellen
lassen:

| Was | Warum |
|---|---|
| Der Ordner `db` | Die Datenbank: Benutzer, Alben, Personen und Gesichtsnamen, Favoriten, Bewertungen, Bildbeschreibungen, Einstellungen. |
| `protected_media\secret.key` (1.3.0 und älter: `logs\secret.key`) | Verschlüsselt das gespeicherte Passwort des E-Mail-Servers und die App-Passwörter von Nextcloud und signiert jede Anmeldung. Ohne ihn müssen sich alle neu anmelden, und diese Passwörter müssen neu eingegeben werden. |

Zwei kleine Ordner in `protected_media` solltest du auch kopieren: `faces` (die Gesichtsbilder, die unter Personen
angezeigt werden) und `avatars` (Profilbilder).

### Eine Sicherung machen {#making-a-backup}

1. Klicke mit der rechten Maustaste auf das LibrePhotos-Symbol im Infobereich der Taskleiste und wähle **Mehr** > **Datenordner
   öffnen**. (Ohne das Symbol: Tippe `%LOCALAPPDATA%\LibrePhotos` in die Adressleiste des Explorers und drücke die
   Eingabetaste.)
2. Klicke wieder mit der rechten Maustaste auf das Symbol und wähle **LibrePhotos beenden**. Warte, bis es
   verschwindet: Eine Kopie der Datenbank, die du machst, während LibrePhotos läuft, kann unvollständig sein.
3. Kopiere den Ordner `db` mit allem, was darin ist, an einen sicheren Ort, zum Beispiel auf ein externes Laufwerk:
   Klicke mit der rechten Maustaste auf `db`, wähle **Kopieren**, öffne den Zielordner und drücke Ctrl+V. Wenn darin
   Dateien namens `librephotos.sqlite3-wal` oder `librephotos.sqlite3-shm` sind, gehören sie zur Datenbank und müssen
   auch kopiert werden.
4. Öffne `protected_media` und kopiere `secret.key` an denselben sicheren Ort, und die Ordner `faces` und `avatars`,
   wenn du sie haben willst. Bei 1.3.0 oder älter liegt `secret.key` stattdessen in `logs`.
5. Starte LibrePhotos wieder.

Für die vollständige Sicherung kopiere in Schritt 3 stattdessen den ganzen Ordner `LibrePhotos` und lass Schritt 4
aus.

<Since version="1.4.0" /> Die automatischen Kopien in `db\backups` werden auf demselben Laufwerk wie die Datenbank
angelegt. Sie helfen deshalb nach einem fehlgeschlagenen Update, aber nicht, wenn das Laufwerk ausfällt. Siehe
[Automatische Sicherungen](upgrading.md#sqlite-backups).

### Wie spiele ich eine Sicherung zurück? {#restoring}

1. Beende LibrePhotos (Infobereich der Taskleiste: **LibrePhotos beenden**).
2. Öffne den Datenordner (`%LOCALAPPDATA%\LibrePhotos`) und benenne den Ordner `db` in `db-broken` um.
3. Kopiere den Ordner `db` aus deiner Sicherung in den Datenordner.
4. Kopiere `secret.key` aus deiner Sicherung nach `protected_media` und ersetze damit den dortigen, und die Ordner
   `faces` und `avatars`, wenn du sie gesichert hast. Wenn du zu 1.3.0 oder älter zurückgehst, kopiere `secret.key`
   stattdessen nach `logs`, als `logs\secret.key`: Diese Versionen suchen ihn dort.
5. Starte die Version, mit der du die Sicherung gemacht hast (oder eine neuere, die die Datenbank erneut
   aktualisiert). Versionen nach 1.3.0 weigern sich zu starten, wenn eine neuere Version die Datenbank aktualisiert
   hat, siehe [Zu einer älteren Version zurückgehen](upgrading.md#downgrade).
6. Wenn alles funktioniert, lösche `db-broken`.

Um eine vollständige Sicherung zurückzuspielen, beende LibrePhotos, benenne den Datenordner `LibrePhotos` in
`LibrePhotos-broken` um und kopiere deine Sicherung an seine Stelle.

Wenn du stattdessen eine der automatischen Kopien aus `db\backups` zurückspielen willst, siehe [Eine Sicherung
zurückspielen](upgrading.md#restore) auf der Seite Aktualisieren.

### Wie gehe ich zur vorherigen Version zurück? {#going-back}

Die vorherige Version liegt in `librephotos-old` neben dem Programmordner, egal ob du [von
LibrePhotos aus](#update-from-the-app) oder [von Hand](windows-administrators.md#update-by-hand) aktualisiert hast.

1. Beende LibrePhotos.
2. Benenne in `C:\Users\<you>\LibrePhotos-app` (bei der installierten Version: `%LOCALAPPDATA%\Programs\LibrePhotos`)
   den neuen Ordner `librephotos` in `librephotos-new` um und `librephotos-old` zurück in `librephotos`. <Since
   version="1.7.0" /> **Einstellungen > Apps > Installierte Apps** zeigt die Version, zu der du zurückgegangen bist,
   sobald sie gestartet ist.
3. Wenn die neue Version die Datenbank aktualisiert hat, spiele die Datenbank von vor dem Update zurück: [deine eigene
   Sicherung](#restoring) oder die neueste automatische Kopie in `db\backups`, die nach der neuen Version benannte
   ([Eine Sicherung zurückspielen](upgrading.md#restore)). Eine ältere Version kann nicht auf einer Datenbank laufen,
   die eine neuere aktualisiert hat: Versionen nach 1.3.0 weigern sich zu starten und sagen es, 1.3.0 und älter
   starten, scheitern aber später.
4. Wenn du zu 1.3.0 oder älter zurückgehst und die neue Version den geheimen Schlüssel verschoben hat, kopiere
   `protected_media\secret.key` nach `logs\secret.key`.
5. Starte `librephotos.exe` im Ordner `librephotos`.

Änderungen, die du mit der neueren Version gemacht hast (benannte Gesichter, bearbeitete Alben), sind nicht in der
alten Datenbank. Der nächste Scan findet Fotos, die seitdem hinzugekommen sind.

## Wie entferne ich LibrePhotos? {#uninstalling}

<Since version="1.7.0" /> Die installierte Version:

1. Beende LibrePhotos (Infobereich der Taskleiste: **LibrePhotos beenden**).
2. Öffne **Einstellungen > Apps > Installierte Apps**, klicke neben **LibrePhotos** auf **...** und wähle
   **Deinstallieren** (Windows 10: **Einstellungen > Apps**, klicke auf **LibrePhotos**, dann auf
   **Deinstallieren**).
3. Das Deinstallationsprogramm entfernt den Programmordner `%LOCALAPPDATA%\Programs\LibrePhotos` (mit `librephotos-old`
   und einem heruntergeladenen Update darin), die Verknüpfungen im Startmenü und auf dem Desktop und den Start bei der
   Anmeldung. Dann fragt es, ob es auch deine Bibliothek in `%LOCALAPPDATA%\LibrePhotos` löschen soll. Es behält sie,
   außer du klickst auf **Ja**, und es löscht nie einen eigenen Datenordner (`--data-dir`): Lösche den selbst, wenn du
   ihn nicht mehr willst, wie in Schritt 3 unten.

Die Zip-Datei installiert nichts außerhalb ihres Ordners: keinen Eintrag im Startmenü, keinen Dienst und keine
Einstellungen in der Registry. So entfernst du sie:

1. Beende LibrePhotos (Infobereich der Taskleiste: **LibrePhotos beenden**).
2. Lösche den Programmordner, zum Beispiel `C:\Users\<you>\LibrePhotos-app` (mit `librephotos` und einem eventuellen
   `librephotos-old` darin), und die Verknüpfungen, die du dorthin angelegt hast.
3. Nur wenn du deine Bibliothek nicht behalten willst: Lösche den Datenordner, `%LOCALAPPDATA%\LibrePhotos` (oder den
   Ordner, den du mit `--data-dir` angegeben hast). Er enthält die Datenbank, Vorschaubilder, Modelle und Protokolle
   und kann viele GB groß sein. [Sichere ihn](#backing-up) vorher, wenn du deine Alben, Personen und Einstellungen
   vielleicht zurückhaben willst: Wenn du ihn behältst, übernimmt eine spätere Installation die Bibliothek so, wie du
   sie verlassen hast.

Deine Fotos in deinen eigenen Ordnern werden von alldem nicht berührt.

## Für Administratoren {#administrators}

Wie LibrePhotos für Windows funktioniert, es aus der Zip-Datei starten, von Hand aktualisieren, die Dateien und
Prozesse, Optionen und Ports: [LibrePhotos für Windows: für Administratoren](windows-administrators.md).

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Was ist das?](#what-is-it): LibrePhotos öffnete sich in einem Tab deines Webbrowsers.
- [Wie installiere ich es?](#installing): Das Symbol auf dem Desktop war aus, wenn du es nicht angekreuzt hast. Die beiden Möglichkeiten hießen **Create a desktop shortcut** (Desktopverknüpfung erstellen) und **Start LibrePhotos when I sign in to Windows** (LibrePhotos starten, wenn ich mich bei Windows anmelde), und das Installationsprogramm gab es nur auf Englisch.
- [Was passiert, wenn ich es zum ersten Mal öffne?](#first-start): Auf der Seite stand beim ersten Start „LibrePhotos is updating“ (LibrePhotos wird aktualisiert).
- [Wo ist LibrePhotos? Ich sehe kein Fenster.](#tray): Das Menü hatte weder **Beim Start des Computers öffnen** noch **Hilfe**. **Meine Fotos öffnen** hieß **Open LibrePhotos** (LibrePhotos öffnen), und die Punkte von **Mehr** standen im Menü selbst.
- [Wie beende ich LibrePhotos?](#quitting): **LibrePhotos beenden** im Menü des Symbols war der einzige Weg, LibrePhotos zu beenden.
- [Wie beende ich LibrePhotos?](#quitting): Das Symbol verschwand sofort, während LibrePhotos noch beendet wurde.
- [Welchen Ordner wähle ich?](#photo-folder): Es konnten nur Ordner in deinem Benutzerordner gewählt werden, außer du hast LibrePhotos mit `--photos` gestartet.
- [Was ist, wenn es nicht startet?](#if-it-does-not-start): Eine Seite, die schon offen war, sagte weiter „LibrePhotos is starting“ (LibrePhotos startet), wenn der Start fehlschlug oder LibrePhotos geschlossen wurde.
- [Kann ich meine Fotos auf meinem Handy sehen?](#other-devices): Für andere Geräte brauchte es eine Verknüpfung mit `run --host 0.0.0.0`, und der Start mit Windows hat sie ignoriert. Eine solche Verknüpfung funktioniert weiterhin.
- [Welche Sprache spricht es?](#language): Das Menü des Symbols, die Benachrichtigungen, die Meldungsfenster und die Startseiten gab es nur auf Englisch.
- [Wie aktualisiert sich LibrePhotos selbst?](#update-from-the-app): Ein langer Job konnte fehlschlagen, wenn LibrePhotos zum dritten Mal geschlossen wurde, während er lief.
