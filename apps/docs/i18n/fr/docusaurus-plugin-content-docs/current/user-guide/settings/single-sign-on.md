---
title: "Connexion unique (OIDC)"
description: "Permettre aux gens de se connecter avec Keycloak, Authentik, Authelia, Zitadel, Google ou tout autre fournisseur OpenID Connect"
sidebar_position: 2
---

LibrePhotos peut confier la connexion à un fournisseur d’identité externe qui
parle **OpenID Connect** : Keycloak, Authentik, Authelia, Zitadel, Okta, Google,
Entra ID, etc. Une fois que le fournisseur a confirmé l’identité d’une personne,
LibrePhotos ouvre sa propre session normale, donc tout ce qui suit se comporte
exactement comme pour une connexion par mot de passe.

La connexion par nom d’utilisateur et mot de passe continue de fonctionner à côté.
Activer le SSO ne retire à personne sa manière actuelle de se connecter.

## Ce qu’il faut avant de commencer {#what-you-need-before-starting}

- **L’URL publique de votre serveur**, définie dans la variable d’environnement
  `FRONTEND_BASE_URL` (par exemple `https://photos.example.com`). Celle-ci n’est
  pas facultative. Le reverse proxy placé devant le backend réécrit l’en-tête
  `Host`, donc LibrePhotos ne peut vraiment pas déduire sa propre adresse publique
  d’une requête entrante : il faut la lui dire. Sans elle, le bouton de connexion
  signale que le SSO n’est pas entièrement configuré.
- **Un fournisseur d’e-mail configuré** dans les paramètres du site, *si* vous
  voulez que LibrePhotos crée des comptes à la première connexion. Voir la page des
  paramètres e-mail. Sans e-mail configuré, LibrePhotos ne crée pas de comptes via
  le SSO, car il n’a aucun moyen d’agir sur l’affirmation du fournisseur selon
  laquelle une adresse est vérifiée.

## Enregistrer LibrePhotos auprès de votre fournisseur d’identité {#registering-librephotos-with-your-identity-provider}

Créez un **client confidentiel** (avec un secret client) chez votre fournisseur et
donnez-lui cette URI de redirection :

```
https://your-librephotos-url/api/accounts/oidc/<provider_id>/login/callback/
```

`<provider_id>` est un nom court que vous choisissez à l’étape suivante : `keycloak`,
`authentik`, `google`, comme vous voulez. Il doit correspondre exactement.

Notez l’identifiant client, le secret client et l’**URL de l’émetteur** du
fournisseur (celle dont le document `/.well-known/openid-configuration` le décrit).

## Informer LibrePhotos du fournisseur {#telling-librephotos-about-the-provider}

Dans l’administration Django (`/api/django-admin/`), sous **Social applications**, ajoutez-en une :

| Champ | Valeur |
| --- | --- |
| Provider | **OpenID Connect** |
| Provider ID | le `<provider_id>` que vous avez utilisé dans l’URI de redirection |
| Name | ce que le bouton de connexion doit afficher, si vous ajoutez plusieurs fournisseurs |
| Client id | de votre fournisseur |
| Secret key | de votre fournisseur |
| Settings | `{"server_url": "https://your-idp/realms/example"}` : l’URL de l’émetteur |
| Sites | choisissez votre site |

Ensuite, dans l’application, ouvrez **Administration > Paramètres du site** et
trouvez le groupe **Connexion unique (SSO)**. Chaque changement est enregistré
tout de suite. <Since version="1.5.0" /> Jusqu’à la 1.4.0, ces commutateurs ne se
trouvaient que dans la page Constance de l’administration Django, sous les noms
entre parenthèses.

- **Afficher le bouton de connexion unique** (`OIDC_ENABLED`) : le commutateur
  marche/arrêt. Tant qu’il est désactivé, le bouton de connexion est masqué *et* les
  points d’accès SSO sont inactifs, donc le désactiver est un vrai moyen d’arrêter
  les connexions SSO.
