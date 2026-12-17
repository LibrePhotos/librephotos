---
title: "Les mots des notes de version"
description: "Des explications simples des mots que les notes de version, les étapes de mise à jour et les pages d’aide de LibrePhotos utilisent, avec l’endroit où trouver chaque chose dans l’application."
sidebar_position: 28
---

Les notes de version, les étapes de mise à jour et ces pages d’aide emploient quelques mots qui ne vont pas de soi. Cette page les explique
simplement et indique où trouver chaque chose dans l’application. Les notes de version renvoient un mot vers son entrée ici la première fois
qu’elles l’utilisent.

Cette page s’adresse aux personnes qui utilisent LibrePhotos. Si vous écrivez du code pour LibrePhotos, le
[glossaire du développeur](../development/glossary.md) liste les noms utilisés dans le code et l’API.

## Menu du compte {#account-menu}

Le menu derrière le bouton rond en haut à droite, avec votre photo ou vos initiales. Il contient **Bibliothèque**,
**Profil**, **Paramètres**, **Mes tâches**, **Nouveautés** et **Se déconnecter**, pour un administrateur aussi **Administration**, et dans
les programmes Windows et Mac **Quitter LibrePhotos**. Sur un téléphone, touchez votre photo à l’extrémité droite de la barre en
bas de l’écran : les mêmes pages s’ouvrent depuis une feuille, avec la **Corbeille** et le mode clair ou sombre. Les étapes de mise à jour décrivent
un chemin dans l’application ainsi : **Menu du compte > Bibliothèque**.

## Administrateur {#admin}

