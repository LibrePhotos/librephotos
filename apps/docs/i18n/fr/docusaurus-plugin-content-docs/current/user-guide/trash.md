---
title: "Corbeille"
description: "Un aperçu du fonctionnement de la corbeille"
sidebar_position: 17
---

### Supprimer des images {#deleting-images}

1. Marquez le fichier comme « supprimé ». Sélectionnez l’image à supprimer, ouvrez le menu des actions de sélection (⋮) et cliquez sur **Placer dans la corbeille** (sur un grand écran, le bouton de corbeille de la barre de sélection fait la même chose).
2. Ouvrez **Corbeille** dans la barre latérale. Sur un téléphone, elle se trouve dans le menu du compte : touchez votre photo à l’extrémité droite de la barre en bas de l’écran.
3. Sélectionnez les images à supprimer définitivement (cliquez sur **Sélectionner** à droite de l’en-tête, ou cochez la case d’une photo ; la barre de sélection apparaît sous l’en-tête).
4. Cliquez sur l’icône de corbeille rouge dans la barre de sélection (info-bulle *Supprimer définitivement*, ou *Supprimer N photos définitivement* quand plusieurs photos sont sélectionnées), puis confirmez dans la boîte de dialogue **Supprimer N photos définitivement ?** en cliquant sur son bouton rouge. Cette action est irréversible.

<Since version="1.8.0" /> Quand vous avez tout sélectionné avec **Tout sélectionner**, seules les photos qui se trouvaient dans la corbeille au moment où la page les a listées sont supprimées. Une photo placée dans la corbeille ensuite, dans un autre onglet ou sur un autre appareil, y reste, y compris une photo restaurée puis replacée dans la corbeille. Si la corbeille a changé avant votre confirmation, rien n’est supprimé : la boîte de dialogue redemande avec le nombre de photos que la corbeille contient maintenant pour votre sélection, et son bouton rouge supprime celles-ci. LibrePhotos compare les photos elles-mêmes, pas seulement leur nombre. Jusqu’à la version 1.7.0, une photo placée dans la corbeille pendant que la boîte de dialogue était ouverte était supprimée avec les autres.

Vous pouvez aussi restaurer une photo au lieu de la supprimer : sélectionnez-la dans la corbeille et cliquez sur l’icône bleue en forme de flèche d’annulation (info-bulle *Restaurer la photo*) pour retirer son statut « supprimé ».

<Since version="1.5.0" /> Tant qu’une photo est dans la corbeille, ses visages ne figurent pas sur la [page Visages](./face-suggestions.md) et l’entraînement de la reconnaissance faciale ne les utilise pas. Restaurer la photo les ramène.

La suppression des images du système de fichiers ne fonctionne que si LibrePhotos a accès aux images. S’il est en lecture seule, les fichiers ne seront pas supprimés.

<Since version="1.7.0" /> Une photo est supprimée avec tous ses fichiers ou pas du tout : quand l’un de ses fichiers ne peut pas être supprimé, la photo reste dans la corbeille avec tous ses fichiers. Une photo que vous restaurez pendant que **Vider la corbeille** s’exécute reste restaurée, fichiers compris.

<Since version="1.8.0" /> Supprimer la photo de couverture d’une pile fait d’une autre photo de la pile sa couverture, une photo qui n’est pas dans la corbeille, de sorte que le reste de la pile reste dans la chronologie. Quand toutes les autres photos de la pile sont aussi dans la corbeille, l’une d’elles devient la couverture, et la pile revient dans la chronologie quand vous restaurez cette photo. Quand LibrePhotos est arrêté au milieu de la suppression d’une photo (un redémarrage ou un plantage), il remet les fichiers de la photo en place dans les 20 minutes qui suivent son redémarrage si la photo est toujours dans la corbeille, ou termine de les supprimer si elle n’existe plus. Si un autre fichier a pris le nom entre-temps, le fichier de la photo revient à côté sous le nom `<name> (restored).<ext>`. Restaurer n’importe quelle photo d’une pile dont la couverture est encore dans la corbeille fait d’une photo qui est sortie de la corbeille sa couverture.

Supprimer définitivement une photo conserve ses copies exactes dans d’autres dossiers : LibrePhotos supprime les propres fichiers de la photo, pas les copies identiques octet pour octet qu’il en a trouvées ailleurs, et une telle copie revient comme photo à part entière au prochain scan. Supprimez les copies vous-même si vous n’en voulez pas.

:::info
<Since version="1.4.0" /> Cela vaut pour la date de mise à la corbeille, le bouton **Vider la corbeille** et la suppression automatique décrite plus bas.

