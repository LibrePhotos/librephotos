---
title: "Anmeldung und Sicherheit"
description: "Umgebungsvariablen für die Grenzen bei der Anmeldung und die Sitzungen, Cookies, den geheimen Schlüssel, vertrauenswürdige Ursprünge und die Server, die LibrePhotos kontaktieren darf."
---

:::info Für Administratoren
Die Windows- und Mac-Programme funktionieren ohne diese Einstellungen. Diese Seite ist für Leute, die LibrePhotos mit Docker betreiben oder ändern, wie es startet.
:::

Wo eine Variable einen `.env`-Schlüssel hat, setze beim Compose-Setup diesen Schlüssel. Sonst gib die Variable direkt an den Container weiter. [Umgebungsvariablen](environment-variables.md) erklärt beides.

## Limits für die Anmeldung {#sign-in-rate-limits}

Anmelden, ein Token erneuern, ein neues Passwort über einen Link zum Zurücksetzen setzen und sich registrieren sind pro Client begrenzt. Ein Client, der ein Limit überschreitet, bekommt `429 Too Many Requests` mit einem Header `Retry-After`, bis sein Zähler abgelaufen ist. Die Anmeldung zählt pro Client-Adresse und Benutzername zusammen, sodass Leute, die sich eine Adresse teilen (ein Haushalt hinter einem Router), nur gegenseitig ihre Versuche für dasselbe Konto aufbrauchen, und jemand, der Passwörter für ein Konto errät, die anderen nicht aussperrt. Ein Admin, der im Benutzereditor Benutzer hinzufügt, wird nicht begrenzt. Falsche Passwörter in Anfragen mit Basic-Auth (`curl -u`) kommen aus demselben Budget pro Adresse und Benutzername wie die Anmeldung. Anfragen mit dem richtigen Passwort werden nicht gezählt. <Since version="1.8.0" /> Das gilt auch für fehlgeschlagene Anmeldungen am Django-Admin (`/api/django-admin/`).

