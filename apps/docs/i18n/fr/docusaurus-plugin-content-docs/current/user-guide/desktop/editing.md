---
title: "Modifier les détails d’une image"
description: "Favoris, notes en étoiles, légendes, mots-clés, date de prise de vue et localisation dans l’application de bureau, où ils sont enregistrés (fichier annexe XMP, le fichier lui-même ou l’application seule) et comment ils arrivent sur votre serveur LibrePhotos."
sidebar_position: 2
---

La visionneuse peut modifier six détails d’une image : si c’est un favori, sa note en étoiles, sa légende, ses mots-clés, sa date de prise de vue et sa localisation. Ce sont les mêmes détails que modifie la visionneuse de photos de l’application web, et ils sont enregistrés là où toutes les applications photo peuvent les lire, donc ils fonctionnent aussi pour les images qui se trouvent seulement sur votre ordinateur.

<Since version="1.9.0" /> Les vidéos ont les mêmes six détails. L’application n’écrit jamais dans un fichier vidéo : ses modifications vont dans un [fichier annexe XMP](#the-xmp-sidecar) à côté de la vidéo, aussi avec **Dans le fichier photo**, ou restent dans l’application avec **Uniquement dans cette application**. Un fichier annexe écrit par une autre application est lu et mis à jour : `clip.mp4.xmp` d’abord, puis `clip.xmp`. Quand une image du même nom se trouve dans le dossier, comme avec une Live Photo (`IMG_1.HEIC` et `IMG_1.MOV`), `IMG_1.xmp` appartient à l’image et la vidéo n’utilise que `IMG_1.MOV.xmp`. Un serveur LibrePhotos qui analyse un tel dossier lit tout de même `IMG_1.xmp` pour les deux. Tant que vous êtes connecté, une modification d’une grande vidéo arrive sur le serveur une fois que l’application a calculé la somme de contrôle de la vidéo ; si vous fermez l’application avant, la modification reste dans le fichier annexe ou dans l’application, et le serveur la reçoit quand vous modifiez de nouveau la vidéo.

![La visionneuse de bureau après la modification d’une image : un message indique que la date a été enregistrée, et le panneau d’infos affiche la nouvelle légende, cinq étoiles, la date de prise de vue et des mots-clés enregistrés à côté de la photo dans un fichier annexe XMP](/img/shots/desktop/editing-details.webp)

## Favori et note {#favourite-and-rating}

- **Favori** : l’étoile dans la barre du haut, ou `F`. Un favori est une image notée 4 étoiles ou plus, comme dans LibrePhotos : ajouter un favori note l’image 4 étoiles (sauf si elle en a déjà plus), le retirer remet la note à 0. <Since version="1.9.0" /> Si l’image se trouve aussi sur votre serveur LibrePhotos, c’est le serveur qui décide : il redonne à l’image la note qu’elle avait avant, et l’application enregistre ensuite cette note là où vos modifications sont enregistrées. Tant que le serveur est injoignable, l’image affiche 0 ou 4 étoiles. Quand vous êtes connecté à un serveur, l’application utilise à la place de 4 votre réglage **Étoiles qui font un favori** des paramètres du serveur.
- **Note** : les cinq étoiles sous **Note** dans le panneau d’infos, ou `Ctrl+1` à `Ctrl+5`. Cliquez de nouveau sur la note actuelle (ou appuyez sur `Ctrl+0`) pour l’effacer.

## Légende {#caption}

Sous **Légende** en haut du panneau d’infos, cliquez sur **Ajouter une légende** ou sur le crayon, saisissez le texte, puis cliquez sur la coche (ou appuyez sur `Ctrl+Enter`). `Esc` ou la croix la laisse inchangée. Une légende vide la supprime.

## Mots-clés {#keywords}

Sous **Mots-clés**, cliquez sur **Ajouter des mots-clés** ou sur le crayon. Saisissez un mot-clé et appuyez sur `Enter` (ou sur une virgule) pour l’ajouter ; la croix d’un mot-clé le supprime, et `Backspace` dans le champ vide supprime le dernier. La coche enregistre la liste. Les mots-clés sont ce que LibrePhotos appelle des tags : un serveur qui analyse l’image transforme chaque mot-clé en tag.

Les mots-clés affichés sont les mots-clés propres à l’image, avec la dernière partie de chaque mot-clé hiérarchique que Lightroom ou digiKam a écrit (`Places|France|Paris` s’affiche `Paris`). Supprimer un tel mot-clé supprime aussi son entrée hiérarchique.

## Date de prise de vue {#date-taken}

Cliquez sur le crayon à côté de la date sous **Détails**, choisissez la date et l’heure, puis cliquez sur la coche. La date est l’heure locale de la prise de vue, sans fuseau horaire, comme la date de l’appareil photo lui-même. L’image passe à son nouveau jour dans la bibliothèque. La date d’origine de l’appareil photo dans le fichier est conservée : la nouvelle date est enregistrée comme date de création XMP, que LibrePhotos et d’autres applications lisent avant la date de l’appareil photo.

## Localisation {#location}

<Since version="1.9.0" /> Sous **Détails**, le crayon à côté de la localisation (ou à côté de **Aucune localisation pour l’instant**) ouvre **Choisir une localisation**. Saisissez une ville pour la choisir dans la liste de villes fournie avec l’application, collez des coordonnées (`46.02, 7.75`) ou cliquez sur la carte quand **Afficher une carte OpenStreetMap** est activé dans les [Paramètres](./settings.md#maps), puis **Enregistrer**. La recherche n’a besoin ni d’internet ni de serveur.

La position est enregistrée comme les autres détails : dans le fichier annexe comme position GPS XMP, dans un fichier JPEG comme position GPS EXIF, ou seulement dans l’application. L’ancienne position est remplacée, y compris celle qui se trouve dans le XMP propre à l’image, et les autres détails GPS qui lui appartenaient, comme l’altitude et la direction, sont supprimés avec elle. Une image qui se trouve aussi sur votre serveur y reçoit aussi la nouvelle localisation, y compris quand vous la définissez pour beaucoup de photos à la fois.

**Supprimer la localisation** demande d’abord confirmation, puis retire l’image de **Lieux** et de la recherche par lieu. Avec **À côté de la photo (fichier annexe XMP)**, une position enregistrée dans le fichier de l’image lui-même reste dans le fichier, mais l’application se souvient que vous l’avez supprimée, donc relire le fichier ne la ramène pas. Avec **Dans le fichier photo**, la position est supprimée du JPEG, sans laisser de trace des anciennes coordonnées. Une image qui se trouve aussi sur votre serveur y perd aussi sa localisation.

Pour donner le même lieu à beaucoup de photos, sélectionnez-les dans la bibliothèque et choisissez **Définir la localisation…** sous **Actions sur les photos** (⋮). Quand certaines ont déjà une localisation, **Seulement les photos sans localisation** est coché ; décochez-le pour remplacer aussi la leur.

## Où les modifications sont enregistrées {#where-edits-are-saved}

L’endroit où vont vos modifications se règle sous **Où les modifications sont enregistrées** dans les [Paramètres](./settings.md#where-edits-are-saved). Cela fonctionne comme le réglage **Écrire les modifications dans les fichiers** du serveur :

| Réglage | Ce qui se passe |
| --- | --- |
| **À côté de la photo (fichier annexe XMP)** (par défaut) | Un petit fichier texte à côté de l’image contient les modifications. Le fichier de l’image lui-même n’est jamais modifié. |
| **Dans le fichier photo** | Les modifications sont écrites dans le bloc XMP de l’image elle-même, sans la recompresser. Seuls les fichiers JPEG peuvent être modifiés ainsi : pour les autres formats, l’enregistrement est refusé avec un message, et vous pouvez passer au fichier annexe. Un fichier annexe que l’image possède déjà est aussi mis à jour, car les applications lisent d’abord le fichier annexe. Le fichier change, donc une sauvegarde voit un nouveau fichier. Les vidéos ne sont jamais modifiées : leurs modifications vont dans un fichier annexe. |
| **Uniquement dans cette application** | Les modifications sont conservées dans la base de données de l’application seulement. L’image et son fichier annexe ne sont pas touchés, et les autres applications ne les voient pas. |

Chaque panneau indique où vont les modifications de son image, sous **Les modifications sont enregistrées** dans **Détails**.

<Since version="1.8.0" /> Enregistrer un détail et faire pivoter la même image au même moment ne risque plus d’abîmer le fichier : l’application fait l’un après l’autre. Si une autre application modifie l’image ou son fichier annexe pendant que l’application de bureau y enregistre, l’application garde la version de l’autre application et affiche un message au lieu de l’écraser ; enregistrez de nouveau le détail.

<Since version="1.9.0" /> Cela vaut aussi quand deux copies de l’application tournent en même temps (sur un Mac, `open -n` lance une deuxième copie). Enregistrer dans une image qui est un raccourci (un lien symbolique) modifie l’image vers laquelle il pointe, et le raccourci reste. Le fichier garde ce qu’il avait : sous Windows sa date de création, les règles d’accès définies sur le fichier lui-même et les données supplémentaires que d’autres applications y conservent ; sur un Mac et sous Linux son propriétaire et son groupe, de sorte qu’une image partagée avec d’autres par son groupe reste lisible pour eux.

### Le fichier annexe XMP {#the-xmp-sidecar}

Le fichier annexe est le fichier que LibrePhotos écrit lui-même quand **Écrire les modifications dans les fichiers** est réglé sur le fichier annexe, et celui qu’utilisent digiKam et darktable (Lightroom ne lit que `IMG_1234.xmp`, donc il voit les modifications de l’application quand un tel fichier annexe existait déjà) :

- Un fichier annexe existant est mis à jour : `IMG_1234.xmp` d’abord, puis `IMG_1234.jpg.xmp`, comme LibrePhotos les lit (pour une vidéo, son propre `IMG_1234.mp4.xmp` d’abord). Tout le reste (réglages d’autres applications, historique, étiquettes, autres langues de la légende) est conservé.
- Sans fichier annexe, l’application crée `IMG_1234.jpg.xmp`, nommé d’après le nom complet du fichier, pour qu’un fichier RAW et le JPEG à côté (`IMG_1234.CR2` et `IMG_1234.JPG`) n’en partagent pas un par accident.
- Un fichier annexe que l’application ne peut pas lire (XMP non valide) n’est jamais écrasé : l’enregistrement échoue avec un message.

Les valeurs sont enregistrées sous les noms que LibrePhotos lit et écrit :

| Détail | Propriété XMP |
| --- | --- |
| Note (et donc favori) | `xmp:Rating`, de 0 à 5 |
| Légende | `dc:description`, l’entrée de la langue par défaut |
| Mots-clés | `dc:subject` (et les entrées `lr:hierarchicalSubject` sont supprimées avec leur mot-clé) |
| Date de prise de vue | `photoshop:DateCreated` |

Quand une image est ouverte, ses détails sont lus dans le fichier puis dans le fichier annexe, et le fichier annexe l’emporte, comme sur le serveur LibrePhotos. Ainsi une image que vous ouvrez depuis l’Explorateur affiche la note et la légende qu’une autre application ou un autre ordinateur a enregistrées à côté, et un serveur qui analyse un dossier avec ces fichiers annexes reprend les modifications.

### Dans la bibliothèque et la base de données {#in-the-library-and-the-database}

Les images de votre [bibliothèque](./library.md) conservent aussi leur note, leur favori, leur légende et leurs mots-clés dans la base de données de l’application, ce qui vous permet de [chercher](./library.md#searching) par légende et par mot-clé. Les images ouvertes depuis ailleurs y reçoivent aussi une ligne quand vous les modifiez. Avec **Uniquement dans cette application**, la base de données est le seul endroit où la modification est enregistrée ; relire le fichier plus tard ne l’annule pas.

## Images sur votre serveur LibrePhotos {#pictures-on-your-librephotos-server}

Quand vous êtes [connecté à un serveur](./server.md) et que l’image s’y trouve (le même fichier, reconnu par son contenu), chaque modification y est aussi envoyée : la note, la légende, les mots-clés (comme tags) et la date de prise de vue. Le serveur affiche alors la même chose que l’application.

Si le serveur est injoignable, la modification attend dans l’application et est envoyée quand le serveur répond de nouveau (l’application réessaie toutes les 30 secondes et après votre connexion). La dernière modification d’un détail l’emporte : trois changements de note faits hors ligne envoient une seule note. Les [Paramètres](./settings.md#changes-for-the-server) indiquent combien de modifications attendent. Une modification que le serveur refuse y est conservée avec **Réessayer**, et non jetée.

<Since version="1.8.0" /> Une modification en attente appartient au serveur et au compte avec lesquels elle a été faite. Si vous vous connectez à un autre compte ou à un autre serveur, elle attend que vous vous reconnectiez à ce compte, et les modifications de l’autre compte sont envoyées entre-temps. Rester hors ligne longtemps ne fait plus abandonner une modification. Une modification de mots-clés n’envoie que les mots-clés que vous avez ajoutés et supprimés, donc un tag que quelqu’un a ajouté entre-temps à la photo sur le serveur reste. Les images enregistrées **Dans le fichier photo** continuent d’envoyer leurs modifications à la même photo sur le serveur après chaque enregistrement, bien que chaque enregistrement change le fichier. Les modifications qu’une ancienne version de l’application conservait encore lors de votre mise à jour sont envoyées une fois, au compte auquel vous êtes connecté, si elles ont été faites avec ce compte depuis votre dernier changement de compte ; une modification de mots-clés parmi elles ajoute seulement des mots-clés. Celles qu’elle ne peut pas rattacher sont conservées, non envoyées : les [Paramètres](./settings.md#changes-for-the-server) les listent avec **Abandonner**. Changer seulement la casse d’un mot-clé (`beach` en `Beach`) n’est pas envoyé au serveur.

Les modifications faites sur le serveur ou dans l’application web ne sont pas recopiées dans vos fichiers par l’application de bureau.
