---
title: "Retoucher des photos"
description: "Recadrez, redressez et ajustez vos photos dans l’éditeur intégré, en mode simple ou avancé. Vos fichiers d’origine ne sont jamais modifiés."
sidebar_position: 2.5
---

<Since version="1.7.0" /> LibrePhotos a un éditeur de photos. Recadrez et redressez une photo, choisissez un filtre, ou
travaillez la lumière et les couleurs avec les réglages que vous connaissez des éditeurs de photos de bureau. L’éditeur a deux
modes : **Simple**, avec quelques curseurs faciles à comprendre, et **Avancé**, avec tous les réglages.

## Comment fonctionne la retouche {#how-editing-works}

Retoucher ne modifie jamais votre fichier photo. Une retouche est une liste de réglages que LibrePhotos conserve avec
la photo. Quand vous enregistrez, le serveur fabrique une copie retouchée de l’image à partir de votre original et
de ces réglages, et l’application affiche cette copie partout : dans les grilles, dans la visionneuse de photos, dans
les téléchargements et pour les personnes avec qui vous partagez la photo.

Comme l’original reste intact, vous pouvez rouvrir l’éditeur à tout moment pour changer une retouche,
revenir en arrière dans son historique, ou la supprimer avec **Revenir à l’original…**. Les copies retouchées sont
stockées dans le [dossier `/edits`](./internal-files.md#edits) des fichiers propres à LibrePhotos, à côté des
miniatures, et non dans vos dossiers de photos.

## Les photos que vous pouvez retoucher {#which-photos-you-can-edit}

- **Vos propres photos.** Les photos que quelqu’un partage avec vous, et les photos d’un lien public, n’ont pas de bouton
  de retouche.
- **Les images fixes :** JPEG, PNG, HEIC, WebP et les autres formats d’image que LibrePhotos affiche, ainsi que les fichiers
  RAW (voir [Fichiers RAW](#raw-files)).
- **Pas les vidéos.** <Since version="1.10.0" /> Les vidéos ont leur propre [éditeur de découpe](./editing-videos.md).

L’éditeur s’exécute dans votre navigateur et a besoin de WebGL 2, que tous les navigateurs actuels proposent. Dans un navigateur
qui ne le propose pas, le bouton de retouche reste visible mais ne fait rien, et son infobulle indique *Ce navigateur ne peut pas exécuter l’éditeur : il faut WebGL 2*. Activer l’accélération matérielle dans les paramètres du navigateur
aide souvent.

## Ouvrir l’éditeur {#opening-the-editor}

Ouvrez une photo dans la [visionneuse de photos](./photo-viewer.md) et cliquez sur le bouton de retouche
dans la barre d’outils, à côté de **Partager le lien** (infobulle *Modifier (E)*), ou appuyez sur `e`. Sur un téléphone, le
bouton se trouve dans la barre en bas de l’écran. Sur la [page](./photo-details.md#photo-page) d’une photo,
le bouton **Modifier** sous le titre ouvre aussi l’éditeur. Quand vous fermez l’éditeur, le focus revient
sur le bouton de retouche.

Sur une photo déjà retouchée, le bouton est mis en évidence et son infobulle indique *Modifier (E). Cette
photo est modifiée*. Les grilles n’affichent aucun badge pour les photos retouchées : elles montrent l’image retouchée.

L’éditeur occupe toute la fenêtre. La barre du haut contient la flèche de retour (*Fermer (Échap)*), le nom du
fichier, le commutateur **Simple** | **Avancé**, annuler et rétablir, les boutons de comparaison, *Réinitialiser toutes les modifications*,
le menu **⋮** (*Plus d’actions*) et **Enregistrer**. Les réglages sont à droite, ou sous la photo sur un
téléphone, où le commutateur de mode se trouve au-dessus et où les réglages peuvent être masqués pour voir une plus grande partie de la
photo. L’éditeur se souvient du dernier mode utilisé dans ce navigateur. Les deux modes agissent sur la même
retouche : vous pouvez donc passer de l’un à l’autre à tout moment sans rien perdre.

Pour regarder de plus près, faites défiler ou pincez pour zoomer, faites glisser pour vous déplacer, et double-cliquez pour passer entre
la photo entière et 100 %. Le coin de la photo indique le zoom, avec **Ajuster** et **100 %**.

## Le mode Simple {#simple-mode}

Le mode Simple a trois onglets :

| Onglet | Ce que vous y trouvez |
| --- | --- |
| **Ajuster** | **Auto**, puis **Luminosité**, **Contraste**, **Hautes lumières**, **Ombres**, **Saturation**, **Chaleur**, **Nuance**, **Netteté** et **Vignetage**. **Réinitialiser les réglages** les remet tous à zéro. |
| **Filtres** | Un petit aperçu de la photo avec chaque rendu : **Original**, **Éclatant**, **Chaud**, **Froid**, **Délavé**, **Mat**, **Percutant**, **Doré**, **Cinéma**, **Mono**, **Mono contrasté**, **Sépia** et **Pellicule**. **Intensité** rend le rendu choisi plus faible ou plus fort. |
| **Recadrer et pivoter** | Le cadre de recadrage, **Format**, **Redresser**, et **Pivoter et retourner**. **Réinitialiser le recadrage et la rotation** les annule. |

**Auto** règle la lumière de la photo d’après son histogramme, comme point de départ que vous pouvez modifier. Il
lit la photo telle que vous l’avez cadrée, il n’est donc pas disponible tant que l’outil de recadrage est ouvert.
**Luminosité** couvre environ deux valeurs d’exposition dans chaque sens ; un réglage plus clair ou plus sombre fait dans le mode
avancé avec **Exposition** s’affiche tel quel, et le curseur repart de là.
Choisir un filtre remplace le filtre choisi auparavant au lieu de s’y ajouter, et **Original**
le retire. Un filtre ne modifie jamais le recadrage.

Dans **Recadrer et pivoter**, faites glisser le cadre, ou l’un de ses bords ou coins, sur la photo. Quand le cadre
est sélectionné, les touches fléchées le déplacent, et `Shift` + une touche fléchée le déplace plus loin. **Format**
verrouille le cadre sur **Libre** (aucun verrou), **Original** (la forme propre de la photo), 1:1, 5:4, 7:5, 3:2,
4:3, 16:9 ou 16:10 ; *Inverser l’orientation* fait passer un format du paysage au portrait et inversement. **Redresser**
fait tourner la photo de 45° au plus dans chaque sens pour mettre un horizon à niveau, et le recadrage se réduit pour qu’aucun coin vide
n’apparaisse. Les boutons à côté de **Pivoter et retourner** sont *Pivoter vers la gauche*, *Pivoter vers la droite*, *Retourner
horizontalement* et *Retourner verticalement*. Quittez l’onglet (ou appuyez sur `Escape`) pour revoir la photo recadrée.

Chaque curseur affiche sa valeur dans un champ où vous pouvez taper. Double-cliquez sur un curseur ou sur son nom pour le
remettre à sa valeur de départ.

## Le mode Avancé {#advanced-mode}

Le mode Avancé affiche l’histogramme en haut et les réglages dans des sections que vous pouvez déplier et
replier. Une section que vous avez modifiée a un bouton de réinitialisation (*Réinitialiser* et le nom de la section) qui remet uniquement
cette section à zéro.

| Section | À quoi elle sert |
| --- | --- |
| Histogramme | Comment la luminosité de la photo retouchée est répartie, en rouge, vert, bleu et au total. Un repère dans le coin supérieur gauche ou droit s’allume quand les ombres ou les hautes lumières sont écrêtées jusqu’au noir ou au blanc purs. |
| **Préréglages** | Les mêmes rendus que dans l’onglet **Filtres**, sous forme de liste, avec **Intensité**. |
| **Lumière** | **Auto**, **Exposition**, **Contraste**, **Hautes lumières**, **Ombres**, **Blancs** et **Noirs** : la luminosité de toute la photo et de ses parties claires et sombres. |
| **Courbe des tonalités** | Une courbe pour tous les canaux ensemble (**Toutes**) ou pour **Rouge**, **Vert** ou **Bleu** seul. Cliquez sur la courbe pour ajouter un point et faites-le glisser ; double-cliquez sur un point ou faites-le glisser hors de la courbe pour le retirer. |
| **Couleur** | **Couleur** ou **Noir et blanc** en haut, puis la balance des blancs (**Température**, **Nuance**), **Vibrance** et **Saturation**. La vibrance renforce davantage les couleurs faibles que les fortes et ménage les tons de peau. |
| **Mélangeur de couleurs** | Une plage de couleurs à la fois (rouge, orange, jaune, vert, turquoise, bleu, violet, magenta), avec sa **Teinte**, sa **Saturation** et sa **Luminance**. Un point sur une plage indique qu’elle contient une modification. Affiché pour les photos en couleur. |
| **Mélange N&B** | Dans quelle mesure chaque plage de couleurs devient claire ou sombre en gris. Affiché à la place du mélangeur de couleurs quand vous avez choisi **Noir et blanc**. |
| **Étalonnage des couleurs** | Quatre roues chromatiques, **Ombres**, **Tons moyens**, **Hautes lumières** et **Global**, chacune avec sa **Luminance**, pour teinter les parties sombres, moyennes et claires de la photo. **Fusion** règle de combien les trois plages se chevauchent et **Équilibre** déplace la séparation entre elles. |
| **Effets** | **Texture** et **Clarté** font ressortir les détails fins et le contraste des tailles moyennes, **Correction du voile** perce la brume (ou en ajoute). **Vignetage** assombrit ou éclaircit les coins, façonné par **Point médian**, **Contour progressif** et **Arrondi**. **Grain** ajoute du grain argentique, avec **Taille du grain** et **Rugosité**. |
| **Détail** | **Accentuation** avec son **Rayon**, et **Réduction du bruit** et **Bruit chromatique** pour les photos prises en faible lumière. |
| **Recadrer et pivoter** | Le même outil de recadrage que dans le mode simple. Ouvrir la section affiche la photo entière avec le cadre de recadrage. |
| **Historique** | Chaque étape de la retouche (voir plus bas). |

### Copier une retouche sur d’autres photos {#copying-an-edit-to-other-photos}

**Copier les réglages** et **Coller les réglages** dans le menu **⋮** (*Plus d’actions*) de l’éditeur, ou
`Ctrl` + `Shift` + `c` et `Ctrl` + `Shift` + `v`, reportent le rendu d’une photo sur une autre :
tout sauf le recadrage, la rotation, l’angle de redressement et les retournements, qui appartiennent à la
photo pour laquelle ils ont été faits. Ouvrez la photo suivante dans l’éditeur et collez. Les réglages copiés sont conservés
dans ce navigateur uniquement.

## Historique, annuler et rétablir {#history-undo-and-redo}

Chaque changement est une étape : déplacer un curseur, choisir un filtre, un recadrage, **Auto**, un collage ou une réinitialisation.
Annuler et rétablir dans la barre du haut, ou `Ctrl` + `z` et `Ctrl` + `Shift` + `z`, reculent et avancent d’une
étape. La section **Historique** du mode avancé liste chaque étape, la plus récente en haut et **Original**
en bas ; cliquez sur l’une d’elles pour y revenir. Les étapes qui la suivent restent listées, atténuées, jusqu’à ce que vous fassiez un
nouveau changement.

L’historique est enregistré avec la retouche, dans la limite des 200 dernières étapes. Quand vous rouvrez l’éditeur, sur
cet appareil ou sur un autre, l’historique est toujours là et vous pouvez revenir à n’importe quelle étape.

## Comparer l’avant et l’après {#comparing-before-and-after}

- **Maintenir pour comparer** : maintenez enfoncé le bouton de comparaison de la barre du haut (infobulle *Maintenez pour voir la photo
  avant ses réglages, avec son recadrage et sa rotation (\)*), ou la touche `\`, pour voir la photo sans
  ses réglages. Le recadrage et la rotation sont conservés, vous comparez donc le même cadrage.
- **Avant et après côte à côte** : le bouton à côté, ou `y`, partage la photo en
  **Avant** à gauche et **Après** à droite. Faites glisser le séparateur, ou déplacez-le avec les touches
  fléchées. La vue partagée n’est pas disponible pendant le recadrage.

## Enregistrer {#saving}

Rien ne change sur la photo tant que vous n’avez pas cliqué sur **Enregistrer**. Pendant que le serveur enregistre, l’éditeur indique
*Enregistrement de la modification…* et n’accepte plus aucune action, ce qui est enregistré est donc ce que vous voyez. Quand le serveur a
répondu, l’éditeur se ferme, indique *Modification enregistrée*, et vous revenez à la visionneuse de photos :

- Les miniatures et la visionneuse de photos affichent tout de suite la retouche.
- Le serveur fabrique l’image retouchée en pleine taille en arrière-plan, ce qui peut prendre quelques secondes
  pour une grande photo ou un fichier RAW. Tant qu’elle n’est pas prête, le zoom affiche la version à la taille de l’écran,
  avec l’étiquette *La photo modifiée est encore en préparation en taille réelle*.

Si l’enregistrement échoue, l’éditeur en donne la raison et reste ouvert avec vos modifications, pour que vous puissiez réessayer.

<Since version="1.8.0" /> Si la retouche de la photo a été enregistrée ailleurs après l’ouverture de l’éditeur
(dans un autre onglet, un autre navigateur, ou en faisant pivoter la photo), l’enregistrement s’arrête et demande *Remplacer la modification
enregistrée ailleurs ?* : **Remplacer par la mienne** enregistre votre retouche par-dessus, et **Continuer à modifier** laisse les deux telles
quelles, pour que vous puissiez fermer l’éditeur sans enregistrer et le rouvrir afin de voir l’autre retouche. Si
vous cliquez de nouveau sur **Enregistrer**, il pose de nouveau la question. Jusqu’à
la version 1.7.0, l’enregistrement le plus récent remplaçait l’autre retouche et son historique sans demander.

Si vous fermez l’éditeur (ou appuyez sur `Escape`, revenez en arrière ou suivez un lien) avec des modifications non
enregistrées, il demande *Enregistrer vos modifications ?* : **Abandonner** les supprime, **Continuer à modifier** reste dans l’éditeur et
**Enregistrer** les enregistre.

*Réinitialiser toutes les modifications* dans la barre du haut (dans le menu **⋮** sur un téléphone) remet tous les réglages à zéro en une seule étape.
Comme toute étape, vous pouvez l’annuler, et elle n’est conservée que si vous enregistrez.

### Revenir à l’original {#reverting-to-the-original}

**Revenir à l’original…** dans le menu **⋮** de l’éditeur supprime définitivement la retouche : ses réglages, son historique
et les copies retouchées. LibrePhotos demande d’abord confirmation (*Revenir à l’original ?*) ; pendant le retour, l’éditeur indique *Retour à
l’original…*, puis la photo affiche de nouveau son original partout. L’option apparaît dès qu’une photo a une retouche enregistrée.

Faire pivoter une photo retouchée avec les commandes de rotation de la visionneuse de photos fait tourner sa retouche, recadrage compris,
et ajoute la rotation à son historique.

## Téléchargements et partage {#downloads-and-sharing}

Sur une photo que vous avez retouchée, le menu **⋮** (*Plus d’actions*) de la visionneuse de photos et le bouton **Télécharger** de la
[page](./photo-details.md#photo-page) de la photo proposent deux téléchargements :

- **Télécharger la version modifiée** : l’image retouchée en pleine taille, sous forme de JPEG portant le nom de l’original avec
  `-edited` ajouté. Il est disponible dès que le serveur l’a fabriquée.
- **Télécharger l’original** : votre fichier d’origine intact.

**Télécharger** depuis une sélection dans une grille donne les fichiers d’origine, comme décrit dans
[Télécharger des photos](./photo-viewer.md#downloading-photos).

Tous les autres ne reçoivent jamais que l’image retouchée : les utilisateurs avec qui vous partagez la photo ou un album, les membres
d’un album, les personnes avec qui vous [partagez votre bibliothèque](./sharing.md#sharing-your-whole-library) et les
visiteurs d’un lien public. C’est vrai même si vous leur permettez de télécharger les fichiers d’origine, et
tant que l’image en pleine taille est encore en cours de fabrication, ils reçoivent la version plus petite. L’image retouchée
ne contient aucune métadonnée du fichier d’origine, comme la position GPS.

## Fichiers RAW {#raw-files}

:::note
Un fichier RAW est développé par le serveur à partir des données RAW, avec un rendu de départ neutre. Pendant que l’éditeur
s’ouvre, il affiche la photo comme la visionneuse ; l’image modifiable suit en une seconde
ou deux. Elle peut être
différente du JPEG que fait votre appareil photo, qui a les couleurs et le contraste propres au fabricant.
Il n’y a pas encore de corrections d’objectif ni de profils d’appareil photo. Les données RAW contiennent plus de détails dans les
hautes lumières qu’un JPEG, donc **Hautes lumières** et **Exposition** peuvent faire revenir des zones claires qui semblent
blanches au départ.

Quand une photo a un RAW et un JPEG de la même prise de vue ([une paire RAW+JPEG](./stacks-and-file-variants.md#rawjpeg-pairs)),
l’éditeur travaille sur le JPEG, le fichier principal de la photo. Un fichier RAW seul est retouché à partir de ses données
RAW.
:::

## Visages et texte reconnu {#faces-and-recognised-text}

Les cadres de [visages](./face-recognition.md) suivent un recadrage, une rotation ou un retournement : ils restent sur les visages, et un
visage écarté par le recadrage garde son nom et revient quand vous élargissez de nouveau le recadrage. Revenir à l’original remet les
cadres où ils étaient.

Sur une photo dont vous avez changé le recadrage ou la rotation, **Sélectionner le texte de la photo** n’est pas proposé, mais le texte
trouvé dans la photo reste consultable par la recherche.

## Quand le fichier de la photo change {#when-the-photo-file-changes}

Quand une analyse constate que le fichier d’une photo retouchée a été remplacé sur le disque :

- **Seules ses métadonnées ont changé** (par exemple une date écrite dans le fichier) : la retouche reste telle quelle.
- **La même image, enregistrée de nouveau** (par exemple après une petite retouche dans un autre programme) : la
  retouche est appliquée au nouveau fichier.
- **Une image différente** : la retouche est supprimée, car un recadrage fait pour une image ne convient pas à
  une autre.

## Limites {#limits}

- Pas de réglages locaux : ni pinceaux, ni masques, ni correction des défauts, ni suppression des yeux rouges. Chaque réglage agit sur
  toute la photo.
- Les vidéos ne peuvent pas être retouchées.
- L’[application mobile](./mobile/index.md) affiche les photos retouchées, mais n’a pas encore d’éditeur.
- <Since version="1.9.0" /> L’[application de bureau](./desktop/photo-editor.md) a le même éditeur pour les fichiers de votre ordinateur. Ses retouches y restent.
- Pendant que vous retouchez, l’aperçu est une version plus petite de la photo (jusqu’à 2560 pixels sur le grand côté).
  La photo enregistrée est fabriquée en pleine taille, si bien que les détails très fins, comme l’effet de l’accentuation ou de
  la réduction du bruit, peuvent paraître légèrement différents.
- L’éditeur a besoin de WebGL 2 dans le navigateur (voir [Les photos que vous pouvez retoucher](#which-photos-you-can-edit)).

## Raccourcis clavier {#keyboard-shortcuts}

| Touche | Action |
| --- | --- |
| `e` | Ouvrir l’éditeur (dans la visionneuse de photos) |
| `Ctrl` + `z` (`⌘` + `z` sur macOS) | Annuler |
| `Ctrl` + `Shift` + `z` ou `Ctrl` + `y` | Rétablir |
| `\` (maintenue) | Afficher la photo sans ses réglages |
| `y` | Avant et après côte à côte |
| `Ctrl` + `Shift` + `c` | Copier les réglages |
| `Ctrl` + `Shift` + `v` | Coller les réglages |
| Touches fléchées | Déplacer le cadre de recadrage ou le séparateur de la vue partagée ; `Shift` déplace plus loin |
| `Escape` | Quitter l’outil de recadrage, ou fermer l’éditeur |

Les touches ne font rien pendant que vous tapez dans un champ de valeur.

Pour savoir comment l’éditeur fonctionne en interne, consultez la page pour les développeurs [Chaîne de retouche des photos](../development/photo-editing.md).
