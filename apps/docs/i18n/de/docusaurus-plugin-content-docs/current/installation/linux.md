---
title: "LibrePhotos für Linux"
description: "LibrePhotos auf dem Linux-Desktop, Schritt für Schritt: installieren mit einem Befehl, der erste Start, das Symbol in der Leiste, beenden, dein Fotoordner, aktualisieren, sichern und entfernen. Für Administratoren: Befehle, Ports und Dateien."
sidebar_position: 6.5
---

<Since version="1.9.0" /> Auf dieser Seite geht es um das Programm für deinen eigenen Linux-Computer. Für ein NAS oder
einen Server, der immer läuft, nimm [Docker](index.md#docker).

:::tip Installieren
Öffne ein Terminal, füge diese Zeile ein und drücke Enter:

```bash
curl -fsSL https://github.com/LibrePhotos/librephotos/releases/latest/download/install-linux.sh | sh
```

Für Ubuntu 22.04, Debian 12, Fedora 36, openSUSE Tumbleweed, Arch und andere Systeme, die so alt oder neuer sind, auf
einem Computer mit Intel-, AMD- oder ARM-Prozessor (64 Bit).
:::

## Was ist das? {#what-it-is}

LibrePhotos hält deine Fotobibliothek auf deinem Computer. Es liest deine Fotos, erkennt, was darauf zu sehen ist, und
lässt dich danach suchen, zum Beispiel nach „Hund“ oder „Strand“.

Du nutzt LibrePhotos in deinem Webbrowser. Deine Fotos bleiben auf deinem Computer, und LibrePhotos lädt sie nicht hoch.
Wenn du den Browser schließt, läuft LibrePhotos weiter, siehe [Wo ist LibrePhotos?](#panel-icon)

Willst du nur die Bilder in deinen Ordnern ansehen und nicht danach suchen, was darauf zu sehen ist, reicht der
[LibrePhotos Viewer](../user-guide/desktop/index.md). [Welches Programm brauche ich?](/download) hilft dir bei der Wahl.

## Wie installiere ich es? {#installing}

Nimm den Befehl oben, als du selbst und ohne `sudo`. Er lädt LibrePhotos herunter (etwa 200 MB), prüft den Download, legt
es in `.local/opt/librephotos` in deinem persönlichen Ordner ab und fügt **LibrePhotos** zu deinem Anwendungsmenü hinzu.
Danach öffnet er LibrePhotos.

Außerhalb deines persönlichen Ordners ändert sich nichts. Andere Personen mit einem Konto auf diesem Computer
installieren es für sich selbst.

Du kannst [das Skript vorher lesen](https://github.com/LibrePhotos/librephotos/blob/dev/apps/backend/linux/install.sh)
oder [von Hand installieren](#by-hand).

## Was passiert, wenn ich es zum ersten Mal öffne? {#running-it}

LibrePhotos öffnet sich von selbst. Der erste Start dauert ein bis zwei Minuten. Auf der Seite steht **LibrePhotos wird
vorbereitet**, und sie wird zu LibrePhotos, wenn alles fertig ist.

![Die Seite, die LibrePhotos beim ersten Start zeigt, auf Englisch: LibrePhotos is getting ready.](/img/guide/first-start-getting-ready.webp)

Steht auf der Seite etwas anderes, siehe [Was tun, wenn es nicht startet?](#if-it-does-not-start)

Dann stellt LibrePhotos drei kurze Fragen:

1. Was du mit deinen Fotos machen möchtest.
2. Deinen Namen und ein Passwort. Damit meldest du dich an.
3. Wo deine Fotos sind, siehe [Welchen Ordner wähle ich?](#photo-folder)

Danach liest LibrePhotos deine Fotos. Die ersten erscheinen nach ein paar Sekunden, die anderen folgen von selbst.
[Erste Schritte](../user-guide/first-steps.md#first-time-setup-wizard) erklärt die Fragen genauer.

Um zu erkennen, was auf deinen Fotos ist, lädt LibrePhotos einmal etwa 1 GB herunter. Danach kannst du oben in das
Suchfeld eingeben, was du suchst.

## Wo ist LibrePhotos? Ich sehe kein Fenster. {#panel-icon}

LibrePhotos läuft im Hintergrund und zeigt seine Seiten in deinem Browser. Sein Symbol, das LibrePhotos-Logo, ist in der
Leiste neben der Uhr. Klicke mit der rechten Maustaste darauf, um das Menü zu sehen:

- Ganz oben in Grau, was LibrePhotos gerade macht, zum Beispiel **LibrePhotos läuft**.
- **Meine Fotos öffnen** öffnet LibrePhotos in deinem Browser.
- **Beim Start des Computers öffnen**, siehe [Soll LibrePhotos mit meinem Computer starten?](#start-at-login)
- **Hilfe** öffnet diese Seite.
- Unter **Mehr** findest du **Nach Updates suchen**, **Datenordner öffnen** und **Protokolle öffnen**.
- **LibrePhotos beenden**.

KDE Plasma, Xfce, Cinnamon, MATE, LXQt und Ubuntu zeigen das Symbol. GNOME unter Fedora, Debian und Arch hat keinen Platz
für solche Symbole, solange du nicht die Erweiterung [AppIndicator and KStatusNotifierItem
Support](https://extensions.gnome.org/extension/615/appindicator-support/) installierst. Du brauchst das Symbol nicht:
Alles aus seinem Menü gibt es auch in LibrePhotos selbst.

## Wie beende ich LibrePhotos? {#quitting}

Klicke oben rechts in LibrePhotos auf den runden Knopf mit deinen Anfangsbuchstaben und wähle **LibrePhotos beenden**,
oder wähle es im Menü des Symbols in der Leiste.

Auf der Seite steht dann **LibrePhotos ist geschlossen** und wie du es wieder öffnest. LibrePhotos fragt vorher nach,
wenn es noch an deinen Fotos arbeitet oder noch Fotos hochgeladen werden. Den Eintrag sehen nur Admins, also auch die
Person, die LibrePhotos eingerichtet hat, und nur in einem Browser auf diesem Computer.

Den Browser zu schließen beendet LibrePhotos nicht. Dich vom Computer abzumelden schon.

## Wie öffne ich es wieder? {#opening-again}

Klicke in deinem Anwendungsmenü auf **LibrePhotos**. Das geht auch, wenn LibrePhotos schon offen ist. Oder gib
`librephotos` in ein Terminal ein.

Wenn du ein Lesezeichen von LibrePhotos öffnest, während es geschlossen ist, steht auf der Seite **LibrePhotos ist
geschlossen** und wie du es öffnest. Sie geht von selbst weiter, sobald LibrePhotos wieder läuft.

## Welchen Ordner wähle ich? {#photo-folder}

Die Liste zeigt deinen Bilderordner, jedes angeschlossene Laufwerk mit seinem Namen, die Ordner Schreibtisch, Dokumente
und Downloads und die anderen Ordner in deinem persönlichen Ordner. Klicke auf den Ordner mit deinen Fotos. Die Ordner
darin gehören dazu.

Später kannst du unter **Administration > Benutzer** einen anderen Ordner wählen.

### Meine Fotos sind auf einem externen Laufwerk {#external-drive}

Schließe das Laufwerk an und öffne es einmal in deinem Dateimanager, damit Linux es einbindet. Nach ein paar Sekunden
erscheint es in der Liste. Klicke auf den Ordner mit deinen Fotos darauf.

Danach kannst du das Laufwerk abziehen. Du kannst deine Fotos weiter ansehen und durchsuchen, weil LibrePhotos kleinere
Kopien davon auf deinem Computer behält. Siehe [Fotos auf einem externen
Laufwerk](../user-guide/library.md#external-drive).

## Soll LibrePhotos mit meinem Computer starten? {#start-at-login}

Das entscheidest du. Es ist aus, bis du es einschaltest. Wenn du LibrePhotos zum zweiten Mal öffnest und es Fotos hat,
fragt es dich einmal danach.

Ändern kannst du es jederzeit:

- im Menü des Symbols in der Leiste mit **Beim Start des Computers öffnen**, oder
- in der **Administration** unter **Seiteneinstellungen** mit **LibrePhotos beim Start dieses Computers von selbst
  öffnen**.

Wenn es mit deinem Computer startet, öffnet es deinen Browser nicht.

## Was tun, wenn es nicht startet? {#if-it-does-not-start}

Auf der Seite in deinem Browser steht, was passiert ist. Deinen Fotos ist in keinem dieser Fälle etwas passiert.

| Auf der Seite steht | Was du tun kannst |
| --- | --- |
| **LibrePhotos konnte nicht starten** | Öffne **LibrePhotos** noch einmal. Dieselbe Seite geht dann von selbst weiter. Steht es wieder da, starte den Computer neu und versuche es noch einmal. |
| **LibrePhotos ist nicht mehr geöffnet** | Es wurde geschlossen oder hat sich selbst beendet. Öffne **LibrePhotos** noch einmal. |
| **Auf diesem Computer ist nicht genug Platz frei** | Lösche, was du nicht mehr brauchst, und öffne **LibrePhotos** noch einmal. |
| **Ein anderes Programm ist im Weg** | Starte den Computer neu und öffne **LibrePhotos** vor anderen Programmen. Bleibt es dabei, siehe [Einen anderen Port verwenden](#using-another-port). |

Startet es immer noch nicht, steht der Grund am Ende der Datei `console.log` im Ordner
`~/.local/share/LibrePhotos/logs`. Hast du LibrePhotos seitdem noch einmal geöffnet, steht er in `console.previous.log`.

Wenn du um Hilfe bittest, schicke das Ende dieser Datei mit. Lies es vorher: Es können Namen deiner Fotos und Ordner darin
stehen.

## Kann ich meine Fotos auf dem Handy ansehen? {#other-devices}

LibrePhotos öffnet sich nur auf diesem Computer, bis du andere hereinlässt. Für ein Handy, ein Tablet oder einen anderen
Computer in deinem Heimnetz:

1. Klicke auf diesem Computer oben rechts auf das Handy-Symbol (**Phone and family**, Handy und Familie).
2. Klicke auf **Für andere Geräte öffnen**.
3. Richte die Kamera deines Handys auf den Code auf der Seite und melde dich mit deinem Namen und Passwort an. Auf der
   Seite steht auch, wie du [das Handy sicherst](../user-guide/other-devices.md#back-up-your-phone).

Findet das Handy nichts, ist vielleicht eine Firewall im Weg. Öffne darin den Port von LibrePhotos:

```bash
sudo ufw allow 8000/tcp                                             # Ubuntu
sudo firewall-cmd --permanent --add-port=8000/tcp && sudo firewall-cmd --reload   # Fedora, openSUSE
```

[Handy und andere Geräte](../user-guide/other-devices.md) erklärt, wie du es wieder schließt.

## Ich habe mein Passwort vergessen {#forgotten-password}

Öffne ein Terminal, gib das mit dem Namen ein, mit dem du dich anmeldest, und wähle ein neues:

```bash
librephotos manage changepassword heinz
```

## Wie aktualisiere ich? {#updating}

Ein Update ersetzt das Programm und behält deine Bibliothek: Deine Fotos, Alben, Personen, Benutzer und Einstellungen
sind danach alle noch da.

### Aktualisieren in LibrePhotos {#update-from-the-app}

Gibt es eine neuere Version, zeigt die **Administration** eine Karte **Update verfügbar**, und das Menü des Symbols in
der Leiste hat einen Eintrag dafür.

1. Klicke auf der Karte auf **Update herunterladen**. LibrePhotos lädt die neue Version herunter und läuft dabei weiter.
2. Wenn sie bereit ist, klicke auf **Neu starten und aktualisieren**. Arbeitet LibrePhotos noch an deinen Fotos, fragt es
   vorher. Diese Arbeit geht nach dem Neustart weiter.
3. LibrePhotos beendet sich, setzt die neue Version ein und öffnet sich wieder. Die Seite in deinem Browser lädt von
   selbst neu.

### Aktualisieren mit dem Befehl {#update-by-hand}

Beende LibrePhotos und führe den [Befehl zum Installieren](#installing) noch einmal aus.

### Zurück zur vorigen Version {#going-back}

1. Beende LibrePhotos.
2. Tausche die beiden Programmordner:

   ```bash
   cd ~/.local/opt
   mv librephotos librephotos-new
   mv librephotos-old librephotos
   ```

3. Hat die neue Version die Datenbank aktualisiert, lege die Kopie von vor dem Update zurück: die neueste in `db/backups`
   im Datenordner, wie unter [Ein Backup zurückspielen](upgrading.md#restore) beschrieben.
4. Öffne **LibrePhotos**.

## Wie sichere ich meine Bibliothek? {#backing-up}

Deine Fotos bleiben in deinen eigenen Ordnern: Sichere sie wie immer. Was LibrePhotos über sie weiß, zum Beispiel Alben,
Namen von Personen und Favoriten, liegt in seinem Datenordner.

1. Beende LibrePhotos.
2. Kopiere den Ordner `~/.local/share/LibrePhotos`, zum Beispiel auf ein externes Laufwerk. Drücke im Dateimanager in
   deinem persönlichen Ordner **Strg+H**, um `.local` zu sehen.

Der Ordner `db` und `protected_media/secret.key` darin sind die Teile, die du nicht zurückbekommst, indem LibrePhotos
deine Fotos neu liest.

## Wie entferne ich LibrePhotos? {#uninstalling}

```bash
~/.local/opt/librephotos/uninstall.sh
```

Das beendet LibrePhotos und entfernt das Programm, seinen Eintrag im Anwendungsmenü und seinen Start mit dem Computer.

Deine Fotos in deinen eigenen Ordnern bleiben, wie sie sind. Deine Bibliothek bleibt in `~/.local/share/LibrePhotos`,
damit LibrePhotos sie wiederfindet, wenn du es später neu installierst. Willst du auch die Bibliothek löschen, hänge
`--delete-data` an.

## Für Administratoren {#administrators}

Der Rest dieser Seite ist technisch. Du brauchst ihn nicht, um LibrePhotos zu nutzen.

### Was im Programm steckt {#inside-the-program}

Es ist dasselbe Programm wie die Apps für [Windows](windows-standalone.md) und [Mac](macos.md): der API-Server, die
Weboberfläche, die Job-Worker, alle Dienste für maschinelles Lernen, ExifTool und ffmpeg, mit
[Nuitka](https://nuitka.net/) kompiliert. Python, Docker oder ein Datenbankserver müssen also nicht installiert sein. Die
Datenbank ist SQLite. Es antwortet unter `http://127.0.0.1:8000/` oder unter [einer anderen
Adresse](#using-another-port), wenn ein anderes Programm diese benutzt.

Es braucht glibc 2.35 oder neuer, läuft also nicht unter Alpine, und Perl, worin ExifTool geschrieben ist. Fast jeder
Linux-Desktop hat Perl, und das Installationsskript prüft es. ffmpeg ist ein eigener, minimaler Build von LibrePhotos
unter der GPL (Version 2 oder neuer).

Die Benachrichtigungen, das Menü in der Leiste und die Seiten, die LibrePhotos beim Starten zeigt, nutzen die Sprache
deines Computers, bisher Englisch, Deutsch oder Französisch. `LIBREPHOTOS_LANGUAGE=en`, `=de` oder `=fr` legt sie fest.

### Wo alles liegt {#where-things-go}

| Was | Wo |
| --- | --- |
| Das Programm | `~/.local/opt/librephotos` |
| Datenbank, Vorschaubilder, Modelle, geheimer Schlüssel | `~/.local/share/LibrePhotos` |
| Protokolle (`console.log`, `update.log`, ...) | `~/.local/share/LibrePhotos/logs` |
| Der Port, wenn 8000 belegt ist | `web-port.json` im Datenordner |
| Der Eintrag im Anwendungsmenü und seine Symbole | `~/.local/share/applications/com.librephotos.server.desktop`, `~/.local/share/icons/hicolor` |
| Der Befehl | `~/.local/bin/librephotos` |
| Beim Start des Computers öffnen | `~/.config/autostart/com.librephotos.server.desktop` |
| Deine Fotos | wo sie sind; LibrePhotos verschiebt und kopiert sie nicht |

`XDG_DATA_HOME` und `XDG_CONFIG_HOME` verschieben diese Ordner.

### Von Hand installieren {#by-hand}

Jede Version hat `librephotos-linux-x64.zip` und `librephotos-linux-arm64.zip`, beide auch mit der Version im Namen, und
ihre Prüfsummen in `SHA256SUMS-linux-x64` und `SHA256SUMS-linux-arm64`:

```bash
sha256sum -c SHA256SUMS-linux-x64 --ignore-missing
unzip librephotos-linux-x64.zip -d ~/.local/opt
~/.local/opt/librephotos/librephotos app-menu on
```

`app-menu on` legt den Eintrag im Anwendungsmenü und den Befehl `librephotos` an, `app-menu off` entfernt beide.

Das Installationsskript nimmt `--version=1.9.0` für eine bestimmte Version und `--no-start`. `LIBREPHOTOS_FOLDER` wählt
einen anderen Ordner:

```bash
curl -fsSL https://github.com/LibrePhotos/librephotos/releases/latest/download/install-linux.sh | LIBREPHOTOS_FOLDER=/opt/photos/librephotos sh
```

### Einen Befehl ausführen {#running-a-command}

```bash
librephotos --help
librephotos manage createadmin admin admin@example.com
librephotos --data-dir /mnt/photos/LibrePhotos run
librephotos start-at-login on
```

Beende LibrePhotos, bevor du es von Hand startest, oder nimm einen anderen Datenordner. `manage <command>` führt jeden
`manage.py`-Befehl mit demselben Datenordner aus; Optionen wie `--data-dir` stehen vor `manage`. Findet deine Shell
`librephotos` nicht, melde dich ab und wieder an oder nimm `~/.local/bin/librephotos`.

Ohne Desktop, zum Beispiel über SSH, startet LibrePhotos ohne Symbol und öffnet keinen Browser. Für einen Computer, der
immer läuft, ist [Docker](index.md#docker) die bessere Wahl.

### Einen anderen Port verwenden {#using-another-port}

LibrePhotos zeigt seine Seiten auf Port 8000. Benutzt ein anderes Programm diesen Port, nimmt LibrePhotos von selbst
einen freien, öffnet die richtige Adresse und behält den Port für das nächste Mal. [Wie der Port gewählt
wird](windows-administrators.md#using-another-port), ist wie unter Windows.

Um den Port selbst zu wählen, zum Beispiel für ein Lesezeichen, das sich nie ändern darf:

```bash
librephotos run --port 8080
```

Einen Port, den du angibst, ersetzt LibrePhotos nie: Ist er belegt, sagt es das und startet nicht. Die Dienste haben
eigene Ports ab 8001; die Variablen `SIDECAR_PORT_*` in [Umgebungsvariablen](environment-variables.md) verschieben sie.

### Die Dateien eines Updates {#update-files}

LibrePhotos lädt die Version von GitHub herunter und prüft sie mit den Prüfsummen der Version. Neben dem Programmordner:

- Der Download kommt in `librephotos-1.9.1.partial` und wird nach `librephotos-1.9.1` entpackt.
- Bei **Neu starten und aktualisieren** wird `librephotos` in `librephotos-old` umbenannt und der neue Ordner in
  `librephotos`. Anwendungsmenü, Befehl und der Start mit dem Computer starten weiter denselben Pfad.
- `librephotos-old` bleibt als Weg [zurück zur vorigen Version](#going-back). Jedes Update schreibt `update.log` in den
  Protokollordner.

Die Karte verlinkt stattdessen die Schritte von Hand, wenn LibrePhotos neben seinem Ordner nicht schreiben darf oder wenn
der Datenordner oder ein Fotoordner darin liegt.

### Von Docker kommend {#coming-from-docker}

Es gibt keinen Import aus einer Docker-Installation: Die Datenbank speichert die Pfade der Fotos so, wie der Container
sie sieht (`/data/...`). Du kannst mit einer leeren Bibliothek anfangen und dieselben Ordner neu einlesen. Fotos, Daten,
Orte, Dinge und Gesichter kommen aus den Dateien zurück, aber Alben, Namen von Gesichtern, Favoriten und andere
Änderungen aus LibrePhotos nicht.

### Selbst bauen {#building-it-yourself}

[The Linux app](../development/contribution/backend/linux-app.md) beschreibt die Schritte, auf Englisch.
