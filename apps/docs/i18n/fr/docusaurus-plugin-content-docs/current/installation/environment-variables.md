---
title: "Variables d’environnement"
description: "Les variables d’environnement que lit LibrePhotos, avec leurs clés `.env` pour Docker Compose : base de données, dossiers, journalisation, e-mail, mises à jour et compte administrateur."
sidebar_position: 14
---

:::info Pour les administrateurs
Les programmes Windows et Mac fonctionnent sans aucun de ces réglages. Cette page s’adresse aux personnes qui font tourner LibrePhotos avec Docker ou qui changent la façon dont il démarre.
:::

Cette page est la référence des variables d’environnement que lit LibrePhotos et de ce que fait chacune. Le fichier `.env` fourni nomme la plupart d’entre elles en lowerCamelCase (la clé `.env`) ; avec la configuration Compose, vous définissez la clé `.env`, et la variable est le nom que reçoit le conteneur backend. Quand une variable n’a pas de clé `.env`, transmettez-la directement au conteneur, comme le montrent les exemples ci-dessous.

Certaines ont une page à part :

- [Accélération GPU](gpu.md) : la carte graphique, et sur quel appareil les modèles tournent.
- [Processeur et mémoire](cpu-and-memory.md) : workers en arrière-plan, threads et limites.
- [Fonctionnalités, vidéos et miniatures](features-videos-thumbnails.md) : désactiver des parties de LibrePhotos, conversions de vidéos, tailles des miniatures et vos propres mots pour les choses.
- [Connexion et sécurité](sign-in-and-security.md) : limites de connexion, cookies, la clé secrète, origines de confiance et serveurs Nextcloud.

## Changement du montage du volume pour PostgreSQL v18+ {#postgresql-v18-volume-mount-change}

Les fichiers Compose fournis font tourner `pgautoupgrade/pgautoupgrade:18-alpine`, PostgreSQL 18. Les versions jusqu’à la 1.3.0 utilisaient l’étiquette `latest`, qui passe à une nouvelle version majeure de PostgreSQL dès qu’elle sort, donc n’importe quel `docker compose pull` pouvait mettre à niveau votre base de données. La version majeure est maintenant épinglée, et passer à la suivante est une version de LibrePhotos avec sa propre note de mise à niveau. Sauvegardez le dossier de la base de données (`${data}/db`, ou `${data}/dbcursor` avec `docker-compose.unified.yml`) avant une telle mise à niveau.

:::warning Changement incompatible
Avec Postgres v18+, monter un volume sur `/var/lib/postgresql/data` peut échouer dans Docker/Kubernetes à cause d’un changement en amont qui impose un nouveau dossier de données (`/var/lib/postgresql/MAJOR/docker`) et ajoute un lien symbolique de `/var/lib/postgresql/data` vers `/var/lib/postgresql`.

**Action requise :** montez votre volume sur `/var/lib/postgresql` au lieu de `/var/lib/postgresql/data`. `pgautoupgrade` détectera les données existantes à cet endroit et les migrera vers la nouvelle structure.
:::

## Tâches bloquées {#stuck-jobs}

<Since version="1.4.0" /> Une fois par heure, LibrePhotos marque une tâche comme échouée quand elle n’a fait aucun progrès depuis un jour, pour qu’une tâche dont le worker a été tué (mémoire insuffisante, redémarrage) n’occupe pas la file indéfiniment. Le jour se compte à partir du dernier progrès de la tâche, pas de son début : une première analyse d’une grande bibliothèque sur un matériel lent peut prendre plusieurs jours et reste tranquille tant qu’elle continue d’importer des photos.

<Since version="1.5.0" /> Une tâche dont un worker en cours d’exécution s’occupe encore n’est jamais marquée comme échouée, même si elle reste longtemps sans progrès. Certaines tâches n’en signalent aucun pendant une longue étape, comme **Rechercher les visages similaires** pendant qu’elle regroupe les visages d’une grande bibliothèque.

| Variable | Clé `.env` | Défaut | Ce qu’elle fait |
| --- | --- | --- | --- |
| `STUCK_JOB_HOURS` | `stuckJobHours` | `24` | Nombre d’heures sans progrès après lequel une tâche dont aucun worker ne s’occupe est considérée comme bloquée. |

## Rechercher les nouvelles versions {#update-check}

