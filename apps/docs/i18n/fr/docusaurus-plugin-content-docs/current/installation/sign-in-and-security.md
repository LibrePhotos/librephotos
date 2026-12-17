---
title: "Connexion et sécurité"
description: "Variables d’environnement pour les limites de connexion et les sessions, les cookies, la clé secrète, les origines de confiance et les serveurs que LibrePhotos peut contacter."
---

:::info Pour les administrateurs
Les programmes Windows et Mac fonctionnent sans aucun de ces réglages. Cette page s’adresse aux personnes qui font tourner LibrePhotos avec Docker ou qui modifient son démarrage.
:::

Quand une variable a une clé `.env`, définissez cette clé avec l’installation Compose. Sinon, passez la variable directement au conteneur. [Variables d’environnement](environment-variables.md) explique les deux cas.

## Limites de débit de connexion {#sign-in-rate-limits}

La connexion, le renouvellement d’un jeton, la définition d’un nouveau mot de passe depuis un lien de réinitialisation et l’inscription sont limités en débit par client. Un client qui dépasse une limite reçoit `429 Too Many Requests` avec un en-tête `Retry-After` jusqu’à ce que son compteur soit épuisé. La connexion compte par adresse du client et nom d’utilisateur ensemble : les personnes qui partagent une adresse (un foyer derrière un seul routeur) n’épuisent donc que les essais des autres sur le même compte, et quelqu’un qui devine les mots de passe d’un compte n’empêche pas les autres de se connecter. Un administrateur qui ajoute des utilisateurs dans l’éditeur d’utilisateurs n’est pas limité. Les mots de passe erronés dans les requêtes en authentification Basic (`curl -u`) sont décomptés du même budget par adresse et nom d’utilisateur que la connexion ; les requêtes avec le bon mot de passe ne sont pas comptées. <Since version="1.8.0" /> Il en va de même pour les connexions échouées à l’administration Django (`/api/django-admin/`).

