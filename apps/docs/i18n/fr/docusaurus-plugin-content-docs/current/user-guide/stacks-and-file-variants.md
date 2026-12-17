---
title: "Piles et variantes de fichiers"
description: "Comment LibrePhotos gère les paires RAW+JPEG, les Live Photos, les rafales et d’autres groupes de photos liées"
sidebar_position: 14
---

LibrePhotos peut détecter automatiquement des photos liées et les regrouper. Il y a deux notions distinctes : les **variantes de fichiers** (la même prise de vue dans différents formats) et les **piles** (des prises de vue différentes regroupées).

## Variantes de fichiers {#file-variants}

Les variantes de fichiers représentent le même moment capturé dans différents formats de fichier. Au lieu d’afficher des entrées en double dans votre chronologie, LibrePhotos les traite comme une seule photo à laquelle sont rattachés plusieurs fichiers.

### Paires RAW+JPEG {#rawjpeg-pairs}

Quand vous photographiez en mode RAW+JPEG, votre appareil crée deux fichiers pour chaque prise de vue (par exemple `IMG_001.CR2` et `IMG_001.jpg`). LibrePhotos les regroupe automatiquement pendant l’analyse : vous voyez une seule photo dans votre chronologie, avec un **badge RAW** superposé qui indique qu’une variante RAW est disponible.

Cela se produit dès que les deux fichiers sont dans le même dossier et portent le même nom, comme `IMG_001.CR2` et `IMG_001.jpg`, et il n’y a aucun réglage pour cela : les deux fichiers restent dans votre bibliothèque, sous la forme d’une photo avec une variante RAW. Un RAW situé dans un autre dossier, par exemple sur une seconde carte mémoire, devient une photo à part. Le commutateur **Empiler les paires RAW+JPEG** que la 1.2.1 et les versions antérieures affichaient sur la page Bibliothèque et dans la première configuration ne faisait rien, et a disparu depuis la 1.3.0.

