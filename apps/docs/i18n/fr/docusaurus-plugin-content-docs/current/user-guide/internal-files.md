---
title: "Fichiers internes"
description: "Quels dossiers et fichiers LibrePhotos crée sur le disque"
sidebar_position: 19
---

## /logs {#logs}

Ce dossier contient beaucoup de fichiers journaux. Le plus important est `librephotos.log`, avec ses parties plus anciennes dans `librephotos.log.1`, `librephotos.log.2`, etc. C’est là que se trouvent les éventuelles traces d’erreur que vous pouvez signaler dans le dépôt GitHub.

LibrePhotos 1.3.0 et plus ancien l’appellent `ownphotos.log`. Le premier démarrage d’une version plus récente le renomme, ainsi que ses parties plus anciennes ; voir [Mise à niveau](../installation/upgrading.md#log-file-renamed).

LibrePhotos 1.3.0 et plus ancien gardent aussi `secret.key` ici, donc ne compressez pas tout ce dossier pour un rapport de bogue ; voir [secret.key](#secretkey) ci-dessous.

## /protected_media {#protected_media}

### secret.key {#secretkey}

⚠ Ne supprimez pas ce fichier, et ne le partagez pas.

Django signe chaque session, chaque jeton de connexion et chaque lien de réinitialisation de mot de passe avec une clé secrète, et chiffre avec elle le mot de passe SMTP enregistré dans la **zone d’administration**. Au premier démarrage, LibrePhotos génère la clé et la garde dans ce fichier, qui sert ensuite à chaque démarrage : `/protected_media/secret.key` dans le conteneur backend, que le fichier Docker Compose fourni associe à `${data}/protected_media/secret.key` sur l’hôte (`%LOCALAPPDATA%\LibrePhotos\protected_media\secret.key` pour la [version autonome Windows](../installation/windows-standalone.md)). Sauvegardez-le avec le reste de ce dossier.

Si vous le supprimez, une nouvelle clé est générée : tous les utilisateurs sont déconnectés et le mot de passe SMTP doit être saisi de nouveau. Quiconque possède une copie du fichier peut forger une connexion à votre instance.

<Since version="1.8.0" /> Le premier démarrage de la 1.8.0 chiffre le mot de passe SMTP enregistré et les mots de passe d’application Nextcloud dans un nouveau format, avec une clé dérivée de la même clé secrète. La 1.7.0 lit ce format. La 1.6.0 et les plus anciennes ne peuvent pas le lire, et chaque compte contient une telle valeur, même vide. Donc, quand vous passez de la 1.6.0 ou plus ancienne directement à la 1.8.0 sur un hôte qui démarre le nouveau conteneur avant d’arrêter l’ancien (Coolify, Kubernetes), chaque requête ou tâche que l’ancien conteneur traite après le premier démarrage de la mise à niveau et qui charge un compte échoue avec une erreur, connexions et pages connectées comprises, jusqu’à son arrêt. Mettez à jour en passant par la 1.7.0, ou arrêtez l’ancien conteneur avant de démarrer la 1.8.0. Pour revenir à une version plus ancienne, restaurez la sauvegarde faite avant la mise à niveau (voir [Revenir à une version plus ancienne](../installation/upgrading.md#downgrade)). Si la mise à niveau s’arrête parce qu’un mot de passe enregistré ne se déchiffre pas avec la clé secrète (la clé a changé depuis son enregistrement), reprenez l’ancienne clé, ou lancez la commande que le message indique, qui vide ce seul mot de passe, et saisissez-le de nouveau dans LibrePhotos après la mise à niveau.

Si vous définissez `shhhhKey` dans votre fichier `.env` (`SECRET_KEY` pour le conteneur backend), cette valeur sert de clé secrète et ce fichier n’est jamais créé ni lu.

LibrePhotos 1.3.0 et plus ancien gardent le fichier dans `/logs`. Le premier démarrage d’une version plus récente le déplace ici et consigne un avertissement qui le dit. Si les deux fichiers existent, celui de `/protected_media` est utilisé. Un ancien fichier contenant la même clé est le reste d’un déplacement inachevé et est supprimé ; un fichier contenant une autre clé est laissé intact avec un avertissement dans le journal : supprimez-le une fois que vous avez vérifié que vous pouvez vous connecter.

### /avatars {#avatars}

Quand vous importez un avatar pour un utilisateur, vous le trouvez dans ce dossier.

### /square_thumbnails_small {#square_thumbnails_small}

<Since version="1.7.0" /> N’est plus créé ni affiché : la grille de photos affiche un espace réservé flou calculé à partir de la miniature pendant son chargement. La tâche **Remove the small thumbnails** de la carte [Terminer la mise à niveau](../installation/upgrading.md#finish-the-upgrade) supprime les fichiers de ce dossier. Jusqu’à la version 1.6.0, c’étaient de très petites miniatures, pas vraiment carrées, statiques ou animées, affichées comme aperçu flou pendant le chargement des plus grandes.

### /square_thumbnails {#square_thumbnails}

Les miniatures, pas vraiment carrées. Vous les voyez dans la vue d’ensemble, quand vous faites défiler votre chronologie. Elles peuvent être animées ou statiques.

### /thumbnails_big {#thumbnails_big}

Pour que tous les fichiers puissent être affichés, nous créons des miniatures pour eux. Elles sont uniquement statiques, car elles servent aussi à tous les algorithmes d’apprentissage automatique et à la reconnaissance faciale, pour avoir un format cohérent. Ce sont les fichiers que vous voyez réellement dans le visualiseur.

### /edits {#edits}

<Since version="1.7.0" />

Les images modifiées des photos que vous avez modifiées dans LibrePhotos : `<hash>.jpg` est la photo modifiée en taille réelle, que montrent la vue de la photo, les téléchargements d’une seule photo et les partages, et `<hash>.preview.jpg` un rendu plus petit à partir duquel les miniatures sont faites pendant que la taille réelle est en cours de création. Vos fichiers originaux ne sont jamais modifiés. Les fichiers d’une photo ici disparaissent quand vous annulez sa modification ou supprimez la photo. Les modifications elles-mêmes sont dans la base de données : si vous supprimez ce dossier, les miniatures sont recréées la prochaine fois qu’elles sont faites, mais la vue en taille réelle montre l’original jusqu’à ce que la photo soit de nouveau enregistrée dans l’éditeur. <Since version="1.10.0" /> `<hash>.trim<number>.mp4` est la copie découpée d’une [vidéo que vous avez découpée](./editing-videos.md#trim-a-video) ; elle disparaît quand vous rétablissez la vidéo entière.

### /movies {#movies}

<Since version="1.10.0" />

Un dossier pour chacun de vos [films](./editing-videos.md#make-a-movie), avec sa musique et, pendant la fabrication de sa vidéo, les morceaux de cette vidéo. Un dossier disparaît quand vous supprimez son film. Les vidéos terminées sont dans votre bibliothèque, pas ici.

### /chunked_uploads {#chunked_uploads}

Quand vous importez un fichier, il est envoyé par morceaux. Tant que l’envoi n’est pas terminé, les fichiers sont enregistrés dans ce dossier.

### /faces {#faces}

Nous enregistrons ici les miniatures de tous les visages, pour que leur affichage soit plus rapide.

### /data_models {#data_models}

Tous les modèles d’apprentissage automatique se trouvent ici : le modèle de légendes LFM2.5-VL, OpenCLIP ViT-B/32 pour les tags et la recherche sémantique, les modèles de reconnaissance faciale InsightFace et les modèles de reconnaissance de texte PP-OCRv6. Au lieu d’être intégrés à l’image, ils sont téléchargés par la tâche « Télécharger les modèles », ou quand vous choisissez un nouveau modèle dans la **zone d’administration** (par exemple le réglage **Modèle de légendes**). Pour cette raison, ce dossier ne grossit que quand vous activez des fonctions, mais c’est généralement de loin le plus gros dossier de `/protected_media` : environ 650 Mo avec les modèles standard, et 370 Mo de plus dès que quelqu’un a demandé une légende.

Le supprimer est sans risque : les modèles sont simplement téléchargés de nouveau la prochaine fois qu’ils sont nécessaires. Si votre serveur n’a pas d’accès à Internet, voir [Utilisation hors ligne](./offline-setup.md) pour savoir comment placer les fichiers à la main.

<Since version="1.8.0" /> Un téléchargement interrompu par un redémarrage ou un plantage laisse un fichier ou un dossier inachevé dont le nom commence par un point. Une tâche quotidienne supprime ceux dans lesquels rien n’a été écrit depuis un jour, sauf ceux d’un modèle en cours de téléchargement à ce moment-là. Si l’ordinateur se met en veille au milieu d’un téléchargement et que le fichier n’est pas complet ensuite, le téléchargement recommence, donc un modèle à moitié téléchargé n’est jamais installé. Jusqu’à la version 1.7.0, ils restaient, plusieurs centaines de mégaoctets chacun ; vous pouvez aussi les supprimer à la main.

### /embedded_media {#embedded_media}

Certains téléphones stockent une courte vidéo dans le JPEG d’une photo animée (Google et Samsung le font tous les deux). Quand un tel fichier est analysé, LibrePhotos extrait cette vidéo et l’enregistre ici sous le nom `<hash>_motion.mp4` : c’est ce qui est lu quand vous affichez la photo animée, alors que le JPEG d’origine garde sa copie intégrée. Cela est contrôlé par le réglage `FEATURE_PROCESS_EMBEDDED_MEDIA`, activé par défaut.

### /zip {#zip}

Quand vous téléchargez plusieurs photos à la fois, LibrePhotos construit l’archive ici et vous la renvoie. Chaque archive est supprimée automatiquement environ un jour après sa création, donc ce dossier reste normalement petit et ne demande aucun nettoyage manuel.

### /matplotlib {#matplotlib}

<Since version="1.5.0" /> N’est plus utilisé : il contenait un cache de polices pour matplotlib, arrivé avec le code de reconnaissance faciale jusqu’à la 1.4.0. Vous pouvez le supprimer sans risque.

## /db {#db}

C’est le dossier de la base de données Postgres. Vous ne devriez pas le déplacer. Si vous voulez migrer, connectez-vous plutôt à la base de données, faites un pgdump et importez-le en la montant à un autre endroit. Postgres n’aime pas qu’on déplace ses dossiers.
