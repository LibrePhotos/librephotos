---
title: "Aktualisieren"
description: "Wie LibrePhotos seine Datenbank aktualisiert, die automatischen SQLite-Backups und wie du eines zurückspielst, der Weg zurück zu einer älteren Version und das Update in zwei Schritten für Installationen, die älter als 2026w10 sind."
sidebar_position: 13
---

# LibrePhotos aktualisieren

:::info Unter Windows, auf einem Mac oder unter Linux
LibrePhotos sagt dir, wenn es eine neue Version gibt, und aktualisiert sich mit zwei Klicks selbst. Siehe [Unter Windows aktualisieren](windows-standalone.md#updating), [auf einem Mac](macos.md#updating) oder [unter Linux](linux.md#updating). Der größte Teil dieser Seite ist für Administratoren gedacht, die LibrePhotos mit Docker betreiben.
:::

Jede Version von LibrePhotos bringt eigene Datenbank-Migrationen mit. Das Backend wendet sie bei jedem Start von selbst an. Ein Update besteht also normalerweise nur darin, die neuen Images zu holen und wieder zu starten. Die genauen Befehle hängen davon ab, wie du LibrePhotos installiert hast:

- [Standard-Docker-Installation](standard-install.md#updating)
- [Installation mit einem einzigen Container](unified-deployment.md): Hole `reallibrephotos/librephotos-unified` noch einmal und erstelle den Container neu.
- [unRAID](unraid.md)
- [LibrePhotos für Windows](windows-standalone.md#updating): <Since version="1.5.0" /> **Update herunterladen** auf der Karte „Update verfügbar“ (oder im Menü im Infobereich der Taskleiste), dann **Neu starten und aktualisieren**. Von Hand, und bis 1.4.0: Beende LibrePhotos über den Infobereich der Taskleiste, benenne den alten Programmordner um, entpacke die neue Version daneben und starte sie.
- [Mac-App](macos.md#updating): <Since version="1.7.0" /> **Update herunterladen** auf der Karte „Update verfügbar“ (oder im Menü in der Menüleiste), dann **Neu starten und aktualisieren**. Die vorherige Version bleibt neben der App als `LibrePhotos Server.app-old` erhalten.
- [LibrePhotos für Linux](linux.md#updating): <Since version="1.9.0" /> **Update herunterladen** auf der Karte „Update verfügbar“, dann **Neu starten und aktualisieren**, oder der Befehl zum Installieren noch einmal. Die vorherige Version bleibt neben dem Programmordner als `librephotos-old` erhalten.
- [Kubernetes](https://github.com/LibrePhotos/librephotos/tree/dev/deploy/k8s#upgrading): Die Image-Tags in `kustomization.yaml` sind festgelegt. Wechsle also zum Tag der neuen Version, dessen Manifeste ihre Images nennen. Seit 1.3.0 betreiben die Manifeste PostgreSQL 16 statt 13. Eine ältere Installation überträgt ihre Datenbank deshalb zuerst mit einem Dump und einer Wiederherstellung. <Since version="1.8.0" /> `DB_NAME` steht jetzt nicht mehr in `config/backend.env`, sondern in `config/database.env`, das auch PostgreSQL liest: für den Namen der Datenbank, die es auf einem neuen Volume anlegt, und in seinen Probes. Hast du `DB_NAME` in `backend.env` geändert, setze es in der neuen Datei erneut.

<Since version="1.5.0" /> LibrePhotos braucht PostgreSQL 15 oder neuer. Die mitgelieferten Compose-Dateien (18) und die Kubernetes-Manifeste (16) nutzen schon eine neuere Version. Richtest du LibrePhotos auf dein eigenes PostgreSQL 14 oder älter, aktualisiere diesen Server, bevor du LibrePhotos aktualisierst. Sonst bricht das Backend beim Start mit einem Fehler ab, der die Version nennt.

Sichere deine Datenbank vor jedem Update. Das ist der einzige Weg zurück, falls eine Migration auf halbem Weg scheitert, und es kostet wenig:

```sh
# Standard Docker setup, from the folder with your docker-compose.yml and .env
docker compose exec -T db pg_dump -U docker librephotos > librephotos-backup.sql
```

Ersetze `docker` und `librephotos` durch `dbUser` und `dbName` aus deiner `.env`, falls du sie geändert hast.

Die [LibrePhotos für Windows](windows-standalone.md) und die [Installation mit einem einzigen Container](unified-deployment.md) mit SQLite machen dieses Backup selbst, siehe unten. Bewahre unter Windows außerdem eine eigene Kopie des Ordners `db` und von `protected_media\secret.key` auf einem anderen Laufwerk auf, wie es [Sichern und Wiederherstellen](windows-standalone.md#backing-up) Schritt für Schritt zeigt.

<Since version="1.8.0" /> Die mitgelieferten Docker-Compose-Dateien und Kubernetes-Manifeste geben dem Backend 35 Sekunden zum Anhalten, damit laufende Aufgaben fertig werden oder wieder in die Warteschlange kommen. Betreibst du LibrePhotos mit eigenen Einstellungen, gib dem Backend mindestens 35 Sekunden, bevor es zwangsweise angehalten wird.

## „LibrePhotos wird aktualisiert“ {#updating-screen}

<Since version="1.4.0" /> Bis 1.3.0 zeigte die Web-App leere Seiten oder die Anmeldemeldung „No connection to backend server, try again in a few minutes.“ (Keine Verbindung zum Backend-Server, versuche es in ein paar Minuten noch einmal.), während das Backend nicht antwortete.

Während das Backend die Datenbank aktualisiert oder startet, zeigt die Web-App eine Seite, die das sagt, statt der Anmeldung oder deiner Fotos. Sie fragt alle 5 Sekunden nach und geht von selbst dorthin zurück, wo du warst, sobald LibrePhotos wieder antwortet. **Jetzt prüfen** fragt sofort nach.

- **LibrePhotos wird aktualisiert**: Das Update der Datenbank läuft. Ein paar Minuten sind normal. Eine große Bibliothek kann länger dauern. Halte in der Zwischenzeit die Container nicht an und beende die Windows-App nicht. Nach 15 Minuten ergänzt die Seite einen Hinweis. Wenn sich eine Stunde lang nichts ändert, sieh in `command_migrate.log` im Ordner mit den Logs nach.
- **LibrePhotos wird vorbereitet**: <Since version="1.8.0" /> Das ist der erste Start einer neuen Windows- oder Mac-App. Sie richtet die Datenbank ein. Das dauert ein bis zwei Minuten.
- **LibrePhotos startet**: Das Update ist fertig, und das Backend startet seine Dienste.
- **LibrePhotos antwortet nicht**: Der Browser bekommt vom Backend überhaupt keine Antwort, zum Beispiel während sein Container neu startet. Dauert das an, prüfe, ob der Backend-Container (`docker compose ps`) oder die Windows-App läuft.
- **LibrePhotos ist nicht mehr geöffnet**, **LibrePhotos konnte nicht starten**: <Since version="1.8.0" /> Die Windows- oder Mac-App läuft nicht mehr. Siehe [Wenn es nicht startet](windows-standalone.md#if-it-does-not-start).
- **Das Update konnte nicht abgeschlossen werden**: Das Update der Datenbank ist mit einem Fehler abgebrochen, und LibrePhotos ist nicht gestartet. Deine Fotos sind unverändert. Den Grund findest du im Ordner mit den Logs, in `command_migrate.log` (Docker) oder `console.log` (Windows-App).
- **Diese LibrePhotos-Installation ist zu alt für ein Update in einem Schritt** (Fehlercode E001): Siehe [Aktualisieren von einer Version vor 2026w10](#old-releases).
- **Diese Datenbank gehört zu einer neueren LibrePhotos-Version** (Fehlercode E002): Siehe [Zu einer älteren Version zurückgehen](#downgrade).

Auf einer Fehlerseite zeigt **Für die Person, die diesen Server betreibt** den Fehlercode. **Details kopieren** (bei HTTPS und `localhost`) kopiert Zustand, Fehlercode, Version und Zeit für eine Frage an den Support.

### Woher die Seite kommt {#startup-page}

Ab dem Moment, in dem der Backend-Container oder die Windows-App startet, bis LibrePhotos antwortet, antwortet eine kleine Startseite auf dem Port des Backends und sagt, was gerade passiert. Bei der [Standard-Docker-Installation](standard-install.md) zeigt die Web-App sie wie oben beschrieben. Der [einzelne Container](unified-deployment.md) und die [Windows-App](windows-standalone.md) zeigen sie auch als eigene einfache Seite. Wenn du LibrePhotos während eines Updates öffnest, siehst du also **LibrePhotos wird aktualisiert** statt „connection refused“ (Verbindung abgelehnt). Die Windows-App und die Mac-App öffnen deinen Browser sofort auf dieser Seite.

<Since version="1.8.0" /> Die einfache Seite merkt von selbst, wenn nichts mehr antwortet, und sagt das, statt für immer „LibrePhotos startet“ zu sagen. Bei der Windows- und der Mac-App geschieht das nach etwa 15 Sekunden, beim einzelnen Container nach zwei Minuten, denn er startet vielleicht gerade neu. Sie fragt weiter nach und macht von selbst weiter, sobald LibrePhotos wieder antwortet.

Nach einem fehlgeschlagenen Update beendet sich das Backend nicht mehr und startet auch nicht mehr in einer Schleife neu. Es bleibt aktiv und zeigt weiter die Fehlerseite:

- **Zu alt** (E001) oder **neuere Datenbank** (E002): Es wird nichts erneut versucht, weil du die Lösung selbst durchführen musst (siehe die verlinkten Abschnitte). Starte den Container neu oder starte die Windows-App wieder, nachdem du es behoben hast.
- **Jeder andere Grund**: Docker versucht das Backup und das Update nach 30 Sekunden, 1, 2 und 5 Minuten erneut, dann alle 5 Minuten. So schafft es auch eine Datenbank, die spät hochkam, von selbst. Die Windows- und die Mac-App zeigen den Fehler auf der offenen Seite und beenden sich dann, damit der nächste Start nicht blockiert ist. Ist keine Seite offen, sagt es eine Meldung.

Die Seite zeigt nie Fehlermeldungen oder Dateipfade, nur den Fehlercode. Die Einzelheiten stehen im Ordner mit den Logs: in `command_migrate.log`, oder in `command_backup_database.log`, wenn das Backup vor dem Update fehlgeschlagen ist (Docker), und unter Windows in `console.log`.

Bei Docker Compose fragt der Healthcheck des Backends `/api/healthz/ready` ab. `docker compose ps` zeigt das Backend deshalb als `starting`, während es aktualisiert, als `healthy`, sobald es antwortet, und als `unhealthy` nach einem fehlgeschlagenen Update (der Healthcheck gibt einem Update 15 Minuten, bevor er zählt). `/api/healthz` antwortet schon ab den ersten Sekunden. Skripte, die warten, bis LibrePhotos antwortet, sollten stattdessen `/api/healthz/ready` abfragen.

## Seiten, die beim Update offen sind {#open-pages}

<Since version="1.7.0" /> Ein Browser-Tab, der offen war, als LibrePhotos aktualisiert wurde, führt noch die alte Web-App aus. Ihre Seiten werden in Teilen geladen, wenn du sie öffnest, und die neue Version hat die alten Teile nicht mehr. Fragt der Tab nach einem davon, lädt er sich einmal selbst neu und lädt so die neue Web-App. Das kann auch passieren, wenn du nur mit der Maus auf einen Link im Menü zeigst, denn LibrePhotos lädt die Seite dahinter schon vor dem Klick. Lässt sich der Teil innerhalb einer Minute nach diesem Neuladen immer noch nicht laden (der Server ist nicht erreichbar, oder ein Proxy liefert für `/assets/` etwas anderes), lädt sich der Tab nicht noch einmal neu und zeigt „Etwas ist schiefgelaufen“ mit **Neu laden**.

Bis 1.6.0 zeigte ein solcher Tab sofort „Etwas ist schiefgelaufen“, und du musstest ihn selbst neu laden.

<Since version="1.8.0" /> Fragt der Tab vor diesem Neuladen *Website verlassen?* (weil Dateien hochgeladen werden oder eine Änderung nicht gespeichert ist) und du bleibst, versucht er es für den nächsten fehlenden Teil eine Minute später noch einmal, und seine Fehler werden wieder gespeichert. Bis 1.7.0 lud sich ein solcher Tab nie wieder selbst neu und speicherte keine Fehler mehr.

## Die Karte „Update verfügbar“ {#update-available}

<Since version="1.5.0" /> Wenn eine neuere Version erschienen ist, sehen Admins oben unter **Kontomenü > Administration** eine Karte „Update verfügbar“: „LibrePhotos 1.5.0 ist verfügbar“, die Version, die du nutzt, und wann die neue veröffentlicht wurde. In der Seitenleiste erscheint neben der Version ein Punkt, mit „Update verfügbar: 1.5.0“, wenn du darauf zeigst.

- **So aktualisierst du** öffnet die Schritte für deine Installation: [Windows](windows-standalone.md#updating), oder den Anfang dieser Seite für Docker und den Rest. Die Windows-App zeigt stattdessen **Update herunterladen**, dann **Neu starten und aktualisieren**, und installiert die Version selbst ([Aus LibrePhotos aktualisieren](windows-standalone.md#update-from-the-app)).
- **Versionshinweise** öffnet die Version auf GitHub. Lies sie, bevor du aktualisierst: Manche Versionen bitten dich, einmal etwas zu tun.
- **Diese Version überspringen** blendet die Karte und den Punkt aus, bis eine neuere Version erscheint. **Rückgängig** in der Meldung, die danach kommt, oder **Wieder anzeigen** unter **Nach neuen Versionen suchen** in den Seiteneinstellungen holt sie zurück.
- Die Schaltfläche zum Schließen blendet die Karte für eine Woche aus.

Nur Admins sehen sie. Die Karte kommt von einer täglichen Prüfung, die sich ausschalten lässt. Siehe [Nach neuen Versionen suchen](environment-variables.md#update-check). Docker-Installationen mit dem Image `dev` und Installationen aus dem Quellcode haben keine Version zum Vergleichen und zeigen sie nie.

## Die Karte „Neuigkeiten“ {#whats-new}

<Since version="1.5.0" /> Nach einem Update sieht jeder Benutzer einmal eine kleine Karte „Neuigkeiten“ unten links auf der ersten Seite, die er öffnet (auf dem Handy über dem Menü unten). Sie listet die Höhepunkte der neuen Version auf, dieselben wie im Teil „What's new for you“ (Neuigkeiten für dich) der Versionshinweise. Hast du ein paar Updates übersprungen, zeigt sie die Höhepunkte von bis zu dreien davon.

- **Neuigkeiten ansehen** öffnet jeden Höhepunkt mit einem Link **Mehr erfahren** zu dieser Dokumentation und, wo es passt, **Öffnen**, um an die Stelle in der App zu gehen. Bei mehreren Versionen gibt es oben einen Schalter.
- **Versionshinweise** öffnet den Beitrag zur Version auf dieser Website.
- Die Schaltfläche zum Schließen blendet die Karte aus.

Die Karte zu schließen oder **Neuigkeiten ansehen** zu öffnen, zählt als gesehen, in jedem Browser und auf jedem Gerät dieses Benutzers. Die Karte kommt also erst beim nächsten Update wieder. **Kontomenü > Neuigkeiten** und die Zeile mit der Version unten in der Seitenleiste zeigen die Höhepunkte jederzeit wieder (solange eine neuere Version erschienen ist, führt die Zeile mit der Version Admins stattdessen zur [Karte „Update verfügbar“](#update-available)). Admins sehen außerdem, wie viele Aufgaben die [Karte „Upgrade abschließen“](#finish-the-upgrade) noch hat.

Die Höhepunkte sind Teil der App. Es wird also nichts heruntergeladen, und nichts über deinen Server wird gesendet. <Since version="1.9.0" /> Sie erscheinen auf Englisch, Deutsch oder Französisch, je nach Sprache der App. In jeder anderen Sprache erscheinen sie auf Englisch. Wer nach einem Update dazukommt, bekommt die Karte für diese Version nicht, und Installationen mit dem Image `dev` zeigen sie nie. Jeder Benutzer kann die Karte unter **Einstellungen** > **Sprache und Aussehen** ausschalten. Admins können sie für alle unter **Seiteneinstellungen** mit **Benutzern nach einem Update die Neuerungen zeigen** ausschalten.

## Die Karte „Upgrade abschließen“ {#finish-the-upgrade}

<Since version="1.4.0" /> Bis 1.3.0 war die Arbeit, die ein Update übrig ließ, nur in den Versionshinweisen beschrieben, und einiges davon brauchte ein Terminal.

Manche Updates lassen etwas übrig, das du einmal tun musst: Daten, die eine ältere Version gespeichert hat, müssen neu gelesen oder bereinigt werden. LibrePhotos prüft nach jedem Start, was dieser Server noch braucht, und zeigt es Admins auf einer Karte „Upgrade abschließen“ oben unter **Kontomenü > Administration**. Solange etwas übrig ist, hat der Avatar oben rechts einen orangefarbenen Punkt, und der Eintrag **Administration** in seinem Menü zeigt, wie viele Aufgaben noch übrig sind. Anderen Benutzern wird nichts angezeigt, und währenddessen blockiert nichts die App.

Jede Aufgabe hat eine Zeile: was sie tut, warum, und was mit deinen Fotos passiert (sie werden nie verändert). Eine laufende Aufgabe zeigt, wie weit sie ist, und verlinkt auf ihren Job. Der Job erscheint auch unter **Worker-Protokolle** und im Fortschrittsring des Avatars.

- Aufgaben mit **Automatisch** starten nach dem Update von selbst. Schlägt eine fehl, sagt ihre Zeile den Grund und bietet **Erneut versuchen** an. Sie wird nicht von selbst wieder gestartet.
- Aufgaben mit **Optional** warten auf dich: **Starten** führt sie aus, **Nicht jetzt** blendet sie für immer aus. Läuft gerade ein anderer Job, wartet **Starten** und sagt das.

<Since version="1.8.0" /> Mit PostgreSQL schlägt **Starten** oder **Erneut versuchen** nicht mehr ab und zu mit „Could not start the upgrade task“ (Die Upgrade-Aufgabe konnte nicht gestartet werden) fehl, wenn du es drückst, während LibrePhotos seine automatischen Aufgaben startet. Beide setzen ihre Sperren in derselben Reihenfolge (zuerst die Startsperre jedes Benutzers, dann die Zeile der Aufgabe). Wer später kommt, wartet also und sagt dann, dass die Aufgabe schon läuft.

Ist eine Aufgabe erledigt, sagt ihre Zeile das einen Tag lang und verschwindet dann. Die Karte verschwindet mit ihrer letzten Aufgabe. Eine neue Installation zeigt die Karte nie: Die Aufgaben betreffen Daten, die eine ältere Version hinterlassen hat.

| Aufgabe | Art | Wann sie erscheint |
| --- | --- | --- |
| Suche für das neue Suchmodell aktualisieren | Automatisch | Fotos haben noch Suchdaten von einem früheren Suchmodell. Die Suchergebnisse können unvollständig sein, bis sie fertig ist. |
| Fotodetails aus alten Vorschaubildern entfernen | Automatisch | Nach dem Update eines Servers, der schon Fotos hatte: Vorschaubilder von 1.2.1 oder älter tragen den Ort des Fotos ([Einzelheiten](#strip-thumbnail-metadata)). |
| Belichtungszeiten neu einlesen | Automatisch | Nach dem Update von 1.3.0 oder älter mit falsch gespeicherten Belichtungszeiten ([Einzelheiten](#refresh-exposure-time)). |
| Standbilder für ältere Videos erstellen | Automatisch | <Since version="1.5.0" /> Nach dem Update eines Servers, der schon Videos hatte: Das Fotoraster zeigt ein Standbild von jedem Video und spielt es nur ab, solange du mit der Maus darauf zeigst ([Video-Vorschaubilder erstellen](../user-guide/job-system.md#make-video-posters)). |
| Auf gedrehten Bildern markierte Gesichter verschieben | Optional | <Since version="1.5.1" /> Nach dem Update eines Servers, auf dem ein Foto ein Gesicht ohne Encoding neben einem mit Encoding hat: Gesichter, die aus Tags importiert wurden und um eine Vierteldrehung neben dem Gesicht liegen, werden auf dieses Gesicht verschoben ([Gedrehte Gesichter reparieren](../user-guide/job-system.md#repair-turned-faces)). |
| Platzhalter für ältere Fotos erstellen | Automatisch | <Since version="1.7.0" /> Nach dem Update eines Servers, der schon Fotos hatte: Während ein Vorschaubild lädt, zeigt das Fotoraster eine unscharfe Vorschau des Fotos, die Fotos von vor 1.7.0 aus ihren Vorschaubildern bekommen. Bis dahin zeigen ihre Kacheln eine einfarbige Fläche. |
| Die kleinen Vorschaubilder entfernen | Automatisch | <Since version="1.7.0" /> Solange der Ordner `square_thumbnails_small` von 1.6.0 und älter da ist: Nichts zeigt diese Vorschaubilder noch an, deshalb werden sie gelöscht, um Speicherplatz freizugeben. |
| Ältere Gesichter vermessen | Automatisch | <Since version="1.9.0" /> Nach dem Update eines Servers, der schon Gesichter hatte: Jedes Gesicht behält, wie scharf sein Vorschaubild ist und wie groß es im Foto ist. Gesichter von vor 1.9.0 bekommen das aus ihren Vorschaubildern und Rahmen ([Gesichter vermessen](../user-guide/job-system.md#measure-faces)). |
| Farbinformationen älterer Videos lesen | Optional | Videos, die hinzugefügt wurden, bevor LibrePhotos beim Scannen ihre Farben prüfte, solange ffprobe verfügbar ist ([Videos analysieren](../user-guide/job-system.md#probe-videos)). |

## Automatische Backups mit SQLite und unter Windows {#sqlite-backups}

<Since version="1.4.0" /> Bis 1.3.0 wurde nichts automatisch gesichert.

Bringt ein Start Datenbank-Migrationen mit, kopieren die [LibrePhotos für Windows](windows-standalone.md) und die [Installation mit einem einzigen Container](unified-deployment.md) mit ihrer internen SQLite-Datenbank die Datenbank zuerst, bevor irgendetwas anderes sie öffnet. Ohne diese Kopie wird nichts migriert. Ein Start ohne Migrationen schreibt nichts.

Die Kopien kommen in einen Ordner `backups` neben der Datenbank:

| Installation | Ordner für die Backups |
| --- | --- |
| Windows-App | `%LOCALAPPDATA%\LibrePhotos\db\backups` (oder `db\backups` in deinem `--data-dir`) |
| Einzelner Container mit SQLite | `backups` in dem Ordner, den du unter `/db` einbindest |

Jedes Backup ist nach der Version benannt, die es erstellt hat, also der Version, auf die du aktualisiert hast, und nach der Zeit in UTC, zum Beispiel `librephotos-<release>-20261013T083000Z.sqlite3`. Es enthält die Datenbank so, wie die Version davor sie hinterlassen hat. Du brauchst es also, um zu dieser Version zurückzugehen. Eine `.json`-Datei mit demselben Namen sagt, welche Migrationen ausgeführt werden sollten. Die neuesten drei bleiben erhalten. Setze `DB_BACKUP_KEEP`, um mehr oder weniger zu behalten (siehe [Umgebungsvariablen](environment-variables.md#single-container-image)). Jedes ist ungefähr so groß wie die Datenbank.

<Since version="1.8.0" /> Ein Update, dessen Migrationen auf halbem Weg stehen geblieben sind (Docker versucht es nach 30 Sekunden erneut, unter Windows oder macOS startest du LibrePhotos wieder), macht bei einem neuen Versuch kein neues Backup, solange einige seiner Migrationen angewendet wurden. Dann hat nur diese Version die Datenbank seit dem Backup verändert, das sie vor ihrem ersten Versuch gemacht hat (eine ältere Version startet darauf nicht). Dieses Backup ist das neueste, dessen `.json`-Datei jede noch ausstehende Migration auflistet. Es enthält noch deine Daten von vor dem Update. Es bleibt erhalten und wird nicht gelöscht. In jedem anderen Fall wird ein neues Backup gemacht: bei einer neuen Version, bei einer Migration, die das Backup nicht aufgelistet hat, bei einem Versuch, der vor seiner ersten Migration fehlschlug, und bei einer Datenbank, die du zurückgespielt und mit der Version davor benutzt hast. Bis 1.7.0 machte jeder Versuch ein Backup der halb aktualisierten Datenbank und löschte das älteste. Das neueste Backup war dann nicht das von vor dem Update, und nach drei Versuchen war keines mehr da.

Ein Backup braucht doppelt so viel freien Speicherplatz auf dem Datenträger, wie die Datenbank groß ist. Ist weniger frei, startet LibrePhotos nicht und sagt, wie viel Platz du freimachen musst (unter Windows in einem Meldungsfenster, bei Docker in `command_backup_database.log` im Ordner mit den Logs).

Es wird nur die Datenbank kopiert. Vorschaubilder, umgewandelte Videos und die Modelle für maschinelles Lernen lassen sich alle neu erstellen, und eine Migration verändert nie deine Fotos.

PostgreSQL-Datenbanken werden nicht automatisch gesichert: Nutze `pg_dump`, wie oben gezeigt.

### Ein Backup zurückspielen {#restore}

1. Beende LibrePhotos (unter Windows: **LibrePhotos beenden** im Menü im Infobereich der Taskleiste; bei Docker: `docker stop librephotos`).
2. Benenne im Ordner `db` die Datei `librephotos.sqlite3` um (zum Beispiel in `librephotos.sqlite3.broken`). Gibt es dort auch `librephotos.sqlite3-wal` und `librephotos.sqlite3-shm`, benenne sie genauso um.
3. Kopiere das Backup aus `db/backups` in den Ordner `db` und nenne es `librephotos.sqlite3`.
4. Starte die Version, die du vor dem Update genutzt hast. Unter Windows legst du ihren Programmordner zurück ([Zur vorherigen Version zurückgehen](windows-standalone.md#going-back)) oder entpackst ihre `librephotos-windows-x64.zip` von der [Seite mit den Versionen](https://github.com/LibrePhotos/librephotos/releases). Bei Docker nutzt du den Image-Tag dieser Version.

Startest du die Version, die im Dateinamen des Backups steht, oder eine neuere auf der zurückgespielten Datenbank, läuft das Update erneut, nachdem ein neues Backup gemacht wurde.

### Eine beschädigte SQLite-Datenbank {#sqlite-malformed}

Sagt das Log `database disk image is malformed` (das Abbild der Datenbank auf dem Datenträger ist fehlerhaft), ist die SQLite-Datei selbst beschädigt. LibrePhotos schreibt sie nur über SQLite, und <Since version="1.7.0" /> seine Hintergrund-Worker starten als frische Prozesse und machen weiter, wenn eine Abfrage fehlschlägt. Die üblichen Ursachen liegen also außerhalb: die Datenbank auf einer Netzwerkfreigabe oder einem unzuverlässigen Bind-Mount, zwei Container oder Hosts, die dieselbe Datenbank nutzen, eine Kopie von `librephotos.sqlite3`, die ohne ihre `-wal`-Datei gemacht oder zurückgelegt wurde, während LibrePhotos lief, ein voller Datenträger oder ein defekter (siehe [Wo `/db` liegt](unified-deployment.md)). Bis 1.6.0 wurde der Aufseher der Worker aus einem Prozess abgespalten, der die Datenbank offen hatte. Davor warnt SQLite.

1. Beende LibrePhotos und verschiebe die Datenbank an einen Ort, der die Ursache behebt.
2. Spiele das neueste Backup aus dem Ordner `backups` zurück ([Ein Backup zurückspielen](#restore)). Es wurde bei seiner Erstellung mit dem `integrity_check` von SQLite geprüft. Änderungen seit diesem Backup gehen verloren.
3. Ohne Backup kopiert `sqlite3 librephotos.sqlite3 ".recover" | sqlite3 recovered.sqlite3` (das Kommandozeilenwerkzeug `sqlite3`, Version 3.29 oder neuer) alles, was noch lesbar ist, in eine neue Datei. Benenne sie in `librephotos.sqlite3` um und starte LibrePhotos. Führe dann einen Scan aus, um zu füllen, was verloren gegangen ist.

## Zu einer älteren Version zurückgehen {#downgrade}

<Since version="1.4.0" /> Bis 1.3.0 startete eine ältere Version ohne ein Wort auf einer neueren Datenbank und scheiterte später, wenn sie eine Änderung speicherte.

Eine Version kann nicht auf einer Datenbank laufen, die eine neuere Version migriert hat: Die neuere Version hat Tabellen geändert, die die ältere nicht kennt. LibrePhotos weigert sich in diesem Fall zu starten und sagt das (unter Windows in einem Meldungsfenster, bei Docker in `command_migrate.log` im Ordner mit den Logs):

```text
?: (librephotos.E002) The database 'default' was last used by a newer LibrePhotos release (it has migration api.0170_..., which this release does not know). Running this older release on it could damage it.
	HINT: Start the newer release again, or restore the backup made before that upgrade ...
```

Bis dahin wurde nichts verändert. Starte entweder die neuere Version wieder, oder gehe mit der Datenbank zurück, wie sie vor dem Update war:

- SQLite (Windows-App, einzelner Container mit SQLite): [Spiele das automatische Backup zurück](#restore), das vor dem Update gemacht wurde. Sein Dateiname nennt die Version, auf die du aktualisiert hast, und es enthält die Datenbank so, wie die Version davor sie hinterlassen hat.
- PostgreSQL: Spiele den `pg_dump`, den du vor dem Update gemacht hast, in eine leere Datenbank zurück und starte dann die ältere Version.

Änderungen seit dem Update (benannte Gesichter, bearbeitete Alben, hinzugefügte Fotos) sind nicht im Backup. Der nächste Scan findet Fotos, die seitdem hinzugekommen sind.

Versionen nach 1.3.0 halten den geheimen Schlüssel in `protected_media/secret.key` und verschieben ihn bei ihrem ersten Start aus dem Ordner mit den Logs dorthin. 1.3.0 und älter suchen ihn im Ordner mit den Logs (`logs\secret.key` unter Windows, `/logs/secret.key` bei Docker). Gehst du zu einer davon zurück, kopiere den Schlüssel zuerst dorthin. Ohne ihn erzeugt diese Version einen neuen Schlüssel, alle müssen sich neu anmelden, und die gespeicherten Passwörter für den E-Mail-Server und für Nextcloud müssen neu eingegeben werden.

### Solange der alte Container noch läuft {#rolling-update}

<Since version="1.5.0" /> Manche Hosts (Coolify, Kubernetes) starten den neuen Container, bevor sie den alten anhalten. Hat die neue Version die Datenbank migriert, übernimmt der Hintergrund-Worker der alten Version keine Aufgaben mehr und überlässt sie der neuen. Sein Log sagt:

```text
A newer LibrePhotos release migrated the database (api.0193_...), so this cluster takes no more tasks and leaves them to that release
```

Das funktioniert, wenn die Version, von der du aktualisierst, es kann. Ein Worker von 1.4.0 oder älter kann noch die ersten geplanten Aufgaben der neuen Version übernehmen und Fehler wie `Function api.updates.check.check_for_updates is not defined` loggen. Sie richten keinen Schaden an: Jeder Plan läuft beim nächsten Mal wieder, die Prüfung auf Updates am nächsten Tag.

<Since version="1.8.0" /> Ein Update ohne Änderungen an der Datenbank gibt der alten Version nichts, woran sie etwas merken könnte. Übernimmt ihr Worker eine Aufgabe, die er nicht kennt, legt er sie für zwei Minuten zurück, damit der Worker der neuen Version sie bekommt. Nach drei Versuchen schlägt die Aufgabe fehl, und ihr Job auch. Halte den alten Container innerhalb von vier Minuten nach dem Start des neuen an, wie es diese Hosts standardmäßig tun. Bis 1.7.0 entfernte der alte Worker eine solche Aufgabe sofort, und ihr Job wurde einen Tag lang als laufend angezeigt.

## Nach dem Update von 1.8.0 oder älter {#friendlier-defaults}

<Since version="1.9.0" /> Neue Installationen starten mit anderen Standardwerten. Ein vorhandener Server behält, was er hat, mit drei Ausnahmen:

- **Uploads**: Die Compose-Dateien starten jetzt mit eingeschalteten Uploads. Ein Server, in dessen **Seiteneinstellungen** **Uploads erlauben** nie gespeichert wurde und dessen `.env` kein `allowUpload` enthält, bekommt sie mit der neuen Compose-Datei eingeschaltet. Ergänze `allowUpload=false` in der `.env` oder schalte den Schalter aus, damit sie aus bleiben. Mit eingeschalteten Uploads kann jeder Benutzer des Servers Dateien hinzufügen.
- **Texterkennung**: Die [Texterkennung](../user-guide/text-recognition.md) ist an, außer der Server hat sie früher benutzt und ein Administrator hat sie wieder ausgeschaltet. LibrePhotos lädt ein Modell von etwa 26 MB herunter und liest nach dem nächsten Scan oder Upload den Text in jedem Foto. Der Text wird in der Datenbank gespeichert. Damit sie aus bleibt, zum Beispiel auf einem Server mit wenig Speicher, setze **Modell für Texterkennung (OCR)** in den **Seiteneinstellungen** auf **Keine**. Ein [Server ohne Internet](../user-guide/offline-setup.md) braucht das Modell von Hand an seinem Platz, oder **Keine**.
- **Bildbeschreibungen**: Das Modell für Bildbeschreibungen (etwa 370 MB) wird erst heruntergeladen, wenn jemand eine Bildbeschreibung anfordert. Ein Server, der es hat, behält es.

Scans sehen nicht mehr in Ordner wie `@eaDir` oder `#recycle` (siehe [Ordner, die immer ausgelassen werden](../user-guide/library.md#system-folders)). Fotos, die LibrePhotos dort früher gefunden hat, bleiben in der Bibliothek, bis du sie löschst.

Videos, die in einem Foto mit demselben Namen versteckt waren, erscheinen nach dem nächsten Scan oder Upload als eigene Einträge. Die Clips von [Live Photos](../user-guide/stacks-and-file-variants.md#live-photos) bleiben bei ihrem Foto.

Serienaufnahmen werden ab jetzt [von selbst gestapelt](../user-guide/stacks-and-file-variants.md#automatic-stack-detection), aber nur unter Fotos, die nach dem Update dazukommen. Klicke unter **Organisieren → Fotostapel** auf **Fotostapel erkennen**, um die vorhandenen zu stapeln.

Konten, die es schon gibt, behalten ihre Zeitzone, ihre Datumsregeln und das, was ihre öffentlichen Links zeigen. Nur neue Konten bekommen die neuen.

## Single Sign-on nach dem Update auf 1.8.0 {#sso-email-trust}

<Since version="1.8.0" /> Single Sign-on verknüpft eine Anmeldung nur dann mit einem vorhandenen Konto, wenn die E-Mail-Adresse des Kontos als vertrauenswürdig gilt. Das Update entscheidet das für die Adressen, die Konten schon haben: Ist **Benutzerregistrierung erlauben** ausgeschaltet (Standard), sind alle vorhandenen Adressen vertrauenswürdig, und nichts ändert sich. Ist es eingeschaltet, sind nur die Adressen von Admins und die, die ein Identitätsanbieter schon bestätigt hat, vertrauenswürdig. Bei den anderen muss ein Admin sie im Benutzer-Editor neu setzen. Siehe [Welche Adressen vertrauenswürdig sind](../user-guide/settings/single-sign-on.md#which-addresses-are-trusted).

## Nach dem Update von 1.2.1 oder älter {#strip-thumbnail-metadata}

Vorschaubilder, die 1.2.1 und älter erstellt haben, tragen noch EXIF und XMP des Fotos: seine GPS-Position, die Seriennummer der Kamera und Schlagwörter. Ein öffentlicher Link liefert diese Vorschaubilder aus. Wer einen hat, kann also den Ort lesen, auch wenn das Teilen des Orts ausgeschaltet ist. Seit 1.3.0 werden neue Vorschaubilder ohne diese Angaben geschrieben. Die, die schon auf dem Datenträger liegen, behalten sie, bis du die Bereinigung einmal ausführst.

<Since version="1.4.0" /> Sie läuft nach dem Update von selbst, und die [Karte „Upgrade abschließen“](#finish-the-upgrade) zeigt ihren Fortschritt. Bis 1.3.0 musste sie von Hand gestartet werden.

Ein Admin kann sie auch in der Web-App starten: **Kontomenü > Administration > Verwaltungswerkzeuge > Fotodetails aus alten Vorschaubildern entfernen**, dann **Starten**. Sie läuft als Job über die Vorschaubilder aller Benutzer. Die Zeile zeigt, wie weit sie ist, und verlinkt auf den Job. Ihr Fortschritt erscheint auch unter **Worker-Protokolle** und im Fortschrittsring des Avatars. Der Job endet als fehlgeschlagen, mit der Anzahl und den Vorschaubildern, die er nicht bereinigen konnte, falls danach noch ein Vorschaubild Metadaten trägt.

<Since version="1.4.0" /> Bis 1.3.0 gab es die Bereinigung nur als den Befehl unten.

Um sie aus einem Skript oder ohne die Web-App auszuführen, nutze den Verwaltungsbefehl:

```sh
# Standard Docker setup, from the folder with your docker-compose.yml and .env
docker compose exec backend python manage.py strip_thumbnail_metadata

# Single container deployment
docker exec librephotos python manage.py strip_thumbnail_metadata
```

Bei der [LibrePhotos für Windows](windows-standalone.md) öffnest du `cmd`, gehst in den Programmordner und führst den Befehl mit `start /wait` aus, wie [Einen Befehl ausführen](windows-administrators.md#running-a-command) Schritt für Schritt zeigt:

```bat
cd /d "C:\Users\<you>\LibrePhotos-app\librephotos"
start /wait librephotos.exe manage strip_thumbnail_metadata

rem With another data folder, --data-dir comes before manage:
start /wait librephotos.exe --data-dir D:\LibrePhotos manage strip_thumbnail_metadata
```

Beide schreiben nur Vorschaubilder neu, die noch Metadaten tragen, und behalten ihre Pixel und ihr Farbprofil. Sie noch einmal auszuführen ist also sicher. Füge `--dry-run` zum Befehl hinzu, um sie nur zu zählen. Siehe [Verwaltungsbefehle](../user-guide/library.md#management-commands).

## Windows-App: nach 1.3.0 oder 1.4.0 {#windows-1-4-0}

<Since version="1.5.0" /> Die Windows-App von 1.3.0 und 1.4.0 wurde ohne ein Modul gebaut, das sie für den Wahrnehmungs-Hash eines Fotos braucht. Jedes Foto, das sie gescannt oder als Upload erhalten hat, blieb direkt nach seinem Vorschaubild stehen: Der Scan-Job zählte es als fehlgeschlagen, und das Foto hat kein Datum, keinen Ort und keine Kameradetails und keinen Text für die Suche. Docker-Installationen waren nicht betroffen.

Nach dem Update auf 1.5.0 oder neuer scannt jeder Benutzer einmal:

1. Gehe zu **Kontomenü > Bibliothek** und klicke auf **Scannen**. Ein einfaches **Scannen** reicht: Es liest jedes Foto, dessen Details nie gelesen wurden, egal wie sein Dateidatum ist. **Erneut scannen** tut das auch, liest aber jedes Foto noch einmal und dauert länger.
2. Es ist fertig, wenn der Job unter **Kontomenü > Meine Jobs** beendet ist. Orte, Gesichter, Dinge und Suche folgen nach dem Scan von selbst.
3. Wenn du sie nutzt, führe **Duplikate erkennen** (auf der Seite Doppelte Fotos), **Fotostapel erkennen** und **Ereignisalben erstellen** noch einmal aus, weil sie nur auf den Fotos liefen, die ein Datum und einen Hash hatten.

Wenn du es überspringst, bleiben diese Fotos ohne Datum (sie erscheinen unter **Ohne Zeitstempel**) und ohne Ort.

## Nach dem Update von 1.3.0 oder älter {#refresh-exposure-time}

<Since version="1.4.0" /> Bis 1.3.0 wurde die Belichtungszeit, die in Info angezeigt wird, bei schnellen und langen Belichtungen falsch gespeichert: alles schneller als etwa 1/2000 s als `0`, 1/1250 bis 1/2000 s als `1/1000` und 2,5 s als `5/2`. Der alte Wert lässt sich aus der Datenbank nicht reparieren. Deshalb wird die Belichtungszeit dieser Fotos einmal neu gelesen.

<Since version="1.4.0" /> Das läuft nach dem Update von selbst, als Job **Belichtungszeiten neu einlesen**, und die [Karte „Upgrade abschließen“](#finish-the-upgrade) zeigt seinen Fortschritt. Von jedem Foto wird nur dieser eine Wert gelesen, und nur die Belichtungszeit wird gespeichert. Deine Dateien werden nicht verändert.

Um es noch einmal aus einem Skript auszuführen, nutze den Verwaltungsbefehl:

```sh
# Standard Docker setup, from the folder with your docker-compose.yml and .env
docker compose exec backend python manage.py refresh_exposure_time

# Single container deployment
docker exec librephotos python manage.py refresh_exposure_time
```

Bei der [LibrePhotos für Windows](windows-standalone.md) führst du `start /wait librephotos.exe manage refresh_exposure_time` in `cmd` aus, im Programmordner (siehe [Einen Befehl ausführen](windows-administrators.md#running-a-command); bei einem anderen Datenordner steht `--data-dir` vor `manage`).

Er liest nur die Belichtungszeit und schreibt nur die Belichtungszeit. Ihn noch einmal auszuführen ist also sicher. Füge `--dry-run` hinzu, um die Fotos nur zu zählen. Auch ein erneuter Scan über die Seite Bibliothek behebt sie.

### Die Log-Datei heißt jetzt `librephotos.log` {#log-file-renamed}

<Since version="1.4.0" /> Bis 1.3.0 heißt das Backend-Log im Ordner mit den Logs (`BASE_LOGS`, `/logs` im Container) `ownphotos.log`. Neuere Versionen nennen es `librephotos.log`. Der erste Start einer neueren Version benennt `ownphotos.log` und seine älteren Teile (`ownphotos.log.1`, `ownphotos.log.2`, ...) in den neuen Namen um, damit der Verlauf erhalten bleibt, und loggt eine Warnung, die das sagt. Die Zeilen darin sehen aus wie vorher.

Alles, was die Datei nach ihrem Namen liest, muss auf die neue zeigen: Konfigurationen von Promtail, Fluent Bit oder Vector, fail2ban-Filter (`logpath`), `tail -f`-Aliase und Skripte. Der Download **Serverprotokolle** in der Administration folgt von selbst.

Lässt sich die alte Datei nicht umbenennen (unter Windows hat ein anderes Programm wie ein Editor oder ein Log-Betrachter sie offen), bleibt sie, wie sie ist. Das Backend loggt eine Warnung und schreibt in eine neue `librephotos.log`. Dasselbe passiert mit einer alten Datei, die neben einer vorhandenen `librephotos.log` gefunden wird: Sie bleibt unberührt, und das Log sagt das einmal. Lösche `ownphotos.log`, sobald du sie nicht mehr brauchst. Die Datei `.__ownphotos.lock` daneben wird auch nicht mehr benutzt und kann gelöscht werden.

## Aktualisieren von einer Version vor 2026w10 {#old-releases}

Versionen nach 1.1.0 fassen die ersten 100 Datenbank-Migrationen zu einer einzigen zusammen. Das hält neue Installationen und die Testsuite schnell. Es bedeutet aber, dass diese Versionen eine Datenbank aus einer älteren Version nicht mehr allein auf den neuesten Stand bringen können.

| Deine aktuelle Version | Was zu tun ist |
| --- | --- |
| 2026w10, 2026w14, 2026w25, 1.0.0 bis 1.0.3, 1.1.0 oder alles Neuere | Aktualisiere direkt, wie üblich. |
| 2025w44 oder älter | Aktualisiere in zwei Schritten, wie unten beschrieben. |

Installationen ab 2026w10 können direkt aktualisieren. Ältere Installationen müssen zuerst auf eine beliebige Version von 2026w10 bis 1.1.0 aktualisieren (1.1.0 ist die letzte Version mit den einzelnen Migrationen), sie einmal starten, damit ihre Migrationen laufen, und dann auf die neueste Version aktualisieren.

Überspringst du den Zwischenschritt, wird nichts verändert: Das Backend hält vor dem Migrieren an, und sein Log (`command_migrate.log` in deinem Ordner mit den Logs) sagt, über welche Version du zuerst gehen musst:

```text
?: (librephotos.E001) The database 'default' was created by a LibrePhotos release older than 2026w10: ...
	HINT: Upgrade in two steps. First run any release from 2026w10 up to 1.1.0 ...
```

### Update in zwei Schritten mit Docker Compose {#two-step-upgrade-with-docker-compose}

1. Sichere die Datenbank wie oben gezeigt.
2. Lege in deiner `.env` die Zwischenversion fest, indem du `tag=1.1.0` setzt. Hole sie dann und starte sie:

   ```sh
   docker compose pull
   docker compose up -d
   docker compose logs -f backend
   ```

   Warte, bis das Backend mit dem Migrieren fertig ist und sich LibrePhotos wie üblich in deinem Browser öffnet. Eine große Bibliothek zu migrieren kann eine Weile dauern. Halte in der Zwischenzeit die Container nicht an.
3. Setze `tag` zurück auf `latest` (oder die Version, die du nutzen willst), dann hole und starte noch einmal:

   ```sh
   docker compose pull
   docker compose up -d
   ```

Bei der Installation mit einem einzigen Container sind die Schritte gleich: Führe `reallibrephotos/librephotos-unified:1.1.0` einmal mit deinen vorhandenen Daten aus, warte, bis es fertig gestartet ist, und wechsle dann zurück zu `reallibrephotos/librephotos-unified:latest`.

### Du weißt nicht, welche Version du nutzt? {#not-sure-which-release-you-are-on}

Nutzt du 1.2.0 oder neuer, kannst du immer direkt aktualisieren. Sonst frage vor dem Update das Backend, das du gerade nutzt:

```sh
docker compose exec backend python manage.py showmigrations api | grep -E '0100_|squashed_0100'
```

Gibt das `[X]` (oder `[-]`) vor `0100_metadataedit_metadatafile_photometadata_stackreview_and_more` oder vor `0001_squashed_0100` aus, ist deine Datenbank aktuell genug, um direkt zu aktualisieren. Versionen seit 1.2.0 geben die zweite aus. Gibt es `[ ]` vor `0100_metadataedit_...` aus oder gar nichts, nutze das Update in zwei Schritten.
