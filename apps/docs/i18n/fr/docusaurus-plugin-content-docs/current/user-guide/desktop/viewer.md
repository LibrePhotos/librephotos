---
title: "Afficher des images"
description: "La visionneuse de l’application de bureau : ouvrir des images, passer d’une image à l’autre dans un dossier, zoom, rotation, suppression, diaporama, panneau d’infos et raccourcis clavier."
sidebar_position: 1
---

La visionneuse affiche une image à la fois, avec les autres images de son dossier dans une bande en bas (la pellicule). Sa barre du haut est organisée comme celle de la visionneuse de photos de l’application web : **Bibliothèque** et **Ouvrir** à gauche, le nom du fichier, la date de prise de vue et la position au milieu, et les actions à droite.

## Ouvrir des images {#opening-pictures}

- Double-cliquez sur une image dans l’Explorateur une fois que l’application est votre visionneuse par défaut, ou ouvrez-la avec **Ouvrir avec > LibrePhotos Viewer**. Un second double-clic pendant que l’application tourne mène à la même fenêtre.
  Sur un Mac, utilisez **Ouvrir avec** → **LibrePhotos Viewer** dans le Finder, ou déposez l’image sur l’icône de l’application dans le Dock. <Since version="1.9.0" /> Sous Linux, utilisez **Ouvrir avec** dans votre gestionnaire de fichiers, ou `librephotos-viewer picture.jpg` dans un terminal.
- **Ouvrir** (`Ctrl+O`) dans la barre du haut permet de choisir un fichier.
- Déposez un fichier sur la fenêtre.
- Cliquez sur une image dans la [bibliothèque](./library.md).

La visionneuse ouvre ce que l’application peut afficher : JPEG, PNG, GIF, WebP, BMP, TIFF, HEIC et HEIF, AVIF, JPEG XL, fichiers RAW d’appareils photo (Canon, Nikon, Sony, Fujifilm, Olympus, Panasonic, Pentax, Samsung, DNG et d’autres) et vidéos (MP4, MOV, WebM, MKV, AVI). Les très grandes images (plus de 24 mégapixels) sont dessinées par tuiles quand vous zoomez, pour que le zoom reste fluide. <Since version="1.9.0" /> Un fichier RAW a le même aspect à chaque zoom : quand l’appareil y a enregistré un aperçu en pleine taille, comme la plupart des appareils, les tuiles du zoom viennent de cet aperçu, comme l’image ajustée. Jusqu’à 1.8.0, elles venaient d’un développement des données du capteur, plus sombre et plus plat que l’image de l’appareil. L’[éditeur de photos](./photo-editor.md) part toujours des données du capteur, donc un fichier RAW y paraît plus sombre tant que vous ne le modifiez pas.

## Se déplacer {#moving-around}

