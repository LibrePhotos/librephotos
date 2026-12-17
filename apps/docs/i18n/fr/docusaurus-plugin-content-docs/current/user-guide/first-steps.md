---
title: "Premiers pas"
description: "Les trois questions que LibrePhotos pose à la première ouverture, ce qui se passe pendant qu’il lit vos photos, et comment les nouvelles photos arrivent"
sidebar_position: 1
---

Cette page est pour la première heure avec LibrePhotos. La plupart des gens utilisent le programme pour
[Windows](../installation/windows-standalone.md), [Mac](../installation/macos.md) ou
[Linux](../installation/linux.md) depuis la
[page de téléchargement](/download). Vous faites tourner LibrePhotos sur un serveur avec Docker ? Les questions sont
les mêmes ; ce qui change se trouve dans [Pour les administrateurs](#administrators).

## Que demande LibrePhotos la première fois ? {#first-time-setup-wizard}

<Since version="1.8.0" /> Trois questions. Rien d’autre n’est nécessaire : tout le reste est déjà réglé d’une façon qui convient à la plupart des gens.

![La première question : Que souhaitez-vous faire de vos photos ? Retrouver mes photos, Les voir aussi sur mon téléphone, ou Les partager avec ma famille](/img/guide/first-start-question.webp)

Vous pouvez vous arrêter à tout moment. Quand vous rouvrez LibrePhotos, y compris après un redémarrage de votre ordinateur ou une mise à jour, il reprend à la question à laquelle vous n’avez pas encore répondu. Une fois que vous avez répondu aux trois, les questions ne reviennent pas.

### Que souhaitez-vous faire de vos photos ? {#goal}

Choisissez **Retrouver mes photos**, **Les voir aussi sur mon téléphone** ou **Les partager avec ma famille**. La réponse ne change que ce que disent les pages suivantes, par exemple comment ouvrir LibrePhotos sur votre téléphone. Quel que soit votre choix, vous pourrez faire les trois plus tard.

### Comment vous appelez-vous ? {#name}

Saisissez votre nom comme vous l’écririez, par exemple **Heinz Müller**, et cliquez sur **Continuer**.

![Question 2 sur 3 : Comment vous appelez-vous ? LibrePhotos ouvre vos photos sur cet ordinateur sans mot de passe. Un champ pour votre nom, la note indiquant que toute personne qui utilise votre compte sur cet ordinateur peut voir vos photos, et le lien Laisser Windows demander qui je suis à chaque fois.](/img/guide/first-start-name.webp)

**Ai-je besoin d’un mot de passe ?** Pas dans les programmes Windows et Mac, quand vous avez choisi **Retrouver mes photos**. LibrePhotos ne s’ouvre alors que sur cet ordinateur et affiche tout de suite vos photos. Toute personne qui utilise votre compte sur cet ordinateur peut les voir, donc donnez aux autres personnes leur propre compte dans Windows ou sur votre Mac.

- Vous voulez qu’on vous le demande quand même ? Cliquez sur **Laisser Windows demander qui je suis à chaque fois** ou **Laisser mon Mac demander qui je suis à chaque fois**. Vous utilisez alors le code PIN, Touch ID ou le mot de passe de votre ordinateur, et vous n’avez besoin d’aucun mot de passe pour LibrePhotos.
- Pour **Les voir aussi sur mon téléphone** et **Les partager avec ma famille**, vous choisissez un mot de passe, d’au moins 3 caractères, parce que d’autres appareils ouvriront LibrePhotos.
- Vous avez choisi **Retrouver mes photos** et voulez votre téléphone plus tard ? Ajoutez alors un mot de passe : voir [Téléphone et autres appareils](./other-devices.md).

**Quel est mon nom de connexion ?** LibrePhotos fabrique un nom court à partir de ce que vous avez saisi : le prénom en minuscules, avec `ä`, `ö`, `ü` et `ß` écrits `ae`, `oe`, `ue` et `ss`. Heinz Müller obtient `heinz`. Si ce nom est pris, ce sera `heinz.mueller`, puis `heinz2`. La dernière page l’affiche, tout comme **Profil** dans le menu derrière le bouton rond avec vos initiales. Vous pouvez vous connecter avec l’un ou l’autre, voir [Se connecter avec votre nom](./managing-users.md#sign-in-name).

**Pourquoi suis-je l’administrateur ?** Le compte que vous créez ici est celui qui s’occupe de ce LibrePhotos : il peut modifier tous les réglages, choisir les dossiers de photos et créer des comptes pour les autres. Dans les programmes Windows et Mac, c’est vous, parce que LibrePhotos ne s’ouvre que sur votre ordinateur. La zone **Administration** du même menu contient ces réglages. Vous n’en avez pas besoin pour regarder et chercher vos photos.

### Où sont vos photos ? {#photo-folder}

Cliquez sur le dossier qui contient vos photos. Les dossiers qu’il contient sont inclus. Vos photos restent où elles sont : LibrePhotos ne les déplace pas et ne les copie pas.

![Question 3 sur 3, Où sont vos photos ? La liste montre Images, les disques Data (D:) et Photos (E:), Bureau, Documents, Téléchargements et Autres dossiers de Anna, avec l’indication : Vos photos sont sur un disque externe ? Branchez-le. Il apparaît ici.](/img/guide/choose-photo-folder.webp)

- La liste commence par votre dossier Images et chaque disque connecté avec son nom. En dessous se trouvent vos dossiers Bureau, Documents et Téléchargements, et les autres dossiers de votre dossier utilisateur. Cliquez sur la flèche devant un dossier pour voir les dossiers qu’il contient. Les touches fléchées parcourent aussi la liste, et <kbd>Enter</kbd> choisit le dossier sélectionné.
- **Vos photos sont sur un disque externe ?** Branchez-le. Il apparaît dans la liste. Vous pourrez le débrancher plus tard : LibrePhotos l’attend et garde vos photos. Voir [Windows](../installation/windows-standalone.md#photo-folder), [Mac](../installation/macos.md#photo-folder) et [Linux](../installation/linux.md#photo-folder).
- Sur un Mac, votre Mac peut demander si LibrePhotos a le droit d’ouvrir le dossier. Cliquez sur **Autoriser**.
- Quand un dossier ne peut pas être utilisé, la ligne sous le champ dit pourquoi : il n’existe pas, son disque n’est pas connecté, LibrePhotos n’a pas le droit de le lire, ou ce n’est pas l’un des dossiers que LibrePhotos peut utiliser.

Cliquez sur **Continuer** et LibrePhotos commence à lire vos photos. Pas encore sûr ? **Continuer sans dossier** met fin aux questions, et la première page propose alors **Choisir mon dossier de photos**. Vous pouvez aussi choisir un autre dossier plus tard dans les **Paramètres** sous **Compte et dossier de photos** ([Paramètres](./settings/index.md#account-and-photo-folder)).

### Que dit la dernière page ? {#done}

Comment trouver une photo, comment rouvrir LibrePhotos la prochaine fois et comment vous connecter. Sans mot de passe, elle dit que vous n’en avez pas besoin sur cet ordinateur. Selon votre première réponse, elle dit aussi comment ouvrir LibrePhotos sur votre téléphone, ou où créer des comptes pour votre famille. **Voir mes photos** ouvre vos photos.

![La dernière page, Terminé : LibrePhotos lit vos photos. Trouver une photo : tapez ce dont vous vous souvenez, par exemple chien sur la plage. Rouvrir LibrePhotos : double-cliquez sur l’icône LibrePhotos de votre bureau. Se connecter : vous n’avez pas besoin de mot de passe sur cet ordinateur. Un bouton Voir mes photos.](/img/guide/setup-done.webp)

## Que vois-je pendant que mes photos sont lues ? {#while-your-photos-are-being-prepared}

<Since version="1.8.0" /> Votre page de photos dit ce qui se passe dès la première seconde, et les photos apparaissent d’elles-mêmes pendant que LibrePhotos les lit. Vous pouvez fermer la fenêtre : LibrePhotos continue la lecture.

![La page Photos pendant que LibrePhotos lit les photos : Lecture de vos photos. 21 photos sur 38 sont lues. Les autres apparaissent ici d’elles-mêmes.](/img/guide/reading-your-photos.webp)

- **Préparation de vos photos** : LibrePhotos n’a pas encore lu de photo. La première fois, il télécharge aussi ce dont il a besoin pour reconnaître ce qu’il y a dans vos photos (environ 650 Mo, une seule fois), et la page montre où en est le téléchargement.
- **Lecture de vos photos** : combien de photos sur combien sont lues. Les premières apparaissent pendant que cela continue.
- **Le disque contenant vos photos n’est pas connecté** : branchez-le et cliquez sur **Réessayer**. Un disque réseau qui ne répond pas affiche la même chose au bout d’environ 15 secondes.
- **Votre dossier de photos ne peut pas être ouvert** : LibrePhotos n’a pas le droit de le lire. Le texte en dessous dit quoi autoriser, sur un Mac par exemple dans **Réglages Système** > **Confidentialité et sécurité** > **Fichiers et dossiers**.
- **Votre dossier de photos est introuvable** : ce dossier n’existe pas, par exemple parce qu’il a été renommé.
- **Vos photos n’ont pas pu être lues** : une erreur s’est produite. **Réessayer** relance une fois de plus.

![La page Photos quand le disque n’est pas connecté : Le disque contenant vos photos n’est pas connecté. Branchez-le, ou choisissez un autre dossier. Un bouton Réessayer.](/img/guide/drive-not-connected.webp)

**Quand puis-je chercher ?** Vos photos apparaissent d’abord. La recherche de ce qu’elles contiennent, comme « chien sur la plage », et des personnes suit une fois que LibrePhotos a le téléchargement dont il a besoin. Le texte dans les photos est lu en dernier, petit à petit (voir [reconnaissance de texte](./text-recognition.md)). D’ici là, la page de recherche dit que vos photos sont encore en préparation, et où en est la préparation. Sans connexion internet, la page de recherche le dit et propose **Réessayer** ; vos photos sont sur la page des photos dans les deux cas.

Les autres pages, comme Vidéos, Albums et la page des personnes, disent la même chose pendant que les premières photos sont lues. Revenez-y quand c’est terminé.

Jusqu’à 1.7.0, la lecture des photos attendait le téléchargement, la page des photos disait « Aucune photo pour l’instant » entre-temps, et les nouvelles photos n’apparaissaient qu’après un rechargement.

Si vous prenez des photos en RAW+JPEG, LibrePhotos garde les deux fichiers d’une prise de vue ensemble comme une seule photo quand ils sont dans le même dossier et portent le même nom. Voir [Piles et variantes de fichiers](./stacks-and-file-variants.md#rawjpeg-pairs).

## Que puis-je faire après les questions ? {#after-setup}

### Comment les nouvelles photos arrivent-elles ? {#how-to-start-a-scan}

<Since version="1.8.0" /> Copiez-les dans votre dossier de photos. Au bout d’une demi-minute environ, elles apparaissent d’elles-mêmes. Vous n’avez rien à cliquer. Sur un disque réseau, cela peut prendre quelques heures, voir [Quelle est la vitesse](./auto-scan.md#by-themselves-places). Cette option est activée dans les programmes Windows et Mac. Les photos que vous déplacez, renommez ou supprimez dans votre dossier sont aussi remarquées d’elles-mêmes. Une photo que vous supprimez de votre dossier est marquée [manquante](./missing-photos.md) : elle reste dans LibrePhotos, avec ses albums et ses personnes, jusqu’à ce que vous la retiriez. Voir [Les nouvelles photos d’elles-mêmes](./auto-scan.md#by-themselves).

Vous ne voulez pas attendre ? Ouvrez **Bibliothèque** dans le menu derrière le bouton rond avec vos initiales. Dans la ligne **Analyser la bibliothèque**, cliquez sur **Rechercher de nouvelles photos maintenant**. Si un administrateur a désactivé l’apparition des nouvelles photos d’elles-mêmes, le bouton s’appelle **Analyser**, et vous cliquez dessus après avoir ajouté des photos. La flèche à côté ouvre **Réanalyser**, qui relit chaque photo et prend beaucoup plus de temps. Plus de détails sur cette page : [Bibliothèque](./library.md).

### Comment rester connecté ? {#staying-signed-in}

<Since version="1.5.0" /> Cela vous concerne quand vous vous connectez avec un mot de passe. La page de connexion a une case **Se souvenir de moi** sous le mot de passe.

- <Since version="1.9.0" /> Elle est cochée : ce navigateur vous garde connecté pendant 30 jours, aussi après un redémarrage. La page indique pour combien de jours.
- Décochez-la sur un ordinateur partagé. Vous êtes alors déconnecté quand vous fermez le navigateur, ou au bout de 7 jours au plus tard.
- Les questions après l’installation vous connectent comme si elle était cochée.
- **Se déconnecter** dans le menu derrière le bouton rond avec vos initiales met fin tout de suite à une connexion mémorisée sur ce navigateur.
- Une connexion mémorisée ne s’allonge pas quand vous l’utilisez : après les 30 jours, vous vous connectez de nouveau.
- Certains navigateurs restaurent votre dernière session au démarrage, et vous gardent connecté même sans **Se souvenir de moi**. C’est un réglage du navigateur.
- La connexion unique (les boutons sous « ou ») fonctionne toujours comme une connexion sans **Se souvenir de moi**.

### Comment changer ma photo ? {#how-to-change-your-avatar}

Ouvrez **Profil** dans le menu derrière le bouton rond avec vos initiales. Cliquez sur **Changer la photo** à côté de votre image et choisissez **Importer une image** pour prendre un fichier de votre ordinateur, ou **Choisir à partir d’un visage** pour partir du visage d’une de vos personnes. Vous pouvez encore la déplacer et zoomer. Cliquez sur **Importer** pour l’enregistrer.

<Since version="1.4.0" /> Jusqu’à 1.3.0, une image ne pouvait venir que d’un fichier de votre ordinateur.

## Pour les administrateurs {#administrators}

### Le dossier de photos dans Docker {#docker-photo-folder}

Dans Docker, vos photos sont sous `/data`, sauf si vous avez modifié le `docker-compose.yml` par défaut. C’est le dossier que vous avez défini comme `scanDirectory` dans votre fichier `.env`.

<Since version="1.8.0" /> Dans Docker, les nouvelles photos apparaissent d’elles-mêmes dans une nouvelle installation. Après une mise à jour depuis 1.7.0 ou plus ancienne, activez **Les nouvelles photos apparaissent d’elles-mêmes** dans **Administration > Paramètres du site**.

Sur un serveur, la première personne qui ouvre la page devient l’administrateur, donc répondez aux questions juste après l’installation.

### Dossiers de photos de plusieurs personnes {#understanding-scan-directories}

- Seul un administrateur peut choisir ou modifier le dossier de photos d’un utilisateur, y compris le sien. Les autres utilisateurs ne peuvent pas modifier le leur.
- Chaque utilisateur a besoin de son propre dossier : il ne peut pas être le même que celui d’un autre utilisateur, ni être dedans, ni au-dessus. Pour montrer les mêmes photos à plusieurs utilisateurs, [partagez-les](./sharing.md) plutôt.
- Si d’autres personnes ont aussi un compte, choisissez un dossier qui n’est qu’à vous, par exemple `/data/heinz` (créez-le d’abord sur l’hôte). Une fois que votre compte utilise `/data` lui-même, personne d’autre ne peut obtenir de dossier dessous. Voir [Gérer les utilisateurs](./managing-users.md).
- Tout utilisateur peut connecter son propre compte Nextcloud, voir [plus bas](#how-to-import-photos-from-an-external-nextcloud-instance).

### Changer le dossier de photos de quelqu’un {#how-to-change-your-scan-directory}

Ouvrez **Administration > Utilisateurs**, cliquez sur **Modifier** à côté de l’utilisateur et définissez le dossier de photos. <Since version="1.8.0" /> Les administrateurs peuvent aussi modifier leur propre dossier sous **Paramètres > Compte et dossier de photos**.

### Ce vers quoi renvoie la dernière page sur un serveur {#server-defaults}

| Quoi | Par défaut | Où le modifier |
|---|---|---|
| Importations dans le navigateur | activées <Since version="1.9.0" />, sauf si [`allowUpload`](../installation/environment-variables.md) dit autre chose | **Paramètres du site > Autoriser les importations** |
| Les gens peuvent s’inscrire eux-mêmes | désactivé | **Paramètres du site** |
| Combien LibrePhotos peut travailler | **Équilibré** : la moitié des cœurs, au plus quatre workers | **Paramètres du site > Workers en parallèle**, voir [Limiter l’utilisation du processeur et de la mémoire](../installation/cpu-and-memory.md) |
| Fuseau horaire du premier compte <Since version="1.9.0" /> | celui de votre navigateur | **Paramètres > Photos**, voir [Fuseau horaire](./settings/index.md#metadata-options) |
| Rapports d’erreurs | conservés sur votre ordinateur ou votre serveur, rien n’est envoyé | **Rapports d’erreurs**, voir [Rapports d’erreurs](./error-reporting.md) |

Avec **Workers en parallèle** réglé sur **Doux**, il n’y a qu’un seul worker, donc les photos peuvent attendre que le premier téléchargement soit terminé ; la page affiche alors le téléchargement.

### Combien de temps dure une connexion {#sign-in-lifetimes}

Un administrateur peut modifier les deux durées de [Se souvenir de moi](#staying-signed-in), ou retirer la case, avec `REFRESH_TOKEN_DAYS` et `REMEMBER_ME_DAYS` (voir [Sessions de connexion](../installation/sign-in-and-security.md#sign-in-sessions)).

### Photos d’un serveur Nextcloud {#how-to-import-photos-from-an-external-nextcloud-instance}

La section Nextcloud de la page **Bibliothèque** est masquée tant qu’un administrateur n’a pas activé **Administration** > **Paramètres du site** > **Activer l’intégration Nextcloud** (voir [Gestion de la bibliothèque](./library.md#enabling-the-integration)).

Renseignez l’adresse du serveur, le nom d’utilisateur et le mot de passe d’application. Une fois que la connexion fonctionne, le badge **Statut** en haut de la section devient vert et indique *Connecté*. Cliquez sur **Parcourir** à côté de **Dossier d’analyse Nextcloud** pour choisir un dossier de votre compte Nextcloud, puis sur le bouton bleu **Analyser** en bas de la section (celui avec l’icône Nextcloud). LibrePhotos copie les photos, vidéos, fichiers RAW et fichiers annexes XMP de ce dossier sur son propre disque et les lit comme les photos d’un dossier.

### Jusqu’à 1.7.0 {#before-1-8-0}

Les questions étaient cinq étapes (**Compte**, **Paramètres**, **Erreurs**, **Bibliothèque** et **Workers**), demandaient un nom d’utilisateur, une adresse e-mail et le nom, et se terminaient quand la page était rechargée après la création du compte. Si vous mettez à jour pendant qu’elles sont ouvertes, LibrePhotos demande ensuite le dossier, ou propose **Choisir mon dossier de photos** sur la première page.
