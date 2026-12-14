---
title: "LibrePhotos für Windows"
description: "LibrePhotos für Windows, Schritt für Schritt: installieren, der erste Start, wo das Programm ist, beenden, dein Fotoordner, aktualisieren, sichern und entfernen. Für Administratoren: die Zip-Datei, Befehle, Ports und Dateien."
sidebar_position: 5
---

:::tip Download
<Since version="1.7.0" /> [**LibrePhotos für Windows herunterladen**](https://github.com/LibrePhotos/librephotos/releases/latest/download/LibrePhotos-Setup.exe)
(`LibrePhotos-Setup.exe`, für 64-Bit-Windows 10 und 11). Du brauchst dafür keine Administratorrechte.

Es gibt auch eine Zip-Datei ohne Installationsprogramm, siehe [LibrePhotos aus der Zip-Datei starten](#running-it).
:::

## Was ist das? {#what-is-it}

LibrePhotos für Windows ist ein Programm für deinen eigenen PC. Es liest deine Fotos, erkennt, was auf ihnen zu sehen
ist, und lässt dich in ihnen suchen, zum Beispiel nach „Hund“ oder „Strand“.

Du benutzt LibrePhotos in einem eigenen Fenster. Das Fenster zeigt LibrePhotos so, wie es ein Webbrowser tut: Deine
Fotos bleiben auf deinem PC, und LibrePhotos lädt sie nicht hoch. Wenn du das Fenster schließt, läuft LibrePhotos im
Hintergrund weiter, mit einem kleinen Symbol im Infobereich der Taskleiste unten rechts auf dem Bildschirm, siehe [Wo
ist LibrePhotos?](#tray)

<Since version="1.8.0" /> Bis 1.7.0 öffnete sich LibrePhotos in einem Tab deines Webbrowsers, siehe [Warum ein eigenes
Fenster?](#app-window)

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

<Since version="1.8.0" /> Bis 1.7.0 war das Symbol auf dem Desktop aus, wenn du es nicht angekreuzt hast, und die
beiden Möglichkeiten hießen **Create a desktop shortcut** (Desktopverknüpfung erstellen) und **Start LibrePhotos when
I sign in to Windows** (LibrePhotos starten, wenn ich mich bei Windows anmelde). Das Installationsprogramm spricht die
Sprache von Windows, bisher Englisch oder Deutsch. Bis 1.7.0 gab es das nur auf Englisch.

## Was passiert, wenn ich es zum ersten Mal öffne? {#first-start}

LibrePhotos öffnet sich von selbst. Der erste Start dauert ein oder zwei Minuten. Die Seite sagt
**LibrePhotos wird vorbereitet** und wird zu LibrePhotos, wenn es fertig ist. <Since version="1.8.0" /> Bis 1.7.0
stand dort „LibrePhotos is updating“ (LibrePhotos wird aktualisiert).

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

Um zu erkennen, was auf deinen Fotos zu sehen ist, lädt LibrePhotos einmalig etwa 1 GB herunter. Dafür brauchst du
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

<Since version="1.8.0" /> Bis 1.7.0 hatte das Menü weder **Beim Start des Computers öffnen** noch **Hilfe**, **Meine
Fotos öffnen** hieß **Open LibrePhotos** (LibrePhotos öffnen), und die Punkte von **Mehr** standen im Menü selbst.

<Since version="1.4.0" /> Das Symbol erscheint, sobald LibrePhotos startet. Während es startet, sagt die erste Zeile
seines Menüs, was es gerade macht: **Startet...**, nach einem Update **Datenbank wird aktualisiert (3 von 7)**,
**Dienste werden gestartet...** und schließlich **LibrePhotos läuft**. Beim ersten Start nach einem Update zeigt
LibrePhotos außerdem eine Benachrichtigung, weil das Aktualisieren der Datenbank ein paar Minuten dauern kann.

## Warum ein eigenes Fenster? {#app-window}

<Since version="1.8.0" /> LibrePhotos öffnet sich in einem eigenen Fenster, mit dem LibrePhotos-Symbol in der
Taskleiste und ohne Adressleiste, Tabs und Lesezeichen eines Browsers. Das Fenster ist ein App-Fenster von Microsoft
Edge, das zu Windows gehört. Ohne Edge nimmt LibrePhotos Google Chrome oder Brave, und ohne alle drei einen Tab deines
Webbrowsers, wie bis 1.7.0.

Das Fenster hat seine eigene Anmeldung und seine eigenen Einstellungen, getrennt von deinem Browser. Es ändert nichts
an deinem Browser, seinen Lesezeichen oder seinem Verlauf, und es wird nicht dein Standardbrowser. Das Fenster zu
schließen beendet LibrePhotos nicht: Klicke auf das Symbol im Infobereich der Taskleiste, um es wieder zu öffnen. Wenn
du LibrePhotos beendest, schließt sich auch das Fenster.

Um LibrePhotos einmal in einem Tab deines Browsers zu benutzen, wähle **Im Browser öffnen** im [Menü des Symbols im
Infobereich der Taskleiste](#tray). Damit sich LibrePhotos immer in einem Tab öffnet, starte `librephotos.exe run --browser-tab` oder
setze die Umgebungsvariable `LIBREPHOTOS_OPEN_IN` auf `browser`, siehe [Optionen](#options).

## Wie beende ich LibrePhotos? {#quitting}

<Since version="1.8.0" /> Klicke oben rechts in LibrePhotos auf den runden Knopf mit deinen Initialen und wähle
**LibrePhotos beenden**:

<Screenshot id="account-menu" />

Die Seite sagt dann **LibrePhotos ist geschlossen** und wie du es wieder öffnest. Lass sie ruhig offen: Sie geht von
selbst weiter, sobald LibrePhotos wieder läuft. LibrePhotos fragt zuerst, wenn es noch an deinen Fotos arbeitet oder
wenn noch Fotos hochgeladen werden. Nur Admins, zum Beispiel die Person, die LibrePhotos eingerichtet hat, sehen den
Eintrag, und nur in einem Browser auf diesem PC.

**LibrePhotos beenden** im [Menü des Symbols im Infobereich der Taskleiste](#tray) macht dasselbe. Bis 1.7.0 war das der einzige Weg.
Das Fenster oder den Browser zu schließen beendet LibrePhotos nicht.

Das Beenden kann bis zu einer halben Minute dauern, während LibrePhotos an einem Foto arbeitet. Das Symbol im
Infobereich der Taskleiste sagt **Wird beendet...**, bis es fertig ist, und LibrePhotos macht mit dieser Arbeit beim nächsten Start
weiter. <Since version="1.8.0" /> Bis 1.7.0 verschwand das Symbol sofort, während LibrePhotos noch beendet wurde.

## Wie öffne ich es wieder? {#opening-again}

Doppelklicke auf das LibrePhotos-Symbol auf deinem Desktop, oder öffne das Startmenü, tippe `LibrePhotos` und drücke
die Eingabetaste. Es öffnet das Fenster mit deinen Fotos oder holt es nach vorn. Das geht auch, während LibrePhotos schon offen ist. Wenn du es
öffnest, während es sich beendet, wartet es darauf und startet dann.

### Was ist, wenn ich ein Lesezeichen öffne, während LibrePhotos geschlossen ist? {#bookmark}

<Since version="1.8.0" /> Wenn du ein Lesezeichen von LibrePhotos öffnest, während es nicht offen ist, sagt die Seite
**LibrePhotos ist geschlossen** und wie du es öffnest. Öffne LibrePhotos, dann geht die Seite von selbst weiter. Wenn
Windows jedes Mal fragt, wer du bist, bestätige es in dem Fenster, das sich öffnet. Die alte Seite geht danach weiter.
Das klappt in einem Browser auf diesem PC, in dem ein Admin LibrePhotos schon einmal geöffnet hat. Jeder andere
Browser zeigt seine eigene Fehlerseite, wie es bis 1.7.0 alle taten.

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

![Frage 3 von 3, Wo sind deine Fotos? Die Liste zeigt Bilder, die Laufwerke Data (D:) und Photos (E:), Desktop, Dokumente, Downloads und Weitere Ordner von Anna, mit dem Hinweis: Sind deine Fotos auf einem externen Laufwerk? Schließe es an. Es erscheint hier.](/img/guide/choose-photo-folder.webp)

Du kannst später einen anderen Ordner wählen: Klicke auf den runden Knopf mit deinen Initialen, wähle
**Einstellungen** und klicke unter **Konto und Fotoordner** auf **Anderen Ordner wählen**. Es zeigt dieselbe Liste. Das
geht auch, während das Laufwerk mit dem alten Ordner nicht angeschlossen ist. Bis 1.7.0 konnten nur Ordner in deinem
Benutzerordner gewählt werden, außer du hast LibrePhotos mit `--photos` gestartet.

Ein Netzlaufwerk erscheint, sobald es einen Laufwerksbuchstaben hat (Explorer → **Dieser PC** → **Netzlaufwerk
verbinden**). Ordner auf dem Systemlaufwerk außerhalb deines Benutzerordners (`C:\Photos`), die Ordner von Windows und
`AppData` werden nicht angeboten, siehe [Ordner, die LibrePhotos nicht anbietet](#photos-option).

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
| **Ein anderes Programm ist im Weg** | Starte den Computer neu und öffne LibrePhotos, bevor du andere Programme öffnest. Wenn es so bleibt, siehe [Einen anderen Port benutzen](#using-another-port). |

Wenn keine Seite offen ist, sagt ein Meldungsfenster dasselbe. Du kannst LibrePhotos noch einmal öffnen, ohne das
Fenster vorher zu schließen.

Wenn es immer noch nicht startet, steht der Grund in einer Datei namens `console.log`:

1. Drücke **Windows-Taste + R**.
2. Füge `%LOCALAPPDATA%\LibrePhotos\logs` ein und drücke die Eingabetaste. Ein Ordner öffnet sich.
3. Öffne `console.log`. Der Grund steht weit unten. Wenn du LibrePhotos seitdem noch einmal geöffnet hast, steht er in
   `console.previous.log`.

Wenn du um Hilfe bittest, schicke das Ende dieser Datei mit deiner Frage. Lies es vorher: Es kann Namen deiner Fotos
und Ordner enthalten.

Bis 1.7.0 sagte eine Seite, die schon offen war, weiter „LibrePhotos is starting“ (LibrePhotos startet), wenn der
Start fehlschlug oder LibrePhotos geschlossen wurde.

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

Bis 1.7.0 brauchte das eine Verknüpfung mit `run --host 0.0.0.0`, und der Start mit Windows hat sie ignoriert. Eine
solche Verknüpfung funktioniert weiterhin.

## Welche Sprache spricht es? {#language}

<Since version="1.8.0" /> Das Menü im Infobereich der Taskleiste, die Benachrichtigungen, die Meldungsfenster und die Seiten, die LibrePhotos
beim Start oder nach einem fehlgeschlagenen Start zeigt, benutzen die Anzeigesprache von Windows, bisher Englisch oder
Deutsch. Jede andere Sprache bekommt Englisch. `LIBREPHOTOS_LANGUAGE=en` oder `=de` überschreibt das. Die Sprache von
LibrePhotos selbst steht in den **Einstellungen**. Die Protokolle bleiben auf Englisch. Bis 1.7.0 gab es das alles nur
auf Englisch. So fügst du eine Sprache hinzu: [Texte außerhalb der Web-App](../development/contribution/app-texts.md).

## Wie aktualisiere ich? {#updating}

Ein Update ersetzt den Programmordner und lässt den Datenordner in Ruhe: Deine Fotos, Alben, Personen, Benutzer und
Einstellungen sind danach noch alle da. LibrePhotos kann es selbst tun ([Update von LibrePhotos aus](#update-from-the-app));
[von Hand](#update-by-hand) geht es bei jeder Version.

### Wie aktualisiert sich LibrePhotos selbst? {#update-from-the-app}

<Since version="1.5.0" /> Wenn eine neuere Version erschienen ist (siehe [Wissen, wann es ein
Update gibt](#update-notifications)), lädt LibrePhotos sie herunter und startet darin neu. Die erste Version, die das
kann, ist 1.5.0: Um von 1.4.0 oder älter auf 1.5.0 zu kommen, aktualisiere einmal [von Hand](#update-by-hand).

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
   starten und auf 1.5.0 aktualisieren**. Wenn gerade ein Auftrag wie ein Scan läuft, fragt LibrePhotos zuerst. Der
   Auftrag geht nach dem Neustart weiter. <Since version="1.8.0" /> Bis 1.7.0 konnte ein langer Auftrag
   fehlschlagen, wenn LibrePhotos zum dritten Mal geschlossen wurde, während er lief.
5. LibrePhotos beendet sich, legt die neue Version an ihren Platz und startet sie. Nach ein oder zwei Minuten (länger,
   wenn die Version die Datenbank aktualisiert) lädt sich die Seite im Browser von selbst auf der neuen Version neu.

Wenn die neue Version nicht startet, wird nichts gelöscht, und ein Meldungsfenster sagt, wo die alte Version liegt.
[Zurückgehen](#going-back) hat die Schritte.

Was ein Update auf deiner Festplatte macht, wie LibrePhotos den Download prüft und wann es sich nicht selbst
aktualisieren kann: [Was ein Update macht](#update-on-disk).

### Ich benutze die Zip-Datei. Wie wechsle ich zur installierten Version? {#moving-to-the-installed-version}

<Since version="1.7.0" /> Ein LibrePhotos, das du selbst entpackt hast, kann zur installierten Version wechseln: ein
Eintrag im Startmenü, ein Symbol auf dem Desktop, ein optionaler Start, wenn du dich anmeldest, und **Deinstallieren**
in den Einstellungen von Windows. Deine Bibliothek zieht nicht um: Die installierte Version benutzt denselben
Datenordner, deine Fotos, Alben, Personen, Benutzer und Einstellungen sind also alle da.

Von 1.6.0 oder 1.5.x aus [aktualisiere zuerst von LibrePhotos aus](#update-from-the-app) auf diese Version, wie
gewohnt. Diese Versionen kennen nur die Zip-Datei, deshalb kommt das Update noch als Zip-Datei. Dann:

1. Öffne im Browser die **Administration**. Solange LibrePhotos aus einem entpackten Ordner läuft, ist dort eine Karte
   **Zum installierten Programm wechseln**. Klicke darauf auf **Zum installierten Programm wechseln** (oder klicke mit
   der rechten Maustaste auf das LibrePhotos-Symbol im Infobereich der Taskleiste und wähle **Zum installierten Programm
   wechseln**).
2. LibrePhotos lädt das Installationsprogramm der Version, aus der es läuft, von GitHub in den Ordner `updates` des
   Datenordners herunter und prüft es mit den `SHA256SUMS` der Version, wie es ein Update prüft.
3. Wenn die Karte sagt, dass das Installationsprogramm bereit ist, klicke auf **Neu starten und Wechsel abschließen**
   (Infobereich der Taskleiste: **Neu starten und Wechsel abschließen**).
4. LibrePhotos beendet sich, installiert sich ohne Fenster in `%LOCALAPPDATA%\Programs\LibrePhotos` und startet von
   dort mit denselben Optionen (`--data-dir`, `--port`, ...). Nach einer Minute lädt sich die Seite im Browser von
   selbst neu, und eine Benachrichtigung sagt, wo der alte Ordner ist.

Was bleibt und was sich ändert:

- Der Ordner, in den du entpackt hast (zum Beispiel `C:\Users\<you>\LibrePhotos-app`, mit `librephotos` und
  `librephotos-old` darin), bleibt, wie er war: Er ist der Weg zurück. Nichts läuft mehr daraus. Lösche ihn, wenn
  alles funktioniert, zusammen mit den Verknüpfungen, die du dorthin angelegt hast.
- Eine Verknüpfung zur alten `librephotos.exe`, die noch da ist (auf dem Desktop, im Autostart-Ordner, in der
  Aufgabenplanung), startet stattdessen die installierte Version.
- Ein eigener Datenordner (`--data-dir`) und der oberste Fotoordner (`--photos`) kommen in den neuen Eintrag im
  Startmenü. Andere Optionen, zum Beispiel `run --port 8080`, nicht: Füge sie dieser Verknüpfung hinzu, wie bei
  [Einen anderen Port benutzen](#using-another-port).
- Wenn du LibrePhotos für dein Netzwerk geöffnet hast (`run --host 0.0.0.0`), fragt die Windows-Firewall noch einmal,
  für den neuen Programmordner. Die Regel für den alten Ordner kann weg: **Windows-Sicherheit > Firewall- &
  Netzwerkschutz > Zugriff von App durch Firewall zulassen**.
- Das heruntergeladene Installationsprogramm wird nach dem Wechsel gelöscht. Sein Protokoll, `setup.log`, liegt neben
  `update.log` im Protokollordner.

Wenn das Installationsprogramm fehlschlägt oder die installierte Version nicht startet, startet LibrePhotos wieder
aus dem alten Ordner, und ein Meldungsfenster sagt, warum. `update.log` im Protokollordner hat die Einzelheiten, und
die Karte bietet den Wechsel noch einmal an.

`LibrePhotos-Setup.exe` selbst auszuführen geht auch: Beende zuerst das entpackte LibrePhotos (das
Installationsprogramm weigert sich, solange es läuft), installiere und starte LibrePhotos aus dem Startmenü. Es
benutzt denselben Datenordner, deine Bibliothek ist also da. Verknüpfungen zum alten Ordner starten dann weiter die
alte Version. Sie weigert sich zu starten, sobald die installierte Version die Datenbank aktualisiert hat: Lösche den
alten Ordner und seine Verknüpfungen.

Um zur entpackten Kopie zurückzugehen, deinstalliere LibrePhotos (siehe [Entfernen](#uninstalling)) und starte
`librephotos.exe` im alten Ordner wieder. Wenn die installierte Version die Datenbank in der Zwischenzeit
aktualisiert hat, spiele die Datenbank von vorher zurück, wie bei [Zurückgehen](#going-back).

### Wie aktualisiere ich von Hand? {#update-by-hand}

**Die installierte Version:** Beende LibrePhotos, lade dann die neue
[LibrePhotos-Setup.exe](https://github.com/LibrePhotos/librephotos/releases/latest/download/LibrePhotos-Setup.exe)
herunter und führe sie aus. Sie behält deine Bibliothek und deine Auswahl. Die Schritte unten sind für die
Zip-Datei.

Die Schritte gehen davon aus, dass das Programm in `C:\Users\<you>\LibrePhotos-app\librephotos` liegt. Benutze deinen
eigenen Ordner, wenn es woanders liegt.

1. [Sichere](#backing-up) die Datenbank. <Since version="1.4.0" /> Die neue Version legt auch selbst eine Kopie der
   Datenbank an, bevor sie sie ändert (siehe unten), aber eine Kopie auf einem anderen Laufwerk ist der sichere Weg
   zurück.
2. [Beende LibrePhotos](#quitting) und warte, bis sein Symbol im Infobereich der Taskleiste verschwindet. Das dauert ein paar
   Sekunden.
3. Lade die neue `librephotos-windows-x64.zip` von der [Seite mit den
   Versionen](https://github.com/LibrePhotos/librephotos/releases) herunter und lies die Versionshinweise dieser Version: Manche
   bitten dich, einmal nach dem Update etwas zu tun.
4. Öffne im Explorer `C:\Users\<you>\LibrePhotos-app`, klicke mit der rechten Maustaste auf den Ordner `librephotos`,
   wähle **Umbenennen** und nenne ihn `librephotos-old`. Wenn Windows sagt, dass der Ordner in Benutzung ist,
   läuft LibrePhotos noch: Warte einen Moment und versuche es noch einmal, oder beende `librephotos.exe` im
   Task-Manager.

   Entpacke die neue Version nicht stattdessen über den alten Ordner. Dateien, die noch in Benutzung sind, lassen
   sich nicht ersetzen, und Dateien, die die neue Version nicht mehr hat, bleiben zurück. Der Ordner kann dann eine
   Mischung beider Versionen enthalten. Der alte Ordner ist außerdem dein Weg zurück.
5. Klicke mit der rechten Maustaste auf die neue Zip-Datei, wähle **Alle extrahieren...** und extrahiere sie wieder
   nach `C:\Users\<you>\LibrePhotos-app`. Du hast jetzt einen neuen Ordner `librephotos` neben `librephotos-old`.
   Verknüpfungen zu `librephotos\librephotos.exe` funktionieren weiter.
6. Doppelklicke einmal auf `librephotos.exe` im neuen Ordner `librephotos`. Wenn die Version Änderungen an der
   Datenbank mitbringt, aktualisiert der erste Start die Datenbank, und der Browser zeigt währenddessen
   „LibrePhotos wird aktualisiert“ ([was die Seite sagt](upgrading.md#updating-screen)). Das kann bei einer großen
   Bibliothek ein paar Minuten dauern: Warte, und starte es währenddessen nicht noch einmal.
7. Prüfe, ob LibrePhotos funktioniert: Melde dich an und öffne ein paar Fotos und Alben. Lösche dann den Ordner
   `librephotos-old`. Behalte ihn eine Weile, wenn du vielleicht [zurückgehen](#going-back) willst.

<Since version="1.4.0" /> Was der erste Start nach einem Update macht (bis 1.3.0 hat er nur die Datenbank
aktualisiert, und es war nichts zu sehen, bis sich der Browser öffnete):

- Er kopiert die Datenbank nach `db\backups` im Datenordner, bevor er irgendetwas ändert. Die Kopie ist nach der neuen
  Version und der Uhrzeit benannt und enthält die Datenbank so, wie die alte Version sie hinterlassen hat. Die drei
  neuesten Kopien bleiben erhalten. Wenn nicht genug freier Speicherplatz für die Kopie da ist, startet LibrePhotos
  nicht, und ein Meldungsfenster sagt, wie viel Platz du schaffen musst. Siehe [Automatische
  Sicherungen](upgrading.md#sqlite-backups).
- Das Symbol im Infobereich der Taskleiste sagt **Datenbank wird aktualisiert (3 von 7)**, solange es arbeitet, und eine Benachrichtigung sagt,
  dass die Datenbank aktualisiert wird.
- Nach einem Update von 1.3.0 oder älter verschiebt er den geheimen Schlüssel von `logs\secret.key` nach
  `protected_media\secret.key`.

Wenn die neue Version nicht startet, sagt das Meldungsfenster, warum, und `console.log` im Protokollordner (Infobereich der Taskleiste:
**Mehr** > **Protokolle öffnen**) hat die Einzelheiten. Du kannst jederzeit zur alten Version [zurückgehen](#going-back).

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

### Update von 1.3.0 oder älter {#upgrading-from-130-or-older}

<Since version="1.4.0" /> Bis 1.3.0 hat LibrePhotos unter Windows die Zeit der Uhr deines PCs für UTC gehalten, wenn es
aufgezeichnet hat, wann ein Foto hinzugefügt wurde, und wenn es geprüft hat, ob eine Datei seit dem letzten Scan
geändert wurde. Westlich von Greenwich (UTC minus einige Stunden, wie auf dem amerikanischen Kontinent) konnte ein
normaler Scan deshalb eine Datei überspringen, die du in diesen Stunden nach einem Scan bearbeitet hast, und die Orte
und Gesichter von Fotos, die kurz nach einem früheren Durchlauf hinzugefügt wurden, wurden nicht nachgeschlagen.
Führe nach dem Update einmal einen vollständigen erneuten Scan aus: Klicke auf der Seite **Bibliothek** im Bereich
**Bibliothek scannen** auf den Pfeil neben **Scannen** und wähle **Erneut scannen** (oder **Alle Fotos erneut
scannen** in der Befehlspalette mit Ctrl+K). Östlich von Greenwich wurde nichts übersehen. In beiden Fällen bleiben
die Zeiten unter **Kürzlich hinzugefügt** für Fotos, die vor dem Update hinzugefügt wurden, um deinen UTC-Versatz
verschoben.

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
LibrePhotos aus](#update-from-the-app) oder [von Hand](#update-by-hand) aktualisiert hast.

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

Dieser Teil ist für Leute, die wissen wollen, wie LibrePhotos für Windows funktioniert, oder die es auf ungewöhnliche
Weise betreiben.

### Was es ist {#what-it-is}

Ein einziger Ordner, `librephotos\`, mit `librephotos.exe` und allem, was es braucht: dem API-Server, dem
Web-Frontend, den Job-Workern, jedem Sidecar für maschinelles Lernen, ExifTool und ffmpeg. Das Backend ist mit
[Nuitka](https://nuitka.net/) kompiliert, deshalb muss weder Python noch Docker noch ein Datenbankserver installiert
sein. Die Datenbank ist SQLite, dieselbe Einrichtung wie bei der [Installation mit einem einzigen Container](unified-deployment.md)
mit ihrer internen Datenbank.

ffmpeg ist der eigene, minimale Build von LibrePhotos, lizenziert unter der GPL (Version 2 oder neuer). Seine Lizenz
und die Liste seiner Bestandteile stehen in `ffmpeg_bin\LICENSE.txt` im Ordner, und sein Quellcode liegt bei der
Version, aus der sein Wheel stammt. Siehe [Der ffmpeg-Build](../development/contribution/backend/ffmpeg-build.md).

Es ist für eine Bibliothek auf deinem eigenen PC gedacht, die andere auch von ihren Handys im selben Netzwerk öffnen
können (siehe [Kann ich meine Fotos auf meinem Handy sehen?](#other-devices)). Für einen Server, der immer an ist,
oder für PostgreSQL benutze eine der Docker-Bereitstellungen.

LibrePhotos hält zwei Dinge getrennt:

- Der **Programmordner**: der Ordner `librephotos` mit `librephotos.exe`, aus dem Installationsprogramm
  (`%LOCALAPPDATA%\Programs\LibrePhotos\librephotos`) oder aus der Zip-Datei. Ein Update ersetzt ihn.
- Der **Datenordner**, `%LOCALAPPDATA%\LibrePhotos`: die Datenbank (Benutzer, Alben, Personen, Einstellungen),
  Miniaturansichten, die Modelle für maschinelles Lernen und die Protokolle. Ein Update lässt ihn in Ruhe, und jede Kopie
  des Programms benutzt denselben.

Deine Fotos bleiben in deinen eigenen Ordnern. LibrePhotos liest sie dort und verschiebt sie nie in einen der beiden
Ordner.

### LibrePhotos aus der Zip-Datei starten {#running-it}

Die tragbare Zip-Datei, [**librephotos-windows-x64.zip**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-windows-x64.zip),
läuft ohne Installationsprogramm. Jede Version seit 1.2.0 hat sie unter **Assets** (den angehängten Dateien) auf der
[Seite mit den Versionen](https://github.com/LibrePhotos/librephotos/releases).

<Since version="1.4.0" /> Dieselbe Zip-Datei gibt es auch als `librephotos-<version>-windows-x64.zip`, damit eine
heruntergeladene Datei sagt, welche Version sie ist. Daneben liegt `SHA256SUMS`, mit der du [deinen Download
prüfen](#checking-your-download) kannst. Eine neue Version wird erst zur neuesten, wenn ihre Windows-Zip-Datei angehängt ist,
ein paar Stunden nach der Veröffentlichung. Bis dahin führt dieser Link zur vorherigen Version.

1. Lade `librephotos-windows-x64.zip` herunter. Die Datei ist etwa 170 MB groß. Um sicher zu sein, dass sie vollständig
   angekommen ist, [prüfe sie](#checking-your-download).
2. Öffne deinen Ordner **Downloads**, klicke mit der rechten Maustaste auf `librephotos-windows-x64.zip` und wähle
   **Alle extrahieren...**.
3. Ersetze im Feld unter **Dateien werden in diesen Ordner extrahiert** den vorgeschlagenen Pfad durch einen Ordner in
   deinem Benutzerordner, zum Beispiel `C:\Users\<you>\LibrePhotos-app` (mit deinem Windows-Benutzernamen statt
   `<you>`), und klicke auf **Extrahieren**. [Einen Ordner wählen](#choosing-a-folder) sagt, warum. Windows legt den
   Ordner an und legt einen Ordner `librephotos` hinein.
4. Öffne `C:\Users\<you>\LibrePhotos-app\librephotos` und doppelklicke auf `librephotos.exe`. Windows zeigt vielleicht
   **Der Computer wurde durch Windows geschützt**, weil das Programm nicht signiert ist: Klicke auf **Weitere
   Informationen** und dann auf **Trotzdem ausführen**.
5. Es öffnet sich kein Fenster: LibrePhotos läuft im Hintergrund mit einem Symbol im Infobereich der Taskleiste (unten rechts), und
   dein Browser öffnet `http://127.0.0.1:8000/`. Während der erste Start die Datenbank einrichtet, sagt die Seite
   „LibrePhotos wird vorbereitet“ und wird von selbst zu LibrePhotos (<Since version="1.8.0" /> bis 1.7.0 stand dort
   „LibrePhotos is updating“, auf Deutsch: LibrePhotos wird aktualisiert). <Since version="1.4.0" /> Bis 1.3.0 öffnete sich der
   Browser erst nach den ersten Migrationen. Windows 11 legt ein neues Symbol vielleicht hinter den Pfeil **^**
   (**Ausgeblendete Symbole anzeigen**) neben der Uhr. Ziehe es von dort auf die Taskleiste, damit du es im Blick
   behältst.
6. Sag, was du tun möchtest, und tippe deinen Namen, siehe [Die ersten
   Fragen](../user-guide/first-steps.md#first-time-setup-wizard). Wähle dann den Ordner mit deinen Fotos, siehe [Deinen
   Fotoordner wählen](#photo-folder). LibrePhotos beginnt sofort, ihn zu lesen.

Die Modelle für Gesichtserkennung, Tags, Bildbeschreibungen und die semantische Suche werden bei der Einrichtung
einmalig in den Datenordner heruntergeladen. Dafür brauchst du eine Internetverbindung. <Since version="1.8.0" /> Deine
Fotos erscheinen, während der Download läuft. Bis 1.7.0 hat der erste Scan darauf gewartet.

Um LibrePhotos das nächste Mal vom Desktop zu starten, klicke mit der rechten Maustaste auf `librephotos.exe` und wähle
**Weitere Optionen anzeigen** → **Senden an** → **Desktop (Verknüpfung erstellen)** (unter Windows 10: direkt **Senden
an**).

Wenn es nicht starten kann, sagt die Seite in deinem Browser oder ein Meldungsfenster, was passiert ist. Siehe [Wenn es
nicht startet](#if-it-does-not-start).

### Einen Ordner wählen {#choosing-a-folder}

Lege den Programmordner in deinen eigenen Benutzerordner, zum Beispiel `C:\Users\<you>\LibrePhotos-app`. Windows lässt
dich dort Dateien ohne Administratorrechte ändern, ein Update ist also nur ein Entpacken, und LibrePhotos kann die
zusätzlichen Prozessnamen anlegen, die es braucht, neben `librephotos.exe` (siehe [Was die Prozesse
sind](#what-the-processes-are)).

Vermeide diese Orte:

- `C:\Program Files`: Dort zu entpacken und jedes Update danach braucht Administratorrechte, und jeder Prozess erscheint
  als `librephotos.exe`.
- Den Desktop, Dokumente oder einen anderen Ordner, den OneDrive sichert: Die Programmdateien werden dann in die Cloud
  synchronisiert.
- Den Ordner, den **Alle extrahieren...** vorschlägt, `Downloads\librephotos-windows-x64`: Es funktioniert, aber er ist
  leicht gelöscht, wenn du Downloads aufräumst, und du hast dann das Programm in
  `Downloads\librephotos-windows-x64\librephotos\`.

Welchen Ordner du auch wählst, die Bibliothek ist dieselbe: Der Datenordner hängt nicht davon ab, wo das Programm
liegt.

### Deinen Download prüfen {#checking-your-download}

<Since version="1.4.0" /> Jede Version listet die SHA-256-Prüfsummen ihrer Zip-Dateien (<Since version="1.7.0" /> und
ihrer Installationsprogramme) in einer Datei namens `SHA256SUMS` auf, unter **Assets** neben der Zip-Datei. Wenn die
Prüfsumme deines Downloads dieselbe ist, ist die Datei vollständig angekommen und ist die, die der Build der Version
gemacht hat. Sie sagt nicht, wer den Build gemacht hat: Das Programm ist noch nicht signiert.

1. Lade `SHA256SUMS` von derselben Version wie die Zip-Datei herunter, in denselben Ordner (meist **Downloads**).
2. Öffne diesen Ordner im Explorer, klicke in die Adressleiste, tippe `powershell` und drücke die Eingabetaste.
3. Füge diese Zeilen in das blaue Fenster ein und drücke die Eingabetaste:

   ```powershell
   $zip = "librephotos-windows-x64.zip"
   $line = Select-String -Path SHA256SUMS -SimpleMatch -Pattern "  $zip" | Select-Object -First 1
   (Get-FileHash $zip -Algorithm SHA256).Hash -eq $line.Line.Split(" ")[0]
   ```

   Für das Installationsprogramm (`LibrePhotos-Setup.exe`) oder eine Datei mit der Version im Namen setze diesen Namen
   stattdessen in die erste Zeile.

`True` heißt, der Download ist in Ordnung. `False` heißt, die Datei ist unvollständig oder nicht die der Version:
Lösche sie und lade sie noch einmal herunter. Du kannst auch mit dem Auge vergleichen: `Get-FileHash librephotos-windows-x64.zip` gibt den **Hash** aus, und `SHA256SUMS` (öffne die Datei mit dem Editor) hat denselben Wert
in Kleinbuchstaben vor dem Dateinamen.

### Was das Installationsprogramm macht {#installer-details}

Das Installationsprogramm enthält das ganze Programm und lädt beim Installieren nichts herunter. Um sicher zu sein, dass
es vollständig angekommen ist, [prüfe es](#checking-your-download).

| Was | Wo |
|---|---|
| Programmordner | `%LOCALAPPDATA%\Programs\LibrePhotos\librephotos` |
| Eintrag im Startmenü | **LibrePhotos** (und das Symbol auf dem Desktop, außer du hast es abgewählt) |
| Start bei der Anmeldung | Nur, wenn du ihn gewählt hast: ein Eintrag **LibrePhotos** unter **Einstellungen > Apps > Autostart** |
| Eintrag unter **Einstellungen > Apps > Installierte Apps** | **LibrePhotos**, mit seiner Version und **Deinstallieren** |
| Datenordner | Unverändert: `%LOCALAPPDATA%\LibrePhotos`, derselbe, den die Zip-Datei benutzt |

Wenn du das Installationsprogramm einer neueren Version über ein installiertes LibrePhotos laufen lässt, aktualisiert es
dieses. Beende LibrePhotos zuerst (das Installationsprogramm sagt es, wenn es noch läuft, und wartet, wenn es sich
gerade beendet). <Since version="1.8.0" /> LibrePhotos Viewer darf offen bleiben. Bis 1.7.0 hat das Installationsprogramm
dich gebeten, auch ihn zu schließen. Die Version, die du hattest, bleibt in
`%LOCALAPPDATA%\Programs\LibrePhotos\librephotos-old`, wie nach einem [Update von
LibrePhotos aus](#update-from-the-app). Meist brauchst du das nicht: Das installierte LibrePhotos [aktualisiert
sich selbst](#update-from-the-app) auf dieselbe Weise wie die Zip-Datei.

<Since version="1.8.0" /> Ein Update lässt deine Entscheidungen, wie sie sind: Ein Symbol auf dem Desktop, das du
gelöscht hast, kommt nicht zurück, und LibrePhotos öffnet sich nur dann von selbst, wenn es das vorher auch tat. Das
Installationsprogramm fragt nicht noch einmal.

Wenn du vorher die Zip-Datei benutzt hast, siehe [Zur installierten Version wechseln](#moving-to-the-installed-version).

### Was ein Update macht {#update-on-disk}

Was auf deiner Festplatte neben dem Programmordner passiert (zum Beispiel in `C:\Users\<you>\LibrePhotos-app`):

- Der Download geht in `librephotos-1.5.0.partial` und wird in `librephotos-1.5.0` entpackt. Sonst ändert sich nichts,
  bis du neu startest. LibrePhotos zwischendurch zu beenden ist in Ordnung, und der nächste Start weiß, dass das Update
  bereit ist.
- Bei **Neu starten und aktualisieren** wird der alte Ordner `librephotos` in `librephotos-old` umbenannt und
  `librephotos-1.5.0` in `librephotos`. Verknüpfungen zu `librephotos\librephotos.exe` funktionieren weiter. Die neue
  Version startet mit denselben Optionen wie die alte (`--data-dir`, `--port`, ...).
- `librephotos-old` bleibt: Es ist der Weg [zurück zur vorherigen Version](#going-back). Das `librephotos-old` des
  Updates davor wird gelöscht, aber erst, wenn die neue Version gestartet ist und antwortet, und nur, wenn es nichts
  außer dieser Version enthält: Alles, was du selbst hineingelegt hast, behält es dort. Ein Protokoll jedes Updates
  steht in `update.log` im Protokollordner (Infobereich der Taskleiste: **Mehr** > **Protokolle öffnen**).

LibrePhotos lädt nur von der Seite der LibrePhotos-Versionen auf github.com herunter, über HTTPS, und prüft die
Zip-Datei mit der Datei `SHA256SUMS` derselben Version, so wie du es bei [Deinen Download
prüfen](#checking-your-download) von Hand tust: Ein beschädigter Download wird gelöscht und nicht installiert, und eine
Version ohne `SHA256SUMS` lässt sich auf diese Weise nicht installieren. Das beweist, dass der Download die Datei der
Version ist. Es beweist nicht, wer die Version gemacht hat. Die Dateien der Versionen sind noch nicht signiert: Sobald
das Projekt entschieden hat, wie es sie signiert, prüft LibrePhotos vor dem Installieren auch eine Signatur von
`SHA256SUMS`.

LibrePhotos kann sich nicht selbst aktualisieren, und die Karte verweist stattdessen auf [Wie aktualisiere ich von
Hand?](#update-by-hand), wenn es seinen eigenen Ordner nicht ersetzen kann:

- Der Programmordner liegt an einem Ort, neben dem es nicht schreiben kann, zum Beispiel `C:\Program Files` (siehe
  [Einen Ordner wählen](#choosing-a-folder));
- der Datenordner (`--data-dir`) liegt im Programmordner, den ein Update ersetzt;
- ein Fotoordner liegt im Programmordner: der oberste Fotoordner (`--photos`), das Scan-Verzeichnis oder der
  Upload-Ordner eines Benutzers oder ein Bibliotheksordner. Halte deine Fotos außerhalb des Programmordners.

Bei der installierten Version (siehe [Installieren](#installing)) passiert dasselbe in
`%LOCALAPPDATA%\Programs\LibrePhotos`: `librephotos-1.8.0` neben `librephotos` und danach `librephotos-old`. Der Eintrag
im Startmenü startet weiter `librephotos\librephotos.exe`, und **Einstellungen > Apps > Installierte Apps** zeigt die
neue Version, sobald sie gestartet ist.

### Ohne Fragen installieren {#silent-install}

Für ein Skript, ein Bereitstellungswerkzeug oder den Microsoft Store läuft das Installationsprogramm ohne Fenster:

```bat
LibrePhotos-Setup.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-
```

| Option | Was sie macht |
|---|---|
| `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-` | Kein Fenster, kein Meldungsfenster, kein Neustart |
| `/TASKS="desktopicon,autostart"` | Das Symbol auf dem Desktop und der Start bei der Anmeldung. `/TASKS=""` ist keins von beidem. Ohne diese Option legt eine erste Installation das Symbol auf den Desktop und lässt den Start bei der Anmeldung, wie er ist, und ein Update lässt beides, wie es ist. `autostart` schaltet den Start auch wieder ein, wenn er unter **Einstellungen > Apps > Autostart** ausgeschaltet wurde. Bis 1.7.0 waren beide ohne sie aus |
| `/DATADIR="D:\LibrePhotos"` | Die Verknüpfungen und der Start bei der Anmeldung benutzen diesen Datenordner (`--data-dir`). Er wird für spätere Installationen behalten |
| `/PHOTOS="D:\"` | Dasselbe für den einzigen Ordner, aus dem Fotos kommen dürfen (`--photos`) |
| `/LOG="C:\Temp\setup.log"` | Schreibt ein Protokoll der Installation |

Der Exit-Code ist 0, wenn LibrePhotos installiert ist. 7 heißt, es wurde nicht installiert, weil LibrePhotos läuft: Beende es
und führe das Installationsprogramm noch einmal aus. <Since version="1.8.0" /> Wenn LibrePhotos sich gerade beendet,
wartet das Installationsprogramm bis zu einer Minute darauf. Das Entfernen funktioniert genauso:
`"%LOCALAPPDATA%\Programs\LibrePhotos\unins000.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART`. Es behält den
Datenordner.

### Es noch einmal starten {#starting-again}

Pro Datenordner läuft nur ein LibrePhotos. Wenn du es startest, während es läuft, öffnet das nur das Fenster des
laufenden. <Since version="1.4.0" /> Ein Start, während der erste noch startet, zeigt die Benachrichtigung „Einen Moment bitte“,
wartet darauf und öffnet dann den Browser. Sonst passiert nichts (bis 1.7.0 stand dort „LibrePhotos is already
starting“ (LibrePhotos startet schon)). Sobald der erste seine Startseite zeigt, öffnet ein zweiter Start den Browser
sofort auf dieser Seite. <Since version="1.8.0" /> Ein Start, der fehlgeschlagen ist, blockiert den nächsten nicht
mehr, solange sein Meldungsfenster offen ist. Bis 1.7.0 hat der nächste Start auf dieses Fenster gewartet, bis zu zehn
Minuten lang. Bis 1.3.0 hat ein zweiter Start während des Datenbank-Updates des ersten eine zweite Kopie gestartet, die
einen Fehler zeigen und die Hintergrunddienste der ersten Kopie beenden konnte.

<Since version="1.8.0" /> Unter macOS und Linux hält auch jeder Hintergrundprozess von LibrePhotos den Datenordner, nicht
nur der Hauptprozess. Wenn der Hauptprozess mit Gewalt beendet wurde (Sofort beenden, ein Absturz), wartet ein Start
direkt danach mit derselben Benachrichtigung, bis die alten Hintergrundprozesse beendet sind (sie merken es innerhalb von
etwa einer halben Minute), und startet dann von selbst. Bis 1.7.0 startete er sofort und hat die Datenbank
aktualisiert, während die alten Worker noch hineinschrieben. Unter Windows enden die alten Hintergrundprozesse wie
bisher zusammen mit dem Hauptprozess.

Wenn du es stattdessen aus einem Terminal startest, gibt es sein Protokoll dort aus, und Ctrl-C beendet es. `--no-tray`
lässt das Symbol weg. Ohne Terminal geht diese Ausgabe nach `console.log` im Protokollordner. <Since version="1.4.0" />
Das Protokoll des Starts davor bleibt als `console.previous.log` daneben erhalten, damit ein fehlgeschlagener Start
auch nach einem neuen Versuch noch erklärt werden kann. Zu Befehlen siehe [Einen Befehl
ausführen](#running-a-command).

### Was das Beenden macht {#what-quitting-does}

Nur ein Admin sieht **LibrePhotos beenden** im Kontomenü, und nur in einem Browser auf dem PC, auf dem LibrePhotos
läuft. Ein Handy oder ein anderer Computer kann es nicht schließen, und eine Seite, die LibrePhotos über einen Reverse
Proxy erreicht, auch nicht.

Das Beenden stoppt alles: Die Worker und die Prozesse für maschinelles Lernen sind Kinder von `librephotos.exe` und
gehen mit ihm unter, auch wenn es im Task-Manager beendet wird.

<Since version="1.8.0" /> Beim Beenden lassen die Worker das Foto fertig werden, an dem sie gerade sind, bevor die
Prozesse für maschinelles Lernen beendet werden. Das kann bis zu einer halben Minute dauern, während ein Auftrag
läuft. Der Auftrag geht beim nächsten Start weiter. In einem Terminal überspringt ein zweites Ctrl-C das Warten. Bis
1.7.0 wurden zuerst die Prozesse für maschinelles Lernen beendet, sodass das Beenden während **Gesichter scannen**
den Auftrag mit „Face service unreachable“ (Der Gesichtsdienst ist nicht erreichbar) scheitern lassen konnte.

<Since version="1.8.0" /> Beim Beenden schließt sich auch das [Fenster](#app-window). LibrePhotos bittet den
Browserprozess, den es für dieses Fenster gestartet hat, sich zu schließen, und beendet ihn, wenn er nach fünf
Sekunden noch da ist. Sonst beendet es nichts: nicht deinen eigenen Browser und keinen Prozess, den es nicht gestartet
hat. Ein Neustart für ein Update lässt das Fenster offen, und das Fenster geht mit der neuen Version weiter.

### Was die Prozesse sind {#what-the-processes-are}

LibrePhotos läuft als eine Handvoll Prozesse, jeder unter seinem eigenen Namen auf der Registerkarte **Details** des
Task-Managers, in `tasklist` und im Ressourcenmonitor, damit du sehen kannst, welcher Teil beschäftigt ist:

| Prozess | Was er macht |
|---|---|
| `librephotos.exe` | Der, den du gestartet hast: Webserver und API. Ihn zu schließen beendet alle anderen. |
| `librephotos-jobs.exe` | Führt die Warteschlange der Hintergrundaufträge aus (Scans, Vorschaubilder, Aufträge für maschinelles Lernen). |
| `librephotos-worker.exe` | Die Worker und Helfer der Auftragswarteschlange, standardmäßig zwei Worker. |
| `librephotos-thumbnails.exe` | Vorschaubilder für RAW-Fotos. |
| `librephotos-metadata.exe` | Liest und schreibt EXIF/XMP-Metadaten (ExifTool). |
| `librephotos-faces.exe` | Gesichter finden und erkennen. |
| `librephotos-similarity.exe` | Der Index für ähnliche Fotos. |
| `librephotos-tags.exe` | Automatische Tags und die Bild- und Text-Embeddings für die semantische Suche. |
| `librephotos-captions.exe` | Bildbeschreibungen. |
| `librephotos-ocr.exe` | Texterkennung, sobald ein OCR-Modell gewählt ist. |
| `librephotos-nature.exe` | <Since version="1.9.0" /> Tiere und Pflanzen, sobald das Naturpaket an und sein Modell heruntergeladen ist. |

Die zusätzlichen Namen sind Hardlinks auf `librephotos.exe`, die beim ersten Start daneben angelegt werden. Sie
brauchen keinen zusätzlichen Speicherplatz. Wenn der Ordner schreibgeschützt ist, lassen sie sich nicht anlegen, und
jeder Prozess erscheint einfach als `librephotos.exe`. Die Prozesse für maschinelles Lernen hören nur auf
`127.0.0.1`.

<Since version="1.8.0" /> Das [Fenster](#app-window) ist ein `msedge.exe` (oder `chrome.exe`, `brave.exe`), gestartet
mit `--app` und einem `--user-data-dir` im Datenordner. Es ist kein Kind von `librephotos.exe`, deshalb bleibt das
Fenster offen, wenn du LibrePhotos im Task-Manager beendest.

### Wo was liegt {#where-things-go}

| Was | Wo |
|---|---|
| Datenbank | `db` im Datenordner, `%LOCALAPPDATA%\LibrePhotos\db` (mit `--data-dir` verschiebst du den ganzen Datenordner. Halte ihn auf einem lokalen Laufwerk, nicht auf einem Netzlaufwerk, siehe [Eine beschädigte SQLite-Datenbank](upgrading.md#sqlite-malformed)) |
| Datenbanksicherungen vor einem Update | <Since version="1.4.0" /> `%LOCALAPPDATA%\LibrePhotos\db\backups` (siehe [Aktualisieren](upgrading.md#sqlite-backups)) |
| Geheimer Schlüssel | `%LOCALAPPDATA%\LibrePhotos\protected_media\secret.key` (1.3.0 und älter: `logs\secret.key`, siehe unten) |
| Vorschaubilder, Profilbilder, Modelle für maschinelles Lernen | `%LOCALAPPDATA%\LibrePhotos\protected_media` |
| Protokolle | `%LOCALAPPDATA%\LibrePhotos\logs` (Infobereich der Taskleiste: **Mehr** > **Protokolle öffnen**) |
| <Since version="1.8.0" /> Der Port, den es benutzt, wenn 8000 belegt ist | `%LOCALAPPDATA%\LibrePhotos\web-port.json` (siehe [Einen anderen Port benutzen](#using-another-port)) |
| <Since version="1.8.0" /> Was LibrePhotos ohne Passwort in deinem Browser öffnet, bei jedem Start neu | `%LOCALAPPDATA%\LibrePhotos\open.key` (siehe [Ohne Passwort](../user-guide/other-devices.md#without-a-password)) |
| <Since version="1.8.0" /> Die Anmeldung und die Einstellungen des [Fensters](#app-window) | `%LOCALAPPDATA%\LibrePhotos\app-window`, und `app-window.json` daneben, solange das Fenster offen ist |
| Fotos | Bleiben, wo sie sind, siehe [Deinen Fotoordner wählen](#photo-folder) (`--photos D:\Pictures` erlaubt nur diesen Ordner) |

Um den Datenordner zu öffnen, wähle im Menü im Infobereich der Taskleiste **Mehr** > **Datenordner öffnen**, oder tippe
`%LOCALAPPDATA%\LibrePhotos` in die Adressleiste des Explorers und drücke die Eingabetaste.

### Optionen {#options}

```
librephotos.exe --help
librephotos.exe run --port 8080 --no-browser
librephotos.exe run --browser-tab
librephotos.exe --data-dir D:\LibrePhotos --photos D:\Pictures
librephotos.exe --data-dir D:\LibrePhotos run --port 8080
librephotos.exe manage createadmin -u admin admin@example.com
librephotos.exe manage <any manage.py command>
```

<Since version="1.8.0" /> `run --browser-tab` oder die Umgebungsvariable `LIBREPHOTOS_OPEN_IN=browser` öffnet LibrePhotos
in einem Tab deines Webbrowsers statt in [einem eigenen Fenster](#app-window). `--no-browser` öffnet nichts.

`--data-dir` und `--photos` gehören zu `librephotos.exe` selbst, deshalb stehen sie vor `run` oder `manage`:
`librephotos.exe run --data-dir D:\LibrePhotos` wird abgelehnt, und nach `manage` werden sie an den Befehl
weitergegeben, der sie nicht kennt.

Zwei Hintergrund-Worker führen die Aufträge für Scan, Vorschaubilder und maschinelles Lernen aus. Das passt für einen PC
mit einem Benutzer. Setze `WORKER_CONCURRENCY`, bevor du `librephotos.exe` startest, um mehr zu benutzen (jeder Worker
ist eine vollständige Kopie des Backends, einige hundert MB RAM).

Die [Umgebungsvariablen](environment-variables.md) der Docker-Images funktionieren auch, gesetzt in der Konsole, bevor
du `librephotos.exe` startest. Die Optionen für das Datenverzeichnis oben füllen nur `BASE_DATA` und `BASE_LOGS`, wenn
sie nicht gesetzt sind. `PHOTOS` ist dasselbe wie `--photos`. Ein Standard-`SECRET_KEY` wird erzeugt und in
`protected_media\secret.key` im Datenverzeichnis aufbewahrt (Versionen nach 1.3.0; 1.3.0 und älter haben ihn im
Protokollverzeichnis aufbewahrt, und eine neuere Version verschiebt ihn beim ersten Start).

### Ordner, die LibrePhotos nicht anbietet {#photos-option}

Nicht angeboten werden Ordner auf dem Systemlaufwerk außerhalb deines Benutzerordners (`C:\Photos`), die Ordner von
Windows, `AppData` und der Datenordner von LibrePhotos selbst. Benutze `--photos`, um einen solchen Ordner zu erlauben.
Dann können nur er und das, was in ihm ist, gewählt werden.

### Einen Befehl ausführen {#running-a-command}

Manche Versionshinweise bitten dich, nach einem Update einmal einen Befehl auszuführen. `librephotos.exe` ist ein
Windows-Programm ohne eigenes Fenster, deshalb warten `cmd` und PowerShell nicht darauf. `start /wait` lässt `cmd`
warten und hält die Ausgabe in der richtigen Reihenfolge:

1. Starte die neue Version wie gewohnt einmal, damit sie die Datenbank aktualisiert. Sie darf weiterlaufen, während der
   Befehl läuft.
2. Drücke **Windows-Taste + R**, tippe `cmd` und drücke die Eingabetaste.
3. Wechsle in den Programmordner (die Anführungszeichen sind wichtig, wenn der Pfad Leerzeichen hat):

   ```bat
   cd /d "C:\Users\<you>\LibrePhotos-app\librephotos"
   ```

4. Führe den Befehl aus, zum Beispiel die Bereinigung der Vorschaubilder aus [Aktualisieren](upgrading.md#strip-thumbnail-metadata):

   ```bat
   start /wait librephotos.exe manage strip_thumbnail_metadata
   ```

   Bei einem anderen Datenordner setze `--data-dir` vor `manage`:

   ```bat
   start /wait librephotos.exe --data-dir D:\LibrePhotos manage strip_thumbnail_metadata
   ```

Eine Pipe funktioniert auch: `librephotos.exe manage strip_thumbnail_metadata | more`.

### Einen anderen Port benutzen {#using-another-port}

LibrePhotos zeigt seine Seiten auf Port 8000, seine Adresse ist also `http://127.0.0.1:8000/`.
<Since version="1.8.0" /> Wenn ein anderes Programm diesen Port schon benutzt (ein Entwicklungsserver, ein anderes
selbst gehostetes Werkzeug), nimmt LibrePhotos von selbst einen freien Port:

- Es probiert zuerst 8020 bis 8039, dann 18020 bis 18039 und 28020 bis 28039. Der Browser, **Meine Fotos öffnen** am
  Symbol im Infobereich der Taskleiste und ein zweiter Start öffnen alle die richtige Adresse.
- Beim ersten Mal sagt eine Benachrichtigung „LibrePhotos hat eine neue Adresse“. Ein Lesezeichen mit Port 8000 öffnet das andere
  Programm, solange dieses läuft. Speichere ein neues Lesezeichen.
- Der Port wird in `web-port.json` im Datenordner gespeichert, und LibrePhotos benutzt ihn wieder, wenn 8000 belegt
  ist. Sobald 8000 wieder frei ist, antwortet LibrePhotos auf 8000 und auf diesem Port, beide Lesezeichen
  funktionieren also. Lösche die Datei, während LibrePhotos geschlossen ist, um den Port zu vergessen.

Bis 1.7.0 startete LibrePhotos nicht, solange ein anderes Programm Port 8000 benutzte.

Wenn du einen festen Port willst, wähle ihn selbst. LibrePhotos ersetzt nie einen Port, den du angegeben hast: Wenn er
belegt ist, startet LibrePhotos nicht, und die Meldung nennt das Programm, das ihn benutzt, und seine Prozess-ID. Mit
`--host 0.0.0.0` und ohne `--port` benutzt es immer 8000, weil andere Geräte, zum Beispiel die Handy-App, diese Adresse
haben.

1. Klicke mit der rechten Maustaste auf `librephotos.exe` und wähle **Weitere Optionen anzeigen** → **Verknüpfung
   erstellen** (unter Windows 10: direkt **Verknüpfung erstellen**).
2. Klicke mit der rechten Maustaste auf die neue Verknüpfung, wähle **Eigenschaften** und füge ` run --port 8080` ans
   Ende von **Ziel** an, nach dem schließenden Anführungszeichen:

   ```
   "C:\Users\<you>\LibrePhotos-app\librephotos\librephotos.exe" run --port 8080
   ```

3. Starte LibrePhotos von jetzt an mit dieser Verknüpfung. Der Browser und **Meine Fotos öffnen** am Symbol im
   Infobereich der Taskleiste benutzen dann Port 8080.

Jeder freie Port über 1024 funktioniert. Windows behält manche Portbereiche für Hyper-V, WSL oder Docker. Wenn die
Meldung sagt, dass LibrePhotos den Port nicht benutzen kann, wähle einen anderen (`netsh interface ipv4 show
excludedportrange protocol=tcp` listet die reservierten Bereiche auf).

Die Hintergrunddienste benutzen die Ports 8002 bis 8013 auf `127.0.0.1`. Wenn ein anderes Programm einen davon hält,
startet LibrePhotos nicht: Die Seite sagt **Ein anderes Programm ist im Weg**, und `console.log` im
[Protokollordner](#if-it-does-not-start) listet jeden blockierten Port mit dem Programm auf, das ihn hält, zum Beispiel
`Port 8010 (exif): python.exe, process ID 4321`. Schließe dieses Programm, oder verschiebe den Dienst mit seiner
Variable `SIDECAR_PORT_<NAME>` (der Name in Klammern, siehe
[Umgebungsvariablen](environment-variables.md#internal-service-address)). Umgebungsvariablen passen nicht in eine
Verknüpfung, starte LibrePhotos deshalb stattdessen aus einer kleinen `.cmd`-Datei daneben, zum Beispiel
`LibrePhotos.cmd`:

```bat
@echo off
set SIDECAR_PORT_EXIF=18010
start "" "%~dp0librephotos.exe"
```

<Since version="1.4.0" /> Bis 1.3.0 hat LibrePhotos trotzdem gestartet, und der Dienst ist bei jedem Foto des nächsten
Scans fehlgeschlagen, mit dem Grund nur in `console.log`.

### Selbst bauen {#building-it-yourself}

```powershell
cd apps\backend
py -3.14 -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt -r requirements.standalone.txt
.\.venv\Scripts\pip install --no-deps -r requirements.nodeps.txt
.\.venv\Scripts\python scripts\build_standalone.py --zip
```

Das baut das Frontend (Node 26 und Yarn im PATH. `--skip-frontend` verwendet `apps/frontend/dist` wieder), sammelt die
statischen Dateien und kompiliert das Backend. Nuitka braucht die C++-Buildtools von Visual Studio und lädt den Rest
selbst herunter. Rechne damit, dass der erste Build weit über eine Stunde dauert, spätere sind dank des Caches von
Nuitka viel schneller. Das Ergebnis landet in `apps\backend\build\standalone\librephotos\`. Pakete, die beim Import ihre eigene Version lesen, etwa django-allauth, bekommen ihre
Distributions-Metadaten über `DISTRIBUTION_METADATA` im Build-Skript, weil Nuitka diesen Aufruf nicht selbst findet. Mit `--zip` liegen die
Zip-Datei und `SHA256SUMS` neben diesem Ordner.

Um einen Build so zu prüfen, wie es der Workflow der Version tut, führe die Zip-Datei auf einem frischen Datenordner
aus: Das Skript startet sie auf freien Ports, legt einen Admin an, prüft jeden Hintergrunddienst, der kein Modell
braucht, scannt drei Beispielfotos, bittet es, eins davon im Explorer anzuzeigen <Since version="1.8.0" />, beendet
dann `librephotos.exe` und schlägt fehl, wenn einer seiner Prozesse übrig bleibt. <Since version="1.8.0" /> Danach
startet es sie ein zweites Mal auf Deutsch und beendet sie so, wie es das Kontomenü tut.

```powershell
.\.venv\Scripts\python scripts\smoke_standalone.py build\standalone\librephotos-windows-x64.zip
```

<Since version="1.8.0" /> Mit `--explorer` zeigt es jedes Beispielfoto dreimal an und schlägt fehl, wenn der Explorer es
nicht auswählt. Führe das auf deinem eigenen Desktop aus: Auf einem GitHub-Runner hat das Skript keine Auswahl im
Explorer gefunden, die es hätte lesen können, deshalb prüft es dort nur, dass das Programm sagt, es habe die Datei
angezeigt.

<Since version="1.7.0" /> Das Installationsprogramm wird aus diesem Ordner mit [Inno Setup 6](https://jrsoftware.org/isinfo.php)
gebaut (`ISCC.exe` an seinem üblichen Platz, oder setze `ISCC`). Es landet neben der Zip-Datei, und `--checksums` fügt
es zu `SHA256SUMS` hinzu:

```powershell
.\.venv\Scripts\python scripts\build_installer.py --checksums
```

Wie das Installationsprogramm, seine Updates und der Wechsel von der Zip-Datei zusammenpassen und was der Microsoft
Store braucht, steht in [Das Windows-Installationsprogramm](../development/contribution/backend/windows-installer.md).