<Since version="1.7.0" /> L’[éditeur de photos](./editing-photos.md#raw-files) travaille sur le fichier principal de la photo : une paire RAW+JPEG est donc modifiée à partir de son JPEG. Un fichier RAW qui est une photo à part entière est modifié à partir de ses données RAW.

### Live Photos {#live-photos}

Les Live Photos (courantes sur les iPhone) se composent d’une image fixe et d’un court clip vidéo. LibrePhotos les détecte et regroupe l’image et la vidéo comme variantes de fichiers d’une seule photo.

<Since version="1.9.0" /> Une vidéo appartient à la photo du même nom dans le même dossier quand c’est un `.mov` ou un `.mp4` de 5 secondes au plus. Si les deux fichiers portent l’identifiant Live Photo d’Apple, il doit aussi être identique. Toute autre vidéo est un élément à part : `IMG_1.MP4`, longue d’une minute, s’affiche à côté de `IMG_1.JPG`. Jusqu’à la 1.8.0, toute vidéo portant le nom d’une photo était cachée dans cette photo et partait à la corbeille avec elle. La première analyse ou le premier envoi après la mise à jour affiche de nouveau ces vidéos.

Vous pouvez envoyer les deux moitiés d’une Live Photo dans n’importe quel ordre. Si la vidéo arrive en premier, c’est un élément à part jusqu’à quelques minutes après l’envoi.

### Comment l’analyse regroupe les variantes {#how-scanning-groups-variants}

LibrePhotos utilise une analyse en deux phases pour regrouper les variantes de fichiers :

1. **Phase 1 : regroupement** : avant le traitement, tous les fichiers image et vidéo sont regroupés par dossier et nom de fichier de base. Par exemple, `IMG_001.jpg` et `IMG_001.CR2` dans le même dossier forment un groupe. <Since version="1.9.0" /> Une vidéo qui ne partage que son nom avec une photo forme un groupe à part. Les fichiers annexes XMP sont mis de côté à cette étape.

2. **Phase 2 : traitement** : chaque groupe est traité d’un bloc, ce qui crée une seule entité Photo à laquelle tous les fichiers sont rattachés comme variantes. Le fichier principal affiché est choisi automatiquement par priorité : JPEG → Vidéo → RAW. Quand tous les groupes d’images sont terminés, les fichiers annexes XMP sont traités et rattachés à la photo à laquelle ils appartiennent.

Les métadonnées sont lues dans le fichier principal et dans les fichiers annexes XMP de chaque variante. Un fichier annexe nommé d’après le fichier RAW (`IMG_001.CR2.xmp`, comme l’écrivent darktable et d’autres éditeurs RAW) compte aussi : une note, des mots-clés, une description ou des régions de visages définis dans l’éditeur RAW parviennent donc à la photo. Quand les deux existent, un fichier annexe nommé d’après le fichier principal (`IMG_001.xmp` ou `IMG_001.jpg.xmp`) l’emporte sur celui du RAW. <Since version="1.4.0" /> Jusqu’à la 1.3.0, seuls les fichiers annexes nommés d’après le fichier principal étaient lus ; une **Réanalyse** depuis la page Bibliothèque prend en compte les autres.

Après chaque analyse, une tâche **Réparer les variantes de fichiers** s’exécute automatiquement. Elle cherche les fichiers RAW devenus une photo à part et les fusionne dans la photo d’image correspondante (même dossier, même nom de base : JPEG, HEIC, PNG ou TIFF), et corrige le fichier principal affiché quand un fichier RAW est encore marqué comme principal. <Since version="1.9.0" /> Elle fait aussi une seule photo d’une Live Photo dont la vidéo est une photo à part, et affiche les vidéos qui étaient cachées dans une photo du même nom. La même chose se produit après un envoi.

<Since version="1.8.0" /> Une photo RAW (<Since version="1.9.0" /> ou la vidéo d’une Live Photo) qui possède quelque chose en propre que la photo d’image n’a pas (un album, une étiquette, une note, <Since version="1.9.0" /> un choix, un rejet ou une étiquette de couleur, une légende que vous avez écrite, une modification, un visage nommé, une pile manuelle, une catégorie que vous avez corrigée) est laissée telle quelle, de même que celle qui est la couverture d’un album, d’un événement ou d’une personne. Retirez cela, ou donnez-le aussi à la photo d’image, et l’analyse suivante fusionne les deux.

### Voir les variantes de fichiers {#viewing-file-variants}

Quand vous regardez une photo qui a des variantes de fichiers :

- Un **badge RAW** apparaît sur la vignette dans la grille de photos
- Dans le panneau latéral de la visionneuse, à côté du nom du fichier (près des dimensions et de la taille du fichier), une photo avec des formats supplémentaires affiche un lien **+N format(s)**. En le développant, on obtient la liste des variantes non principales, chacune avec un badge de format (**JPG**, **RAW**, **VIDEO**, **META** ou **FILE**).
- Quand vous téléchargez des photos depuis la grille, toutes les variantes de fichiers de chaque photo sont incluses automatiquement, dans un fichier ZIP. <Since version="1.8.0" /> Une photo seule qui n’a qu’un fichier arrive sous la forme de ce fichier. Voir [Télécharger des photos](./photo-viewer.md#downloading-photos). <Since version="1.4.0" /> Leurs fichiers annexes XMP aussi, voir [Fichiers annexes dans un téléchargement](./exif-data.md#sidecars-in-a-download).

<Since version="1.8.0" /> Chaque fichier n’est listé qu’une fois. Sur une base de données PostgreSQL, jusqu’à la 1.7.0, deux analyses ou envois qui rencontraient le même fichier annexe ou le même clip animé pouvaient le rattacher deux fois, et la liste l’affichait deux fois. La mise à jour supprime ce qui est en double ; aucune photo, aucun partage ni fichier sur le disque n’est perdu.

## Piles {#stacks}

Les piles regroupent des prises de vue différentes mais liées. Contrairement aux variantes de fichiers (même prise de vue, format différent), les piles contiennent des photos distinctes qui vont logiquement ensemble.

:::note
Une fois les photos empilées, seule la photo de couverture de la pile apparaît dans votre chronologie : les autres photos restent dans votre bibliothèque mais sont repliées derrière la pile. Ouvrez la pile pour y accéder, utilisez **Définir comme couverture** pour changer celle qui est affichée, ou **Dissocier** pour toutes les faire réapparaître.
:::

### Types de piles {#stack-types}

| Type | Description | Détection |
|------|-------------|-----------|
| **Rafale** | Une séquence rapide de photos prises en mode rafale | Automatique (par règles : balises EXIF de rafale/séquence et motifs de noms de fichiers par défaut) |
| **Bracketing** | Séries d’expositions pour le HDR | Réservé : pas créé actuellement ; il n’y a pas de détection de bracketing, et **Créer une pile** crée toujours une pile manuelle |
| **Manuelle** | Toutes les photos que vous voulez regrouper | Manuelle |

### Détection automatique des piles {#automatic-stack-detection}

<Since version="1.9.0" /> Les rafales parmi les nouvelles photos sont empilées d’elles-mêmes après une analyse ou un envoi. LibrePhotos examine les nouvelles photos et celles prises juste avant et juste après, de sorte qu’une rafale qui arrive en plusieurs envois aboutit à une seule pile. Une couverture que vous avez choisie le reste, et les photos d’une pile que vous avez faite vous-même y restent. Les photos archivées sont écartées. Les photos qui étaient dans la bibliothèque avant la mise à jour ne sont empilées que quand vous cliquez sur **Détecter les piles de photos**, ou quand une nouvelle photo appartient à la même rafale. Pour arrêter l’empilement automatique, désactivez toutes les règles dans les paramètres. La règle **Visual Similarity** ne s’exécute qu’avec le bouton.

La détection des rafales exécute une liste de règles enregistrées par utilisateur. Activées par défaut (critères stricts) :

- **EXIF Burst Mode Tag** : indicateurs de rafale / prise de vue continue de l’appareil
- **EXIF Sequence Number** : métadonnées de séquence écrites par l’appareil
- **Filename Burst Pattern** : noms de fichiers qui indiquent « burst » : Google et d’autres appareils Android (`IMG_20151009_143426_BURST1`), Pixel (`00001IMG_00001_BURST20200302155220435`) et Samsung (`20200115_123456_001`, la couverture `..._COVER`). Les images portant le même nom de rafale dans un dossier forment une pile

Les deux règles EXIF construisent une rafale à partir d’images consécutives du même appareil (modèle, et numéro de série quand la photo en a un ; une image analysée avant que LibrePhotos ne lise les numéros de série n’en a pas et rejoint quand même les autres images de son modèle quand elles viennent toutes d’un seul boîtier) prises à 2 secondes d’écart au plus, d’après l’heure de prise de vue à la fraction de seconde (`SubSecTimeOriginal`). Une rafale qui passe une limite de seconde reste une seule pile, deux appareils qui photographient au même moment obtiennent chacun une pile, et un numéro de séquence qui repart de zéro commence une nouvelle rafale. Une image dont le numéro de séquence indique « prise unique » (0) n’est pas une image de rafale. Les images sont ordonnées par heure de prise de vue, et la couverture de la pile est l’image du milieu.

<Since version="1.4.0" /> Jusqu’à la 1.3.0, ces règles regroupaient les images par seconde entière, et une photo Canon prise en prise de vue continue faisait échouer **Détecter les piles**. Relancez **Détecter les piles** pour regrouper de nouveau les rafales existantes.

Le compteur de fichiers d’un appareil (`IMG_0001`, `DSC_0815`) ou une copie de téléchargement (`photo (1)`) ne fait pas une rafale par défaut : chaque appareil numérote ses fichiers. Une règle de nom de fichier réglée sur un motif de compteur (`sequence_suffix`, `bracketed_sequence`, `iphone_burst`) ou sur un motif personnalisé les reconnaît quand même, mais leurs images doivent alors aussi venir du même appareil, compter de un en un et se suivre dans l’intervalle de la règle (2 secondes par défaut).

<Since version="1.4.0" /> Jusqu’à la 1.3.0, la règle de nom de fichier par défaut prenait tous les fichiers `IMG_xxxx` d’un dossier pour une seule rafale. Relancez **Détecter les piles** pour regrouper de nouveau les rafales existantes.

Disponibles mais **désactivées par défaut** (critères souples : ils estiment, et peuvent regrouper des photos sans rapport) :

- **Timestamp Proximity** : photos prises à un intervalle configurable l’une de l’autre (2 secondes par défaut, mesuré à la fraction de seconde) avec le même appareil
- **Visual Similarity** : comparaison par empreinte perceptuelle de photos consécutives

Ouvrez **Paramètres** et ouvrez **Avancé** sous **Photos**, puis utilisez **Photos prises en rafale** pour activer, désactiver, réordonner, ajouter ou supprimer ces règles (y compris des préréglages supplémentaires comme une règle d’horodatage plus souple de 5 secondes ou un motif de nom de fichier personnalisé). Les changements s’appliquent la prochaine fois que vous lancez **Détecter les piles**.

Vous pouvez aussi lancer la détection des piles depuis la page **Organisation → Piles de photos** en cliquant sur **« Détecter les piles de photos »** et en choisissant les types à détecter. Cela reconstruit toutes les piles de rafales de votre bibliothèque, y compris celles que vous avez dissociées.

### La page Organisation {#the-organizing-page}

La page **Organisation** est votre point central pour gérer les piles et les doublons. Ouvrez-la depuis la liste déroulante du titre de la page **Photos**, sous **Organisation** (**Doublons** ou **Piles**). Elle a deux onglets, **Doublons de photos** et **Piles de photos** :

#### Onglet Piles {#stacks-tab}

- Parcourez toutes les piles détectées
- Filtrez par type de pile : la liste déroulante propose **Tous les types** plus chaque type dont vous avez réellement des piles
- Cliquez sur une pile pour ouvrir la **fenêtre de la pile**, qui montre toutes les photos du groupe avec leurs détails (résolution, taille de fichier, appareil, date)
- **Définir comme couverture** : choisissez quelle photo représente la pile dans la chronologie
- **Dissocier les photos** : supprimez le regroupement. Une confirmation est demandée : les photos restent dans votre bibliothèque, une pile de rafale ne revient que quand vous cliquez sur **Détecter les piles de photos** (jusqu’à la 1.8.0, c’était la seule détection), mais une pile manuelle doit être reconstruite à la main
- **Afficher en taille réelle** : parcourez les photos de la pile dans la visionneuse complète

#### Créer des piles manuelles {#creating-manual-stacks}

1. Sélectionnez plusieurs photos depuis n’importe quelle vue
2. Ouvrez le menu des actions de sélection (menu à trois points)
3. Cliquez sur **« Créer une pile »**
4. Les photos sélectionnées sont regroupées en une pile manuelle, et seule la photo de couverture reste visible dans votre chronologie

#### Gérer les piles {#managing-stacks}

Depuis le menu des actions de sélection, vous pouvez aussi :

- **Fusionner les piles** : combinez plusieurs piles en une seule
- **Dissocier les piles** : retirez les photos sélectionnées de toutes les piles manuelles auxquelles elles appartiennent (une pile est supprimée automatiquement s’il reste moins de 2 photos)

<Since version="1.8.0" /> Les modifications d’une même pile depuis deux onglets ou appareils au même moment s’exécutent l’une après l’autre. Jusqu’à la 1.7.0, une photo ajoutée pendant que la pile était fusionnée ou supprimée pouvait ne se retrouver dans aucune pile. Une pile faite de photos qui sont dans plusieurs piles manuelles réunit ces piles ; jusqu’à la 1.7.0, certaines de ses photos se retrouvaient ensuite dans deux piles.

### Les piles dans la visionneuse {#stacks-in-the-lightbox}

Quand vous regardez une photo qui appartient à une pile :

- La section **Piles** du panneau latéral montre des aperçus des autres photos de la pile
- Cliquez sur une vignette pour passer à cette photo
- Cliquez sur **« Voir toute la pile »** pour ouvrir la fenêtre de la pile
- Si une photo est dans plusieurs piles, elles sont présentées dans un accordéon groupé par type
