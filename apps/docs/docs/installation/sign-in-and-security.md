---
title: "Sign-in and security"
description: "Environment variables for sign-in limits and sessions, cookies, the secret key, trusted origins and the servers LibrePhotos may contact."
---

:::info For administrators
The Windows and Mac programs work without any of these settings. This page is for people who run LibrePhotos with Docker or change how it starts.
:::

Where a variable has a `.env` key, set that key with the Compose setup. Otherwise pass the variable to the container directly. [Environment variables](environment-variables.md) explains both.

## Sign-in rate limits {#sign-in-rate-limits}

Signing in, refreshing a token, setting a new password from a reset link and signing up are rate limited per client. A client that goes over a limit gets `429 Too Many Requests` with a `Retry-After` header until its counter runs out. Sign-in counts per client address and username together, so people who share an address (a household behind one router) only use up each other's attempts at the same account, and someone guessing passwords for one account does not lock the others out. An admin adding users in the user editor is not limited. Wrong passwords in Basic auth requests (`curl -u`) come out of the same per-address-and-username budget as sign-in; requests with the right password are not counted. <Since version="1.8.0" /> So do failed sign-ins to the Django admin (`/api/django-admin/`).

| Variable | Default | What it limits |
| --- | --- | --- |
| `AUTH_THROTTLE_RATE` | `10/minute` | Sign-in (`/api/auth/token/obtain/`), failed sign-ins to the Django admin and wrong passwords in Basic auth requests, together, per address and username; setting the new password from a reset link; sign-up and first-time setup. |
| `TOKEN_REFRESH_THROTTLE_RATE` | `60/minute` | `/api/auth/token/refresh/`, per address. Every open tab and the mobile app refresh their token every few minutes, and a refused refresh signs the web app out, so keep this well above the number of devices behind one address. |
| `CURRENT_PASSWORD_THROTTLE_RATE` | `10/hour` | <Since version="1.8.0" /> Wrong current passwords when you change your own password or email address (Settings > Profile, `PATCH /api/user/<id>/`, and the Django admin's **Change password**), per sign-in, whatever address they come from. Each sign-in of the account (a browser, the mobile app, a script's token) has its own budget, so a copied token that uses its budget up does not keep the owner's other sign-ins from changing the password. Only wrong ones are counted, and sign-ins are not. Once a budget is spent, the change is refused in that sign-in, also with the right password, until the hour moves on. |
| `CURRENT_PASSWORD_ACCOUNT_THROTTLE_RATE` | `30/hour` | <Since version="1.8.0" /> The same wrong current passwords, counted for the whole account across all its sign-ins: the cap for several copied tokens at once. |
| `PASSWORD_RESET_THROTTLE_RATE` | `5/hour` | Requesting a password-reset email, per address. |
| `PUBLIC_GALLERY_THROTTLE_RATE` | `300/minute` | <Since version="1.5.0" /> The [public gallery](../user-guide/public-links.md#public-gallery)'s answers, per signed-in user and, for visitors who are not signed in, per address. A visitor scrolling the timeline asks for one page of photos per day on screen. |
| `NUM_PROXIES` | `1` (Compose, Kubernetes); `0` ([unified image](unified-deployment.md), [Windows standalone](windows-standalone.md)) | How many reverse proxies in front of the backend append the client address to `X-Forwarded-For`. See below. |

<Since version="1.8.0" /> The Compose files pass these on from `.env` as `authThrottleRate`, `tokenRefreshThrottleRate`, `currentPasswordThrottleRate`, `currentPasswordAccountThrottleRate` and `publicGalleryThrottleRate`.

A rate is a number, a slash and `second`, `minute`, `hour` or `day` (only the first letter counts, so `10/m` works too).

The backend counts per client address, which it takes from the `X-Forwarded-For` header: the entry the proxy closest to it added, `NUM_PROXIES` entries from the end. Entries before that were written by the client and are ignored, so a client cannot pick its own address. Set it to match your setup:

- **Bundled Compose setup**: `1`, the default. The proxy container appends the client address.
- **Your own reverse proxy (Traefik, Caddy, nginx, a load balancer) in front of the bundled proxy**: `2`, as long as your proxy also appends to `X-Forwarded-For` (they all do by default). The Kubernetes manifests set `2` for the ingress controller in front of the proxy container.
- **Unified image or Windows standalone reached directly**: `0`, their default. The address of the connection is used and the header is ignored.
- **Unified image behind your own reverse proxy**: `1`.

With a value that is too low, every client shows up with your proxy's address and shares its counters, so the limits are reached sooner; sign-in still counts each username separately. With a value that is too high, clients can choose the address they are counted under and get around the limits.

The counters are kept in the memory of each backend process. With `WEB_CONCURRENCY` above 1, each process counts on its own, so a client gets up to that many times the rate before every process refuses it, and a restart of the backend starts every counter again.

<Since version="1.8.0" /> Password checks are counted when they start, not when they fail: sign-ins to the Django admin, Basic auth requests and current-password checks each take one attempt from the budget first, and a check whose password was right gives it back. Sign-in at `/api/auth/token/obtain/` counts every attempt, right or wrong, as before. So guesses sent all at once cannot run more checks than the budget allows. These budgets run from the first counted attempt for the length of the rate's window (a minute for `10/minute`), then start again. A script that sends more Basic auth requests at the same moment than the budget allows gets `429` for the extra ones, even with the right password. With `WEB_CONCURRENCY` set to N, each of the N backend processes has its own counters, so the real limit is N times the rate.

## Sign-in sessions {#sign-in-sessions}

How long a sign-in lasts. Every sign-in uses an access token that expires after 5 minutes and is renewed in the background with a refresh token; when the refresh token expires, the user has to sign in again.

| Variable | Default | What it does |
| --- | --- | --- |
| `REFRESH_TOKEN_DAYS` | `7` | Days the refresh token of a normal sign-in lasts. In the browser such a sign-in also ends when the browser is closed. |
| `REMEMBER_ME_DAYS` | `30` | Days a sign-in with **Remember me** ticked lasts, closing the browser included. `0` removes the checkbox from the login page. <Since version="1.9.0" /> The checkbox is ticked when the page opens. |

Single sign-on always signs in like a normal sign-in. A sign-in does not get longer by being used: after `REMEMBER_ME_DAYS` the user signs in again. Logging out ends a remembered sign-in on that browser at once.

## Secure auth cookies {#secure-auth-cookies}

| Variable | Default | What it does |
| --- | --- | --- |
| `AUTH_COOKIE_SECURE` | `0` | Gives the sign-in cookies (`jwt`, and `access`/`refresh` after an SSO login) the `Secure` flag, so the browser sends them over HTTPS only. |

<Since version="1.4.0" /> The backend already marks the cookies `Secure` when a request reaches it over HTTPS. Behind the bundled proxy it never does: the proxy talks plain HTTP to the backend and forwards its own scheme, which is `http` when your reverse proxy in front of it terminates TLS, and the backend does not trust a forwarded scheme anyway (Django's `SECURE_PROXY_SSL_HEADER` is not set). So:

- **Reached only over HTTPS** (a domain behind Traefik, Caddy, nginx or a tunnel): set `AUTH_COOKIE_SECURE=1` on the backend container.
- **Reached over plain HTTP**, also only sometimes (`http://192.168.1.10` on the LAN): leave it off. Browsers refuse a `Secure` cookie over plain HTTP; signing in still works, but photos and videos stop loading.

The other flags are fixed: see [Cookie flags](../user-guide/api-authentication.md#cookie-flags).

## Single sign-on in the mobile app {#mobile-sso-redirects}

<Since version="1.9.0" />

| Variable | Default | What it does |
| --- | --- | --- |
| `MOBILE_SSO_REDIRECTS` | `librephotos://` | Comma-separated app addresses the server may send the mobile app's [single sign-on](../user-guide/settings/single-sign-on.md#mobile-app) back to. An entry with only a scheme (`librephotos://`) allows every address of that scheme; one with a host (`exp://192.168.1.20:8081`) allows only that host and port. Web addresses (`http`, `https`) are never allowed. Empty turns single sign-on in the app off. The desktop app needs no entry: see `DESKTOP_SSO_LOOPBACK`. |
| `DESKTOP_SSO_LOOPBACK` | `true` | <Since version="1.9.0" /> Lets the [desktop app](../user-guide/settings/single-sign-on.md#desktop-app)'s single sign-on come back to `http://127.0.0.1:<port>/sso` on the user's own computer. `false` turns single sign-on in the desktop app off; signing in with a password still works. |

## Trusted origins for the Django admin {#trusted-origins-for-the-django-admin}

`CSRF_TRUSTED_ORIGINS` (`csrfTrustedOrigins` in `.env`) lists the addresses the Django admin at `/api/django-admin/` accepts logins from. Set it to the URL your users browse to, including the scheme, for example `https://photos.example.com`. Several origins are separated by commas:

```bash
csrfTrustedOrigins=https://photos.example.com,https://photos.internal.lan
```

Each entry must match the address in the browser exactly, scheme and port included. The photo app itself authenticates with JWT and is not affected by this setting.

<Since version="1.8.0" /> The backend image serves the Django admin's styles and scripts itself, under `/api/static/`, so the admin looks right in the Compose and Kubernetes setups without extra proxy rules.

## Secret key {#secret-key}

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `SECRET_KEY` | `shhhhKey` | _(generated)_ | The Django secret key that signs sessions and tokens. Set it and LibrePhotos uses it. Leave it unset and the backend generates one and keeps it in `secret.key` in `protected_media` (in the logs directory in 1.3.0 and older; a newer release moves it on its first start, see [Internal files](../user-guide/internal-files.md)). Changing the key signs every user out, and the secrets kept encrypted in the database (the Nextcloud app password, the email server password) read as empty until they are entered again or the old key is back (outgoing email stays off, and Nextcloud browsing and scans say the app password has to be entered again without contacting Nextcloud); the log names each one once. |

## Which Nextcloud servers may be contacted {#which-nextcloud-servers-may-be-contacted}

With the Nextcloud integration switched on, every user enters their own Nextcloud server address, and it is the backend that connects to it. So that this cannot be used to make the backend reach things only it can reach, LibrePhotos looks up the address before each connection and before saving it, and refuses it if the host name resolves to any of these:

- loopback addresses (`localhost`, `127.0.0.1`, `::1`), which would be the backend's own services
- link-local addresses (`169.254.0.0/16`, `fe80::/10`), which include the metadata endpoint of cloud providers
- unspecified, multicast and reserved addresses

Redirects from the Nextcloud server are checked the same way. Only `http://` and `https://` addresses are accepted.

Addresses on a private network - your LAN (`192.168.x.x`, `10.x.x.x`), a Docker network such as `http://nextcloud` in the same Compose project, a Tailscale address (`100.64.0.0/10`) or an IPv6 unique local address - are allowed, because that is where most self-hosted Nextcloud instances live.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `NEXTCLOUD_ALLOW_PRIVATE_ADDRESSES` | `nextcloudAllowPrivateAddresses` | `true` | Set it to `false` if users on your instance should only be able to connect to Nextcloud servers on the public internet, for example when you host LibrePhotos for people you do not know and do not want them to reach anything on your local network. |
| `NEXTCLOUD_CA_BUNDLE` | `nextcloudCaBundle` | _(empty)_ | <Since version="1.4.0" /> Path, inside the container, of a PEM file with the certificates to check Nextcloud servers against, for a Nextcloud with a self-signed certificate or one from your own certificate authority. Empty means the public certificate authorities. With a path set, only the certificates in the file are trusted for Nextcloud, and a missing or unreadable file stops browsing and scanning with a message naming this variable. Certificate checking cannot be switched off. See [Nextcloud with a self-signed certificate](../user-guide/library.md#nextcloud-with-a-self-signed-certificate). |

A Nextcloud on the same machine as LibrePhotos cannot be reached as `localhost`; use its Docker service name, or `host.docker.internal` for one running directly on the host.

## Internal service address {#internal-service-address}

The backend talks to its helper services (thumbnails, metadata, faces, tags, captions, OCR, search) over HTTP inside the container. They have no authentication, so they listen on `127.0.0.1` only and cannot be reached from outside the container.

| Variable | Default | What it does |
| --- | --- | --- |
| `SERVICE_HOST` | `127.0.0.1` | Address the helper services listen on. The backend always calls them on `127.0.0.1`, so there is rarely a reason to change it; anything else exposes unauthenticated services to whatever can reach that address. |

<Since version="1.4.0" /> Each helper service has its own port. In Docker nothing else runs in the container, so they never need to move. On the [Windows standalone](windows-standalone.md) build and other installs without Docker, another program on the PC may already use one of them; the service then cannot start, the log and the **Services** list in the Admin area name the program holding the port, and one of these variables moves the service to a free port. Set it for the whole backend (every process reads it), not for one service alone.

| Variable | Default | Service |
| --- | --- | --- |
| `SIDECAR_PORT_IMAGE_SIMILARITY` | `8002` | Similar photos and the second step of semantic search |
| `SIDECAR_PORT_THUMBNAIL` | `8003` | Thumbnails of RAW files |
| `SIDECAR_PORT_FACE_RECOGNITION` | `8005` | Face detection and recognition |
| `SIDECAR_PORT_IMAGE_CAPTIONING` | `8007` | Captions |
| `SIDECAR_PORT_EXIF` | `8010` | Reading and writing metadata (ExifTool) |
| `SIDECAR_PORT_TAGS` | `8011` | Tags and search embeddings (OpenCLIP) |
| `SIDECAR_PORT_OCR` | `8012` | Text recognition |
| `SIDECAR_PORT_NATURE` | `8013` | <Since version="1.9.0" /> Animals and plants (nature pack, BioCLIP 2) |

A value that is not a port number between 1 and 65535 stops the backend with a message naming the variable. <Since version="1.7.0" /> The extra face services listen on `SIDECAR_PORT_FACE_RECOGNITION` plus 100, 200, ... up to 700 (see [Faces in parallel](cpu-and-memory.md#faces-in-parallel)); a port of another service among them stops the backend with a message naming both.

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Sign-in rate limits](#sign-in-rate-limits): The Compose files did not pass the rates on from `.env`, and only the defaults applied there.
- [Trusted origins for the Django admin](#trusted-origins-for-the-django-admin): Only the [unified image](unified-deployment.md) served the styles of the admin; in the other setups it showed up without them.

**Up to 1.4.0**

- [Sign-in sessions](#sign-in-sessions): There was no **Remember me**: every browser sign-in ended when the browser was closed or after `REFRESH_TOKEN_DAYS`.

**Up to 1.3.0**

- [Sign-in rate limits](#sign-in-rate-limits): Only the password-reset request was rate limited.
- [Secure auth cookies](#secure-auth-cookies): The auth cookies were never `Secure`.

**Before 1.2.0**

- [Trusted origins for the Django admin](#trusted-origins-for-the-django-admin): The whole value counted as a single origin, so a comma-separated list only worked with the [unified image](unified-deployment.md).
- [Internal service address](#internal-service-address): The helper services listened on `0.0.0.0`.
