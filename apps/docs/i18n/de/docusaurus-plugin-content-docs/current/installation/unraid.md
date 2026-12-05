---
title: "Unraid"
description: "So installierst du LibrePhotos auf Unraid mit Docker Compose."
sidebar_position: 12
---

:::info Für Administratoren
Diese Seite handelt von Docker. Wenn du LibrePhotos auf deinem eigenen Windows-PC oder Mac nutzen willst, installiere stattdessen [LibrePhotos für Windows](windows-standalone.md) oder [LibrePhotos für Mac](macos.md).
:::

## Docker Compose {#docker-compose}

Du musst docker-compose herunterladen. Du kannst Folgendes in deine Datei /boot/config/go eintragen, damit es immer verfügbar ist:

```bash
curl -L "https://github.com/docker/compose/releases/download/v2.5.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
chmod +x /usr/local/bin/docker-compose
```

Prüfe, ob es funktioniert:

```bash
docker-compose --version
```

Du musst unter /mnt/user einen Ordner anlegen (zum Beispiel librephotos). Darin brauchst du zwei Dateien:

```bash
mkdir /mnt/user/librephotos && cd /mnt/user/librephotos
```

Lade diese Datei herunter und speichere sie als .env:

```bash
wget -O .env https://raw.githubusercontent.com/LibrePhotos/librephotos/dev/deploy/compose/librephotos.env
```

​Lade diese Datei in denselben Ordner herunter, aber behalte den ursprünglichen Namen:

```bash
wget https://raw.githubusercontent.com/LibrePhotos/librephotos/dev/deploy/compose/docker-compose.yml
```

Du musst die Datei .env bearbeiten und die beiden Pflichtvariablen setzen. `scanDirectory` ist der Ordner mit deinen Fotos (zum Beispiel `/mnt/user/pictures`). `data` ist ein Ordner für den internen Zustand von LibrePhotos: seine Datenbank, geschützte Medien, Logs und den Modell-Cache (zum Beispiel `/mnt/user/appdata/librephotos`). Lege beide Ordner an, bevor du den Stack startest. Merke dir den Standard-HTTP-Port 3000.

Der API-Schlüssel für die Karte wird nicht mehr in dieser Datei gesetzt. Setze ihn nach dem ersten Start unter deinem Avatar -> Administration -> Seiteneinstellungen. Siehe [Alte Umgebungsvariablen](environment-variables.md#old-environment-variables), falls du ihn lieber als Standardwert für den ersten Start vorgeben willst.

Nach ein paar Minuten Startzeit solltest du LibrePhotos unter unraidip:3000 erreichen, es sei denn, du hast das in der Datei .env geändert.

​Danach kannst du die Container starten. Tippe dazu:

```bash
docker-compose up -d
```

Damit starten die Container im Hintergrund. Ihren Status kannst du so abfragen:

```bash
docker logs {container name}
```

Den Namen jedes Containers erfährst du so:

```bash
docker ps | grep librephoto
```

Zum Schluss rufst du die Oberfläche unter http://unraidip:3000 auf.

Außerdem kannst du den Fortschritt in der Shell verfolgen, indem du das Backend-Log mit tail mitliest. Es liegt unter `logs/librephotos.log` im Ordner `data`, den du in .env gesetzt hast (mit dem Beispiel oben ist das `/mnt/user/appdata/librephotos/logs/librephotos.log`; bis 1.3.0 hieß die Datei `ownphotos.log`, siehe [Aktualisieren](upgrading.md#log-file-renamed)):

```bash
tail -f /mnt/user/appdata/librephotos/logs/librephotos.log
```

Oder, unabhängig davon, wo du den Ordner eingebunden hast: Der Backend-Container heißt immer `backend`:

```bash
docker exec backend tail -f /logs/librephotos.log
```

So fährst du alles herunter:

```bash
docker-compose down
```

Willst du Updates holen, führe aus:

```bash
docker-compose down
docker-compose pull
docker-compose up -d
```

`docker-compose pull` allein lädt nur die neuen Images herunter. Die Container laufen weiter mit den alten, bis sie neu erstellt werden. Hole die Images also und bring danach den Stack wieder hoch.

Ist deine Installation auf 2025w44 oder älter, gehe zuerst über die Version 1.1.0. Siehe [Aktualisieren von einer Version vor 2026w10](upgrading.md#old-releases).

Kommst du von 1.2.1 oder älter, starte nach dem Update einmal die Bereinigung der Vorschaubilder. Siehe [Nach dem Update von 1.2.1 oder älter](upgrading.md#strip-thumbnail-metadata).

## Probleme mit docker-compose nach einem Neustart {#docker-compose-issues-when-rebooting}

Nach einem Neustart ist docker-compose nicht mehr installiert, weil unRAID alles aus dem Arbeitsspeicher lädt. Jemand hat im Apps-Katalog für unRAID eine App namens Docker Compose Manager erstellt. Sie sorgt dafür, dass docker-compose nach jedem Neustart von unRAID installiert ist. Die Entwickler arbeiten gerade an einer Weboberfläche.

Danke an [u/Tusc00](https://old.reddit.com/user/Tusc00) und Martijn (Spiek90) für diese [Anleitung](https://old.reddit.com/r/unRAID/comments/knaniy/librephotos/goeyy4l/)!

## Nächste Schritte {#next-steps}

Sieh dir als Nächstes die [ersten Schritte nach der Einrichtung](../user-guide/first-steps.md) an.
