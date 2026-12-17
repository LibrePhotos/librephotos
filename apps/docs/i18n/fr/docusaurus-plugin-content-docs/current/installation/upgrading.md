---
title: "Mise à niveau"
description: "Comment LibrePhotos met à niveau sa base de données, les sauvegardes SQLite automatiques et comment en restaurer une, le retour à une version plus ancienne, et la mise à niveau en deux étapes pour les installations antérieures à 2026w10."
sidebar_position: 13
---

# Mettre à niveau LibrePhotos

:::info Sous Windows, sur un Mac ou sous Linux
LibrePhotos vous prévient quand une nouvelle version est disponible et se met à jour en deux clics : voir [Mettre à jour sous Windows](windows-standalone.md#updating), [sur un Mac](macos.md#updating) ou [sous Linux](linux.md#updating). La majeure partie de cette page s’adresse aux administrateurs qui font tourner LibrePhotos avec Docker.
:::

Chaque version de LibrePhotos apporte ses propres migrations de base de données. Le backend les applique tout seul à chaque démarrage, donc mettre à niveau consiste normalement à récupérer les nouvelles images et à les redémarrer. Les commandes exactes dépendent de la façon dont vous avez installé LibrePhotos :

- [Installation Docker standard](standard-install.md#updating)
- [Déploiement en conteneur unique](unified-deployment.md) : récupérez de nouveau `reallibrephotos/librephotos-unified` et recréez le conteneur.
- [unRAID](unraid.md)
- [Windows autonome](windows-standalone.md#updating) : <Since version="1.5.0" /> **Télécharger la mise à jour** sur la carte Mise à jour disponible (ou dans le menu de la zone de notification), puis **Redémarrer pour mettre à jour**. À la main, et jusqu’à 1.4.0 : quittez LibrePhotos depuis la zone de notification, renommez l’ancien dossier du programme, décompressez la nouvelle version à côté et lancez-la.
- [Application Mac](macos.md#updating) : <Since version="1.7.0" /> **Télécharger la mise à jour** sur la carte Mise à jour disponible (ou dans le menu de la barre des menus), puis **Redémarrer pour mettre à jour** ; la version précédente reste à côté de l’application sous le nom `LibrePhotos Server.app-old`.
- [Application Linux](linux.md#updating) : <Since version="1.9.0" /> **Télécharger la mise à jour** sur la carte Mise à jour disponible, puis **Redémarrer pour mettre à jour**, ou relancez la commande d’installation ; la version précédente reste à côté du dossier du programme sous le nom `librephotos-old`.
- [Kubernetes](https://github.com/LibrePhotos/librephotos/tree/dev/deploy/k8s#upgrading) : les étiquettes d’image dans `kustomization.yaml` sont figées, donc récupérez l’étiquette de la nouvelle version, dont les manifestes nomment les images. Depuis 1.3.0, les manifestes font tourner PostgreSQL 16 au lieu de 13, donc une ancienne installation doit d’abord déplacer sa base de données par un export puis une restauration. <Since version="1.8.0" /> `DB_NAME` est passé de `config/backend.env` à `config/database.env`, que PostgreSQL lit maintenant aussi, pour nommer la base qu’il crée sur un nouveau volume et dans ses sondes. Si vous aviez modifié `DB_NAME` dans `backend.env`, définissez-le de nouveau dans le nouveau fichier.

<Since version="1.5.0" /> LibrePhotos a besoin de PostgreSQL 15 ou plus récent. Les fichiers Compose fournis (18) et les manifestes Kubernetes (16) font déjà tourner une version plus récente ; si vous pointez LibrePhotos vers votre propre PostgreSQL 14 ou plus ancien, mettez ce serveur à niveau avant de mettre à jour LibrePhotos, sinon le backend s’arrête au démarrage avec une erreur qui indique la version.

Sauvegardez votre base de données avant toute mise à niveau. C’est le seul moyen de revenir en arrière si une migration échoue en cours de route, et cela ne coûte presque rien :

```sh
# Standard Docker setup, from the folder with your docker-compose.yml and .env
docker compose exec -T db pg_dump -U docker librephotos > librephotos-backup.sql
```

Remplacez `docker` et `librephotos` par les valeurs `dbUser` et `dbName` de votre `.env` si vous les avez changées.

La version [Windows autonome](windows-standalone.md) et le [déploiement en conteneur unique](unified-deployment.md) avec SQLite font eux-mêmes cette sauvegarde, voir plus bas. Sous Windows, gardez aussi votre propre copie du dossier `db` et de `protected_media\secret.key` sur un autre disque, comme le montre pas à pas [Sauvegarder et restaurer](windows-standalone.md#backing-up).

<Since version="1.8.0" /> Les fichiers Docker Compose et les manifestes Kubernetes fournis donnent au backend 35 secondes pour s’arrêter, afin que les tâches en cours puissent se terminer ou être remises en file d’attente. Si vous faites tourner LibrePhotos avec vos propres réglages de déploiement, laissez au backend au moins 35 secondes avant de forcer son arrêt.

## « LibrePhotos est en cours de mise à jour » {#updating-screen}

<Since version="1.4.0" /> Jusqu’à 1.3.0, l’application web affichait des pages vides ou le message de connexion « No connection to backend server, try again in a few minutes. » tant que le backend ne répondait pas.

Pendant que le backend met à jour la base de données ou démarre, l’application web affiche une page qui l’indique, à la place de la connexion ou de vos photos. Elle vérifie toutes les 5 secondes et revient toute seule là où vous étiez quand LibrePhotos répond de nouveau ; **Vérifier maintenant** demande tout de suite.

- **LibrePhotos est en cours de mise à jour** : la mise à jour de la base de données est en cours. Quelques minutes, c’est normal ; une grande bibliothèque peut prendre plus de temps. N’arrêtez pas les conteneurs et ne quittez pas l’application Windows pendant ce temps. Au bout de 15 minutes, la page ajoute une indication ; si rien ne change pendant une heure, consultez `command_migrate.log` dans le dossier des journaux.
- **LibrePhotos se prépare** : <Since version="1.8.0" /> le premier démarrage d’une nouvelle application Windows ou Mac. Elle met en place la base de données, ce qui prend une minute ou deux.
- **LibrePhotos démarre** : la mise à jour est terminée et le backend démarre ses services.
- **LibrePhotos ne répond pas** : le navigateur ne reçoit aucune réponse du backend, par exemple pendant que son conteneur redémarre. Si cela dure, vérifiez que le conteneur backend (`docker compose ps`) ou l’application Windows est en cours d’exécution.
- **LibrePhotos n’est plus ouvert**, **LibrePhotos n’a pas pu démarrer** : <Since version="1.8.0" /> l’application Windows ou Mac s’est arrêtée. Voir [Si elle ne démarre pas](windows-standalone.md#if-it-does-not-start).
- **La mise à jour n’a pas pu se terminer** : la mise à jour de la base de données s’est arrêtée sur une erreur, et LibrePhotos n’a pas démarré. Vos photos n’ont pas changé. La raison se trouve dans le dossier des journaux, dans `command_migrate.log` (Docker) ou `console.log` (application Windows).
- **Cette version de LibrePhotos est trop ancienne pour être mise à jour en une seule étape** (code d’erreur E001) : voir [Mise à niveau depuis une version antérieure à 2026w10](#old-releases).
- **Cette base de données appartient à une version plus récente de LibrePhotos** (code d’erreur E002) : voir [Revenir à une version plus ancienne](#downgrade).

Sur une page d’échec, **Pour la personne qui gère ce serveur** affiche le code d’erreur, et **Copier les détails** (en HTTPS et sur `localhost`) copie l’état, le code d’erreur, la version et l’heure pour une demande d’aide.

### D’où vient cette page {#startup-page}

Du moment où le conteneur backend ou l’application Windows démarre jusqu’à ce que LibrePhotos serve, une petite page de démarrage répond sur le port du backend et dit ce qui se passe. Avec l’[installation Docker standard](standard-install.md), l’application web l’affiche comme décrit plus haut. Le [conteneur unique](unified-deployment.md) et l’[application Windows](windows-standalone.md) l’affichent aussi comme une page simple qui leur est propre, si bien qu’ouvrir LibrePhotos pendant une mise à jour affiche **LibrePhotos est en cours de mise à jour** au lieu de « connexion refusée ». L’application Windows et l’application Mac ouvrent tout de suite votre navigateur dessus.

<Since version="1.8.0" /> La page simple remarque d’elle-même quand plus rien ne répond et le dit, au lieu d’afficher « LibrePhotos démarre » pour toujours : après environ 15 secondes pour l’application Windows et Mac, après deux minutes pour le conteneur unique, qui est peut-être en train de redémarrer. Elle continue à demander et reprend toute seule dès que LibrePhotos répond de nouveau.

Après une mise à jour qui a échoué, le backend ne se ferme plus pour redémarrer en boucle. Il reste actif et continue d’afficher la page d’échec :

- **Trop ancienne** (E001) ou **base de données plus récente** (E002) : rien n’est réessayé, parce que la solution dépend de vous (voir les sections indiquées). Redémarrez le conteneur, ou relancez l’application Windows, une fois le problème réglé.
- **Toute autre raison** : Docker réessaie la sauvegarde et la mise à jour après 30 secondes, 1, 2 et 5 minutes, puis toutes les 5 minutes, si bien qu’une base de données arrivée tardivement finit par y arriver toute seule. Les applications Windows et Mac affichent l’échec sur la page ouverte puis se terminent, pour que le prochain démarrage ne soit pas bloqué ; sans page ouverte, un message l’indique.

La page n’affiche jamais de messages d’erreur ni de chemins de fichiers, seulement le code d’erreur ; les détails sont dans le dossier des journaux : `command_migrate.log`, ou `command_backup_database.log` quand la sauvegarde avant la mise à jour a échoué (Docker), et `console.log` sous Windows.

Avec Docker Compose, le contrôle de santé du backend interroge `/api/healthz/ready`, donc `docker compose ps` affiche le backend comme `starting` pendant la mise à jour, `healthy` une fois qu’il sert, et `unhealthy` après une mise à jour échouée (le contrôle de santé laisse 15 minutes à une mise à jour avant de la compter). `/api/healthz` répond dès les premières secondes, donc les scripts qui attendent que LibrePhotos serve doivent plutôt interroger `/api/healthz/ready`.

## Pages ouvertes pendant la mise à niveau {#open-pages}

<Since version="1.7.0" /> Un onglet du navigateur qui était ouvert pendant la mise à niveau de LibrePhotos fait encore tourner l’ancienne application web. Ses pages sont chargées par morceaux au fil de l’ouverture, et la nouvelle version n’a plus les anciens morceaux. Quand l’onglet en demande un, il se recharge une fois tout seul et charge ainsi la nouvelle application web. Cela peut aussi arriver quand vous ne faites que pointer un lien du menu, parce que LibrePhotos charge la page qui se cache derrière avant le clic. Si le morceau échoue encore à se charger dans la minute qui suit ce rechargement (le serveur est injoignable, ou un proxy sert autre chose pour `/assets/`), l’onglet ne se recharge pas de nouveau et affiche « Une erreur s’est produite » avec **Recharger**.

Jusqu’à 1.6.0, un tel onglet affichait « Something went wrong » tout de suite, et il fallait le recharger soi-même.

<Since version="1.8.0" /> Quand l’onglet demande *Quitter le site ?* avant ce rechargement (des fichiers sont en cours d’importation, ou une modification n’est pas enregistrée) et que vous restez, il réessaie pour le morceau manquant suivant une minute plus tard, et ses erreurs sont de nouveau enregistrées. Jusqu’à 1.7.0, un tel onglet ne se rechargeait plus jamais tout seul et n’enregistrait plus d’erreurs.

## La carte Mise à jour disponible {#update-available}

<Since version="1.5.0" /> Quand une version plus récente est sortie, les administrateurs voient une carte **Mise à jour disponible** en haut de **Menu du compte > Administration** : « LibrePhotos 1.5.0 est disponible », la version que vous utilisez, et la date de publication de la nouvelle. La barre latérale affiche un point à côté de la version, avec « Mise à jour disponible : 1.5.0 » quand vous la pointez.

- **Comment mettre à jour** ouvre les étapes pour votre installation : [Windows](windows-standalone.md#updating), ou le haut de cette page pour Docker et le reste. L’application Windows affiche à la place **Télécharger la mise à jour**, puis **Redémarrer pour mettre à jour**, et installe elle-même la version ([Mettre à jour depuis LibrePhotos](windows-standalone.md#update-from-the-app)).
- **Notes de version** ouvre la version sur GitHub. Lisez-les avant de mettre à jour : certaines versions demandent de faire quelque chose une fois.
- **Ignorer cette version** masque la carte et le point jusqu’à la sortie d’une version plus récente. **Annuler** dans le message qui suit, ou **Afficher à nouveau** sous **Rechercher les nouvelles versions** dans les paramètres du site, la fait revenir.
- Le bouton de fermeture masque la carte pendant une semaine.

Seuls les administrateurs la voient. La carte vient d’une vérification quotidienne qui peut être désactivée ; voir [Rechercher les nouvelles versions](environment-variables.md#update-check). Les installations Docker qui utilisent l’image `dev`, et les installations depuis les sources, n’ont aucune version à comparer et ne l’affichent jamais.

## La carte Nouveautés {#whats-new}

<Since version="1.5.0" /> Après une mise à jour, chaque utilisateur voit une fois une petite carte **Nouveautés**, dans le coin inférieur gauche de la première page qu’il ouvre (sur un téléphone, au-dessus du menu en bas). Elle liste les points forts de la nouvelle version, les mêmes que ceux de la partie « Nouveautés pour vous » des notes de version. Quand vous avez sauté plusieurs mises à jour, elle affiche les points forts d’un maximum de trois d’entre elles.

- **Voir les nouveautés** ouvre tous les points forts, chacun avec un lien **En savoir plus** vers cette documentation et, quand c’est pertinent, **Ouvrir** pour aller à l’endroit dans l’application. Plusieurs versions ont un sélecteur en haut.
- **Notes de version** ouvre l’article de la version sur ce site.
- Le bouton de fermeture masque la carte.

Fermer la carte ou ouvrir **Voir les nouveautés** compte comme vu, sur tous les navigateurs et appareils de cet utilisateur, donc la carte ne revient pas avant la prochaine mise à jour. **Menu du compte > Nouveautés** et la ligne de version en bas de la barre latérale affichent de nouveau les points forts à tout moment (tant qu’une version plus récente est sortie, la ligne de version mène les administrateurs à la [carte Mise à jour disponible](#update-available) à la place). Les administrateurs voient aussi combien de tâches la [carte Terminer la mise à jour](#finish-the-upgrade) en compte encore.

Les points forts font partie de l’application, donc rien n’est téléchargé et rien sur votre serveur n’est envoyé. <Since version="1.9.0" /> Ils apparaissent en anglais, en allemand ou en français, selon la langue de l’application ; dans toute autre langue, ils apparaissent en anglais. Quelqu’un qui nous rejoint après une mise à jour ne reçoit pas la carte pour cette version, et les installations qui utilisent l’image `dev` ne l’affichent jamais. Chaque utilisateur peut désactiver la carte sous **Paramètres** > **Langue et apparence**, et les administrateurs peuvent la désactiver pour tout le monde sous **Paramètres du site** avec **Montrer les nouveautés aux utilisateurs après une mise à jour**.

## La carte Terminer la mise à jour {#finish-the-upgrade}

<Since version="1.4.0" /> Jusqu’à 1.3.0, le travail laissé par une mise à jour n’était décrit que dans les notes de version, et une partie nécessitait un terminal.

Certaines mises à jour laissent un travail à faire une fois : des données stockées par une ancienne version doivent être relues ou nettoyées. LibrePhotos vérifie après chaque démarrage ce dont ce serveur a encore besoin et le montre aux administrateurs sur une carte **Terminer la mise à jour** en haut de **Menu du compte > Administration**. Tant qu’il reste quelque chose, l’avatar en haut à droite a un point orange et l’entrée **Administration** de son menu indique combien de tâches restent. Rien n’est affiché aux autres utilisateurs, et rien ne bloque l’application entre-temps.

Chaque tâche a une ligne : ce qu’elle fait, pourquoi, et ce qu’il advient de vos photos (elles ne sont jamais modifiées). Une tâche en cours montre où elle en est et renvoie vers son job, qui apparaît aussi dans les **Journaux du worker** et sur l’anneau de progression de l’avatar.

- Les tâches **automatiques** démarrent d’elles-mêmes après la mise à jour. Si l’une échoue, sa ligne dit pourquoi et propose **Réessayer** ; elle n’est pas relancée toute seule.
- Les tâches **facultatives** vous attendent : **Démarrer** la lance, **Pas maintenant** la masque définitivement. Pendant qu’un autre job tourne, **Démarrer** attend et le dit.

<Since version="1.8.0" /> Avec PostgreSQL, appuyer sur **Démarrer** ou **Réessayer** pendant que LibrePhotos lance ses tâches automatiques n’échoue plus de temps en temps avec « Could not start the upgrade task » : les deux prennent leurs verrous dans le même ordre (le verrou de démarrage de chaque utilisateur, puis la ligne de la tâche), si bien que le second attend puis indique que la tâche est déjà en cours.

Quand une tâche est terminée, sa ligne l’indique pendant un jour, puis disparaît ; la carte disparaît avec sa dernière tâche. Une nouvelle installation n’affiche jamais la carte : les tâches concernent des données laissées par une ancienne version.

| Tâche | Type | Quand elle apparaît |
| --- | --- | --- |
| Mettre à jour la recherche pour le nouveau modèle de recherche | Automatique | Des photos ont encore des données de recherche d’un modèle de recherche antérieur. Les résultats de recherche peuvent être incomplets jusqu’à la fin. |
| Retirer les détails des photos des anciennes miniatures | Automatique | Après la mise à jour d’un serveur qui avait déjà des photos : les miniatures de 1.2.1 ou plus anciennes contiennent la localisation de la photo ([détails](#strip-thumbnail-metadata)). |
| Relire les vitesses d’obturation | Automatique | Après une mise à jour depuis 1.3.0 ou plus ancienne avec des vitesses d’obturation mal enregistrées ([détails](#refresh-exposure-time)). |
| Créer des images fixes pour les anciennes vidéos | Automatique | <Since version="1.5.0" /> Après la mise à jour d’un serveur qui avait déjà des vidéos : la grille de photos affiche une image fixe de chaque vidéo et ne la lit que quand vous la pointez ([Make Video Posters](../user-guide/job-system.md#make-video-posters)). |
| Déplacer les visages marqués sur une photo pivotée | Facultative | <Since version="1.5.1" /> Après la mise à jour d’un serveur où une photo a un visage sans encodage à côté d’un visage avec : les visages importés depuis des balises décalées d’un quart de tour par rapport au visage sont déplacés sur lui ([Repair Turned Faces](../user-guide/job-system.md#repair-turned-faces)). |
| Créer des aperçus pour les anciennes photos | Automatique | <Since version="1.7.0" /> Après la mise à jour d’un serveur qui avait déjà des photos : pendant qu’une miniature se charge, la grille de photos affiche un aperçu flou de la photo, que les photos ajoutées avant 1.7.0 obtiennent à partir de leurs miniatures. D’ici là, leurs vignettes affichent une couleur unie. |
| Supprimer les petites miniatures | Automatique | <Since version="1.7.0" /> Tant que le dossier `square_thumbnails_small` de 1.6.0 et antérieures est là : plus rien n’affiche ces miniatures, donc cette tâche les supprime pour libérer de l’espace disque. |
| Mesurer les anciens visages | Automatique | <Since version="1.9.0" /> Après la mise à jour d’un serveur qui avait déjà des visages : chaque visage garde la netteté de sa miniature et sa taille dans la photo, que les visages trouvés avant 1.9.0 obtiennent à partir de leurs miniatures et de leurs cadres ([Measure Faces](../user-guide/job-system.md#measure-faces)). |
| Relire les informations de couleur des anciennes vidéos | Facultative | Vidéos ajoutées avant que LibrePhotos ne vérifie leurs couleurs lors de l’analyse, tant que ffprobe est disponible ([Probe videos](../user-guide/job-system.md#probe-videos)). |

## Sauvegardes automatiques avec SQLite et sous Windows {#sqlite-backups}

<Since version="1.4.0" /> Jusqu’à 1.3.0, rien n’était sauvegardé automatiquement.

Quand un démarrage apporte des migrations de base de données, la version [Windows autonome](windows-standalone.md) et le [déploiement en conteneur unique](unified-deployment.md) avec sa base SQLite interne copient d’abord la base, avant que quoi que ce soit ne l’ouvre. Rien n’est migré sans cette copie. Un démarrage sans migrations n’écrit rien.

Les copies vont dans un dossier `backups` à côté de la base de données :

| Installation | Dossier des sauvegardes |
| --- | --- |
| Windows autonome | `%LOCALAPPDATA%\LibrePhotos\db\backups` (ou `db\backups` dans votre `--data-dir`) |
| Conteneur unique avec SQLite | `backups` dans le dossier que vous montez sur `/db` |

Chaque sauvegarde porte le nom de la version qui l’a faite, c’est-à-dire la version vers laquelle vous avez mis à jour, et l’heure en UTC, par exemple `librephotos-<release>-20261013T083000Z.sqlite3`. Elle contient la base de données telle que la version utilisée avant l’a laissée, c’est donc ce qu’il vous faut pour revenir à cette version. Un fichier `.json` du même nom indique quelles migrations allaient s’exécuter. Les trois plus récentes sont conservées ; définissez `DB_BACKUP_KEEP` pour en garder plus ou moins (voir [Variables d’environnement](environment-variables.md#single-container-image)). Chacune a à peu près la taille de la base de données.

<Since version="1.8.0" /> Une mise à jour dont les migrations se sont arrêtées en cours de route (Docker réessaie après 30 secondes, et sous Windows ou macOS vous relancez LibrePhotos) ne fait pas de nouvelle sauvegarde quand elle réessaie, tant que certaines de ses migrations ont été appliquées : seule cette version a alors modifié la base depuis la sauvegarde faite avant son premier essai (une version plus ancienne refuse de démarrer dessus), donc cette sauvegarde, la plus récente dont le fichier `.json` liste toutes les migrations encore en attente, contient toujours vos données d’avant la mise à jour. Elle reste et n’est pas supprimée. Dans tous les autres cas, une nouvelle sauvegarde est faite : une nouvelle version, une migration que la sauvegarde ne listait pas, un essai qui a échoué avant sa première migration, et une base de données que vous avez restaurée et utilisée avec la version précédente. Jusqu’à 1.7.0, chaque essai faisait une sauvegarde de la base à moitié mise à jour et supprimait la plus ancienne, si bien que la sauvegarde la plus récente n’était pas celle d’avant la mise à jour, et qu’après trois essais il n’en restait plus aucune.

Une sauvegarde demande deux fois la taille de la base de données en espace disque libre. S’il y en a moins, LibrePhotos ne démarre pas et indique combien d’espace libérer (sous Windows dans une boîte de message, avec Docker dans `command_backup_database.log` dans le dossier des journaux).

Seule la base de données est copiée. Les miniatures, les vidéos converties et les modèles d’apprentissage automatique peuvent tous être refaits, et une migration ne modifie jamais vos photos.

Les bases de données PostgreSQL ne sont pas sauvegardées automatiquement : utilisez `pg_dump` comme indiqué plus haut.

### Restaurer une sauvegarde {#restore}

1. Quittez LibrePhotos (sous Windows : **Quitter LibrePhotos** dans le menu de la zone de notification ; avec Docker : `docker stop librephotos`).
2. Dans le dossier `db`, renommez `librephotos.sqlite3` (par exemple en `librephotos.sqlite3.broken`). Si `librephotos.sqlite3-wal` et `librephotos.sqlite3-shm` sont présents, renommez-les de la même façon.
3. Copiez la sauvegarde de `db/backups` dans le dossier `db` et nommez-la `librephotos.sqlite3`.
4. Démarrez la version que vous utilisiez avant la mise à jour. Sous Windows, remettez son dossier de programme en place ([Revenir à la version précédente](windows-standalone.md#going-back)) ou décompressez son `librephotos-windows-x64.zip` depuis la [page des versions](https://github.com/LibrePhotos/librephotos/releases) ; pour Docker, utilisez l’étiquette d’image de cette version.

Démarrer la version nommée dans le nom du fichier de sauvegarde, ou une plus récente, sur la base restaurée relance la mise à jour, après avoir fait une nouvelle sauvegarde.

### Une base de données SQLite endommagée {#sqlite-malformed}

Quand le journal indique `database disk image is malformed`, c’est le fichier SQLite lui-même qui est endommagé. LibrePhotos ne l’écrit que par SQLite, et <Since version="1.7.0" /> ses workers en arrière-plan démarrent comme des processus neufs et continuent quand une requête échoue, donc les causes habituelles sont extérieures à LibrePhotos : la base de données sur un partage réseau ou un montage bind peu fiable, deux conteneurs ou hôtes qui utilisent la même base, une copie de `librephotos.sqlite3` faite ou remise en place sans son fichier `-wal` pendant que LibrePhotos tournait, un disque plein, ou défaillant (voir [Où se trouve `/db`](unified-deployment.md)). Jusqu’à 1.6.0, le superviseur des workers était créé par fork depuis un processus qui avait la base ouverte, ce que SQLite déconseille.

1. Arrêtez LibrePhotos et déplacez la base de données à un endroit qui règle la cause.
2. Restaurez la sauvegarde la plus récente du dossier `backups` ([Restaurer une sauvegarde](#restore)) ; elle a été vérifiée avec `integrity_check` de SQLite quand elle a été faite. Les modifications faites depuis cette sauvegarde sont perdues.
3. Sans sauvegarde, `sqlite3 librephotos.sqlite3 ".recover" | sqlite3 recovered.sqlite3` (l’outil en ligne de commande `sqlite3`, version 3.29 ou plus récente) copie ce qui est encore lisible dans un nouveau fichier ; renommez-le en `librephotos.sqlite3` et démarrez LibrePhotos, puis lancez une analyse pour récupérer ce qui a été perdu.

## Revenir à une version plus ancienne {#downgrade}

<Since version="1.4.0" /> Jusqu’à 1.3.0, une version plus ancienne démarrait sur une base de données plus récente sans rien dire et échouait plus tard, en enregistrant une modification.

Une version ne peut pas tourner sur une base de données qu’une version plus récente a migrée : la version plus récente a modifié des tables que l’ancienne ne connaît pas. LibrePhotos refuse alors de démarrer et le dit (dans une boîte de message sous Windows, dans `command_migrate.log` dans le dossier des journaux avec Docker) :

```text
?: (librephotos.E002) The database 'default' was last used by a newer LibrePhotos release (it has migration api.0170_..., which this release does not know). Running this older release on it could damage it.
	HINT: Start the newer release again, or restore the backup made before that upgrade ...
```

Rien n’a été modifié à ce stade. Soit vous redémarrez la version plus récente, soit vous revenez en arrière avec la base de données telle qu’elle était avant la mise à niveau :

- SQLite (Windows autonome, conteneur unique avec SQLite) : [restaurez la sauvegarde automatique](#restore) faite avant la mise à niveau. Son nom de fichier indique la version vers laquelle vous avez mis à niveau, et elle contient la base telle que la version précédente l’a laissée.
- PostgreSQL : restaurez dans une base vide l’export `pg_dump` que vous avez fait avant la mise à niveau, puis démarrez la version plus ancienne.

Les modifications faites depuis la mise à niveau (visages nommés, albums modifiés, photos ajoutées) ne sont pas dans la sauvegarde. La prochaine analyse retrouve les photos ajoutées depuis.

Les versions après 1.3.0 gardent la clé secrète dans `protected_media/secret.key` et l’y déplacent depuis le dossier des journaux à leur premier démarrage. 1.3.0 et les plus anciennes la cherchent dans le dossier des journaux (`logs\secret.key` sous Windows, `/logs/secret.key` dans Docker) : quand vous revenez à l’une d’elles, copiez d’abord la clé là. Sans elle, cette version crée une nouvelle clé, tout le monde doit se reconnecter, et les mots de passe enregistrés du serveur de messagerie et de Nextcloud doivent être saisis de nouveau.

### Pendant que l’ancien conteneur tourne encore {#rolling-update}

<Since version="1.5.0" /> Certains hébergeurs (Coolify, Kubernetes) démarrent le nouveau conteneur avant d’arrêter l’ancien. Une fois que la nouvelle version a migré la base de données, le worker en arrière-plan de l’ancienne version ne prend plus de tâches et les laisse à la nouvelle. Son journal indique :

```text
A newer LibrePhotos release migrated the database (api.0193_...), so this cluster takes no more tasks and leaves them to that release
```

Cela fonctionne quand la version dont vous partez l’a. Un worker de 1.4.0 ou plus ancien peut encore prendre les premières tâches planifiées de la nouvelle version et consigner des erreurs comme `Function api.updates.check.check_for_updates is not defined`. Elles ne font aucun mal : chaque planification se relance à son prochain tour, la vérification des mises à jour le lendemain.

<Since version="1.8.0" /> Une mise à jour sans changement de base de données ne donne rien à remarquer à l’ancienne version. Quand son worker prend une tâche qu’il ne connaît pas, il la remet de côté pendant deux minutes, pour que le worker de la nouvelle version la prenne. Après trois essais, la tâche échoue, et son job aussi. Arrêtez l’ancien conteneur dans les quatre minutes qui suivent le démarrage du nouveau, comme le font ces hébergeurs par défaut. Jusqu’à 1.7.0, l’ancien worker supprimait une telle tâche tout de suite, et son job apparaissait comme en cours pendant un jour.

## Après une mise à niveau depuis 1.8.0 ou plus ancienne {#friendlier-defaults}

<Since version="1.9.0" /> Les nouvelles installations démarrent avec d’autres valeurs par défaut. Un serveur existant garde ce qu’il a, avec trois exceptions :

- **Importations** : les fichiers Compose démarrent maintenant avec les importations activées. Un serveur qui n’a jamais eu **Autoriser les importations** enregistré dans les **Paramètres du site** et n’a pas de `allowUpload` dans son `.env` les obtient activées avec le nouveau fichier Compose. Ajoutez `allowUpload=false` à `.env`, ou désactivez l’interrupteur, pour les garder désactivées. Avec les importations activées, chaque utilisateur du serveur peut y ajouter des fichiers.
- **Reconnaissance de texte** : la [reconnaissance de texte](../user-guide/text-recognition.md) est activée, sauf si le serveur l’utilisait déjà avant et qu’un administrateur l’a de nouveau désactivée. LibrePhotos télécharge un modèle d’environ 26 Mo et lit le texte de chaque photo après la prochaine analyse ou importation. Le texte est stocké dans la base de données. Réglez **Modèle de reconnaissance de texte (OCR)** sur **Aucun** dans les **Paramètres du site** pour la garder désactivée, par exemple sur un serveur disposant de peu de mémoire. Un [serveur hors ligne](../user-guide/offline-setup.md) a besoin que le modèle soit mis en place à la main, ou de **Aucun**.
- **Légendes** : le modèle de légendes (environ 370 Mo) n’est téléchargé que lorsque quelqu’un demande une légende. Un serveur qui l’a le garde.

Les analyses ne regardent plus dans un dossier tel que `@eaDir` ou `#recycle` (voir [Dossiers toujours ignorés](../user-guide/library.md#system-folders)). Les photos que LibrePhotos y avait trouvées auparavant restent dans la bibliothèque jusqu’à ce que vous les supprimiez.

Les vidéos qui étaient cachées dans une photo du même nom apparaissent comme des éléments à part après la prochaine analyse ou importation. Les clips des [Live Photos](../user-guide/stacks-and-file-variants.md#live-photos) restent avec leur photo.

Les rafales sont désormais [empilées automatiquement](../user-guide/stacks-and-file-variants.md#automatic-stack-detection), mais seulement parmi les photos ajoutées après la mise à jour. Cliquez sur **Détecter les piles de photos** sous **Organisation → Piles de photos** pour empiler celles que vous avez déjà.

Les comptes qui existent déjà gardent leur fuseau horaire, leurs règles de date et ce que montrent leurs liens publics. Seuls les nouveaux comptes obtiennent les nouveaux.

## Authentification unique après la mise à niveau vers 1.8.0 {#sso-email-trust}

<Since version="1.8.0" /> L’authentification unique ne lie une connexion à un compte existant que si l’adresse e-mail du compte est de confiance. La mise à jour décide cela pour les adresses que les comptes ont déjà : avec **Autoriser l’enregistrement des utilisateurs** désactivé (la valeur par défaut), toutes les adresses existantes sont de confiance et rien ne change ; avec cette option activée, seules les adresses des administrateurs et celles qu’un fournisseur d’identité a déjà confirmées sont de confiance, et pour les autres un administrateur doit les saisir de nouveau dans l’éditeur d’utilisateur. Voir [Quelles adresses sont de confiance](../user-guide/settings/single-sign-on.md#which-addresses-are-trusted).

## Après une mise à niveau depuis 1.2.1 ou plus ancienne {#strip-thumbnail-metadata}

Les miniatures faites par 1.2.1 et les versions plus anciennes contiennent encore l’EXIF et le XMP de la photo : sa position GPS, le numéro de série de l’appareil photo et les mots-clés. Un lien public sert ces miniatures, donc quiconque en détient un peut lire la localisation, même si le partage de la localisation est désactivé. Depuis 1.3.0, les nouvelles miniatures sont écrites sans ces données, mais celles déjà sur le disque les gardent tant que vous n’avez pas lancé une fois le nettoyage.

<Since version="1.4.0" /> Il s’exécute tout seul après la mise à jour, et la [carte Terminer la mise à jour](#finish-the-upgrade) montre sa progression. Jusqu’à 1.3.0, il fallait le lancer à la main.

Un administrateur peut aussi le lancer dans l’application web : **Menu du compte > Administration > Outils d’administration > Retirer les détails des photos des anciennes miniatures**, puis **Démarrer**. Il s’exécute comme un job sur les miniatures de chaque utilisateur. La ligne montre où il en est et renvoie vers le job ; sa progression apparaît aussi dans les **Journaux du worker** et sur l’anneau de progression de l’avatar. Le job se termine en échec, avec le nombre de miniatures qu’il n’a pas pu nettoyer et lesquelles, si une miniature contient encore des métadonnées ensuite.

<Since version="1.4.0" /> Jusqu’à 1.3.0, le nettoyage n’était disponible que sous la forme de la commande ci-dessous.

Pour le lancer depuis un script, ou sans l’application web, utilisez la commande de gestion :

```sh
# Standard Docker setup, from the folder with your docker-compose.yml and .env
docker compose exec backend python manage.py strip_thumbnail_metadata

# Single container deployment
docker exec librephotos python manage.py strip_thumbnail_metadata
```

Sur la version [Windows autonome](windows-standalone.md), ouvrez `cmd`, allez dans le dossier du programme et lancez la commande avec `start /wait`, comme le montre pas à pas [Lancer une commande](windows-administrators.md#running-a-command) :

```bat
cd /d "C:\Users\<you>\LibrePhotos-app\librephotos"
start /wait librephotos.exe manage strip_thumbnail_metadata

rem With another data folder, --data-dir comes before manage:
start /wait librephotos.exe --data-dir D:\LibrePhotos manage strip_thumbnail_metadata
```

Les deux ne réécrivent que les miniatures qui contiennent encore des métadonnées, et gardent leurs pixels et leur profil colorimétrique, donc les relancer ne présente aucun risque. Ajoutez `--dry-run` à la commande pour seulement les compter. Voir [Commandes de gestion](../user-guide/library.md#management-commands).

## Application Windows : après 1.3.0 ou 1.4.0 {#windows-1-4-0}

<Since version="1.5.0" /> L’application Windows de 1.3.0 et 1.4.0 a été construite sans un module dont elle a besoin pour le hachage perceptuel d’une photo. Chaque photo qu’elle a analysée ou reçue par importation s’arrêtait juste après sa miniature : le job d’analyse la comptait comme échouée, et la photo n’a ni date, ni lieu, ni détails d’appareil photo, ni texte de recherche. Les installations Docker n’étaient pas concernées.

Après la mise à jour vers 1.5.0 ou plus récente, chaque utilisateur lance une fois une analyse :

1. Allez dans **Menu du compte > Bibliothèque** et cliquez sur **Analyser**. Un simple **Analyser** suffit : il lit chaque photo dont les détails n’ont jamais été lus, quelle que soit la date de son fichier. **Réanalyser** le fait aussi, mais relit chaque photo et prend plus de temps.
2. C’est terminé quand le job dans **Menu du compte > Mes tâches** est fini. Les lieux, les visages, les objets et la recherche suivent tout seuls après l’analyse.
3. Si vous les utilisez, relancez **Détecter les doublons** (sur la page Photos en double), **Détecter les piles de photos** et **Générer les albums d’événements**, parce qu’ils ne s’étaient exécutés que sur les photos qui avaient une date et un hachage.

Si vous ne le faites pas, ces photos restent sans date (elles apparaissent sous **Sans horodatage**) et sans lieu.

## Après une mise à niveau depuis 1.3.0 ou plus ancienne {#refresh-exposure-time}

<Since version="1.4.0" /> Jusqu’à 1.3.0, la vitesse d’obturation affichée dans Infos était mal enregistrée pour les expositions rapides et longues : tout ce qui était plus rapide qu’environ 1/2000 s comme `0`, de 1/1250 à 1/2000 s comme `1/1000`, et 2,5 s comme `5/2`. L’ancienne valeur ne peut pas être réparée à partir de la base de données, donc le temps d’exposition de ces photos est relu, une fois.

<Since version="1.4.0" /> Cela s’exécute tout seul après la mise à jour, comme le job **Relire les vitesses d’obturation**, et la [carte Terminer la mise à jour](#finish-the-upgrade) montre sa progression. Seule cette valeur est lue dans chaque photo et seule la vitesse d’obturation est enregistrée ; vos fichiers ne sont pas modifiés.

Pour le relancer depuis un script, utilisez la commande de gestion :

```sh
# Standard Docker setup, from the folder with your docker-compose.yml and .env
docker compose exec backend python manage.py refresh_exposure_time

# Single container deployment
docker exec librephotos python manage.py refresh_exposure_time
```

Sur la version [Windows autonome](windows-standalone.md), lancez `start /wait librephotos.exe manage refresh_exposure_time` dans `cmd`, depuis le dossier du programme (voir [Lancer une commande](windows-administrators.md#running-a-command) ; avec un autre dossier de données, `--data-dir` se place avant `manage`).

Il ne lit que le temps d’exposition et n’écrit que la vitesse d’obturation, donc le relancer ne présente aucun risque. Ajoutez `--dry-run` pour seulement compter les photos. Une réanalyse depuis la page Bibliothèque les corrige aussi.

### Le fichier journal s’appelle désormais `librephotos.log` {#log-file-renamed}

<Since version="1.4.0" /> Jusqu’à 1.3.0, le journal du backend dans le dossier des journaux (`BASE_LOGS`, `/logs` dans le conteneur) s’appelle `ownphotos.log`. Les versions plus récentes l’appellent `librephotos.log`. Le premier démarrage d’une version plus récente renomme `ownphotos.log` et ses parties plus anciennes (`ownphotos.log.1`, `ownphotos.log.2`, ...) avec le nouveau nom, de sorte que l’historique est conservé, et consigne un avertissement qui le dit. Les lignes qu’il contient ont le même aspect qu’avant.

Tout ce qui lit le fichier par son nom doit être redirigé vers le nouveau : configurations de Promtail, Fluent Bit ou Vector, filtres fail2ban (`logpath`), alias `tail -f` et scripts. Le téléchargement des **Journaux du serveur** dans la zone d’administration suit tout seul.

Si l’ancien fichier ne peut pas être renommé (sous Windows, un autre programme comme un éditeur ou un lecteur de journaux l’a ouvert), il est laissé tel quel, le backend consigne un avertissement et écrit dans un nouveau `librephotos.log`. La même chose arrive à un ancien fichier trouvé à côté d’un `librephotos.log` existant : il est laissé tranquille, et le journal l’indique une fois. Supprimez `ownphotos.log` quand vous n’en avez plus besoin. Le fichier `.__ownphotos.lock` à côté n’est plus utilisé non plus et peut être supprimé.

## Mise à niveau depuis une version antérieure à 2026w10 {#old-releases}

Les versions après 1.1.0 regroupent les 100 premières migrations de base de données en une seule. Cela garde les nouvelles installations et la suite de tests rapides, mais ces versions ne peuvent donc plus mettre à jour toutes seules une base de données venant d’une version plus ancienne.

| Votre version actuelle | Que faire |
| --- | --- |
| 2026w10, 2026w14, 2026w25, 1.0.0 à 1.0.3, 1.1.0, ou toute version plus récente | Mettez à niveau directement, comme d’habitude. |
| 2025w44 ou plus ancienne | Mettez à niveau en deux étapes, comme décrit plus bas. |

Les installations en 2026w10 ou plus récente peuvent être mises à niveau directement. Les installations plus anciennes doivent d’abord passer à une version quelconque de 2026w10 jusqu’à 1.1.0 (1.1.0 est la dernière version avec les migrations individuelles), la démarrer une fois pour que ses migrations s’exécutent, puis passer à la dernière version.

Si vous sautez l’étape intermédiaire, rien n’est modifié : le backend s’arrête avant de migrer et son journal (`command_migrate.log` dans votre dossier des journaux) indique par quelle version passer d’abord :

```text
?: (librephotos.E001) The database 'default' was created by a LibrePhotos release older than 2026w10: ...
	HINT: Upgrade in two steps. First run any release from 2026w10 up to 1.1.0 ...
```

### Mise à niveau en deux étapes avec Docker Compose {#two-step-upgrade-with-docker-compose}

1. Sauvegardez la base de données comme indiqué plus haut.
2. Dans votre `.env`, figez la version intermédiaire en définissant `tag=1.1.0`. Puis récupérez-la et démarrez-la :

   ```sh
   docker compose pull
   docker compose up -d
   docker compose logs -f backend
   ```

   Attendez que le backend ait fini de migrer et que LibrePhotos s’ouvre dans votre navigateur comme d’habitude. Migrer une grande bibliothèque peut prendre un moment ; n’arrêtez pas les conteneurs pendant ce temps.
3. Remettez `tag` sur `latest` (ou sur la version que vous voulez utiliser), puis récupérez et démarrez de nouveau :

   ```sh
   docker compose pull
   docker compose up -d
   ```

Pour le déploiement en conteneur unique, les étapes sont les mêmes : lancez une fois `reallibrephotos/librephotos-unified:1.1.0` avec vos données existantes, attendez qu’il ait fini de démarrer, puis revenez à `reallibrephotos/librephotos-unified:latest`.

### Vous ne savez pas quelle version vous utilisez ? {#not-sure-which-release-you-are-on}

Si vous utilisez 1.2.0 ou plus récente, vous pouvez toujours mettre à niveau directement. Sinon, avant de mettre à niveau, interrogez le backend que vous utilisez actuellement :

```sh
docker compose exec backend python manage.py showmigrations api | grep -E '0100_|squashed_0100'
```

Si cela affiche `[X]` (ou `[-]`) devant `0100_metadataedit_metadatafile_photometadata_stackreview_and_more` ou devant `0001_squashed_0100`, votre base de données est assez récente pour une mise à niveau directe. Les versions depuis 1.2.0 affichent la seconde. Si cela affiche `[ ]` devant `0100_metadataedit_...`, ou rien du tout, utilisez la mise à niveau en deux étapes.
