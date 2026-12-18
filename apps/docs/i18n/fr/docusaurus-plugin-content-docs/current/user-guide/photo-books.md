---
title: "Livres photo"
description: "Mettez vos photos en page dans un livre, ajoutez du texte et téléchargez un PDF à imprimer chez vous ou à envoyer à un imprimeur."
sidebar_position: 2.7
---

<Since version="1.10.0" /> Un livre photo place vos photos sur des pages, avec des légendes et des
titres, au format d’un vrai livre. LibrePhotos remplit une première version pour vous à partir d’un
album ou d’une sélection ; vous changez ensuite ce que vous voulez dans l’éditeur et téléchargez un
PDF. Vos photos ne sont jamais modifiées : un livre ne fait que les désigner.

## Faire un livre photo {#make-a-photo-book}

Il y a trois façons de commencer :

- **Depuis un album** : ouvrez un de vos albums, cliquez sur **⋮** à droite de son en-tête et
  choisissez **Faire un livre photo**.
- **Depuis une sélection** : sélectionnez des photos dans une grille de vos propres photos, cliquez
  sur **+** dans la barre de sélection et choisissez **Nouveau livre photo**.
- **Depuis la page Livres photo** : sur la page **Albums**, ouvrez **Livres photo** et cliquez sur
  **Nouveau livre photo**. Choisissez un de vos albums, ou **Livre vide** pour commencer avec la
  seule couverture.

La fenêtre **Nouveau livre photo** demande alors :

