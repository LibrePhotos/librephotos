---
title: "Single container deployment"
description: "Simplified single-container deployment with internal or external database"
sidebar_position: 10
---

:::info For administrators
This page is about Docker. To use LibrePhotos on your own computer, install [LibrePhotos for Windows](windows-standalone.md), [for Mac](macos.md) or [for Linux](linux.md) instead.
:::

## Overview {#overview}

Single container deployment serves both the LibrePhotos API and frontend from one unified container. Choose between internal database (SQLite) or external PostgreSQL.

## 🐋 Option 1: All-in-One (SQLite Database) {#-option-1-all-in-one-sqlite-database}

**Best for: Simple home servers, quick testing, first-time users**

### Quick Start {#quick-start}

1. **Create directories for data**
   ```bash
   mkdir -p /home/yourusername/librephotos/{db,protected_media,logs}
   ```

2. **Start LibrePhotos**
   ```bash
   sudo docker run -d \
     --name librephotos \
     --restart unless-stopped \
     --stop-timeout 35 \
     -p 3000:8001 \
     -v /home/yourusername/librephotos/db:/db \
     -v /home/yourusername/librephotos/protected_media:/protected_media \
     -v /home/yourusername/librephotos/logs:/logs \
     -v /path/to/your/photos:/data \
     -e SERVE_FRONTEND=true \
     -e DB_BACKEND=sqlite \
     reallibrephotos/librephotos-unified:latest
   ```

