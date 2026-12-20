---
title: "Umgebungsvariablen"
description: "Die Umgebungsvariablen, die LibrePhotos liest, mit ihren `.env`-Schlüsseln für Docker Compose: Datenbank, Ordner, Protokolle, E-Mail, Updates und das Admin-Konto."
sidebar_position: 14
---

:::info Für Administratoren
Die Windows- und Mac-Programme funktionieren ohne diese Einstellungen. Diese Seite ist für Leute, die LibrePhotos mit Docker betreiben oder ändern, wie es startet.
:::

Diese Seite ist die Referenz für die Umgebungsvariablen, die LibrePhotos liest, und was jede einzelne macht. Die mitgelieferte `.env`-Datei nennt die meisten davon in lowerCamelCase (der `.env`-Schlüssel). Beim Compose-Setup setzt du den `.env`-Schlüssel, und die Variable ist der Name, den der Backend-Container bekommt. Wo eine Variable keinen `.env`-Schlüssel hat, gib sie direkt an den Container weiter, wie die Beispiele unten zeigen.

Einige haben eine eigene Seite:

- [GPU-Beschleunigung](gpu.md): die Grafikkarte und das Gerät, auf dem die Modelle laufen.
- [CPU und Arbeitsspeicher](cpu-and-memory.md): Hintergrund-Worker, Threads und Grenzen.
- [Funktionen, Videos und Vorschaubilder](features-videos-thumbnails.md): Teile von LibrePhotos ausschalten, Videoumwandlungen, Größen der Vorschaubilder und deine eigenen Wörter für Dinge.
- [Anmeldung und Sicherheit](sign-in-and-security.md): Grenzen bei der Anmeldung, Cookies, der geheime Schlüssel, vertrauenswürdige Ursprünge und Nextcloud-Server.

## Änderung beim Volume-Mount für PostgreSQL v18+ {#postgresql-v18-volume-mount-change}

Die mitgelieferten Compose-Dateien führen `pgautoupgrade/pgautoupgrade:18-alpine` aus, PostgreSQL 18. Versionen bis 1.3.0 benutzten den Tag `latest`, der auf eine neue PostgreSQL-Hauptversion wechselt, sobald es eine gibt, sodass jedes `docker compose pull` deine Datenbank aktualisieren konnte. Die Hauptversion ist jetzt festgelegt, und der Wechsel zur nächsten ist eine LibrePhotos-Version mit eigenem Hinweis zum Update. Sichere das Datenbankverzeichnis (`${data}/db`, oder `${data}/dbcursor` mit `docker-compose.unified.yml`) vor einem solchen Update.

:::warning Inkompatible Änderung
Mit Postgres v18+ kann das Einbinden eines Volumes nach `/var/lib/postgresql/data` in Docker/Kubernetes fehlschlagen, wegen einer Änderung im Upstream, die ein neues Datenverzeichnis (`/var/lib/postgresql/MAJOR/docker`) erzwingt und einen Symlink von `/var/lib/postgresql/data` nach `/var/lib/postgresql` anlegt.

**Handlungsbedarf:** Binde dein Volume stattdessen nach `/var/lib/postgresql` ein, nicht nach `/var/lib/postgresql/data`. `pgautoupgrade` erkennt vorhandene Daten dort und migriert sie in die neue Struktur.
:::

## Hängende Jobs {#stuck-jobs}

<Since version="1.4.0" /> Einmal pro Stunde markiert LibrePhotos einen Job als fehlgeschlagen, wenn er einen Tag lang keinen Fortschritt gemacht hat, damit ein Job, dessen Worker beendet wurde (Speichermangel, ein Neustart), die Warteschlange nicht für immer beschäftigt hält. Der Tag zählt ab dem letzten Fortschritt des Jobs, nicht ab seinem Start: Ein erster Scan einer großen Bibliothek auf langsamer Hardware kann mehrere Tage dauern und wird in Ruhe gelassen, solange er weiter Fotos importiert.

<Since version="1.5.0" /> Ein Job, mit dem ein laufender Worker noch beschäftigt ist, wird nie als fehlgeschlagen markiert, egal wie lange er ohne Fortschritt bleibt. Manche Jobs melden während eines langen Schritts keinen, zum Beispiel **Ähnliche Gesichter finden**, während er die Gesichter einer großen Bibliothek gruppiert.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `STUCK_JOB_HOURS` | `stuckJobHours` | `24` | Stunden ohne Fortschritt, nach denen ein Job, mit dem kein Worker beschäftigt ist, als hängend zählt. |

## Nach neuen Versionen suchen {#update-check}