| Variable | Valeur par défaut | Ce qu’elle limite |
| --- | --- | --- |
| `AUTH_THROTTLE_RATE` | `10/minute` | La connexion (`/api/auth/token/obtain/`), les connexions échouées à l’administration Django et les mots de passe erronés dans les requêtes en authentification Basic, ensemble, par adresse et nom d’utilisateur ; la définition du nouveau mot de passe depuis un lien de réinitialisation ; l’inscription et la première configuration. |
| `TOKEN_REFRESH_THROTTLE_RATE` | `60/minute` | `/api/auth/token/refresh/`, par adresse. Chaque onglet ouvert et l’application mobile renouvellent leur jeton toutes les quelques minutes, et un renouvellement refusé déconnecte l’application web : gardez donc cette valeur bien au-dessus du nombre d’appareils derrière une même adresse. |
| `CURRENT_PASSWORD_THROTTLE_RATE` | `10/hour` | <Since version="1.8.0" /> Les mots de passe actuels erronés quand vous changez votre propre mot de passe ou votre adresse e-mail (Paramètres > Profil, `PATCH /api/user/<id>/`, et **Change password** de l’administration Django), par connexion, quelle que soit l’adresse d’où ils viennent. Chaque connexion du compte (un navigateur, l’application mobile, le jeton d’un script) a son propre budget : un jeton copié qui épuise le sien n’empêche donc pas les autres connexions du propriétaire de changer le mot de passe. Seuls les mots de passe erronés sont comptés, pas les connexions. Une fois un budget épuisé, le changement est refusé dans cette connexion, même avec le bon mot de passe, jusqu’à ce que l’heure change. |
| `CURRENT_PASSWORD_ACCOUNT_THROTTLE_RATE` | `30/hour` | <Since version="1.8.0" /> Les mêmes mots de passe actuels erronés, comptés pour tout le compte sur toutes ses connexions : le plafond pour plusieurs jetons copiés à la fois. |
| `PASSWORD_RESET_THROTTLE_RATE` | `5/hour` | La demande d’un e-mail de réinitialisation du mot de passe, par adresse. |
| `PUBLIC_GALLERY_THROTTLE_RATE` | `300/minute` | <Since version="1.5.0" /> Les réponses de la [galerie publique](../user-guide/public-links.md#public-gallery), par utilisateur connecté et, pour les visiteurs non connectés, par adresse. Un visiteur qui fait défiler la chronologie demande une page de photos par jour affiché à l’écran. |
| `NUM_PROXIES` | `1` (Compose, Kubernetes) ; `0` ([image unifiée](unified-deployment.md), [Windows autonome](windows-standalone.md)) | Combien de proxys inverses devant le backend ajoutent l’adresse du client à `X-Forwarded-For`. Voir ci-dessous. |

<Since version="1.8.0" /> Les fichiers Compose les transmettent depuis `.env` sous les noms `authThrottleRate`, `tokenRefreshThrottleRate`, `currentPasswordThrottleRate`, `currentPasswordAccountThrottleRate` et `publicGalleryThrottleRate`.

Un débit est un nombre, une barre oblique et `second`, `minute`, `hour` ou `day` (seule la première lettre compte, donc `10/m` fonctionne aussi).

Le backend compte par adresse du client, qu’il prend dans l’en-tête `X-Forwarded-For` : l’entrée ajoutée par le proxy le plus proche de lui, à `NUM_PROXIES` entrées de la fin. Les entrées précédentes ont été écrites par le client et sont ignorées : un client ne peut donc pas choisir sa propre adresse. Réglez la valeur selon votre installation :

- **Installation Compose fournie** : `1`, la valeur par défaut. Le conteneur proxy ajoute l’adresse du client.
- **Votre propre proxy inverse (Traefik, Caddy, nginx, un répartiteur de charge) devant le proxy fourni** : `2`, tant que votre proxy ajoute aussi à `X-Forwarded-For` (tous le font par défaut). Les manifestes Kubernetes mettent `2` pour le contrôleur d’entrée devant le conteneur proxy.
- **Image unifiée ou Windows autonome atteinte directement** : `0`, leur valeur par défaut. L’adresse de la connexion est utilisée et l’en-tête est ignoré.
- **Image unifiée derrière votre propre proxy inverse** : `1`.

Avec une valeur trop basse, chaque client apparaît avec l’adresse de votre proxy et partage ses compteurs : les limites sont donc atteintes plus vite ; la connexion compte quand même chaque nom d’utilisateur séparément. Avec une valeur trop haute, les clients peuvent choisir l’adresse sous laquelle ils sont comptés et contourner les limites.

Les compteurs sont conservés dans la mémoire de chaque processus du backend. Avec `WEB_CONCURRENCY` supérieur à 1, chaque processus compte de son côté : un client obtient donc jusqu’à autant de fois le débit avant que chaque processus le refuse, et un redémarrage du backend remet tous les compteurs à zéro.

<Since version="1.8.0" /> Les vérifications de mot de passe sont comptées quand elles commencent, pas quand elles échouent : les connexions à l’administration Django, les requêtes en authentification Basic et les vérifications du mot de passe actuel prennent chacune d’abord un essai dans le budget, et une vérification dont le mot de passe était bon le rend. La connexion à `/api/auth/token/obtain/` compte chaque essai, bon ou mauvais, comme avant. Des essais envoyés tous en même temps ne peuvent donc pas lancer plus de vérifications que le budget ne le permet. Ces budgets courent depuis le premier essai compté pendant la durée de la fenêtre du débit (une minute pour `10/minute`), puis recommencent. Un script qui envoie au même moment plus de requêtes en authentification Basic que le budget ne le permet reçoit `429` pour les requêtes en trop, même avec le bon mot de passe. Avec `WEB_CONCURRENCY` réglé sur N, chacun des N processus du backend a ses propres compteurs : la vraie limite est donc N fois le débit.

## Sessions de connexion {#sign-in-sessions}

Combien de temps dure une connexion. Chaque connexion utilise un jeton d’accès qui expire après 5 minutes et qui est renouvelé en arrière-plan avec un jeton de renouvellement ; quand le jeton de renouvellement expire, l’utilisateur doit se reconnecter.

| Variable | Valeur par défaut | Ce qu’elle fait |
| --- | --- | --- |
| `REFRESH_TOKEN_DAYS` | `7` | Nombre de jours que dure le jeton de renouvellement d’une connexion normale. Dans le navigateur, une telle connexion se termine aussi quand le navigateur est fermé. |
| `REMEMBER_ME_DAYS` | `30` | Nombre de jours que dure une connexion avec **Se souvenir de moi** cochée, même après la fermeture du navigateur. `0` retire la case à cocher de la page de connexion. <Since version="1.9.0" /> La case est cochée à l’ouverture de la page. |

La connexion unique ouvre toujours la session comme une connexion normale. Une connexion ne s’allonge pas en étant utilisée : après `REMEMBER_ME_DAYS`, l’utilisateur se reconnecte. Se déconnecter met aussitôt fin à une connexion mémorisée sur ce navigateur.

## Cookies de connexion sécurisés {#secure-auth-cookies}

| Variable | Valeur par défaut | Ce qu’elle fait |
| --- | --- | --- |
| `AUTH_COOKIE_SECURE` | `0` | Donne aux cookies de connexion (`jwt`, et `access`/`refresh` après une connexion SSO) l’attribut `Secure`, pour que le navigateur ne les envoie qu’en HTTPS. |

<Since version="1.4.0" /> Le backend marque déjà les cookies `Secure` quand une requête lui parvient en HTTPS. Derrière le proxy fourni, ce n’est jamais le cas : le proxy parle en HTTP simple au backend et transmet son propre schéma, qui est `http` quand votre proxy inverse devant lui termine le TLS, et le backend ne fait de toute façon pas confiance à un schéma transmis (le `SECURE_PROXY_SSL_HEADER` de Django n’est pas défini). Donc :

- **Atteint uniquement en HTTPS** (un domaine derrière Traefik, Caddy, nginx ou un tunnel) : définissez `AUTH_COOKIE_SECURE=1` sur le conteneur du backend.
- **Atteint en HTTP simple**, même seulement parfois (`http://192.168.1.10` sur le réseau local) : laissez-le désactivé. Les navigateurs refusent un cookie `Secure` en HTTP simple ; la connexion fonctionne encore, mais les photos et les vidéos ne se chargent plus.

Les autres attributs sont fixes : voir [Attributs des cookies](../user-guide/api-authentication.md#cookie-flags).

## Connexion unique dans l’application mobile {#mobile-sso-redirects}

<Since version="1.9.0" />

| Variable | Valeur par défaut | Ce qu’elle fait |
| --- | --- | --- |
| `MOBILE_SSO_REDIRECTS` | `librephotos://` | Adresses d’application, séparées par des virgules, vers lesquelles le serveur peut renvoyer la [connexion unique](../user-guide/settings/single-sign-on.md#mobile-app) de l’application mobile. Une entrée avec seulement un schéma (`librephotos://`) autorise toutes les adresses de ce schéma ; une entrée avec un hôte (`exp://192.168.1.20:8081`) n’autorise que cet hôte et ce port. Les adresses web (`http`, `https`) ne sont jamais autorisées. Vide, elle désactive la connexion unique dans l’application. L’application de bureau n’a besoin d’aucune entrée : voir `DESKTOP_SSO_LOOPBACK`. |
| `DESKTOP_SSO_LOOPBACK` | `true` | <Since version="1.9.0" /> Permet à la connexion unique de l’[application de bureau](../user-guide/settings/single-sign-on.md#desktop-app) de revenir vers `http://127.0.0.1:<port>/sso` sur l’ordinateur de l’utilisateur. `false` désactive la connexion unique dans l’application de bureau ; la connexion avec un mot de passe fonctionne toujours. |

## Origines de confiance pour l’administration Django {#trusted-origins-for-the-django-admin}

`CSRF_TRUSTED_ORIGINS` (`csrfTrustedOrigins` dans `.env`) liste les adresses dont l’administration Django, à `/api/django-admin/`, accepte les connexions. Réglez-la sur l’URL que vos utilisateurs saisissent, schéma compris, par exemple `https://photos.example.com`. Plusieurs origines sont séparées par des virgules :

```bash
csrfTrustedOrigins=https://photos.example.com,https://photos.internal.lan
```

Chaque entrée doit correspondre exactement à l’adresse du navigateur, schéma et port compris. L’application de photos elle-même s’authentifie avec JWT et n’est pas concernée par ce réglage.

<Since version="1.8.0" /> L’image du backend sert elle-même les styles et les scripts de l’administration Django, sous `/api/static/` : l’administration s’affiche donc correctement dans les installations Compose et Kubernetes sans règle de proxy supplémentaire.

## Clé secrète {#secret-key}

| Variable | Clé `.env` | Valeur par défaut | Ce qu’elle fait |
| --- | --- | --- | --- |
| `SECRET_KEY` | `shhhhKey` | _(générée)_ | La clé secrète de Django qui signe les sessions et les jetons. Définissez-la et LibrePhotos l’utilise. Laissez-la non définie et le backend en génère une et la garde dans `secret.key` dans `protected_media` (dans le dossier des journaux en 1.3.0 et avant ; une version plus récente la déplace à son premier démarrage, voir [Fichiers internes](../user-guide/internal-files.md)). Changer la clé déconnecte tous les utilisateurs, et les secrets chiffrés conservés dans la base de données (le mot de passe d’application Nextcloud, le mot de passe du serveur e-mail) apparaissent vides jusqu’à ce qu’ils soient saisis de nouveau ou que l’ancienne clé soit de retour (l’envoi d’e-mails reste désactivé, et la navigation et les analyses Nextcloud disent que le mot de passe d’application doit être saisi de nouveau, sans contacter Nextcloud) ; le journal nomme chacun une seule fois. |

## Quels serveurs Nextcloud peuvent être contactés {#which-nextcloud-servers-may-be-contacted}

Quand l’intégration Nextcloud est activée, chaque utilisateur saisit l’adresse de son propre serveur Nextcloud, et c’est le backend qui s’y connecte. Pour que cela ne puisse pas servir à faire atteindre au backend des choses que lui seul peut atteindre, LibrePhotos résout l’adresse avant chaque connexion et avant de l’enregistrer, et la refuse si le nom d’hôte correspond à l’une de ces adresses :

- les adresses de bouclage (`localhost`, `127.0.0.1`, `::1`), qui seraient les propres services du backend
- les adresses de lien local (`169.254.0.0/16`, `fe80::/10`), qui comprennent le point d’accès aux métadonnées des fournisseurs de cloud
- les adresses non spécifiées, de multidiffusion et réservées

Les redirections du serveur Nextcloud sont vérifiées de la même façon. Seules les adresses `http://` et `https://` sont acceptées.

Les adresses d’un réseau privé - votre réseau local (`192.168.x.x`, `10.x.x.x`), un réseau Docker comme `http://nextcloud` dans le même projet Compose, une adresse Tailscale (`100.64.0.0/10`) ou une adresse locale unique IPv6 - sont autorisées, car c’est là que vivent la plupart des instances Nextcloud auto-hébergées.

| Variable | Clé `.env` | Valeur par défaut | Ce qu’elle fait |
| --- | --- | --- | --- |
| `NEXTCLOUD_ALLOW_PRIVATE_ADDRESSES` | `nextcloudAllowPrivateAddresses` | `true` | Mettez-la à `false` si les utilisateurs de votre instance ne doivent pouvoir se connecter qu’à des serveurs Nextcloud sur Internet public, par exemple quand vous hébergez LibrePhotos pour des personnes que vous ne connaissez pas et que vous ne voulez pas qu’elles atteignent quoi que ce soit sur votre réseau local. |
| `NEXTCLOUD_CA_BUNDLE` | `nextcloudCaBundle` | _(vide)_ | <Since version="1.4.0" /> Chemin, dans le conteneur, d’un fichier PEM contenant les certificats avec lesquels vérifier les serveurs Nextcloud, pour un Nextcloud avec un certificat auto-signé ou émis par votre propre autorité de certification. Vide, cela signifie les autorités de certification publiques. Avec un chemin défini, seuls les certificats du fichier sont approuvés pour Nextcloud, et un fichier manquant ou illisible arrête la navigation et les analyses avec un message qui nomme cette variable. La vérification des certificats ne peut pas être désactivée. Voir [Nextcloud avec un certificat auto-signé](../user-guide/library.md#nextcloud-with-a-self-signed-certificate). |

Un Nextcloud sur la même machine que LibrePhotos ne peut pas être atteint comme `localhost` ; utilisez le nom de son service Docker, ou `host.docker.internal` pour un Nextcloud qui tourne directement sur l’hôte.

## Adresse des services internes {#internal-service-address}

Le backend parle à ses services d’aide (miniatures, métadonnées, visages, étiquettes, légendes, OCR, recherche) en HTTP à l’intérieur du conteneur. Ils n’ont aucune authentification : ils écoutent donc uniquement sur `127.0.0.1` et ne sont pas accessibles depuis l’extérieur du conteneur.

| Variable | Valeur par défaut | Ce qu’elle fait |
| --- | --- | --- |
| `SERVICE_HOST` | `127.0.0.1` | Adresse sur laquelle écoutent les services d’aide. Le backend les appelle toujours sur `127.0.0.1` : il y a donc rarement une raison de la changer ; toute autre valeur expose des services sans authentification à tout ce qui peut atteindre cette adresse. |

<Since version="1.4.0" /> Chaque service d’aide a son propre port. Dans Docker, rien d’autre ne tourne dans le conteneur : ils n’ont donc jamais besoin d’être déplacés. Sur la version [Windows autonome](windows-standalone.md) et les autres installations sans Docker, un autre programme du PC peut déjà utiliser l’un d’eux ; le service ne peut alors pas démarrer, le journal et la liste **Services** de la zone d’administration nomment le programme qui occupe le port, et l’une de ces variables déplace le service vers un port libre. Réglez-la pour tout le backend (chaque processus la lit), pas pour un seul service.

| Variable | Valeur par défaut | Service |
| --- | --- | --- |
| `SIDECAR_PORT_IMAGE_SIMILARITY` | `8002` | Photos similaires et deuxième étape de la recherche sémantique |
| `SIDECAR_PORT_THUMBNAIL` | `8003` | Miniatures des fichiers RAW |
| `SIDECAR_PORT_FACE_RECOGNITION` | `8005` | Détection et reconnaissance des visages |
| `SIDECAR_PORT_IMAGE_CAPTIONING` | `8007` | Légendes |
| `SIDECAR_PORT_EXIF` | `8010` | Lecture et écriture des métadonnées (ExifTool) |
| `SIDECAR_PORT_TAGS` | `8011` | Étiquettes et embeddings de recherche (OpenCLIP) |
| `SIDECAR_PORT_OCR` | `8012` | Reconnaissance de texte |
| `SIDECAR_PORT_NATURE` | `8013` | <Since version="1.9.0" /> Animaux et plantes (pack nature, BioCLIP 2) |

Une valeur qui n’est pas un numéro de port entre 1 et 65535 arrête le backend avec un message qui nomme la variable. <Since version="1.7.0" /> Les services de visages supplémentaires écoutent sur `SIDECAR_PORT_FACE_RECOGNITION` plus 100, 200, ... jusqu’à 700 (voir [Visages en parallèle](cpu-and-memory.md#faces-in-parallel)) ; si l’un de ces ports est celui d’un autre service, le backend s’arrête avec un message qui nomme les deux.

## Versions précédentes {#earlier-versions}

Comment les anciennes versions se comportaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.7.0**

- [Limites de débit de connexion](#sign-in-rate-limits) : les fichiers Compose ne transmettaient pas les débits depuis `.env`, et seules les valeurs par défaut s’y appliquaient.
- [Origines de confiance pour l’administration Django](#trusted-origins-for-the-django-admin) : seule l’[image unifiée](unified-deployment.md) servait les styles de l’administration ; dans les autres installations, elle s’affichait sans eux.

**Jusqu’à la 1.4.0**

- [Sessions de connexion](#sign-in-sessions) : il n’y avait pas de **Se souvenir de moi** : chaque connexion dans le navigateur se terminait à la fermeture du navigateur ou après `REFRESH_TOKEN_DAYS`.

**Jusqu’à la 1.3.0**

- [Limites de débit de connexion](#sign-in-rate-limits) : seule la demande de réinitialisation du mot de passe était limitée en débit.
- [Cookies de connexion sécurisés](#secure-auth-cookies) : les cookies de connexion n’étaient jamais `Secure`.

**Avant la 1.2.0**

- [Origines de confiance pour l’administration Django](#trusted-origins-for-the-django-admin) : la valeur entière comptait comme une seule origine, si bien qu’une liste séparée par des virgules ne fonctionnait qu’avec l’[image unifiée](unified-deployment.md).
- [Adresse des services internes](#internal-service-address) : les services d’aide écoutaient sur `0.0.0.0`.
