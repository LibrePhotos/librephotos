---
title: "Installation"
description: "So installierst du LibrePhotos: zuerst die Programme für Windows und Mac, dann Docker für ein NAS oder einen Server."
sidebar_position: 2
---

# Wie installiere ich LibrePhotos?

:::tip Du weißt nicht, welches du brauchst?
[**Welches Programm brauche ich?**](/download) stellt zwei oder drei kurze Fragen und gibt dir den passenden Download.
Dort wird LibrePhotos auch mit [LibrePhotos Viewer](/viewer) und dem Handy verglichen.
:::

## Für meinen eigenen Computer {#own-computer}

Die meisten installieren LibrePhotos auf dem Computer, auf dem ihre Fotos sind. Du brauchst dafür keine andere
Software.

| Dein Computer | Was du installierst | Gut zu wissen |
| --- | --- | --- |
| Windows-PC | [LibrePhotos für Windows](windows-standalone.md) | Ein Installationsprogramm, wie bei anderen Programmen. |
| Mac mit Apple-Chip (M1 oder neuer) | [LibrePhotos für Mac](macos.md) <Since version="1.7.0" /> | Eine App für den Ordner Programme. |
| Mac mit Intel-Chip | [LibrePhotos Viewer](/viewer) oder [Docker](#docker) | Das Mac-Programm läuft nicht auf diesen Macs. Der Viewer schon, aber er kann nicht nach dem suchen, was auf einem Foto ist. |
| Linux | [LibrePhotos für Linux](linux.md) <Since version="1.9.0" /> | Ein Befehl im Terminal. Danach aktualisiert es sich selbst. |

### Welchen Chip hat mein Mac? {#mac-chip}

Klicke oben links auf dem Bildschirm auf das Apple-Menü und wähle **Über diesen Mac**. Neben **Chip** steht
**Apple M1**, **M2** oder neuer: Das ist ein Apple-Chip. Steht dort **Prozessor** und **Intel**, hat dein Mac einen
Intel-Chip.

### Was passiert nach der Installation? {#after-installing}

1. LibrePhotos öffnet sich in einem eigenen Fenster. Deine Fotos bleiben auf deinem Computer. Der erste Start dauert ein bis zwei Minuten.

   ![Die Seite, die LibrePhotos beim ersten Start zeigt: LibrePhotos wird vorbereitet. Das ist der erste Start. Er dauert ein bis zwei Minuten. Danach öffnet sich LibrePhotos hier von selbst.](/img/guide/first-start-getting-ready.webp)

2. <Since version="1.8.0" /> LibrePhotos fragt, was du tun möchtest, wie du heißt und wo deine Fotos sind. Das sind
   drei kurze Fragen.

   ![Die erste Frage: Was möchtest du mit deinen Fotos tun? Meine Fotos wiederfinden, Auch auf meinem Handy ansehen oder Mit meiner Familie teilen](/img/guide/first-start-question.webp)

3. <Since version="1.8.0" /> LibrePhotos liest deine Fotos ein. Die ersten erscheinen nach ein paar Sekunden, die
   anderen folgen von selbst.

[Erste Schritte](../user-guide/first-steps.md) zeigt, wie es von dort weitergeht.

### Lädt LibrePhotos meine Fotos hoch? {#uploads}

Nein. LibrePhotos liest deine Fotos dort, wo sie sind, und verschiebt, kopiert oder lädt sie nicht hoch. Was es
braucht, um zu erkennen, was auf deinen Fotos ist, lädt es einmal aus dem Internet. Danach funktionieren deine Fotos
und die Suche auch ohne Internetverbindung.

## Für ein NAS oder einen Server, mit Docker {#docker}

Dieser Teil ist für Leute, die Docker kennen. Docker passt zu einem Computer, der immer an ist, zu mehreren Personen
oder zu einem Mac mit Intel-Chip. Es gibt zwei Varianten und Anleitungen für zwei Plattformen:

- [Ein einzelner Container](unified-deployment.md): ein Container, in dem alles steckt. Der einfachste Weg mit
  Docker, mit der eingebauten SQLite-Datenbank oder einer eigenen PostgreSQL, auch hinter deinem eigenen Reverse
  Proxy.
- [Standard-Einrichtung mit Docker](standard-install.md): Docker Compose mit getrennten Containern für die Web-App,
  das Backend, PostgreSQL und einen nginx-Proxy. Wähle sie für stark genutzte Server oder wenn du nginx davor haben
  möchtest.
- [Unraid](unraid.md): Docker Compose auf einem Unraid-NAS.
- [Kubernetes](https://github.com/LibrePhotos/librephotos/tree/dev/deploy/k8s#kubernetes-installation):
  Kustomize-Manifeste in `deploy/k8s`, mit eigenen Schritten für Installation und Update.

:::note
<Since version="1.5.0" /> Der einzelne Container führt die Modelle für maschinelles Lernen auf einer Grafikkarte von Intel, AMD oder NVIDIA aus, so wie die Standard-Einrichtung: Gib seinem Container dieselben Einstellungen wie dem Dienst `backend` in [Utilizing GPU Acceleration](gpu.md). Bis 1.4.0 lief er nur auf dem Prozessor, und für die Grafikkarte brauchte man die Standard-Einrichtung mit dem Image `reallibrephotos/librephotos-gpu`, das nur NVIDIA kann.
:::
