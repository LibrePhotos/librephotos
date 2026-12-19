---
title: "Environment variables"
description: "The environment variables LibrePhotos reads, with their `.env` keys for Docker Compose: database, folders, logging, email, updates and the admin account."
sidebar_position: 14
---

:::info For administrators
The Windows and Mac programs work without any of these settings. This page is for people who run LibrePhotos with Docker or change how it starts.
:::

This page is the reference for the environment variables LibrePhotos reads and what each one does. The bundled `.env` file names most of them in lowerCamelCase (the `.env` key); with the Compose setup you set the `.env` key, and the variable is the name the backend container receives. Where a variable has no `.env` key, pass it to the container directly, as the examples below show.

Some have a page of their own:

- [GPU acceleration](gpu.md): the graphics card, and which device the models run on.
- [CPU and memory](cpu-and-memory.md): background workers, threads and limits.
- [Features, videos and thumbnails](features-videos-thumbnails.md): turning parts of LibrePhotos off, video conversions, thumbnail sizes and your own words for things.
- [Sign-in and security](sign-in-and-security.md): sign-in limits, cookies, the secret key, trusted origins and Nextcloud servers.

## PostgreSQL v18+ Volume Mount Change {#postgresql-v18-volume-mount-change}

The bundled Compose files run `pgautoupgrade/pgautoupgrade:18-alpine`, PostgreSQL 18. Releases up to 1.3.0 used the `latest` tag, which moves to a new PostgreSQL major as soon as one comes out, so any `docker compose pull` could upgrade your database. The major is now pinned, and moving to the next one is a LibrePhotos release with its own upgrade note. Back up the database directory (`${data}/db`, or `${data}/dbcursor` with `docker-compose.unified.yml`) before such an upgrade.

:::warning Breaking Change
With Postgres v18+, mounting a volume to `/var/lib/postgresql/data` can fail in Docker/Kubernetes due to an upstream change that enforces a new data directory (`/var/lib/postgresql/MAJOR/docker`) and adds a symlink from `/var/lib/postgresql/data` to `/var/lib/postgresql`.

**Action required:** Mount your volume to `/var/lib/postgresql` instead of `/var/lib/postgresql/data`. `pgautoupgrade` will detect any existing data there and migrate it to the new structure.
:::

## Stuck jobs {#stuck-jobs}

<Since version="1.4.0" /> Once an hour, LibrePhotos marks a job failed when it has made no progress for a day, so a job whose worker was killed (out of memory, a restart) does not keep the queue busy forever. The day counts from the job's last progress, not from its start: a first scan of a large library on slow hardware can take several days and is left alone as long as it keeps importing photos.

<Since version="1.5.0" /> A job that a running worker is still busy with is never marked failed, however long it goes without progress. Some jobs report none during one long step, such as **Find similar faces** while it groups the faces of a large library.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `STUCK_JOB_HOURS` | `stuckJobHours` | `24` | Hours without progress after which a job that no worker is busy with counts as stuck. |

## Checking for new releases {#update-check}

