---
title: "Retoucher des photos"
description: "Recadrez, redressez et ajustez des photos dans l’application de bureau, sans serveur. Le fichier d’origine n’est jamais modifié, et Exporter une copie enregistre la photo retouchée dans un nouveau fichier."
sidebar_position: 1.5
---

<Since version="1.9.0" /> L’application de bureau reprend l’[éditeur de photos](../editing-photos.md) de l’application web, avec les mêmes réglages **Simple** et **Avancé**. Elle travaille sur les fichiers de votre ordinateur, sans serveur et sans connexion internet.

![L’éditeur de photos dans l’application de bureau : la photo à gauche, les curseurs de réglage à droite et Enregistrer en haut](/img/shots/desktop/photo-editor.webp)

## Retoucher une photo {#edit-a-photo}

Ouvrez une photo et appuyez sur `E`, ou cliquez sur **Modifier** dans la barre du haut. Les réglages, l’historique, la comparaison et les touches sont décrits dans [Retoucher des photos](../editing-photos.md#simple-mode). **Enregistrer** garde la retouche et revient à la visionneuse.

Vous pouvez retoucher toutes les images fixes que la visionneuse affiche, ainsi que les fichiers RAW. Les vidéos ne peuvent pas être retouchées. Les photos qui ne sont que sur votre serveur se retouchent dans l’application web.

## Votre original reste intact {#your-original-stays-as-it-is}

Une retouche est une liste de réglages conservée dans la base de données de l’application. Le fichier de la photo n’est jamais modifié. La visionneuse et la bibliothèque affichent l’image retouchée, et le panneau d’informations indique **Modifiée sur cet ordinateur**.

Rouvrez l’éditeur pour continuer, ou choisissez **Revenir à l’original…** dans son menu **⋮** pour supprimer la retouche.

Tant qu’une photo a une retouche :

- **Pivoter** fait tourner la retouche, pas le fichier.
- **Copier dans le presse-papiers** copie l’image retouchée.
- **Afficher dans le dossier** montre le fichier d’origine.
- Les cadres de visages de votre serveur ne sont pas dessinés dessus, car la retouche a pu déplacer les visages.

Les autres programmes ouvrent l’original, puisque la retouche n’existe que dans cette application.

## Exporter une copie {#export-a-copy}

**Exporter une copie** dans le menu **⋮** de la visionneuse enregistre la photo retouchée en pleine taille, sous forme de nouveau JPEG à côté de l’original : `IMG_1.jpg` devient `IMG_1-edited.jpg`, puis `IMG_1-edited-2.jpg`. Un fichier déjà présent n’est jamais remplacé.

La copie reçoit les informations du panneau d’informations : date, lieu, légende, note et mots-clés, y compris ceux que vous gardez **Uniquement dans cette application**. Si vous avez supprimé le lieu, la copie n’en a pas, même si le fichier d’origine en a encore un. L’appareil photo, l’objectif et l’exposition viennent de l’original.

## Quand le fichier change {#when-the-file-changes}

Enregistrer une note ou un autre détail dans le fichier, ou renommer ou déplacer la photo dans votre bibliothèque, conserve la retouche. Une photo que vous avez déplacée pendant que l’application était fermée retrouve sa retouche lorsque la bibliothèque la retrouve. Sur un disque qui n’est pas connecté, les photos gardent leurs retouches jusqu’à ce que vous le rebranchiez.

Lorsqu’un autre programme modifie la photo, ou que l’application ne peut pas être sûre qu’un fichier est bien la photo que vous avez retouchée, elle affiche le fichier sans la retouche. Ouvrez l’éditeur et cliquez sur **Utiliser la retouche antérieure** pour l’appliquer. Une retouche n’est supprimée que lorsque vous revenez à l’original ou en enregistrez une nouvelle pour la même photo.

## Photos aussi présentes sur votre serveur {#photos-also-on-your-server}

Les retouches faites ici restent sur cet ordinateur. LibrePhotos continue d’afficher l’original, ou la retouche que vous y avez faite, et l’éditeur vous le dit. La sauvegarde envoie le fichier d’origine.

Pour avoir aussi la photo retouchée sur le serveur, exportez une copie dans un dossier qui est sauvegardé, ou faites la retouche dans l’application web.
