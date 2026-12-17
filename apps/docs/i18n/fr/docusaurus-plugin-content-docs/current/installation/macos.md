---
title: "LibrePhotos pour Mac"
description: "LibrePhotos pour les Mac avec une puce Apple, pas à pas : installation, premier démarrage, où se trouve l’app, la quitter, votre dossier de photos, mise à jour, sauvegarde et suppression. Pour les administrateurs : commandes, ports et fichiers."
sidebar_position: 6
---

:::tip Télécharger
<Since version="1.7.0" /> [**Télécharger LibrePhotos pour Mac**](https://github.com/LibrePhotos/librephotos/releases/latest/download/LibrePhotos-Server-macos-arm64.dmg)

Pour les Mac avec une puce Apple (M1 ou plus récente) et macOS 14 Sonoma ou plus récent. [Quelle puce a mon Mac ?](index.md#mac-chip)
:::

## Qu’est-ce que c’est ? {#what-it-is}

LibrePhotos pour Mac est une app appelée **LibrePhotos Server**. Elle garde votre bibliothèque de photos sur votre Mac. Elle lit
vos photos, reconnaît ce qu’elles contiennent et vous permet de les rechercher, par exemple « chien » ou « plage ».

Vous utilisez LibrePhotos dans une fenêtre à lui. La fenêtre affiche LibrePhotos comme le fait un navigateur web : vos photos restent
sur votre Mac, et LibrePhotos ne les envoie nulle part. Quand vous fermez la fenêtre, l’app continue de tourner avec une petite
icône dans la barre des menus en haut de l’écran, voir [Où est LibrePhotos ?](#menu-bar).

<Since version="1.8.0" /> Jusqu’à la 1.7.0, LibrePhotos s’ouvrait dans votre navigateur web, et l’app n’avait ni fenêtre ni icône dans
le Dock, voir [Pourquoi une fenêtre à lui ?](#app-window)

Si vous voulez seulement regarder les images de vos dossiers, sans les rechercher selon ce qu’elles contiennent, [LibrePhotos
Viewer](../user-guide/desktop/index.md) suffit. [De quel programme ai-je besoin ?](/download) vous aide à choisir.

## Comment l’installer ? {#installing}

1. Téléchargez `LibrePhotos-Server-macos-arm64.dmg` (voir plus haut) et ouvrez-le.
2. Faites glisser **LibrePhotos Server** sur le dossier **Applications** dans la fenêtre qui s’ouvre. <Since version="1.9.0" /> Une
   flèche montre où.

   ![La fenêtre de l’image disque : LibrePhotos Server à gauche, une flèche, et le dossier Applications à droite. Au-dessus : Faites glisser LibrePhotos sur le dossier](/img/guide/mac-disk-image.webp)

3. Éjectez l’image disque : cliquez sur le bouton d’éjection à côté de **LibrePhotos Server** dans la barre latérale du Finder.
4. Ouvrez **LibrePhotos Server** depuis Applications ou le Launchpad. La première fois, voir [L’ouvrir pour la première
   fois](#first-start).

Pour le retrouver vite, faites glisser **LibrePhotos Server** du dossier Applications vers le Dock.

<Since version="1.9.0" /> Vous pouvez aussi double-cliquer sur **LibrePhotos Server** dans cette fenêtre au lieu de le faire glisser. Il demande
**Installer LibrePhotos sur ce Mac ?** Cliquez sur **Installer** : LibrePhotos se place dans Applications, s’ouvre de là
et éjecte l’image disque. La même question arrive quand vous l’ouvrez dans votre dossier Téléchargements.

Jusqu’à la 1.8.0, il ne demandait rien. Il démarrait depuis l’image disque et disparaissait quand l’image disque était éjectée ou que le Mac
redémarrait, voir [J’ai déjà ouvert LibrePhotos et je ne le retrouve pas](#cannot-find-it).

Si vous n’êtes pas administrateur de votre Mac, faites plutôt glisser l’app dans le dossier **Applications** de votre dossier personnel
(`~/Applications`). LibrePhotos peut alors se mettre à jour lui-même, ce qu’il ne peut pas faire dans le dossier Applications principal
sans administrateur.

### Puis-je l’utiliser sans l’installer ? {#without-installing}

<Since version="1.9.0" /> Oui. Double-cliquez sur **LibrePhotos Server** dans la fenêtre de l’image disque et choisissez **Ouvrir
juste cette fois**. Votre bibliothèque est gardée sur votre Mac : elle est donc là la prochaine fois, aussi quand vous installez LibrePhotos
plus tard. Tant que vous ne l’avez pas installé :

- vous avez besoin de l’image disque chaque fois que vous voulez l’ouvrir,
- il ne peut pas se mettre à jour lui-même, et
- il ne peut pas [démarrer avec votre Mac](#open-at-login).

### L’ouvrir pour la première fois {#first-start}

La première fois, macOS demande si vous voulez ouvrir une app téléchargée sur Internet. Cliquez sur **Ouvrir**. Les mises à jour ne
le demandent plus.

L’app est signée par le projet LibrePhotos et vérifiée par Apple : macOS l’ouvre donc comme n’importe quelle autre app que vous avez
téléchargée.

## Que se passe-t-il quand je l’ouvre pour la première fois ? {#running-it}

LibrePhotos s’ouvre tout seul. Le premier démarrage prend une minute ou deux. La page dit **LibrePhotos se
prépare** et se transforme en LibrePhotos quand c’est terminé. <Since version="1.8.0" /> Jusqu’à la 1.7.0, elle disait
« LibrePhotos se met à jour ».

![La page que LibrePhotos affiche à son premier démarrage : LibrePhotos se prépare. C’est le premier démarrage. Cela prend une minute ou deux. LibrePhotos s’ouvre ensuite ici tout seul.](/img/guide/first-start-getting-ready.webp)

Si la page dit autre chose, voir [Que faire s’il ne démarre pas ?](#if-it-does-not-start)

<Since version="1.8.0" /> LibrePhotos pose ensuite trois courtes questions :

![La première question : Que souhaitez-vous faire de vos photos ? Retrouver mes photos, Les voir aussi sur mon téléphone, ou Les partager avec ma famille](/img/guide/first-start-question.webp)

1. Ce que vous voulez faire de vos photos.
2. Votre nom. Sur votre propre Mac, vous n’avez besoin d’aucun mot de passe, voir [Sans mot de
   passe](../user-guide/other-devices.md#without-a-password).
3. Où sont vos photos, voir [Quel dossier choisir ?](#photo-folder)

<Since version="1.8.0" /> LibrePhotos lit ensuite vos photos. Les premières apparaissent après quelques secondes, et les autres suivent toutes seules.
Vous pouvez les regarder pendant qu’il lit. [Premiers pas](../user-guide/first-steps.md#first-time-setup-wizard) en dit plus
sur les questions.

Pour reconnaître ce que contiennent vos photos, LibrePhotos télécharge environ 650 Mo une seule fois. Ensuite, vous pouvez saisir ce que vous
cherchez dans la zone de recherche en haut :

<Screenshot id="search-results" />

## Où est LibrePhotos ? Je ne vois aucune fenêtre. {#menu-bar}

LibrePhotos tourne en arrière-plan. Son icône, le logo LibrePhotos, se trouve dans la barre des menus en haut à droite de
l’écran. Cliquez dessus pour voir son menu :

- En haut, en gris, ce que fait LibrePhotos, par exemple **LibrePhotos est en cours d’exécution**.
- **Ouvrir mes photos** ouvre la [fenêtre de LibrePhotos](#app-window), ou l’amène au premier plan.
- <Since version="1.8.0" /> **Ouvrir dans le navigateur** ouvre plutôt LibrePhotos dans un onglet de votre navigateur web.
- **Démarrer avec l’ordinateur**, voir [LibrePhotos doit-il démarrer avec mon Mac ?](#open-at-login)
- **Aide** ouvre cette page.
- **Plus** contient **Rechercher des mises à jour**, **Ouvrir le dossier de données** et **Ouvrir les journaux**.
- **Quitter LibrePhotos**.

Quand il y a une mise à jour, le menu a aussi un élément pour elle, voir [Comment mettre à jour ?](#updating)

<Since version="1.8.0" /> Jusqu’à la 1.7.0, **Ouvrir mes photos** s’appelait **Ouvrir LibrePhotos**, **Démarrer avec l’ordinateur** s’appelait **Ouvrir à l’ouverture de session**, il n’y avait pas d’**Aide**, et les éléments de **Plus** étaient dans le menu lui-même.

## Pourquoi une fenêtre à lui ? {#app-window}

<Since version="1.8.0" /> LibrePhotos s’ouvre dans une fenêtre à lui, faite avec le moteur de Safari. Tant que la fenêtre est
ouverte, LibrePhotos a une icône dans le Dock et ses propres menus, **Édition**, **Présentation** et **Fenêtre** : copier-coller, plein
écran et **Cmd+W** fonctionnent comme dans les autres apps. La fenêtre se souvient de sa taille et de sa place. Les téléchargements vont dans votre dossier
Téléchargements, et les liens vers d’autres sites web s’ouvrent dans votre navigateur web.

Fermer la fenêtre ne quitte pas LibrePhotos : l’icône du Dock disparaît, et l’icône de la barre des menus reste.
Cliquez dessus, ou ouvrez de nouveau **LibrePhotos Server**, pour retrouver la fenêtre. **Cmd+Q** quitte LibrePhotos quand sa fenêtre
est au premier plan.

Pour utiliser LibrePhotos une fois dans un onglet de votre navigateur, choisissez **Ouvrir dans le navigateur** dans le menu de la barre des menus. Pour toujours avoir un onglet,
démarrez l’app avec `run --browser-tab` ou avec la variable d’environnement `LIBREPHOTOS_OPEN_IN` réglée sur `browser`, voir
[Exécuter une commande](#running-a-command). Si la fenêtre ne peut pas s’ouvrir, LibrePhotos utilise une fenêtre d’app de Microsoft Edge,
Google Chrome ou Brave, et sans aucun d’eux un onglet de votre navigateur web.

## Comment utiliser un mot de passe enregistré dans Mots de passe d’Apple ? {#saved-passwords}

<Since version="1.9.0" /> Cliquez sur la clé dans le champ du nom ou du mot de passe et choisissez votre identifiant LibrePhotos. macOS demande d’abord
Touch ID ou le mot de passe de votre Mac. La liste montre tous vos identifiants ; cherchez `127.0.0.1` ou le nom sous lequel vous l’avez enregistré.

La fenêtre ne peut pas enregistrer un nouveau mot de passe pour vous. Ajoutez-le dans l’app **Mots de passe**, ou choisissez **Ouvrir dans le navigateur** dans le menu de la
barre des menus et connectez-vous une fois avec Safari, qui propose de l’enregistrer.

## Comment quitter LibrePhotos ? {#quitting}

Cliquez sur l’icône LibrePhotos dans la barre des menus et choisissez **Quitter LibrePhotos**.

<Since version="1.8.0" /> Vous pouvez aussi le quitter dans LibrePhotos lui-même. Cliquez sur le bouton rond avec vos initiales en haut à droite de LibrePhotos
et choisissez **Quitter LibrePhotos** :

<Screenshot id="account-menu" />

La page dit alors **LibrePhotos est fermé** et comment l’ouvrir de nouveau. LibrePhotos demande d’abord quand il travaille encore
sur vos photos ou quand des photos sont encore en cours d’importation. Seuls les administrateurs, comme la personne qui a installé
LibrePhotos, voient cet élément, et seulement dans un navigateur sur ce Mac.

Fermer la fenêtre ou le navigateur ne quitte pas LibrePhotos. Fermer la session de votre Mac le quitte.

Quitter peut prendre jusqu’à une demi-minute pendant que LibrePhotos travaille sur une photo. L’icône de la barre des menus indique **Fermeture…**
jusqu’à la fin. LibrePhotos reprend ce travail au prochain démarrage. <Since version="1.8.0" /> Jusqu’à la 1.7.0, l’
icône disparaissait aussitôt.

## Comment l’ouvrir de nouveau ? {#opening-again}

Ouvrez **LibrePhotos Server** depuis Applications, le Launchpad, Spotlight ou le Dock. Il ouvre la fenêtre avec vos
photos, ou l’amène au premier plan.

<Since version="1.8.0" /> Cela fonctionne aussi quand LibrePhotos est déjà ouvert, ou pendant qu’il démarre. Quand vous l’ouvrez
pendant qu’il se ferme, il termine de se fermer puis redémarre. Jusqu’à la 1.7.0, rien ne se passait quand vous ouvriez de nouveau l’app
déjà en cours d’exécution.

<Since version="1.8.0" /> Quand vous ouvrez un favori de LibrePhotos alors qu’il est fermé, la page dit **LibrePhotos est
fermé** et comment l’ouvrir. Elle continue toute seule dès que LibrePhotos tourne de nouveau. Cela fonctionne dans un navigateur sur ce Mac
dans lequel vous avez déjà ouvert LibrePhotos. Tout autre navigateur affiche sa propre page d’erreur.

## J’ai déjà ouvert LibrePhotos et je ne le retrouve pas {#cannot-find-it}

Regardez dans le dossier **Applications**, ou appuyez sur **Cmd+Espace** et saisissez **LibrePhotos**. L’app s’appelle **LibrePhotos
Server**. LibrePhotos Viewer est [un autre programme](/download).

S’il n’y est pas, il a été ouvert depuis l’image disque et jamais installé. [Installez-le](#installing) maintenant. Votre bibliothèque est
gardée à part de l’app : vos albums, vos personnes et vos réglages sont donc de retour, et vous n’avez pas à le configurer une seconde
fois.

## Quel dossier choisir ? {#photo-folder}

<Since version="1.8.0" /> La liste montre votre dossier Images, chaque disque connecté avec son nom, vos dossiers Bureau,
Documents et Téléchargements, et les autres dossiers de votre dossier personnel. Cliquez sur le dossier qui contient vos photos. Les
dossiers qu’il contient sont inclus. Jusqu’à la 1.7.0, seuls les dossiers de votre dossier personnel pouvaient être choisis.

Vous pouvez choisir un autre dossier plus tard dans **Administration > Utilisateurs**. Cela fonctionne aussi pendant que le disque de l’ancien dossier
n’est pas connecté.

### Mes photos sont sur un disque externe {#external-drive}

<Since version="1.8.0" /> Branchez le disque. Il apparaît dans la liste après quelques secondes. Cliquez sur le dossier qui contient
vos photos.

Vous pouvez ensuite débrancher le disque. Vous pouvez toujours parcourir vos photos et les rechercher, parce que LibrePhotos
en garde des copies plus petites sur votre Mac. Rien n’est supprimé. Quand vous rebranchez le disque, LibrePhotos le remarque
et ajoute vos nouvelles photos tout seul. Quand le disque a pris un autre nom, comme « Photos 1 », LibrePhotos bascule dessus
tout seul ou vous le demande une fois : **Vos photos sont maintenant sur Photos 1**, avec **Utiliser ce dossier**. Voir [Photos sur un
disque externe](../user-guide/library.md#external-drive).

### Pourquoi macOS demande-t-il si LibrePhotos peut ouvrir un dossier ? {#privacy-prompts}

macOS demande avant qu’une app lise vos dossiers Bureau, Documents et Téléchargements, vos disques externes ou vos disques réseau.
Cliquez sur **Autoriser**. Les autres dossiers, comme **Images**, n’ont pas besoin de question. <Since version="1.8.0" /> macOS demande quand vous
ouvrez ou choisissez un tel dossier dans la liste. Jusqu’à la 1.7.0, il demandait à la première analyse.

Si vous ne l’avez pas autorisé, LibrePhotos dit que macOS ne lui permet pas de lire le dossier. Ouvrez **Réglages Système >
Confidentialité et sécurité > Fichiers et dossiers** et activez le dossier pour **LibrePhotos Server**.

## LibrePhotos doit-il démarrer avec mon Mac ? {#open-at-login}

C’est à vous de décider. C’est désactivé tant que vous ne l’activez pas. <Since version="1.8.0" /> Quand vous ouvrez LibrePhotos pour la
deuxième fois et qu’il a des photos, il vous demande une fois : **Ouvrir LibrePhotos automatiquement au démarrage de l’ordinateur ?**

Vous pouvez le changer à tout moment :

- dans le menu de la barre des menus, avec **Démarrer avec l’ordinateur**, ou
- dans **Administration** sous **Paramètres du site**, avec **Ouvrir LibrePhotos automatiquement au démarrage de cet ordinateur**.

Quand il démarre avec votre Mac, il n’ouvre pas sa fenêtre. Ouvrez **LibrePhotos Server** quand vous voulez voir vos
photos. Jusqu’à la 1.7.0, l’élément de menu s’appelait **Ouvrir à l’ouverture de session** et c’était le seul moyen.

## Que faire s’il ne démarre pas ? {#if-it-does-not-start}

<Since version="1.8.0" /> La page dans votre navigateur dit ce qui s’est passé. Vos photos sont en sécurité dans tous ces cas.

| La page dit | Que faire |
| --- | --- |
| **LibrePhotos n’a pas pu démarrer** | Ouvrez de nouveau **LibrePhotos Server**. La même page continue alors toute seule. Si elle redit cela, redémarrez le Mac et réessayez une fois. |
| **LibrePhotos n’est plus ouvert** | Il a été fermé, ou il s’est arrêté tout seul. Ouvrez de nouveau **LibrePhotos Server**. |
| **Il n’y a pas assez d’espace libre sur cet ordinateur** | Supprimez ce dont vous n’avez plus besoin, videz la Corbeille et ouvrez de nouveau **LibrePhotos Server**. |
| **Un autre programme gêne** | Redémarrez le Mac et ouvrez **LibrePhotos Server** avant les autres programmes. Si cela persiste, voir [Utiliser un autre port](#using-another-port). |

Si aucune page n’est ouverte, un message dit la même chose.

S’il ne démarre toujours pas, la raison se trouve dans un fichier nommé `console.log` :

1. Dans le Finder, choisissez **Aller > Aller au dossier…** dans la barre des menus en haut.
2. Collez `~/Library/Application Support/LibrePhotos/logs` et appuyez sur Retour.
3. Ouvrez `console.log`. La raison est vers la fin. Si vous avez rouvert LibrePhotos depuis,
   elle est dans `console.previous.log`.

Pour demander de l’aide, envoyez la fin de ce fichier avec votre question. Lisez-la d’abord : elle peut contenir des noms de
vos photos et de vos dossiers.

## Puis-je voir mes photos sur mon téléphone ? {#other-devices}

<Since version="1.8.0" /> LibrePhotos ne s’ouvre que sur ce Mac tant que vous n’y laissez pas entrer d’autres appareils. Pour un téléphone, une
tablette ou un autre ordinateur de votre réseau domestique :

1. <Since version="1.9.0" /> Cliquez sur l’icône de téléphone (**Téléphone et famille**) en haut à droite sur ce Mac. Jusqu’à la 1.8.0, ouvrez **Menu du compte > Administration**
   et cliquez sur **Voir comment** sous **Téléphone et autres appareils**.
2. Choisissez un mot de passe si vous n’en avez pas, et cliquez sur **L’ouvrir aux autres appareils**. Si macOS demande si
   **LibrePhotos Server** peut accepter les connexions réseau entrantes, cliquez sur **Autoriser**.
3. Pointez l’appareil photo de votre téléphone vers le code sur la page, et connectez-vous avec votre nom et votre mot de passe. La page
   explique aussi comment [sauvegarder le téléphone](../user-guide/other-devices.md#back-up-your-phone).

Cela reste ainsi, aussi avec **Démarrer avec l’ordinateur**. [Téléphone et autres
appareils](../user-guide/other-devices.md) dit quoi faire quand le téléphone ne peut pas se connecter, comment le fermer de nouveau
et que faire si vous avez oublié votre mot de passe.

Jusqu’à la 1.7.0, cela demandait `run --host 0.0.0.0` dans un Terminal (voir [Exécuter une
commande](#running-a-command)), et **Ouvrir à l’ouverture de session** l’ignorait. Cette commande fonctionne toujours.

## Comment mettre à jour ? {#updating}

Une mise à jour remplace l’app et garde votre bibliothèque : vos photos, albums, personnes, utilisateurs et réglages sont tous toujours
là ensuite.

### Mettre à jour depuis LibrePhotos {#update-from-the-app}

Quand une version plus récente est disponible, **Administration** affiche une carte **Mise à jour disponible**, et le menu de la barre des menus a un
élément de mise à jour.

1. Cliquez sur **Télécharger la mise à jour** sur la carte, ou choisissez **Télécharger LibrePhotos 1.8.0** dans le menu de la barre des menus.
   LibrePhotos télécharge la nouvelle version pendant qu’il continue de tourner.
2. Quand elle est prête, cliquez sur **Redémarrer pour mettre à jour**, sur la carte ou dans le menu. Si LibrePhotos travaille encore sur
   vos photos, il demande d’abord. Ce travail continue après le redémarrage.
3. LibrePhotos se ferme, met la nouvelle app en place et s’ouvre de nouveau. La page dans votre navigateur se recharge toute seule.

La mise à jour n’est pas possible, et la carte renvoie à ces étapes, quand LibrePhotos ne peut pas écrire
à côté de l’app (un utilisateur standard et `/Applications`), ou quand le dossier de données ou un dossier de photos est
à l’intérieur de l’app. Ce qu’une mise à jour fait à côté de l’app se trouve dans [Les fichiers d’une mise à jour](#update-files).

### Mettre à jour à la main {#update-by-hand}

1. Quittez LibrePhotos (barre des menus : **Quitter LibrePhotos**).
2. Téléchargez la nouvelle image disque et faites de nouveau glisser **LibrePhotos Server** sur **Applications** ; choisissez
   **Remplacer**. <Since version="1.9.0" /> Ou double-cliquez dessus dans cette fenêtre et cliquez sur **Remplacer**. L’ancienne version
   reste à côté, comme moyen de [revenir en arrière](#going-back).
3. Ouvrez-le. Une version qui modifie la base de données la sauvegarde d’abord dans `db/backups` dans le dossier de données.

### Revenir à la version précédente {#going-back}

1. Quittez LibrePhotos.
2. Dans `/Applications`, renommez `LibrePhotos Server.app` en `LibrePhotos Server new.app` et
   `LibrePhotos Server.app-old` en `LibrePhotos Server.app`.
3. Si la nouvelle version a mis à jour la base de données, remettez la copie d’avant la mise à jour : la plus récente
   dans `db/backups` dans le dossier de données, comme le montre [Restaurer une sauvegarde](upgrading.md#restore).
4. Ouvrez **LibrePhotos Server**.

## Comment sauvegarder ma bibliothèque ? {#backing-up}

Vos photos restent dans vos propres dossiers : sauvegardez-les comme vous le faites toujours. Ce que LibrePhotos sait d’elles, comme les
albums, les noms des personnes et les favoris, se trouve dans son dossier de données. Time Machine le sauvegarde avec le reste de votre dossier
personnel.

Pour une copie à vous :

1. Quittez LibrePhotos.
2. Dans le Finder, choisissez **Aller > Aller au dossier…**, collez `~/Library/Application Support` et appuyez sur Retour.
3. Copiez le dossier **LibrePhotos**, par exemple sur un disque externe.

Le dossier `db` et `protected_media/secret.key` qu’il contient sont les parties que vous ne pouvez pas retrouver en relisant
vos photos.

## Comment supprimer LibrePhotos ? {#uninstalling}

1. Quittez LibrePhotos (barre des menus : **Quitter LibrePhotos**).
2. Si **Démarrer avec l’ordinateur** est coché dans le menu de la barre des menus, décochez-le d’abord.
3. Ouvrez le dossier **Applications** et faites glisser **LibrePhotos Server** dans la Corbeille. S’il y a un **LibrePhotos
   Server.app-old** à côté, faites-le aussi glisser dans la Corbeille.

Vos photos dans vos propres dossiers ne sont pas touchées. Votre bibliothèque reste dans le dossier de données : LibrePhotos la retrouve donc
quand vous l’installez plus tard. Pour supprimer aussi la bibliothèque : dans le Finder, choisissez **Aller > Aller au dossier…**, collez
`~/Library/Application Support` et appuyez sur Retour, puis faites glisser le dossier **LibrePhotos** dans la Corbeille.

| Quoi | Ce qu’il devient |
| --- | --- |
| Vos photos dans vos propres dossiers | Elles restent, toujours. |
| Votre bibliothèque : albums, noms des personnes, réglages, petites copies de vos photos | Elle reste jusqu’à ce que vous supprimiez le dossier **LibrePhotos** comme ci-dessus. |
| L’image disque dans votre dossier Téléchargements | Vous pouvez la supprimer. |

Si macOS dit que l’app est en cours d’utilisation, LibrePhotos est encore ouvert : quittez-le dans la barre des menus et réessayez. Si vous n’avez jamais
ouvert LibrePhotos que depuis l’image disque, il n’y a pas d’app à supprimer, seulement la bibliothèque.

Il existe aussi [un programme de désinstallation pour le Terminal](#uninstaller).

## Pour les administrateurs {#administrators}

Le reste de cette page est technique. Vous n’en avez pas besoin pour utiliser LibrePhotos.

### Ce que contient l’app {#inside-the-app}

`LibrePhotos Server.app` est le même programme que l’[app Windows](windows-standalone.md) : le serveur d’API,
le frontend web, les workers de tâches, tous les services d’apprentissage automatique, ExifTool et ffmpeg,
compilés avec [Nuitka](https://nuitka.net/), si bien qu’aucun Python, Docker ni serveur de base de données n’a besoin
d’être installé. La base de données est SQLite, comme dans le [déploiement en conteneur unique](unified-deployment.md).
Il répond à `http://127.0.0.1:8000/`, ou à [une autre adresse](#using-another-port) quand un autre programme utilise
celle-là.

C’est un serveur : d’autres appareils de votre réseau, comme un téléphone avec une [app
mobile](../user-guide/mobile/index.md), peuvent aussi l’utiliser dès que vous [les laissez entrer](#other-devices).

ExifTool tourne sur le Perl fourni avec macOS. ffmpeg est la version minimale propre à LibrePhotos, sous licence
GPL (version 2 ou ultérieure), la même version que celle de l’[app Windows](windows-standalone.md).

Les services qui n’ont besoin d’aucun choix de modèle tournent dès le départ, comme sous Windows : métadonnées (ExifTool),
miniatures, photos similaires et le modèle d’étiquettes, de recherche et de similarité. Les visages et les légendes sont aussi activés
par défaut, et <Since version="1.9.0" /> la reconnaissance de texte aussi.

<Since version="1.8.0" /> La barre des menus, les notifications, les boîtes de message et les pages que LibrePhotos affiche pendant son démarrage
ou après un démarrage raté utilisent la langue du Mac, en anglais, en allemand ou en français pour l’instant ; toute autre langue reçoit l’anglais.
`LIBREPHOTOS_LANGUAGE=en`, `=de` ou `=fr` la remplace. La langue de LibrePhotos lui-même se règle dans **Paramètres**, et les journaux
restent en anglais. Jusqu’à la 1.7.0, tout cela n’existait qu’en anglais. Comment ajouter une langue :
[Textes en dehors de l’app web](../development/contribution/app-texts.md).

### Où vont les choses {#where-things-go}

| Quoi | Où |
| --- | --- |
| L’app | `/Applications/LibrePhotos Server.app` |
| La base de données, les miniatures, les modèles, la clé secrète | `~/Library/Application Support/LibrePhotos` |
| Les journaux (`console.log`, `update.log`, ...) | `~/Library/Application Support/LibrePhotos/logs` |
| <Since version="1.8.0" /> Le port qu’il utilise quand 8000 est pris | `web-port.json` dans le dossier de données (voir [Utiliser un autre port](#using-another-port)) |
| <Since version="1.8.0" /> Ce qui ouvre LibrePhotos dans votre navigateur sans mot de passe ; nouveau à chaque démarrage | `open.key` dans le dossier de données (voir [Sans mot de passe](../user-guide/other-devices.md#without-a-password)) |
| <Since version="1.8.0" /> La connexion et les données de site de la [fenêtre](#app-window) | `~/Library/WebKit/com.librephotos.server` et `~/Library/HTTPStorages/com.librephotos.server`, conservés par macOS pour l’app |
| Démarrer avec l’ordinateur | `~/Library/LaunchAgents/com.librephotos.server.plist` |
| Vos photos | là où elles sont ; LibrePhotos ne les déplace ni ne les copie |

L’app n’écrit jamais dans son propre bundle, si bien que sa signature de code reste valide. `--data-dir` choisit
un autre dossier de données, par exemple sur un disque externe (voir [Exécuter une commande](#running-a-command)).

**Démarrer avec l’ordinateur** est un agent de lancement, `~/Library/LaunchAgents/com.librephotos.server.plist`, que
macOS liste sous **Réglages Système > Général > Éléments de connexion et extensions** comme **LibrePhotos Server**. Il démarre
l’app avec le dossier de données qu’elle utilise. Si LibrePhotos est déjà ouvert quand l’élément de connexion s’exécute, macOS compte cela comme une
nouvelle ouverture : la fenêtre peut donc s’ouvrir.

### Exécuter une commande {#running-a-command}

Le programme à l’intérieur de l’app accepte les mêmes options que `librephotos.exe` sous Windows :

```bash
cd "/Applications/LibrePhotos Server.app/Contents/MacOS"
./"LibrePhotos Server" --help
./"LibrePhotos Server" manage createadmin admin admin@example.com
./"LibrePhotos Server" --data-dir "/Volumes/Photos/LibrePhotos" run
./"LibrePhotos Server" run --browser-tab
./"LibrePhotos Server" start-at-login on
"/Volumes/LibrePhotos Server/LibrePhotos Server.app/Contents/MacOS/LibrePhotos Server" install
```

Quittez d’abord l’app depuis la barre des menus quand vous la démarrez à la main, ou utilisez un autre dossier de données.
`manage <command>` exécute n’importe quelle commande `manage.py` sur le même dossier de données ; les options comme
`--data-dir` viennent avant `manage`. `start-at-login` accepte `on`, `off` ou `status`.

<Since version="1.9.0" /> `install`, exécuté depuis l’app de l’image disque, fait ce que fait **Installer**, sans demander : il
copie l’app dans `/Applications`, ou dans `~/Applications` quand vous n’avez pas le droit d’y écrire, l’ouvre et éjecte l’image
disque. Une version plus ancienne qui s’y trouve devient `LibrePhotos Server.app-old`. Il ne fait rien tant que cette version plus ancienne est ouverte.

<Since version="1.8.0" /> `run --browser-tab`, ou la variable d’environnement `LIBREPHOTOS_OPEN_IN=browser`, ouvre
LibrePhotos dans un onglet de votre navigateur web au lieu d’[une fenêtre à lui](#app-window). Pour le garder à chaque démarrage,
exécutez `launchctl setenv LIBREPHOTOS_OPEN_IN browser` et ouvrez de nouveau l’app ; cela tient jusqu’à la fermeture de votre session.

La liste des dossiers ne propose pas les dossiers de macOS, `~/Library` ni le dossier de données de LibrePhotos lui-même.
Un dossier de `~/Library` peut quand même être saisi, par exemple un disque cloud dans `~/Library/CloudStorage`. Pour n’autoriser qu’un seul
dossier et ce qu’il contient, démarrez l’app avec `--photos`, par exemple `--photos "/Volumes/Photos"`. Jusqu’à la 1.7.0, seuls les
dossiers du dossier personnel pouvaient être choisis sans `--photos`.

### Utiliser un autre port {#using-another-port}

LibrePhotos affiche ses pages sur le port 8000. <Since version="1.8.0" /> Quand un autre programme utilise ce
port, LibrePhotos en prend un libre tout seul, ouvre la bonne adresse et garde ce port pour la
fois suivante. Une fois le port 8000 de nouveau libre, LibrePhotos répond sur les deux : chaque favori que vous avez enregistré
fonctionne donc. [Comment le port est choisi](windows-administrators.md#using-another-port) est identique à Windows. Jusqu’à la 1.7.0,
LibrePhotos ne démarrait pas tant qu’un autre programme utilisait le port 8000.

Pour choisir le port vous-même, par exemple pour un favori qui ne doit jamais changer :

```bash
"/Applications/LibrePhotos Server.app/Contents/MacOS/LibrePhotos Server" run --port 8080
```

LibrePhotos ne remplace jamais un port que vous avez donné : quand il est pris, LibrePhotos le dit et ne démarre pas.
Avec `--host 0.0.0.0` et sans `--port`, il utilise toujours 8000, parce que
les autres appareils ont cette adresse.

Les services ont leurs propres ports sur ce Mac, à partir de 8001 ; les variables `SIDECAR_PORT_*` de
[Variables d’environnement](environment-variables.md) les déplacent.

### Avec Homebrew {#homebrew}

Le dépôt a un cask Homebrew, `deploy/homebrew/librephotos-server.rb`. Il installe l’image
disque dans `/Applications`, et `brew uninstall --cask librephotos-server` supprime l’app, sa copie plus ancienne
et l’élément de connexion, tandis que `--zap` supprime aussi la bibliothèque. Il n’est pas encore publié dans un
tap : installez-le donc depuis le fichier. Le cask
dit `auto_updates true` : l’app [se met à jour elle-même](#update-from-the-app), et `brew upgrade` la
laisse tranquille.

### Les fichiers d’une mise à jour {#update-files}

LibrePhotos télécharge la version depuis GitHub et la vérifie avec le `SHA256SUMS-macos-arm64` de la version. À côté de
l’app (dans `/Applications`, ou là où vous l’avez mise) :

- Le téléchargement va dans `LibrePhotos Server.app-1.8.0.partial` et est décompressé dans
  `LibrePhotos Server.app-1.8.0`, avec un petit `LibrePhotos Server.app-1.8.0.librephotos-update.json`
  à côté qui dit qu’il a été vérifié. Ni l’un ni l’autre n’est une app pour macOS : aucun n’apparaît dans le Launchpad.
  <Since version="1.8.0" /> Le fichier `.librephotos-update.json` est écrit avant que l’app décompressée reçoive son
  nom : quitter LibrePhotos à ce moment-là ne laisse donc plus un `LibrePhotos Server.app-1.8.0` que chaque
  essai ultérieur refusait comme « en travers du chemin » jusqu’à ce que vous le supprimiez à la main (jusqu’à la 1.7.0).
- Sur **Redémarrer pour mettre à jour**, `LibrePhotos Server.app` est renommé en `LibrePhotos Server.app-old` et
  la nouvelle copie en `LibrePhotos Server.app`. Le Dock, le Launchpad et l’élément de connexion continuent de démarrer
  le même chemin.
- `LibrePhotos Server.app-old` reste comme moyen de [revenir à la version précédente](#going-back). Celui
  de la mise à jour d’avant est supprimé une fois que la nouvelle version répond, mais seulement quand il ne contient rien
  d’autre que cette version. Chaque mise à jour écrit `update.log` dans le dossier des journaux.

### Le programme de désinstallation {#uninstaller}

L’app a un programme de désinstallation qui quitte LibrePhotos, supprime l’app, ses copies plus anciennes à côté d’elle et
l’élément de connexion, et garde votre bibliothèque :

```bash
"/Applications/LibrePhotos Server.app/Contents/Resources/uninstall.sh"
```

Ajoutez `--delete-data` pour supprimer aussi la bibliothèque dans `~/Library/Application Support/LibrePhotos`.

### Vérifier votre téléchargement {#checking-your-download}

Chaque version fournit l’image disque sous le nom `LibrePhotos-Server-macos-arm64.dmg` et sous le nom
`LibrePhotos-Server-<version>-macos-arm64.dmg`, le zip que le programme de mise à jour intégré télécharge
(`librephotos-macos-arm64.zip`) et `SHA256SUMS-macos-arm64`. Dans le Terminal, dans le dossier qui contient le téléchargement et
`SHA256SUMS-macos-arm64` de la même version :

```bash
shasum -a 256 -c SHA256SUMS-macos-arm64 --ignore-missing
```

`OK` après le nom du fichier signifie que c’est bien le fichier de la version.

### Venir de Docker {#coming-from-docker}

Il n’y a pas d’import depuis une installation Docker. L’installation Docker standard garde sa bibliothèque dans
PostgreSQL, l’app Mac dans SQLite, et la base de données enregistre les chemins des photos tels que le conteneur les voit
(`/data/...`), pas tels que votre Mac les voit. Vous pouvez continuer à faire tourner LibrePhotos dans Docker Desktop, ou
commencer avec une bibliothèque vide dans l’app Mac et analyser de nouveau les mêmes dossiers : les photos, les dates, les lieux,
les objets et les visages reviennent depuis les fichiers, mais pas les albums, les noms de visages, les favoris et les autres modifications faites
dans LibrePhotos.

### Les Mac Intel et le Mac App Store {#limits}

Il n’y a pas de version pour les Mac Intel : ONNX Runtime, qui fait tourner les modèles d’apprentissage automatique, et les paquets
du décodeur RAW et de cryptographie que LibrePhotos utilise ne publient plus de paquets pour eux.

LibrePhotos Server n’est pas dans le Mac App Store, et ce n’est pas prévu. Les apps de ce magasin doivent tourner dans
le bac à sable d’Apple, qui ne laisse une app lire que les dossiers que vous choisissez dans sa propre boîte de dialogue chaque fois, ne permet pas
la mise à jour automatique, et n’autorise pas à télécharger les modèles d’apprentissage automatique après l’installation. La version
de ffmpeg que LibrePhotos fournit est sous licence GPL, ce que les conditions de l’App Store n’autorisent pas.

### La construire vous-même {#building-it-yourself}

Voir [la page pour les développeurs](../development/contribution/backend/macos-app.md).