<Since version="1.5.0" /> Once a day, and right after the first start, the backend asks which LibrePhotos release is the newest and tells admins when it is newer than the one they run: an **Update available** card in the Admin area, a dot next to the version in the sidebar, and on the [Windows app](windows-standalone.md#update-notifications) a tray menu item and one notification. Users who are not admins see nothing.

What is sent: one plain `GET https://stats.librephotos.app/api/releases` request with three values, so the project can count how many servers run LibrePhotos:

- `instance`: a random id your server makes for itself on its first check and keeps in the database. It is not derived from anything about the server.
- `version`: the release your server runs, for example `1.8.0`.
- `install`: `docker`, `windows`, `macos` or `source`.

Nothing else: no login, cookie, user, photo, setting or address of your server. stats.librephotos.app answers with GitHub's release list, stores only a hash of the id with the day, version and install type for 40 days, and publishes the totals on [stats.librephotos.app](https://stats.librephotos.app); see the [privacy policy](/datenschutz). When it cannot be reached, the backend asks `https://api.github.com/repos/LibrePhotos/librephotos/releases` instead, without the three values. Either site sees your server's IP address, as with any request. The answer is kept in the database, so the pages that show it never contact either site. Development builds (`dev`, a source checkout) have no release to compare and never ask.

### Counting this server {#update-check-count}

<Since version="1.8.0" /> To keep the check but not be counted, turn off **Admin area > Site settings > Count this server**. The check then asks GitHub directly, without the three values, and the id is never made. To turn it off for good, set `UPDATE_CHECK_COUNT` below; the switch is then locked off.

Admins can turn the whole check off in **Admin area > Site settings > Check for new releases**. To turn it off for good, for example on a server without internet access, set `UPDATE_CHECK`; that switch is then locked off too.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `UPDATE_CHECK` | `updateCheck` | `true` | `false` sends no request at all and locks **Check for new releases** off. On the Windows app, set it in a small `.cmd` file that starts LibrePhotos, as [Using another port](windows-administrators.md#using-another-port) shows for the service ports. |
| `UPDATE_CHECK_COUNT` | `updateCheckCount` | `true` | <Since version="1.8.0" /> `false` keeps the check but asks GitHub directly, without the id, version and install type, so your server is not counted. It locks **Count this server** off. |

## Error reporting {#error-reporting}

<Since version="1.6.0" /> LibrePhotos keeps the errors of its backend and web app, scrubbed, on your server, and sends nothing until an admin picks a server in **Admin area > Site settings > Error reporting** or sends a report from **Error reports**. [Error reporting](../user-guide/error-reporting.md) explains the choices and lists exactly what a report holds.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `SENTRY_DSN` | `sentryDsn` | empty | The DSN of your own GlitchTip or Sentry project. Set, it makes **My own server** available, and Send once and Send all go there while it is chosen. |
| `ERROR_REPORTING_MAINTAINERS_DSN` | (none) | the maintainers' project | Where **Share with the LibrePhotos maintainers** and Send once go. Set it empty to make sharing with the maintainers unavailable; set it in the backend's environment, not in `.env`. |

## ONNX Runtime telemetry {#onnx-runtime-telemetry}

<Since version="1.6.0" /> The machine learning models run on ONNX Runtime, Microsoft's inference library. Since its version 1.29, its Linux and macOS builds send usage telemetry to Microsoft by default: which models run (names and hashes of the model files), the hardware and execution provider, errors and timings, and a device id that it keeps under `~/.cache/Microsoft/DeveloperTools/`. The events describe the models and the machine, not the photos the models look at. LibrePhotos turns this off: the Docker images set `ORT_DISABLE_TELEMETRY=1`, the backend starts its machine learning services with it unless you set it yourself, and the services also switch off the event logging the Windows build of ONNX Runtime does instead.

LibrePhotos 1.5.0 and 1.5.1 shipped ONNX Runtime 1.31 without this, so their Docker images sent the telemetry. 1.4.0 and older used ONNX Runtime 1.27, which had none on Linux. The device id lived inside the container and is gone once the container is recreated.

| Variable | Default | What it does |
| --- | --- | --- |
| `ORT_DISABLE_TELEMETRY` | `1` | `0` lets ONNX Runtime send its telemetry to Microsoft again. |

## Logging {#logging}

The backend writes its log files into the directory named by `BASE_LOGS`. `librephotos.log` is the one to look at first (`ownphotos.log` in 1.3.0 and older, see [Upgrading](upgrading.md#log-file-renamed)); it is also downloadable from the Admin area (see [Internal files](../user-guide/internal-files.md) and [Library](../user-guide/library.md)).

| Variable | Default | What it does |
| --- | --- | --- |
| `BASE_LOGS` | `/logs/` | Directory the log files are written to. It is created on startup if it is missing; if it cannot be created the backend stops with an error naming the path it tried, rather than starting up with no log at all. With the bundled Compose setup you do not need to set this - the path inside the container is fixed at `/logs`, and the host directory behind it follows `data` from your `.env` (`${data}/logs:/logs`). Set it when you run the backend outside that setup, for example directly on the host. |
| `LOG_LEVEL` | `INFO` | Lowest level that gets written. One of `CRITICAL`, `ERROR`, `WARNING`, `INFO`, `DEBUG`. An unrecognised value falls back to `INFO` and says so in the log. |
| `LOG_LEVELS` | _(empty)_ | Per-logger overrides of `LOG_LEVEL`, as comma-separated `logger=LEVEL` pairs, for example `api.directory_watcher=DEBUG,nextcloud=WARNING`. Logger names are Python module paths, so a package name covers every module in it. A malformed entry is skipped and says so in the log. |
| `LOG_TO_CONSOLE` | `1` | Also send the log to the container's standard output, where `docker logs backend` (or `kubectl logs`) can read it. Set it to `0` to write only the file. Accepted "on" values are the same as for the [feature switches](features-videos-thumbnails.md#turning-features-off). |

`LOG_LEVEL=DEBUG` adds per-photo and per-request detail. That is what you want while reproducing a bug, but on a large library the file grows quickly - put it back afterwards. If you already know which part is misbehaving, `LOG_LEVELS=api.directory_watcher=DEBUG` (the scanner, in this example) keeps the rest of the log at its usual volume.

Keep `LOG_TO_CONSOLE` on if the log directory does not survive a restart. On Kubernetes `/logs` is often an `emptyDir`, and then standard output, kept by a cluster log collector, is the only copy of the log that can outlive the pod.

None of these is in the bundled `.env` file; pass them to the backend container directly:

```yaml
services:
  backend:
    environment:
      - LOG_LEVEL=DEBUG
```

:::warning
In 1.3.0 and older, `secret.key` lives in `BASE_LOGS`, next to the log files. Zipping that whole folder for a bug report hands out your Django secret key, which is what every session and token on your instance is signed with. Attach `ownphotos.log` by itself instead. Deleting `secret.key` is not a fix either: it logs every user out.

Releases after 1.3.0 keep the key in `protected_media` instead and move an existing `BASE_LOGS/secret.key` there on their first start; see [Internal files](../user-guide/internal-files.md).
:::

## Debug mode {#debug-mode}

| Variable | Default | What it does |
| --- | --- | --- |
| `DEBUG` | _(off)_ | Set to exactly `1` to run the development settings (`librephotos.settings.development`), with Django's debug mode on, which shows tracebacks to whoever gets an error, and uvicorn with `--reload`. `true` does not count. <Since version="1.7.0" /> The released images do not include the development tools (Silk under `/api/silk`); the development compose build adds them. The bundled Compose file sets `DEBUG=0`. |

This is for working on LibrePhotos, not for a server other people use.

## Data directory {#data-directory}

| Variable | Default | What it does |
| --- | --- | --- |
| `BASE_DATA` | `/` | The root of the data LibrePhotos keeps: `protected_media/` (thumbnails, converted videos and the machine learning models) and, with SQLite, `db/`. The containers use `/`; the Windows standalone app points it at its data folder. |
| `PHOTOS` | `$BASE_DATA/data` | The top folder a library may be scanned from: scan directories must be inside it. <Since version="1.8.0" /> The Windows, Mac and Linux apps set none: there, folders in your home folder and on every other drive can be chosen (see [Windows](windows-standalone.md#photo-folder), [Mac](macos.md#photo-folder) and [Linux](linux.md#photo-folder)) unless you set it or pass `--photos`. Up to 1.7.0 they used your home folder. |

## Windows and Mac app {#desktop-app}

| Variable | Default | What it does |
| --- | --- | --- |
| `LIBREPHOTOS_LANGUAGE` | _(the computer's language)_ | <Since version="1.8.0" /> The language of the tray menu or menu bar, the notifications, the message boxes and the start-up pages of the [Windows](windows-standalone.md#language) and [Mac](macos.md) apps, and <Since version="1.9.0" /> of the [Linux](linux.md) app: `en`, `de` or `fr`. Any other value gets English. The language of LibrePhotos itself is in **Settings**. |
| `LIBREPHOTOS_OPEN_IN` | _(a window of its own)_ | <Since version="1.8.0" /> `browser` opens the [Windows](windows-standalone.md#app-window) and [Mac](macos.md#app-window) apps in a tab of your web browser instead of a window of their own, like `run --browser-tab`. Any other value gets the window. |

## Telling LibrePhotos its own public address {#telling-librephotos-its-own-public-address}

`FRONTEND_BASE_URL` is the URL your users actually browse to, for example `https://photos.example.com` (no trailing slash). Leave it unset and LibrePhotos falls back to the origin each request appears to have arrived on.

That fallback is wrong behind the bundled proxy, which forwards `/api/` to the backend with the `Host` header rewritten to `backend` — a name that only resolves inside the Docker network. The rewrite is deliberate (it means Django's host validation passes whatever domain you use), but it does mean the backend cannot work out its own public address on its own.

So set this whenever LibrePhotos has to hand a URL to something outside the container:

- **Password-reset emails** — the link in the email. Without it the fallback can produce a link pointing at `http://backend/...`, which no mail recipient can open. The unified and standalone images accept any `Host` header, so there the request's origin is only used when it is listed in `CSRF_TRUSTED_ORIGINS`; otherwise no reset email is sent and the backend log asks for `FRONTEND_BASE_URL`. A link built from a `Host` header the requester chose would hand the reset token to whatever site they named.
- **Single sign-on** — the OAuth `redirect_uri` sent to your identity provider, which the browser has to follow and the provider has to recognise. SSO refuses to start rather than send a broken one, so this is effectively required for [OIDC](../user-guide/settings/single-sign-on.md).

## Outgoing email {#outgoing-email}

The mail server itself is set in the app, under Admin area → Site settings → Email. The variable here only supplies a default. The password-reset rate limit is under [Sign-in rate limits](sign-in-and-security.md#sign-in-rate-limits).

| Variable | Default | What it does |
| --- | --- | --- |
| `DEFAULT_FROM_EMAIL` | `LibrePhotos <no-reply@localhost>` | The sender address for mail when the Email settings have no From address. A From address saved there takes precedence. |

## Database password {#database-password}

`DB_PASS` (`dbPass` in `.env`) is the password of the PostgreSQL user in `DB_USER`. The bundled Compose file, the unified image instructions and the Kubernetes manifests all pass it. If it is missing, the backend still falls back to the old built-in default password so existing installs keep starting, but it now logs a `librephotos.W001` warning on every start (in the `migrate` output). Set `DB_PASS` explicitly to silence it; the fallback may be removed in a future release.

## Database connection {#database-connection}

These describe the PostgreSQL server. The bundled `.env` sets the first three; `DB_PORT` is not in it.

| Variable | `.env` key | Default | What it does |
| --- | --- | --- | --- |
| `DB_HOST` | `dbHost` | `db` | Host name of the PostgreSQL server. The bundled Compose file uses the `db` service. |
| `DB_PORT` | _(none)_ | `5432` | Port of the PostgreSQL server. |
| `DB_NAME` | `dbName` | `db` | Name of the database. |
| `DB_USER` | `dbUser` | `docker` | The user the backend connects as. Its password is `DB_PASS`. |

<Since version="1.7.0" /> The backend turns off PostgreSQL's JIT compiler for its own connections (`-c jit=off`). The queries LibrePhotos runs take milliseconds, and JIT spent up to a second compiling some of them: on a library of 19,000 photos the library counts the web app asks for when it opens took 1.1 s instead of 0.1 s. Other clients of the same PostgreSQL server keep the server's setting. PgBouncer in front of PostgreSQL refuses a startup parameter it does not handle unless `ignore_startup_parameters` lists it; with `options` listed there the backend connects and JIT stays at the server's setting.

## Single-container image {#single-container-image}

The single-container image (see [Unified deployment](unified-deployment.md)) has three variables of its own. The Compose stack sets `DB_BACKEND=postgresql` and leaves the others unset.

| Variable | Default | What it does |
| --- | --- | --- |
| `SERVE_FRONTEND` | _(off)_ | `true` makes the image serve the web app from Django on port 8001, with no proxy in front. Its entrypoint then uses the no-proxy settings. |
| `DB_BACKEND` | `sqlite` | `sqlite` keeps the database in `BASE_DATA/db`; `postgresql` connects with the `DB_*` variables above. The Compose stack always uses PostgreSQL. |
| `DB_BACKUP_KEEP` | `3` | <Since version="1.4.0" /> With SQLite, how many of the database backups made before a migration stay in `BASE_DATA/db/backups`; older ones are deleted. Applies to the [Windows standalone](windows-standalone.md) build too. See [Automatic backups](upgrading.md#sqlite-backups). |

## Demo mode {#demo-mode}

`DEMO_SITE=true` runs LibrePhotos as a public, view-only demo. It is off unless set to `true`, `1`, `yes` or `on`. See [Running a public demo](demo-site.md) for a complete setup.

<Since version="1.7.0" /> The server refuses every change with a 403 (error code `demo_site_read_only`): uploads, scans, edits, deletes, sharing, settings and user admin, for every account, admins included. Only signing in and out still work. The web app shows a **Demo, view only** badge and hides upload, selecting, editing, sharing and delete. The container starts no background workers and of the machine learning services only those in `DEMO_SERVICES`, so it idles low.

| Variable | Default | What it does |
| --- | --- | --- |
| `DEMO_USERNAME` | _(empty)_ | <Since version="1.7.0" /> With `DEMO_SITE`, the account the login page fills in. Create it before you switch demo mode on: nothing can be created afterwards. |
| `DEMO_PASSWORD` | _(empty)_ | <Since version="1.7.0" /> With `DEMO_SITE`, that account's password. The login page shows it, and so does `/api/sitesettings` to anyone, so never reuse a real password. |
| `DEMO_SERVICES` | `image_similarity` | <Since version="1.7.0" /> With `DEMO_SITE`, the services the entrypoint still starts, separated by spaces or commas. The default keeps Similar photos working; add `tags` for search by meaning (about 1 GB more memory). Set it empty to start none. |

## Hosting under a sub-path (subdirectory) {#hosting-under-a-sub-path-subdirectory}

By default LibrePhotos is served from the root of a domain (e.g. `https://photos.example.com/`). If you need to host it under a sub-path instead (e.g. `https://example.com/photos/`), the frontend has to know that base path.

The frontend reads it from the `VITE_PUBLIC_URL` build-time variable. It sets the base path the app's static assets are loaded from and the prefix its API calls are made against, and defaults to `/`. (`PUBLIC_URL` is also read by `vite.config.ts`, but only for the asset paths — set it on its own and the app's API calls still point at the domain root and fail, so use `VITE_PUBLIC_URL`.)

Because it is applied when the frontend is **built**, the prebuilt images are served from `/`. To use a sub-path you need to build the frontend yourself with the variable set, for example:

```bash
# building the frontend directly
VITE_PUBLIC_URL=/photos bun run build
```

:::note
Do not add a trailing slash: use `/photos`, not `/photos/`. The app joins this value directly with `/api` and `/login`, so a trailing slash produces doubled paths such as `/photos//api`. Vite adds the slash it needs for the asset URLs on its own.
:::

The bundled proxy — not the frontend container — is the one published to the host (on `httpPort`, `3000` by default), and its nginx config matches `/api`, `/media` and the other backend paths anchored at the root. So an outer reverse proxy has to strip the sub-path before handing requests on to it, for example:

```nginx
location /photos/ {
  # the trailing slash on proxy_pass strips the /photos/ prefix
  proxy_pass http://127.0.0.1:3000/;
}
```

Alternatively, re-anchor the location blocks in `deploy/docker/proxy/nginx.conf` under the sub-path yourself.

:::warning
Sub-path hosting is not fully working today. `VITE_PUBLIC_URL` re-bases the assets and the API calls, but the client-side router (`apps/frontend/src/App.tsx`) is created without a matching base path, so once the app has loaded its in-browser routes are still matched against root-relative paths and navigation breaks. Fixing this needs a change in the frontend, not just the build variable.
:::

## Changing the container names {#changing-the-container-names}

Container names are set directly in `docker-compose.yml` through the `container_name` keys (`proxy`, `db`, `frontend` and `backend`). Edit those values if you want different names, for example when running more than one LibrePhotos stack on the same host:

```yaml
services:
  backend:
    container_name: myphotos-backend
```

These are the names you pass to `docker exec`, `docker logs` and similar commands.

They are separate from the **service** names — the `proxy:`, `db:`, `frontend:` and `backend:` keys themselves — which the containers use to reach each other over the Compose network. The bundled proxy resolves `frontend` and `backend` by service name, so leave those keys as they are.

:::note
Older guides mention a `make rename` helper that rewrote these names from your `.env` file. It was removed together with `deploy/Makefile`; edit `docker-compose.yml` directly instead.
:::

## Backend host name and proxy user IDs {#backend-host-name-and-proxy-user-ids}

| Variable | Default | What it does |
| --- | --- | --- |
| `BACKEND_HOST` | `backend` | The host name the bundled proxy gives the backend in the `Host` header. Django accepts it in `ALLOWED_HOSTS`, and requests carrying it count as coming from inside the deployment. Change it only together with the `backend` service name, which the proxy resolves. |
| `WEBSERVER_UID` | `101` | The user ID the proxy's nginx runs as inside its container. The media diagnostics use it to explain why a file cannot be served. |
| `WEBSERVER_GID` | `101` | The group ID, as `WEBSERVER_UID`. Set both only if you rebuilt the proxy to run as another user. The Kubernetes config sets `65534`, the user the Pod runs as. |

## Old environment variables {#old-environment-variables}

These are now site settings: setting them here only supplies the default used on the first set-up, after which the value lives in the site settings and any change you make there takes precedence.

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

The same settings have environment variables, which set the first-run default in the same way:

| Variable | `.env` key | Default | What it does on the first set-up |
| --- | --- | --- | --- |
| `SKIP_PATTERNS` | `skipPatterns` | _(empty)_ | The patterns of files and folders to ignore, as in the example above. |
| `ALLOW_UPLOAD` | `allowUpload` | `true` | Whether uploads are allowed. An empty value leaves them allowed. <Since version="1.9.0" /> The Compose files start with uploads on too; up to 1.8.0 they passed `false` when `allowUpload` was not in `.env`. |
| `MAPBOX_API_KEY` | `mapApiKey` | _(empty)_ | The key for the geocoding provider, as in the example above. |
| `MAP_API_PROVIDER` | `mapApiProvider` | `exiftool` | The geocoding provider: `exiftool` (offline, no key needed), `nominatim` (no key needed), `mapbox`, `maptiler`, `tomtom` or `opencage`. It applies only until the setting is first stored, which happens with the first place lookup or a save in Site settings, so changing it on an install that has already geocoded photos does nothing: change **Map provider** in Site settings instead. <Since version="1.4.0" /> The default was `nominatim` up to 1.3.0, and the compose files did not pass it on. |
| `MAP_TILE_PROVIDER` | _(none)_ | `photoprism` | The map background behind the photo pins. You can change it afterwards in Site settings, without a restart. |
| `GEOCODE_LANGUAGE` | _(none)_ | _(empty)_ | <Since version="1.5.0" /> The language online map providers name places in: a code such as `de` or `pt-BR`, or for Nominatim a list in order of preference such as `de,en`. Empty asks for the provider's default, as before. Mapbox and ExifTool ignore it. You can change it afterwards in Site settings, as **Place name language**; see [Place names in your language](../user-guide/places.md#place-names-in-your-language). |

## Removed variables {#removed-variables}

<Since version="1.4.0" /> `DEFAULT_FAVORITE_MIN_RATING` no longer exists as a variable. Up to 1.3.0 it set the rating a photo needs to count as a favourite for users created afterwards (default `4`). It is now always `4`, and a value you set is ignored. Users who already exist keep their own value, which they change under Settings, in **Stars that make a favorite** (see [Settings](../user-guide/settings/index.md)). If your `.env` sets it, you can remove the line. A value other than `4` also made the models disagree with the database migrations; that no longer happens.

## Admin account variables {#admin-account-variables}

`userName`, `userPass` and `adminEmail` are **not** site settings. They are still live environment variables, wired to `ADMIN_USERNAME`, `ADMIN_PASSWORD` and `ADMIN_EMAIL` in `docker-compose.yml`:

```bash
# Username for the Administrator login.
userName=admin
# Password for the administrative user you set above.
userPass=admin
# Email for the administrative user.
adminEmail=admin@example.com
```

Whenever both `userName` and `userPass` are set, the entrypoint runs `createadmin` on **every** container start. All images do this the same way, including the single-container image:

- On the first start it creates the superuser. The username is lower-cased, and `adminEmail` is used for the account. A blank `adminEmail` creates the account without an address; you can add one in the UI later.
- On every later start the existing user's password is overwritten with `userPass`. Leaving `userPass` set therefore resets the admin password on each restart: a password you changed in the UI will not survive a `docker compose restart`. This is the same behaviour described under [How to change the admin password, when you can't log in](../user-guide/managing-users.md#change-admin-password). <Since version="1.8.0" /> If several accounts have that name in different cases, it is the superuser's password that is set.
- `adminEmail` is only applied when the account is first created; on later starts `createadmin` ignores it (and says so in the log when it differs), so the address you set in the UI stays.

To stop the password from being reset, clear `userPass` (or `userName`): the entrypoint then skips `createadmin`.

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Checking for new releases](#update-check): The check asked GitHub directly and sent no id.

**Up to 1.6.0**

- [Demo mode](#demo-mode): Demo mode only ignored password changes.

**Up to 1.4.0**

- [Stuck jobs](#stuck-jobs): A job that a worker was still busy with could be marked failed, and still showed as failed after it succeeded.

**Up to 1.3.0**

- [Stuck jobs](#stuck-jobs): Every job was marked failed 24 hours after it started.
- [Admin account variables](#admin-account-variables): The single-container image wrote `adminEmail` to the account on every start, and cleared the address when `adminEmail` was blank.
- [Admin account variables](#admin-account-variables): With only `userName` set, every start stopped with "Admin password cannot be empty".

**Before 1.2.0**

- [Demo mode](#demo-mode): Any value other than exactly `False`, including `false`, `0` or an empty value, switched demo mode on.