- **Libellé du bouton** (`OIDC_BUTTON_LABEL`) : le texte du bouton de connexion, par
  exemple « Se connecter avec Keycloak », 64 caractères au plus. Avec plusieurs
  fournisseurs, chaque bouton affiche à la place le nom de son fournisseur.
- **Autoriser les inscriptions via la connexion unique** (`OIDC_ALLOW_SIGNUP`) : si
  une première connexion SSO peut créer un nouveau compte LibrePhotos. Désactivé par
  défaut ; demande aussi que l’e-mail soit configuré.

Le fournisseur lui-même ne s’ajoute et ne se modifie que dans l’administration
Django, comme ci-dessus. Le groupe liste les fournisseurs qu’il trouve, et avertit
sous les commutateurs quand le SSO ne peut pas encore fonctionner : aucun
fournisseur rattaché à ce site, pas d’URL publique (`FRONTEND_BASE_URL`) ou, pour
les inscriptions, pas d’e-mail configuré.

## Comment les comptes sont associés {#how-accounts-are-matched-up}

À la première connexion SSO, LibrePhotos cherche un compte existant dont l’e-mail
correspond à celui que le fournisseur indique :

- **Un seul compte correspondant, et le fournisseur dit que l’adresse est
  vérifiée** → les deux sont liés, et dès lors l’identifiant utilisateur stable du
  fournisseur identifie cette personne, tant que l’adresse du compte est approuvée
  (voir plus bas).
- **L’adresse du compte correspondant n’est pas approuvée** → refusé, et aucun
  nouveau compte n’est créé pour cette adresse. <Since version="1.8.0" /> Jusqu’à
  la 1.7.0, tout compte ayant l’adresse était lié, donc quelqu’un qui avait saisi
  l’adresse d’une autre personne dans son propre profil obtenait l’identité SSO de
  cette personne dès sa première connexion.
- **Le fournisseur n’a pas vérifié l’adresse** → refusé. Sinon, toute personne
  capable d’enregistrer votre adresse e-mail chez le fournisseur pourrait
  revendiquer votre compte.
- **Deux comptes ou plus ont la même adresse** → refusé, que les inscriptions via
  SSO soient activées ou non, car il n’y a pas de bonne réponse unique. LibrePhotos
  ne crée pas non plus un autre compte avec la même adresse.
- **Le compte correspondant est désactivé** → refusé, y compris quand il avait été
  lié avant, et aucun nouveau compte n’est créé pour son adresse. Réactivez le
  compte pour lui permettre de se connecter. <Since version="1.7.0" /> Jusqu’à la
  1.6.0, un compte désactivé était lié, et se connectait dès qu’il était réactivé.
- **Le fournisseur n’envoie aucune adresse** → refusé, car il n’y a rien à faire
  correspondre ni d’adresse vérifiée avec laquelle créer un compte.
- **Aucun compte correspondant** → un nouveau compte n’est créé que si
  `OIDC_ALLOW_SIGNUP` est activé *et* que l’e-mail est configuré. Sinon, créez
  d’abord le compte (ou faites correspondre son e-mail) et laissez l’utilisateur se
  reconnecter.

Les comptes créés via le SSO ne sont jamais administrateurs. Accordez ce droit
ensuite dans l’administration si vous le souhaitez.

<Since version="1.8.0" /> Un compte créé via le SSO n’a pas de mot de passe
LibrePhotos. Pour en définir un dans **Profil**, ou pour y changer son adresse
e-mail, l’utilisateur doit s’être connecté dans les 10 dernières minutes ; sinon
LibrePhotos lui demande d’abord de se reconnecter. Les comptes avec un mot de passe
confirment un tel changement avec leur mot de passe actuel.