| Choix | Effet |
| --- | --- |
| **Format** | la taille des pages du livre (voir [Formats](#sizes)) ; vous pouvez la changer plus tard |
| **Photos par page** | **Aéré** (une ou deux), **Équilibré** (deux ou trois) ou **Dense** (quatre à six) |
| **Titre** | le nom de l’album, ou les dates des photos ; il figure sur la couverture |
| **Légendes à partir des dates et des lieux** | écrit sous chaque photo sa date et, s’il est connu, son lieu |

La ligne du bas indique combien de pages le livre aura avec ces choix. Cliquez sur **Créer** :
LibrePhotos range les photos par date, fait une couverture avec une des premières photos, laisse de
temps en temps une photo occuper toute une page et finit sur les dernières photos, jamais sur une page
vide ; sous une photo seule en dernière page figurent les années. Le livre s’ouvre dans l’éditeur.

Seules vos propres photos entrent dans un livre, et aucune vidéo. Si une sélection n’en contient
aucune, l’entrée grisée du menu dit pourquoi. Une sélection faite avec **Tout sélectionner** ne
convient pas ici : choisissez les photos une par une, jusqu’à 500 à la fois.

## Formats {#sizes}

| Format | Page |
| --- | --- |
| Carré | 21 x 21 cm |
| Carré | 30 x 30 cm |
| A4 paysage | 29,7 x 21 cm |
| A4 portrait | 21 x 29,7 cm |
| US Letter paysage | 11 x 8,5 in |

Vérifiez d’abord les formats que propose votre imprimeur ; changer de format plus tard met chaque
page à l’échelle du nouveau.

## La page Livres photo {#the-photo-books-page}

**Albums** affiche une carte **Livres photo** à côté de **Films**. Sa page montre chaque livre avec
sa couverture, son nombre de pages et son format. Cliquez sur un livre pour l’ouvrir. Le **⋮** d’un
livre le renomme, le duplique ou le supprime ; supprimer un livre laisse vos photos à leur place.

## L’éditeur {#the-editor}

L’éditeur occupe toute la fenêtre et il est sombre, comme les éditeurs de photos et de vidéos. Les
deux pages en cours (une double page) sont au milieu, la bande des pages en bas, et les panneaux
s’ouvrent depuis la barre de gauche : **Mises en page**, **Photos**, **Texte**, **Fond**, **Pages**
et, tout en bas, **Livre**. Un nouveau clic sur l’icône du panneau ouvert le ferme et laisse plus de
place aux pages.

### Déplacer et redimensionner {#moving-and-resizing}

- Cliquez sur une photo ou un texte pour le sélectionner ; avec `Shift`, vous en sélectionnez
  plusieurs. Un clic à côté des pages ne sélectionne plus rien.
- Faites glisser pour déplacer. Faites glisser un coin ou un bord pour redimensionner. Des lignes
  apparaissent quand un bord ou un centre s’aligne sur la page, sa marge, le pli ou un autre
  élément, et l’élément s’y accroche.
- Les flèches déplacent la sélection de 1 mm, avec `Shift` de 10 mm.
- Une photo peut passer par-dessus le pli sur la page d’en face.

La barre d’outils au-dessus des pages change avec la sélection. Son menu **...** contient le reste,
par exemple avancer un élément ou le reculer.

### Une photo dans son cadre {#a-photo-in-its-frame}

Double-cliquez sur une photo, ou cliquez sur **Recadrer**, pour déplacer la photo dans son cadre :
faites-la glisser et zoomez avec la molette ou le curseur sous le cadre. La partie de la photo hors
du cadre apparaît assombrie. `Enter`, `Escape` ou un clic à côté y met fin.

**Ajuster** montre la photo entière dans le cadre ; **Remplir** couvre le cadre et coupe le reste.
**Remplacer** prend une autre photo dans le panneau Photos, et **Échanger** échange la place avec
la prochaine photo sur laquelle vous cliquez.

Pour ajouter des photos, faites-les glisser du panneau **Photos** sur la page : sur un cadre pour
remplacer sa photo, ou sur un espace libre pour en ajouter une. Le panneau montre les photos de
l’album d’où vient le livre, ou toute votre photothèque, avec une coche sur celles déjà dans le
livre.

### Texte et légendes {#text-and-captions}

Le panneau **Texte** ajoute à la page un titre, un sous-titre ou du texte courant. Double-cliquez
sur un texte pour écrire dedans. La barre d’outils change la police (Sans, Serif ou Manuscrite), la
taille, la couleur, le gras, l’italique et l’alignement. Un texte que vous videz est supprimé.

**Légende** sur une photo sélectionnée écrit dessous sa date, son lieu ou sa description, d’après
ce que LibrePhotos sait de la photo.

### Mises en page et Mélanger {#layouts-and-shuffle}

Le panneau **Mises en page** montre les mises en page pour une à six photos. Cliquez sur l’une pour
l’appliquer à la page. **Mélanger** essaie la mise en page suivante pour le même nombre de photos,
et **- 3 photos +** ajoute un cadre vide ou retire le dernier. Dans **Livre**, **Remettre en page
toutes les pages** donne à chaque page qui a encore une mise en page simple la meilleure pour ses
photos, et **Remplir avec les photos inutilisées** ajoute des pages avec les photos qui ne sont pas
encore dans le livre.

### Pages {#pages}

Le panneau **Pages** et la bande des pages montrent chaque double page. Un clic y mène ; un glisser
la déplace. Leurs menus ajoutent des pages, dupliquent une double page ou la suppriment. La première
page est la couverture et reste seule, comme la dernière page quand le nombre de pages est pair.
**Fond** colore cette page ou toutes les pages.

### Annuler et enregistrer {#undo-and-saving}

Annuler et rétablir sont dans la barre du haut (`Ctrl+Z`, `Ctrl+Shift+Z`). Le livre s’enregistre
seul peu après chaque changement ; la barre du haut affiche alors **Enregistré**. Si le même livre a
été modifié dans une autre fenêtre, l’éditeur demande s’il faut garder cette version ou charger
l’autre.

La page [Raccourcis clavier](./keyboard-shortcuts.md) liste les touches de l’éditeur.

## Télécharger le PDF {#download-the-pdf}

Cliquez sur **Télécharger le PDF** dans la barre du haut, faites vos choix et cliquez sur
**Télécharger** :

| Choix | Signification |
| --- | --- |
| **Écran - 150 dpi** | un fichier plus petit, à regarder ou à envoyer |
| **Impression - 300 dpi** | pleine qualité, pour imprimer |
| **Tout** ou **Cette double page** | le livre entier, ou les deux pages à l’écran |
| **Fond perdu 3 mm** | chaque page est plus grande de 3 mm de chaque côté ; les photos qui touchent le bord s’y prolongent |
| **Traits de coupe** | de petits traits dans les coins qui montrent où couper (seulement avec le fond perdu) |

Le PDF est fabriqué dans votre navigateur, page après page, et enregistré sous le titre du livre.
Vous pouvez continuer à travailler pendant ce temps, ou annuler.

Le **fond perdu** est le papier en plus que l’imprimeur coupe. Le papier n’est jamais coupé
exactement sur la ligne : une photo qui doit toucher le bord doit donc le dépasser un peu, sinon un
mince filet blanc peut apparaître. Les **traits de coupe** montrent à l’imprimeur où finit la vraie
page.

### Trop petite pour l’impression {#too-small-for-print}

Une photo imprimée plus grande que ses pixels ne le permettent paraît floue. Quand une photo a moins
de 150 points par pouce à la taille de son cadre, l’éditeur la marque d’un badge orange avec le
nombre, par exemple **108 dpi**, et le téléchargement indique combien de photos sont trop petites ;
**Afficher** vous mène à chacune. Pour corriger, réduisez le cadre ou prenez une photo qui a plus de
pixels.

## Ce que demande souvent un imprimeur {#what-a-print-shop-wants}

- Le PDF en **Impression - 300 dpi**, avec le **fond perdu**. La plupart des imprimeurs veulent
  3 mm ; vérifiez auprès du vôtre.
- Les traits de coupe seulement s’il les demande.
- Le même format de page que le livre que vous commandez.
- Un nombre pair de pages, souvent un multiple de 4, et un minimum comme 20 ou 24 pages. Ajoutez ou
  retirez des pages avant de télécharger.
- Certains imprimeurs veulent la couverture dans un fichier à part : téléchargez la couverture avec
  **Cette double page** quand elle est à l’écran, et les pages intérieures à partir de la double
  page suivante.

## Limites {#limits}

- Un livre a au plus 200 pages, avec jusqu’à 40 photos et textes par page. Un livre fait avec
  beaucoup de photos s’arrête à 200 pages, et la fenêtre indique combien de photos ont été laissées
  de côté.
- Seulement vos propres photos, et aucune vidéo. Une photo que vous supprimez plus tard laisse un
  cadre vide avec une image d’attente.
- Le texte du PDF fait partie de l’image : il s’imprime exactement comme vous le voyez, dans toutes
  les écritures, mais vous ne pouvez ni le sélectionner ni le rechercher dans le PDF.
- Les livres se font et s’impriment dans l’application web ; l’application mobile ne les affiche
  pas.