Le compte qui s’occupe d’un LibrePhotos : il peut modifier tous les paramètres, choisir les dossiers de photos et créer des comptes
pour les autres. Le premier compte, créé avec les [premières questions](./first-steps.md#first-time-setup-wizard), est
l’administrateur. Dans les programmes Windows et Mac, c’est vous.

## Zone d’administration {#admin-area}

La page où un [administrateur](#admin) modifie les paramètres de tout LibrePhotos, comme les **Paramètres du site**, les **Utilisateurs**
et les **Services**. Ouvrez-la avec **Menu du compte > Administration**. Seuls les administrateurs la voient. Une étape qui commence par
« Administrateurs : » se fait ici, et les autres utilisateurs peuvent l’ignorer. Voir [Paramètres](./settings/admin-area.md).

## Sauvegarde {#backup}

Une copie de ce que LibrePhotos sait de vos photos : albums, noms des personnes, favoris, légendes et paramètres. Il vaut
la peine d’en faire une avant une mise à jour, pour pouvoir revenir en arrière si quelque chose se passe mal. Vos fichiers photo n’en font pas partie : sauvegardez-les
comme vous le faites toujours. Une mise à jour ne les modifie jamais.

- **Programme Windows :** quittez LibrePhotos, puis copiez le dossier `%LOCALAPPDATA%\LibrePhotos` dans un endroit sûr, par
  exemple sur un disque externe. Voir [Comment sauvegarder ma bibliothèque ?](../installation/windows-standalone.md#backing-up)
- **Programme Mac :** Time Machine le sauvegarde avec votre dossier personnel. Pour une copie à vous, voir
  [Comment sauvegarder ma bibliothèque ?](../installation/macos.md#backing-up)
- **Docker :** voir [Mise à jour](../installation/upgrading.md) pour la commande qui écrit la sauvegarde.

## Conteneur {#container}

Uniquement pour LibrePhotos sur un serveur avec Docker. Docker fait tourner LibrePhotos dans des conteneurs : de petits environnements séparés
qui contiennent le programme et tout ce dont il a besoin. L’installation standard lance plusieurs conteneurs (l’application, la base de données, le
serveur web), et le [déploiement à conteneur unique](../installation/unified-deployment.md) fait tout tourner dans un seul.
Les étapes de mise à jour pour Docker lancent leurs commandes dans le dossier qui contient votre `docker-compose.yml`. Avec le programme Windows ou Mac,
vous n’avez pas de conteneurs et pouvez ignorer ces étapes.

## Mise à jour de la base de données {#database-update}

Une nouvelle version change parfois la façon dont LibrePhotos stocke ce qu’il sait. Les développeurs appellent ces changements des migrations.
LibrePhotos les fait tout seul au premier démarrage de la nouvelle version, vous n’avez donc rien à faire. Ce premier
démarrage peut être plus long. Les très anciennes versions doivent parfois se mettre à jour en deux étapes, ce que les notes de version précisent alors. Voir
[Mise à jour](../installation/upgrading.md).

## Retouche {#edit}

<Since version="1.7.0" />

Les changements que vous apportez à une photo dans l’éditeur de photos : un recadrage, un filtre, plus de lumière, etc. LibrePhotos les conserve
avec la photo et affiche une copie retouchée de l’image ; votre fichier d’origine n’est jamais modifié. **Revenir à
l’original…** dans l’éditeur supprime une retouche. Voir [Retoucher des photos](./editing-photos.md).

## EXIF et XMP {#exif-and-xmp}

Deux types courants de [métadonnées](#metadata). **EXIF** est écrit par l’appareil photo ou le téléphone dans le fichier photo : la date
et l’heure, l’appareil et l’objectif, les réglages, et souvent le lieu de la prise de vue. **XMP** contient les informations que des personnes
et des programmes ajoutent ensuite, comme des mots-clés, des notes, des personnes et des légendes. Il se trouve dans le fichier photo ou dans un fichier
`.xmp` séparé à côté. Voir [Données EXIF](./exif-data.md).

## Tâche {#job}

Un travail que LibrePhotos fait en arrière-plan, comme lire vos photos, trouver des visages ou lire le texte des
photos. Vous pouvez continuer à utiliser LibrePhotos pendant qu’une tâche s’exécute, et un anneau autour du bouton rond en haut à droite montre
où elle en est. Suivez vos tâches dans **Menu du compte > Mes tâches**. Les administrateurs voient les tâches de tous les utilisateurs dans les **Journaux du worker**
de la zone d’administration. Voir [Système de tâches](./job-system.md).

## Métadonnées {#metadata}

Ce que l’on sait d’une photo, par opposition à l’image elle-même : quand et où elle a été prise, avec quel appareil, qui
s’y trouve, ses mots-clés et sa note. LibrePhotos les lit dans vos fichiers et peut y écrire les modifications. Voir
[EXIF et XMP](#exif-and-xmp).

## Photo manquante {#missing-photo}

Une photo dont le fichier n’est plus là où il était, par exemple parce que vous l’avez supprimé ou déplacé dans l’Explorateur de fichiers ou le
Finder. LibrePhotos la garde avec tout ce que vous en avez fait, jusqu’à ce que vous la supprimiez. Une photo sur un disque externe
débranché n’est pas manquante. Voir [Photos manquantes](./missing-photos.md).

## Modèle {#model}

Un fichier qui permet à LibrePhotos de reconnaître ce que contiennent les photos : des visages, des objets et des lieux comme un chien ou une plage, le texte
d’une photo, ou une légende. Les modèles tournent sur votre propre ordinateur ou serveur, vos photos ne sont donc jamais envoyées nulle part pour être
examinées. LibrePhotos télécharge tout seul les modèles dont il a besoin, une seule fois, ce qui apparaît comme une [tâche](#job) **Télécharger les modèles**.
Les administrateurs en choisissent certains dans les **Paramètres du site**.

## Dossier de photos {#photo-folder}

Le dossier contenant vos photos, avec tous les dossiers qu’il contient. Vous le choisissez à la première ouverture de LibrePhotos, et
pouvez en choisir un autre dans **Paramètres** sous **Compte et dossier de photos**. LibrePhotos lit les photos qu’il contient mais ne
les déplace ni ne les copie. Voir [Où sont vos photos ?](./first-steps.md#photo-folder)

## Lien public {#public-link}

Une adresse web qui montre un album ou une photo à toute personne qui l’a, sans compte. Vous en créez un dans la boîte de dialogue **Partage**
de l’album, ou avec le bouton de lien de partage de la visionneuse de photos. Vous pouvez désactiver un lien public à tout
moment. Voir [Partage](./public-links.md#public-album-sharing-via-link).

## Réanalyse {#rescan}

Une [analyse](#scan) qui relit chaque photo, et pas seulement les nouvelles et les modifiées. Elle prend beaucoup plus de temps qu’une analyse
normale. Ouvrez **Menu du compte > Bibliothèque** ; dans la ligne **Analyser la bibliothèque**, cliquez sur la flèche à côté de **Rechercher de nouvelles photos
maintenant** (ou **Analyser**) et choisissez **Réanalyser**. Les notes de version demandent une réanalyse quand une correction n’atteint que les photos relues. Voir [Gestion de la bibliothèque](./library.md#library-actions).

## Analyse {#scan}

LibrePhotos qui parcourt votre dossier de photos à la recherche de fichiers nouveaux et modifiés, et qui les lit : il crée de petites images,
et trouve les dates, les lieux, les visages et les objets.

<Since version="1.8.0" /> Les nouvelles photos apparaissent le plus souvent toutes seules, sans
analyse de votre part, voir [Nouvelles photos toutes seules](./auto-scan.md). Pour en lancer une, ouvrez **Menu du compte > Bibliothèque** et cliquez sur
**Rechercher de nouvelles photos maintenant**, ou sur **Analyser** quand un administrateur l’a désactivé.

## Recherche sémantique {#semantic-search}

Chercher d’après ce que montre une photo plutôt que d’après les mots enregistrés avec elle. Chercher « chien sur la plage » trouve de telles
photos même si aucune légende ni aucun mot-clé ne le dit. Un [modèle](#model) compare vos mots aux photos. Après une mise à jour
qui change ce modèle, LibrePhotos relit toutes les photos en arrière-plan, et la recherche trouve plus de photos pendant que
cela s’exécute. Voir [Recherche sémantique](./search.md#semantic-search).

## Service {#service}

Un programme auxiliaire qui tourne à côté de LibrePhotos et fait un seul type de travail, par exemple créer de petites images ou
trouver des visages. LibrePhotos démarre et redémarre ses services tout seul. Les administrateurs peuvent les voir sous **Services** dans la
zone d’administration. Voir [Gestion des services](./library.md#service-management).

## Miniature {#thumbnail}

Une copie plus petite d’une photo que LibrePhotos crée en lisant la photo, pour que les pages et la visionneuse de photos se chargent
vite. LibrePhotos garde les miniatures à part de vos photos. Modifier ou supprimer une miniature ne modifie jamais votre
fichier photo.

## Version {#version}

La version que vous utilisez, par exemple 1.8.0. Elle s’affiche en bas de la barre latérale, sous **Stockage**, sous la forme
**Version : 1.8.0**. Elle indique **dev** quand vous utilisez une version de développement.

## Application Windows {#windows-app}

LibrePhotos comme programme pour un seul PC Windows, sans Docker. Vous téléchargez et lancez `LibrePhotos-Setup.exe`, ou décompressez
un zip et double-cliquez sur `librephotos.exe`. Les notes de version ont leurs propres étapes de mise à jour pour lui sous « Application Windows ». Voir
[Windows](../installation/windows-standalone.md). Le programme pour le Mac s’appelle **LibrePhotos Server**, voir
[Mac](../installation/macos.md).