<Since version="1.5.0" /> Einmal am Tag und direkt nach dem ersten Start fragt das Backend nach, welche LibrePhotos-Version die neueste ist, und sagt Admins Bescheid, wenn sie neuer ist als die, die sie benutzen: eine Karte **Update verfügbar** in der Administration, ein Punkt neben der Version in der Seitenleiste und in der [Windows-App](windows-standalone.md#update-notifications) ein Menüpunkt im Infobereich der Taskleiste und eine Benachrichtigung. Benutzer, die keine Admins sind, sehen nichts.

Was gesendet wird: eine einfache Anfrage `GET https://stats.librephotos.app/api/releases` mit drei Werten, damit das Projekt zählen kann, wie viele Server LibrePhotos benutzen:

- `instance`: eine zufällige Kennung, die dein Server bei seiner ersten Prüfung für sich erzeugt und in der Datenbank behält. Sie wird aus nichts über den Server abgeleitet.
- `version`: die Version, die dein Server benutzt, zum Beispiel `1.8.0`.
- `install`: `docker`, `windows`, `macos` oder `source`.

Sonst nichts: keine Anmeldung, kein Cookie, kein Benutzer, kein Foto, keine Einstellung und keine Adresse deines Servers. stats.librephotos.app antwortet mit der Versionsliste von GitHub, speichert nur einen Hashwert der Kennung mit Tag, Version und Installationsart für 40 Tage und veröffentlicht die Summen auf [stats.librephotos.app](https://stats.librephotos.app); siehe die [Datenschutzerklärung](/datenschutz). Ist die Seite nicht erreichbar, fragt das Backend stattdessen bei `https://api.github.com/repos/LibrePhotos/librephotos/releases` nach, ohne die drei Werte. Beide Seiten sehen die IP-Adresse deines Servers, wie bei jeder Anfrage. Die Antwort wird in der Datenbank gehalten, die Seiten, die sie zeigen, kontaktieren also keine der beiden. Entwicklungs-Builds (`dev`, ein Checkout des Quellcodes) haben keine Version zum Vergleichen und fragen nie.

### Diesen Server zählen {#update-check-count}

<Since version="1.8.0" /> Um die Suche zu behalten, aber nicht gezählt zu werden, schalte **Administration > Seiteneinstellungen > Diesen Server zählen** aus. Die Suche fragt dann direkt bei GitHub nach, ohne die drei Werte, und die Kennung wird nie erzeugt. Um das Zählen dauerhaft auszuschalten, setze `UPDATE_CHECK_COUNT` unten. Der Schalter ist dann auf aus gesperrt.

Admins können die ganze Suche unter **Administration > Seiteneinstellungen > Nach neuen Versionen suchen** ausschalten. Um sie dauerhaft auszuschalten, zum Beispiel auf einem Server ohne Internetzugang, setze `UPDATE_CHECK`. Dann ist auch dieser Schalter auf aus gesperrt.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `UPDATE_CHECK` | `updateCheck` | `true` | `false` sendet überhaupt keine Anfrage und sperrt **Nach neuen Versionen suchen** auf aus. Setze sie in der Windows-App in einer kleinen `.cmd`-Datei, die LibrePhotos startet, wie [Einen anderen Port benutzen](windows-administrators.md#using-another-port) es für die Ports der Dienste zeigt. |
| `UPDATE_CHECK_COUNT` | `updateCheckCount` | `true` | <Since version="1.8.0" /> `false` behält die Suche, fragt aber direkt bei GitHub nach, ohne Kennung, Version und Installationsart, sodass dein Server nicht gezählt wird. Sperrt **Diesen Server zählen** auf aus. |

## Fehlerberichte senden {#error-reporting}

<Since version="1.6.0" /> LibrePhotos hält die Fehler seines Backends und seiner Web-App, bereinigt, auf deinem Server und sendet nichts, bis ein Admin unter **Administration > Seiteneinstellungen > Fehlerberichte senden** einen Server wählt oder unter **Fehlerberichte** einen Bericht sendet. [Fehlerberichte senden](../user-guide/error-reporting.md) erklärt die Möglichkeiten und listet genau auf, was ein Bericht enthält.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `SENTRY_DSN` | `sentryDsn` | leer | Der DSN deines eigenen GlitchTip- oder Sentry-Projekts. Ist er gesetzt, macht er **Mein eigener Server** verfügbar, und Einmal senden und Alle senden gehen dorthin, solange er gewählt ist. |
| `ERROR_REPORTING_MAINTAINERS_DSN` | (keiner) | das Projekt der Maintainer | Wohin **Mit den LibrePhotos-Maintainern teilen** und Einmal senden gehen. Setze sie auf leer, damit das Teilen mit den Maintainern nicht verfügbar ist. Setze sie in der Umgebung des Backends, nicht in `.env`. |

## Telemetrie von ONNX Runtime {#onnx-runtime-telemetry}

<Since version="1.6.0" /> Die Modelle für maschinelles Lernen laufen auf ONNX Runtime, der Inferenz-Bibliothek von Microsoft. Seit ihrer Version 1.29 senden ihre Linux- und macOS-Builds standardmäßig Nutzungstelemetrie an Microsoft: welche Modelle laufen (Namen und Hashes der Modelldateien), die Hardware und der Execution Provider, Fehler und Zeiten und eine Geräte-ID, die sie unter `~/.cache/Microsoft/DeveloperTools/` aufbewahrt. Die Ereignisse beschreiben die Modelle und die Maschine, nicht die Fotos, die die Modelle ansehen. LibrePhotos schaltet das aus: Die Docker-Images setzen `ORT_DISABLE_TELEMETRY=1`, das Backend startet seine Dienste für maschinelles Lernen damit, außer du setzt es selbst, und die Dienste schalten auch die Ereignisprotokollierung aus, die der Windows-Build von ONNX Runtime stattdessen macht.

LibrePhotos 1.5.0 und 1.5.1 haben ONNX Runtime 1.31 ohne das ausgeliefert, ihre Docker-Images haben die Telemetrie also gesendet. 1.4.0 und älter benutzten ONNX Runtime 1.27, das unter Linux keine hatte. Die Geräte-ID lebte im Container und ist weg, sobald der Container neu erstellt wird.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `ORT_DISABLE_TELEMETRY` | `1` | `0` lässt ONNX Runtime seine Telemetrie wieder an Microsoft senden. |

## Protokolle {#logging}

Das Backend schreibt seine Protokolldateien in das Verzeichnis, das `BASE_LOGS` nennt. `librephotos.log` ist die, die du zuerst ansehen solltest (`ownphotos.log` in 1.3.0 und älter, siehe [Aktualisieren](upgrading.md#log-file-renamed)). Sie lässt sich auch aus der Administration herunterladen (siehe [Interne Dateien](../user-guide/internal-files.md) und [Bibliothek](../user-guide/library.md)).

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `BASE_LOGS` | `/logs/` | Verzeichnis, in das die Protokolldateien geschrieben werden. Es wird beim Start angelegt, wenn es fehlt. Wenn es sich nicht anlegen lässt, beendet das Backend mit einem Fehler, der den Pfad nennt, den es versucht hat, statt ganz ohne Protokoll zu starten. Beim mitgelieferten Compose-Setup musst du das nicht setzen: Der Pfad im Container ist fest `/logs`, und das Host-Verzeichnis dahinter folgt `data` aus deiner `.env` (`${data}/logs:/logs`). Setze es, wenn du das Backend außerhalb dieses Setups betreibst, zum Beispiel direkt auf dem Host. |
| `LOG_LEVEL` | `INFO` | Niedrigste Stufe, die geschrieben wird. Eine von `CRITICAL`, `ERROR`, `WARNING`, `INFO`, `DEBUG`. Ein nicht erkannter Wert fällt auf `INFO` zurück und sagt das im Protokoll. |
| `LOG_LEVELS` | _(leer)_ | Überschreibungen von `LOG_LEVEL` pro Logger, als durch Kommas getrennte Paare `logger=LEVEL`, zum Beispiel `api.directory_watcher=DEBUG,nextcloud=WARNING`. Loggernamen sind Python-Modulpfade, ein Paketname deckt also jedes Modul darin ab. Ein fehlerhafter Eintrag wird übersprungen und sagt das im Protokoll. |
| `LOG_TO_CONSOLE` | `1` | Sendet das Protokoll auch an die Standardausgabe des Containers, wo `docker logs backend` (oder `kubectl logs`) es lesen kann. Setze es auf `0`, um nur die Datei zu schreiben. Als „an“ werden dieselben Werte akzeptiert wie bei den [Schaltern für Funktionen](features-videos-thumbnails.md#turning-features-off). |

`LOG_LEVEL=DEBUG` fügt Einzelheiten pro Foto und pro Anfrage hinzu. Das willst du, während du einen Fehler nachstellst, aber bei einer großen Bibliothek wächst die Datei schnell: Stelle es danach zurück. Wenn du schon weißt, welcher Teil sich falsch verhält, hält `LOG_LEVELS=api.directory_watcher=DEBUG` (in diesem Beispiel der Scanner) den Rest des Protokolls bei seinem üblichen Umfang.

Lass `LOG_TO_CONSOLE` an, wenn das Protokollverzeichnis einen Neustart nicht übersteht. Unter Kubernetes ist `/logs` oft ein `emptyDir`, und dann ist die Standardausgabe, die ein Log-Sammler des Clusters aufbewahrt, die einzige Kopie des Protokolls, die den Pod überleben kann.

Keine davon steht in der mitgelieferten `.env`-Datei. Gib sie direkt an den Backend-Container weiter:

```yaml
services:
  backend:
    environment:
      - LOG_LEVEL=DEBUG
```

:::warning
In 1.3.0 und älter liegt `secret.key` in `BASE_LOGS`, neben den Protokolldateien. Wenn du diesen ganzen Ordner für einen Fehlerbericht zippst, gibst du deinen Django-Secret-Key weiter, mit dem jede Sitzung und jedes Token deiner Instanz signiert ist. Hänge stattdessen `ownphotos.log` allein an. `secret.key` zu löschen ist auch keine Lösung: Es meldet jeden Benutzer ab.

Versionen nach 1.3.0 halten den Schlüssel stattdessen in `protected_media` und verschieben ein vorhandenes `BASE_LOGS/secret.key` beim ersten Start dorthin. Siehe [Interne Dateien](../user-guide/internal-files.md).
:::

## Debug-Modus {#debug-mode}

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `DEBUG` | _(aus)_ | Setze sie auf genau `1`, um die Entwicklungseinstellungen (`librephotos.settings.development`) auszuführen, mit eingeschaltetem Debug-Modus von Django, der jedem, der einen Fehler bekommt, Tracebacks zeigt, und uvicorn mit `--reload`. `true` zählt nicht. <Since version="1.7.0" /> Die veröffentlichten Images enthalten die Entwicklungswerkzeuge nicht (Silk unter `/api/silk`). Der Entwicklungs-Compose-Build fügt sie hinzu. Die mitgelieferte Compose-Datei setzt `DEBUG=0`. |

Das ist für die Arbeit an LibrePhotos gedacht, nicht für einen Server, den andere Leute benutzen.

## Datenverzeichnis {#data-directory}

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `BASE_DATA` | `/` | Die Wurzel der Daten, die LibrePhotos hält: `protected_media/` (Vorschaubilder, umgewandelte Videos und die Modelle für maschinelles Lernen) und bei SQLite `db/`. Die Container benutzen `/`. Die Windows-Standalone-App zeigt damit auf ihren Datenordner. |
| `PHOTOS` | `$BASE_DATA/data` | Der oberste Ordner, aus dem eine Bibliothek gescannt werden darf: Scan-Verzeichnisse müssen darin liegen. <Since version="1.8.0" /> Die Windows-, Mac- und Linux-Apps setzen keinen: Dort können Ordner in deinem Benutzerordner und auf jedem anderen Laufwerk gewählt werden (siehe [Windows](windows-standalone.md#photo-folder), [Mac](macos.md#photo-folder) und [Linux](linux.md#photo-folder)), außer du setzt ihn oder gibst `--photos` an. Bis 1.7.0 haben sie deinen Benutzerordner benutzt. |

## Windows- und Mac-App {#desktop-app}

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `LIBREPHOTOS_LANGUAGE` | _(die Sprache des Computers)_ | <Since version="1.8.0" /> Die Sprache des Menüs im Infobereich der Taskleiste oder der Menüleiste, der Benachrichtigungen, der Meldungsfenster und der Startseiten der [Windows](windows-standalone.md#language)- und [Mac](macos.md)-Apps und <Since version="1.9.0" /> der [Linux](linux.md)-App: `en`, `de` oder `fr`. Jeder andere Wert bekommt Englisch. Die Sprache von LibrePhotos selbst steht in den **Einstellungen**. |
| `LIBREPHOTOS_OPEN_IN` | _(ein eigenes Fenster)_ | <Since version="1.8.0" /> `browser` öffnet die [Windows](windows-standalone.md#app-window)- und [Mac](macos.md#app-window)-Apps in einem Tab deines Webbrowsers statt in einem eigenen Fenster, wie `run --browser-tab`. Jeder andere Wert bekommt das Fenster. |

## LibrePhotos seine eigene öffentliche Adresse sagen {#telling-librephotos-its-own-public-address}

`FRONTEND_BASE_URL` ist die URL, die deine Benutzer tatsächlich im Browser aufrufen, zum Beispiel `https://photos.example.com` (ohne abschließenden Schrägstrich). Lässt du sie ungesetzt, fällt LibrePhotos auf den Ursprung zurück, von dem jede Anfrage zu kommen scheint.

Dieser Rückfall ist hinter dem mitgelieferten Proxy falsch, der `/api/` an das Backend weiterleitet und dabei den `Host`-Header in `backend` umschreibt, einen Namen, der nur innerhalb des Docker-Netzwerks aufgelöst wird. Das Umschreiben ist Absicht (damit besteht die Host-Prüfung von Django, welche Domain du auch benutzt), bedeutet aber, dass das Backend seine eigene öffentliche Adresse nicht allein herausfinden kann.

Setze sie also immer, wenn LibrePhotos eine URL an etwas außerhalb des Containers weitergeben muss:

- **E-Mails zum Zurücksetzen des Passworts:** der Link in der E-Mail. Ohne sie kann der Rückfall einen Link erzeugen, der auf `http://backend/...` zeigt, den kein E-Mail-Empfänger öffnen kann. Das Unified-Image und das Standalone-Image akzeptieren jeden `Host`-Header, dort wird deshalb der Ursprung der Anfrage nur benutzt, wenn er in `CSRF_TRUSTED_ORIGINS` steht. Sonst wird keine E-Mail zum Zurücksetzen gesendet, und das Backend-Protokoll bittet um `FRONTEND_BASE_URL`. Ein Link, der aus einem `Host`-Header gebaut wird, den der Anfragende gewählt hat, würde das Token zum Zurücksetzen an die Website geben, die er genannt hat.
- **Single Sign-on:** die OAuth-`redirect_uri`, die an deinen Identitätsanbieter gesendet wird, der der Browser folgen muss und die der Anbieter erkennen muss. Single Sign-on weigert sich zu starten, statt eine kaputte zu senden, deshalb ist sie für [OIDC](../user-guide/settings/single-sign-on.md) praktisch Pflicht.

## Ausgehende E-Mail {#outgoing-email}

Der E-Mail-Server selbst wird in der App eingestellt, unter Administration → Seiteneinstellungen → E-Mail. Die Variable hier liefert nur einen Standard. Das Limit für das Zurücksetzen des Passworts steht unter [Limits für die Anmeldung](sign-in-and-security.md#sign-in-rate-limits).

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `DEFAULT_FROM_EMAIL` | `LibrePhotos <no-reply@localhost>` | Die Absenderadresse für E-Mails, wenn die E-Mail-Einstellungen keine Absenderadresse haben. Eine dort gespeicherte Absenderadresse hat Vorrang. |

## Datenbankpasswort {#database-password}

`DB_PASS` (`dbPass` in `.env`) ist das Passwort des PostgreSQL-Benutzers in `DB_USER`. Die mitgelieferte Compose-Datei, die Anleitung für das Unified-Image und die Kubernetes-Manifeste geben es alle weiter. Fehlt es, fällt das Backend weiterhin auf das alte eingebaute Standardpasswort zurück, damit bestehende Installationen weiter starten, aber es protokolliert jetzt bei jedem Start eine Warnung `librephotos.W001` (in der Ausgabe von `migrate`). Setze `DB_PASS` ausdrücklich, um sie zum Schweigen zu bringen. Der Rückfall kann in einer künftigen Version entfernt werden.

## Datenbankverbindung {#database-connection}

Diese beschreiben den PostgreSQL-Server. Die mitgelieferte `.env` setzt die ersten drei, `DB_PORT` steht nicht darin.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `DB_HOST` | `dbHost` | `db` | Hostname des PostgreSQL-Servers. Die mitgelieferte Compose-Datei benutzt den Service `db`. |
| `DB_PORT` | _(keiner)_ | `5432` | Port des PostgreSQL-Servers. |
| `DB_NAME` | `dbName` | `db` | Name der Datenbank. |
| `DB_USER` | `dbUser` | `docker` | Der Benutzer, als der sich das Backend verbindet. Sein Passwort ist `DB_PASS`. |

<Since version="1.7.0" /> Das Backend schaltet den JIT-Compiler von PostgreSQL für seine eigenen Verbindungen aus (`-c jit=off`). Die Abfragen, die LibrePhotos ausführt, dauern Millisekunden, und JIT hat bis zu einer Sekunde damit verbracht, manche davon zu kompilieren: Bei einer Bibliothek mit 19.000 Fotos haben die Zählungen der Bibliothek, nach denen die Web-App beim Öffnen fragt, 1,1 s statt 0,1 s gedauert. Andere Clients desselben PostgreSQL-Servers behalten die Einstellung des Servers. PgBouncer vor PostgreSQL lehnt einen Startparameter ab, den es nicht behandelt, außer `ignore_startup_parameters` listet ihn auf. Mit `options` dort verbindet sich das Backend, und JIT bleibt bei der Einstellung des Servers.

## Einzel-Container-Image {#single-container-image}

Das Einzel-Container-Image (siehe [Installation mit einem einzigen Container](unified-deployment.md)) hat drei eigene Variablen. Der Compose-Stack setzt `DB_BACKEND=postgresql` und lässt die anderen ungesetzt.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `SERVE_FRONTEND` | _(aus)_ | `true` lässt das Image die Web-App aus Django auf Port 8001 ausliefern, ohne Proxy davor. Sein Entrypoint benutzt dann die Einstellungen ohne Proxy. |
| `DB_BACKEND` | `sqlite` | `sqlite` hält die Datenbank in `BASE_DATA/db`. `postgresql` verbindet sich mit den `DB_*`-Variablen oben. Der Compose-Stack benutzt immer PostgreSQL. |
| `DB_BACKUP_KEEP` | `3` | <Since version="1.4.0" /> Bei SQLite, wie viele der Datenbanksicherungen, die vor einer Migration gemacht wurden, in `BASE_DATA/db/backups` bleiben. Ältere werden gelöscht. Gilt auch für den [Windows-Standalone](windows-standalone.md)-Build. Siehe [Automatische Sicherungen](upgrading.md#sqlite-backups). |

## Demo-Modus {#demo-mode}

`DEMO_SITE=true` betreibt LibrePhotos als öffentliche Demo, in der man nur ansehen kann. Sie ist aus, außer sie wird auf `true`, `1`, `yes` oder `on` gesetzt. Ein vollständiges Setup steht unter [Eine öffentliche Demo betreiben](demo-site.md).

<Since version="1.7.0" /> Der Server lehnt jede Änderung mit einem 403 ab (Fehlercode `demo_site_read_only`): Uploads, Scans, Bearbeitungen, Löschungen, Teilen, Einstellungen und Benutzerverwaltung, für jedes Konto, auch für Admins. Nur Anmelden und Abmelden funktionieren noch. Die Web-App zeigt eine Markierung **Demo, nur ansehen** und blendet Hochladen, Auswählen, Bearbeiten, Teilen und Löschen aus. Der Container startet keine Hintergrund-Worker und von den Diensten für maschinelles Lernen nur die in `DEMO_SERVICES`, er ist also im Leerlauf sparsam.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `DEMO_USERNAME` | _(leer)_ | <Since version="1.7.0" /> Mit `DEMO_SITE` das Konto, das die Anmeldeseite einträgt. Lege es an, bevor du den Demo-Modus einschaltest: Danach lässt sich nichts mehr anlegen. |
| `DEMO_PASSWORD` | _(leer)_ | <Since version="1.7.0" /> Mit `DEMO_SITE` das Passwort dieses Kontos. Die Anmeldeseite zeigt es, und `/api/sitesettings` zeigt es jedem, benutze also nie ein echtes Passwort wieder. |
| `DEMO_SERVICES` | `image_similarity` | <Since version="1.7.0" /> Mit `DEMO_SITE` die Dienste, die der Entrypoint weiterhin startet, getrennt durch Leerzeichen oder Kommas. Der Standard lässt Ähnliche Fotos funktionieren. Füge `tags` für die Suche nach Bedeutung hinzu (etwa 1 GB mehr Speicher). Setze ihn auf leer, um keinen zu starten. |

## Unter einem Unterpfad (Unterverzeichnis) betreiben {#hosting-under-a-sub-path-subdirectory}

Standardmäßig wird LibrePhotos von der Wurzel einer Domain ausgeliefert (z. B. `https://photos.example.com/`). Wenn du es stattdessen unter einem Unterpfad betreiben musst (z. B. `https://example.com/photos/`), muss das Frontend diesen Basispfad kennen.

Das Frontend liest ihn aus der Variablen `VITE_PUBLIC_URL` zur Build-Zeit. Sie legt den Basispfad fest, von dem die statischen Dateien der App geladen werden, und das Präfix, unter dem ihre API-Aufrufe gemacht werden, und hat den Standard `/`. (`PUBLIC_URL` wird auch von `vite.config.ts` gelesen, aber nur für die Pfade der Dateien: Setzt du sie allein, zeigen die API-Aufrufe der App weiter auf die Wurzel der Domain und schlagen fehl, benutze also `VITE_PUBLIC_URL`.)

Weil sie angewendet wird, wenn das Frontend **gebaut** wird, werden die vorgebauten Images von `/` ausgeliefert. Um einen Unterpfad zu benutzen, musst du das Frontend selbst mit gesetzter Variable bauen, zum Beispiel:

```bash
# building the frontend directly
VITE_PUBLIC_URL=/photos bun run build
```

:::note
Füge keinen abschließenden Schrägstrich hinzu: Benutze `/photos`, nicht `/photos/`. Die App hängt diesen Wert direkt an `/api` und `/login`, ein abschließender Schrägstrich erzeugt also doppelte Pfade wie `/photos//api`. Vite fügt den Schrägstrich, den es für die URLs der Dateien braucht, selbst hinzu.
:::

Der mitgelieferte Proxy, nicht der Frontend-Container, ist der, der auf dem Host veröffentlicht wird (auf `httpPort`, standardmäßig `3000`), und seine nginx-Konfiguration passt auf `/api`, `/media` und die anderen Backend-Pfade, die an der Wurzel verankert sind. Ein äußerer Reverse Proxy muss den Unterpfad deshalb entfernen, bevor er Anfragen an ihn weitergibt, zum Beispiel:

```nginx
location /photos/ {
  # the trailing slash on proxy_pass strips the /photos/ prefix
  proxy_pass http://127.0.0.1:3000/;
}
```

Oder verankere die location-Blöcke in `deploy/docker/proxy/nginx.conf` selbst unter dem Unterpfad neu.

:::warning
Der Betrieb unter einem Unterpfad funktioniert heute nicht vollständig. `VITE_PUBLIC_URL` verlegt die Dateien und die API-Aufrufe auf die neue Basis, aber der Router im Client (`apps/frontend/src/App.tsx`) wird ohne einen passenden Basispfad erzeugt. Sobald die App geladen ist, werden ihre Routen im Browser deshalb weiter gegen Pfade ab der Wurzel verglichen, und die Navigation geht kaputt. Das zu beheben braucht eine Änderung im Frontend, nicht nur die Variable beim Build.
:::

## Die Namen der Container ändern {#changing-the-container-names}

Die Namen der Container werden direkt in `docker-compose.yml` über die Schlüssel `container_name` gesetzt (`proxy`, `db`, `frontend` und `backend`). Ändere diese Werte, wenn du andere Namen willst, zum Beispiel wenn du mehr als einen LibrePhotos-Stack auf demselben Host betreibst:

```yaml
services:
  backend:
    container_name: myphotos-backend
```

Das sind die Namen, die du an `docker exec`, `docker logs` und ähnliche Befehle übergibst.

Sie sind getrennt von den **Service**-Namen, den Schlüsseln `proxy:`, `db:`, `frontend:` und `backend:` selbst, mit denen sich die Container über das Compose-Netzwerk erreichen. Der mitgelieferte Proxy löst `frontend` und `backend` über den Service-Namen auf, lass diese Schlüssel also, wie sie sind.

:::note
Ältere Anleitungen erwähnen ein Hilfsprogramm `make rename`, das diese Namen aus deiner `.env`-Datei umgeschrieben hat. Es wurde zusammen mit `deploy/Makefile` entfernt. Bearbeite stattdessen `docker-compose.yml` direkt.
:::

## Hostname des Backends und Benutzer-IDs des Proxys {#backend-host-name-and-proxy-user-ids}

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `BACKEND_HOST` | `backend` | Der Hostname, den der mitgelieferte Proxy dem Backend im `Host`-Header gibt. Django akzeptiert ihn in `ALLOWED_HOSTS`, und Anfragen, die ihn tragen, zählen als von innerhalb der Bereitstellung kommend. Ändere ihn nur zusammen mit dem Service-Namen `backend`, den der Proxy auflöst. |
| `WEBSERVER_UID` | `101` | Die Benutzer-ID, als die das nginx des Proxys in seinem Container läuft. Die Mediendiagnose benutzt sie, um zu erklären, warum eine Datei nicht ausgeliefert werden kann. |
| `WEBSERVER_GID` | `101` | Die Gruppen-ID, wie `WEBSERVER_UID`. Setze beide nur, wenn du den Proxy neu gebaut hast, damit er als anderer Benutzer läuft. Die Kubernetes-Konfiguration setzt `65534`, den Benutzer, als der der Pod läuft. |

## Alte Umgebungsvariablen {#old-environment-variables}

Diese sind jetzt Seiteneinstellungen: Sie hier zu setzen liefert nur den Standard für die erste Einrichtung, danach lebt der Wert in den Seiteneinstellungen, und jede Änderung, die du dort machst, hat Vorrang.

```bash
# Comma delimited list of patterns to ignore (e.g. "drafts,private"). The folders a NAS
# or Windows makes for itself (@eaDir, #recycle, ...) are always left out.
skipPatterns=
# Set to false to start with uploads off
allowUpload=true
# Where place names come from: exiftool (offline, the default), nominatim,
# mapbox, maptiler, tomtom or opencage.
mapApiProvider=exiftool
# API key for the geocoding map provider. Only needed if you switch the provider
# to Mapbox, MapTiler, TomTom or OpenCage; ExifTool and Nominatim
# (OpenStreetMap) need no key.
mapApiKey=
```

Dieselben Einstellungen haben Umgebungsvariablen, die den Standard für den ersten Start auf dieselbe Weise setzen:

| Variable | `.env`-Schlüssel | Standard | Was sie bei der ersten Einrichtung macht |
| --- | --- | --- | --- |
| `SKIP_PATTERNS` | `skipPatterns` | _(leer)_ | Die Muster für Dateien und Ordner, die ignoriert werden, wie im Beispiel oben. |
| `ALLOW_UPLOAD` | `allowUpload` | `true` | Ob Uploads erlaubt sind. Ein leerer Wert lässt sie erlaubt. <Since version="1.9.0" /> Auch die Compose-Dateien starten mit eingeschalteten Uploads. Bis 1.8.0 gaben sie `false` weiter, wenn `allowUpload` nicht in `.env` stand. |
| `MAPBOX_API_KEY` | `mapApiKey` | _(leer)_ | Der Schlüssel für den Anbieter der Geokodierung, wie im Beispiel oben. |
| `MAP_API_PROVIDER` | `mapApiProvider` | `exiftool` | Der Anbieter der Geokodierung: `exiftool` (offline, kein Schlüssel nötig), `nominatim` (kein Schlüssel nötig), `mapbox`, `maptiler`, `tomtom` oder `opencage`. Er gilt nur, bis die Einstellung zum ersten Mal gespeichert wird, was bei der ersten Ortsabfrage oder beim Speichern in den Seiteneinstellungen passiert. Ihn bei einer Installation zu ändern, die schon Fotos geokodiert hat, bewirkt also nichts: Ändere stattdessen **Kartenanbieter** in den Seiteneinstellungen. <Since version="1.4.0" /> Der Standard war bis 1.3.0 `nominatim`, und die Compose-Dateien haben ihn nicht weitergereicht. |
| `MAP_TILE_PROVIDER` | _(keiner)_ | `photoprism` | Der Kartenhintergrund hinter den Fotomarkierungen. Du kannst ihn danach in den Seiteneinstellungen ändern, ohne Neustart. |
| `GEOCODE_LANGUAGE` | _(keiner)_ | _(leer)_ | <Since version="1.5.0" /> Die Sprache, in der Online-Kartenanbieter Orte benennen: ein Code wie `de` oder `pt-BR`, oder bei Nominatim eine Liste in der Reihenfolge der Vorliebe wie `de,en`. Leer fragt wie bisher nach dem Standard des Anbieters. Mapbox und ExifTool ignorieren sie. Du kannst sie danach in den Seiteneinstellungen ändern, als **Sprache der Ortsnamen**. Siehe [Ortsnamen in deiner Sprache](../user-guide/places.md#place-names-in-your-language). |

## Entfernte Variablen {#removed-variables}

<Since version="1.4.0" /> `DEFAULT_FAVORITE_MIN_RATING` gibt es als Variable nicht mehr. Bis 1.3.0 hat sie die Bewertung festgelegt, die ein Foto für Benutzer, die danach angelegt wurden, braucht, um als Favorit zu zählen (Standard `4`). Sie ist jetzt immer `4`, und ein Wert, den du setzt, wird ignoriert. Benutzer, die es schon gibt, behalten ihren eigenen Wert, den sie unter Einstellungen bei **Sterne für einen Favoriten** ändern (siehe [Einstellungen](../user-guide/settings/index.md)). Wenn deine `.env` sie setzt, kannst du die Zeile entfernen. Ein anderer Wert als `4` hat auch dazu geführt, dass die Modelle mit den Datenbankmigrationen nicht übereinstimmten. Das passiert nicht mehr.

## Variablen für das Admin-Konto {#admin-account-variables}

`userName`, `userPass` und `adminEmail` sind **keine** Seiteneinstellungen. Sie sind weiterhin aktive Umgebungsvariablen, in `docker-compose.yml` mit `ADMIN_USERNAME`, `ADMIN_PASSWORD` und `ADMIN_EMAIL` verbunden:

```bash
# Username for the Administrator login.
userName=admin
# Password for the administrative user you set above.
userPass=admin
# Email for the administrative user.
adminEmail=admin@example.com
```

Wann immer `userName` und `userPass` beide gesetzt sind, führt der Entrypoint bei **jedem** Start des Containers `createadmin` aus. Alle Images machen das auf dieselbe Weise, auch das Einzel-Container-Image:

- Beim ersten Start legt es den Superuser an. Der Benutzername wird in Kleinbuchstaben umgewandelt, und `adminEmail` wird für das Konto benutzt. Eine leere `adminEmail` legt das Konto ohne Adresse an. Du kannst später in der Oberfläche eine hinzufügen.
- Bei jedem späteren Start wird das Passwort des vorhandenen Benutzers mit `userPass` überschrieben. `userPass` gesetzt zu lassen setzt das Admin-Passwort deshalb bei jedem Neustart zurück: Ein Passwort, das du in der Oberfläche geändert hast, übersteht kein `docker compose restart`. Das ist dasselbe Verhalten, das unter [So änderst du das Admin-Passwort, wenn du dich nicht anmelden kannst](../user-guide/managing-users.md#change-admin-password) beschrieben ist. <Since version="1.8.0" /> Wenn mehrere Konten diesen Namen in verschiedener Groß- und Kleinschreibung haben, wird das Passwort des Superusers gesetzt.
- `adminEmail` wird nur angewendet, wenn das Konto zum ersten Mal angelegt wird. Bei späteren Starts ignoriert `createadmin` sie (und sagt das im Protokoll, wenn sie abweicht), die Adresse, die du in der Oberfläche gesetzt hast, bleibt also.

Um zu verhindern, dass das Passwort zurückgesetzt wird, leere `userPass` (oder `userName`): Der Entrypoint überspringt dann `createadmin`.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Nach neuen Versionen suchen](#update-check): Die Prüfung fragte direkt bei GitHub nach und sendete keine Kennung.

**Bis 1.6.0**

- [Demo-Modus](#demo-mode): Der Demo-Modus hat nur Passwortänderungen ignoriert.

**Bis 1.4.0**

- [Hängende Jobs](#stuck-jobs): Ein Job, an dem ein Worker noch arbeitete, konnte als fehlgeschlagen markiert werden und stand auch dann noch als fehlgeschlagen da, nachdem er geklappt hatte.

**Bis 1.3.0**

- [Hängende Jobs](#stuck-jobs): Jeder Job wurde 24 Stunden nach seinem Start als fehlgeschlagen markiert.
- [Variablen für das Admin-Konto](#admin-account-variables): Das Einzel-Container-Image hat `adminEmail` bei jedem Start in das Konto geschrieben und die Adresse gelöscht, wenn `adminEmail` leer war.
- [Variablen für das Admin-Konto](#admin-account-variables): Mit nur gesetztem `userName` ist jeder Start mit „Admin password cannot be empty“ (Das Admin-Passwort darf nicht leer sein) abgebrochen.

**Vor 1.2.0**

- [Demo-Modus](#demo-mode): Jeder Wert außer genau `False`, auch `false`, `0` oder ein leerer Wert, hat den Demo-Modus eingeschaltet.
