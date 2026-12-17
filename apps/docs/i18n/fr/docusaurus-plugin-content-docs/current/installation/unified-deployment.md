---
title: "Déploiement en conteneur unique"
description: "Déploiement simplifié en un seul conteneur, avec une base de données interne ou externe"
sidebar_position: 10
---

:::info Pour les administrateurs
Cette page parle de Docker. Pour utiliser LibrePhotos sur votre propre ordinateur, installez plutôt [LibrePhotos pour Windows](windows-standalone.md), [pour Mac](macos.md) ou [pour Linux](linux.md).
:::

## Vue d’ensemble {#overview}

Le déploiement en conteneur unique sert l’API et l’interface de LibrePhotos depuis un seul conteneur. Choisissez entre une base de données interne (SQLite) ou un PostgreSQL externe.

## 🐋 Option 1 : tout-en-un (base de données SQLite) {#-option-1-all-in-one-sqlite-database}

**Idéal pour : les serveurs domestiques simples, les essais rapides, les débutants**

### Démarrage rapide {#quick-start}

1. **Créez les dossiers pour les données**
   ```bash
   mkdir -p /home/yourusername/librephotos/{db,protected_media,logs}
   ```

2. **Démarrez LibrePhotos**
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

3. **Accédez-y** : [http://localhost:3000](http://localhost:3000)


**Remarques :**
- **Clé secrète** : facultative. Si vous n’en donnez pas, une clé est générée et enregistrée dans `/protected_media/secret.key` (`/logs/secret.key` en 1.3.0 et avant ; une version plus récente la déplace à son premier démarrage). Ne supprimez pas ce fichier (voir [Fichiers internes](../user-guide/internal-files.md)). Pour fournir la vôtre, ajoutez `-e SECRET_KEY=...`
- **Base de données** : le fichier SQLite est créé automatiquement dans le dossier `/db`. <Since version="1.4.0" /> Avant qu’une mise à jour ne le migre, le conteneur le copie dans `/db/backups` et garde les trois plus récentes copies (voir [Sauvegardes automatiques](upgrading.md#sqlite-backups)). <Since version="1.7.0" /> LibrePhotos exécute aussi lui-même l’`ANALYZE` de SQLite au démarrage et après les analyses, une fois que la bibliothèque a assez grandi. Sans cela, Rechercher les visages sur une grande bibliothèque pouvait prendre des secondes pour chaque visage enregistré (voir [Statistiques du planificateur SQLite](../development/contribution/backend/sqlite-planner-statistics.md))
- **Où se trouve `/db`** : sur un disque local de la machine qui exécute le conteneur, utilisé uniquement par ce conteneur. SQLite garde la base en mode journal d’écriture anticipée (write-ahead log) et la lit par projection en mémoire, ce qui demande des verrous de fichiers et de la mémoire partagée que les partages réseau (NFS, SMB/CIFS) et certains montages (un dossier de l’hôte sur Docker Desktop pour macOS ou Windows, `/mnt/c` sous WSL) ne fournissent pas de façon fiable. Sur ceux-ci, et quand deux conteneurs ou deux hôtes utilisent le même `/db` en même temps, la base peut être endommagée : le journal affiche alors `database disk image is malformed`. Utilisez un volume Docker nommé ou un dossier local, ou PostgreSQL (option 2) quand les données doivent se trouver sur un partage. Pour copier la base à la main, arrêtez d’abord le conteneur et copiez `librephotos.sqlite3` avec ses fichiers `-wal` et `-shm`. Voir [Une base de données SQLite endommagée](upgrading.md#sqlite-malformed)
- **Mises à jour** : <Since version="1.4.0" /> Pendant que le conteneur met la base à jour, la page affiche « LibrePhotos est en cours de mise à jour » et ouvre LibrePhotos toute seule à la fin ; une mise à jour qui échoue reste sur une page qui en donne la raison, au lieu de redémarrer le conteneur (voir [« LibrePhotos est en cours de mise à jour »](upgrading.md#updating-screen))
- **Arrêt** : <Since version="1.8.0" /> `--stop-timeout 35` laisse au conteneur 35 secondes pour s’arrêter au lieu des 10 par défaut de Docker, de sorte que les tâches en cours se terminent ou retournent dans la file et que les dernières lignes arrivent dans les journaux. Les fichiers Compose règlent la même chose avec `stop_grace_period`
- **Photos** : vous pouvez monter votre dossier de photos en lecture seule (`-v /path/to/photos:/data:ro`), mais cela désactive l’import, la suppression de photos et l’écriture des métadonnées dans les fichiers ; sinon, les imports sont écrits dans un dossier `uploads/` à l’intérieur de `/data`. Les imports sont activés par défaut : si vous utilisez `:ro`, ajoutez aussi `-e ALLOW_UPLOAD=false` (ou désactivez **Autoriser les importations** dans les **Paramètres du site**). Voir [Pourquoi le dossier d’analyse n’est-il pas monté en lecture seule ?](../user-guide/faq.md#why-is-the-scan-directory-not-mounted-read-only)

## 🗄️ Option 2 : base de données PostgreSQL externe {#️-option-2-external-postgresql-database}

**Idéal pour : les déploiements dans le cloud, un PostgreSQL existant, la production**

### 1. Configuration de PostgreSQL {#1-postgresql-setup}

**PostgreSQL existant :**

<Since version="1.5.0" /> LibrePhotos a besoin de PostgreSQL 15 ou plus récent (Django 6.1 a abandonné la 14). Jusqu’à la 1.4.0, PostgreSQL 14 fonctionnait. Mettez à niveau un serveur plus ancien avant de mettre LibrePhotos à jour ; la configuration Compose fournie utilise déjà la 18.

Créez la base de données et un utilisateur qui en est propriétaire. Au premier démarrage, le conteneur exécute `manage.py migrate` avec cet utilisateur, qui doit donc pouvoir créer des tables, et depuis PostgreSQL 15, `GRANT ALL PRIVILEGES ON DATABASE` ne donne plus ce droit. Faites plutôt de l’utilisateur de l’application le propriétaire de la base :

```sql
CREATE USER librephotos_user WITH PASSWORD 'your_secure_password';
CREATE DATABASE librephotos OWNER librephotos_user;
```

Si la base existe déjà, exécutez `ALTER DATABASE librephotos OWNER TO librephotos_user;`. Pour une base reprise de PostgreSQL 14 ou plus ancien, connectez-vous aussi à elle (`\c librephotos`) et exécutez `GRANT ALL ON SCHEMA public TO librephotos_user;`.

**Nouveau conteneur PostgreSQL :**

Créez d’abord un réseau partagé pour que les conteneurs de la base et de LibrePhotos se joignent par leur nom, puis démarrez PostgreSQL dessus (créer la base avec `POSTGRES_USER`/`POSTGRES_DB` fait de `librephotos_user` son propriétaire, donc aucun droit supplémentaire n’est nécessaire) :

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

PostgreSQL 18 est la version majeure qu’utilise la configuration Compose. À partir de la 18, l’image garde ses données sous `/var/lib/postgresql`, et non sous `/var/lib/postgresql/data`. Si vous avez démarré la base avec une ancienne version de cette page (`postgres:17`, monté sur `/var/lib/postgresql/data`), recréez ce conteneur avec son ancienne étiquette et son ancien montage : l’image officielle ne met pas à niveau un répertoire de données existant, et y pointer `postgres:18` démarre une base vide.

### 2. Conteneur LibrePhotos {#2-librephotos-container}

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

Réglez `DB_HOST` selon votre base de données :

- **Conteneur voisin `librephotos-db`** : gardez `--network librephotos-net` et utilisez `-e DB_HOST=librephotos-db` (le nom du conteneur), comme ci-dessus. `DB_HOST=localhost` ne fonctionnera pas : à l’intérieur du conteneur, il pointe vers LibrePhotos lui-même, pas vers la base.
- **Serveur PostgreSQL existant** : retirez `--network librephotos-net` et réglez `-e DB_HOST=<hostname or IP of that server>`. S’il tourne sur l’hôte Docker lui-même, ajoutez `--add-host=host.docker.internal:host-gateway` et utilisez `-e DB_HOST=host.docker.internal`, et vérifiez que PostgreSQL écoute sur toutes les interfaces avec une entrée correspondante dans `pg_hba.conf`.

## Derrière un reverse proxy {#behind-a-reverse-proxy}

Si vous placez ce conteneur derrière un reverse proxy HTTPS (Traefik, Caddy, un répartiteur de charge cloud), ajoutez `-e CSRF_TRUSTED_ORIGINS=https://photos.example.com` (séparées par des virgules pour plusieurs origines ; chacune doit inclure le schéma et correspondre exactement à l’adresse vue par le navigateur). L’image unifiée démarre avec une liste d’origines de confiance vide : sans cela, l’administration Django sur `/api/django-admin/` refuse les connexions avec une erreur CSRF. L’application de photos elle-même n’est pas touchée : elle s’authentifie avec JWT et ses points d’accès API sont exemptés de CSRF.

Ajoutez aussi `-e NUM_PROXIES=1`, pour que les limites de connexion comptent chaque client d’après l’adresse que votre proxy transmet, et non tout le monde comme s’il était le proxy (voir [Limites de connexion](sign-in-and-security.md#sign-in-rate-limits)).

## Étapes suivantes {#next-steps}

Ouvrez LibrePhotos dans votre navigateur. Il pose trois questions : ce que vous voulez faire, votre nom et un mot de passe, et le dossier de vos photos. Le premier compte est l’administrateur : faites cela dès l’installation. Les importations, les inscriptions et tout le reste se trouvent dans **Administration**.

Pour plus de détails, consultez le [guide des premiers pas](../user-guide/first-steps.md).