| Touche | Action |
| --- | --- |
| `←` `→` (ou `Page Up` `Page Down`) | Image précédente et suivante |
| `Home` `End` | Première et dernière image du dossier |
| `+` `-`, la molette de la souris | Zoom avant et arrière |
| `0` | Ajuster à la fenêtre |
| `1` | 100 % (un pixel de l’image par pixel de l’écran) ; cliquez sur le pourcentage de zoom pour passer de l’ajustement à 100 % |
| `Z` | Passer de l’ajustement à 100 % |
| `G` ou `F11` | Plein écran |
| `S`, `F5` ou `Space` | [Diaporama](#slideshow) |
| `Space` sur une vidéo | Lire ou mettre en pause la vidéo |
| `Esc` | Quitter le plein écran, ou ajuster de nouveau l’image |
| `L` | Retour à la bibliothèque |
| `?` | La liste des raccourcis clavier, aussi dans la bibliothèque |

<Since version="1.9.0" /> Les touches de l’application web fonctionnent aussi ici : `S` pour le diaporama, `G` pour le plein écran, `D` pour supprimer, `I` pour le panneau d’infos et `Z` pour ajuster ou 100 %. L’application web note avec `0` à `5` seuls ; ici `0` et `1` ajustent l’image et l’affichent à 100 %, donc les notes restent sur `Ctrl+0` à `Ctrl+5`.

## Actions {#actions}

| Touche | Action |
| --- | --- |
| `F` | Ajouter aux favoris ou retirer des favoris (l’étoile dans la barre du haut) |
| `Ctrl+1` à `Ctrl+5` | Noter l’image de 1 à 5 étoiles ; la même touche encore, ou `Ctrl+0`, efface la note |
| `E` | <Since version="1.9.0" /> Ouvrir l’[éditeur de photos](./photo-editor.md) |
| `R`, `Shift+R` | Pivoter de 90° vers la droite ou vers la gauche. Les fichiers JPEG et TIFF sont tournés en changeant leur balise d’orientation (sans recompression), les fichiers PNG et BMP sont réenregistrés sans perte ; les autres formats ne tournent qu’à l’écran |
| `Ctrl+C` | Copier l’image dans le presse-papiers |
| `D` ou `Del` | <Since version="1.9.0" /> Une image de la bibliothèque est déplacée dans la [Corbeille](./library.md#trash) de l’application, avec **Annuler** ; dans la Corbeille, `D` la restaure. Tout autre fichier est déplacé dans la Corbeille (demande d’abord ; `Shift+D` et `Shift+Del` ne demandent pas, sauf quand l’application ne peut pas confirmer que la Corbeille prend le fichier, qui peut alors être supprimé définitivement : voir [Corbeille](./library.md#trash)). Sur un Mac, `⌘⌫` fait la même chose |
| `I` | Afficher ou masquer le panneau d’infos |
| `T` | <Since version="1.9.0" /> Sélectionner le texte de la photo, ou arrêter de le sélectionner (voir [plus bas](#select-text-in-a-photo)) |

Sur un Mac, appuyez sur `⌘` partout où cette page dit `Ctrl`.

<Since version="1.8.0" /> Un PNG pivoté garde son profil colorimétrique et ses métadonnées EXIF et XMP. Un PNG animé ne tourne qu’à l’écran, puisque l’enregistrer pivoté ne garderait que sa première image, et il en va de même d’un PNG avec plus de 8 Mo de métadonnées XMP compressées. Sur un Mac, enregistrer des détails ou une rotation dans un fichier conserve ses étiquettes Finder et ses autorisations. Une rotation s’affiche toujours tout de suite, y compris pour les images sur une carte mémoire ou un disque formaté en FAT32 ou HFS+, dont les dates de fichier sont grossières : l’application avance la date de modification du fichier de 2 secondes au plus quand le système de fichiers garderait l’ancienne.

Le menu **⋮** (**Plus d’actions**) contient le reste : **Afficher dans le dossier**, **Ajouter ce dossier à la bibliothèque**, **Ajouter à l’album** (une image de la bibliothèque, voir [Albums](./albums.md#albums-on-this-computer)), <Since version="1.9.0" /> **Masquer la photo** et **Archiver la photo** (une image de la bibliothèque, voir [Photos masquées, archivées et supprimées](./library.md#hidden-archived-trash)), **Importer vers LibrePhotos** (quand un serveur est connecté), **Définir comme visionneuse de photos par défaut** (Windows et Linux), **Vider le cache des miniatures** et **Raccourcis clavier**. Les boutons et leurs infobulles portent les noms de l’application web, comme **Pivoter de 90° vers la droite**, **Copier dans le presse-papiers**, **Supprimer la photo** et **Afficher le panneau d’infos**.

## Sélectionner le texte d’une photo {#select-text-in-a-photo}

<Since version="1.9.0" />

Quand du texte a été trouvé dans l’image affichée, la barre du haut propose **Sélectionner le texte de la photo** (`T`), comme dans l’application web. Elle superpose le texte à l’image, pour que vous puissiez le sélectionner avec la souris et le copier avec `Ctrl+C` ; sans sélection, `Ctrl+C` copie toujours l’image. `T` de nouveau y met fin, tout comme le passage à une autre image. Une image que vous avez [modifiée dans l’application](./photo-editor.md) n’a pas de texte à sélectionner : le texte a été trouvé dans le fichier d’origine, où un recadrage ou une rotation le placerait au mauvais endroit. La recherche le trouve toujours.

Le texte vient du [texte dans les images](./library.md#text-in-pictures) ou, pour une photo qui n’est que sur votre serveur LibrePhotos, de la [reconnaissance de texte](../text-recognition.md) du serveur.

## Diaporama {#slideshow}

<Since version="1.9.0" />

`S` (ou **Diaporama** dans la barre du haut) lit le dossier à partir de l’image affichée, en plein écran, et recommence à la première après la dernière. Les images se fondent l’une dans l’autre. Une vidéo est lue jusqu’à sa fin avant l’élément suivant, pendant cinq minutes au plus ; une vidéo qui ne peut pas être lue, ou qui ne bouge plus, reste le temps d’une image.

Bougez la souris pour voir les commandes en haut à droite, comme dans l’application web : la durée par photo (3, 5, 10, 15 ou 30 secondes) et un bouton pause dans un anneau qui se remplit jusqu’à l’image suivante. La durée choisie est conservée, et elle figure aussi dans les [Paramètres](./settings.md#look).

| Touche | Action |
| --- | --- |
| `Space` | Pause ou lecture |
| `←` `→` | Image précédente et suivante ; le temps repart de zéro |
| `S` ou `Esc` | Arrêter le diaporama (toute autre touche l’arrête aussi) |

![La visionneuse de bureau qui lit un diaporama en plein écran : la durée par photo et le bouton pause dans son anneau de progression en haut à droite](/img/shots/desktop/viewer-slideshow.webp)

## Raccourcis clavier {#keyboard-shortcuts}

<Since version="1.9.0" />

`?` ouvre la liste des raccourcis clavier, dans la visionneuse et dans la bibliothèque, comme dans l’application web. **Raccourcis clavier** dans le menu **⋮** l’ouvre aussi. Elle met en pause un diaporama en cours ; `Space` le relance.

![La boîte de dialogue Raccourcis clavier qui liste les touches de la visionneuse, du diaporama et de la bibliothèque](/img/shots/desktop/keyboard-shortcuts.webp)

<Since version="1.9.0" /> Pour une image sur votre serveur LibrePhotos, elle propose aussi **Lien de partage** et **Trouver des photos similaires**, ainsi que **Télécharger**, **Masquer la photo** et **Archiver la photo** pour une photo qui n’est que sur le serveur ; voir [Photos similaires, piles et plus](./server.md#similar-photos-stacks-and-more).

Les favoris, les notes, les légendes, les mots-clés et les dates sont expliqués dans [Modifier les détails d’une image](./editing.md).

## Le panneau d’infos {#the-info-panel}

`I` (ou **Infos** dans la barre du haut) ouvre le panneau à droite. De haut en bas, dans l’ordre de l’application web :

![La visionneuse de bureau avec une image de boîte-cadeau rouge, la pellicule en dessous et le panneau Infos ouvert à droite : légende, note, date de prise de vue, fichier, dossier, endroit où les modifications sont enregistrées, et mots-clés](/img/shots/desktop/viewer-info-panel.webp)

- **Légende** : ce que vous avez écrit sur l’image, avec le crayon pour la modifier.
- **Personnes** : qui est sur l’image, quand elle est sur votre serveur LibrePhotos et que vous êtes connecté.
- **Note** : cinq étoiles.
- **Détails** : la date de prise de vue (avec le crayon pour la modifier), le fichier (taille, pixels, format ; pour une vidéo sa durée et son codec), l’appareil photo, l’objectif et l’exposition, la localisation, le dossier, et l’endroit où vos modifications sont enregistrées.
- **Métadonnées** : d’autres valeurs du fichier, comme la balance des blancs et le logiciel qui l’a écrit.
- **Mots-clés**, avec le crayon pour les modifier.
- **Albums** : <Since version="1.9.0" /> les [albums sur cet ordinateur](./albums.md#albums-on-this-computer) où se trouve l’image, chacun avec **×** pour l’en retirer, et les albums du serveur où elle se trouve quand elle est sur votre serveur et que vous êtes connecté. **Ajouter à l’album** l’ajoute à l’un d’eux, sur cet ordinateur ou sur le serveur, pour une image de la bibliothèque ou de votre serveur.
- <Since version="1.9.0" /> **Objets** et **Photos similaires** que la [recherche intelligente](./library.md#smart-search) a trouvés, pour une image de la bibliothèque quand la recherche intelligente est activée. Pour une image de votre serveur, ses photos similaires viennent du serveur.
- **LibrePhotos** : si le serveur a l’image, et les objets qu’il y a trouvés. Une image qui n’est pas encore sur le serveur a un bouton **Importer vers LibrePhotos**.

Sans serveur, les parties Personnes et LibrePhotos et les albums du serveur ne sont pas affichés ; tout le reste fonctionne pareil.

### Localisation {#location}

Une image avec une position affiche ses coordonnées, un bouton pour les copier, et **Ouvrir dans la carte**, qui ouvre l’endroit sur openstreetmap.org dans votre navigateur. Le panneau affiche aussi une petite carte quand vous activez **Afficher une carte OpenStreetMap** dans les [Paramètres](./settings.md#maps). C’est désactivé au départ, parce que les images de la carte viennent d’internet et indiquent au serveur de cartes à peu près où votre image a été prise. Sur une image qui est sur votre serveur, le nom du lieu trouvé par le serveur est affiché au-dessus des coordonnées.

<Since version="1.9.0" /> Les images sur cet ordinateur affichent aussi un nom de lieu, sans serveur : la ville la plus proche dans un rayon de 50 km, avec son district, sa région et son pays, comme **Zermatt, Visp District, Valais, Switzerland**. L’application le cherche sur votre ordinateur dans une liste d’environ 111 000 villes de [GeoNames](https://www.geonames.org) qui est fournie avec elle, les mêmes villes qu’un serveur LibrePhotos utilise par défaut, donc les noms correspondent à ceux de l’application web. Le crayon modifie ou retire la localisation : voir [Localisation](./editing.md#location).
