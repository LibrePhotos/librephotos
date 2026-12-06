---
title: "Eine öffentliche Demo betreiben"
description: "LibrePhotos als Demo mit reiner Ansicht und Beispielfotos auf einem kleinen Server betreiben."
sidebar_position: 15
---

<Since version="1.7.0" />

Eine Demo lässt Menschen LibrePhotos ansehen, bevor sie es installieren. Sie ist das normale Einzel-Container-Image mit ein paar Umgebungsvariablen: `DEMO_SITE=true` macht den ganzen Server zu einer reinen Ansicht. Die Dienste für maschinelles Lernen und die Hintergrund-Worker bleiben aus, sodass der Container mit einem Bruchteil seines üblichen Speichers im Leerlauf läuft. Die Bibliothek wird einmal vorbereitet, mit eingeschaltetem maschinellem Lernen, und danach so bereitgestellt, wie sie ist.

Die offizielle Demo unter [demo.librephotos.app](https://demo.librephotos.app/) läuft so.

## Was Besucher können und nicht können {#what-visitors-can-and-cannot-do}

Besucher melden sich mit einem gemeinsamen Konto an. Die Anmeldeseite zeigt Name und Passwort dieses Kontos und bietet **Bei der Demo anmelden** an, sodass niemand etwas tippen muss.

Sie können alles durchsehen, was das Konto hat: die Zeitleiste, Fotos und Videos, die Infoleiste mit ähnlichen Fotos, Personen, Orte, Ereignisse, Dinge, Alben, Suche und die Karte. Die App zeigt neben dem Kontomenü eine Markierung **Demo, nur ansehen** und blendet Upload, **Auswählen**, Bearbeiten, Teilen, Bewerten und Löschen aus.

<Since version="1.8.0" /> Jede Seite einer Demo verlinkt die Seiten **Impressum** und **Datenschutz** der LibrePhotos-Dokumentation: unter der Anmeldekarte, unten in der Seitenleiste, am Ende des Kontomenüs auf dem Handy und in der Kopfzeile geteilter Seiten. Nach deutschem Recht sind sie auf jeder Seite der offiziellen Demo vorgeschrieben. Ein Server ohne `DEMO_SITE` zeigt keinen der beiden Links.

Der Server lehnt jede Änderung mit `403` und dem Fehlercode `demo_site_read_only` ab: Uploads, Scans, Bearbeitungen, Löschungen, Freigaben, Einstellungen, Benutzerverwaltung, Passwortänderungen und das Starten von Jobs, für jedes Konto, auch für Administratoren. Nur Anmelden, eine Anmeldung erneuern und Abmelden funktionieren weiter. Eine Änderung, die die Web-App irgendwo noch anbietet, wird mit einer Meldung beantwortet, dass die Demo nur zum Ansehen ist.

## 1. Die Bibliothek vorbereiten {#1-prepare-the-library}

Verwende nur Fotos, die du veröffentlichen darfst. Verwende niemals deine eigenen Fotos: Jeder, der die Demo öffnet, sieht sie, mit ihrem Datum und ihren Orten.

Starte zuerst das Image normal, ohne `DEMO_SITE`, damit die Dienste für maschinelles Lernen Gesichter, Dinge und Orte finden. Ein Desktop-Rechner schafft das in wenigen Minuten. Auf einem kleinen Arm-Server braucht allein das Modell für Dinge bis zu einer halben Stunde, um seine Tag-Einbettungen aufzubauen. Fotos, die in dieser Zeit gescannt werden, bekommen ihre Dinge erst beim nächsten Scan. Bereite die Demo deshalb nach Möglichkeit auf einem schnelleren Rechner vor und kopiere die Ordner danach auf den Server.

```bash
docker run -d --name demo-prep --stop-timeout 35 \
  -v /srv/demo/photos:/data \
  -v /srv/demo/db:/db \
  -v /srv/demo/protected_media:/protected_media \
  -v /srv/demo/logs:/logs \
  -e SERVE_FRONTEND=true -e WEB_CONCURRENCY=1 \
  -e ADMIN_USERNAME=admin -e ADMIN_PASSWORD='<a long random password>' -e ADMIN_EMAIL= \
  -e MAP_API_PROVIDER=exiftool \
  -p 127.0.0.1:3000:8001 \
  reallibrephotos/librephotos-unified:<tag>
```

Dann legst du das Demo-Konto an, richtest es auf die Fotos aus und scannst sie:

```bash
docker exec -e DJANGO_SETTINGS_MODULE=librephotos.settings.production_noproxy demo-prep \
  python manage.py createuser demo demo@example.org --password demo1234
```

Melde dich als Administrator an, öffne **Administration** und setze den Scan-Ordner des Demo-Kontos (`/data/demo`, wenn die Fotos in `/srv/demo/photos/demo` liegen). Melde dich dann als `demo` an und starte **Fotos scannen**. Warte, bis die Jobseite jeden Job als fertig zeigt, benenne die Personen und stoppe den Container mit `docker rm -f demo-prep`. Die Volumes behalten die Datenbank, die Vorschaubilder und die Gesichtsausschnitte.

Mache das Demo-Konto zu einem normalen Benutzer und nicht zu einem Administrator: Ein Demo-Administrator könnte die Administrationsseiten lesen.

## 2. Die Demo starten {#2-run-the-demo}

Starte dasselbe Image mit denselben Volumes, diesmal mit eingeschaltetem Demo-Modus:

```bash
docker run -d --name demo --restart unless-stopped --stop-timeout 35 \
  --memory 1500m \
  -v /srv/demo/photos:/data:ro \
  -v /srv/demo/db:/db \
  -v /srv/demo/protected_media:/protected_media \
  -v /srv/demo/logs:/logs \
  -e SERVE_FRONTEND=true \
  -e DEMO_SITE=true -e DEMO_USERNAME=demo -e DEMO_PASSWORD=demo1234 \
  -e WEB_CONCURRENCY=2 \
  -e NUM_PROXIES=1 -e AUTH_THROTTLE_RATE=120/minute \
  -e UPDATE_CHECK=false \
  -p 3000:8001 \
  reallibrephotos/librephotos-unified:<tag>
```

| Variable | Warum |
| --- | --- |
| `DEMO_SITE=true` | Nur Ansicht, keine Hintergrund-Worker, und von den Diensten für maschinelles Lernen nur der kleine Index für ähnliche Fotos ([Demo-Modus](environment-variables.md#demo-mode)). |
| `DEMO_USERNAME`, `DEMO_PASSWORD` | Das Konto, das die Anmeldeseite anbietet. Sein Passwort ist öffentlich. |
| `DEMO_SERVICES` | Setze es nicht: Standard ist `image_similarity`. Ohne diesen Dienst wartet jedes geöffnete Foto etwa eine Sekunde auf Ähnliche Fotos. `image_similarity,tags` bringt außerdem die Suche nach Bedeutung zurück, für etwa 1 GB mehr Speicher. Dann müssen im Demo-Konto die semantischen Suchergebnisse in den Einstellungen eingeschaltet sein. |
| `WEB_CONCURRENCY=2` | Ein Webserver-Prozess pro Kern. `1` spart etwa 170 MiB und beantwortet weniger Anfragen gleichzeitig (siehe unten). |
| `NUM_PROXIES=1` | Hinter einem Reverse-Proxy (Traefik, Caddy, nginx). Sonst scheint jeder Besucher von der Adresse des Proxys zu kommen, und alle teilen sich ein Anmeldekontingent ([Anmelde-Ratenbegrenzung](environment-variables.md#sign-in-rate-limits)). Lass es auf `0`, wenn Besucher den Container direkt erreichen. |
| `AUTH_THROTTLE_RATE=120/minute` | Besucher hinter einer Adresse (ein Klassenraum, eine Konferenz) melden sich alle beim selben Konto an. Der Standard von 10 pro Minute würde einige davon abweisen. |
| `UPDATE_CHECK=false` | Auf einer Demo installiert niemand Updates über die App. |

Die Datenbank bleibt SQLite: Eine Demo liest nur, und SQLite braucht keinen zweiten Container.

## Wie viel sie braucht {#how-much-it-needs}

Gemessen auf einem Hetzner CAX11 (2 Arm-Kerne, 4 GB) mit 38 Beispielfotos, `DEMO_SITE=true` und den oben genannten Einstellungen:

| | Leerlauf | Unter Last |
| --- | --- | --- |
| Speicher | etwa 330 MiB (160 MiB mit `WEB_CONCURRENCY=1`) | höchstens 650 MiB |
| CPU | unter 1 % | beide Kerne ausgelastet ab etwa 20 Besuchern gleichzeitig |
| Festplatte | 690 MB: 80 MB Fotos plus Datenbank und Vorschaubilder, dazu 600 MB Modelle aus der Vorbereitung, die die Demo nicht braucht und die du löschen kannst | |

Etwa 10 bis 15 Leute, die gleichzeitig herumklicken, bekommen 95 % ihrer Antworten innerhalb einer Sekunde. Der Server beantwortet dann etwa 150 Anfragen pro Sekunde, also rund 25 neue Besucher pro Minute. Mehr Besucher gleichzeitig warten länger, bekommen aber trotzdem jede Antwort (200 gleichzeitig: 95 % innerhalb von 15 s). Die Grenze ist die CPU, nicht Speicher oder Bandbreite (etwa 12 Mbit/s bei voller Last). Ein Cache vor den Dateien der Web-App (`/assets/`) oder mehr Kerne erhöhen sie.

Jeder Besucher im Lasttest meldet sich an, scrollt durch die Zeitleiste (zwei Bildschirme mit Vorschaubildern), öffnet drei Fotos und dann Personen, Orte und Ereignisse, mit ein paar Sekunden Pause zwischen den Schritten, wie ein Mensch es tut. Wie gemessen wurde und die vollständigen Zahlen stehen unter [Lasttest der Demo](../development/demo-load-test.md).
