---
title: "LibrePhotos pour Windows"
description: "LibrePhotos pour Windows, pas à pas : l’installation, le premier démarrage, où se trouve le programme, comment le quitter, votre dossier de photos, la mise à jour, la sauvegarde et la désinstallation. Pour les administrateurs : le zip, les commandes, les ports et les fichiers."
sidebar_position: 5
---

:::tip Téléchargement
<Since version="1.7.0" /> [**Télécharger LibrePhotos pour Windows**](https://github.com/LibrePhotos/librephotos/releases/latest/download/LibrePhotos-Setup.exe)
(`LibrePhotos-Setup.exe`, pour Windows 10 et 11 en 64 bits). Il ne demande aucun droit d’administrateur.

Il existe aussi un zip sans programme d’installation, voir [L’exécuter depuis le zip](windows-administrators.md#running-it).
:::

## De quoi s’agit-il ? {#what-is-it}

LibrePhotos pour Windows est un programme pour votre propre PC. Il lit vos photos, reconnaît ce qu’elles montrent, et vous
permet de les chercher, par exemple « chien » ou « plage ».

Vous utilisez LibrePhotos dans une fenêtre qui lui est propre. La fenêtre affiche LibrePhotos comme le fait un navigateur
web : vos photos restent sur votre PC, et LibrePhotos ne les envoie nulle part. Quand vous fermez la fenêtre, LibrePhotos continue de tourner en
arrière-plan avec une petite icône dans la zone de notification, en bas à droite de l’écran, voir [Où est LibrePhotos ?](#tray)

Si vous voulez seulement regarder les images de vos dossiers, sans les chercher par ce qu’elles montrent, [LibrePhotos
Viewer](../user-guide/desktop/index.md) suffit. [De quel programme ai-je besoin ?](/download) vous aide à choisir.

## Comment l’installer ? {#installing}

<Since version="1.7.0" /> Le programme d’installation place LibrePhotos dans votre propre compte utilisateur. Il ne demande aucun droit
d’administrateur et ne change rien pour les autres utilisateurs du PC.

1. Téléchargez `LibrePhotos-Setup.exe` (voir ci-dessus). Il fait environ 110 Mo.
2. Double-cliquez dessus. Windows peut afficher **Windows a protégé votre ordinateur**, car le programme d’installation n’est pas encore
   signé : cliquez sur **Informations complémentaires**, puis sur **Exécuter quand même**.
3. Choisissez comment vous voulez ouvrir LibrePhotos. **Placer une icône LibrePhotos sur le bureau** est coché,
   **Ouvrir LibrePhotos automatiquement au démarrage de l’ordinateur** ne l’est pas. Cliquez sur **Installer**.
4. Laissez **Ouvrir LibrePhotos maintenant** coché et cliquez sur **Terminer**. LibrePhotos s’ouvre dans sa fenêtre, voir [Que se passe-t-il
   à la première ouverture ?](#first-start)

Le programme d’installation parle la langue de Windows, en anglais, en allemand ou en français pour l’instant.

## Que se passe-t-il à la première ouverture ? {#first-start}

LibrePhotos s’ouvre tout seul. Le premier démarrage prend une minute ou deux. La page indique **LibrePhotos se prépare**
et se transforme en LibrePhotos quand c’est terminé.

![La page que LibrePhotos affiche au premier démarrage : LibrePhotos se prépare. C’est le premier démarrage. Cela prend une minute ou deux. LibrePhotos s’ouvre ensuite ici tout seul.](/img/guide/first-start-getting-ready.webp)

Si la page indique autre chose, voir [Que faire s’il ne démarre pas ?](#if-it-does-not-start)

<Since version="1.8.0" /> LibrePhotos pose ensuite trois courtes questions :

1. Ce que vous aimeriez faire avec vos photos.
2. Votre nom. Sur votre propre PC, vous n’avez pas besoin de mot de passe, voir [Ai-je besoin d’un mot de
   passe ?](../user-guide/other-devices.md#without-a-password)

   ![La deuxième question : Comment vous appelez-vous ? LibrePhotos ouvre vos photos sur cet ordinateur sans mot de passe. Un champ avec le nom Anna, le lien Laisser Windows demander qui je suis à chaque fois, et les boutons Retour et Continuer.](/img/guide/first-start-name.webp)

3. Où sont vos photos, voir [Quel dossier choisir ?](#photo-folder)

<Since version="1.8.0" /> LibrePhotos lit ensuite vos photos. Les premières apparaissent après quelques secondes, et les
autres suivent toutes seules. Vous pouvez les regarder pendant la lecture. [Premiers
pas](../user-guide/first-steps.md#first-time-setup-wizard) donne plus de détails sur les questions.

Pour reconnaître ce que montrent vos photos, LibrePhotos télécharge environ 650 Mo une seule fois. Cela demande une connexion internet.
Ensuite, vous pouvez saisir ce que vous cherchez dans la zone de recherche en haut :

<Screenshot id="search-results" />

## Où est LibrePhotos ? Je ne vois aucune fenêtre. {#tray}

LibrePhotos tourne en arrière-plan. Son icône est dans la zone de notification, en bas à droite de l’écran, à côté de l’horloge.
Windows 11 peut cacher une nouvelle icône derrière la flèche **^** (**Afficher les icônes cachées**). Faites-la glisser de là vers la barre des tâches
pour la garder visible.

Cliquez sur l’icône pour ouvrir vos photos. Faites un clic droit dessus pour son menu :

| Élément du menu | Ce qu’il fait |
|---|---|
| La première ligne en grisé | Ce que fait LibrePhotos |
| **Ouvrir mes photos** (aussi un simple clic) | Ouvre la [fenêtre de LibrePhotos](#app-window), ou la met au premier plan |
| <Since version="1.8.0" /> **Ouvrir dans le navigateur** | Ouvre LibrePhotos dans un onglet de votre navigateur web à la place |
| Une mise à jour, quand il y en a une | [Mises à jour depuis LibrePhotos](#update-from-the-app) |
| **Démarrer avec l’ordinateur** | Coché quand LibrePhotos démarre tout seul après votre connexion à Windows |
| **Aide** | Ouvre cette page |
| **Plus** | **Rechercher des mises à jour** (voir [Comment savoir qu’il y a une mise à jour ?](#update-notifications)), **Ouvrir le dossier de données** et **Ouvrir les journaux** |
| **Quitter LibrePhotos** | Voir [Comment quitter LibrePhotos ?](#quitting) |

<Since version="1.4.0" /> L’icône apparaît dès que LibrePhotos démarre. Pendant le démarrage, la première ligne de son
menu indique ce qu’il fait : **Démarrage…**, **Mise à jour de la base de données (3 sur 7)** après une mise à jour, **Démarrage des
services…**, et enfin **LibrePhotos est en cours d’exécution**. Le premier démarrage après une mise à jour affiche aussi une notification,
car la mise à jour de la base de données peut prendre quelques minutes.

## Pourquoi une fenêtre à part ? {#app-window}

<Since version="1.8.0" /> LibrePhotos s’ouvre dans une fenêtre qui lui est propre, avec l’icône LibrePhotos dans la barre des tâches et sans
la barre d’adresse, les onglets et les favoris d’un navigateur. La fenêtre est une fenêtre d’application de Microsoft Edge, fourni avec
Windows. Sans Edge, LibrePhotos utilise Google Chrome ou Brave, et sans aucun des deux un onglet de votre navigateur web.

La fenêtre garde sa propre connexion et ses propres paramètres, séparés de votre navigateur. Elle ne modifie ni votre navigateur, ni ses
favoris, ni son historique, et elle ne devient pas votre navigateur par défaut. Fermer la fenêtre ne quitte pas LibrePhotos :
cliquez sur l’icône de la zone de notification pour la rouvrir. Quitter LibrePhotos ferme aussi la fenêtre.

Pour utiliser LibrePhotos une fois dans un onglet de votre navigateur, choisissez **Ouvrir dans le navigateur** dans le [menu de l’icône de la zone de notification](#tray).
Pour toujours obtenir un onglet, lancez `librephotos.exe run --browser-tab`, ou définissez la variable d’environnement
`LIBREPHOTOS_OPEN_IN` sur `browser`, voir [Options](windows-administrators.md#options).

## Comment quitter LibrePhotos ? {#quitting}

<Since version="1.8.0" /> Cliquez sur le bouton rond avec vos initiales en haut à droite de LibrePhotos et choisissez
**Quitter LibrePhotos** :

<Screenshot id="account-menu" />

La page indique alors **LibrePhotos est fermé** et comment le rouvrir. Laissez-la ouverte si vous voulez : elle continue toute seule
dès que LibrePhotos fonctionne de nouveau. LibrePhotos demande d’abord confirmation quand il travaille encore sur vos photos ou quand
des photos sont encore en cours d’envoi. Seuls les administrateurs, comme la personne qui a installé LibrePhotos, voient cet élément, et seulement dans
un navigateur sur ce PC.

**Quitter LibrePhotos** dans le [menu de l’icône de la zone de notification](#tray) fait la même chose. Fermer la fenêtre ou le navigateur ne quitte pas LibrePhotos.

Quitter peut prendre jusqu’à une demi-minute pendant que LibrePhotos travaille sur une photo. L’icône de la zone de notification indique **Fermeture…**
jusqu’à la fin, et LibrePhotos reprend ce travail au prochain démarrage.

## Comment le rouvrir ? {#opening-again}

Double-cliquez sur l’icône LibrePhotos de votre bureau, ou ouvrez le menu Démarrer, saisissez `LibrePhotos` et appuyez sur Entrée. Cela
ouvre la fenêtre avec vos photos, ou la met au premier plan. Cela fonctionne aussi quand LibrePhotos est déjà ouvert. L’ouvrir pendant qu’il se ferme
attend la fin de la fermeture, puis le démarre.

### Que se passe-t-il si j’ouvre un favori alors que LibrePhotos est fermé ? {#bookmark}

<Since version="1.8.0" /> Quand vous ouvrez un favori de LibrePhotos alors qu’il n’est pas ouvert, la page indique **LibrePhotos est fermé** et
comment l’ouvrir. Ouvrez LibrePhotos, et la page continue toute seule. Si Windows demande qui vous êtes à chaque fois, confirmez-le dans la fenêtre qui s’ouvre ; l’ancienne page continue ensuite. Cela fonctionne dans un navigateur de ce PC dans lequel un administrateur
a déjà ouvert LibrePhotos ; tout autre navigateur affiche sa propre page d’erreur.

Si un autre programme utilise plus tard l’adresse, le navigateur affiche ce programme, et la page de LibrePhotos a disparu pour de bon. Après
la désinstallation de LibrePhotos, le navigateur affiche encore **LibrePhotos est fermé** à l’ancienne adresse tant que rien d’autre ne
l’utilise. Supprimez le favori, ou les données de site de `127.0.0.1` dans les paramètres du navigateur, pour vous en débarrasser.

## LibrePhotos doit-il démarrer avec mon ordinateur ? {#open-at-start}

<Since version="1.8.0" /> LibrePhotos ne s’ouvre pas tout seul sauf si vous le voulez. Quand il est ouvert pour la deuxième fois et
contient des photos, il demande une fois : **Ouvrir LibrePhotos automatiquement au démarrage de l’ordinateur ?** Choisissez **Oui** et LibrePhotos
est prêt dès que vous l’ouvrez. Il reste en arrière-plan et n’ouvre aucune fenêtre, donc Windows ne demande rien non plus
tant que vous n’ouvrez pas LibrePhotos vous-même. Il ne redemande pas,
et pas du tout si vous l’avez activé dans le programme d’installation.

Vous pouvez le changer à tout moment, dans **Administration** sous **Paramètres du site** (**Ouvrir LibrePhotos automatiquement au démarrage de cet
ordinateur**), dans le [menu de l’icône de la zone de notification](#tray), ou dans **Paramètres > Applications > Démarrage** de Windows. La question
et le commutateur ne sont affichés qu’à un administrateur, dans un navigateur sur le PC où tourne LibrePhotos.

## Quel dossier choisir ? {#photo-folder}

<Since version="1.8.0" /> La liste affiche votre dossier Images, chaque lecteur connecté avec son nom, comme
**Photos (E:)**, vos dossiers Bureau, Documents et Téléchargements, et en dessous les autres dossiers de votre dossier
utilisateur sous **Autres dossiers de** et votre nom. Cliquez sur le dossier qui contient vos photos. Les dossiers qu’il contient
sont inclus. Cliquez sur la flèche devant un dossier pour voir les dossiers qu’il contient.

<Since version="1.10.0" /> En dernier, la liste affiche le lecteur où se trouve Windows, comme **Windows (C:)**. Cliquez
dessus pour voir ses dossiers, puis sur celui qui contient vos photos, comme `C:\Photos`.

![Question 3 sur 3, Où sont vos photos ? La liste affiche Images, les lecteurs Data (D:) et Photos (E:), Bureau, Documents, Téléchargements, Autres dossiers de Anna et Windows (C:), avec l’indication : Vos photos sont sur un disque externe ? Branchez-le. Il apparaît ici.](/img/guide/choose-photo-folder.webp)

Vous pouvez choisir un autre dossier plus tard : cliquez sur le bouton rond avec vos initiales, choisissez **Paramètres**, et sous
**Compte et dossier de photos** cliquez sur **Choisir un autre dossier**. La même liste s’affiche. Cela fonctionne aussi quand le
lecteur de l’ancien dossier n’est pas connecté.

Un lecteur réseau apparaît dès qu’il a une lettre de lecteur (Explorateur de fichiers → **Ce PC** → **Connecter un lecteur réseau**). Les dossiers
de Windows et de vos programmes, ainsi que `AppData`, ne sont pas proposés,
voir [Dossiers que LibrePhotos ne propose pas](windows-administrators.md#photos-option).

### Mes photos sont sur un disque externe {#external-drive}

<Since version="1.8.0" /> Branchez le disque. Il apparaît dans la liste après quelques secondes. Cliquez sur le dossier qui contient vos
photos.

Vous pouvez ensuite débrancher le disque. Vous pouvez toujours parcourir vos photos et les chercher, car LibrePhotos
en garde des copies plus petites sur votre PC. Rien n’est supprimé. Quand vous rebranchez le disque, LibrePhotos le remarque
et ajoute vos nouvelles photos tout seul. Quand le disque a reçu une autre lettre, comme F: au lieu de E:, LibrePhotos
passe dessus tout seul ou vous demande une fois : **Vos photos sont maintenant sur F:**, avec **Utiliser ce dossier**. Voir [Photos sur
un disque externe](../user-guide/library.md#external-drive).

## Que faire s’il ne démarre pas ? {#if-it-does-not-start}

<Since version="1.8.0" /> La page de votre navigateur indique ce qui s’est passé. Vos photos sont en sécurité dans tous
ces cas. LibrePhotos marque correctement ses propres fichiers JavaScript même quand Windows enregistre un autre type pour
eux, donc une telle entrée de Windows ne laisse plus une page blanche. Vous n’avez pas besoin de modifier le registre.

| La page indique | Que faire |
|---|---|
| **LibrePhotos n’a pas pu démarrer** | Rouvrez LibrePhotos de la même façon que la première fois. La même page continue alors toute seule. S’il indique de nouveau cela, redémarrez l’ordinateur et réessayez. |
| **LibrePhotos n’est plus ouvert** | Il a été fermé, ou il s’est arrêté tout seul. Rouvrez LibrePhotos. |
| **Il n’y a pas assez d’espace libre sur cet ordinateur** | Supprimez ce dont vous n’avez plus besoin, videz la Corbeille, et rouvrez LibrePhotos. |
| **Un autre programme gêne** | Redémarrez l’ordinateur et ouvrez LibrePhotos avant les autres programmes. Si cela persiste, voir [Utiliser un autre port](windows-administrators.md#using-another-port). |

Si aucune page n’est ouverte, une boîte de message indique la même chose. Vous pouvez rouvrir LibrePhotos sans fermer d’abord
la boîte.

S’il ne démarre toujours pas, la raison se trouve dans un fichier nommé `console.log` :

1. Appuyez sur **touche Windows + R**.
2. Collez `%LOCALAPPDATA%\LibrePhotos\logs` et appuyez sur Entrée. Un dossier s’ouvre.
3. Ouvrez `console.log`. La raison se trouve vers la fin. Si vous avez rouvert LibrePhotos depuis,
   elle se trouve dans `console.previous.log`.

Pour demander de l’aide, envoyez la fin de ce fichier avec votre question. Relisez-la d’abord : elle peut contenir les noms de
vos photos et de vos dossiers.

### Mes vidéos n’ont pas de miniatures {#videos-without-thumbnails}

<Since version="1.9.0" /> Si Windows bloque ffmpeg, le programme avec lequel LibrePhotos fabrique les miniatures des vidéos, le journal
l’indique une fois : « Windows does not let ffmpeg run ». Smart App Control, une stratégie d’entreprise ou un antivirus en est la cause.
Autorisez `ffmpeg_bin\ffmpeg.exe` dans le dossier de LibrePhotos à cet endroit, puis analysez de nouveau vos photos.

## Puis-je voir mes photos sur mon téléphone ? {#other-devices}

<Since version="1.8.0" /> LibrePhotos ne s’ouvre que sur ce PC tant que vous n’y laissez pas entrer d’autres appareils. Pour un téléphone, une
tablette ou un autre ordinateur de votre réseau domestique :

1. <Since version="1.9.0" /> Cliquez sur l’icône de téléphone (**Téléphone et famille**) en haut à droite sur ce PC. Jusqu’à la 1.8.0, ouvrez **Menu du compte > Administration**
   et cliquez sur **Voir comment** sous **Téléphone et autres appareils**.
2. Choisissez un mot de passe si vous n’en avez pas, et cliquez sur **L’ouvrir aux autres appareils**. Quand Windows pose une question sur
   le réseau, cliquez sur **Autoriser** ; il peut demander un mot de passe d’administrateur.
3. Pointez l’appareil photo de votre téléphone vers le code de la page, et connectez-vous avec votre nom et votre mot de passe. La page
   explique aussi comment [sauvegarder le téléphone](../user-guide/other-devices.md#back-up-your-phone).

Cela reste ainsi, aussi quand LibrePhotos démarre avec Windows. Si le téléphone ne peut pas se connecter, le réseau
est souvent réglé sur **Réseau public** dans Windows ; [Téléphone et autres appareils](../user-guide/other-devices.md)
explique comment le changer, comment refermer LibrePhotos aux autres appareils et que faire si vous avez oublié
votre mot de passe.

## Dans quelle langue parle-t-il ? {#language}

<Since version="1.8.0" /> Le menu de la zone de notification, les notifications, les boîtes de message et les pages que LibrePhotos affiche pendant son démarrage ou
après un démarrage échoué utilisent la langue d’affichage de Windows, en anglais, en allemand ou en français pour l’instant ; toute autre langue donne
l’anglais. `LIBREPHOTOS_LANGUAGE=en`, `=de` ou `=fr` la remplace. La langue de LibrePhotos lui-même se règle dans **Paramètres**.
Les journaux restent en anglais. Comment ajouter une langue :
[Textes en dehors de l’application web](../development/contribution/app-texts.md).

## Comment mettre à jour ? {#updating}

Une mise à jour remplace le dossier du programme et garde le dossier de données : vos photos, albums, personnes, utilisateurs
et paramètres sont tous encore là ensuite. LibrePhotos peut le faire lui-même ([Mise à jour depuis
LibrePhotos](#update-from-the-app)) ; la [mise à jour à la main](windows-administrators.md#update-by-hand) fonctionne pour toutes les versions.

### Comment LibrePhotos se met-il à jour tout seul ? {#update-from-the-app}

<Since version="1.5.0" /> Quand une version plus récente est sortie (voir [Savoir quand il y a une
mise à jour](#update-notifications)), LibrePhotos la télécharge et redémarre dessus. La première version
qui sait le faire est la 1.5.0 : pour passer de la 1.4.0 ou plus ancienne à la 1.5.0, mettez à jour [à la main](windows-administrators.md#update-by-hand)
une fois.

1. [Sauvegardez](#backing-up) la base de données si vous voulez une copie sur un autre disque. LibrePhotos fait lui-même une copie
   dans `db\backups` avant de mettre à jour la base de données.
2. Dans le navigateur, ouvrez **Administration** et cliquez sur **Télécharger la mise à jour** dans la carte **Mise à jour disponible**.
   Ou faites un clic droit sur l’icône LibrePhotos de la zone de notification et choisissez **Télécharger LibrePhotos 1.5.0**.
3. LibrePhotos télécharge la version depuis GitHub tout en continuant de fonctionner. La carte
   indique où en est le téléchargement, et le menu de la zone de notification indique **Téléchargement de la 1.5.0 (42 %)**. Un téléchargement interrompu
   reprend là où il s’était arrêté quand vous réessayez.
4. Quand la carte indique que la mise à jour est téléchargée et vérifiée (et qu’une notification indique « LibrePhotos 1.5.0
   est prêt »), cliquez sur **Redémarrer pour mettre à jour** sur la carte, ou choisissez **Redémarrer pour passer à la 1.5.0** dans
   le menu de la zone de notification. Si une tâche comme une analyse est en cours, LibrePhotos demande d’abord ; la tâche continue
   après le redémarrage.
5. LibrePhotos se ferme, met la nouvelle version en place et la démarre. Après une minute ou deux (plus longtemps
   quand la version met à jour la base de données), la page du navigateur se recharge toute seule sur la nouvelle version.

Si la nouvelle version ne démarre pas, rien n’est supprimé et une boîte de message indique où se trouve l’ancienne version ;
[Revenir en arrière](#going-back) donne les étapes.

Ce que fait une mise à jour sur votre disque, comment LibrePhotos vérifie le téléchargement, et quand il ne peut pas se mettre à jour tout seul : [Ce que fait
une mise à jour](windows-administrators.md#update-on-disk).

### Comment savoir qu’il y a une mise à jour ? {#update-notifications}

<Since version="1.5.0" /> LibrePhotos demande à GitHub une fois par jour si une version plus récente est sortie (voir
[Rechercher les nouvelles versions](environment-variables.md#update-check) pour ce que cela envoie). Quand il y en a
une et que son `librephotos-windows-x64.zip` peut être téléchargé :

- une notification Windows indique « LibrePhotos 1.5.0 est disponible » une fois pour cette version ;
- le menu de la zone de notification propose **Télécharger LibrePhotos 1.5.0**, qui [met à jour depuis LibrePhotos](#update-from-the-app)
  (là où LibrePhotos ne peut pas se mettre à jour tout seul : **Mise à jour vers la 1.5.0 disponible...**, qui ouvre ces étapes) ;
- les administrateurs voient une carte **Mise à jour disponible** en haut de la zone d’administration, avec **Télécharger la mise à jour**
  (ou **Comment mettre à jour l’application Windows**), **Notes de version** et **Ignorer cette version**.

**Plus** > **Rechercher des mises à jour** dans le menu de la zone de notification demande tout de suite et répond par une notification, aussi quand
LibrePhotos est à jour. Une version ignorée dans la page d’administration n’est plus annoncée ; la suivante
l’est. Pour désactiver la vérification, désactivez **Rechercher les nouvelles versions** dans **Administration > Paramètres
du site**.

## Comment sauvegarder ma bibliothèque ? {#backing-up}

La sauvegarde la plus complète est une copie de tout le dossier de données, `%LOCALAPPDATA%\LibrePhotos`. Il peut
faire de nombreux Go, surtout des miniatures et des modèles d’apprentissage automatique, que LibrePhotos refait par une
nouvelle analyse ou télécharge de nouveau. Si c’est trop, sauvegardez au moins ces deux éléments, que rien ne peut refaire :

| Quoi | Pourquoi |
|---|---|
| Le dossier `db` | La base de données : utilisateurs, albums, personnes et noms des visages, favoris, notes, légendes, paramètres. |
| `protected_media\secret.key` (1.3.0 et plus ancien : `logs\secret.key`) | Chiffre le mot de passe enregistré du serveur e-mail et les mots de passe d’application Nextcloud, et signe chaque connexion. Sans lui, tout le monde doit se reconnecter et ces mots de passe doivent être saisis de nouveau. |

Deux petits dossiers de `protected_media` valent aussi la peine d’être copiés : `faces` (les images de visages affichées
sous Personnes) et `avatars` (les photos de profil).

### Faire une sauvegarde {#making-a-backup}

1. Faites un clic droit sur l’icône LibrePhotos de la zone de notification et choisissez **Plus** > **Ouvrir le dossier de données**. (Sans l’icône :
   saisissez `%LOCALAPPDATA%\LibrePhotos` dans la barre d’adresse de l’Explorateur de fichiers et appuyez sur Entrée.)
2. Faites de nouveau un clic droit sur l’icône et choisissez **Quitter LibrePhotos**. Attendez qu’elle disparaisse : une copie de
   la base de données faite pendant que LibrePhotos tourne peut être incomplète.
3. Copiez le dossier `db`, avec tout ce qu’il contient, à un endroit sûr, par exemple un disque externe :
   faites un clic droit sur `db`, choisissez **Copier**, ouvrez le dossier de destination et appuyez sur Ctrl+V. S’il contient des fichiers
   nommés `librephotos.sqlite3-wal` ou `librephotos.sqlite3-shm`, ils font partie de la base de données
   et doivent aussi être copiés.
4. Ouvrez `protected_media` et copiez `secret.key` au même endroit sûr, ainsi que les dossiers `faces` et
   `avatars` si vous le souhaitez. Avec la 1.3.0 ou plus ancienne, `secret.key` se trouve plutôt dans `logs`.
5. Redémarrez LibrePhotos.

Pour la sauvegarde complète, copiez à l’étape 3 tout le dossier `LibrePhotos` à la place, et sautez l’étape 4.

<Since version="1.4.0" /> Les copies automatiques de `db\backups` sont faites sur le même disque que la base de données,
donc elles aident après une mise à jour échouée, mais pas quand le disque tombe en panne. Voir [Sauvegardes
automatiques](upgrading.md#sqlite-backups).

### Comment restaurer une sauvegarde ? {#restoring}

1. Quittez LibrePhotos (zone de notification : **Quitter LibrePhotos**).
2. Ouvrez le dossier de données (`%LOCALAPPDATA%\LibrePhotos`) et renommez le dossier `db` en `db-broken`.
3. Copiez le dossier `db` de votre sauvegarde dans le dossier de données.
4. Copiez `secret.key` de votre sauvegarde dans `protected_media`, en remplaçant celui qui s’y trouve, ainsi que les
   dossiers `faces` et `avatars` si vous les avez sauvegardés. Quand vous revenez à la 1.3.0 ou plus ancienne, copiez
   plutôt `secret.key` dans `logs`, sous le nom `logs\secret.key` : ces versions le cherchent là.
5. Démarrez la version avec laquelle vous avez fait la sauvegarde (ou une plus récente, qui met de nouveau la base de données à jour).
   Les versions après la 1.3.0 refusent de démarrer sur une base de données qu’une version plus récente a mise à jour, voir [Revenir à
   une version plus ancienne](upgrading.md#downgrade).
6. Quand tout fonctionne, supprimez `db-broken`.

Pour restaurer une sauvegarde complète, quittez LibrePhotos, renommez le dossier de données `LibrePhotos` en
`LibrePhotos-broken`, et copiez votre sauvegarde à sa place.

Pour restaurer plutôt une des copies automatiques de `db\backups`, voir [Restaurer une
sauvegarde](upgrading.md#restore) sur la page Mise à niveau.

### Comment revenir à la version précédente ? {#going-back}

La version précédente se trouve dans `librephotos-old` à côté du dossier du programme, que vous ayez mis à jour [depuis
LibrePhotos](#update-from-the-app) ou [à la main](windows-administrators.md#update-by-hand).

1. Quittez LibrePhotos.
2. Dans `C:\Users\<you>\LibrePhotos-app` (la version installée : `%LOCALAPPDATA%\Programs\LibrePhotos`),
   renommez le nouveau dossier `librephotos` en `librephotos-new`, et `librephotos-old` en
   `librephotos`. <Since version="1.7.0" /> **Paramètres > Applications > Applications installées** affiche la version à laquelle vous êtes
   revenu une fois qu’elle a démarré.
3. Si la nouvelle version a mis à jour la base de données, remettez la base de données d’avant la mise à jour :
   [votre propre sauvegarde](#restoring), ou la copie automatique la plus récente dans `db\backups`, celle qui porte
   le nom de la nouvelle version ([Restaurer une sauvegarde](upgrading.md#restore)). Une version plus ancienne ne peut pas fonctionner sur la base de données qu’une version
   plus récente a mise à jour : les versions après la 1.3.0 refusent de démarrer et le disent, la 1.3.0 et les plus anciennes démarrent
   mais échouent plus tard.
4. Quand vous revenez à la 1.3.0 ou plus ancienne et que la nouvelle version a déplacé la clé secrète, copiez
   `protected_media\secret.key` vers `logs\secret.key`.
5. Lancez `librephotos.exe` dans le dossier `librephotos`.

Les changements faits avec la version plus récente (visages nommés, albums modifiés) ne sont pas dans l’ancienne base de données. La
prochaine analyse retrouve les photos ajoutées depuis.

## Comment supprimer LibrePhotos ? {#uninstalling}

<Since version="1.7.0" /> La version installée :

1. Quittez LibrePhotos (zone de notification : **Quitter LibrePhotos**).
2. Ouvrez **Paramètres > Applications > Applications installées**, cliquez sur **...** à côté de **LibrePhotos** et choisissez
   **Désinstaller** (Windows 10 : **Paramètres > Applications**, cliquez sur **LibrePhotos**, puis sur **Désinstaller**).
3. Le programme de désinstallation supprime le dossier du programme `%LOCALAPPDATA%\Programs\LibrePhotos` (avec
   `librephotos-old` et toute mise à jour téléchargée qu’il contient), les raccourcis du menu Démarrer et du bureau et le
   démarrage à la connexion. Puis il demande s’il faut aussi supprimer votre bibliothèque dans `%LOCALAPPDATA%\LibrePhotos` ;
   il la garde sauf si vous cliquez sur **Oui**, et il ne supprime jamais un dossier de données qui est le vôtre
   (`--data-dir`) : supprimez-le vous-même si vous n’en voulez plus, comme à l’étape 3 ci-dessous.

Le zip n’installe rien en dehors de son dossier : pas d’entrée dans le menu Démarrer, pas de service et pas de paramètres
du registre. Pour le supprimer :

1. Quittez LibrePhotos (zone de notification : **Quitter LibrePhotos**).
2. Supprimez le dossier du programme, par exemple `C:\Users\<you>\LibrePhotos-app` (avec `librephotos`
   et tout `librephotos-old` qu’il contient), et les raccourcis que vous avez faits vers lui.
3. Seulement si vous ne voulez pas garder votre bibliothèque : supprimez le dossier de données, `%LOCALAPPDATA%\LibrePhotos`
   (ou le dossier que vous avez donné avec `--data-dir`). Il contient la base de données, les miniatures, les modèles et les journaux
   et peut faire de nombreux Go. [Sauvegardez-le](#backing-up) d’abord si vous pourriez vouloir retrouver vos albums, vos personnes et vos
   paramètres : si vous le gardez, une installation ultérieure reprend la bibliothèque là où vous l’avez laissée.

Vos photos dans vos propres dossiers ne sont touchées par rien de tout cela.

## Pour les administrateurs {#administrators}

Comment fonctionne LibrePhotos pour Windows, l’exécuter depuis le zip, mettre à jour à la main, les fichiers et les processus, les options et
les ports : [LibrePhotos pour Windows : pour les administrateurs](windows-administrators.md).

## Versions antérieures {#earlier-versions}

En quoi les versions plus anciennes différaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.7.0**

- [De quoi s’agit-il ?](#what-is-it) : LibrePhotos s’ouvrait dans un onglet de votre navigateur web.
- [Comment l’installer ?](#installing) : l’icône du bureau était désactivée sauf si vous la cochiez, les deux choix s’appelaient **Créer un raccourci sur le bureau** et **Démarrer LibrePhotos à ma connexion à Windows**, et le programme d’installation n’existait qu’en anglais.
- [Que se passe-t-il à la première ouverture ?](#first-start) : la page indiquait « LibrePhotos se met à jour » pendant le premier démarrage.
- [Où est LibrePhotos ? Je ne vois aucune fenêtre.](#tray) : le menu n’avait ni **Démarrer avec l’ordinateur** ni **Aide**, **Ouvrir mes photos** s’appelait **Ouvrir LibrePhotos**, et les éléments de **Plus** se trouvaient dans le menu lui-même.
- [Comment quitter LibrePhotos ?](#quitting) : **Quitter LibrePhotos** dans le menu de la zone de notification était le seul moyen de quitter.
- [Comment quitter LibrePhotos ?](#quitting) : l’icône disparaissait tout de suite, alors que LibrePhotos se fermait encore.
- [Quel dossier choisir ?](#photo-folder) : seuls les dossiers de votre dossier utilisateur pouvaient être choisis, sauf si vous démarriez LibrePhotos avec `--photos`.
- [Que faire s’il ne démarre pas ?](#if-it-does-not-start) : une page déjà ouverte continuait d’indiquer « LibrePhotos démarre » quand le démarrage échouait ou que LibrePhotos était fermé.
- [Puis-je voir mes photos sur mon téléphone ?](#other-devices) : les autres appareils demandaient un raccourci avec `run --host 0.0.0.0`, et le démarrage avec Windows l’ignorait. Un tel raccourci fonctionne toujours.
- [Dans quelle langue parle-t-il ?](#language) : le menu de la zone de notification, les notifications, les boîtes de message et les pages de démarrage n’existaient qu’en anglais.
- [Comment LibrePhotos se met-il à jour tout seul ?](#update-from-the-app) : une longue tâche pouvait échouer quand LibrePhotos était fermé pour la troisième fois pendant qu’elle tournait.
