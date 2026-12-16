---
title: "Fehlerberichte"
description: "Gespeicherte Fehlerberichte, was sie enthalten und wie du sie mit den Maintainern oder deinem eigenen Server teilst"
sidebar_position: 18
---

<Since version="1.6.0" />

Wenn etwas kaputtgeht, speichert LibrePhotos einen Bericht über den Fehler auf deinem Server. Nichts verlässt den Server, bis ein Admin es entscheidet: Fehler werden bereinigt aufbewahrt, damit du sie später noch teilen kannst, oder nie.

Sowohl das Backend (der Webserver und die Hintergrund-Worker) als auch die Web-App speichern ihre Fehler hier. Die Web-App gibt ihre Fehler an deinen Server weiter, nie direkt an einen Berichtsserver. <Since version="1.7.0" /> Ein Fehler, dessen Stack keine Zeile aus den eigenen Skripten der Web-App enthält, etwa einer, den eine Browser-Erweiterung auf der Seite auslöst, wird nicht gespeichert. Ebenso nicht ein Fehler eines Tabs, der während eines Upgrades offen war und einen Teil der alten Web-App nicht laden konnte: Der Tab [lädt sich stattdessen selbst neu](../installation/upgrading.md#open-pages). Er wird gespeichert, wenn das Neuladen eine Minute vorher nichts gebracht hat. <Since version="1.9.0" /> Auch ein Promise, das ohne Wert abgelehnt wird (`Promise.reject()`), wird nicht gespeichert: Es erschien als „Error: undefined“ ohne eine Zeile, auf die es zeigt.

Ein Problem mit einer deiner Dateien statt mit LibrePhotos ist eine Warnung im Protokoll und kein Bericht. <Since version="1.7.0" /> Dazu gehört ein Video, das ffmpeg gar nicht öffnen kann: *„Invalid data found when processing input“* (Beim Verarbeiten der Eingabe wurden ungültige Daten gefunden). Meistens ist es eine Aufnahme, die abbrach, bevor die Kamera oder das Handy sie fertig geschrieben hatte, oder eine Kopie, die auf halbem Weg stehen blieb: Der Scan führt es unter seinen fehlgeschlagenen Dateien auf, und das Video bekommt kein Vorschaubild, bis eine vollständige Kopie die Datei ersetzt.

<Since version="1.8.0" /> Ebenso ein Video, das ffmpeg öffnet, in dem es aber kein Bild findet: kein Frame, den es dekodieren kann, oder gar keine Videospur. Musik ist auch kein Video: Ein Lied (`.m4a`, `.mp3`, `.flac` und andere Audiodateien) in der Bibliothek überspringt der Scan stillschweigend, auch wenn sein Container MP4 sagt. Bis 1.7.0 wurde ein Lied in einem MP4-Container für ein Video gehalten, und jeder Versuch, sein Vorschaubild zu erstellen, speicherte einen Bericht. Ein hochgeladenes Lied wird ebenfalls abgelehnt. Lieder, die 1.7.0 schon importiert hat, bleiben als Videos ohne Bild in der Bibliothek: Lösche sie in LibrePhotos, und ein späterer Scan nimmt sie nicht wieder auf. Ein Bewegungsfoto, dessen Video sich nicht herauskopieren lässt, weil die Datei weg oder die Festplatte voll ist, ist ebenfalls eine Warnung, und das Foto bleibt ohne seine Bewegung.

<Since version="1.7.0" /> Die Windows-App speichert keinen Bericht mehr, wenn ein Browser seine Verbindung trennt, während der Server noch antwortet, zum Beispiel bei einem Tab, der geschlossen oder neu geladen wird, während die Seite lädt. Die Windows-Ereignisschleife von Python protokolliert das als „Exception in callback _ProactorBasePipeTransport._call_connection_lost()“ (Ausnahme im Callback ...) mit einem `ConnectionResetError` (WinError 10054) oder WinError 10022. Es war nichts falsch, und das Protokoll zeigt die Zeile trotzdem.

<Since version="1.8.0" /> Auch ein Ausfall des Netzwerks oder der Datenbank rund um LibrePhotos wird kein Bericht: eine Datenbank, die beim Verbinden nicht erreichbar ist, zum Beispiel für den Moment, in dem ihr Container neu startet, ein Download eines KI-Modells, der auch nach dem letzten Versuch scheitert oder abbricht, weil die Festplatte voll ist, und ein [Anmeldeanbieter, der nicht antwortet](settings/single-sign-on.md#when-something-goes-wrong). Das Protokoll zeigt eine Warnung, und ein Job, der das Modell braucht, schlägt fehl und sagt warum. Eine Abfrage, die bei funktionierender Datenbankverbindung scheitert, und ein Modellserver, der mit einem Fehler antwortet, werden weiterhin gemeldet.

<Since version="1.9.0" /> Auch das Stoppen oder Aktualisieren von LibrePhotos, während ein Browser noch eine Antwort offen hält, meist ein Video, das pausiert oder nur zum Teil geladen ist, wird kein Bericht mehr. Der Server wartet eine Weile auf eine solche Antwort (20 Sekunden in Docker, `--timeout-graceful-shutdown`), beendet sie dann und protokolliert „Cancel 1 running task(s), timeout graceful shutdown exceeded“; der Browser fragt den neu gestarteten Server erneut. Das Protokoll zeigt außerdem eine Warnung mit der beendeten Anfrage, etwa `GET /media/video/... was still answering when the server stopped`. Jeder andere Fehler einer Anfrage wird weiterhin gemeldet.

## Die Auswahl {#the-choices}

**Administration > Fehlerberichte senden** bestimmt, wohin neue Berichte gehen:

- **Aus: Berichte auf diesem Server behalten** (der Standard). Berichte werden gespeichert, und nichts wird gesendet.
- **Mein eigener Server**: dein eigenes [GlitchTip](https://glitchtip.com)- oder [Sentry](https://sentry.io)-Projekt. Trage seine DSN in [`SENTRY_DSN`](../installation/environment-variables.md#error-reporting) ein und starte neu. Bis dahin ist diese Auswahl ausgegraut.
- **Mit den LibrePhotos-Maintainern teilen**: der Fehler-Tracker der Maintainer unter `errors.librephotos.app`. Er hilft uns, Bugs zu finden und zu beheben, von denen wir sonst nur in einem Issue hören würden.

<Since version="1.8.0" /> LibrePhotos fragt seine Admins einmal, wenn der erste Bericht gespeichert wurde: ein Dialog **Hilfst du, Bugs in LibrePhotos zu beheben?** mit denselben Auswahlmöglichkeiten und **Nicht jetzt**. Solange nichts schiefgeht, fragt es nicht. Bis 1.7.0 fragte die Ersteinrichtung in einem eigenen Schritt, und ein Server aus der Zeit, bevor es Fehlerberichte gab, fragte gleich nach dem Update. Welcher Admin zuerst antwortet, antwortet für den Server: Die Frage kommt auf keinem Gerät zurück, und die Auswahl kann jederzeit unter **Administration > Fehlerberichte senden** geändert werden.

Wenn du das Teilen einschaltest, während Berichte gespeichert sind, kommt zuerst eine zweite Frage: **Auch die gespeicherten Berichte senden?** Sie listet die gespeicherten Berichte auf. **Nur neue Berichte** lässt sie auf deinem Server, **Auch diese senden** sendet sie ebenfalls.

## Die Seite Fehlerberichte {#the-error-reports-page}

**Fehlerberichte** (von der Einstellung aus verlinkt, unter `/admin/error-reports`) listet die gespeicherten Berichte auf, den neuesten zuerst: den Fehler, ob er vom Server oder von der Web-App kam, wann er zuletzt auftrat, wie oft, die Version und ob er gesendet wurde. Jeder Bericht hat:

- **Einmal senden**: Sendet nur diesen Bericht, ohne das Teilen einzuschalten. Er geht an den Server, der unter „Fehlerberichte senden“ gewählt ist, oder an die Maintainer, solange es ausgeschaltet ist.
- **Herunterladen**: Speichert den Bericht als JSON-Datei, genau das, was gesendet würde.
- **E-Mail**: Öffnet deine Mail-App mit einer Nachricht an die Maintainer (`bugs@reports.niaz.omg.lol`), die den Fehler nennt. Mail-Links können keine Dateien anhängen. Hänge also die Datei an, die **Herunterladen** gespeichert hat. Das funktioniert auch für einen Server ohne Internetzugang. Die Adresse wird von der eigenen [Report-Mail-Bridge](https://github.com/LibrePhotos/librephotos/tree/dev/tools/report-mail-bridge) der Maintainer empfangen, die auf einem Server in Deutschland läuft: Sie gibt gültige Berichtsdateien an den Fehler-Tracker der Maintainer weiter und verwirft alles andere in der Mail, auch deine Adresse, den Betreff und den Text. Eine Mail ohne gültige Berichtsdatei wird 30 Tage lang mit deiner Adresse, dem Betreff, dem Text und den Anhängen aufbewahrt, damit die Maintainer sie lesen können, und dann gelöscht.
- **Löschen**: Entfernt ihn von deinem Server.

**Alle senden** sendet jeden Bericht, der noch nicht gesendet wurde. **Alle löschen** entfernt sie alle. Berichte, die schon gesendet wurden, bleiben auf dem Server, an den sie gingen.

Es werden höchstens 30 Berichte aufbewahrt, keiner älter als 30 Tage. Derselbe Fehler noch einmal innerhalb eines Tages zählt als weiteres Auftreten desselben Berichts. <Since version="1.8.0" /> Das gilt auch, wenn zwei Prozesse (der Server und ein Worker) im selben Moment auf denselben Fehler stoßen: Ein Bericht wird erstellt und gesendet, der andere zählt als sein zweites Auftreten. Bis 1.7.0 konnten daraus zwei Berichte werden, und bei eingeschaltetem Senden wurden beide gesendet.

<Since version="1.9.0" /> Nach einem Update ist derselbe Fehler aus der neuen Version ein neuer Bericht, auch innerhalb des Tages: Bei eingeschaltetem Teilen wird er gesendet, und die Maintainer erfahren, dass eine Korrektur nicht geholfen hat. Bis 1.8.0 wurde er beim Bericht der Version davor mitgezählt und nicht gesendet.

## Was ein Bericht enthält {#what-a-report-holds}

Ein Bericht ist ein [Sentry-Event](https://develop.sentry.dev/sdk/data-model/event-payloads/), das aus einer Positivliste neu aufgebaut wird. Ein Feld, das LibrePhotos nicht kennt, kommt also nie durch. Er enthält:

- die ID, die Zeit und die Stufe des Events (`error`), die Plattform, den Namen des Loggers, die Version von LibrePhotos und die Umgebung (`production`). <Since version="1.9.0" /> Ein Server mit einem Build von `dev` oder aus dem Quellcode gibt als Version `dev+` und die ersten zehn Zeichen seines Commits an, etwa `dev+36c95c9c7f`, statt nur `dev`;
- den Typ und die Meldung des Fehlers und seinen Stack: Datei, Funktion, Zeile und Spalte sowie bis zu fünf Codezeilen um jede Zeile;
- bei einem protokollierten Fehler die Protokollmeldung mit ihren eingesetzten Werten;
- den Namen und die Version des SDK für Fehlerberichte, die Python-Laufzeit, das Betriebssystem und den Browser, und bei einem Fehler der Web-App den User-Agent des Browsers;
- bei einem Serverfehler die HTTP-Methode und das URL-Muster (wie `/api/photos/{pk}/`), nie die Adresse selbst;
- ob er vom Server oder von der Web-App kam.

<Since version="1.9.0" /> Ein Bericht sagt außerdem, wie LibrePhotos läuft, in Wörtern aus einer kurzen festen Liste, damit die Maintainer ein Docker-Problem von einem der Windows-App unterscheiden können:

| Tag | Werte |
| --- | --- |
| `install` | `docker`, `windows-app`, `mac-app`, `linux-app` oder `source` |
| `db` | `sqlite` oder `postgresql` |
| `role` | der Prozess: `web`, `worker`, ein Sidecar wie `thumbnail` oder ein Verwaltungsbefehl wie `scan` oder `migrate` |
| `os` | `linux`, `windows` oder `macos` |
| `arch` | der Prozessor: `x86_64` oder `arm64` |
| `origin` | `shell`, nur bei einem Fehler von Code, der in eine Shell eingetippt wurde (`python -c`, `manage.py shell`), statt von LibrePhotos selbst |

Ein Serverfehler enthält außerdem den Namen und die Version des Betriebssystems (die Windows- oder macOS-Version, unter Linux die Kernel-Version wie `6.8.0`, mit `wsl2` oder `linuxkit` für Docker Desktop) und die Python-Version. Ein Fehler der Web-App bekommt nur `install` und `db`. Diese Angaben stammen von LibrePhotos selbst, nie aus dem Fehler, und keine davon nennt eine Person, einen Ordner oder einen Computer.

Bevor ein Bericht gespeichert wird, wird jeder Text darin bereinigt. Diese werden durch Platzhalter wie `<library>`, `<name>` oder `<email>` ersetzt:

- Pfade unterhalb eines Bibliotheksordners, des Datenordners und des Medienordners, andere absolute Pfade und Benutzerordner;
- die Dateinamen von Fotos, Videos, RAW- und Sidecar-Dateien;
- Benutzernamen, Vor- und Nachnamen und E-Mail-Adressen von Benutzern und die Namen von Personen, Alben, Ereignissen und Tags;
- E-Mail-Adressen, IP-Adressen, URLs und die Hostnamen dieses Servers.

<Since version="1.7.0" /> Ein Name wird nur im Text einer Meldung ersetzt, nicht in den Namen von Code (Dateien, Module, Funktionen, Fehlertypen), die der Stack auflistet. Ein Name, der eine Zahl ist, ein Wort wie „from“ oder „not“ oder eine HTTP-Methode wie „POST“, bleibt unberührt. Ein Tag mit diesem Namen löscht ihn also nicht aus jedem Bericht.

Ein Bericht enthält nie: deine Fotos, die Anfrage (ihre Adresse, Abfrage, ihren Body, Cookies und Header, Login-Tokens eingeschlossen), den angemeldeten Benutzer, Breadcrumbs, lokale Variablen, Zusatzdaten, die Tags des Fehlers (nur die oben genannten werden gesetzt), die installierten Pakete, andere Threads, den Namen des Servers oder seine Befehlszeile und Ordner.

Pfade zum eigenen Code von LibrePhotos bleiben erhalten, relativ gemacht (`api/photos/files.py`, `site-packages/django/...`), damit ein Stack lesbar bleibt. Die Skriptdateien der Web-App bleiben nur als Pfade erhalten (`/assets/index-abc123.js`).

Das Senden eines Berichts ist eine HTTPS-Anfrage von deinem Server an den gewählten Server, ohne etwas anderes über deinen Server. Dieser Server sieht die IP-Adresse deines Servers, wie bei jeder Verbindung.

## Für deinen eigenen Server {#for-your-own-server}

[`SENTRY_DSN`](../installation/environment-variables.md#error-reporting) nimmt die DSN eines GlitchTip- oder Sentry-Projekts auf. Dein Server bekommt dieselben bereinigten Berichte wie die Maintainer. [`ERROR_REPORTING_MAINTAINERS_DSN`](../installation/environment-variables.md#error-reporting) enthält das Projekt der Maintainer. Setze es auf leer, damit das Teilen mit den Maintainern auf deinem Server nicht verfügbar ist.
