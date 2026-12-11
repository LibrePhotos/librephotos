---
id: api-authentication
title: API-Authentifizierung
sidebar_label: API-Authentifizierung
description: Wie du dich bei der LibrePhotos-API authentifizierst (JWT und Basic Auth)
sidebar_position: 24
---

LibrePhotos sichert die meisten API-Endpunkte ab und verlangt standardmäßig eine Authentifizierung. Wenn du beim Aufruf von API-Endpunkten die Antworten 401 Unauthorized oder 403 Forbidden siehst, musst du dich wahrscheinlich mit einer der unten genannten Methoden authentifizieren.

### Authentifizierungsmethoden {#authentication-methods}

- JWT (empfohlen): Hole dir über `/api/auth/token/obtain/` ein kurzlebiges Zugriffstoken und sende es als Bearer-Token. Die Endpunkte zum Holen und Erneuern setzen außerdem ein `HttpOnly`-Cookie `jwt`, das der Browser wiederverwenden kann (siehe [Cookie-Flags](#cookie-flags)).
- Basic Authentication: Für einfache Skripte oder lokale Tests kannst du HTTP Basic Auth verwenden. Verwende Basic Auth nicht in nicht vertrauenswürdigen Netzwerken.

Die Session-Authentifizierung ist für API-Endpunkte nicht eingeschaltet. Das Frontend verwendet im Hintergrund JWT, keine Django-Sitzungen.

### Ein JWT-Zugriffstoken holen {#obtain-a-jwt-access-token}

Fordere mit deinem LibrePhotos-Benutzernamen und Passwort ein Zugriffstoken an:

```bash
curl -X POST "http://<backend>/api/auth/token/obtain/" \
  -H 'Content-Type: application/json' \
  -d '{"username":"myuser","password":"mypassword"}'
```

Du bekommst eine JSON-Antwort mit den Tokens `access` und `refresh`. Die Antwort setzt außerdem ein Cookie `jwt` mit dem Zugriffstoken für die Verwendung im Browser.

Beispielantwort:

```json
{
  "refresh": "<refresh_token>",
  "access": "<access_token>"
}
```

Erneuere das Zugriffstoken, wenn es abläuft, mit:

```bash
curl -X POST "http://<backend>/api/auth/token/refresh/" \
  -H 'Content-Type: application/json' \
  -d '{"refresh":"<refresh_token>"}'
```

Zugriffstokens sind kurzlebig und laufen nach 5 Minuten ab. Refresh-Tokens sind standardmäßig 7 Tage gültig. Das Erneuern liefert nur ein neues `access`-Token, verwende also dasselbe `refresh`-Token weiter, bis es abläuft. Ein lang laufendes Skript sollte mindestens alle 5 Minuten erneuern oder einfach einmal `/api/auth/token/refresh/` aufrufen, wenn ein Aufruf 401 zurückgibt. Die Lebensdauer des Zugriffstokens ist fest. Die Lebensdauer des Refresh-Tokens kann mit der Umgebungsvariable `REFRESH_TOKEN_DAYS` im Backend-Container geändert werden.

<Since version="1.5.0" /> Füge der Anfrage `"remember_me": true` hinzu, um stattdessen ein Refresh-Token zu bekommen, das `REMEMBER_ME_DAYS` lang gilt (standardmäßig 30), wie es das Kontrollkästchen **Angemeldet bleiben** auf der Anmeldeseite tut. Seine Tokens tragen einen Claim `remember_until` mit dem Ablauf des Refresh-Tokens, die Antworten beim Holen und Erneuern geben dem Cookie `jwt` ein passendes `Max-Age`, und die Web-App tut dasselbe für ihre Cookies `access` und `refresh`. Bei `REMEMBER_ME_DAYS=0` wird das Flag ignoriert. Siehe [Anmeldesitzungen](../installation/environment-variables.md#sign-in-sessions).

<Since version="1.9.0" /> Eine App, die ihr Refresh-Token behält, etwa die Desktop-App, darf ihre Anmeldung erneuern, statt wieder nach dem Passwort zu fragen. Sie fügt der Anfrage zum Anmelden `"renewable": true` hinzu (oder der an `/api/auth/sso/mobile/token/`); nur eine solche Anmeldung kann rotieren. Dann fügt sie einer Anfrage zum Erneuern `"rotate": true` hinzu: Die Antwort enthält zusätzlich ein neues `refresh`-Token, das so lange gilt wie eine neue Anmeldung derselben Art (`REFRESH_TOKEN_DAYS`, oder `REMEMBER_ME_DAYS` für eine gemerkte), und das gesendete Token kommt auf die Sperrliste. Behalte das neue und verwirf das alte. Bei jeder anderen Anmeldung wird `rotate` ignoriert, und die Antwort enthält nur ein `access`-Token. Eine rotierte Anmeldung behält ihre `sign_in_id` und ihre Anmeldezeit, eine Passwortänderung beendet sie weiterhin, und das Abmelden mit irgendeinem ihrer Tokens beendet die ganze Anmeldung, auch ein Token, dessen Antwort nie ankam.

Der Server führt für jede erneuerbare Anmeldung eine Zeile, um ein Token zu bemerken, das nach seiner Rotation noch einmal benutzt wird. Geht die Antwort auf eine Rotation verloren, sende dasselbe Token innerhalb einer Minute nach dieser Rotation noch einmal: Der Server antwortet wieder mit demselben neuen Refresh-Token und einem frischen Zugriffstoken. Wiederholungen verlängern die Minute nicht. Jede andere Verwendung eines wegrotierten Tokens, beim Rotieren oder beim einfachen Erneuern, beendet die ganze Anmeldung, weil jemand anderes eine Kopie haben könnte; die App muss sich neu anmelden. Lass also jeweils nur eine Anfrage rotieren und speichere das neue Token zusammen mit dem Zugriffstoken. Die Desktop-App rotiert, wenn weniger als ein Drittel der Gültigkeit des Refresh-Tokens übrig ist, ein Client, der mindestens alle zwei Tage benutzt wird (bei den standardmäßigen 7 Tagen), muss sich also nie neu anmelden.

### Benutzernamen ignorieren die Groß- und Kleinschreibung {#usernames-ignore-case}

Jede Art der Anmeldung findet ein Konto unabhängig von der Schreibweise des Benutzernamens: der Token-Endpunkt, Basic Auth und die Django-Administration. Das Konto mit dem genauen Namen wird zuerst versucht, dann jedes andere Konto dieses Namens, das mit Kleinbuchstaben vor dem ältesten, bis das Passwort passt (`AnyCaseUsernameBackend`). Zwei Namen sind gleich, wenn sie nach der Unicode-NFKC-Normalisierung und der Umwandlung in Kleinbuchstaben gleich sind, also sind `Jürgen` und `JÜRGEN` auch ein Name, sowohl in PostgreSQL als auch in SQLite. Fehlgeschlagene Versuche mit verschiedenen Schreibweisen eines Namens zählen für dieselbe Begrenzung.

<Since version="1.8.0" /> `POST /api/user/` (Registrierung, Ersteinrichtung und ein Admin, der einen Benutzer hinzufügt) und ein neuer `username` in `PATCH /api/manage/user/<id>/` speichern den Namen in Kleinbuchstaben, der `username` in der Antwort kann sich also von dem unterscheiden, den du gesendet hast. Ein Name, den ein anderes Konto in beliebiger Schreibweise hat, antwortet mit 400 und dem Fehler bei `username`. Sendest du den aktuellen Namen eines Benutzers unverändert zurück, bleibt er, wie er ist. Bis 1.7.0 verglichen Registrierung und Umbenennung den genauen Namen und speicherten ihn, wie er gesendet wurde.

<Since version="1.8.0" /> `POST /api/user/` braucht nur `password` und `first_name`. Ohne `username` macht der Server einen aus dem Namen (`username_for` in `api/accounts/usernames.py`, unter derselben Sperre wie jede Registrierung) und sendet ihn in der Antwort zurück, sodass `{"first_name": "Heinz", "last_name": "Müller", "password": "..."}` mit `"username": "heinz"` antwortet. `email` und `last_name` dürfen weggelassen werden. Bis 1.7.0 waren alle fünf Pflicht.

<Since version="1.8.0" /> Das Feld `username` einer Anmeldung nimmt auch den vollen Namen eines Kontos (`first_name` und `last_name`, ein Leerzeichen dazwischen, beliebige Schreibweise), wenn kein Benutzername passt. Haben zwei aktive Konten diesen Namen, meldet sich das an, dessen Passwort gesendet wurde. Haben beide es, oder haben mehr als zwei Konten den Namen, meldet sich niemand an. Fehlgeschlagene Versuche werden pro Client-Adresse und dem zuerst getippten Namen begrenzt (`sign_in_identity` in `api/accounts/usernames.py`), sodass sich `heinz` und `Heinz Müller` eine Begrenzung teilen, egal ob es so ein Konto gibt. Bei Basic Auth zählt auch eine erfolgreiche Anmeldung mit einem Namen, den zwei Konten teilen, als Versuch.

<Since version="1.8.0" /> `GET /api/firsttimesetup/` sagt auch, was dort läuft: `installation` ist `windows_installed`, `windows_zip`, `macos` oder `server` (Docker und Quellcode).

<Since version="1.8.0" /> Die Endpunkte unter `/api/own-computer/` gehören zu den Windows- und Mac-Apps und ihrer Verwendung [ohne Passwort](../development/contribution/backend/without-password.md). Sie sind für die Anmeldeseite auf dem Computer gedacht, auf dem LibrePhotos läuft, nicht für Skripte: Ein Konto ohne Passwort hat keinen API-Zugriff außer über das Fenster, das das Programm geöffnet hat. Docker antwortet mit `409 not_supported`.

Code, der ein Konto anlegt oder umbenennt, ruft in seiner Transaktion `hold_signups()` auf, dann `is_taken()` und `new_username()` aus `api/accounts/usernames.py`. Das Modell ist `verification/auth/UsernameCase.tla`.

### Ein Refresh-Token widerrufen (Abmelden) {#revoke-a-refresh-token-logout}

Um ein Refresh-Token ungültig zu machen, beim Abmelden oder um eines zu widerrufen, von dem du denkst, dass es durchgesickert ist, setze es auf die Sperrliste:

```bash
curl -X POST "http://<backend>/api/auth/token/blacklist/" \
  -H 'Content-Type: application/json' \
  -d '{"refresh":"<refresh_token>"}'
```

Ein `Authorization`-Header ist nicht nötig: Das Refresh-Token selbst ist die Zugangsberechtigung. Bei Erfolg bekommst du HTTP 200 mit einem leeren JSON-Body. Die Sperrliste hindert das Refresh-Token daran, neue Zugriffstokens auszustellen, aber jedes Zugriffstoken, das es schon ausgestellt hat, bleibt gültig, bis es abläuft (standardmäßig 5 Minuten), das Widerrufen wirkt also nicht sofort. Das ist derselbe Endpunkt, den das Web-Frontend aufruft, wenn du dich abmeldest.

Die Antwort löscht außerdem die Cookies `jwt`, `access` und `refresh`, egal was die Sperrliste antwortet: Ein Refresh-Token, das schon auf der Sperrliste steht (401), abgelaufen ist oder im Body fehlt (400), meldet den Browser trotzdem ab. Die Web-App ruft den Endpunkt bei jeder Abmeldung auf, weil das Cookie `jwt` `HttpOnly` ist und nur der Server es löschen kann. Das Löschen des Cookies widerruft nicht das Zugriffstoken darin: Eine Kopie, die vor der Abmeldung gemacht wurde, funktioniert weiter, bis sie abläuft.

<Since version="1.4.0" /> Bis 1.3.0 setzte der Endpunkt das Token nur auf die Sperrliste, und das Web löschte die Cookies selbst.

<Since version="1.8.0" /> Eine Sitzung endet, wenn sich das Passwort des Kontos ändert. Jedes Refresh-Token trägt einen Claim `password_fingerprint`, einen Hash des gespeicherten Passwort-Hashs mit Schlüssel, und jedes Zugriffstoken, das daraus ausgestellt wird, übernimmt den Claim. `/api/auth/token/refresh/` antwortet mit 401, wenn der Claim nicht mehr zum Konto passt, und ebenso jede Anfrage, die mit so einem Zugriffstoken authentifiziert ist (`Authorization: Bearer` oder das Cookie `jwt`), mit dem Code `password_changed`. Ein Token von vor der Änderung oder aus einer Anmeldung mit dem alten Passwort, die noch lief, als sich das Passwort änderte, funktioniert also sofort nicht mehr, egal auf welche Weise sich das Passwort geändert hat (auch mit `manage.py changepassword`). Außerdem setzen `/api/auth/password/reset/confirm/`, ein `PATCH` von `/api/user/<id>/` mit einem neuen `password`, `/api/manage/user/<id>/` für jemand anderen sowie `manage.py createuser --update` und `createadmin --update` die Refresh-Tokens des Kontos auf die Sperrliste. Das Passwort zu senden, das das Konto schon hat, ändert nichts. Ein Refresh-Token eines Kontos, das gelöscht wurde, antwortet ebenfalls mit 401.

<Since version="1.8.0" /> Um dein eigenes Passwort oder deine eigene E-Mail-Adresse mit `PATCH /api/user/<id>/` zu ändern, sende dein aktuelles Passwort als `current_password`. Ohne es ist die Antwort 400 mit dem Code `current_password_required`, und mit einem falschen 400 mit `current_password_incorrect`. Falsche aktuelle Passwörter haben ein eigenes Kontingent pro Anmeldung, egal von welcher Adresse sie kommen (`CURRENT_PASSWORD_THROTTLE_RATE`, 10 pro Stunde), und ein großzügigeres für das ganze Konto (`CURRENT_PASSWORD_ACCOUNT_THROTTLE_RATE`, 30 pro Stunde). Eine Anmeldung ist die Sitzung, aus der ein Token kommt: Die Tokens, die eine Anmeldung und ihre Erneuerungen ausgeben, tragen denselben Claim `sign_in_id`. Ist ein Kontingent aufgebraucht, ist die Antwort 429, auch auf das richtige Passwort, bis das Zeitfenster weiterrückt. Die anderen Anmeldungen des Kontos können die Änderung weiter vornehmen, bis auch das Kontingent des Kontos verbraucht ist. Nur falsche werden gezählt. Sie zählen nicht zur Begrenzung der Anmeldeversuche, und Anmeldeversuche zählen nicht zu ihrer. Das Feld `has_password` von `/api/user/<id>/` sagt, ob das Konto ein eigenes Passwort hat. Ein Konto ohne eigenes Passwort (eines, das sich immer nur über SSO angemeldet hat) hat nichts, womit es bestätigen kann, es darf sein Passwort oder seine E-Mail-Adresse also nur innerhalb von 10 Minuten nach der Anmeldung ändern. Später ist die Antwort 403 mit dem Code `reauthentication_required`, und eine erneute Anmeldung behebt das. Ändert sich das Passwort zwischen der Prüfung und dem Speichern (ein Link zum Zurücksetzen, der im selben Moment benutzt wird), wird die Änderung mit 409 und dem Code `password_changed` abgelehnt. Ein Admin, der die Angaben eines anderen Benutzers ändert, braucht es nicht, und `/api/manage/user/<id>/` lehnt Änderungen an deinem eigenen Passwort oder deiner eigenen E-Mail-Adresse ab (Code `use_profile`). Die Antwort auf die Änderung deines eigenen Passworts setzt neue Cookies `jwt`, `access` und `refresh`, die die Web-App übernimmt, sodass der Browser, der die Änderung gemacht hat, angemeldet bleibt. Die neue Sitzung endet, wenn die alte geendet hätte, „Angemeldet bleiben“ eingeschlossen. Ein Client, der keine Cookies liest, meldet sich mit dem neuen Passwort neu an, wie es die Handy-App tut. Django berechnet den Hash eines Passworts bei der nächsten Anmeldung neu, wenn ein Django-Update den Aufwand fürs Hashen erhöht. Auch das beendet einmal die anderen Sitzungen des Kontos.

<Since version="1.8.0" /> Tokens, die vor 1.8.0 ausgestellt wurden, tragen keinen Fingerprint: Sie werden akzeptiert, und eine Passwortänderung beendet sie nur über die Sperrliste. Diese Ausnahme entfällt in der ersten Version, die `REMEMBER_ME_DAYS` (standardmäßig 30) oder mehr Tage nach 1.8.0 erstellt wird, wenn das letzte dieser Tokens abgelaufen ist.

### APIs mit dem JWT-Zugriffstoken aufrufen {#call-apis-using-the-jwt-access-token}

Füge das Token in den Header `Authorization` ein:

```bash
curl -H 'Authorization: Bearer <access_token>' \
  "http://<backend>/api/photos/"
```

In einem Browser wird das Cookie `jwt`, das die Endpunkte zum Holen und Erneuern setzen, automatisch gesendet. So authentifizieren sich die Anfragen von `<img>` und `<video>` für Medien. Bei den normalen JSON-Endpunkten fügt das Frontend einen Header `Authorization: Bearer` hinzu, genau wie ein Skript es täte, und diese Endpunkte ignorieren das Cookie. Einige Endpunkte akzeptieren auch das Cookie, siehe [Endpunkte, die auch das Cookie `jwt` akzeptieren](#endpoints-that-also-accept-the-jwt-cookie) weiter unten.

### Endpunkte, die auch das Cookie `jwt` akzeptieren {#endpoints-that-also-accept-the-jwt-cookie}

Diese Endpunkte akzeptieren einen Header `Authorization: Bearer <access_token>` wie jeder andere Endpunkt und greifen auf das Cookie `jwt` zurück, wenn es keinen Bearer-Header gibt. Werden beide gesendet, gewinnt der Header:

- Mediendateien: `GET /media/photos/<image_hash>` (Originale), dazu die Pfade für Vorschaubilder, quadratische Vorschaubilder, Gesichtsausschnitte, Avatare und eingebettete Medien (`/media/thumbnails_big/...`, `/media/square_thumbnails/...`, `/media/faces/...`, `/media/avatars/...`, `/media/embedded_media/...`) und erzeugte Archive unter `/media/zip/<name>`. Basic Auth (`curl -u user:pass`) funktioniert hier auch.
- Hochladen in Teilen: `POST /api/upload/` und `POST /api/upload/complete/`.

Medien, die zu einem aktiven öffentlichen oder geteilten Album gehören, und Fotos, die öffentlich gemacht wurden, werden ohne jede Zugangsberechtigung ausgeliefert. Ein abgelaufenes oder sonst unbrauchbares Cookie zählt dort als keine Zugangsberechtigung: Öffentliche Medien werden weiter ausgeliefert, und alles andere antwortet mit 403 und einem Header `X-Media-Error: authentication`, der sagt, dass du dich erneut anmelden sollst. Ein ungültiger Bearer-*Header* antwortet mit 401, wie bei jedem anderen Endpunkt.

:::note
Versionen vor 1.2.0 lesen bei den Medien-Endpunkten nur das Cookie und ignorieren dort den Header. Das Cookie funktioniert in jeder Version.
:::

Aus einem Skript holst du dir das Cookie beim Holen des Tokens und spielst es wieder ab:

```bash
curl -c cookies.txt -X POST "http://<backend>/api/auth/token/obtain/" \
  -H 'Content-Type: application/json' \
  -d '{"username":"myuser","password":"mypassword"}'

curl -b cookies.txt "http://<backend>/media/photos/<image_hash>" -o photo.jpg
```

oder sende es ausdrücklich mit `-H "Cookie: jwt=<access_token>"`. Das Cookie trägt das kurzlebige Zugriffstoken, erneuere es also auf dieselbe Weise, wie du das Header-Token erneuerst.

### Cookie-Flags {#cookie-flags}

Das Backend setzt diese Cookies:

| Cookie | Gesetzt von | Flags |
| --- | --- | --- |
| `jwt` | `/api/auth/token/obtain/`, `/api/auth/token/refresh/`, die SSO-Anmeldung, die Antwort auf eine Änderung deines eigenen Passworts | `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` (siehe unten) |
| `access`, `refresh` | die SSO-Anmeldung und die Antwort auf eine Änderung deines eigenen Passworts (`renew_session`). Die Web-App setzt sie nach einer Anmeldung mit Passwort und nach einer Erneuerung selbst | `SameSite=Lax`, `Path=/`, `Secure` (siehe unten). Nicht `HttpOnly`, weil die Web-App sie liest, um sie als Bearer-Tokens zu senden |

Die Cookies sind Sitzungs-Cookies, die der Browser beim Schließen verwirft. Eine Ausnahme ist eine Anmeldung mit `remember_me`: Dann bekommen sie ein `Max-Age`, das mit dem Refresh-Token endet. `HttpOnly` hält das Cookie `jwt` von Skripten auf der Seite fern. Nur der Server liest es. `SameSite=Lax` sendet die Cookies trotzdem bei Navigationen auf oberster Ebene und bei Anfragen von `<img>` und `<video>` von derselben Site, was alles ist, was die Medien-Endpunkte brauchen, und hält sie aus Anfragen heraus, die andere Seiten auslösen. Ports zählen nicht, eine Web-App auf `localhost:3000` und ein Backend auf `localhost:8001` sind also dieselbe Site.

Die Cookies sind `Secure` (werden nur über HTTPS gesendet), wenn die Anfrage das Backend über HTTPS erreicht hat oder wenn `AUTH_COOKIE_SECURE` an ist. Hinter dem mitgelieferten Proxy sieht das Backend immer einfaches HTTP, auch wenn dein eigener Proxy davor TLS beendet: Es vertraut einem weitergeleiteten Schema nicht (Djangos `SECURE_PROXY_SSL_HEADER` ist nicht gesetzt). Wenn deine Benutzer LibrePhotos nur über HTTPS erreichen, setze `AUTH_COOKIE_SECURE=1`, siehe [Sichere Cookies für die Anmeldung](../installation/environment-variables.md#secure-auth-cookies). Lass es aus, wenn die Installation auch über einfaches HTTP erreicht wird, zum Beispiel im LAN: Browser lehnen dort ein `Secure`-Cookie ab, und Medien würden nicht mehr laden.

<Since version="1.4.0" /> Bis 1.3.0 hatten die Cookies keine Flags `HttpOnly`, `SameSite` oder `Secure`.

### APIs mit Basic Auth aufrufen (optional) {#call-apis-using-basic-auth-optional}

```bash
curl -u myuser:mypassword "http://<backend>/api/photos/"
```

Basic Auth funktioniert bei den normalen DRF-Endpunkten und bei den Medien-Endpunkten, aber nicht beim Hochladen in Teilen.

Jede Basic-Auth-Anfrage ist eine Passwortprüfung, falsche Passwörter zählen also gegen dieselbe Begrenzung wie die Anmeldung (`AUTH_THROTTLE_RATE`, pro Adresse und Benutzername, siehe [Limits für die Anmeldung](../installation/environment-variables.md#sign-in-rate-limits)). Ist sie aufgebraucht, antworten Anfragen mit diesem Benutzernamen von dieser Adresse mit 429 Too Many Requests und einem Header `Retry-After`, auch mit dem richtigen Passwort, bis das Zeitfenster weiterrückt. Anfragen mit dem richtigen Passwort werden nicht gezählt, ein Skript kann seine Zugangsdaten also bei jeder Anfrage senden.

<Since version="1.4.0" /> Bis 1.3.0 waren falsche Basic-Auth-Passwörter nicht begrenzt.

### Hilfreiche Endpunkte {#helpful-endpoints}

Diese Routen sind nur registriert, wenn das Backend mit `DEBUG=1` läuft (Entwicklungs-Builds). Die normale docker-compose-Installation läuft mit `DEBUG=0`, wo sie alle 404 zurückgeben:

- API-Hilfe: `http://<backend>/api/help`: strukturiertes JSON mit Anweisungen zur Authentifizierung und Beispielen für `curl`-Befehle.
- Schema: `http://<backend>/api/schema`
- Swagger UI: `http://<backend>/api/swagger`
- Redoc: `http://<backend>/api/redoc`

Aus demselben Grund fehlt in einer Produktivinstallation der zusätzliche Hinweis `auth`, den Entwicklungs-Builds an den Body eines 401/403-Fehlers hängen, ein 401 in der Produktion verweist dich also nicht auf `/api/help`.

Ohne Entwicklungs-Build lies das OpenAPI-Schema aus dem Repository: [`apps/backend/openapi.json`](https://github.com/LibrePhotos/librephotos/blob/dev/apps/backend/openapi.json) wird aus dem Code erzeugt und von der CI aktuell gehalten (auf dem Zweig `dev`, und jede Version seit 1.4.0 hat es auch). Lade es in einen beliebigen OpenAPI-Viewer, zum Beispiel den Swagger Editor.

### Fehlerantworten {#error-responses}

Jeder API-Fehler (ein Status von 400 oder höher) hat denselben JSON-Body:

```json
{
  "errors": [{ "field": "new_password", "message": "This password is too short.", "code": "weak_password" }]
}
```

- `field` nennt das Anfragefeld, das schuld ist, oder ist `non_field_errors` oder `detail`, wenn der Fehler die Anfrage als Ganzes betrifft.
- `message` ist für Menschen gedacht und kann sich zwischen Versionen ändern. Vergleiche sie nicht im Code.
- `code` ist für Programme gedacht. Die meisten Fehler tragen die allgemeinen Codes von DRF (`invalid`, `not_found`, `permission_denied`, `not_authenticated`, `parse_error`, `throttled`). Die, auf die ein Client reagieren soll, haben eigene:

| Code                  | Status | Endpunkt                                                    | Bedeutung                                                                                                                                     |
| --------------------- | ------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `invalid_cursor`      | 400    | `/api/sync/*`                                               | Der `cursor` kann nicht dekodiert werden.                                                                                                             |
| `cursor_expired`      | 410    | `/api/sync/*`                                               | <Since version="1.8.0" /> Der Cursor wurde vor mehr als 90 Tagen ausgestellt, älter als das Löschprotokoll (bis 1.7.0: seine letzte Zeile wurde damals geändert). Rufe noch einmal ohne ihn ab. |
| `weak_password`       | 400    | `/api/auth/password/reset/confirm/`                         | Die Passwortprüfungen haben das neue Passwort abgelehnt. Der Link gilt weiter.                                                                   |
| `invalid_reset_link`  | 400    | `/api/auth/password/reset/confirm/`                         | Der Link wurde schon benutzt, ist abgelaufen oder wurde verstümmelt.                                                                                          |
| `not_this_computer`   | 403    | `POST /api/own-computer/*` | <Since version="1.8.0" /> Die Anfrage kam nicht direkt von dem Computer, auf dem LibrePhotos läuft. |
| `key_refused`         | 403    | `POST /api/own-computer/enter/` | <Since version="1.8.0" /> Der Schlüssel des Fensters wurde schon benutzt, ist zu alt, oder es braucht inzwischen ein Passwort. |
| `password_first`      | 409    | `POST /api/own-computer/devices/`, Endpunkte, die einen Benutzer anlegen | <Since version="1.8.0" /> Das erste Konto hat noch kein Passwort. Es braucht eins, bevor jemand anderes hereinkommt. |
| `model_downloading`   | 503    | `/api/photosedit/generateim2txt/`                           | Das Modell für Bildbeschreibungen wird heruntergeladen. Versuche es nach den `Retry-After`-Sekunden noch einmal.                                                            |
| `email_send_failed`   | 502    | `/api/email-config/test/`                                   | Der Mailserver hat die Test-E-Mail abgelehnt. `message` ist seine eigene Antwort.                                                                        |
| `job_start_failed`    | 500    | Job-Endpunkte (`/api/scanphotos/`, `/api/trainfaces/`, ...) | Der Hintergrundjob konnte nicht in die Warteschlange gestellt werden.                                                                                                     |
| `job_already_running` | 409    | Job-Endpunkte (`/api/scanphotos/`, `/api/trainfaces/`, ...) | Ein Job dieser Art ist für dich schon in der Warteschlange oder läuft, oder, bei einem Job über den ganzen Server, für irgendjemanden. Oder ein Scan von dir wird abgelehnt, während ein Verschieben oder Umbenennen deiner Fotos läuft, und umgekehrt. Der Eintrag trägt auch die `job_id` dieses Jobs: Folge ihr, statt einen weiteren zu starten. |
| `selection_changed`   | 409    | `DELETE /api/photosedit/delete/`                            | <Since version="1.8.0" /> Mit `select_all` und `expected_count` trifft die Abfrage (nur Fotos, die bei oder vor `trashed_before` in den Papierkorb kamen, dem `snapshot_at` der Papierkorb-Liste aus `GET /api/days/?in_trashcan=true`) eine andere Zahl von Fotos als `expected_count`. Nichts wurde gelöscht. Der Eintrag trägt die aktuellen `count` und `snapshot_at` als Zeichenketten. Sende sie als `expected_count` und `trashed_before`, um diese zu löschen. |
| `queue_busy`          | 409    | Job-Endpunkte | Ein Job über den ganzen Server, den jemand anderes gestartet hat und den du nicht öffnen kannst, läuft. Der Eintrag trägt keine `job_id`: Starte deinen noch einmal, wenn er fertig ist. |

Entwicklungs-Builds hängen an ein 401 oder 403 einen zusätzlichen Eintrag mit dem `field` `auth` (Code `authentication_help`) an. Lies den ersten Eintrag. Anfragen nach Mediendateien (`/media/...`) sind die Ausnahme: Sie antworten ohne Body, wie oben beschrieben.

<Since version="1.4.0" /> Bis 1.3.0 stellte ein zweiter Start eines Jobs, der noch in der Warteschlange war, ihn noch einmal in die Warteschlange, statt mit `job_already_running` zu antworten, und die Erkennung von Duplikaten und Stapeln (`/api/duplicates/detect`, `/api/stacks/detect/`) antwortete ohne `job_id`. Viele Endpunkte meldeten Fehler als `{"error": "..."}` oder `{"status": false, "message": "..."}`, Einträge hatten keinen `code`, und drei Fehlschläge (ein Training der Gesichter, das nicht in die Warteschlange gestellt werden konnte, der Download des Modells für Bildbeschreibungen und eine abgelehnte Test-E-Mail) antworteten mit 200.

### Fehlersuche bei 401/403 {#troubleshooting-401403}

- Achte darauf, dass du `Authorization: Bearer <access_token>` mitsendest oder Basic Auth verwendest.
- Prüfe, dass das Zugriffstoken aktuell ist, und erneuere es bei Bedarf.
- Ein 403 von `/media/...` mit einem Header `X-Media-Error: authentication` heißt, die Anfrage hatte keine brauchbare Zugangsberechtigung: Sende ein aktuelles Bearer-Token oder Cookie `jwt` (siehe [Endpunkte, die auch das Cookie `jwt` akzeptieren](#endpoints-that-also-accept-the-jwt-cookie)). Ein 404 dort heißt, du bist angemeldet, darfst aber dieses Foto nicht sehen. <Since version="1.8.0" /> Ein 404 mit `X-Media-Error: drive_not_connected` heißt, dass die Festplatte mit der Datei nicht angeschlossen ist: Versuche es noch einmal, wenn sie es ist. Bei `X-Media-Error: another_drive` ist stattdessen eine andere Festplatte da.
- Wenn du bei einem getrennten Frontend über Ursprungsgrenzen hinweg testest, achte darauf, dass CORS und Zugangsdaten richtig eingerichtet sind und Cookies erlaubt sind, falls du dich auf das Cookie `jwt` verlässt.
