---
title: "LibrePhotos für Windows: für Administratoren"
sidebar_label: "LibrePhotos für Windows"
description: "Wie LibrePhotos für Windows funktioniert: die Zip-Datei, von Hand aktualisieren, Dateien, Prozesse, Optionen, Befehle und Ports."
---

Diese Seite ist für Leute, die wissen wollen, wie LibrePhotos für Windows funktioniert, oder die es auf ungewöhnliche
Weise betreiben. Für den Alltag siehe [LibrePhotos für Windows](windows-standalone.md).

## Was es ist {#what-it-is}

Ein einziger Ordner, `librephotos\`, mit `librephotos.exe` und allem, was es braucht: dem API-Server, dem
Web-Frontend, den Job-Workern, jedem Sidecar für maschinelles Lernen, ExifTool und ffmpeg. Das Backend ist mit
[Nuitka](https://nuitka.net/) kompiliert, deshalb muss weder Python noch Docker noch ein Datenbankserver installiert
sein. Die Datenbank ist SQLite, dieselbe Einrichtung wie bei der [Installation mit einem einzigen Container](unified-deployment.md)
mit ihrer internen Datenbank.

ffmpeg ist der eigene, minimale Build von LibrePhotos, lizenziert unter der GPL (Version 2 oder neuer). Seine Lizenz
und die Liste seiner Bestandteile stehen in `ffmpeg_bin\LICENSE.txt` im Ordner, und sein Quellcode liegt bei der
Version, aus der sein Wheel stammt. Siehe [Der ffmpeg-Build](../development/contribution/backend/ffmpeg-build.md).

Es ist für eine Bibliothek auf deinem eigenen PC gedacht, die andere auch von ihren Handys im selben Netzwerk öffnen
können (siehe [Kann ich meine Fotos auf meinem Handy sehen?](windows-standalone.md#other-devices)). Für einen Server, der immer an ist,
oder für PostgreSQL benutze eine der Docker-Bereitstellungen.

LibrePhotos hält zwei Dinge getrennt:

- Der **Programmordner**: der Ordner `librephotos` mit `librephotos.exe`, aus dem Installationsprogramm
  (`%LOCALAPPDATA%\Programs\LibrePhotos\librephotos`) oder aus der Zip-Datei. Ein Update ersetzt ihn.
- Der **Datenordner**, `%LOCALAPPDATA%\LibrePhotos`: die Datenbank (Benutzer, Alben, Personen, Einstellungen),
  Miniaturansichten, die Modelle für maschinelles Lernen und die Protokolle. Ein Update lässt ihn in Ruhe, und jede Kopie
  des Programms benutzt denselben.

Deine Fotos bleiben in deinen eigenen Ordnern. LibrePhotos liest sie dort und verschiebt sie nie in einen der beiden
Ordner.

## LibrePhotos aus der Zip-Datei starten {#running-it}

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
   „LibrePhotos wird vorbereitet“ und wird von selbst zu LibrePhotos. Windows 11 legt ein neues Symbol vielleicht hinter den Pfeil **^**
   (**Ausgeblendete Symbole anzeigen**) neben der Uhr. Ziehe es von dort auf die Taskleiste, damit du es im Blick
   behältst.
6. Sag, was du tun möchtest, und tippe deinen Namen, siehe [Die ersten
   Fragen](../user-guide/first-steps.md#first-time-setup-wizard). Wähle dann den Ordner mit deinen Fotos, siehe [Deinen
   Fotoordner wählen](windows-standalone.md#photo-folder). LibrePhotos beginnt sofort, ihn zu lesen.

Die Modelle für Gesichtserkennung, Tags, Bildbeschreibungen und die semantische Suche werden bei der Einrichtung
einmalig in den Datenordner heruntergeladen. Dafür brauchst du eine Internetverbindung. <Since version="1.8.0" /> Deine
Fotos erscheinen, während der Download läuft.

Um LibrePhotos das nächste Mal vom Desktop zu starten, klicke mit der rechten Maustaste auf `librephotos.exe` und wähle
**Weitere Optionen anzeigen** → **Senden an** → **Desktop (Verknüpfung erstellen)** (unter Windows 10: direkt **Senden
an**).

Wenn es nicht starten kann, sagt die Seite in deinem Browser oder ein Meldungsfenster, was passiert ist. Siehe [Wenn es
nicht startet](windows-standalone.md#if-it-does-not-start).

## Wie aktualisiere ich von Hand? {#update-by-hand}

**Die installierte Version:** Beende LibrePhotos, lade dann die neue
[LibrePhotos-Setup.exe](https://github.com/LibrePhotos/librephotos/releases/latest/download/LibrePhotos-Setup.exe)
herunter und führe sie aus. Sie behält deine Bibliothek und deine Auswahl. Die Schritte unten sind für die
Zip-Datei.

Die Schritte gehen davon aus, dass das Programm in `C:\Users\<you>\LibrePhotos-app\librephotos` liegt. Benutze deinen
eigenen Ordner, wenn es woanders liegt.

1. [Sichere](windows-standalone.md#backing-up) die Datenbank. <Since version="1.4.0" /> Die neue Version legt auch selbst eine Kopie der
   Datenbank an, bevor sie sie ändert (siehe unten), aber eine Kopie auf einem anderen Laufwerk ist der sichere Weg
   zurück.
2. [Beende LibrePhotos](windows-standalone.md#quitting) und warte, bis sein Symbol im Infobereich der Taskleiste verschwindet. Das dauert ein paar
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
   `librephotos-old`. Behalte ihn eine Weile, wenn du vielleicht [zurückgehen](windows-standalone.md#going-back) willst.

<Since version="1.4.0" /> Was der erste Start nach einem Update macht:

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
**Mehr** > **Protokolle öffnen**) hat die Einzelheiten. Du kannst jederzeit zur alten Version [zurückgehen](windows-standalone.md#going-back).

## Ich benutze die Zip-Datei. Wie wechsle ich zur installierten Version? {#moving-to-the-installed-version}

<Since version="1.7.0" /> Ein LibrePhotos, das du selbst entpackt hast, kann zur installierten Version wechseln: ein
Eintrag im Startmenü, ein Symbol auf dem Desktop, ein optionaler Start, wenn du dich anmeldest, und **Deinstallieren**
in den Einstellungen von Windows. Deine Bibliothek zieht nicht um: Die installierte Version benutzt denselben
Datenordner, deine Fotos, Alben, Personen, Benutzer und Einstellungen sind also alle da.

Von 1.6.0 oder 1.5.x aus [aktualisiere zuerst von LibrePhotos aus](windows-standalone.md#update-from-the-app) auf diese Version, wie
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

Um zur entpackten Kopie zurückzugehen, deinstalliere LibrePhotos (siehe [Entfernen](windows-standalone.md#uninstalling)) und starte
`librephotos.exe` im alten Ordner wieder. Wenn die installierte Version die Datenbank in der Zwischenzeit
aktualisiert hat, spiele die Datenbank von vorher zurück, wie bei [Zurückgehen](windows-standalone.md#going-back).

## Update von 1.3.0 oder älter {#upgrading-from-130-or-older}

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

## Einen Ordner wählen {#choosing-a-folder}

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

## Deinen Download prüfen {#checking-your-download}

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

## Was das Installationsprogramm macht {#installer-details}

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
gerade beendet). <Since version="1.8.0" /> LibrePhotos Viewer darf offen bleiben. Die Version, die du hattest, bleibt in
`%LOCALAPPDATA%\Programs\LibrePhotos\librephotos-old`, wie nach einem [Update von
LibrePhotos aus](windows-standalone.md#update-from-the-app). Meist brauchst du das nicht: Das installierte LibrePhotos [aktualisiert
sich selbst](windows-standalone.md#update-from-the-app) auf dieselbe Weise wie die Zip-Datei.

<Since version="1.8.0" /> Ein Update lässt deine Entscheidungen, wie sie sind: Ein Symbol auf dem Desktop, das du
gelöscht hast, kommt nicht zurück, und LibrePhotos öffnet sich nur dann von selbst, wenn es das vorher auch tat. Das
Installationsprogramm fragt nicht noch einmal.

Wenn du vorher die Zip-Datei benutzt hast, siehe [Zur installierten Version wechseln](#moving-to-the-installed-version).

## Was ein Update macht {#update-on-disk}

Was auf deiner Festplatte neben dem Programmordner passiert (zum Beispiel in `C:\Users\<you>\LibrePhotos-app`):

- Der Download geht in `librephotos-1.5.0.partial` und wird in `librephotos-1.5.0` entpackt. Sonst ändert sich nichts,
  bis du neu startest. LibrePhotos zwischendurch zu beenden ist in Ordnung, und der nächste Start weiß, dass das Update
  bereit ist.
- Bei **Neu starten und aktualisieren** wird der alte Ordner `librephotos` in `librephotos-old` umbenannt und
  `librephotos-1.5.0` in `librephotos`. Verknüpfungen zu `librephotos\librephotos.exe` funktionieren weiter. Die neue
  Version startet mit denselben Optionen wie die alte (`--data-dir`, `--port`, ...).
- <Since version="1.9.0" /> Hält Windows noch kurz eine Datei in einem dieser Ordner fest (ein Virenscanner liest sie,
  ein Prozess der alten Version beendet sich noch), versucht LibrePhotos das Umbenennen bis zu 10 Sekunden lang erneut;
  `update.log` sagt, wie lange es gewartet hat. Ist der Ordner danach noch in Benutzung, wird jedes Umbenennen
  rückgängig gemacht, die alte Version startet wieder und ein Meldungsfenster sagt, warum.
- `librephotos-old` bleibt: Es ist der Weg [zurück zur vorherigen Version](windows-standalone.md#going-back). Das `librephotos-old` des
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

Bei der installierten Version (siehe [Installieren](windows-standalone.md#installing)) passiert dasselbe in
`%LOCALAPPDATA%\Programs\LibrePhotos`: `librephotos-1.8.0` neben `librephotos` und danach `librephotos-old`. Der Eintrag
im Startmenü startet weiter `librephotos\librephotos.exe`, und **Einstellungen > Apps > Installierte Apps** zeigt die
neue Version, sobald sie gestartet ist.

## Ohne Fragen installieren {#silent-install}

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

## Es noch einmal starten {#starting-again}

Pro Datenordner läuft nur ein LibrePhotos. Wenn du es startest, während es läuft, öffnet das nur das Fenster des
laufenden. <Since version="1.4.0" /> Ein Start, während der erste noch startet, zeigt die Benachrichtigung „Einen Moment bitte“,
wartet darauf und öffnet dann den Browser. Sonst passiert nichts. Sobald der erste seine Startseite zeigt, öffnet ein zweiter Start den Browser
sofort auf dieser Seite. <Since version="1.8.0" /> Ein Start, der fehlgeschlagen ist, blockiert den nächsten nicht
mehr, solange sein Meldungsfenster offen ist.

<Since version="1.8.0" /> Unter macOS und Linux hält auch jeder Hintergrundprozess von LibrePhotos den Datenordner, nicht
nur der Hauptprozess. Wenn der Hauptprozess mit Gewalt beendet wurde (Sofort beenden, ein Absturz), wartet ein Start
direkt danach mit derselben Benachrichtigung, bis die alten Hintergrundprozesse beendet sind (sie merken es innerhalb von
etwa einer halben Minute), und startet dann von selbst. Unter Windows enden die alten Hintergrundprozesse wie
bisher zusammen mit dem Hauptprozess.

Wenn du es stattdessen aus einem Terminal startest, gibt es sein Protokoll dort aus, und Ctrl-C beendet es. `--no-tray`
lässt das Symbol weg. Ohne Terminal geht diese Ausgabe nach `console.log` im Protokollordner. <Since version="1.4.0" />
Das Protokoll des Starts davor bleibt als `console.previous.log` daneben erhalten, damit ein fehlgeschlagener Start
auch nach einem neuen Versuch noch erklärt werden kann. Zu Befehlen siehe [Einen Befehl
ausführen](#running-a-command).

## Was das Beenden macht {#what-quitting-does}

Nur ein Admin sieht **LibrePhotos beenden** im Kontomenü, und nur in einem Browser auf dem PC, auf dem LibrePhotos
läuft. Ein Handy oder ein anderer Computer kann es nicht schließen, und eine Seite, die LibrePhotos über einen Reverse
Proxy erreicht, auch nicht.

Das Beenden stoppt alles: Die Worker und die Prozesse für maschinelles Lernen sind Kinder von `librephotos.exe` und
gehen mit ihm unter, auch wenn es im Task-Manager beendet wird.

<Since version="1.8.0" /> Beim Beenden lassen die Worker das Foto fertig werden, an dem sie gerade sind, bevor die
Prozesse für maschinelles Lernen beendet werden. Das kann bis zu einer halben Minute dauern, während ein Job
läuft. Der Job geht beim nächsten Start weiter. In einem Terminal überspringt ein zweites Ctrl-C das Warten.

<Since version="1.8.0" /> Beim Beenden schließt sich auch das [Fenster](windows-standalone.md#app-window). LibrePhotos bittet den
Browserprozess, den es für dieses Fenster gestartet hat, sich zu schließen, und beendet ihn, wenn er nach fünf
Sekunden noch da ist. Sonst beendet es nichts: nicht deinen eigenen Browser und keinen Prozess, den es nicht gestartet
hat. Ein Neustart für ein Update lässt das Fenster offen, und das Fenster geht mit der neuen Version weiter.

## Was die Prozesse sind {#what-the-processes-are}

LibrePhotos läuft als eine Handvoll Prozesse, jeder unter seinem eigenen Namen auf der Registerkarte **Details** des
Task-Managers, in `tasklist` und im Ressourcenmonitor, damit du sehen kannst, welcher Teil beschäftigt ist:

| Prozess | Was er macht |
|---|---|
| `librephotos.exe` | Der, den du gestartet hast: Webserver und API. Ihn zu schließen beendet alle anderen. |
| `librephotos-jobs.exe` | Führt die Warteschlange der Hintergrundjobs aus (Scans, Vorschaubilder, Jobs für maschinelles Lernen). |
| `librephotos-worker.exe` | Die Worker und Helfer der Job-Warteschlange, standardmäßig zwei Worker. |
| `librephotos-thumbnails.exe` | Vorschaubilder für RAW-Fotos. |
| `librephotos-metadata.exe` | Liest und schreibt EXIF/XMP-Metadaten (ExifTool). |
| `librephotos-faces.exe` | Gesichter finden und erkennen. |
| `librephotos-similarity.exe` | Der Index für ähnliche Fotos. |
| `librephotos-tags.exe` | Automatische Tags und die Bild- und Text-Embeddings für die semantische Suche. |
| `librephotos-captions.exe` | Bildbeschreibungen. |
| `librephotos-ocr.exe` | Texterkennung, solange ihr Modell nicht auf **Keine** steht. |
| `librephotos-nature.exe` | <Since version="1.9.0" /> Tiere und Pflanzen, sobald das Naturpaket an und sein Modell heruntergeladen ist. |

Die zusätzlichen Namen sind Hardlinks auf `librephotos.exe`, die beim ersten Start daneben angelegt werden. Sie
brauchen keinen zusätzlichen Speicherplatz. Wenn der Ordner schreibgeschützt ist, lassen sie sich nicht anlegen, und
jeder Prozess erscheint einfach als `librephotos.exe`. Die Prozesse für maschinelles Lernen hören nur auf
`127.0.0.1`.

<Since version="1.8.0" /> Das [Fenster](windows-standalone.md#app-window) ist ein `msedge.exe` (oder `chrome.exe`, `brave.exe`), gestartet
mit `--app` und einem `--user-data-dir` im Datenordner. Es ist kein Kind von `librephotos.exe`, deshalb bleibt das
Fenster offen, wenn du LibrePhotos im Task-Manager beendest.

## Wo was liegt {#where-things-go}

| Was | Wo |
|---|---|
| Datenbank | `db` im Datenordner, `%LOCALAPPDATA%\LibrePhotos\db` (mit `--data-dir` verschiebst du den ganzen Datenordner. Halte ihn auf einem lokalen Laufwerk, nicht auf einem Netzlaufwerk, siehe [Eine beschädigte SQLite-Datenbank](upgrading.md#sqlite-malformed)) |
| Datenbanksicherungen vor einem Update | <Since version="1.4.0" /> `%LOCALAPPDATA%\LibrePhotos\db\backups` (siehe [Aktualisieren](upgrading.md#sqlite-backups)) |
| Geheimer Schlüssel | `%LOCALAPPDATA%\LibrePhotos\protected_media\secret.key` (1.3.0 und älter: `logs\secret.key`, siehe unten) |
| Vorschaubilder, Profilbilder, Modelle für maschinelles Lernen | `%LOCALAPPDATA%\LibrePhotos\protected_media` |
| Protokolle | `%LOCALAPPDATA%\LibrePhotos\logs` (Infobereich der Taskleiste: **Mehr** > **Protokolle öffnen**) |
| <Since version="1.8.0" /> Der Port, den es benutzt, wenn 8000 belegt ist | `%LOCALAPPDATA%\LibrePhotos\web-port.json` (siehe [Einen anderen Port benutzen](#using-another-port)) |
| <Since version="1.8.0" /> Was LibrePhotos ohne Passwort in deinem Browser öffnet, bei jedem Start neu | `%LOCALAPPDATA%\LibrePhotos\open.key` (siehe [Ohne Passwort](../user-guide/other-devices.md#without-a-password)) |
| <Since version="1.8.0" /> Die Anmeldung und die Einstellungen des [Fensters](windows-standalone.md#app-window) | `%LOCALAPPDATA%\LibrePhotos\app-window`, und `app-window.json` daneben, solange das Fenster offen ist |
| Fotos | Bleiben, wo sie sind, siehe [Deinen Fotoordner wählen](windows-standalone.md#photo-folder) (`--photos D:\Pictures` erlaubt nur diesen Ordner) |

Um den Datenordner zu öffnen, wähle im Menü im Infobereich der Taskleiste **Mehr** > **Datenordner öffnen**, oder tippe
`%LOCALAPPDATA%\LibrePhotos` in die Adressleiste des Explorers und drücke die Eingabetaste.

## Optionen {#options}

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
in einem Tab deines Webbrowsers statt in [einem eigenen Fenster](windows-standalone.md#app-window). `--no-browser` öffnet nichts.

`--data-dir` und `--photos` gehören zu `librephotos.exe` selbst, deshalb stehen sie vor `run` oder `manage`:
`librephotos.exe run --data-dir D:\LibrePhotos` wird abgelehnt, und nach `manage` werden sie an den Befehl
weitergegeben, der sie nicht kennt.

Zwei Hintergrund-Worker führen die Jobs für Scan, Vorschaubilder und maschinelles Lernen aus. Das passt für einen PC
mit einem Benutzer. Setze `WORKER_CONCURRENCY`, bevor du `librephotos.exe` startest, um mehr zu benutzen (jeder Worker
ist eine vollständige Kopie des Backends, einige hundert MB RAM).

Die [Umgebungsvariablen](environment-variables.md) der Docker-Images funktionieren auch, gesetzt in der Konsole, bevor
du `librephotos.exe` startest. Die Optionen für das Datenverzeichnis oben füllen nur `BASE_DATA` und `BASE_LOGS`, wenn
sie nicht gesetzt sind. `PHOTOS` ist dasselbe wie `--photos`. Ein Standard-`SECRET_KEY` wird erzeugt und in
`protected_media\secret.key` im Datenverzeichnis aufbewahrt (Versionen nach 1.3.0; 1.3.0 und älter haben ihn im
Protokollverzeichnis aufbewahrt, und eine neuere Version verschiebt ihn beim ersten Start).

## Ordner, die LibrePhotos nicht anbietet {#photos-option}

Nicht angeboten werden die Ordner von Windows und von deinen Programmen (`C:\Windows`, `C:\Program Files`,
`C:\ProgramData`), `AppData` und der Datenordner von LibrePhotos selbst. Benutze `--photos`, um einen solchen Ordner zu
erlauben. Dann können nur er und das, was in ihm ist, gewählt werden.

<Since version="1.10.0" /> Jeder andere Ordner auf dem Laufwerk, auf dem Windows ist, kann gewählt werden, zum Beispiel
`C:\Photos`. Vorher ging das nur mit den Ordnern in deinem Benutzerordner.

## Einen Befehl ausführen {#running-a-command}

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

## Einen anderen Port benutzen {#using-another-port}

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
[Protokollordner](windows-standalone.md#if-it-does-not-start) listet jeden blockierten Port mit dem Programm auf, das ihn hält, zum Beispiel
`Port 8010 (exif): python.exe, process ID 4321`. Schließe dieses Programm, oder verschiebe den Dienst mit seiner
Variable `SIDECAR_PORT_<NAME>` (der Name in Klammern, siehe
[Umgebungsvariablen](sign-in-and-security.md#internal-service-address)). Umgebungsvariablen passen nicht in eine
Verknüpfung, starte LibrePhotos deshalb stattdessen aus einer kleinen `.cmd`-Datei daneben, zum Beispiel
`LibrePhotos.cmd`:

```bat
@echo off
set SIDECAR_PORT_EXIF=18010
start "" "%~dp0librephotos.exe"
```

## Selbst bauen {#building-it-yourself}

```powershell
cd apps\backend
py -3.14 -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt -r requirements.standalone.txt
.\.venv\Scripts\pip install --no-deps -r requirements.nodeps.txt
.\.venv\Scripts\python scripts\build_standalone.py --zip
```

Das baut das Frontend (Node 26 und Bun im PATH. `--skip-frontend` verwendet `apps/frontend/dist` wieder), sammelt die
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

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [LibrePhotos aus der Zip-Datei starten](#running-it): Der erste Scan hat gewartet, bis die Modelle heruntergeladen waren.
- [Es noch einmal starten](#starting-again): Nach einem Absturz startete LibrePhotos sofort und hat die Datenbank aktualisiert, während die alten Worker noch hineinschrieben.
- [Es noch einmal starten](#starting-again): Ein Start, während der erste noch lief, sagte „LibrePhotos is already starting“ (LibrePhotos startet schon). Nach einem fehlgeschlagenen Start hat der nächste bis zu zehn Minuten auf sein Meldungsfenster gewartet.
- [Was das Beenden macht](#what-quitting-does): Zuerst wurden die Prozesse für maschinelles Lernen beendet. Das Beenden während **Gesichter scannen** konnte deshalb den Job mit „Face service unreachable“ (Der Gesichtsdienst ist nicht erreichbar) scheitern lassen.
- [Einen anderen Port benutzen](#using-another-port): LibrePhotos startete nicht, solange ein anderes Programm Port 8000 benutzte.

**Bis 1.3.0**

- [LibrePhotos aus der Zip-Datei starten](#running-it): Der Browser öffnete sich erst nach den ersten Migrationen.
- [Wie aktualisiere ich von Hand?](#update-by-hand): Der erste Start nach einem Update hat nur die Datenbank aktualisiert, und es war nichts zu sehen, bis sich der Browser öffnete.
- [Es noch einmal starten](#starting-again): Ein zweiter Start während des Datenbank-Updates des ersten hat eine zweite Kopie gestartet, die einen Fehler zeigen und die Hintergrunddienste der ersten Kopie beenden konnte.
- [Einen anderen Port benutzen](#using-another-port): LibrePhotos hat trotzdem gestartet, obwohl ein Port eines Dienstes für maschinelles Lernen belegt war, und der Dienst ist bei jedem Foto des nächsten Scans fehlgeschlagen, mit dem Grund nur in `console.log`.
