---
title: "Détails d’une photo"
description: "Voyez et modifiez la date, le lieu, les personnes, la légende et les tags d’une photo, et ouvrez la page que possède chaque photo."
---

Le panneau latéral de la [visionneuse de photos](photo-viewer.md) montre ce que LibrePhotos sait de la photo, et vous permet de le modifier.

<Screenshot id="lightbox" />

<Since version="1.4.0" /> Pendant que vous modifiez la date, la légende, les tags ou la localisation, une ligne grisée sous l’éditeur indique où la modification est conservée : **Enregistré dans LibrePhotos uniquement**, ou **Enregistré dans LibrePhotos et écrit dans le fichier side-car** (ou **dans le fichier de la photo**). Elle suit votre réglage [Écrire les modifications dans les fichiers](./settings/index.md#metadata-options), que son lien **Paramètres** ouvre. Les quatre sont écrits dans les fichiers.

## Modifications non enregistrées {#unsaved-changes}

<Since version="1.4.0" /> Une modification n’est conservée qu’une fois enregistrée : la coche (✓) des éditeurs de date et de légende, ou **Enregistrer** dans le sélecteur de localisation. Les tags sont enregistrés tout de suite et ne demandent jamais rien. Tant que la date ou la légende que vous avez saisie diffère de ce qui est enregistré, une marque orange **Non enregistré** se trouve à côté du titre de cet éditeur. Avec une telle modification, ou un endroit choisi dans le sélecteur de localisation mais pas encore enregistré, passer à une autre photo (avec les flèches, les touches fléchées ou un balayage), choisir une pile ou une photo similaire, fermer la visionneuse ou cliquer sur **Retour** demande d’abord **Abandonner les modifications non enregistrées ?** : **Continuer la modification** vous laisse où vous étiez avec votre texte intact, **Abandonner** supprime la modification et continue. Un éditeur que vous avez ouvert sans rien changer ne demande jamais rien. Sur la [page de la photo](#photo-page), quitter avec une modification non enregistrée demande **Quitter sans enregistrer ?**, et recharger ou fermer l’onglet demande confirmation par la boîte de dialogue propre au navigateur, aux deux endroits.

<Since version="1.8.0" /> Quand la légende change ailleurs pendant que vous la modifiez, dans un autre onglet, sur un autre appareil ou par une tâche de légendes, l’éditeur garde ce que vous avez saisi et indique **La légende a été modifiée ailleurs pendant que vous la modifiiez.** Cliquez sur **Utiliser cette légende** pour remplacer votre texte par elle, ou enregistrez la vôtre pour la garder. Un éditeur que vous avez ouvert sans rien changer affiche tout de suite la nouvelle légende.

## Horodatage {#timestamp}

Indique quand la photo a été prise. Vous pouvez cliquer sur le bouton de modification pour changer la date et l’heure si nécessaire. <Since version="1.7.0" /> L’éditeur a un champ **Jour** et un champ **Heure** (avec les secondes), qui utilisent les commandes de date et d’heure propres à votre navigateur, si bien qu’ils suivent la langue et le format de date de votre navigateur ; Firefox sur un ordinateur ne propose pas d’horloge pour l’heure, saisissez-la donc à la main. **Enregistrer** reste grisé tant que le champ de l’heure est vide ou incomplet, et l’éditeur reste ouvert jusqu’à l’enregistrement de la date ; si l’enregistrement échoue, LibrePhotos le dit et votre saisie est conservée. Après un enregistrement, un bouton **Annuler la modification de l’horodatage** à côté de la date remet l’ancienne date.

<Since version="1.4.0" /> Une date que vous définissez ainsi l’emporte sur les [règles de date](./settings/date-rules.md) et est marquée **Définie par vous**. Pour l’abandonner, modifiez la date et cliquez sur **Supprimer l’horodatage** : les règles de date décident de nouveau de la date de la photo, qui garde donc une date lue dans son fichier si elle en a une.

## Modifier la date de plusieurs photos {#changing-the-date-of-many-photos}

<Since version="1.4.0" /> Un appareil photo dont l’horloge est fausse, ou resté à l’heure d’été, décale tout un voyage du même écart. Pour corriger cela, sélectionnez les photos dans la grille (ou **Tout sélectionner**), ouvrez le menu des actions de sélection (⋮) et choisissez **Modifier les informations → Modifier la date et l’heure…**. La boîte de dialogue a trois onglets :

- **Décaler** déplace chaque photo sélectionnée du même écart, si bien que leur ordre et le temps qui les sépare restent identiques. Choisissez **Plus tôt** ou **Plus tard** et saisissez les jours, heures, minutes et secondes, ou cliquez sur **1 h plus tôt** ou **1 h plus tard**. Une ligne détaille le décalage (« 1 heure, 30 minutes plus tôt »), et un tableau montre la photo sélectionnée la plus ancienne et la plus récente avant et après le décalage. **Décaler** reste grisé tant que l’écart n’est pas supérieur à zéro. Les photos sans date sont laissées de côté ; la boîte de dialogue indique combien.
- **Définir** donne à chaque photo sélectionnée la même date et la même heure, choisies avec les mêmes champs de jour et d’heure que l’éditeur d’[horodatage](#timestamp). Utilisez-le pour les numérisations et les photos sans date. Les photos partagent alors la même heure, si bien que leur ordre dans la chronologie est perdu.
- <Since version="1.7.0" /> **Convertir** fait passer la date de chaque photo sélectionnée d’un fuseau horaire à un autre, pour un appareil photo resté à l’heure de la maison pendant un voyage. Choisissez le **Fuseau horaire d’origine** des dates (il commence par votre fuseau horaire par défaut des [paramètres](./settings/index.md#metadata-options)) et le **Fuseau horaire de destination** à leur donner. Le même tableau d’aperçu montre la photo la plus ancienne et la plus récente avant et après la conversion, à la minute près, avec « un tiret » tant que les deux fuseaux ne sont pas choisis ; le déplacement peut différer d’une photo à l’autre quand les décalages des fuseaux diffèrent entre leurs dates, ce qu’un simple décalage ne peut pas exprimer. Une heure qui se produit deux fois quand on recule les horloges est lue comme l’heure standard. **Convertir** reste grisé tant que deux fuseaux différents ne sont pas choisis, et les photos sans date sont laissées de côté. Les photos converties gardent le décalage UTC du fuseau de destination, si bien qu’une photo dont le décalage enregistré n’est pas celui du fuseau d’origine (parce que l’appareil photo l’indiquait, ou parce que vous l’avez déjà convertie) est aussi laissée de côté : convertir de nouveau les mêmes photos ne change rien.

Quand vous enregistrez, un message indique combien de photos ont reçu leur nouvelle date, combien un décalage ou une conversion a ignorées parce qu’elles n’ont pas de date, et combien une conversion a ignorées parce qu’elles sont déjà dans un autre fuseau horaire. Les nouvelles dates comptent comme définies par vous : elles l’emportent sur les [règles de date](./settings/date-rules.md), une nouvelle analyse les conserve, et **Supprimer l’horodatage** dans l’éditeur d’[horodatage](#timestamp) d’une photo rend cette photo aux règles. Quand [Écrire les modifications dans les fichiers](./settings/index.md#metadata-options) est activé, LibrePhotos les écrit en arrière-plan dans les fichiers ou les fichiers side-car des photos, sous la forme `XMP:DateCreated` ; une date convertie y porte son nouveau décalage UTC (`2025:10:09 21:14:02+09:00`), si bien qu’une nouvelle analyse la lit dans le fuseau de destination tandis que les `EXIF:DateTimeOriginal` et `EXIF:OffsetTimeOriginal` propres à l’appareil photo restent tels qu’ils étaient.

## Afficher le fichier d’une photo dans son dossier {#show-in-folder}

<Since version="1.8.0" /> Quand LibrePhotos fonctionne comme programme [Windows](../installation/windows-standalone.md) ou [Mac](../installation/macos.md), ou <Since version="1.9.0" /> sous [Linux](../installation/linux.md), vous pouvez aller d’une photo directement à son fichier : choisissez **Afficher dans l’Explorateur de fichiers** sous Windows, **Afficher dans le Finder** sur un Mac, ou **Afficher dans le dossier** sous Linux. Le dossier s’ouvre avec le fichier sélectionné, si bien que vous pouvez le copier, l’envoyer ou l’ouvrir avec un autre programme. Vous le trouvez

- dans le ⋮ de la photo ouverte,
- dans le panneau d’informations de la photo, sous le nom du fichier, et sur sa [page de photo](#photo-page), sous le dossier,
- dans le ⋮ de la grille, sous **Fichiers**, quand exactement une photo est sélectionnée.

Bon à savoir :

- Il n’est là que dans un navigateur sur l’ordinateur où fonctionne LibrePhotos, et seulement pour vos propres photos. Un téléphone, un autre ordinateur, une page partagée et LibrePhotos dans Docker ne l’ont pas. Utilisez **Télécharger** à la place.
- Une photo que vous avez [modifiée](./editing-photos.md) affiche son original. La modification n’est pas un fichier à part ; enregistrez-la avec **Télécharger la version modifiée**.
- Quand une photo a plusieurs fichiers dans ce dossier, comme un RAW à côté de son JPEG, ils sont tous sélectionnés.
- Cela fonctionne aussi pour une photo dans la corbeille : son fichier reste dans son dossier jusqu’à ce que la corbeille soit vidée.
- Quand la photo est sur un disque qui n’est pas connecté, LibrePhotos le dit. Branchez le disque et réessayez (voir [Le disque contenant vos photos n’est pas connecté](photo-viewer.md#drive-not-connected)). Quand un autre disque est là à sa place, même avec un fichier du même nom, LibrePhotos dit *Ce disque semble être un autre disque que celui de vos photos.*
- Quand le fichier n’est plus là où il était et que vous l’avez déplacé dans un autre dossier de votre bibliothèque, analysez vos photos. LibrePhotos le retrouve alors.
- Quand LibrePhotos n’a pas le droit de lire le dossier, il le dit, et sur un Mac où l’autoriser.
- Une photo de votre [Nextcloud](./library.md#nextcloud-integration) affiche la copie que LibrePhotos a téléchargée.

Rien n’est modifié dans le dossier, et le fichier n’est pas ouvert.

## Infos sur le fichier et l’appareil photo {#file--camera-info}

Près du haut du panneau latéral, LibrePhotos affiche un résumé du fichier actuel : le nom du fichier (un lien qui ouvre le fichier original dans un nouvel onglet), les dimensions de l’image, les mégapixels et la taille du fichier (pour une vidéo : ses dimensions, sa durée, son codec et sa taille) et, quand la photo a plus d’un fichier, le bouton **+N formats** décrit sous [Variantes de fichier](#file-variants) ci-dessous.

Quand la photo contient des données EXIF de l’appareil photo, deux lignes suivent, comme sur l’écran d’informations d’un appareil photo :

- **Appareil photo** : la marque et le modèle de l’appareil photo, avec la vitesse d’obturation, l’ISO et la correction d’exposition (`1/250 · ISO 200 · +0.7 EV`).
- **Objectif** : l’objectif, avec l’ouverture et la distance focale, plus son équivalent 24x36 quand il diffère (`ƒ/5.6 · 23 mm (35 mm equiv.)`).

Une ligne pour laquelle la photo n’a rien est omise ; sans nom d’objectif, l’ouverture et la distance focale rejoignent la ligne de l’appareil photo. Les nombres suivent la langue de votre interface, si bien que l’allemand affiche `ƒ/5,6` et `8,4 MB`. Une vitesse d’obturation d’un quart de seconde ou plus est donnée en secondes (`2.5 s`).

**Afficher plus** révèle le reste, avec des libellés : si le flash s’est déclenché, la balance des blancs, le mode de mesure, la distance du sujet et le zoom numérique, puis le dossier du fichier et les éventuelles copies de fichier en double. Le bouton n’est pas affiché quand il n’y a rien de plus. Pour la liste complète des champs EXIF, voir [Données EXIF](./exif-data.md).

## Variantes de fichier {#file-variants}

Si une photo a plusieurs variantes de fichier (par exemple des paires RAW+JPEG, des Live Photos avec vidéo intégrée, ou des copies modifiées), la ligne d’informations du fichier affiche un bouton **+N formats** qui les liste avec des badges de type (JPG, RAW, VIDEO, META). Un téléchargement depuis la grille inclut toujours chacune de ses variantes de fichier, dans un fichier ZIP. Il n’y a pas d’option séparée pour cela (voir [Télécharger des photos](photo-viewer.md#downloading-photos)). La seule case à cocher de la boîte de dialogue de téléchargement, **« Inclure toutes les photos des piles »**, détermine si les autres photos de la même *pile* (rafales, bracketing, piles manuelles) sont ajoutées aussi. Un badge RAW est affiché sur les photos qui ont des variantes de fichier RAW.

Pour plus de détails sur le fonctionnement des variantes de fichier et des piles, voir [Piles et variantes de fichier](./stacks-and-file-variants.md).

## Catégorie {#category}

<Since version="1.3.0" />

LibrePhotos détecte les captures d’écran pendant l’analyse et les documents (reçus, lettres, formulaires) d’après leur texte, et la tâche **Classer les catégories de médias** (listée sur la page des tâches) relance les deux sur toute la bibliothèque. La catégorie est le badge à la fin de la ligne du nom de fichier dans [Infos sur le fichier et l’appareil photo](#file--camera-info). Quand elle est fausse, cliquez sur le badge et choisissez **Photo**, **Capture d’écran** ou **Document**. Le menu indique aussi si la catégorie a été **Détectée automatiquement** ou **Définie par vous**, et où l’élément apparaît avec vos [interrupteurs de chronologie](viewing-photos.md#filtering-the-timeline). Une notification avec **Annuler** confirme le changement, même si vous avez fermé la visionneuse ou êtes passé à une autre photo entre-temps ; annuler la correction d’une catégorie détectée rend l’élément aux détecteurs. Les vidéos n’ont le badge que lorsqu’elles ont été signalées à tort, et ne peuvent être remises qu’à **Photo**.

Une catégorie que vous définissez est conservée : réanalyser la bibliothèque ou relancer Classer les catégories de médias ne l’écrase jamais. Le contrôle n’est affiché que sur vos propres photos.

Pour corriger beaucoup d’éléments à la fois, sélectionnez-les dans la grille, ouvrez le menu des actions de sélection (⋮) et choisissez **Marquer comme**, puis **Photo**, **Capture d’écran** ou **Document**.

## Localisation {#location}

Affiche l’endroit où la photo a été prise (si des données GPS sont disponibles). Une carte interactive montre où la photo a été prise : vous pouvez la déplacer et zoomer avec les commandes de navigation sur la carte, et un clic sur le repère ouvre une petite fenêtre avec la miniature de la photo. Pour définir ou corriger une localisation, cliquez sur l’icône en forme de crayon à côté du nom du lieu pour ouvrir la boîte de dialogue **Choisir une localisation**. (Le crayon est masqué sur les photos partagées publiquement.)

<Since version="1.4.0" /> Sur vos propres photos, les coordonnées sont affichées sous le nom du lieu (`37.08990, -8.41280`), avec un bouton qui les copie sous cette forme pour une carte ou une zone de recherche, et l’altitude quand la photo en a une (`31 m above sea level`). Le bouton de copie demande HTTPS, comme la copie d’une image. Les personnes avec qui vous partagez une photo, et les visiteurs d’un album public, ne voient jamais cette ligne.

## Personnes {#people}

Affiche les visages détectés sur la photo. Vous pouvez :

- Cliquer sur un visage pour voir toutes les photos de cette personne
- Modifier le nom de la personne en cliquant sur le bouton de modification
- Marquer un visage comme « Pas cette personne » s’il a été mal identifié

## Légende {#caption}

La légende de la photo, générée par l’IA ou saisie à la main. Vous pouvez :

- Voir les objets détectés par OpenCLIP, affichés sous forme de badges verts sous **Objets** ; cliquez sur l’un d’eux pour le rechercher
- Modifier la légende à la main : tapez `#` pour obtenir des suggestions de saisie semi-automatique pour les tags d’albums d’objets
- Générer une nouvelle légende par IA avec le bouton de suggestion
- Utiliser le **bouton de suggestion de l’IA** pour remplir rapidement une légende générée par la machine

## Tags {#tags}

Vos propres tags pour la photo. Cette section apparaît toujours dans le panneau latéral quand vous êtes connecté. <Since version="1.10.0" /> Il n’y a pas d’éditeur à ouvrir ni rien à enregistrer : tapez dans **Ajouter un tag** et appuyez sur Entrée, ou choisissez une suggestion, et le tag est ajouté tout de suite ; les tags existants sont proposés, ceux qui commencent par ce que vous avez tapé en premier, et un tag imbriqué montre son chemin avant son nom. Entrée prend la suggestion en surbrillance ; un nouveau nom vient de la ligne **Create “…”**. Le **×** d’un tag le retire tout de suite ; vous l’atteignez avec Tab. Un tag en cours d’enregistrement paraît estompé ; si le serveur refuse une modification, le tag revient à son état d’avant et un message le dit. Échap efface ce que vous avez tapé ; dans un champ vide, il ferme la visionneuse. La liste s’ouvre quand vous tapez, cliquez dans le champ ou appuyez sur la flèche vers le bas, et Échap la ferme d’abord ; un tag que la photo a déjà y est coché, et le texte collé attend Entrée. Cliquez sur le nom d’un tag pour ouvrir la page de ce tag.

Des tags viennent aussi du fichier de la photo : une analyse transforme chaque mot-clé qui y est stocké (XMP `Subject`, IPTC `Keywords`, les noms `PersonInImage` et le dernier niveau de chaque mot-clé `HierarchicalSubject`, y compris dans les fichiers side-car `.xmp`) en tag. <Since version="1.10.0" /> Un nouveau mot-clé hiérarchique est imbriqué selon son chemin ; voir [Tags dans des tags](./tags.md#nested-tags). Ces tags portent une petite icône de fichier, et les survoler ou leur donner le focus affiche **Issu des mots-clés du fichier**. Vous les modifiez comme n’importe quel autre tag. Quand [Écrire les modifications dans les fichiers](./settings/index.md#metadata-options) est réglé sur **Désactivé**, en retirer un ici ne modifie pas le fichier, si bien qu’une nouvelle analyse le rajoute, et une ligne sous **Ajouter un tag** le dit pendant que vous l’utilisez. Avec un fichier side-car ou le fichier multimédia choisi, vos modifications de tags sont écrites dans les mots-clés du fichier (voir [Données EXIF](./exif-data.md#what-librephotos-writes)). <Since version="1.4.0" /> Un tag retiré reste retiré.

Ils ne sont pas identiques à la liste **Objets** sous la légende : ceux-là viennent d’OpenCLIP et ne sont pas modifiables ici.

Pour taguer beaucoup de photos d’un coup, sélectionnez-les dans la grille et appuyez plutôt sur **`t`** : voir [Taguer des photos](./tags.md).

<Since version="1.8.0" /> Une modification ne touche que le tag que vous avez ajouté ou retiré.

Les tags ne sont pas affichés sur les pages d’albums publiques ou partagées.

## Albums {#albums}

Montre quels albums d’utilisateur contiennent cette photo. Chaque album est affiché avec :

- **La miniature de la photo de couverture** : un aperçu de la couverture de l’album
- **Le titre de l’album** : cliquez dessus pour aller directement à cet album
- **Le nombre de photos** : le nombre de photos de l’album

Cela permet de voir facilement le contexte d’une photo et d’aller rapidement vers des albums liés sans quitter la visionneuse de photos.

## Photos similaires {#similar-photos}

Affiche les photos visuellement semblables à la photo actuelle. C’est utile pour :

- Trouver des doublons
- Découvrir des photos liées du même événement
- Parcourir des photos au contenu semblable

Cliquez sur n’importe quelle photo similaire pour l’afficher directement. Pour lister toutes les photos qui lui ressemblent, de la meilleure correspondance à la moins bonne, utilisez **Trouver des photos similaires** dans le ⋮ (voir [Trouver des photos similaires](./search.md#find-similar-photos)).

## Page de la photo {#photo-page}

Chaque photo a aussi une page à elle à `/photo/<id>`. On y accède depuis un lien vers la photo, par `Ctrl` + clic (`⌘` + clic sous macOS) sur une photo dans une grille, et depuis une photo similaire dans les détails.

La photo ou la vidéo est affichée aussi grande que la fenêtre le permet sur un fond neutre, avec **Retour** au-dessus (vers l’endroit d’où vous venez, ou vers la chronologie quand vous avez ouvert un lien) et **Ouvrir dans la visionneuse** en dessous. Ouvrir dans la visionneuse affiche la photo dans la [visionneuse](photo-viewer.md), pour le zoom, le plein écran, le diaporama et les raccourcis clavier. Quand la [reconnaissance de texte](./text-recognition.md) a trouvé du texte sur l’une de vos photos, un bouton **Sélectionner le texte de la photo** le superpose aussi à la photo à cet endroit. <Since version="1.5.0" /> Une [sphère photo](photo-viewer.md#photo-spheres) y a aussi un bouton **Vue à 360 °**, qui l’affiche comme une sphère sur la page ; ouvrir la visionneuse l’affiche de nouveau à plat.

À côté de la photo (en dessous sur un téléphone), le titre de la page est la date de prise de vue de la photo, avec l’heure et le lieu en dessous. Sur vos propres photos, le crayon à côté de la date ouvre l’éditeur de date décrit sous [Horodatage](#timestamp).

Sous le titre, des boutons avec libellé contiennent les actions de la photo :

- **Favori** : marquer la photo comme favorite, ou retirer la marque. Le bouton est jaune quand elle l’est. En mode étoiles, c’est plutôt une tuile **Note** plus large avec cinq étoiles, qui fonctionnent comme dans la visionneuse de photos (voir [Noter des photos avec des étoiles](viewing-photos.md#rating-photos-with-stars)).
- **Partager** : créer un lien révocable vers cette photo, comme **Lien de partage** dans la visionneuse (voir [Liens de photo révocables](./public-links.md#revocable-photo-links)). Le bouton est vert tant que la photo a un lien actif.
- **Album** : ajouter la photo à l’un de vos albums, ou à un nouvel album.
- <Since version="1.7.0" /> **Modifier** : ouvrir l’[éditeur de photos](./editing-photos.md) sur cette photo. Photos fixes uniquement.
- **Télécharger** : télécharger le fichier original. Quand la photo a plus d’un fichier (un RAW à côté de son JPEG, la vidéo d’une Live Photo), il ouvre une liste pour choisir le fichier. <Since version="1.7.0" /> Sur une photo que vous avez [modifiée](./editing-photos.md#downloads-and-sharing), il ouvre toujours la liste, avec **Télécharger la version modifiée** et **Télécharger l’original** en premier.
- **Plus** : **Copier l’image** (photos fixes, HTTPS uniquement), **Pivoter de 90° vers la gauche** et **Pivoter de 90° vers la droite** (photos fixes), **Masquer la photo** / **Afficher la photo**, **Archiver la photo** / **Désarchiver la photo**, **Ouvrir dans la visionneuse** et **Placer dans la corbeille** / **Restaurer depuis la corbeille**.

Une photo dans la corbeille, masquée ou archivée l’indique au-dessus de ces boutons, avec un bouton pour la restaurer, l’afficher de nouveau ou la désarchiver.

Ensuite, chaque sujet a une carte, avec les mêmes éditeurs que le [panneau de détails](photo-details.md) :

- **Personnes** : les visages de la photo. Survoler l’un d’eux le marque sur la photo ; vous pouvez nommer un visage, confirmer un nom suggéré, le marquer comme n’étant pas cette personne, le supprimer, ou marquer un visage que l’analyse a manqué avec le bouton en haut de la carte.
- **Légende** : votre légende, avec les **Objets** trouvés dans la photo en dessous.
- **Tags** : vos tags, marqués quand ils viennent des mots-clés du fichier.
- **Lieu** : l’adresse et une carte ; le crayon ouvre **Choisir une localisation**.
- La ligne des coordonnées de **Lieu**, avec le bouton de copie et l’altitude, est la même que dans la section [Localisation](#location).
- **Appareil photo** : l’appareil photo et l’objectif, avec l’ouverture, la vitesse d’obturation, la distance focale (et son équivalent 24x36) et l’ISO, la correction d’exposition, et la même liste **Afficher plus** que le panneau latéral.
- **Fichier** : le nom du fichier (il ouvre l’original), ses dimensions, ses mégapixels et sa taille (la durée et le codec d’une vidéo), le badge de [Catégorie](#category), les autres formats de la photo avec un bouton de téléchargement chacun, le dossier où elle se trouve sous votre dossier de bibliothèque, les copies du fichier et sa pile.
- **Albums** et **Photos similaires**, quand il y en a.

Les détails qu’une photo n’a pas encore ne sont pas listés comme des cartes vides : ce sont des boutons dans une seule carte **Ajouter des détails** (**Ajouter une légende**, **Ajouter des tags**, **Ajouter un lieu**, **Marquer un visage**). Chacun ouvre tout de suite son éditeur.

Sur une photo que quelqu’un a partagée avec vous, la page affiche la photo, sa date et le nom de son lieu, **Ouvrir dans la visionneuse** et **Copier l’image**, et indique qui l’a partagée. Tout le reste reste chez le propriétaire, comme dans la visionneuse.

## Versions précédentes {#earlier-versions}

En quoi les versions plus anciennes différaient, de la plus récente à la plus ancienne.

**Jusqu’à la version 1.9.0**

- [Tags](#tags) : le crayon ouvrait un éditeur ; la coche enregistrait ses tags, le X les abandonnait, et des tags non enregistrés demandaient confirmation avant de quitter la photo.

**Jusqu’à la version 1.7.0**

- [Modifications non enregistrées](#unsaved-changes) : une légende modifiée ailleurs remplaçait sans un mot ce que vous étiez en train de saisir.
- [Tags](#tags) : un tag qu’une analyse ou un autre appareil avait ajouté pendant que l’éditeur était ouvert était de nouveau retiré par l’enregistrement.

**Jusqu’à la version 1.6.0**

- [Horodatage](#timestamp) : l’éditeur de date affichait son propre calendrier.

**Jusqu’à la version 1.3.0**

- [Infos sur le fichier et l’appareil photo](#file--camera-info) : l’appareil photo et l’objectif partageaient une seule ligne, sans la correction d’exposition, les mégapixels, le flash, la balance des blancs ni le mode de mesure.
- [Tags](#tags) : les mots-clés du fichier s’affichaient dans une section **Mots-clés** séparée sous les tags.
- [Page de la photo](#photo-page) : la page avait pour titre le nom du fichier et le chemin complet de son dossier, et n’avait aucune action.