3. **Access**: [http://localhost:3000](http://localhost:3000)


**Notes:**
- **Secret key**: Optional - if not provided, one will be generated and saved to `/protected_media/secret.key` (`/logs/secret.key` in 1.3.0 and older; a newer release moves it on its first start). Do not delete this file (see [Internal files](../user-guide/internal-files.md)). To supply your own, pass `-e SECRET_KEY=...`
- **Database**: SQLite file will be created automatically in the `/db` directory. <Since version="1.4.0" /> Before an update migrates it, the container copies it into `/db/backups` and keeps the newest three (see [Automatic backups](upgrading.md#sqlite-backups)). <Since version="1.7.0" /> LibrePhotos also runs SQLite's `ANALYZE` by itself on start and after scans, once the library has grown enough. Without it, Scan Faces on a large library could take seconds for every face it saved (see [SQLite planner statistics](../development/contribution/backend/sqlite-planner-statistics.md))
- **Where `/db` lives**: on a local disk of the machine that runs the container, used by that one container only. SQLite keeps the database in write-ahead-log mode and reads it through a memory map, which needs file locks and shared memory that network shares (NFS, SMB/CIFS) and some bind mounts (a host folder on Docker Desktop for macOS or Windows, `/mnt/c` under WSL) do not provide reliably. On those, and with two containers or two hosts using the same `/db` at once, the database can end up damaged: the log then shows `database disk image is malformed`. Use a named Docker volume or a local folder, or PostgreSQL (Option 2) when the data has to live on a share. To copy the database by hand, stop the container first and copy `librephotos.sqlite3` together with its `-wal` and `-shm` files. See [A damaged SQLite database](upgrading.md#sqlite-malformed)
- **Updates**: <Since version="1.4.0" /> While the container updates the database, the page says "LibrePhotos is updating" and opens LibrePhotos by itself when it is done; a failed update stays on a page that says why instead of restarting the container (see ["LibrePhotos is updating"](upgrading.md#updating-screen))
- **Stopping**: <Since version="1.8.0" /> `--stop-timeout 35` gives the container 35 seconds to stop instead of Docker's default 10, so running jobs finish or go back into the queue and the last lines reach the logs. The Compose files set the same with `stop_grace_period`
- **Photos**: You can mount your photo directory read-only (`-v /path/to/photos:/data:ro`), but this disables uploading, deleting photos, and writing metadata back to files — uploads are otherwise written to an `uploads/` folder inside `/data`. Uploads are on by default, so if you use `:ro`, also pass `-e ALLOW_UPLOAD=false` (or turn off **Allow uploads** in **Site settings**). See [Why is the scan directory not mounted read-only?](../user-guide/faq.md#why-is-the-scan-directory-not-mounted-read-only)

## 🗄️ Option 2: External PostgreSQL Database {#️-option-2-external-postgresql-database}

**Best for: Cloud deployments, existing PostgreSQL, production setups**

### 1. PostgreSQL Setup {#1-postgresql-setup}

**Existing PostgreSQL:**

<Since version="1.5.0" /> LibrePhotos needs PostgreSQL 15 or newer (Django 6.1 dropped 14). Up to 1.4.0, PostgreSQL 14 worked. Upgrade an older server before you update LibrePhotos; the bundled Compose setup already runs 18.

Create the database and a user that owns it. On first start the container runs `manage.py migrate` as this user, so it must be able to create tables — and since PostgreSQL 15, `GRANT ALL PRIVILEGES ON DATABASE` no longer conveys that. Make the app user the database owner instead:

```sql
CREATE USER librephotos_user WITH PASSWORD 'your_secure_password';
CREATE DATABASE librephotos OWNER librephotos_user;
```

If the database already exists, run `ALTER DATABASE librephotos OWNER TO librephotos_user;`. For a database carried over from PostgreSQL 14 or earlier, also connect to it (`\c librephotos`) and run `GRANT ALL ON SCHEMA public TO librephotos_user;`.

**New PostgreSQL container:**

Create a shared network first so the database and LibrePhotos containers can reach each other by name, then start PostgreSQL on it (creating the database through `POSTGRES_USER`/`POSTGRES_DB` makes `librephotos_user` its owner, so no extra grants are needed):

```bash
sudo docker network create librephotos-net

sudo docker run -d \
  --name librephotos-db \
  --network librephotos-net \
  --restart unless-stopped \
  -e POSTGRES_DB=librephotos \
  -e POSTGRES_USER=librephotos_user \
  -e POSTGRES_PASSWORD=your_secure_password \
  -v /home/yourusername/postgres_data:/var/lib/postgresql \
  postgres:18
```

PostgreSQL 18 is the major the Compose setup runs. From 18 on, the image keeps its data under `/var/lib/postgresql`, not `/var/lib/postgresql/data`. If you started the database with an older version of this page (`postgres:17`, mounted at `/var/lib/postgresql/data`), recreate that container with its old tag and mount: the official image does not upgrade an existing data directory, and pointing `postgres:18` at it starts an empty database.

### 2. LibrePhotos Container {#2-librephotos-container}

```bash
sudo docker run -d \
  --name librephotos \
  --network librephotos-net \
  --restart unless-stopped \
  --stop-timeout 35 \
  -p 3000:8001 \
  -v /home/yourusername/librephotos/protected_media:/protected_media \
  -v /home/yourusername/librephotos/logs:/logs \
  -v /path/to/your/photos:/data \
  -e SERVE_FRONTEND=true \
  -e DB_BACKEND=postgresql \
  -e DB_NAME=librephotos \
  -e DB_USER=librephotos_user \
  -e DB_PASS=your_secure_password \
  -e DB_HOST=librephotos-db \
  -e DB_PORT=5432 \
  reallibrephotos/librephotos-unified:latest
```

Set `DB_HOST` to match your database:

- **Sibling `librephotos-db` container**: keep `--network librephotos-net` and use `-e DB_HOST=librephotos-db` (the container name), as shown above. `DB_HOST=localhost` will not work — inside the container it points back at LibrePhotos itself, not the database.
- **Existing PostgreSQL server**: drop `--network librephotos-net` and set `-e DB_HOST=<hostname or IP of that server>`. If it runs on the Docker host itself, add `--add-host=host.docker.internal:host-gateway` and use `-e DB_HOST=host.docker.internal`, and make sure PostgreSQL listens on all interfaces with a matching `pg_hba.conf` entry.

## Behind a reverse proxy {#behind-a-reverse-proxy}

If you put this container behind an HTTPS reverse proxy (Traefik, Caddy, a cloud load balancer), add `-e CSRF_TRUSTED_ORIGINS=https://photos.example.com` (comma-separated for several origins; each must include the scheme and match the browser-visible address exactly). The unified image starts with an empty trusted-origin list, so without it the Django admin at `/api/django-admin/` rejects logins with a CSRF error. The photo app itself is unaffected — it authenticates with JWT and its API endpoints are CSRF-exempt.

Also add `-e NUM_PROXIES=1`, so the sign-in rate limits count each client by the address your proxy passes on instead of counting everyone as the proxy (see [Sign-in rate limits](sign-in-and-security.md#sign-in-rate-limits)).

## Next Steps {#next-steps}

Open LibrePhotos in your browser. It asks three questions: what you would like to do, your name and a password, and the folder with your photos. The first account is the admin, so do this right after the installation. Uploads, sign-ups and everything else are in the **Admin area**.

For more details, see the [first steps guide](../user-guide/first-steps.md). 