:::

### Quand une photo a été placée dans la corbeille {#when-a-photo-was-moved-to-the-trash}

LibrePhotos enregistre le moment où une photo va dans la corbeille, que vous l’y ayez placée vous-même ou que le traitement d’un [doublon](./duplicate-detection.md) l’ait fait. Restaurer la photo efface cette date, donc la replacer dans la corbeille repart de zéro. Les photos qui étaient déjà dans la corbeille lors de votre mise à jour comptent comme placées à la date de leur dernière modification.

Ouvrez une photo de la corbeille et ses détails indiquent **Placée dans la corbeille le** cette date : dans le panneau d’informations du visualiseur, sous la date de la photo, et sur la page de la photo, dans l’encadré rouge « Cette photo est dans la corbeille » au-dessus des actions. Quand un administrateur a activé la [suppression automatique](#deleting-photos-from-the-trash-automatically), une deuxième ligne indique **Supprimée définitivement dans N jours, le** jour où le nettoyage la supprime (en rouge à partir de trois jours avant), ou **Supprimée définitivement lors du prochain nettoyage quotidien** une fois cette date passée.

Le sous-titre de la page Corbeille indique quelle règle s’applique : **Les photos de la corbeille sont supprimées définitivement après N jours**, ou **Les photos restent dans la corbeille jusqu’à ce que vous la videz** quand la suppression automatique est désactivée.

### Vider la corbeille {#emptying-the-trash}

Le bouton rouge **Vider la corbeille** dans l’en-tête de la page Corbeille (une icône rouge sur un téléphone) supprime définitivement d’un seul coup toutes les photos de **votre** corbeille. Les photos des autres utilisateurs ne sont jamais touchées.

<Since version="1.8.0" /> Le nombre inclut aussi une photo dont l’enregistrement de fichier a disparu, même si la page Corbeille ne peut pas afficher cette photo. Jusqu’à la version 1.7.0, une telle photo n’était pas comptée, et **Vider la corbeille** n’apparaissait pas quand c’était la seule photo de la corbeille.

<Since version="1.8.0" /> Le nombre suit vos changements immédiatement : après avoir traité un groupe de doublons ou utilisé **Annuler et restaurer les photos**, et après que **Supprimer définitivement** a constaté que la corbeille avait changé, il affiche le nouveau nombre sans recharger la page.

1. Cliquez sur **Vider la corbeille**. La boîte de dialogue **Vider la corbeille ?** indique combien de photos et de vidéos sont dans la corbeille. Le nombre est toujours celui de toute la corbeille : quand le filtre Photos/Vidéos en masque certaines, la boîte de dialogue indique combien elle en inclut.
2. Cliquez sur le bouton rouge **Vider la corbeille** de la boîte de dialogue pour démarrer, ou sur **Annuler**.

Comme **Supprimer définitivement**, cela supprime les fichiers originaux du disque, et c’est irréversible. L’opération s’exécute comme une tâche en arrière-plan, donc une grande corbeille ne provoque plus de délai dépassé comme quand on sélectionne tout pour le supprimer. Pendant qu’elle s’exécute, le bouton indique **Vidage de la corbeille en cours** ; la tâche apparaît dans la [liste des tâches](./job-system.md#empty-trash) avec sa progression. Une fois terminée, un message indique combien de photos ont été supprimées. Une photo qui ne peut pas être supprimée (par exemple sur une bibliothèque en lecture seule) est ignorée et reste dans la corbeille ; la tâche se termine alors en échec, et le message indique combien de photos restent.

### Quand le disque contenant les photos n’est pas connecté {#when-the-drive-with-the-photos-is-not-connected}

<Since version="1.8.0" /> Dans le programme [Windows](../installation/windows-standalone.md) et [Mac](../installation/macos.md), une photo n’est supprimée définitivement qu’avec son fichier. Quand le disque contenant le fichier n’est pas connecté, ou qu’un autre disque a sa lettre ou son nom, **Vider la corbeille** et **Supprimer définitivement** gardent la photo dans la corbeille. Un message indique combien de photos restent, par exemple « 3 photos restent dans la corbeille. Le disque contenant leurs fichiers n’est pas connecté. Branchez-le et réessayez. » Les photos de vos autres disques sont supprimées comme d’habitude. Si vous débranchez le disque pendant le vidage de la corbeille, les photos restantes restent aussi dans la corbeille. Jusqu’à la version 1.7.0, ces photos quittaient la corbeille alors que leurs fichiers restaient sur le disque, et le scan suivant les rajoutait.

Pour un disque dont LibrePhotos ne se souvient pas, il lit aussi le fichier avant de le supprimer, et le compare à la photo qu’il connaît. Ainsi, une image de quelqu’un d’autre portant le même nom, comme `IMG_0001.JPG` sur une autre carte d’appareil photo, n’est pas supprimée. Le message est alors « 3 photos restent dans la corbeille. LibrePhotos ne reconnaît pas leurs fichiers. Branchez le disque contenant vos photos, analysez vos photos et réessayez. » Vous le voyez aussi quand un autre programme a modifié le fichier. Après un scan, LibrePhotos connaît le fichier modifié, et vous pouvez le supprimer.

Le disque est-il perdu pour de bon ? Suivez alors [les étapes pour un disque perdu](./missing-photos.md#when-an-external-drive-is-unplugged). Après elles, vous pouvez vider la corbeille.

### Supprimer automatiquement les photos de la corbeille {#deleting-photos-from-the-trash-automatically}

Un administrateur peut faire vider la corbeille automatiquement par LibrePhotos : dans **Administration > Paramètres du site**, **Supprimer les photos de la corbeille après** prend un nombre de jours. Une tâche quotidienne supprime alors définitivement toutes les photos qui sont dans la corbeille depuis plus longtemps que cela, pour tous les utilisateurs.

:::danger La suppression automatique supprime vos fichiers originaux

Le nettoyage automatique supprime les photos de la même façon que **Supprimer définitivement** : les fichiers originaux sont supprimés du disque, avec leurs miniatures, leurs visages et tout ce que LibrePhotos sait d’elles. C’est irréversible. Ne l’activez que si votre bibliothèque est sauvegardée, ou si vous êtes sûr que ce qui arrive dans la corbeille peut disparaître.

<Since version="1.8.0" /> Quand le serveur est arrêté au milieu de cette opération, elle se termine dans les dix minutes qui suivent son redémarrage : les miniatures, images de visages, versions modifiées et vidéos converties des photos supprimées sont alors retirées. Jusqu’à la version 1.7.0, elles restaient sur le disque, et ce qui avait été laissé avant la mise à jour y reste.

:::

Le réglage vaut `0` jour par défaut, ce qui garde les photos dans la corbeille jusqu’à ce que leur propriétaire les supprime. Mettre LibrePhotos à jour ne l’active jamais. Tant qu’il est activé, un encadré rouge sous le champ indique que les fichiers originaux sont supprimés. L’activer, ou diminuer le nombre de jours, demande d’abord confirmation : la boîte de dialogue **Supprimer automatiquement les anciennes photos de la corbeille ?** indique combien de photos, dans la corbeille de combien d’utilisateurs, le prochain nettoyage quotidien supprimerait. Augmenter le nombre, ou le remettre à `0`, enregistre sans demander.

Une photo que le nettoyage ne peut pas supprimer est ignorée et réessayée le lendemain. Les applications et les scripts peuvent lire le réglage sous le nom `trash_retention_days` avec `GET /api/sitesettings` et le modifier (administrateurs uniquement) avec `POST /api/sitesettings`.

<Since version="1.8.0" /> Une photo que vous restaurez et replacez dans la corbeille pendant que le nettoyage s’exécute n’est pas supprimée : son temps dans la corbeille repart de zéro.

### Supprimer les images manquantes {#deleting-missing-images}

Des images manquantes peuvent apparaître quand vous avez déplacé des fichiers hors du dossier de photos de LibrePhotos ou si vous les avez supprimés avec un outil tiers comme le système de fichiers. Dans ce cas, les métadonnées, la miniature et les visages existent toujours, mais LibrePhotos ne connaît plus le fichier lui-même.

Il y a deux façons de traiter cela :

1. Remettez les fichiers dans le dossier de LibrePhotos et lancez un nouveau scan
2. Supprimez les métadonnées des images manquantes. Sur la page **Bibliothèque**, dès que des fichiers manquants ont été détectés, un badge rouge **Photos manquantes** (indiquant leur nombre) apparaît à côté du titre *Photos*. Cliquez dessus et confirmez dans la boîte de dialogue **Supprimer les photos manquantes**. Cela supprime définitivement ces photos de la base de données, avec leurs métadonnées, visages, notes, légendes et appartenances aux albums, et c’est irréversible.

<Since version="1.8.0" /> Une photo dont un scan en cours retrouve le fichier avant que la photo ne soit supprimée est conservée.

Voir [Photos manquantes](./missing-photos.md) pour en savoir plus sur la détection et le traitement des fichiers manquants.
