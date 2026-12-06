---
title: "Installation mit einem einzigen Container"
description: "Einfache Installation mit einem einzigen Container und interner oder externer Datenbank"
sidebar_position: 10
---

:::info Für Administratoren
Diese Seite handelt von Docker. Wenn du LibrePhotos auf deinem eigenen Windows-PC oder Mac nutzen willst, installiere stattdessen [LibrePhotos für Windows](windows-standalone.md) oder [LibrePhotos für Mac](macos.md).
:::

## Überblick {#overview}

Bei der Installation mit einem einzigen Container liefert ein einziger gemeinsamer Container sowohl die LibrePhotos-API als auch das Frontend aus. Du hast die Wahl zwischen einer internen Datenbank (SQLite) und einem externen PostgreSQL.

## 🐋 Option 1: Alles in einem (SQLite-Datenbank) {#-option-1-all-in-one-sqlite-database}

**Am besten für: einfache Heimserver, schnelles Ausprobieren, alle, die zum ersten Mal installieren**

### Schnellstart {#quick-start}

1. **Lege Ordner für die Daten an**
   ```bash
   mkdir -p /home/yourusername/librephotos/{db,protected_media,logs}
   ```

2. **Starte LibrePhotos**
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

3. **Aufrufen**: [http://localhost:3000](http://localhost:3000)


**Hinweise:**
- **Geheimer Schlüssel**: Optional. Gibst du keinen an, wird einer erzeugt und in `/protected_media/secret.key` gespeichert (bis 1.3.0 in `/logs/secret.key`; eine neuere Version verschiebt ihn beim ersten Start). Lösche diese Datei nicht (siehe [Interne Dateien](../user-guide/internal-files.md)). Willst du einen eigenen angeben, übergib `-e SECRET_KEY=...`
- **Datenbank**: Die SQLite-Datei wird automatisch im Ordner `/db` angelegt. <Since version="1.4.0" /> Bevor ein Update sie migriert, kopiert der Container sie nach `/db/backups` und behält die neuesten drei (siehe [Automatische Backups](upgrading.md#sqlite-backups)). <Since version="1.7.0" /> LibrePhotos führt außerdem das `ANALYZE` von SQLite selbst aus, beim Start und nach Scans, sobald die Bibliothek genug gewachsen ist. Ohne das konnte „Gesichter scannen“ bei einer großen Bibliothek für jedes gespeicherte Gesicht Sekunden dauern (siehe [Planer-Statistiken von SQLite](../development/contribution/backend/sqlite-planner-statistics.md))
- **Wo `/db` liegt**: auf einer lokalen Festplatte des Rechners, auf dem der Container läuft, und nur dieser eine Container nutzt ihn. SQLite betreibt die Datenbank im Write-Ahead-Log-Modus und liest sie über eine Speicherabbildung. Dafür braucht es Dateisperren und gemeinsamen Speicher. Netzwerkfreigaben (NFS, SMB/CIFS) und manche Bind-Mounts (ein Ordner des Hosts bei Docker Desktop für macOS oder Windows, `/mnt/c` unter WSL) bieten das nicht zuverlässig. Dort, und wenn zwei Container oder zwei Hosts gleichzeitig dasselbe `/db` nutzen, kann die Datenbank beschädigt werden: Im Log steht dann `database disk image is malformed` (das Abbild der Datenbank auf dem Datenträger ist fehlerhaft). Nimm ein benanntes Docker-Volume oder einen lokalen Ordner. Oder nimm PostgreSQL (Option 2), wenn die Daten auf einer Freigabe liegen müssen. Um die Datenbank von Hand zu kopieren, halte zuerst den Container an. Kopiere dann `librephotos.sqlite3` zusammen mit den Dateien `-wal` und `-shm`. Siehe [Eine beschädigte SQLite-Datenbank](upgrading.md#sqlite-malformed)
- **Updates**: <Since version="1.4.0" /> Während der Container die Datenbank aktualisiert, sagt die Seite „LibrePhotos wird aktualisiert“ und öffnet LibrePhotos von selbst, wenn sie fertig ist. Ein fehlgeschlagenes Update bleibt auf einer Seite stehen, die den Grund nennt. Der Container wird dann nicht neu gestartet (siehe [„LibrePhotos wird aktualisiert“](upgrading.md#updating-screen))
- **Anhalten**: <Since version="1.8.0" /> `--stop-timeout 35` gibt dem Container 35 Sekunden zum Anhalten statt der 10 Sekunden, die Docker sonst wartet. So werden laufende Aufgaben fertig oder kommen wieder in die Warteschlange, und die letzten Zeilen landen in den Logs. Die Compose-Dateien stellen dasselbe mit `stop_grace_period` ein
- **Fotos**: Du kannst deinen Fotoordner schreibgeschützt einbinden (`-v /path/to/photos:/data:ro`). Dann kannst du aber keine Fotos hochladen oder löschen, und Metadaten werden nicht mehr in die Dateien zurückgeschrieben. Sonst werden Uploads in einen Ordner `uploads/` innerhalb von `/data` geschrieben. Uploads sind standardmäßig eingeschaltet. Nutzt du `:ro`, übergib deshalb auch `-e ALLOW_UPLOAD=false` (oder schalte in den **Seiteneinstellungen** **Uploads erlauben** aus). Siehe [Warum ist der Scan-Ordner nicht schreibgeschützt eingebunden?](../user-guide/faq.md#why-is-the-scan-directory-not-mounted-read-only)

## 🗄️ Option 2: Externe PostgreSQL-Datenbank {#️-option-2-external-postgresql-database}

**Am besten für: Cloud-Installationen, ein vorhandenes PostgreSQL, produktive Installationen**

### 1. PostgreSQL einrichten {#1-postgresql-setup}

**Vorhandenes PostgreSQL:**

<Since version="1.5.0" /> LibrePhotos braucht PostgreSQL 15 oder neuer (Django 6.1 hat 14 gestrichen). Bis 1.4.0 funktionierte PostgreSQL 14. Aktualisiere einen älteren Server, bevor du LibrePhotos aktualisierst. Die mitgelieferte Compose-Installation nutzt schon 18.

Lege die Datenbank und einen Benutzer an, dem sie gehört. Beim ersten Start führt der Container `manage.py migrate` als dieser Benutzer aus. Er muss also Tabellen anlegen dürfen. Seit PostgreSQL 15 reicht dafür `GRANT ALL PRIVILEGES ON DATABASE` nicht mehr aus. Mach stattdessen den App-Benutzer zum Besitzer der Datenbank:

```sql
CREATE USER librephotos_user WITH PASSWORD 'your_secure_password';
CREATE DATABASE librephotos OWNER librephotos_user;
```

Gibt es die Datenbank schon, führe `ALTER DATABASE librephotos OWNER TO librephotos_user;` aus. Bei einer Datenbank, die von PostgreSQL 14 oder früher übernommen wurde, verbinde dich außerdem mit ihr (`\c librephotos`) und führe `GRANT ALL ON SCHEMA public TO librephotos_user;` aus.

**Neuer PostgreSQL-Container:**

Lege zuerst ein gemeinsames Netzwerk an, damit sich der Datenbank-Container und der LibrePhotos-Container über ihren Namen erreichen. Starte dann PostgreSQL in diesem Netzwerk. Weil die Datenbank über `POSTGRES_USER`/`POSTGRES_DB` angelegt wird, gehört sie `librephotos_user`. Zusätzliche Rechte sind also nicht nötig:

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

PostgreSQL 18 ist die Hauptversion, die die Compose-Installation nutzt. Ab 18 legt das Image seine Daten unter `/var/lib/postgresql` ab, nicht unter `/var/lib/postgresql/data`. Hast du die Datenbank mit einer älteren Fassung dieser Seite gestartet (`postgres:17`, eingebunden unter `/var/lib/postgresql/data`), erstelle diesen Container neu, mit seinem alten Tag und seiner alten Einbindung. Das offizielle Image aktualisiert ein vorhandenes Datenverzeichnis nämlich nicht. Zeigst du `postgres:18` darauf, startet es eine leere Datenbank.

### 2. LibrePhotos-Container {#2-librephotos-container}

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

Setze `DB_HOST` passend zu deiner Datenbank:

- **Benachbarter Container `librephotos-db`**: Behalte `--network librephotos-net` und nutze `-e DB_HOST=librephotos-db` (den Namen des Containers), wie oben gezeigt. `DB_HOST=localhost` funktioniert nicht. Im Container zeigt es auf LibrePhotos selbst zurück, nicht auf die Datenbank.
- **Vorhandener PostgreSQL-Server**: Lass `--network librephotos-net` weg und setze `-e DB_HOST=<hostname or IP of that server>` (statt des Platzhalters setzt du den Hostnamen oder die IP-Adresse dieses Servers). Läuft er auf dem Docker-Host selbst, füge `--add-host=host.docker.internal:host-gateway` hinzu und nutze `-e DB_HOST=host.docker.internal`. Achte darauf, dass PostgreSQL auf allen Schnittstellen lauscht und es einen passenden Eintrag in `pg_hba.conf` gibt.

## Hinter einem Reverse-Proxy {#behind-a-reverse-proxy}

Stellst du diesen Container hinter einen HTTPS-Reverse-Proxy (Traefik, Caddy, einen Load Balancer in der Cloud), füge `-e CSRF_TRUSTED_ORIGINS=https://photos.example.com` hinzu (bei mehreren Ursprüngen durch Kommas getrennt; jeder muss das Schema enthalten und genau zur Adresse im Browser passen). Das Unified-Image startet mit einer leeren Liste vertrauenswürdiger Ursprünge. Ohne diese Angabe lehnt der Django-Admin unter `/api/django-admin/` Anmeldungen mit einem CSRF-Fehler ab. Die Foto-App selbst ist davon nicht betroffen: Sie meldet sich per JWT an, und ihre API-Endpunkte sind von CSRF ausgenommen.

Füge außerdem `-e NUM_PROXIES=1` hinzu. Dann zählen die Begrenzungen für Anmeldungen jeden Client nach der Adresse, die dein Proxy weitergibt, und nicht alle zusammen als den Proxy (siehe [Begrenzungen für Anmeldungen](environment-variables.md#sign-in-rate-limits)).

## Nächste Schritte {#next-steps}

Öffne LibrePhotos in deinem Browser. Es stellt dir drei Fragen: was du tun möchtest, wie du heißt und welches Passwort du willst, und wo der Ordner mit deinen Fotos ist. Das erste Konto ist das des Admins. Mach das deshalb gleich nach der Installation. Uploads, Registrierungen und alles andere findest du in der **Administration**.

Mehr dazu steht in der [Anleitung für die ersten Schritte](../user-guide/first-steps.md).