<Since version="1.8.0" /> Se reconnecter passe par le fournisseur d’identité de la
manière habituelle. LibrePhotos envoie le navigateur directement chez le
fournisseur (`SOCIALACCOUNT_LOGIN_ON_GET`) et ne lui demande pas d’afficher de
nouveau sa page de connexion (pas de `prompt=login`), donc tant que le fournisseur
a encore une session dans ce navigateur, il reconnecte l’utilisateur sans rien
demander. La règle des 10 minutes protège donc contre un jeton LibrePhotos copié et
utilisé ailleurs, pas contre quelqu’un qui s’assied devant un navigateur encore
connecté chez le fournisseur. Pour fermer aussi cette brèche, faites redemander le
mot de passe par le fournisseur, ou gardez ses sessions courtes.

### Quelles adresses sont approuvées {#which-addresses-are-trusted}

<Since version="1.8.0" />

L’adresse e-mail d’un compte est approuvée pour le SSO quand :

- un administrateur l’a définie : dans l’éditeur d’utilisateur (**Administration >
  Utilisateurs**), à la création du compte (personnel inclus), ou dans
  l’administration Django ;
- c’est celle du premier administrateur, donnée à la configuration initiale jusqu’à
  la 1.7.0, ou avec `adminEmail` dans Docker ;
- le compte a été créé par une connexion SSO, ou une connexion SSO antérieure du
  même compte a indiqué cette adresse comme vérifiée.

Une adresse qu’un utilisateur saisit dans son propre **Profil** n’est pas approuvée
tant que l’un de ces cas ne se produit pas, et tout changement de l’adresse dans le
profil, même de sa casse, retire l’approbation. Les inscriptions autres que celle du
premier administrateur ne sont pas approuvées non plus. La configuration initiale ne
demande plus d’adresse : pour connecter le premier administrateur au SSO, définissez
l’adresse dans l’administration Django. Pour se porter garant d’une adresse saisie
par un utilisateur, un administrateur la change dans l’éditeur d’utilisateur : un
administrateur qui enregistre la boîte de dialogue en laissant inchangée l’adresse
saisie par l’utilisateur ne l’approuve pas, donc effacez-la, enregistrez, saisissez-la
de nouveau et enregistrez.

Les adresses correspondent quand elles sont égales à la casse des lettres A à Z
près. Les autres lettres doivent être identiques : `straße@` et `strasse@` sont des
adresses différentes, tout comme un `ı` sans point et un `i`.

La mise à jour vers la 1.8.0 décide de l’approbation des adresses que les comptes
ont déjà, selon **Autoriser l’enregistrement des utilisateurs** (Administration >
Paramètres du site) au moment de la mise à jour :

- **Désactivé** (par défaut) : toutes les adresses existantes sont approuvées. Seuls
  les administrateurs pouvaient créer des comptes, donc les adresses sont celles
  qu’ils ont données ou que les utilisateurs ont saisies dans leur propre profil,
  comme dans une installation familiale. Rien ne change pour le SSO.
- **Activé** : n’importe qui pouvait s’inscrire et saisir n’importe quelle adresse,
  donc LibrePhotos n’approuve que les adresses des administrateurs (personnel et
  superutilisateurs) et celles qu’un fournisseur d’identité a déjà indiquées comme
  vérifiées pour ce compte. Toute autre adresse existante n’est pas approuvée, y
  compris sur les comptes qu’un administrateur a créés, et sa première connexion SSO
  est refusée tant qu’elle n’est pas approuvée : un administrateur la redéfinit dans
  l’éditeur d’utilisateur comme décrit plus haut ou, pour un compte déjà lié à un
  fournisseur, une connexion SSO indique l’adresse comme vérifiée.

Les comptes déjà liés à un fournisseur continuent de se connecter dans les deux cas.

## Utiliser des comptes LDAP {#using-ldap-accounts}

LibrePhotos ne se connecte pas lui-même à un annuaire LDAP. Pointez plutôt votre
fournisseur d’identité vers l’annuaire et LibrePhotos vers le fournisseur : les gens
se connectent alors avec leur nom d’utilisateur et leur mot de passe de l’annuaire
chez le fournisseur, et LibrePhotos reçoit le résultat via OpenID Connect. Tous les
fournisseurs auto-hébergés courants savent le faire.

