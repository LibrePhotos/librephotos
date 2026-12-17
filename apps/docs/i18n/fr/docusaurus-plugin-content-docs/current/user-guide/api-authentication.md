---
id: api-authentication
title: Authentification de l’API
sidebar_label: Authentification de l’API
description: Comment s’authentifier auprès de l’API LibrePhotos (JWT et authentification Basic)
sidebar_position: 24
---

LibrePhotos protège la plupart des points d’accès de l’API et exige une authentification par défaut. Si vous recevez des réponses 401 Unauthorized ou 403 Forbidden en appelant des points d’accès de l’API, vous devez probablement vous authentifier avec l’une des méthodes prises en charge ci-dessous.

### Méthodes d’authentification {#authentication-methods}

- JWT (recommandé) : obtenez un jeton d’accès de courte durée via `/api/auth/token/obtain/` et présentez-le comme jeton Bearer. Les points d’accès d’obtention et de renouvellement définissent aussi un cookie `jwt` en `HttpOnly` que le navigateur peut réutiliser (voir [Attributs des cookies](#cookie-flags)).
- Authentification Basic : pour des scripts simples ou des tests en local, vous pouvez utiliser l’authentification HTTP Basic. N’utilisez pas l’authentification Basic sur des réseaux non fiables.

L’authentification par session n’est pas activée pour les points d’accès de l’API. L’interface utilise JWT en coulisses, pas les sessions de Django.

### Obtenir un jeton d’accès JWT {#obtain-a-jwt-access-token}

Demandez un jeton d’accès avec votre nom d’utilisateur et votre mot de passe LibrePhotos :

```bash
curl -X POST "http://<backend>/api/auth/token/obtain/" \
  -H 'Content-Type: application/json' \
  -d '{"username":"myuser","password":"mypassword"}'
```

Vous recevez une réponse JSON avec des jetons `access` et `refresh`. La réponse définit aussi un cookie `jwt` avec le jeton d’accès, pour l’usage dans un navigateur.

Exemple de réponse :

```json
{
  "refresh": "<refresh_token>",
  "access": "<access_token>"
}
```

Renouvelez le jeton d’accès à son expiration avec :

```bash
curl -X POST "http://<backend>/api/auth/token/refresh/" \
  -H 'Content-Type: application/json' \
  -d '{"refresh":"<refresh_token>"}'
```

Les jetons d’accès sont de courte durée et expirent après 5 minutes ; les jetons de renouvellement sont valables 7 jours par défaut. Le renouvellement ne renvoie qu’un nouveau jeton `access` : continuez donc à réutiliser le même jeton `refresh` jusqu’à son expiration. Un script de longue durée doit se renouveler au moins toutes les 5 minutes, ou simplement réessayer une fois sur `/api/auth/token/refresh/` chaque fois qu’un appel renvoie 401. La durée de vie du jeton d’accès est fixe ; celle du jeton de renouvellement peut être modifiée avec la variable d’environnement `REFRESH_TOKEN_DAYS` sur le conteneur du backend.

<Since version="1.5.0" /> Ajoutez `"remember_me": true` à la requête d’obtention pour avoir un jeton de renouvellement qui dure `REMEMBER_ME_DAYS` (30 par défaut), comme le fait la case **Se souvenir de moi** de la page de connexion. Ses jetons portent une revendication `remember_until` avec l’expiration du jeton de renouvellement, les réponses d’obtention et de renouvellement donnent au cookie `jwt` un `Max-Age` correspondant, et l’application web fait de même pour ses cookies `access` et `refresh`. Avec `REMEMBER_ME_DAYS=0`, l’option est ignorée. Voir [Sessions de connexion](../installation/sign-in-and-security.md#sign-in-sessions).

<Since version="1.9.0" /> Une application qui conserve son jeton de renouvellement, comme l’application de bureau, peut renouveler sa connexion au lieu de redemander le mot de passe. Elle ajoute `"renewable": true` à la requête d’obtention (ou à `/api/auth/sso/mobile/token/`) ; seule une telle connexion peut effectuer une rotation. Elle ajoute ensuite `"rotate": true` à une requête de renouvellement : la réponse contient aussi un nouveau jeton `refresh`, qui dure aussi longtemps qu’une nouvelle connexion du même type (`REFRESH_TOKEN_DAYS`, ou `REMEMBER_ME_DAYS` pour une connexion mémorisée), et le jeton envoyé est mis sur liste noire. Gardez le nouveau et abandonnez l’ancien. Pour toute autre connexion, `rotate` est ignoré et la réponse ne contient qu’un jeton `access`. Une connexion renouvelée garde son `sign_in_id` et son heure de connexion, un changement de mot de passe y met toujours fin, et se déconnecter avec l’un de ses jetons met fin à toute la connexion, y compris pour un jeton dont la réponse n’est jamais arrivée.

Le serveur conserve une ligne par connexion renouvelable pour repérer un jeton utilisé de nouveau après avoir été remplacé par une rotation. Si la réponse à une rotation est perdue, renvoyez le même jeton dans la minute qui suit cette rotation : le serveur renvoie de nouveau le même nouveau jeton de renouvellement, avec un jeton d’accès frais. Les nouvelles tentatives ne prolongent pas la minute. Toute autre utilisation d’un jeton remplacé, par une rotation ou par un renouvellement simple, met fin à toute la connexion, car quelqu’un d’autre en détient peut-être une copie ; l’application doit alors se reconnecter. Effectuez donc les rotations une requête à la fois et gardez ensemble le nouveau jeton et le jeton d’accès. L’application de bureau effectue la rotation quand il reste moins d’un tiers de la durée de vie du jeton de renouvellement : un client utilisé au moins tous les deux jours (avec les 7 jours par défaut) n’a donc jamais à se reconnecter.

### Les noms d’utilisateur ignorent la casse {#usernames-ignore-case}

Chaque façon de se connecter trouve un compte quelle que soit la casse du nom d’utilisateur : le point d’accès des jetons, l’authentification Basic et l’administration de Django. Le compte portant exactement ce nom est essayé en premier, puis tous les autres comptes de ce nom, celui en minuscules avant le plus ancien, jusqu’à ce que le mot de passe convienne (`AnyCaseUsernameBackend`). Deux noms sont identiques quand ils sont égaux après normalisation Unicode NFKC et passage en minuscules : `Jürgen` et `JÜRGEN` sont donc aussi un même nom, sur PostgreSQL comme sur SQLite. Les tentatives échouées avec des écritures différentes d’un même nom comptent dans la même limite.

<Since version="1.8.0" /> `POST /api/user/` (inscription, première configuration et ajout d’un utilisateur par un administrateur) et un nouveau `username` dans `PATCH /api/manage/user/<id>/` enregistrent le nom en minuscules : le `username` de la réponse peut donc différer de celui que vous avez envoyé. Un nom qu’un autre compte possède, quelle que soit la casse, renvoie 400 avec l’erreur sur `username`. Renvoyer à l’identique le nom actuel d’un utilisateur le laisse tel quel. Jusqu’à la 1.7.0, l’inscription et le renommage comparaient le nom exact et l’enregistraient tel qu’envoyé.

<Since version="1.8.0" /> `POST /api/user/` n’a besoin que de `password` et `first_name`. Sans `username`, le serveur en fabrique un à partir du nom (`username_for` dans `api/accounts/usernames.py`, sous le même verrou que chaque inscription) et le renvoie dans la réponse : `{"first_name": "Heinz", "last_name": "Müller", "password": "..."}` répond donc avec `"username": "heinz"`. `email` et `last_name` peuvent être omis. Jusqu’à la 1.7.0, les cinq étaient obligatoires.

<Since version="1.8.0" /> Le champ `username` d’une connexion accepte aussi le nom complet d’un compte (`first_name` et `last_name`, séparés par une espace, quelle que soit la casse) quand aucun nom d’utilisateur ne correspond. Quand deux comptes actifs portent ce nom, celui dont le mot de passe a été envoyé se connecte ; quand les deux l’ont, ou que plus de deux comptes portent ce nom, personne ne se connecte. Les tentatives échouées sont limitées par adresse du client et par premier nom saisi (`sign_in_identity` dans `api/accounts/usernames.py`) : `heinz` et `Heinz Müller` partagent donc une limite, qu’un tel compte existe ou non. Avec l’authentification Basic, une connexion réussie avec un nom que deux comptes partagent compte aussi comme une tentative.

<Since version="1.8.0" /> `GET /api/firsttimesetup/` indique aussi ce qui s’exécute là : `installation` vaut `windows_installed`, `windows_zip`, `macos` ou `server` (Docker et code source).

<Since version="1.8.0" /> Les points d’accès sous `/api/own-computer/` appartiennent aux applications Windows et Mac et à leur utilisation [sans mot de passe](../development/contribution/backend/without-password.md). Ils sont destinés à la page de connexion sur l’ordinateur qui exécute LibrePhotos, pas aux scripts : un compte sans mot de passe n’a d’accès à l’API que par la fenêtre que le programme a ouverte. Docker répond `409 not_supported`.

Le code qui crée ou renomme un compte appelle `hold_signups()` dans sa transaction, puis `is_taken()` et `new_username()` de `api/accounts/usernames.py` ; le modèle est `verification/auth/UsernameCase.tla`.

### Révoquer un jeton de renouvellement (déconnexion) {#revoke-a-refresh-token-logout}

Pour invalider un jeton de renouvellement, à la déconnexion ou pour en révoquer un que vous pensez compromis, mettez-le sur liste noire :

```bash
curl -X POST "http://<backend>/api/auth/token/blacklist/" \
  -H 'Content-Type: application/json' \
  -d '{"refresh":"<refresh_token>"}'
```

Aucun en-tête `Authorization` n’est nécessaire : le jeton de renouvellement est lui-même l’identifiant. En cas de succès, vous obtenez un HTTP 200 avec un corps JSON vide. La mise sur liste noire empêche le jeton de renouvellement de produire de nouveaux jetons d’accès, mais tout jeton d’accès qu’il a déjà émis reste valable jusqu’à son expiration (5 minutes par défaut) : la révocation n’est donc pas instantanée. C’est le même point d’accès que l’interface web appelle quand vous vous déconnectez.

La réponse efface aussi les cookies `jwt`, `access` et `refresh`, quelle que soit la réponse de la liste noire : un jeton de renouvellement déjà sur liste noire (401), expiré, ou absent du corps (400) déconnecte quand même le navigateur. L’application web appelle ce point d’accès à chaque déconnexion, car le cookie `jwt` est en `HttpOnly` et seul le serveur peut le supprimer. Effacer le cookie ne révoque pas le jeton d’accès qu’il contient : une copie prise avant la déconnexion continue de fonctionner jusqu’à son expiration.

<Since version="1.4.0" /> Jusqu’à la 1.3.0, le point d’accès ne faisait que mettre le jeton sur liste noire et l’interface web supprimait elle-même les cookies.

<Since version="1.8.0" /> Une session prend fin quand le mot de passe du compte change. Chaque jeton de renouvellement porte une revendication `password_fingerprint`, un hachage à clé du hachage du mot de passe enregistré, et chaque jeton d’accès produit à partir de lui copie cette revendication. `/api/auth/token/refresh/` répond 401 quand la revendication ne correspond plus au compte, tout comme chaque requête authentifiée avec un tel jeton d’accès (`Authorization: Bearer` ou le cookie `jwt`), avec le code `password_changed`. Un jeton antérieur au changement, ou issu d’une connexion avec l’ancien mot de passe encore en cours quand le mot de passe a changé, cesse donc de fonctionner aussitôt, quelle que soit la façon dont le mot de passe a changé (`manage.py changepassword` compris). En outre, `/api/auth/password/reset/confirm/`, un `PATCH` de `/api/user/<id>/` avec un nouveau `password`, `/api/manage/user/<id>/` pour quelqu’un d’autre, et `manage.py createuser --update` et `createadmin --update` mettent sur liste noire les jetons de renouvellement du compte. Envoyer le mot de passe que le compte a déjà ne change rien. Un jeton de renouvellement d’un compte supprimé répond aussi 401.

<Since version="1.8.0" /> Pour changer votre propre mot de passe ou votre adresse e-mail avec `PATCH /api/user/<id>/`, envoyez votre mot de passe actuel comme `current_password` ; sans lui, la réponse est 400 avec le code `current_password_required`, et avec un mot de passe erroné, 400 avec `current_password_incorrect`. Les mots de passe actuels erronés ont un budget propre par connexion, quelle que soit l’adresse d’où ils viennent (`CURRENT_PASSWORD_THROTTLE_RATE`, 10 par heure), et un budget plus large pour l’ensemble du compte (`CURRENT_PASSWORD_ACCOUNT_THROTTLE_RATE`, 30 par heure). Une connexion est la session d’où vient un jeton : les jetons qu’une connexion et ses renouvellements émettent portent la même revendication `sign_in_id`. Une fois un budget épuisé, la réponse est 429, même pour le bon mot de passe, jusqu’à ce que la fenêtre avance ; les autres connexions du compte peuvent encore effectuer le changement tant que le budget du compte n’est pas épuisé lui aussi. Seuls les mots de passe erronés sont comptés, et ils ne comptent pas dans la limite de connexion, ni les connexions dans la leur. Le champ `has_password` de `/api/user/<id>/` indique si le compte a un mot de passe à lui. Un compte sans mot de passe à lui (un compte qui ne s’est jamais connecté que par SSO) n’a rien avec quoi confirmer : il ne peut donc changer son mot de passe ou son adresse e-mail que dans les 10 minutes qui suivent sa connexion ; plus tard, la réponse est 403 avec le code `reauthentication_required`, et se reconnecter règle le problème. Quand le mot de passe change entre la vérification et l’enregistrement (un lien de réinitialisation utilisé au même moment), le changement est refusé avec 409 et le code `password_changed`. Un administrateur qui modifie les informations d’un autre utilisateur n’en a pas besoin, et `/api/manage/user/<id>/` refuse les modifications de votre propre mot de passe ou adresse e-mail (code `use_profile`). La réponse à un changement de votre propre mot de passe définit de nouveaux cookies `jwt`, `access` et `refresh`, que l’application web récupère, si bien que le navigateur qui a fait le changement reste connecté ; la nouvelle session prend fin quand l’ancienne l’aurait fait, « Se souvenir de moi » compris. Un client qui ne lit pas les cookies se reconnecte avec le nouveau mot de passe, comme le fait l’application mobile. Django rehache un mot de passe à la connexion suivante quand une mise à jour de Django augmente le coût du hachage ; cela met aussi fin une fois aux autres sessions du compte.

<Since version="1.8.0" /> Les jetons émis avant la 1.8.0 ne portent aucune empreinte : ils sont acceptés, et un changement de mot de passe n’y met fin que par la liste noire. Cette exception disparaît dans la première version publiée `REMEMBER_ME_DAYS` (30 par défaut) jours ou plus après la 1.8.0, quand le dernier de ces jetons a expiré.

### Appeler les API avec le jeton d’accès JWT {#call-apis-using-the-jwt-access-token}

Placez le jeton dans l’en-tête `Authorization` :

```bash
curl -H 'Authorization: Bearer <access_token>' \
  "http://<backend>/api/photos/"
```

Dans un navigateur, le cookie `jwt` défini par les points d’accès d’obtention et de renouvellement est envoyé automatiquement : c’est ainsi que les requêtes `<img>` et `<video>` pour les médias s’authentifient. Pour les points d’accès JSON standard, l’interface ajoute un en-tête `Authorization: Bearer`, exactement comme le ferait un script, et ces points d’accès ignorent le cookie. Quelques points d’accès acceptent aussi le cookie : voir [Points d’accès qui acceptent aussi le cookie `jwt`](#endpoints-that-also-accept-the-jwt-cookie) ci-dessous.

### Points d’accès qui acceptent aussi le cookie `jwt` {#endpoints-that-also-accept-the-jwt-cookie}

Ces points d’accès acceptent un en-tête `Authorization: Bearer <access_token>` comme tous les autres, et se rabattent sur le cookie `jwt` quand il n’y a pas d’en-tête Bearer. Quand les deux sont envoyés, l’en-tête l’emporte :

- Fichiers multimédias : `GET /media/photos/<image_hash>` (originaux), ainsi que les chemins des miniatures, des miniatures carrées, des recadrages de visage, des avatars et des médias intégrés (`/media/thumbnails_big/...`, `/media/square_thumbnails/...`, `/media/faces/...`, `/media/avatars/...`, `/media/embedded_media/...`) et les archives générées sur `/media/zip/<name>`. L’authentification Basic (`curl -u user:pass`) fonctionne aussi ici.
- Envois par morceaux : `POST /api/upload/` et `POST /api/upload/complete/`.

Les médias d’un album public ou partagé actif, et les photos rendues publiques, sont servis sans aucun identifiant. Un cookie expiré ou autrement inutilisable compte ici comme une absence d’identifiant : les médias publics sont toujours servis, et tout le reste répond 403 avec un en-tête `X-Media-Error: authentication`, qui vous invite à vous reconnecter. Un *en-tête* Bearer invalide répond 401, comme sur tous les autres points d’accès.

:::note
Les versions antérieures à la 1.2.0 ne lisent que le cookie sur les points d’accès des médias et y ignorent l’en-tête. Le cookie fonctionne sur toutes les versions.
:::

Depuis un script, récupérez le cookie quand vous obtenez le jeton et renvoyez-le :

```bash
curl -c cookies.txt -X POST "http://<backend>/api/auth/token/obtain/" \
  -H 'Content-Type: application/json' \
  -d '{"username":"myuser","password":"mypassword"}'

curl -b cookies.txt "http://<backend>/media/photos/<image_hash>" -o photo.jpg
```

ou envoyez-le explicitement avec `-H "Cookie: jwt=<access_token>"`. Le cookie contient le jeton d’accès de courte durée : renouvelez-le donc comme vous renouvelez le jeton de l’en-tête.

### Attributs des cookies {#cookie-flags}

Le backend définit ces cookies :

| Cookie | Défini par | Attributs |
| --- | --- | --- |
| `jwt` | `/api/auth/token/obtain/`, `/api/auth/token/refresh/`, la connexion SSO, la réponse à un changement de votre propre mot de passe | `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` (voir ci-dessous) |
| `access`, `refresh` | la connexion SSO et la réponse à un changement de votre propre mot de passe (`renew_session`) ; l’application web les définit elle-même après une connexion par mot de passe et un renouvellement | `SameSite=Lax`, `Path=/`, `Secure` (voir ci-dessous) ; pas `HttpOnly`, car l’application web les lit pour les envoyer comme jetons Bearer |

Ce sont des cookies de session, que le navigateur supprime à sa fermeture, sauf après une connexion avec `remember_me` : ils reçoivent alors un `Max-Age` qui se termine avec le jeton de renouvellement. `HttpOnly` tient le cookie `jwt` à l’écart des scripts de la page ; seul le serveur le lit. `SameSite=Lax` envoie quand même les cookies lors des navigations de premier niveau et des requêtes `<img>` et `<video>` du même site, ce qui suffit aux points d’accès des médias, et les écarte des requêtes déclenchées par d’autres sites. Les ports ne comptent pas : une application web sur `localhost:3000` et un backend sur `localhost:8001` sont donc le même site.

Les cookies sont `Secure` (envoyés uniquement en HTTPS) quand la requête a atteint le backend en HTTPS, ou quand `AUTH_COOKIE_SECURE` est activé. Derrière le proxy fourni, le backend voit toujours du HTTP simple, même quand votre propre proxy placé devant lui termine le TLS : il ne fait pas confiance à un schéma transmis (le `SECURE_PROXY_SSL_HEADER` de Django n’est pas défini). Si vos utilisateurs n’accèdent à LibrePhotos qu’en HTTPS, définissez `AUTH_COOKIE_SECURE=1` ; voir [Cookies d’authentification sécurisés](../installation/sign-in-and-security.md#secure-auth-cookies). Laissez-le désactivé quand l’installation est aussi accessible en HTTP simple, par exemple sur le réseau local : les navigateurs refusent un cookie `Secure` dans ce cas, et les médias cesseraient de se charger.

<Since version="1.4.0" /> Jusqu’à la 1.3.0, les cookies n’avaient pas d’attribut `HttpOnly`, `SameSite` ou `Secure`.

### Appeler les API avec l’authentification Basic (facultatif) {#call-apis-using-basic-auth-optional}

```bash
curl -u myuser:mypassword "http://<backend>/api/photos/"
```

L’authentification Basic fonctionne sur les points d’accès DRF standard et sur les points d’accès des médias, mais pas sur les envois par morceaux.

Chaque requête avec authentification Basic est une vérification de mot de passe : les mauvais mots de passe comptent donc dans la même limite que la connexion (`AUTH_THROTTLE_RATE`, par adresse et par nom d’utilisateur ; voir [Limites de débit des connexions](../installation/sign-in-and-security.md#sign-in-rate-limits)). Une fois la limite atteinte, les requêtes avec ce nom d’utilisateur depuis cette adresse répondent 429 Too Many Requests avec un en-tête `Retry-After`, même avec le bon mot de passe, jusqu’à ce que la fenêtre avance. Les requêtes avec le bon mot de passe ne sont pas comptées : un script peut donc envoyer ses identifiants à chaque requête.

<Since version="1.4.0" /> Jusqu’à la 1.3.0, les mauvais mots de passe Basic n’étaient pas limités en débit.

### Points d’accès utiles {#helpful-endpoints}

Ces routes ne sont enregistrées que lorsque le backend s’exécute avec `DEBUG=1` (versions de développement). Le déploiement docker-compose standard s’exécute avec `DEBUG=0`, où elles renvoient toutes 404 :

- Aide de l’API : `http://<backend>/api/help` : un JSON structuré avec des instructions d’authentification et des exemples de commandes `curl`.
- Schéma : `http://<backend>/api/schema`
- Swagger UI : `http://<backend>/api/swagger`
- Redoc : `http://<backend>/api/redoc`

Pour la même raison, l’indice `auth` supplémentaire que les versions de développement ajoutent au corps d’une erreur 401/403 n’est pas présent sur une installation de production : un 401 de production ne vous renverra donc pas vers `/api/help`.

Sans version de développement, lisez le schéma OpenAPI dans le dépôt : [`apps/backend/openapi.json`](https://github.com/LibrePhotos/librephotos/blob/dev/apps/backend/openapi.json) est généré à partir du code et tenu à jour par la CI (sur la branche `dev` ; toutes les versions depuis la 1.4.0 l’ont aussi). Chargez-le dans n’importe quel visualiseur OpenAPI, comme le Swagger Editor.

### Réponses d’erreur {#error-responses}

Chaque erreur de l’API (un statut de 400 ou plus) a le même corps JSON :

```json
{
  "errors": [{ "field": "new_password", "message": "This password is too short.", "code": "weak_password" }]
}
```

- `field` nomme le champ de la requête en cause, ou vaut `non_field_errors` ou `detail` quand l’erreur concerne la requête dans son ensemble.
- `message` est destiné aux personnes et peut changer d’une version à l’autre. Ne le comparez pas dans du code.
- `code` est destiné aux programmes. La plupart des erreurs portent les codes génériques de DRF (`invalid`, `not_found`, `permission_denied`, `not_authenticated`, `parse_error`, `throttled`) ; celles auxquelles un client doit réagir ont les leurs :

| Code                  | Statut | Point d’accès                                               | Signification                                                                                                                               |
| --------------------- | ------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `invalid_cursor`      | 400    | `/api/sync/*`                                               | Le `cursor` ne peut pas être décodé.                                                                                                        |
| `cursor_expired`      | 410    | `/api/sync/*`                                               | <Since version="1.8.0" /> Le curseur a été émis il y a plus de 90 jours, avant le journal des suppressions (jusqu’à la 1.7.0 : sa dernière ligne avait été modifiée à ce moment-là) ; récupérez de nouveau sans curseur. |
| `weak_password`       | 400    | `/api/auth/password/reset/confirm/`                         | Les validateurs de mot de passe ont refusé le nouveau mot de passe ; le lien reste valable.                                                 |
| `invalid_reset_link`  | 400    | `/api/auth/password/reset/confirm/`                         | Le lien a déjà été utilisé, a expiré ou a été altéré.                                                                                       |
| `not_this_computer`   | 403    | `POST /api/own-computer/*` | <Since version="1.8.0" /> La requête ne vient pas directement de l’ordinateur qui exécute LibrePhotos. |
| `key_refused`         | 403    | `POST /api/own-computer/enter/` | <Since version="1.8.0" /> La clé de la fenêtre a déjà été utilisée, est trop ancienne, ou un mot de passe est désormais nécessaire. |
| `password_first`      | 409    | `POST /api/own-computer/devices/`, points d’accès qui créent un utilisateur | <Since version="1.8.0" /> Le premier compte n’a pas encore de mot de passe. Il lui en faut un avant que quiconque d’autre entre. |
| `model_downloading`   | 503    | `/api/photosedit/generateim2txt/`                           | Le modèle de légendes est en cours de téléchargement ; réessayez après les secondes indiquées par `Retry-After`.                            |
| `email_send_failed`   | 502    | `/api/email-config/test/`                                   | Le serveur de messagerie a refusé l’e-mail de test ; `message` est sa propre réponse.                                                       |
| `job_start_failed`    | 500    | points d’accès de tâches (`/api/scanphotos/`, `/api/trainfaces/`, ...) | La tâche d’arrière-plan n’a pas pu être mise en file d’attente.                                                                  |
| `job_already_running` | 409    | points d’accès de tâches (`/api/scanphotos/`, `/api/trainfaces/`, ...) | Une tâche de ce type est déjà en file d’attente ou en cours pour vous ou, pour une tâche portant sur tout le serveur, pour n’importe qui ; ou une analyse de votre part est refusée pendant qu’un déplacement ou un renommage de vos photos est en cours, et inversement. L’entrée porte aussi le `job_id` de cette tâche ; suivez-la au lieu d’en lancer une autre. |
| `selection_changed`   | 409    | `DELETE /api/photosedit/delete/`                            | <Since version="1.8.0" /> Avec `select_all` et `expected_count`, la requête (uniquement les photos mises dans la corbeille à `trashed_before` ou avant, le `snapshot_at` de la liste de la corbeille de `GET /api/days/?in_trashcan=true`) correspond à un autre nombre de photos que `expected_count` ; rien n’a été supprimé. L’entrée porte le `count` et le `snapshot_at` actuels sous forme de chaînes ; envoyez-les comme `expected_count` et `trashed_before` pour supprimer ces photos. |
| `queue_busy`          | 409    | points d’accès de tâches | Une tâche portant sur tout le serveur, démarrée par quelqu’un d’autre et que vous ne pouvez pas ouvrir, est en cours. L’entrée ne porte pas de `job_id` : relancez la vôtre quand elle sera terminée. |

Les versions de développement ajoutent une entrée supplémentaire avec le `field` `auth` (code `authentication_help`) à un 401 ou un 403 ; lisez la première entrée. Les requêtes de fichiers multimédias (`/media/...`) font exception : elles répondent sans corps, comme décrit plus haut.

<Since version="1.4.0" /> Jusqu’à la 1.3.0, un second démarrage d’une tâche encore en file d’attente la remettait en file au lieu de répondre `job_already_running`, et la détection des doublons et des piles (`/api/duplicates/detect`, `/api/stacks/detect/`) répondait sans `job_id`. De nombreux points d’accès répondaient les erreurs sous la forme `{"error": "..."}` ou `{"status": false, "message": "..."}`, les entrées n’avaient pas de `code`, et trois échecs (un entraînement des visages impossible à mettre en file, le téléchargement du modèle de légendes et un e-mail de test refusé) répondaient par un 200.

### Dépannage des 401/403 {#troubleshooting-401403}

- Assurez-vous d’inclure `Authorization: Bearer <access_token>` ou d’utiliser l’authentification Basic.
- Vérifiez que le jeton d’accès est à jour ; renouvelez-le si nécessaire.
- Un 403 de `/media/...` avec un en-tête `X-Media-Error: authentication` signifie que la requête n’avait aucun identifiant utilisable : envoyez un jeton Bearer ou un cookie `jwt` à jour (voir [Points d’accès qui acceptent aussi le cookie `jwt`](#endpoints-that-also-accept-the-jwt-cookie)). Un 404 à cet endroit signifie que vous êtes connecté mais que vous n’avez pas le droit de voir cette photo. <Since version="1.8.0" /> Un 404 avec `X-Media-Error: drive_not_connected` signifie que le disque contenant le fichier n’est pas connecté : réessayez quand il l’est. Avec `X-Media-Error: another_drive`, un autre disque se trouve là à sa place.
- Si vous testez en cross-origin depuis une interface séparée, assurez-vous que CORS et les identifiants sont correctement configurés et que les cookies sont autorisés si vous vous appuyez sur le cookie `jwt`.