| Variable | Standard | Was sie begrenzt |
| --- | --- | --- |
| `AUTH_THROTTLE_RATE` | `10/minute` | Die Anmeldung (`/api/auth/token/obtain/`), fehlgeschlagene Anmeldungen am Django-Admin und falsche Passwörter in Anfragen mit Basic-Auth, zusammen, pro Adresse und Benutzername. Das Setzen des neuen Passworts über einen Link zum Zurücksetzen. Die Registrierung und die Ersteinrichtung. |
| `TOKEN_REFRESH_THROTTLE_RATE` | `60/minute` | `/api/auth/token/refresh/`, pro Adresse. Jeder offene Tab und die mobile App erneuern ihr Token alle paar Minuten, und eine abgelehnte Erneuerung meldet die Web-App ab, halte dies also deutlich über der Zahl der Geräte hinter einer Adresse. |
| `CURRENT_PASSWORD_THROTTLE_RATE` | `10/hour` | <Since version="1.8.0" /> Falsche aktuelle Passwörter, wenn du dein eigenes Passwort oder deine E-Mail-Adresse änderst (**Einstellungen > Profil**, `PATCH /api/user/<id>/` und **Passwort ändern** im Django-Admin), pro Anmeldung, von welcher Adresse sie auch kommen. Jede Anmeldung des Kontos (ein Browser, die mobile App, das Token eines Skripts) hat ein eigenes Budget, sodass ein kopiertes Token, das sein Budget aufbraucht, die anderen Anmeldungen des Besitzers nicht davon abhält, das Passwort zu ändern. Nur falsche werden gezählt, Anmeldungen nicht. Ist ein Budget aufgebraucht, wird die Änderung in dieser Anmeldung abgelehnt, auch mit dem richtigen Passwort, bis die Stunde weiterläuft. |
| `CURRENT_PASSWORD_ACCOUNT_THROTTLE_RATE` | `30/hour` | <Since version="1.8.0" /> Dieselben falschen aktuellen Passwörter, für das ganze Konto über alle seine Anmeldungen gezählt: die Obergrenze für mehrere kopierte Tokens gleichzeitig. |
| `PASSWORD_RESET_THROTTLE_RATE` | `5/hour` | Eine E-Mail zum Zurücksetzen des Passworts anfordern, pro Adresse. |
| `PUBLIC_GALLERY_THROTTLE_RATE` | `300/minute` | <Since version="1.5.0" /> Die Antworten der [öffentlichen Galerie](../user-guide/public-links.md#public-gallery), pro angemeldetem Benutzer und, bei Besuchern, die nicht angemeldet sind, pro Adresse. Ein Besucher, der durch die Zeitleiste scrollt, fragt pro Tag auf dem Bildschirm nach einer Seite mit Fotos. |
| `NUM_PROXIES` | `1` (Compose, Kubernetes); `0` ([Unified-Image](unified-deployment.md), [Windows-Standalone](windows-standalone.md)) | Wie viele Reverse Proxys vor dem Backend die Client-Adresse an `X-Forwarded-For` anhängen. Siehe unten. |

<Since version="1.8.0" /> Die Compose-Dateien reichen diese aus der `.env` als `authThrottleRate`, `tokenRefreshThrottleRate`, `currentPasswordThrottleRate`, `currentPasswordAccountThrottleRate` und `publicGalleryThrottleRate` weiter.

Ein Limit ist eine Zahl, ein Schrägstrich und `second`, `minute`, `hour` oder `day` (nur der erste Buchstabe zählt, `10/m` funktioniert also auch).

Das Backend zählt pro Client-Adresse, die es aus dem Header `X-Forwarded-For` nimmt: der Eintrag, den der Proxy, der ihm am nächsten ist, hinzugefügt hat, `NUM_PROXIES` Einträge vom Ende. Einträge davor wurden vom Client geschrieben und werden ignoriert, ein Client kann sich seine Adresse also nicht selbst aussuchen. Stelle es passend zu deinem Setup ein:

- **Mitgeliefertes Compose-Setup:** `1`, der Standard. Der Proxy-Container hängt die Client-Adresse an.
- **Dein eigener Reverse Proxy (Traefik, Caddy, nginx, ein Load Balancer) vor dem mitgelieferten Proxy:** `2`, solange dein Proxy auch an `X-Forwarded-For` anhängt (alle tun das standardmäßig). Die Kubernetes-Manifeste setzen `2` für den Ingress-Controller vor dem Proxy-Container.
- **Unified-Image oder Windows-Standalone, direkt erreicht:** `0`, ihr Standard. Die Adresse der Verbindung wird benutzt, und der Header wird ignoriert.
- **Unified-Image hinter deinem eigenen Reverse Proxy:** `1`.

Bei einem zu niedrigen Wert erscheint jeder Client mit der Adresse deines Proxys und teilt dessen Zähler, die Limits werden also früher erreicht. Die Anmeldung zählt jeden Benutzernamen trotzdem getrennt. Bei einem zu hohen Wert können Clients wählen, unter welcher Adresse sie gezählt werden, und die Limits umgehen.

Die Zähler werden im Speicher jedes Backend-Prozesses gehalten. Bei `WEB_CONCURRENCY` über 1 zählt jeder Prozess für sich, ein Client bekommt also bis zu so viel Mal das Limit, bevor jeder Prozess ihn ablehnt, und ein Neustart des Backends startet jeden Zähler neu.

<Since version="1.8.0" /> Passwortprüfungen werden gezählt, wenn sie beginnen, nicht wenn sie fehlschlagen: Anmeldungen am Django-Admin, Anfragen mit Basic-Auth und Prüfungen des aktuellen Passworts nehmen jeweils zuerst einen Versuch vom Budget, und eine Prüfung, deren Passwort richtig war, gibt ihn zurück. Die Anmeldung unter `/api/auth/token/obtain/` zählt wie bisher jeden Versuch, richtig oder falsch. So können Versuche, die alle auf einmal gesendet werden, nicht mehr Prüfungen ausführen, als das Budget erlaubt. Diese Budgets laufen ab dem ersten gezählten Versuch für die Länge des Zeitfensters des Limits (eine Minute bei `10/minute`) und beginnen dann von vorn. Ein Skript, das im selben Moment mehr Anfragen mit Basic-Auth sendet, als das Budget erlaubt, bekommt für die überzähligen `429`, auch mit dem richtigen Passwort. Bei `WEB_CONCURRENCY` auf N hat jeder der N Backend-Prozesse seine eigenen Zähler, das tatsächliche Limit ist also N Mal das Limit.

## Anmeldesitzungen {#sign-in-sessions}

Wie lange eine Anmeldung dauert. Jede Anmeldung benutzt ein Access-Token, das nach 5 Minuten abläuft und im Hintergrund mit einem Refresh-Token erneuert wird. Wenn das Refresh-Token abläuft, muss sich der Benutzer neu anmelden.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `REFRESH_TOKEN_DAYS` | `7` | Tage, die das Refresh-Token einer normalen Anmeldung gilt. Im Browser endet eine solche Anmeldung auch, wenn der Browser geschlossen wird. |
| `REMEMBER_ME_DAYS` | `30` | Tage, die eine Anmeldung mit angekreuztem **Angemeldet bleiben** gilt, auch über das Schließen des Browsers hinaus. `0` entfernt das Kontrollkästchen von der Anmeldeseite. <Since version="1.9.0" /> Das Kästchen ist angekreuzt, wenn die Seite sich öffnet. |

Single Sign-on meldet immer wie eine normale Anmeldung an. Eine Anmeldung wird durch Benutzung nicht länger: Nach `REMEMBER_ME_DAYS` meldet sich der Benutzer neu an. Das Abmelden beendet eine gemerkte Anmeldung in diesem Browser sofort.

## Sichere Cookies für die Anmeldung {#secure-auth-cookies}

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `AUTH_COOKIE_SECURE` | `0` | Gibt den Cookies für die Anmeldung (`jwt`, und `access`/`refresh` nach einer Anmeldung per Single Sign-on) das Flag `Secure`, sodass der Browser sie nur über HTTPS sendet. |

<Since version="1.4.0" /> Das Backend markiert die Cookies schon als `Secure`, wenn eine Anfrage es über HTTPS erreicht. Hinter dem mitgelieferten Proxy tut es das nie: Der Proxy spricht mit dem Backend über einfaches HTTP und gibt sein eigenes Schema weiter, das `http` ist, wenn dein Reverse Proxy davor TLS beendet, und das Backend vertraut einem weitergegebenen Schema ohnehin nicht (`SECURE_PROXY_SSL_HEADER` von Django ist nicht gesetzt). Also:

- **Nur über HTTPS erreicht** (eine Domain hinter Traefik, Caddy, nginx oder einem Tunnel): Setze `AUTH_COOKIE_SECURE=1` am Backend-Container.
- **Über einfaches HTTP erreicht**, auch nur manchmal (`http://192.168.1.10` im LAN): Lass es aus. Browser lehnen ein `Secure`-Cookie über einfaches HTTP ab. Die Anmeldung funktioniert weiterhin, aber Fotos und Videos laden nicht mehr.

Die anderen Flags sind fest: siehe [Cookie-Flags](../user-guide/api-authentication.md#cookie-flags).

## Single Sign-on in der Handy-App {#mobile-sso-redirects}

<Since version="1.9.0" />

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `MOBILE_SSO_REDIRECTS` | `librephotos://` | Kommagetrennte App-Adressen, an die der Server das [Single Sign-on](../user-guide/settings/single-sign-on.md#mobile-app) der Handy-App zurückgeben darf. Ein Eintrag nur mit Schema (`librephotos://`) erlaubt jede Adresse dieses Schemas, einer mit Host (`exp://192.168.1.20:8081`) nur diesen Host und Port. Web-Adressen (`http`, `https`) sind nie erlaubt. Leer schaltet Single Sign-on in der App aus. Die Desktop-App braucht keinen Eintrag: siehe `DESKTOP_SSO_LOOPBACK`. |
| `DESKTOP_SSO_LOOPBACK` | `true` | <Since version="1.9.0" /> Lässt das Single Sign-on der [Desktop-App](../user-guide/settings/single-sign-on.md#desktop-app) zu `http://127.0.0.1:<port>/sso` auf dem eigenen Computer zurückkehren. `false` schaltet Single Sign-on in der Desktop-App aus; die Anmeldung mit Passwort geht weiter. |

## Vertrauenswürdige Ursprünge für den Django-Admin {#trusted-origins-for-the-django-admin}

`CSRF_TRUSTED_ORIGINS` (`csrfTrustedOrigins` in `.env`) listet die Adressen auf, von denen der Django-Admin unter `/api/django-admin/` Anmeldungen akzeptiert. Setze es auf die URL, die deine Benutzer im Browser aufrufen, mit dem Schema, zum Beispiel `https://photos.example.com`. Mehrere Ursprünge werden durch Kommas getrennt:

```bash
csrfTrustedOrigins=https://photos.example.com,https://photos.internal.lan
```

Jeder Eintrag muss genau zur Adresse im Browser passen, mit Schema und Port. Die Foto-App selbst authentifiziert sich mit JWT und ist von dieser Einstellung nicht betroffen.

<Since version="1.8.0" /> Das Backend-Image liefert die Styles und Skripte des Django-Admins selbst aus, unter `/api/static/`, sodass der Admin in den Compose- und Kubernetes-Setups ohne zusätzliche Proxy-Regeln richtig aussieht.

## Geheimer Schlüssel {#secret-key}

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `SECRET_KEY` | `shhhhKey` | _(erzeugt)_ | Der geheime Schlüssel von Django, der Sitzungen und Tokens signiert. Setze ihn, dann benutzt LibrePhotos ihn. Lässt du ihn ungesetzt, erzeugt das Backend einen und hält ihn in `secret.key` in `protected_media` (in 1.3.0 und älter im Protokollverzeichnis. Eine neuere Version verschiebt ihn beim ersten Start, siehe [Interne Dateien](../user-guide/internal-files.md)). Den Schlüssel zu ändern meldet jeden Benutzer ab, und die verschlüsselt in der Datenbank gespeicherten Geheimnisse (das Nextcloud-App-Passwort, das Passwort des E-Mail-Servers) lesen sich als leer, bis sie neu eingegeben werden oder der alte Schlüssel zurück ist (ausgehende E-Mails bleiben bis dahin aus, und Nextcloud-Ordnerauswahl und -Scans melden, dass das App-Passwort neu eingegeben werden muss, ohne Nextcloud zu kontaktieren); das Protokoll nennt jedes einmal. |

## Welche Nextcloud-Server kontaktiert werden dürfen {#which-nextcloud-servers-may-be-contacted}

Bei eingeschalteter Nextcloud-Integration gibt jeder Benutzer die Adresse seines eigenen Nextcloud-Servers ein, und das Backend ist es, das sich damit verbindet. Damit sich das nicht dazu benutzen lässt, das Backend Dinge erreichen zu lassen, die nur es erreichen kann, schlägt LibrePhotos die Adresse vor jeder Verbindung und vor dem Speichern nach und lehnt sie ab, wenn der Hostname zu einer dieser Adressen aufgelöst wird:

- Loopback-Adressen (`localhost`, `127.0.0.1`, `::1`), die die eigenen Dienste des Backends wären
- Link-Local-Adressen (`169.254.0.0/16`, `fe80::/10`), zu denen der Metadaten-Endpunkt von Cloud-Anbietern gehört
- nicht spezifizierte, Multicast- und reservierte Adressen

Weiterleitungen vom Nextcloud-Server werden auf dieselbe Weise geprüft. Nur Adressen mit `http://` und `https://` werden akzeptiert.

Adressen in einem privaten Netzwerk, dein LAN (`192.168.x.x`, `10.x.x.x`), ein Docker-Netzwerk wie `http://nextcloud` im selben Compose-Projekt, eine Tailscale-Adresse (`100.64.0.0/10`) oder eine lokale IPv6-Adresse (Unique Local Address), sind erlaubt, weil dort die meisten selbst gehosteten Nextcloud-Instanzen stehen.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `NEXTCLOUD_ALLOW_PRIVATE_ADDRESSES` | `nextcloudAllowPrivateAddresses` | `true` | Setze sie auf `false`, wenn Benutzer deiner Instanz sich nur mit Nextcloud-Servern im öffentlichen Internet verbinden können sollen, zum Beispiel wenn du LibrePhotos für Leute betreibst, die du nicht kennst, und nicht willst, dass sie etwas in deinem lokalen Netzwerk erreichen. |
| `NEXTCLOUD_CA_BUNDLE` | `nextcloudCaBundle` | _(leer)_ | <Since version="1.4.0" /> Pfad innerhalb des Containers zu einer PEM-Datei mit den Zertifikaten, gegen die Nextcloud-Server geprüft werden, für eine Nextcloud mit selbst signiertem Zertifikat oder einem von deiner eigenen Zertifizierungsstelle. Leer heißt die öffentlichen Zertifizierungsstellen. Ist ein Pfad gesetzt, wird für Nextcloud nur den Zertifikaten in der Datei vertraut, und eine fehlende oder unlesbare Datei hält das Durchsuchen und Scannen mit einer Meldung an, die diese Variable nennt. Die Zertifikatsprüfung lässt sich nicht ausschalten. Siehe [Nextcloud mit selbst signiertem Zertifikat](../user-guide/library.md#nextcloud-with-a-self-signed-certificate). |

Eine Nextcloud auf derselben Maschine wie LibrePhotos kann nicht als `localhost` erreicht werden. Benutze ihren Docker-Servicenamen, oder `host.docker.internal` für eine, die direkt auf dem Host läuft.

## Interne Adresse der Dienste {#internal-service-address}

Das Backend spricht mit seinen Hilfsdiensten (Vorschaubilder, Metadaten, Gesichter, Tags, Bildbeschreibungen, OCR, Suche) per HTTP innerhalb des Containers. Sie haben keine Authentifizierung, deshalb hören sie nur auf `127.0.0.1` und sind von außerhalb des Containers nicht erreichbar.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `SERVICE_HOST` | `127.0.0.1` | Adresse, auf der die Hilfsdienste hören. Das Backend ruft sie immer auf `127.0.0.1` auf, es gibt also selten einen Grund, sie zu ändern. Alles andere macht Dienste ohne Authentifizierung für alles erreichbar, was diese Adresse erreichen kann. |

<Since version="1.4.0" /> Jeder Hilfsdienst hat seinen eigenen Port. In Docker läuft sonst nichts im Container, sie müssen also nie verschoben werden. Beim [Windows-Standalone](windows-standalone.md)-Build und anderen Installationen ohne Docker benutzt vielleicht ein anderes Programm auf dem PC schon einen davon. Der Dienst kann dann nicht starten, das Protokoll und die Liste **Dienste** in der Administration nennen das Programm, das den Port hält, und eine dieser Variablen verschiebt den Dienst auf einen freien Port. Setze sie für das ganze Backend (jeder Prozess liest sie), nicht für einen Dienst allein.

| Variable | Standard | Dienst |
| --- | --- | --- |
| `SIDECAR_PORT_IMAGE_SIMILARITY` | `8002` | Ähnliche Fotos und der zweite Schritt der semantischen Suche |
| `SIDECAR_PORT_THUMBNAIL` | `8003` | Vorschaubilder von RAW-Dateien |
| `SIDECAR_PORT_FACE_RECOGNITION` | `8005` | Gesichter finden und erkennen |
| `SIDECAR_PORT_IMAGE_CAPTIONING` | `8007` | Bildbeschreibungen |
| `SIDECAR_PORT_EXIF` | `8010` | Metadaten lesen und schreiben (ExifTool) |
| `SIDECAR_PORT_TAGS` | `8011` | Tags und Such-Embeddings (OpenCLIP) |
| `SIDECAR_PORT_OCR` | `8012` | Texterkennung |
| `SIDECAR_PORT_NATURE` | `8013` | <Since version="1.9.0" /> Tiere und Pflanzen (Naturpaket, BioCLIP 2) |

Ein Wert, der keine Portnummer zwischen 1 und 65535 ist, bricht den Start des Backends mit einer Meldung ab, die die Variable nennt. <Since version="1.7.0" /> Die zusätzlichen Gesichtsdienste hören auf `SIDECAR_PORT_FACE_RECOGNITION` plus 100, 200, ... bis 700 (siehe [Gesichter parallel](cpu-and-memory.md#faces-in-parallel)). Ein Port eines anderen Dienstes darunter bricht den Start des Backends mit einer Meldung ab, die beide nennt.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Limits für die Anmeldung](#sign-in-rate-limits): Die Compose-Dateien haben die Raten nicht aus `.env` weitergegeben, und dort galten nur die Standardwerte.
- [Vertrauenswürdige Ursprünge für den Django-Admin](#trusted-origins-for-the-django-admin): Nur das [Unified-Image](unified-deployment.md) hat die Styles des Admins ausgeliefert, und der Admin der anderen Setups erschien ohne sie.

**Bis 1.4.0**

- [Anmeldesitzungen](#sign-in-sessions): Es gab kein **Angemeldet bleiben**: Jede Anmeldung im Browser endete, wenn der Browser geschlossen wurde, oder nach `REFRESH_TOKEN_DAYS`.

**Bis 1.3.0**

- [Limits für die Anmeldung](#sign-in-rate-limits): Nur die Anfrage zum Zurücksetzen des Passworts war begrenzt.
- [Sichere Cookies für die Anmeldung](#secure-auth-cookies): Die Cookies für die Anmeldung waren nie `Secure`.

**Vor 1.2.0**

- [Vertrauenswürdige Ursprünge für den Django-Admin](#trusted-origins-for-the-django-admin): Der ganze Wert wurde als ein einziger Ursprung behandelt, eine Liste mit Kommas hat deshalb nur mit dem [Unified-Image](unified-deployment.md) funktioniert.
- [Interne Adresse der Dienste](#internal-service-address): Die Hilfsdienste lauschten auf `0.0.0.0`.