- **Authelia** : configurez le
  [backend d’authentification LDAP](https://www.authelia.com/configuration/first-factor/ldap/)
  (il fonctionne avec LLDAP, OpenLDAP et Active Directory), puis ajoutez LibrePhotos comme
  [client OpenID Connect](https://www.authelia.com/integration/openid-connect/introduction/).
- **Authentik** : ajoutez une
  [source LDAP](https://docs.goauthentik.io/users-sources/sources/protocols/ldap/)
  qui synchronise votre annuaire, puis un
  [fournisseur OAuth2/OpenID](https://docs.goauthentik.io/add-secure-apps/providers/oauth2/)
  avec une application pour LibrePhotos.
- **Keycloak** : dans votre realm, ajoutez une
  [fédération d’utilisateurs avec un fournisseur LDAP](https://www.keycloak.org/docs/latest/server_admin/index.html#_ldap),
  puis un
  [client OpenID Connect](https://www.keycloak.org/docs/latest/server_admin/index.html#_oidc_clients)
  confidentiel. Activez **Trust Email** sur le fournisseur LDAP, sinon Keycloak
  indique les adresses de l’annuaire comme non vérifiées et LibrePhotos les refuse.

Ce que cela signifie pour les comptes : LibrePhotos associe les gens par l’adresse
e-mail que l’annuaire contient, et seulement quand le fournisseur dit qu’elle est
vérifiée (voir [Comment les comptes sont associés](#how-accounts-are-matched-up)).
Donnez à chaque compte LibrePhotos le même e-mail que dans l’annuaire, ou activez
les inscriptions via SSO pour qu’une première connexion crée le compte.

## Application mobile {#mobile-app}

<Since version="1.9.0" /> L’[application mobile](../mobile/librephotos-mobile.md#first-login) affiche les mêmes
boutons sur son écran de connexion. Elle ouvre le fournisseur dans un navigateur à l’intérieur de l’application ; après la connexion, le
serveur envoie à l’application un code à usage unique, et l’application l’échange contre sa session. Jusqu’à la 1.7.0, l’application ne
se connectait qu’avec un nom d’utilisateur et un mot de passe.

Le code n’est envoyé qu’à une adresse d’application listée dans `MOBILE_SSO_REDIRECTS` (voir
[Variables d’environnement](../../installation/sign-in-and-security.md#mobile-sso-redirects)). La valeur par défaut,
`librephotos://`, couvre une version compilée de l’application. Dans Expo Go, l’adresse de l’application désigne l’ordinateur qui la
sert, par exemple `exp://192.168.1.20:8081/--/login` ; l’application l’affiche quand une connexion n’a pas abouti. Ajoutez-la
sans le chemin :

```
MOBILE_SSO_REDIRECTS=librephotos://,exp://192.168.1.20:8081
```

Le code ne fonctionne qu’une fois, pendant deux minutes, et seulement avec un secret qui reste dans l’application qui a
lancé la connexion, donc une copie du code ne sert à personne d’autre. Chaque adresse de la liste reçoit la confiance pour les
connexions : n’ajoutez que des adresses d’ordinateurs que vous gérez. N’importe quelle application d’un téléphone peut revendiquer le
schéma `librephotos://`, donc une application conçue pour cela sur le téléphone d’un utilisateur pourrait obtenir une session de cet
utilisateur ; laissez la variable vide pour désactiver la connexion unique dans l’application.

Un utilisateur qui ne s’est jamais connecté que par le fournisseur n’a pas de mot de passe LibrePhotos ; il peut en définir un
avec **Mot de passe oublié ?** sur la page de connexion (cela demande que l’e-mail soit configuré).

## Application de bureau {#desktop-app}

<Since version="1.9.0" /> L’[application de bureau](../desktop/server.md#signing-in) affiche les mêmes boutons dès
qu’elle a trouvé votre serveur. Elle ouvre le fournisseur dans votre navigateur habituel, jamais dans une fenêtre qui lui est propre.
Après la connexion, le serveur envoie le code à usage unique à une adresse sur l’ordinateur lui-même,
`http://127.0.0.1:<port>/sso`, où l’application écoute jusqu’à la fin de la connexion, et l’application échange le code
contre sa session comme le fait l’application mobile.

Cette adresse, `http://127.0.0.1:<port>/sso` et rien d’autre, est autorisée sans entrée dans
`MOBILE_SSO_REDIRECTS` : elle n’atteint qu’un programme de l’ordinateur sur lequel tourne le navigateur, et le code ne fonctionne
qu’avec le secret qui reste dans l’application qui a lancé la connexion. `DESKTOP_SSO_LOOPBACK=false`
désactive la connexion unique dans l’application de bureau ; un `MOBILE_SSO_REDIRECTS` vide la désactive
dans l’application mobile seulement. Voir [les variables d’environnement](../../installation/environment-variables.md).

## Quand quelque chose ne va pas {#when-something-goes-wrong}

Une tentative échouée revient à la page de connexion avec une explication. Les causes habituelles :

| Message | Quoi changer |
| --- | --- |
| Ce compte est inconnu de LibrePhotos. Demandez à un administrateur de le créer ou d’autoriser les inscriptions via SSO. | Créez le compte, ou activez `OIDC_ALLOW_SIGNUP` |
| Votre fournisseur d’identité n’a pas vérifié cette adresse e-mail : elle ne peut pas être utilisée pour se connecter. | Vérifiez l’adresse chez votre fournisseur d’identité |
| Plusieurs comptes LibrePhotos utilisent cette adresse e-mail. Demandez à un administrateur de corriger cela. | Donnez à chaque compte LibrePhotos sa propre adresse e-mail (ou effacez-la sur ceux qui ne doivent pas se connecter via SSO) |
| Le compte LibrePhotos associé à cette adresse e-mail n’a pas été confirmé pour la connexion unique. Demandez à un administrateur de définir l’adresse dans l’éditeur d’utilisateur. | Définissez l’adresse dans l’éditeur d’utilisateur en tant qu’administrateur (voir [Quelles adresses sont approuvées](#which-addresses-are-trusted)) |
| La connexion a été annulée chez votre fournisseur d’identité. | Rien à corriger : l’utilisateur a appuyé sur Annuler ou refusé l’accès. Réessayez |
| Votre fournisseur d’identité n’a pas pu terminer la connexion. Consultez les journaux du serveur pour plus de détails. | Cherchez dans le journal du serveur la ligne qui commence par `SSO login via` ; elle donne la raison (par exemple une connexion expirée, ou le fournisseur qui refuse le secret client) |
| Ce compte LibrePhotos est désactivé. Demandez à un administrateur de le réactiver. | Le compte correspondant est désactivé : réactivez-le |
| La connexion unique n’est pas entièrement configurée : l’administrateur doit définir l’URL publique de ce serveur (FRONTEND_BASE_URL). | Définissez `FRONTEND_BASE_URL` |
| « invalid redirect URI » côté fournisseur | L’URI de redirection chez votre fournisseur doit correspondre exactement à l’URL de rappel ci-dessus, y compris la barre oblique finale |

<Since version="1.8.0" /> Quand LibrePhotos ne peut pas du tout joindre le
fournisseur d’identité (il est en panne, ou son adresse ne se résout pas depuis le
serveur LibrePhotos), la page de connexion affiche « LibrePhotos n’a pas pu joindre
votre fournisseur d’identité. Réessayez plus tard ou connectez-vous avec votre mot
de passe. » Le journal du serveur contient un avertissement qui commence par
`SSO provider`. Vérifiez que le serveur joint l’adresse du fournisseur.
Jusqu’à la 1.7.0, le navigateur affichait à la place une erreur du serveur.
Si le fournisseur répond par une erreur à son adresse de découverte, par exemple
une erreur 404 pour un mauvais realm dans l’URL du serveur, la page de connexion
affiche l’erreur générale du fournisseur et le journal du serveur contient un
avertissement qui nomme la réponse. Vérifiez l’URL du serveur.
