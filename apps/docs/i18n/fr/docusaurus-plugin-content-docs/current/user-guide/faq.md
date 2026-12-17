---
title: "Questions et réponses"
description: "Des réponses en mots simples : pourquoi vous ne voyez pas vos photos, photos sur un disque externe, la recherche ne trouve rien, mot de passe oublié, où se trouve LibrePhotos, comment le quitter, et ce qui passe par internet."
sidebar_position: 1.2
---

La plupart des réponses ici concernent LibrePhotos pour [Windows](../installation/windows-standalone.md), [Mac](../installation/macos.md) et
[Linux](../installation/linux.md). Les réponses pour Docker et les serveurs se trouvent sous [Pour les administrateurs](#administrators).

## Pourquoi je ne vois pas mes photos ? {#no-photos}

<Since version="1.8.0" /> La page **Photos** dit ce qui se passe. Cherchez l’un de ces messages :

**Préparation de vos photos**, **Recherche de vos photos** ou **Lecture de vos photos.** LibrePhotos est encore en train de lire
vos photos. Elles apparaissent toutes seules. Vous n’avez pas besoin d’attendre sur cette page. La première fois, LibrePhotos télécharge aussi
ce dont il a besoin pour reconnaître le contenu de vos photos. La page montre où en est ce téléchargement.

![La page Photos pendant que LibrePhotos lit les photos : Lecture de vos photos. 21 photos sur 38 sont lues. Les autres apparaissent ici toutes seules. En dessous, les premiers jours de photos déjà lues.](/img/guide/reading-your-photos.webp)

**Le disque contenant vos photos n’est pas connecté.** Branchez le disque et cliquez sur **Réessayer**. Voir [Mes photos sont sur un
disque externe](#external-drive).

![La page Photos quand le disque n’est pas connecté : Le disque contenant vos photos n’est pas connecté. Branchez-le, ou choisissez un autre dossier. Votre dossier de photos est E:\Photos. Un bouton Réessayer.](/img/guide/drive-not-connected.webp)

**Votre dossier de photos ne peut pas être ouvert.** LibrePhotos n’a pas le droit de lire le dossier. Le texte sous le message
en donne la raison. Cliquez ensuite sur **Réessayer**.

- **Windows** : si le texte dit de vérifier les autorisations, faites un clic droit sur le dossier dans l’Explorateur de fichiers, choisissez
  **Propriétés**, et vérifiez dans l’onglet **Sécurité** que votre compte Windows a le droit de le lire. S’il dit que
  LibrePhotos ne peut pas ouvrir le dossier, [choisissez un autre dossier](#change-folder) : l’un des vôtres ou un dossier sur un autre
  disque.
- **Mac** : ouvrez **Réglages Système > Confidentialité et sécurité > Fichiers et dossiers** et activez le dossier pour
  **LibrePhotos Server**.

**Votre dossier de photos est introuvable.** Le dossier n’est plus là, par exemple parce que vous l’avez renommé ou déplacé.
[Choisissez de nouveau le dossier](#change-folder).

**Bienvenue sur LibrePhotos** avec le bouton **Choisir mon dossier de photos.** Vous n’avez pas encore choisi de dossier. Cliquez sur le
bouton, puis sur le dossier qui contient vos photos.

**Aucune photo pour l’instant**, et un administrateur a configuré LibrePhotos pour vous. Demandez à cette personne de choisir un dossier de photos pour
vous. Les photos que d’autres partagent avec vous se trouvent sous **Partage**.

**Vous voyez certaines photos, mais pas toutes.** Elles sont peut-être dans un autre dossier. LibrePhotos n’affiche que les photos de
votre dossier de photos et des dossiers qu’il contient. [Choisissez le dossier](#change-folder) qui les contient toutes. Ou bien la
chronologie n’affiche pas tous les types : ouvrez **Options d’affichage** en haut à droite de la page et regardez
**Dans ma chronologie**.

Jusqu’à la 1.7.0, la page disait **Aucune photo pour l’instant** dans tous ces cas. [Photos manquantes](missing-photos.md) explique
les photos dont les fichiers ont disparu.

## Comment choisir un autre dossier de photos ? {#change-folder}

1. Cliquez sur le bouton rond avec vos initiales en haut à droite et choisissez **Paramètres**.
2. Sous **Compte et dossier de photos**, cliquez sur **Choisir un autre dossier**.
3. Cliquez sur le dossier qui contient vos photos.

Les photos que LibrePhotos affiche déjà restent. Seul un administrateur, comme la personne qui a configuré LibrePhotos, peut choisir un
dossier. Voir [Paramètres](settings/index.md#account-and-photo-folder).

## Mes photos sont sur un disque externe {#external-drive}

<Since version="1.8.0" /> Cela fonctionne bien. Choisissez une fois le dossier sur le disque. Vous pouvez ensuite débrancher le disque :
LibrePhotos garde sur votre ordinateur des copies plus petites de vos photos, vous pouvez donc toujours les parcourir
et les rechercher. Rien n’est supprimé.

Quand vous rebranchez le disque, LibrePhotos s’en aperçoit et ajoute vos nouvelles photos tout seul. Il retrouve aussi le
disque quand il reçoit une autre lettre ou un autre nom, comme F: au lieu de E:, ou « Photos 1 ».

Sans le disque, vous ne pouvez pas lire une vidéo, retoucher une photo ni zoomer dans l’original. LibrePhotos indique alors que le
disque n’est pas connecté. Branchez-le et réessayez.

Pour en savoir plus : [Photos sur un disque externe](library.md#external-drive) et [Le disque contenant vos photos n’est pas
connecté](photo-viewer.md#drive-not-connected).

## Pourquoi la recherche ne trouve-t-elle rien ? {#search-finds-nothing}

<Since version="1.8.0" /> **LibrePhotos n’a pas encore fini.** La recherche ne peut trouver que les photos que LibrePhotos a lues
et examinées. Jusque-là, la page de recherche indique **Vos photos sont encore en préparation** et où en est la préparation. Les
résultats se complètent tout seuls.

![Résultats de recherche pour montagne pendant que LibrePhotos n’a pas fini : Vos photos sont encore en préparation. LibrePhotos a examiné 21 photos sur 38. La recherche ne peut pas encore toutes les trouver. En dessous, les trois photos de montagnes trouvées jusqu’ici.](/img/guide/search-still-preparing.webp)

**LibrePhotos ne peut pas encore reconnaître vos photos.** LibrePhotos doit télécharger quelque chose une fois pour cela, et cela
demande internet. Cliquez sur **Télécharger maintenant** ou **Réessayer** sur la page de recherche.

**Essayez d’autres mots.** Les mots simples fonctionnent le mieux, comme *chien*, *plage*, *anniversaire* ou *neige*. Vous pouvez aussi chercher
le nom d’une personne que vous avez nommée, un lieu ou une année, comme *2019* ou *Paris*. Les mots de votre propre langue fonctionnent
pour les objets que LibrePhotos reconnaît. Pour en savoir plus : [Recherche](search.md).

## J’ai oublié mon mot de passe {#forgotten-password}

Sur votre propre ordinateur, vous n’en avez peut-être pas besoin : tant que LibrePhotos ne s’ouvre que sur cet ordinateur, il s’ouvre sans
mot de passe.

Si vous avez défini un mot de passe et l’avez oublié, ouvrez LibrePhotos sur l’ordinateur où il fonctionne. Sur la page de connexion, cliquez sur
**En choisir un nouveau sur cet ordinateur**. Windows ou votre Mac demande si c’est bien vous, avec votre code PIN, votre empreinte digitale ou
le mot de passe de votre ordinateur. Vous saisissez ensuite un nouveau mot de passe. Voir [Si vous avez oublié votre mot de
passe](other-devices.md#forgotten-password).

Si quelqu’un d’autre a configuré LibrePhotos pour vous, demandez un nouveau mot de passe à cette personne. Elle peut en définir un dans **Administration >
Utilisateurs**. Pour Docker, voir [Comment changer le mot de passe administrateur](managing-users.md#change-admin-password).

## Où est LibrePhotos ? Je ne vois aucune fenêtre. {#where-is-it}

LibrePhotos affiche vos photos dans une fenêtre qui lui est propre. Quand vous fermez la fenêtre, LibrePhotos continue de fonctionner en
arrière-plan.

- **Windows** : LibrePhotos a une icône dans la zone de notification, en bas à droite de l’écran à côté de l’horloge. Elle est peut-être
  cachée derrière la petite flèche. Cliquez sur l’icône pour ouvrir vos photos.
- **Mac** : LibrePhotos a une icône dans la barre des menus en haut à droite de l’écran. Cliquez dessus et choisissez **Ouvrir mes
  photos**.

Vous pouvez aussi rouvrir LibrePhotos comme n’importe quel autre programme, depuis le menu Démarrer ou depuis Applications. Sa
fenêtre revient alors.

## Comment quitter LibrePhotos ? {#quit}

<Since version="1.8.0" /> Cliquez sur le bouton rond avec vos initiales en haut à droite de LibrePhotos et choisissez
**Quitter LibrePhotos**. La page indique alors **LibrePhotos est fermé**. Seul un administrateur voit cela, et seulement dans un navigateur
sur l’ordinateur où LibrePhotos fonctionne.

Vous pouvez aussi cliquer sur l’icône LibrePhotos dans la zone de notification (Windows) ou dans la barre des menus (Mac) et choisir **Quitter
LibrePhotos**. Fermer la fenêtre ne quitte pas LibrePhotos. Voir [Windows](../installation/windows-standalone.md#quitting)
et [Mac](../installation/macos.md#quitting).

## Mes photos sont-elles sur internet ? {#internet}

Non. LibrePhotos lit vos photos là où elles sont. Il ne les envoie pas, ne les copie pas et ne les déplace pas, et il n’a besoin d’aucun compte
auprès d’une entreprise.

<Since version="1.8.0" /> LibrePhotos pour Windows et pour Mac ne s’ouvre que sur votre propre ordinateur, jusqu’à ce que vous [laissiez entrer votre
téléphone](other-devices.md).

LibrePhotos utilise internet pour quelques choses, et aucune n’envoie vos photos :

- Il télécharge une fois ce dont il a besoin pour reconnaître le contenu de vos photos, environ 650 Mo.
- Il demande une fois par jour à GitHub s’il existe une nouvelle version. Rien à votre sujet n’est envoyé.
- Les cartes chargent leur fond depuis internet quand vous regardez une carte.
- Les rapports d’erreurs restent sur votre ordinateur, sauf si vous choisissez de les partager. Voir [Rapports
  d’erreurs](error-reporting.md).

[Utilisation hors ligne](offline-setup.md) montre comment désactiver tout cela.

## LibrePhotos modifie-t-il mes photos ? {#changes-files}

Non, sauf si vous le demandez. LibrePhotos garde vos notes, noms, légendes et autres modifications dans sa propre
base de données, pas dans vos fichiers photo.

- Retoucher une photo (luminosité, recadrage, etc.) crée une copie dans le dossier propre à LibrePhotos. Voir [La retouche d’une
  photo modifie-t-elle mon fichier original ?](#does-editing-a-photo-change-my-original-file)
- Si vous voulez vos modifications dans les fichiers photo, pour que d’autres programmes les voient, activez **Écrire les modifications dans les fichiers** dans
  les paramètres. C’est désactivé tant que vous ne l’activez pas. Voir [Paramètres](settings/index.md#photos).
- Déplacer et renommer des photos dans LibrePhotos modifie vos fichiers, tout comme vider la **Corbeille** : cela supprime
  les fichiers. Une photo que vous supprimez va d’abord dans la Corbeille.

## LibrePhotos est-il toujours maintenu ? {#is-librephotos-still-maintained}

Oui. La version 1.0.0 est sortie en juin 2026, et de nouvelles versions ont suivi toutes les quelques semaines depuis. Chaque version est décrite sur le [blog](/blog) et sur la [page des versions GitHub](https://github.com/LibrePhotos/librephotos/releases). Les avis et articles comparatifs écrits avant 2026 décrivent souvent un ancien LibrePhotos ; la [comparaison des fonctionnalités](features.md) montre ce qu’il fait aujourd’hui.

## Existe-t-il une application mobile ? {#is-there-a-mobile-app}

Pas encore d’application officielle. L’application officielle, [LibrePhotos Mobile](mobile/librephotos-mobile.md), est en cours de développement et peut être essayée en la lançant depuis le code source. En attendant sa sortie, [UhuruPhotos](https://uhuru.photos/) est une application Android tierce pour LibrePhotos. Voir [Applications mobiles](mobile/index.md). Vous pouvez aussi ouvrir LibrePhotos dans le navigateur de votre téléphone, voir [Téléphone et autres appareils](other-devices.md).

## La retouche d’une photo modifie-t-elle mon fichier original ? {#does-editing-a-photo-change-my-original-file}

<Since version="1.7.0" />

Non. L’[éditeur de photos](editing-photos.md) enregistre votre retouche sous forme de liste de réglages et affiche une copie retouchée que LibrePhotos crée dans son propre dossier. Le fichier original reste tel qu’il était, vous pouvez le télécharger avec **Télécharger l’original**, et **Revenir à l’original…** supprime la retouche.

## Quelle police LibrePhotos utilise-t-il ? {#font}

Sous Windows, Mac et Android, il utilise la police de votre système. <Since version="1.9.0" /> Sous Linux, il utilise
[Inter](https://rsms.me/inter/), fournie avec LibrePhotos, si bien que le texte a le même aspect sur tous les bureaux Linux. Auparavant,
la plupart des bureaux Linux affichaient un vieux substitut de Helvetica avec des espaces inégaux entre les lettres. Rien n’est chargé depuis
internet pour cela, et les langues pour lesquelles Inter n’a pas de lettres, comme le chinois, l’arabe ou l’hindi, utilisent une police de votre système.
Si vous voyez des cases à la place des lettres, installez-en une : les polices Noto (`fonts-noto-core` et `fonts-noto-cjk` sous Debian et
Ubuntu) les couvrent toutes.

## Pour les administrateurs {#administrators}

Les réponses ci-dessous concernent Docker, les serveurs et d’autres installations techniques.

### Proxmox : l’analyse échoue toujours après l’importation de quelques images {#proxmox---scan-always-fails-after-importing-few-images}

#### Symptôme {#symptom}

Votre analyse plante avec une `Fatal Python error: Illegal instruction` sur un invité Proxmox, généralement après l’importation de quelques images seulement.

La trace ci-dessous est un exemple d’une ancienne version de LibrePhotos, qui utilisait dlib / `face_recognition` sur Python 3.9. Sur les versions actuelles, les lignes diffèrent (la détection de visages s’exécute maintenant dans un processus séparé) : ce qui identifie ce problème, c’est le plantage `Illegal instruction` pendant une analyse, pas les lignes précises montrées ici.

```
Thread 0x00007fc8dcf3f640 (most recent call first):
  File "/usr/lib/python3.9/threading.py", line 316 in wait
  File "/usr/lib/python3.9/threading.py", line 574 in wait
  File "/usr/local/lib/python3.9/dist-packages/tqdm/_monitor.py", line 59 in run
  File "/usr/lib/python3.9/threading.py", line 954 in _bootstrap_inner
  File "/usr/lib/python3.9/threading.py", line 912 in _bootstrap

Current thread 0x00007fc998cf8640 (most recent call first):
  File "/usr/local/lib/python3.9/dist-packages/face_recognition/api.py", line 162 in <listcomp>
  File "/usr/local/lib/python3.9/dist-packages/face_recognition/api.py", line 162 in _raw_face_landmarks
  File "/usr/local/lib/python3.9/dist-packages/face_recognition/api.py", line 209 in face_encodings
  File "/code/api/models/photo.py", line 507 in _extract_faces
  File "/code/api/directory_watcher.py", line 168 in handle_new_image
  File "/code/api/directory_watcher.py", line 261 in photo_scanner
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 51 in starmapstar
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 125 in worker
  File "/usr/lib/python3.9/multiprocessing/process.py", line 108 in run
  File "/usr/lib/python3.9/multiprocessing/process.py", line 315 in _bootstrap
  File "/usr/lib/python3.9/multiprocessing/popen_fork.py", line 71 in _launch
  File "/usr/lib/python3.9/multiprocessing/popen_fork.py", line 19 in __init__
  File "/usr/lib/python3.9/multiprocessing/context.py", line 277 in _Popen
  File "/usr/lib/python3.9/multiprocessing/process.py", line 121 in start
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 326 in _repopulate_pool_static
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 337 in _maintain_pool
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 513 in _handle_workers
  File "/usr/lib/python3.9/threading.py", line 892 in run
  File "/usr/lib/python3.9/threading.py", line 954 in _bootstrap_inner
  File "/usr/lib/python3.9/threading.py", line 912 in _bootstrap
```

#### Solution : {#solution}

C’est un problème de Proxmox, plus précisément de la façon dont le processeur est émulé. Par défaut, QEMU dans Proxmox utilise son propre type de processeur kvm64, qui a un jeu de drapeaux de processeur réduit, pour garantir qu’il fonctionne partout. Cela signifie que des drapeaux nécessaires comme SSE et AVX sont absents, ce qui provoque l’erreur Fatal Python error: Illegal instruction.

Pour corriger cela, il faut soit modifier à la main le fichier .conf et ajouter les drapeaux nécessaires au type de processeur kvm64, soit choisir une autre méthode d’émulation du processeur.

Pour ajouter les drapeaux, modifiez le fichier xxx.conf situé dans /etc/pve/qemu-server/ où xxx est l’ID de la VM. Le manuel se trouve ici : https://pve.proxmox.com/wiki/Manual:_qm.conf

Si la migration à chaud et le déplacement de VM entre nœuds ne vous importent pas, l’option bien plus simple est de changer le type de processeur en Host. Avec l’option Host, la VM adopte le type de processeur de la machine hôte.

#### Étapes pour Proxmox 6.4 : {#steps-for-proxmox-64}

Sélectionnez votre VM, puis l’onglet Hardware.

![Sélectionnez votre VM, puis l’onglet Hardware](/img/135711616-14903f44-2bdc-4830-82e9-a29562f75762.png)

Puis double-cliquez sur Processors ou sélectionnez-le et cliquez sur Edit :

![Puis double-cliquez sur Processors ou sélectionnez-le et cliquez sur Edit](/img/135711657-3cdc2600-2368-440c-af75-00313c8c8997.png)

### error decoding 'Volumes[0]': invalid spec: :/data: empty section between colons / "The "scanDirectory" variable is not set. Defaulting to a blank string." {#error-decoding-volumes0-invalid-spec-data-empty-section-between-colons--the-scandirectory-variable-is-not-set-defaulting-to-a-blank-string}

Cette erreur signifie généralement que vous avez oublié de renommer librephotos.env en .env

### Pourquoi le dossier d’analyse n’est-il pas monté en lecture seule ? {#why-is-the-scan-directory-not-mounted-read-only}

Vous pouvez définir le dossier d’analyse en lecture seule, mais quelques fonctions ne seront alors plus disponibles. Voici la liste des fonctions concernées :

- Écrire les métadonnées dans les fichiers multimédias
- Importer des images
- Supprimer des images

Ce cas n’est pas encore géré proprement pour les importations et les suppressions : vous obtiendrez donc probablement simplement des erreurs peu explicites. Une écriture de métadonnées qui échoue conserve votre modification dans LibrePhotos et est signalée : voir [Écritures qui échouent](exif-data.md#writes-that-fail).

### Deux utilisateurs peuvent-ils partager un même dossier de photos ? {#can-two-users-share-one-photo-folder}

Non. Chaque photo appartient à exactement un utilisateur : LibrePhotos refuse donc un dossier d’analyse qui en chevauche un autre. Pour partager des photos au sein d’un foyer, gardez-les dans une seule bibliothèque et partagez des albums ou des photos à partir de là, ou laissez chaque personne [partager toute sa bibliothèque](sharing.md#sharing-your-whole-library) en lecture seule avec les autres ; [Partager des photos en famille](sharing.md#sharing-photos-in-a-family) compare les configurations.

### « could not resize shared memory segment ... No space left on device » {#could-not-resize-shared-memory-segment--no-space-left-on-device}

Une page échoue de temps en temps avec « Something went wrong on the server », le plus souvent la zone d’administration, les statistiques ou les listes d’objets et de lieux, et le journal du backend affiche :

```
psycopg.errors.DiskFull: could not resize shared memory segment "/PostgreSQL.…" to … bytes: No space left on device
```

Votre disque n’est pas plein. Postgres garde la mémoire partagée des requêtes parallèles dans `/dev/shm`, et Docker ne donne à chaque conteneur que 64 Mo à cet endroit. Sur une grande bibliothèque, quelques requêtes de ce type en même temps en demandent davantage, et la dernière à le demander échoue. La même page refonctionne généralement un instant plus tard.

<Since version="1.5.0" /> Les fichiers Compose fournis donnent au service `db` `shm_size: 256mb`, et le manifeste Kubernetes monte un `emptyDir` en mémoire sur `/dev/shm`. Ce sont deux plafonds : la mémoire n’est utilisée que pour ce que Postgres alloue réellement, une petite bibliothèque ne paie donc rien. La 1.5.0 a aussi fait en sorte que les pages ci-dessus n’aient plus besoin d’autant de mémoire partagée.

<Since version="1.7.0" /> Une analyse pouvait faire échouer certains fichiers avec le même message (« could not process file group ... could not resize shared memory segment » dans les erreurs de la tâche d’analyse) : la recherche de la photo à laquelle un fichier appartient associait chaque photo de la bibliothèque à chaque fichier. Chaque fichier est maintenant recherché sur son propre index, ce qui n’a pas besoin de mémoire partagée. Les fichiers qui avaient échoué ainsi sont relus par la prochaine analyse.

Si vous utilisez votre propre fichier Compose, ou une version jusqu’à la 1.4.0, ajoutez le réglage au service `db` et recréez-le avec `docker compose up -d db` :

```yaml
services:
  db:
    shm_size: 256mb
```

Pour vérifier que cela a pris effet, `docker exec db df -h /dev/shm` doit afficher 256M.

### Les vidéos ne se lisent pas et affichent une erreur 404 {#videos-are-not-playing-and-showing-a-404-error}

#### Raison 1 : {#reason-1}
La vidéo est peut-être dans un format que votre navigateur ne peut pas décoder, le plus souvent H.265 (HEVC) dans Firefox, ou dans Chrome sur une machine sans décodeur matériel pour ce format. LibrePhotos convertit une telle vidéo pour votre navigateur pendant la lecture, sans aucun réglage (voir [Vidéos que votre navigateur ne peut pas lire](photo-viewer.md#videos-your-browser-cannot-play)). Sur la 1.2.1 et les versions plus anciennes, activez plutôt « Always transcode videos » sous Paramètres expérimentaux ; cela convertit chaque vidéo, ce qui sollicite beaucoup le processeur.

#### Raison 2 : {#reason-2}
Le problème peut être causé par des permissions de fichiers incorrectes. Vous pouvez le résoudre en ajustant les permissions avec les commandes suivantes :

```
find . -type d -exec chmod 755 {} +
find . -type f -exec chmod 644 {} +
```

Ces commandes garantissent que les dossiers ont les permissions 755 et les fichiers les permissions 644, ce qui devrait résoudre tout problème de permissions à l’origine de l’erreur 404.