<Since version="1.5.0" /> Une fois par jour, et juste après le premier démarrage, le backend demande quelle est la version la plus récente de LibrePhotos et prévient les administrateurs quand elle est plus récente que celle qu’ils utilisent : une carte **Mise à jour disponible** dans la zone d’administration, un point à côté de la version dans la barre latérale, et, sur l’[application Windows](windows-standalone.md#update-notifications), une entrée du menu de la zone de notification et une notification. Les utilisateurs qui ne sont pas administrateurs ne voient rien.

Ce qui est envoyé : une simple requête `GET https://stats.librephotos.app/api/releases` avec trois valeurs, pour que le projet puisse compter combien de serveurs font tourner LibrePhotos :

- `instance` : un identifiant aléatoire que votre serveur se crée lors de sa première vérification et garde dans la base de données. Il ne dérive de rien de ce qui concerne le serveur.
- `version` : la version que fait tourner votre serveur, par exemple `1.8.0`.
- `install` : `docker`, `windows`, `macos` ou `source`.

Rien d’autre : aucun identifiant de connexion, cookie, utilisateur, photo, réglage ni adresse de votre serveur. stats.librephotos.app répond avec la liste des versions de GitHub, ne conserve qu’un hachage de l’identifiant avec le jour, la version et le type d’installation pendant 40 jours, et publie les totaux sur [stats.librephotos.app](https://stats.librephotos.app) ; voir la [politique de confidentialité](/datenschutz). Quand il est injoignable, le backend interroge `https://api.github.com/repos/LibrePhotos/librephotos/releases` à la place, sans les trois valeurs. L’un et l’autre site voient l’adresse IP de votre serveur, comme pour toute requête. La réponse est conservée dans la base de données, donc les pages qui l’affichent ne contactent jamais l’un ou l’autre site. Les versions de développement (`dev`, une copie du code source) n’ont pas de version à comparer et ne demandent jamais rien.

### Compter ce serveur {#update-check-count}

<Since version="1.8.0" /> Pour garder la vérification mais ne pas être compté, désactivez **Administration > Paramètres du site > Compter ce serveur**. La vérification interroge alors GitHub directement, sans les trois valeurs, et l’identifiant n’est jamais créé. Pour le désactiver définitivement, définissez `UPDATE_CHECK_COUNT` ci-dessous ; l’interrupteur est alors verrouillé en position désactivée.

Les administrateurs peuvent désactiver toute la vérification dans **Administration > Paramètres du site > Rechercher les nouvelles versions**. Pour la désactiver définitivement, par exemple sur un serveur sans accès à Internet, définissez `UPDATE_CHECK` ; cet interrupteur est alors lui aussi verrouillé en position désactivée.

| Variable | Clé `.env` | Défaut | Ce qu’elle fait |
| --- | --- | --- | --- |
| `UPDATE_CHECK` | `updateCheck` | `true` | `false` n’envoie aucune requête et verrouille **Rechercher les nouvelles versions** en position désactivée. Sur l’application Windows, définissez-la dans un petit fichier `.cmd` qui démarre LibrePhotos, comme le montre [Utiliser un autre port](windows-administrators.md#using-another-port) pour les ports des services. |
| `UPDATE_CHECK_COUNT` | `updateCheckCount` | `true` | <Since version="1.8.0" /> `false` garde la vérification mais interroge directement GitHub, sans l’identifiant, la version ni le type d’installation, donc votre serveur n’est pas compté. Elle verrouille **Compter ce serveur** en position désactivée. |

## Rapports d’erreurs {#error-reporting}

<Since version="1.6.0" /> LibrePhotos conserve sur votre serveur, nettoyées, les erreurs de son backend et de son application web, et n’envoie rien tant qu’un administrateur n’a pas choisi un serveur dans **Administration > Paramètres du site > Rapports d’erreurs** ou envoyé un rapport depuis **Rapports d’erreurs**. [Rapports d’erreurs](../user-guide/error-reporting.md) explique les choix et liste exactement ce que contient un rapport.

| Variable | Clé `.env` | Défaut | Ce qu’elle fait |
| --- | --- | --- | --- |
| `SENTRY_DSN` | `sentryDsn` | vide | Le DSN de votre propre projet GlitchTip ou Sentry. Définie, elle rend **Mon propre serveur** disponible, et Envoyer une fois et Tout envoyer y vont tant qu’il est choisi. |
| `ERROR_REPORTING_MAINTAINERS_DSN` | (aucune) | le projet des mainteneurs | Où vont **Partager avec les mainteneurs de LibrePhotos** et Envoyer une fois. Videz-la pour rendre le partage avec les mainteneurs indisponible ; définissez-la dans l’environnement du backend, pas dans `.env`. |

## Télémétrie d’ONNX Runtime {#onnx-runtime-telemetry}

<Since version="1.6.0" /> Les modèles d’apprentissage automatique tournent sur ONNX Runtime, la bibliothèque d’inférence de Microsoft. Depuis sa version 1.29, ses versions Linux et macOS envoient par défaut des données d’utilisation à Microsoft : quels modèles tournent (noms et hachages des fichiers de modèles), le matériel et le fournisseur d’exécution, les erreurs et les durées, et un identifiant d’appareil qu’elle conserve sous `~/.cache/Microsoft/DeveloperTools/`. Les événements décrivent les modèles et la machine, pas les photos que regardent les modèles. LibrePhotos désactive cela : les images Docker définissent `ORT_DISABLE_TELEMETRY=1`, le backend démarre ses services d’apprentissage automatique avec cette valeur sauf si vous la définissez vous-même, et les services désactivent aussi la journalisation d’événements que fait à la place la version Windows d’ONNX Runtime.

LibrePhotos 1.5.0 et 1.5.1 fournissaient ONNX Runtime 1.31 sans cela, donc leurs images Docker envoyaient la télémétrie. La 1.4.0 et les plus anciennes utilisaient ONNX Runtime 1.27, qui n’en avait pas sous Linux. L’identifiant d’appareil vivait dans le conteneur et disparaît quand le conteneur est recréé.

| Variable | Défaut | Ce qu’elle fait |
| --- | --- | --- |
| `ORT_DISABLE_TELEMETRY` | `1` | `0` laisse de nouveau ONNX Runtime envoyer sa télémétrie à Microsoft. |

## Journalisation {#logging}

Le backend écrit ses fichiers journaux dans le dossier indiqué par `BASE_LOGS`. `librephotos.log` est celui à regarder en premier (`ownphotos.log` en 1.3.0 et plus ancien, voir [Mise à niveau](upgrading.md#log-file-renamed)) ; il peut aussi être téléchargé depuis la zone d’administration (voir [Fichiers internes](../user-guide/internal-files.md) et [Bibliothèque](../user-guide/library.md)).

| Variable | Défaut | Ce qu’elle fait |
| --- | --- | --- |
| `BASE_LOGS` | `/logs/` | Dossier où sont écrits les fichiers journaux. Il est créé au démarrage s’il manque ; s’il ne peut pas être créé, le backend s’arrête avec une erreur qui nomme le chemin essayé, plutôt que de démarrer sans aucun journal. Avec la configuration Compose fournie, vous n’avez pas besoin de la définir : le chemin dans le conteneur est fixé à `/logs`, et le dossier de l’hôte derrière suit `data` de votre `.env` (`${data}/logs:/logs`). Définissez-la quand vous lancez le backend en dehors de cette configuration, par exemple directement sur l’hôte. |
| `LOG_LEVEL` | `INFO` | Niveau le plus bas qui est écrit. L’un de `CRITICAL`, `ERROR`, `WARNING`, `INFO`, `DEBUG`. Une valeur non reconnue revient à `INFO` et le dit dans le journal. |
| `LOG_LEVELS` | _(vide)_ | Remplacements de `LOG_LEVEL` par journaliseur, sous forme de paires `logger=LEVEL` séparées par des virgules, par exemple `api.directory_watcher=DEBUG,nextcloud=WARNING`. Les noms de journaliseurs sont des chemins de modules Python, donc un nom de paquet couvre chaque module qu’il contient. Une entrée mal formée est ignorée et le dit dans le journal. |
| `LOG_TO_CONSOLE` | `1` | Envoie aussi le journal vers la sortie standard du conteneur, où `docker logs backend` (ou `kubectl logs`) peut le lire. Mettez `0` pour n’écrire que le fichier. Les valeurs « activé » acceptées sont les mêmes que pour les [interrupteurs de fonctionnalités](features-videos-thumbnails.md#turning-features-off). |

`LOG_LEVEL=DEBUG` ajoute du détail par photo et par requête. C’est ce qu’il faut pour reproduire un bogue, mais sur une grande bibliothèque le fichier grossit vite : remettez la valeur d’origine ensuite. Si vous savez déjà quelle partie se comporte mal, `LOG_LEVELS=api.directory_watcher=DEBUG` (l’analyseur, dans cet exemple) garde le reste du journal à son volume habituel.

Laissez `LOG_TO_CONSOLE` activée si le dossier des journaux ne survit pas à un redémarrage. Sur Kubernetes, `/logs` est souvent un `emptyDir`, et alors la sortie standard, conservée par un collecteur de journaux du cluster, est la seule copie du journal qui puisse survivre au pod.

Aucune d’elles ne figure dans le fichier `.env` fourni ; transmettez-les directement au conteneur backend :

```yaml
services:
  backend:
    environment:
      - LOG_LEVEL=DEBUG
```

:::warning
En 1.3.0 et plus ancien, `secret.key` se trouve dans `BASE_LOGS`, à côté des fichiers journaux. Compresser tout ce dossier pour un rapport de bogue livre votre clé secrète Django, avec laquelle est signée chaque session et chaque jeton de votre instance. Joignez plutôt `ownphotos.log` seul. Supprimer `secret.key` n’est pas non plus une solution : cela déconnecte tous les utilisateurs.

Les versions après la 1.3.0 gardent la clé dans `protected_media` et y déplacent un `BASE_LOGS/secret.key` existant à leur premier démarrage ; voir [Fichiers internes](../user-guide/internal-files.md).
:::

## Mode débogage {#debug-mode}

| Variable | Défaut | Ce qu’elle fait |
| --- | --- | --- |
| `DEBUG` | _(désactivé)_ | Mettez exactement `1` pour utiliser les réglages de développement (`librephotos.settings.development`), avec le mode débogage de Django activé, qui montre les traces d’erreur à quiconque reçoit une erreur, et uvicorn avec `--reload`. `true` ne compte pas. <Since version="1.7.0" /> Les images publiées n’incluent pas les outils de développement (Silk sous `/api/silk`) ; la construction Compose de développement les ajoute. Le fichier Compose fourni définit `DEBUG=0`. |

C’est fait pour travailler sur LibrePhotos, pas pour un serveur que d’autres personnes utilisent.

## Dossier de données {#data-directory}

| Variable | Défaut | Ce qu’elle fait |
| --- | --- | --- |
| `BASE_DATA` | `/` | La racine des données que garde LibrePhotos : `protected_media/` (miniatures, vidéos converties et modèles d’apprentissage automatique) et, avec SQLite, `db/`. Les conteneurs utilisent `/` ; l’application autonome Windows la fait pointer vers son dossier de données. |
| `PHOTOS` | `$BASE_DATA/data` | Le dossier de plus haut niveau à partir duquel une bibliothèque peut être analysée : les dossiers d’analyse doivent s’y trouver. <Since version="1.8.0" /> Les applications Windows, Mac et Linux n’en définissent aucun : là, les dossiers de votre dossier personnel et de tous les autres disques peuvent être choisis (voir [Windows](windows-standalone.md#photo-folder), [Mac](macos.md#photo-folder) et [Linux](linux.md#photo-folder)) sauf si vous la définissez ou passez `--photos`. Jusqu’à la 1.7.0, elles utilisaient votre dossier personnel. |

## Application Windows et Mac {#desktop-app}

| Variable | Défaut | Ce qu’elle fait |
| --- | --- | --- |
| `LIBREPHOTOS_LANGUAGE` | _(la langue de l’ordinateur)_ | <Since version="1.8.0" /> La langue du menu de la zone de notification ou de la barre des menus, des notifications, des boîtes de message et des pages de démarrage des applications [Windows](windows-standalone.md#language) et [Mac](macos.md), et <Since version="1.9.0" /> de l’application [Linux](linux.md) : `en`, `de` ou `fr`. Toute autre valeur donne l’anglais. La langue de LibrePhotos lui-même se règle dans **Paramètres**. |
| `LIBREPHOTOS_OPEN_IN` | _(une fenêtre à part)_ | <Since version="1.8.0" /> `browser` ouvre les applications [Windows](windows-standalone.md#app-window) et [Mac](macos.md#app-window) dans un onglet de votre navigateur web au lieu d’une fenêtre à part, comme `run --browser-tab`. Toute autre valeur donne la fenêtre. |

## Indiquer à LibrePhotos sa propre adresse publique {#telling-librephotos-its-own-public-address}

`FRONTEND_BASE_URL` est l’URL à laquelle vos utilisateurs accèdent réellement, par exemple `https://photos.example.com` (sans barre oblique finale). Si vous ne la définissez pas, LibrePhotos se rabat sur l’origine d’où chaque requête semble provenir.

Ce repli est faux derrière le proxy fourni, qui transmet `/api/` au backend en réécrivant l’en-tête `Host` en `backend`, un nom qui n’est résolu qu’à l’intérieur du réseau Docker. La réécriture est voulue (elle fait que la validation d’hôte de Django passe quel que soit le domaine que vous utilisez), mais elle signifie que le backend ne peut pas déterminer seul sa propre adresse publique.

Définissez-la donc chaque fois que LibrePhotos doit donner une URL à quelque chose d’extérieur au conteneur :

- **E-mails de réinitialisation de mot de passe** : le lien dans l’e-mail. Sans elle, le repli peut produire un lien vers `http://backend/...`, qu’aucun destinataire ne peut ouvrir. Les images unifiée et autonome acceptent n’importe quel en-tête `Host`, donc là l’origine de la requête n’est utilisée que si elle figure dans `CSRF_TRUSTED_ORIGINS` ; sinon aucun e-mail de réinitialisation n’est envoyé et le journal du backend demande `FRONTEND_BASE_URL`. Un lien construit à partir d’un en-tête `Host` choisi par le demandeur donnerait le jeton de réinitialisation au site qu’il aurait nommé.
- **Connexion unique (SSO)** : le `redirect_uri` OAuth envoyé à votre fournisseur d’identité, que le navigateur doit suivre et que le fournisseur doit reconnaître. Le SSO refuse de démarrer plutôt que d’en envoyer un cassé, donc elle est en pratique obligatoire pour [OIDC](../user-guide/settings/single-sign-on.md).

## E-mail sortant {#outgoing-email}

Le serveur de messagerie lui-même se règle dans l’application, sous Administration → Paramètres du site → E-mail. La variable ici ne fournit qu’une valeur par défaut. La limite de débit pour la réinitialisation du mot de passe se trouve sous [Limites de débit de connexion](sign-in-and-security.md#sign-in-rate-limits).

| Variable | Défaut | Ce qu’elle fait |
| --- | --- | --- |
| `DEFAULT_FROM_EMAIL` | `LibrePhotos <no-reply@localhost>` | L’adresse d’expédition des e-mails quand les paramètres e-mail n’ont pas d’adresse d’expédition. Une adresse d’expédition enregistrée là-bas est prioritaire. |

## Mot de passe de la base de données {#database-password}

`DB_PASS` (`dbPass` dans `.env`) est le mot de passe de l’utilisateur PostgreSQL de `DB_USER`. Le fichier Compose fourni, les instructions de l’image unifiée et les manifestes Kubernetes la transmettent tous. Si elle manque, le backend se rabat encore sur l’ancien mot de passe par défaut intégré pour que les installations existantes continuent de démarrer, mais il consigne maintenant un avertissement `librephotos.W001` à chaque démarrage (dans la sortie de `migrate`). Définissez `DB_PASS` explicitement pour le faire taire ; le repli pourra être supprimé dans une version future.

## Connexion à la base de données {#database-connection}

Elles décrivent le serveur PostgreSQL. Le `.env` fourni définit les trois premières ; `DB_PORT` n’y figure pas.

| Variable | Clé `.env` | Défaut | Ce qu’elle fait |
| --- | --- | --- | --- |
| `DB_HOST` | `dbHost` | `db` | Nom d’hôte du serveur PostgreSQL. Le fichier Compose fourni utilise le service `db`. |
| `DB_PORT` | _(aucune)_ | `5432` | Port du serveur PostgreSQL. |
| `DB_NAME` | `dbName` | `db` | Nom de la base de données. |
| `DB_USER` | `dbUser` | `docker` | L’utilisateur avec lequel se connecte le backend. Son mot de passe est `DB_PASS`. |

<Since version="1.7.0" /> Le backend désactive le compilateur JIT de PostgreSQL pour ses propres connexions (`-c jit=off`). Les requêtes que lance LibrePhotos prennent des millisecondes, et le JIT passait jusqu’à une seconde à en compiler certaines : sur une bibliothèque de 19 000 photos, les totaux de la bibliothèque que demande l’application web à son ouverture prenaient 1,1 s au lieu de 0,1 s. Les autres clients du même serveur PostgreSQL gardent le réglage du serveur. PgBouncer placé devant PostgreSQL refuse un paramètre de démarrage qu’il ne gère pas, sauf si `ignore_startup_parameters` le liste ; avec `options` listé là, le backend se connecte et le JIT reste au réglage du serveur.

## Image à conteneur unique {#single-container-image}

L’image à conteneur unique (voir [Déploiement unifié](unified-deployment.md)) a trois variables à elle. La pile Compose définit `DB_BACKEND=postgresql` et laisse les autres non définies.

| Variable | Défaut | Ce qu’elle fait |
| --- | --- | --- |
| `SERVE_FRONTEND` | _(désactivé)_ | `true` fait servir l’application web par Django, sur le port 8001, sans proxy devant. Son point d’entrée utilise alors les réglages sans proxy. |
| `DB_BACKEND` | `sqlite` | `sqlite` garde la base de données dans `BASE_DATA/db` ; `postgresql` se connecte avec les variables `DB_*` ci-dessus. La pile Compose utilise toujours PostgreSQL. |
| `DB_BACKUP_KEEP` | `3` | <Since version="1.4.0" /> Avec SQLite, combien des sauvegardes de la base de données faites avant une migration restent dans `BASE_DATA/db/backups` ; les plus anciennes sont supprimées. S’applique aussi à la version [autonome Windows](windows-standalone.md). Voir [Sauvegardes automatiques](upgrading.md#sqlite-backups). |

## Mode démo {#demo-mode}

`DEMO_SITE=true` fait tourner LibrePhotos comme une démo publique en lecture seule. Elle est désactivée sauf si elle vaut `true`, `1`, `yes` ou `on`. Voir [Faire tourner une démo publique](demo-site.md) pour une configuration complète.

<Since version="1.7.0" /> Le serveur refuse toute modification avec un 403 (code d’erreur `demo_site_read_only`) : importations, analyses, modifications, suppressions, partage, réglages et administration des utilisateurs, pour tous les comptes, administrateurs compris. Seules la connexion et la déconnexion fonctionnent encore. L’application web affiche un badge **Démo, lecture seule** et masque l’importation, la sélection, la modification, le partage et la suppression. Le conteneur ne démarre aucun worker en arrière-plan et, parmi les services d’apprentissage automatique, seulement ceux de `DEMO_SERVICES`, donc il consomme peu au repos.

| Variable | Défaut | Ce qu’elle fait |
| --- | --- | --- |
| `DEMO_USERNAME` | _(vide)_ | <Since version="1.7.0" /> Avec `DEMO_SITE`, le compte que la page de connexion pré-remplit. Créez-le avant d’activer le mode démo : rien ne peut être créé ensuite. |
| `DEMO_PASSWORD` | _(vide)_ | <Since version="1.7.0" /> Avec `DEMO_SITE`, le mot de passe de ce compte. La page de connexion l’affiche, et `/api/sitesettings` aussi à n’importe qui, donc ne réutilisez jamais un vrai mot de passe. |
| `DEMO_SERVICES` | `image_similarity` | <Since version="1.7.0" /> Avec `DEMO_SITE`, les services que le point d’entrée démarre encore, séparés par des espaces ou des virgules. La valeur par défaut garde Photos similaires en état de marche ; ajoutez `tags` pour la recherche par le sens (environ 1 Go de mémoire en plus). Videz-la pour n’en démarrer aucun. |

## Hébergement sous un sous-chemin (sous-dossier) {#hosting-under-a-sub-path-subdirectory}

Par défaut, LibrePhotos est servi à la racine d’un domaine (par exemple `https://photos.example.com/`). Si vous devez l’héberger sous un sous-chemin (par exemple `https://example.com/photos/`), le frontend doit connaître ce chemin de base.

Le frontend le lit dans la variable `VITE_PUBLIC_URL`, définie à la construction. Elle fixe le chemin de base d’où sont chargés les fichiers statiques de l’application et le préfixe avec lequel ses appels d’API sont faits, et vaut `/` par défaut. (`PUBLIC_URL` est aussi lue par `vite.config.ts`, mais seulement pour les chemins des fichiers statiques : si vous la définissez seule, les appels d’API de l’application pointent toujours vers la racine du domaine et échouent, donc utilisez `VITE_PUBLIC_URL`.)

Comme elle est appliquée à la **construction** du frontend, les images préconstruites sont servies depuis `/`. Pour utiliser un sous-chemin, vous devez construire vous-même le frontend avec la variable définie, par exemple :

```bash
# building the frontend directly
VITE_PUBLIC_URL=/photos bun run build
```

:::note
N’ajoutez pas de barre oblique finale : utilisez `/photos`, pas `/photos/`. L’application joint cette valeur directement avec `/api` et `/login`, donc une barre oblique finale produit des chemins doublés comme `/photos//api`. Vite ajoute lui-même la barre oblique dont il a besoin pour les URL des fichiers statiques.
:::

Le proxy fourni, et non le conteneur frontend, est celui qui est publié sur l’hôte (sur `httpPort`, `3000` par défaut), et sa configuration nginx fait correspondre `/api`, `/media` et les autres chemins du backend ancrés à la racine. Un proxy inverse extérieur doit donc retirer le sous-chemin avant de lui transmettre les requêtes, par exemple :

```nginx
location /photos/ {
  # the trailing slash on proxy_pass strips the /photos/ prefix
  proxy_pass http://127.0.0.1:3000/;
}
```

Vous pouvez aussi réancrer vous-même les blocs location de `deploy/docker/proxy/nginx.conf` sous le sous-chemin.

:::warning
L’hébergement sous un sous-chemin ne fonctionne pas complètement aujourd’hui. `VITE_PUBLIC_URL` rebase les fichiers statiques et les appels d’API, mais le routeur côté client (`apps/frontend/src/App.tsx`) est créé sans chemin de base correspondant, donc une fois l’application chargée, ses routes dans le navigateur sont encore comparées à des chemins relatifs à la racine et la navigation se casse. Corriger cela demande un changement dans le frontend, pas seulement dans la variable de construction.
:::

## Changer les noms des conteneurs {#changing-the-container-names}

Les noms des conteneurs sont définis directement dans `docker-compose.yml` par les clés `container_name` (`proxy`, `db`, `frontend` et `backend`). Modifiez ces valeurs si vous voulez d’autres noms, par exemple quand vous faites tourner plus d’une pile LibrePhotos sur le même hôte :

```yaml
services:
  backend:
    container_name: myphotos-backend
```

Ce sont les noms que vous passez à `docker exec`, `docker logs` et aux commandes similaires.

Ils sont distincts des noms de **service** (les clés `proxy:`, `db:`, `frontend:` et `backend:` elles-mêmes), que les conteneurs utilisent pour se joindre sur le réseau Compose. Le proxy fourni résout `frontend` et `backend` par leur nom de service, donc laissez ces clés telles quelles.

:::note
D’anciens guides mentionnent un utilitaire `make rename` qui réécrivait ces noms à partir de votre fichier `.env`. Il a été supprimé avec `deploy/Makefile` ; modifiez plutôt `docker-compose.yml` directement.
:::

## Nom d’hôte du backend et identifiants d’utilisateur du proxy {#backend-host-name-and-proxy-user-ids}

| Variable | Défaut | Ce qu’elle fait |
| --- | --- | --- |
| `BACKEND_HOST` | `backend` | Le nom d’hôte que le proxy fourni donne au backend dans l’en-tête `Host`. Django l’accepte dans `ALLOWED_HOSTS`, et les requêtes qui le portent comptent comme venant de l’intérieur du déploiement. Ne le changez qu’avec le nom du service `backend`, que le proxy résout. |
| `WEBSERVER_UID` | `101` | L’identifiant d’utilisateur sous lequel tourne le nginx du proxy dans son conteneur. Les diagnostics des médias l’utilisent pour expliquer pourquoi un fichier ne peut pas être servi. |
| `WEBSERVER_GID` | `101` | L’identifiant de groupe, comme `WEBSERVER_UID`. Ne définissez les deux que si vous avez reconstruit le proxy pour qu’il tourne sous un autre utilisateur. La configuration Kubernetes définit `65534`, l’utilisateur sous lequel tourne le Pod. |

## Anciennes variables d’environnement {#old-environment-variables}

Ce sont maintenant des paramètres du site : les définir ici ne fournit que la valeur par défaut utilisée à la première configuration, après quoi la valeur vit dans les paramètres du site et tout changement que vous y faites est prioritaire.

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

Les mêmes réglages ont des variables d’environnement, qui définissent la valeur par défaut de la première exécution de la même façon :

| Variable | Clé `.env` | Défaut | Ce qu’elle fait à la première configuration |
| --- | --- | --- | --- |
| `SKIP_PATTERNS` | `skipPatterns` | _(vide)_ | Les motifs de fichiers et de dossiers à ignorer, comme dans l’exemple ci-dessus. |
| `ALLOW_UPLOAD` | `allowUpload` | `true` | Si les importations sont autorisées. Une valeur vide les laisse autorisées. <Since version="1.9.0" /> Les fichiers Compose démarrent aussi avec les importations activées ; jusqu’à la 1.8.0, ils passaient `false` quand `allowUpload` n’était pas dans `.env`. |
| `MAPBOX_API_KEY` | `mapApiKey` | _(vide)_ | La clé du fournisseur de géocodage, comme dans l’exemple ci-dessus. |
| `MAP_API_PROVIDER` | `mapApiProvider` | `exiftool` | Le fournisseur de géocodage : `exiftool` (hors ligne, sans clé), `nominatim` (sans clé), `mapbox`, `maptiler`, `tomtom` ou `opencage`. Elle ne s’applique que jusqu’à ce que le réglage soit enregistré pour la première fois, ce qui arrive à la première recherche de lieu ou à un enregistrement dans les paramètres du site, donc la changer sur une installation qui a déjà géocodé des photos ne fait rien : changez plutôt **Fournisseur de carte** dans les paramètres du site. <Since version="1.4.0" /> La valeur par défaut était `nominatim` jusqu’à la 1.3.0, et les fichiers Compose ne la transmettaient pas. |
| `MAP_TILE_PROVIDER` | _(aucune)_ | `photoprism` | Le fond de carte derrière les repères des photos. Vous pouvez le changer ensuite dans les paramètres du site, sans redémarrage. |
| `GEOCODE_LANGUAGE` | _(aucune)_ | _(vide)_ | <Since version="1.5.0" /> La langue dans laquelle les fournisseurs de cartes en ligne nomment les lieux : un code comme `de` ou `pt-BR`, ou, pour Nominatim, une liste par ordre de préférence comme `de,en`. Vide, elle demande la valeur par défaut du fournisseur, comme avant. Mapbox et ExifTool l’ignorent. Vous pouvez la changer ensuite dans les paramètres du site, sous **Langue des noms de lieux** ; voir [Les noms de lieux dans votre langue](../user-guide/places.md#place-names-in-your-language). |

## Variables supprimées {#removed-variables}

<Since version="1.4.0" /> `DEFAULT_FAVORITE_MIN_RATING` n’existe plus comme variable. Jusqu’à la 1.3.0, elle fixait la note qu’une photo doit avoir pour compter comme favori pour les utilisateurs créés ensuite (`4` par défaut). Elle vaut maintenant toujours `4`, et une valeur que vous définissez est ignorée. Les utilisateurs qui existent déjà gardent leur propre valeur, qu’ils changent dans Paramètres, sous **Étoiles qui font un favori** (voir [Paramètres](../user-guide/settings/index.md)). Si votre `.env` la définit, vous pouvez supprimer la ligne. Une valeur autre que `4` faisait aussi que les modèles n’étaient pas d’accord avec les migrations de la base de données ; cela n’arrive plus.

## Variables du compte administrateur {#admin-account-variables}

`userName`, `userPass` et `adminEmail` ne sont **pas** des paramètres du site. Ce sont toujours des variables d’environnement actives, reliées à `ADMIN_USERNAME`, `ADMIN_PASSWORD` et `ADMIN_EMAIL` dans `docker-compose.yml` :

```bash
# Username for the Administrator login.
userName=admin
# Password for the administrative user you set above.
userPass=admin
# Email for the administrative user.
adminEmail=admin@example.com
```

Chaque fois que `userName` et `userPass` sont tous deux définis, le point d’entrée lance `createadmin` à **chaque** démarrage du conteneur. Toutes les images le font de la même façon, y compris l’image à conteneur unique :

- Au premier démarrage, il crée le superutilisateur. Le nom d’utilisateur est mis en minuscules, et `adminEmail` sert pour le compte. Un `adminEmail` vide crée le compte sans adresse ; vous pouvez en ajouter une plus tard dans l’interface.
- À chaque démarrage suivant, le mot de passe de l’utilisateur existant est écrasé par `userPass`. Laisser `userPass` défini réinitialise donc le mot de passe de l’administrateur à chaque redémarrage : un mot de passe que vous avez changé dans l’interface ne survivra pas à un `docker compose restart`. C’est le même comportement que celui décrit sous [Comment changer le mot de passe de l’administrateur quand vous ne pouvez pas vous connecter](../user-guide/managing-users.md#change-admin-password). <Since version="1.8.0" /> Si plusieurs comptes portent ce nom avec une casse différente, c’est le mot de passe du superutilisateur qui est défini.
- `adminEmail` n’est appliqué qu’à la première création du compte ; aux démarrages suivants, `createadmin` l’ignore (et le dit dans le journal quand il diffère), donc l’adresse que vous avez définie dans l’interface reste.

Pour empêcher la réinitialisation du mot de passe, videz `userPass` (ou `userName`) : le point d’entrée saute alors `createadmin`.

## Versions antérieures {#earlier-versions}

Comment les versions plus anciennes différaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.7.0**

- [Rechercher les nouvelles versions](#update-check) : la vérification interrogeait directement GitHub et n’envoyait aucun identifiant.

**Jusqu’à la 1.6.0**

- [Mode démo](#demo-mode) : le mode démo ne faisait qu’ignorer les changements de mot de passe.

**Jusqu’à la 1.4.0**

- [Tâches bloquées](#stuck-jobs) : une tâche dont un worker s’occupait encore pouvait être marquée comme échouée, et s’affichait encore comme échouée après avoir réussi.

**Jusqu’à la 1.3.0**

- [Tâches bloquées](#stuck-jobs) : chaque tâche était marquée comme échouée 24 heures après son début.
- [Variables du compte administrateur](#admin-account-variables) : l’image à conteneur unique écrivait `adminEmail` dans le compte à chaque démarrage, et effaçait l’adresse quand `adminEmail` était vide.
- [Variables du compte administrateur](#admin-account-variables) : avec seulement `userName` défini, chaque démarrage s’arrêtait avec « Admin password cannot be empty ».

**Avant la 1.2.0**

- [Mode démo](#demo-mode) : toute valeur autre que exactement `False`, y compris `false`, `0` ou une valeur vide, activait le mode démo.
