---
title: "Standard-Docker-Installation"
description: "Die klassische Installation mit mehreren Containern und einem nginx-Proxy."
sidebar_position: 11
---

:::info Für Administratoren
Diese Seite handelt von Docker. Wenn du LibrePhotos auf deinem eigenen Windows-PC oder Mac nutzen willst, installiere stattdessen [LibrePhotos für Windows](windows-standalone.md) oder [LibrePhotos für Mac](macos.md).
:::

## Docker Compose {#docker-compose}

Wir empfehlen dir Docker Compose, denn es entspricht am ehesten der Demo und der Entwicklungsumgebung.

### Voraussetzungen {#compatibility}

Du brauchst einen x86- oder ARM64-Prozessor. Wir empfehlen 4 GB Arbeitsspeicher. ARM64 hat weniger Arbeitsspeicher und Rechenleistung und ist deshalb nicht so schnell.

### Platzbedarf {#size}

Du brauchst mindestens 10 GB Festplattenplatz für die Docker-Images, die Vorschaubilder, die Datenbank und die Modelle für maschinelles Lernen.

### 🚀 Installation {#-installation}

Lade das Repository herunter: `git clone https://github.com/LibrePhotos/librephotos.git`

Wechsle in den Ordner deploy/compose: `cd librephotos/deploy/compose`

Kopiere die Vorlage mit den Variablen (sie enthält Optionen wie den Ort deiner Fotos): `cp librephotos.env .env`

:::info

Es ist wichtig, dass du sie in .env umbenennst. Sonst findet Docker Compose deine Variablen nicht.

:::

Öffne `.env` in deinem Lieblings-Texteditor und nimm die nötigen Änderungen vor. Mit nano geht das zum Beispiel so: `nano .env`

Vergiss nicht, die Ordner anzulegen, die du in der Datei `.env` angegeben hast, falls es sie noch nicht gibt.

:::warning Änderung beim Einbinden des Volumes ab PostgreSQL 18
Wenn du Postgres ab Version 18 nutzt, musst du das Datenbank-Volume in `/var/lib/postgresql` einbinden statt in `/var/lib/postgresql/data`. Mehr dazu steht in der [Anleitung für Fortgeschrittene](environment-variables.md#postgresql-v18-volume-mount-change).
:::

Starte LibrePhotos mit `docker compose up -d`

Nach ein paar Minuten Startzeit solltest du LibrePhotos unter [localhost:3000](http://localhost:3000) erreichen.

## Nächste Schritte {#next-steps}

Öffne LibrePhotos in deinem Browser. Es stellt dir drei Fragen: was du tun möchtest, wie du heißt und welches Passwort du willst, und wo der Ordner mit deinen Fotos ist. Das erste Konto ist das des Admins. Mach das deshalb gleich nach der Installation. Uploads, Registrierungen und alles andere findest du in der **Administration**.

Mehr dazu steht in der [Anleitung für die ersten Schritte](../user-guide/first-steps.md).

### Aktualisieren {#updating}

So aktualisierst du LibrePhotos mit Docker Compose: Hole zuerst den neuesten Stand deiner Dateien, damit du auch Änderungen an `docker-compose.yml` bekommst. Aktualisiere danach die laufenden Container. Führe diese Befehle im Ordner `librephotos/deploy/compose` aus, der bei der Installation von LibrePhotos entstanden ist:

```sh
git pull            # updates docker-compose.yml and the other tracked files
docker compose down
docker compose pull # only refreshes the container images
docker compose up -d
```

Während das Backend die Datenbank aktualisiert, zeigt die Web-App „LibrePhotos wird aktualisiert“. `docker compose ps` zeigt das Backend so lange als `starting`, bis es antwortet (`healthy`). Schlägt das Update fehl, bleibt das Backend als `unhealthy` aktiv, und die Web-App sagt dir den Grund. Siehe [„LibrePhotos wird aktualisiert“](upgrading.md#updating-screen). <Since version="1.4.0" /> Bis 1.3.0 hatte das Backend keinen Healthcheck, und ein fehlgeschlagenes Update startete es immer wieder neu.

:::caution Kommst du von 2025w44 oder älter?

Versionen nach 1.1.0 können eine Datenbank von vor 2026w10 nicht direkt aktualisieren. Aktualisiere zuerst auf 1.1.0, wie unter [Aktualisieren von einer Version vor 2026w10](upgrading.md#old-releases) beschrieben.

:::

:::note Kommst du von 1.2.1 oder älter?

Starte nach dem Update einmal die Bereinigung der Vorschaubilder. Dann tragen ältere Vorschaubilder nicht mehr die GPS-Position des Fotos. Siehe [Nach dem Update von 1.2.1 oder älter](upgrading.md#strip-thumbnail-metadata).

:::

:::note

`docker compose pull` lädt nur neuere Container-Images herunter. `docker-compose.yml` ist eine Datei, die im Repository verwaltet wird, und bekommt mit der Zeit neue Einstellungen. Neuere Versionen haben zum Beispiel die Zeilen eingeführt, die `workerConcurrency` und `frontendBaseUrl` aus deiner `.env` an das Backend weitergeben, und sie haben den Pfad des Datenbank-Volumes für Postgres ab Version 18 geändert. Ist deine `docker-compose.yml` älter als diese Änderungen, bleibt es ohne Wirkung, die passenden Variablen in `.env` zu setzen, bis du `git pull` ausführst.

Deine `.env` wird von git nicht verwaltet. `git pull` ändert deine Einstellungen also nicht. Vergleiche sie nach dem Update mit der mitgelieferten `librephotos.env`, um neu dokumentierte Variablen zu übernehmen.

Hast du `docker-compose.yml` selbst bearbeitet, zum Beispiel um dem Backend eine GPU zu geben oder Grenzen für Ressourcen zu setzen, wie in der [Anleitung für Fortgeschrittene](environment-variables.md) beschrieben, kann `git pull` das Update verweigern oder einen Konflikt melden. Führe dann vor dem Pull `git stash` aus und danach `git stash pop`. Danach trägst du deine Änderungen in der aktualisierten Datei wieder ein.

:::
