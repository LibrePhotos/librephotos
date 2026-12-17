---
title: "Visionneuse de photos"
description: "Regarder une photo ou une vidéo en pleine taille : la barre d’outils, le zoom, la rotation, le téléchargement, le diaporama, les photos à 360° et la lecture des vidéos."
---

Quand vous cliquez sur une photo dans LibrePhotos, elle s’ouvre dans la visionneuse de photos (aussi appelée lightbox). Elle affiche votre photo en plein écran, avec des commandes de navigation et un [panneau de détails](photo-details.md). Toutes les touches se trouvent dans les [Raccourcis clavier](keyboard-shortcuts.md). La photo repose sur un fond noir uni en mode clair comme en mode sombre, pour que rien de la page derrière ne change l’aspect de ses couleurs et de son exposition.

## Navigation {#navigation}

- **Les touches fléchées** ou **le balayage** pour passer d’une photo à l’autre
- **La barre de miniatures**, en bas, montre les photos proches pour naviguer vite
- **Le bouton Fermer** (X) ou la touche **Échap** pour revenir à la galerie

<Since version="1.7.0" /> Gestes tactiles et de souris dans la visionneuse :

- **Balayer** sur le côté : la photo suivante ou précédente suit votre doigt et glisse en place. Un geste court et rapide suffit ; un geste court et lent revient en arrière. Sur la première ou la dernière photo, la photo ne cède qu’un peu.
- **Pincer** zoome autour du point situé entre vos doigts.
- **Toucher deux fois** ou **double-cliquer** zoome à 2× autour de ce point, et revient en arrière.
- **La molette de la souris** ou un pincement sur le pavé tactile zoome autour du pointeur.
- Pendant le zoom, **faites glisser** pour vous déplacer dans la photo. Elle s’arrête à ses bords.

## Lier vers une photo {#photo-link}

<Since version="1.4.0" /> La photo ouverte fait partie de l’adresse de la page, sous la forme `?photo=<id>` (par exemple `/favorites?photo=<id>` ou `/album/user/12?photo=<id>`). Cela vous donne :

- **Retour** dans le navigateur, ou le geste de retour sur un téléphone, ferme la photo et laisse la grille où elle était, au niveau de la dernière photo regardée. Passer à la photo suivante ou précédente n’ajoute pas d’étape à l’historique : un seul Retour ferme donc toujours la visionneuse.
- <Since version="1.8.0" /> Quand vous avancez vite, par exemple en maintenant une touche fléchée, l’adresse suit une fois que vous vous arrêtez, environ un tiers de seconde plus tard.
- **Recharger** rouvre la même photo.
- **Un lien vers cette photo dans cette vue** : copiez l’adresse pendant que la photo est ouverte. Qui l’ouvre voit la même page avec cette photo ouverte, et peut parcourir le reste de la liste à partir de là. Une photo que la liste ne contient pas (sur une page de la chronologie pas encore chargée, ou masquée par un filtre) s’ouvre seule, sans précédent ni suivant. Une photo que la personne n’a pas le droit de voir, ou qui n’existe plus, laisse la grille telle qu’elle est.

Sur un [album public](./public-links.md#the-public-album-experience), cela fonctionne de la même façon pour les visiteurs, tant que la photo est dans l’album. La [page de la photo](photo-details.md#photo-page) à l’adresse `/photo/<id>` est une page à part pour une seule photo, sans la liste autour.

## Barre d’outils {#toolbar}

La barre d’outils, en haut, commence par la flèche de retour (**Fermer**), qui ramène à la galerie, suivie de la date et du lieu de la photo. À droite, de gauche à droite :

- **Vue à 360°** - <Since version="1.5.0" /> Regardez autour de vous dans une [sphère photo à 360°](#photo-spheres) au lieu de la voir à plat. Affichée seulement pour les sphères photo.
- **Sélectionner le texte de la photo** - Superpose le texte reconnu à la photo pour que vous puissiez le sélectionner et le copier. Affiché seulement sur vos propres photos où la [reconnaissance de texte](./text-recognition.md) a trouvé du texte.
- **Lien de partage** (icône de partage) - Crée un lien révocable vers cette seule photo et l’affiche avec un bouton de copie, ainsi que **Remplacer le lien** et **Révoquer**. L’icône est verte tant que la photo a un lien actif. Cela ne rend pas la photo publique ; voir [Liens de photo révocables](./public-links.md#revocable-photo-links). <Since version="1.9.0" /> Tant que LibrePhotos [ne s’ouvre que sur votre ordinateur](./sharing.md#when-sharing-shows), c’est **Télécharger** qui se trouve ici à la place.
- **Modifier** - <Since version="1.7.0" /> Ouvre l’[éditeur de photos](./editing-photos.md) pour recadrer, redresser et ajuster la photo. Vos propres photos fixes seulement. Le bouton est mis en évidence sur une photo que vous avez modifiée.
- **Découper** (ciseaux) - <Since version="1.10.0" /> Sur vos propres vidéos, ouvre l’[éditeur de découpe](./editing-videos.md#trim-a-video) pour couper le début et la fin. Le bouton est mis en évidence sur une vidéo découpée.
- **Favori** (icône étoile) - Marque la photo comme favorite, ou retire la marque. En mode étoiles, c’est une rangée de cinq étoiles à la place (voir [Noter les photos avec des étoiles](viewing-photos.md#rating-photos-with-stars)).
- **Afficher le panneau d’informations** / **Masquer le panneau d’informations** - Affiche ou masque le panneau de détails de la photo.
- **Supprimer la photo** (icône de corbeille) - Met la photo à la corbeille. Sur une photo qui est dans la corbeille, c’est **Restaurer la photo**.
- **Plus d’actions** (⋮) - Un menu avec le reste :
  - **Télécharger** - <Since version="1.8.0" /> Enregistre le fichier de la photo sur votre ordinateur, sous son propre nom. Vos propres photos seulement. Voir [Télécharger des photos](#downloading-photos).
  - **Afficher dans l’Explorateur de fichiers** (Windows) / **Afficher dans le Finder** (Mac) - <Since version="1.8.0" /> Ouvre le dossier qui contient le fichier de la photo, avec le fichier sélectionné. Voir [Afficher le fichier d’une photo dans son dossier](photo-details.md#show-in-folder).
  - **Zoom avant** / **Zoom arrière** - Agrandit l’image. Photos fixes seulement, pas les vidéos. Voir [Zoomer sur l’original](#zooming-into-the-original).
  - **Diaporama** / **Arrêter le diaporama** - Lance ou arrête un diaporama automatique. Pendant qu’il tourne, la barre d’outils affiche ses commandes, avec une liste déroulante pour choisir l’intervalle (3, 5, 10, 15 ou 30 secondes). Les photos s’affichent pendant ce temps, les vidéos et les Live Photos jusqu’à leur fin, et il s’arrête après la dernière. <Since version="1.8.0" /> Le temps d’une photo commence quand elle est à l’écran (au plus tard après 15 secondes), une longue chronologie continue pendant que ses photos suivantes se chargent, et une vidéo que le navigateur ne lance pas tout seul, comme les navigateurs le font pour une page ouverte depuis un lien, est affichée aussi longtemps qu’une photo, sauf si vous appuyez sur lecture. Ouvrir l’éditeur de photos met fin au diaporama. <Since version="1.9.0" /> Le coin inférieur gauche montre les personnes de la photo qui ont une [date de naissance](./albums.md#birth-date-and-age), avec leur âge sur cette photo (« Emma · Âge 3 ») ; vous seul le voyez.
  - **Affichage mural** - <Since version="1.7.0" /> Réglages pour un écran qui fait tourner le diaporama longtemps, comme un affichage mural ou une tablette. Ils ne s’appliquent que pendant le diaporama, et ils sont enregistrés dans le navigateur, donc chaque écran a les siens :
    - **Garder l’écran allumé** (activé par défaut) - Garde l’écran allumé pendant le diaporama, aussi pendant les heures de veille, pour qu’il puisse se réveiller à l’heure.
    - **Veille programmée** (désactivée par défaut) - Entre **Veille à partir de** et **Réveil à**, l’écran devient noir et le diaporama se met en pause : aucune photo ne se charge et aucune vidéo ne se lit pendant la nuit. Une plage qui passe minuit, comme de 23:00 à 07:00, fonctionne. Quand les deux heures sont identiques, l’écran ne se met pas en veille, et une note orange sous les heures le dit. Pendant la veille, bouger la souris ou toucher l’écran affiche *En veille jusqu’à 7:00 · Cliquez ou touchez pour réveiller* pendant quelques secondes, puis l’écran redevient noir. Pour le réveiller plus tôt, touchez ou cliquez sur l’écran noir, ou appuyez sur `s` : cela arrête le diaporama.
    - **Protection contre le marquage** (désactivée par défaut) - Décale la photo et la barre d’outils de quelques pixels toutes les deux minutes, pour que les parties fixes d’un écran OLED ou plasma ne marquent pas.
    - **Afficher un code QR** (désactivé par défaut) - <Since version="1.8.0" /> Affiche un petit code QR dans le coin inférieur droit pendant le diaporama. Le scanner avec un téléphone ouvre la photo sur le téléphone, et le code change à chaque photo. Sur une page publique ou partagée, le code utilise le lien de cette page (le lien de l’album public s’il y en a un) ; sur vos propres pages, il ouvre la page de la photo. La personne qui le scanne doit avoir le droit d’ouvrir le lien. Le code est masqué pendant la veille de l’écran.
    - **Masquer le curseur** (désactivé par défaut) - Masque le pointeur après trois secondes sans mouvement. Bouger la souris le réaffiche. Proposé seulement sur un appareil avec une souris ou un pavé tactile.
  - **Copier dans le presse-papiers** - Copie la photo comme image dans votre presse-papiers, prête à être collée dans une discussion, un document ou un e-mail. Elle copie la version à la taille d’affichage que montre la visionneuse ; utilisez **Télécharger** pour le fichier d’origine. Proposé pour les photos fixes, et seulement quand LibrePhotos est servi en HTTPS, car les navigateurs n’autorisent l’accès au presse-papiers que sur les pages sécurisées.
  - **Plein écran** / **Quitter le plein écran** - Passe en mode plein écran ou le quitte, pour regarder sans distraction.
  - **Trouver des photos similaires** - <Since version="1.7.0" /> Cherche dans votre bibliothèque des photos comme celle-ci (voir [Trouver des photos similaires](./search.md#find-similar-photos)). Affiché sur vos propres photos.
  - **Nouveau film** - <Since version="1.10.0" /> Commencer un [film](./editing-videos.md#make-a-movie) avec cette photo ou cette vidéo. Vos propres photos seulement.
  - **Masquer la photo** / **Afficher la photo** - Masque la photo partout sauf sur la page Masquées, ou la réaffiche.
  - **Archiver la photo** / **Désarchiver la photo** - Retire la photo de la chronologie et des Souvenirs, ou la remet (voir [Archives](viewing-photos.md#archive)).
  - **Pivoter de 90° vers la gauche** / **Pivoter de 90° vers la droite** - Fait pivoter la photo de 90° dans un sens ou dans l’autre (voir [Faire pivoter des photos](#rotating-photos)).
  - **Réanalyser le fichier** et **Détecter à nouveau les visages**, sous **Fichiers** (voir [Gestion de la bibliothèque](./library.md) et [Reconnaissance faciale](./face-recognition.md#detect-faces-again-in-some-photos-or-a-folder)).

Chaque élément du menu affiche son raccourci clavier (voir [Raccourcis clavier](keyboard-shortcuts.md)). Sur un téléphone, **Lien de partage**, le bouton du panneau d’informations et **Supprimer la photo** se trouvent dans une barre en bas de l’écran plutôt qu’en haut.

Les commandes de lien de partage, de favori, de suppression, de masquage, d’archivage et de rotation ne s’affichent que quand vous êtes connecté. Sur une page d’album public ou partagé, la barre d’outils montre seulement le zoom, le diaporama, l’affichage mural, la copie et le plein écran dans le ⋮, le bouton du panneau d’informations et la flèche de retour.

Pour partager des photos avec d’autres utilisateurs, sélectionnez-les dans la grille et choisissez **Partager** dans le ⋮ (**Actions sur les photos**) de la grille.

Pour mettre une seule photo dans le presse-papiers, ouvrez-la et appuyez sur le bouton **Copier dans le presse-papiers** ou sur `Ctrl` + `c` (`⌘` + `c` sous macOS). Le menu du clic droit du navigateur sur l’image propose aussi **Copier l’image**.

## Télécharger des photos {#downloading-photos}

Un téléchargement est la façon de donner une photo à quelqu’un : enregistrez-la, puis envoyez-la, par exemple par e-mail.

- **Une photo, ouverte** : choisissez **Télécharger** dans le ⋮. Vous obtenez le fichier principal de la photo, inchangé : le même fichier que LibrePhotos montre, avec son propre nom. Sur une photo que vous avez [modifiée](./editing-photos.md#downloads-and-sharing), le ⋮ propose à la place **Télécharger la version modifiée** et **Télécharger l’original**. La [page de la photo](photo-details.md#photo-page) a le même **Télécharger**. L’original contient encore tout ce que l’appareil photo y a écrit, y compris l’endroit où la photo a été prise.
- **Depuis une sélection** : sélectionnez des photos dans la grille et choisissez **Télécharger** dans le ⋮ de la grille. La boîte de dialogue peut aussi inclure les autres photos de la pile de chaque photo sélectionnée.
  - Une photo avec un seul fichier arrive sous la forme de ce fichier.
  - Une photo avec plusieurs fichiers (un RAW à côté de son JPEG, la vidéo d’une Live Photo, un fichier annexe XMP) arrive sous la forme d’un fichier ZIP avec tous ces fichiers.
  - Plus d’une photo arrive toujours sous la forme d’un fichier ZIP.

<Since version="1.8.0" /> LibrePhotos vous prévient quand un fichier est introuvable, par exemple parce que le disque qui contient vos photos n’est pas connecté. Quand certains fichiers manquent, il indique combien de fichiers le fichier ZIP contient : *Le fichier ZIP contient 18 fichiers sur 20.* Quand aucun n’est trouvé, rien n’est téléchargé, et il demande si le disque est connecté. La liste des tâches nomme les fichiers.

## Zoomer sur l’original {#zooming-into-the-original}

<Since version="1.5.0" /> La visionneuse montre une version à la taille d’affichage de chaque photo, 1080 pixels de haut par défaut. Quand vous zoomez (**Zoom avant** dans le ⋮ de la visionneuse, un double-clic, `z` ou un pincement), elle charge le fichier d’origine en arrière-plan et passe dessus dès qu’il est là, pour que les détails restent nets.

<Since version="1.8.0" /> Pendant le zoom, une barre en bas de la photo montre le zoom, par exemple **200 %**, avec **Zoom arrière** (−) et **Zoom avant** (+) de chaque côté. Ils passent par 150, 200, 300 et 400 %, et **Zoom arrière** depuis 150 % montre de nouveau toute la photo. À côté du zoom, la barre dit ce que vous regardez :

- **Chargement de l’original** pendant que le fichier arrive, avec une lumière qui court le long du bord inférieur de la barre. La version à la taille d’affichage reste à l’écran jusque-là.
- **Original · 6000 × 4000** avec une coche une fois l’original affiché, qui se réduit à **Original** après deux secondes. La visionneuse garde l’original jusqu’à ce que vous passiez à une autre photo.
- **Aperçu** quand le navigateur ne peut pas afficher l’original : les fichiers RAW, HEIC, TIFF et JPEG XL, et les photos que vous avez tournées avec les boutons de rotation (le fichier lui-même n’est pas tourné). Le bouton **ⓘ** à côté dit pourquoi et propose **Télécharger l’original**.
- **L’original n’a pas pu être chargé** avec **Réessayer** quand son chargement a échoué.
- <Since version="1.8.0" /> **L’original n’a pas pu être chargé** avec **ⓘ** et **Réessayer** quand la photo est sur un disque externe qui n’est pas branché : **ⓘ** dit *Le disque contenant cette photo n’est pas connecté*. Branchez-le et cliquez sur **Réessayer**.

<Since version="1.7.0" /> Sur une photo que vous avez [modifiée](./editing-photos.md), zoomer charge l’image modifiée en pleine taille, et la barre le dit : **Chargement de la photo modifiée**, puis **Modifiée · 3000 × 2000**, qui se réduit à **Modifiée**. Tant que le serveur la prépare encore, la barre dit **Aperçu**, et **ⓘ** dit *La photo modifiée est encore en préparation en taille réelle*, sans **Télécharger l’original** : le fichier d’origine est **Télécharger l’original** dans le ⋮ de la visionneuse.

Les photos qui ne sont pas plus grandes que la version à la taille d’affichage n’ont besoin de rien de plus, et les GIF animés montrent toujours l’original. L’original ne se charge que si vous êtes connecté et avez de toute façon le droit de le télécharger : vos propres photos et les photos partagées avec vous. Les visiteurs d’un [album public](./public-links.md#the-public-album-experience) ou d’un lien de photo public gardent la version à la taille d’affichage.

## Sphères photo à 360° {#photo-spheres}

<Since version="1.5.0" /> Une sphère photo est un panorama à 360° : le mode Photo Sphere ou Panorama 360 d’un téléphone, une caméra 360° (Ricoh Theta, Insta360, GoPro Max) ou un programme d’assemblage l’enregistre comme une seule image deux fois plus large que haute. LibrePhotos en marque une dans la grille avec un badge **360°** dans le coin inférieur droit de sa vignette, et la visionneuse la montre à plat, comme n’importe quelle photo, jusqu’à ce que vous demandiez la vue à 360° :

- Appuyez sur le bouton **Vue à 360°** de la barre d’outils, ou sur `v`. La photo devient une sphère dans laquelle vous vous tenez : faites glisser (ou balayez) pour regarder autour de vous, pincez ou faites défiler pour zoomer. Au clavier, les touches fléchées permettent de regarder autour de soi et `+` et `-` zooment ; tant que la vue est activée, les touches fléchées ne passent donc pas à la photo suivante : utilisez les flèches sur les côtés ou la barre de miniatures, ou quittez d’abord la vue.
- La barre en bas de la sphère a **Zoom arrière**, **Zoom avant** et **Face à l’avant**, qui revient à la direction dans laquelle la photo a été prise.
- Appuyez de nouveau sur **Vue à 360°**, sur `v` ou sur `Escape` pour revoir la photo à plat. La photo suivante s’ouvre toujours à plat.

La vue charge le fichier d’origine, pour que la sphère reste nette quand vous zoomez ; cela peut prendre un moment pour un grand panorama. Il ne se charge que quand vous activez la vue, donc passer d’une sphère photo à l’autre ne coûte pas plus que passer d’une autre photo à l’autre. Là où l’[original n’est pas proposé](#zooming-into-the-original) (visiteurs d’un album public, fichier HEIC, photo que vous avez tournée avec les boutons de rotation), la vue utilise la version à la taille d’affichage, qui paraît plus floue. La vue ne tourne pas toute seule, et avec **Réduire les animations** activé dans votre système, elle s’arrête aussi tout de suite quand vous la lâchez.

La vue à 360° a besoin de WebGL. Dans un navigateur qui ne l’a pas, le bouton reste visible, grisé, et le dit quand vous le pointez ou le focalisez. Si une photo ne peut pas être affichée comme une sphère, la visionneuse revient à la photo à plat et le dit.

**Quelles photos sont des sphères photo** : l’analyse lit les informations de panorama que le format Photo Sphere de Google met dans le fichier (`GPano:ProjectionType` vaut `equirectangular` ; voir [ce que LibrePhotos lit](./exif-data.md#what-librephotos-reads)). Les téléphones, les caméras 360° et la plupart des programmes d’assemblage l’écrivent. Une photo sans cela compte comme une sphère quand elle est exactement deux fois plus large que haute et large d’au moins 6000 pixels, ce qui ressemble à une sphère assemblée sans cette information ; les plus étroites restent à plat, car certains téléphones prennent des photos deux fois plus larges que hautes. Les panoramas plats (`cylindrical`) et les vidéos à 360° ne sont pas affichés dans la visionneuse.

Les sphères photo ajoutées avant la 1.5.0 sont trouvées quand elles sont analysées de nouveau : lancez une fois **Réanalyser** après la mise à jour (sur la [page Bibliothèque](./library.md#library-actions), dans la liste déroulante à côté de **Analyser**).

## Faire pivoter des photos {#rotating-photos}

**Pivoter de 90° vers la gauche** et **Pivoter de 90° vers la droite** dans le ⋮ de la visionneuse (**Plus d’actions**) vous permettent de réorienter une photo par pas de 90°, utile pour les images prises sous le mauvais angle ou dont la balise EXIF Orientation est absente ou incorrecte.

La rotation dans LibrePhotos est **non destructive** :

- Le fichier d’image d’origine sur le disque n’est **pas modifié**. La rotation est plutôt enregistrée comme une substitution de l’EXIF Orientation dans la base de données, et les miniatures sont régénérées pour que la nouvelle orientation soit visible partout dans l’interface.
- Chaque rotation s’ajoute à la précédente : pivoter deux fois vers la droite donne une rotation de 180°, et quatre fois ramène la photo à son orientation d’origine.
- Le changement s’applique à la photo pour tous ceux qui la regardent, pas seulement pour votre propre session.
- La rotation n’est disponible que pour les images fixes. Les vidéos ne peuvent pas être pivotées depuis la visionneuse.
- <Since version="1.7.0" /> Sur une photo que vous avez [modifiée](./editing-photos.md), la rotation tourne la modification, recadrage compris, et est ajoutée à l’historique de la modification.
- <Since version="1.8.0" /> Une photo tournée sur un autre appareil ou dans un autre onglet depuis que vous l’avez ouverte n’est pas tournée de nouveau à partir de l’ancienne vue : la visionneuse dit que la rotation a échoué et montre la photo telle qu’elle est maintenant. Si un autre appareil tourne la photo pendant que le serveur fabrique encore l’image de votre rotation, la visionneuse attend cette image puis l’affiche.
- <Since version="1.8.0" /> Les clics rapides s’additionnent, et la visionneuse continue d’afficher la photo tournée quand vous passez à une autre photo et revenez.

Votre réglage **Écrire les modifications dans les fichiers** (Paramètres → Photos → Avancé) détermine si la rotation atteint aussi le système de fichiers. C’est un choix à trois valeurs, pas un simple interrupteur :

- **Désactivé**, la valeur par défaut : seules la base de données et les miniatures de LibrePhotos sont mises à jour, et le fichier sur le disque reste identique octet pour octet.
- **Enregistrer dans un fichier sidecar** : l’original reste intact et la nouvelle orientation est écrite dans le fichier annexe XMP de la photo sous la forme `XMP-tiff:Orientation`, pour tous les formats d’image. Les applications qui prennent l’orientation dans un fichier annexe, comme digiKam, montrent la photo tournée de la même façon (darktable l’ignore). La valeur est relative à l’image telle qu’elle est stockée dans le fichier : pour une photo HEIC ou AVIF, elle part de la rotation propre au fichier (ses `irot` et `imir`), et non de son EXIF Orientation, qui peut ne pas être d’accord.
- **Enregistrer dans le fichier multimédia** : pour les fichiers JPEG, PNG, TIFF et WebP, LibrePhotos écrit la nouvelle EXIF Orientation dans l’original, donc toutes les visionneuses montrent la rotation. Les HEIC, AVIF, RAW et les autres formats ne sont pas réécrits : leurs visionneuses ignorent cette balise, donc la rotation reste dans LibrePhotos.

## Se déplacer dans les vidéos {#seeking-in-videos}

`Space` lance et met en pause une vidéo. Maintenir `Shift` avec les touches fléchées saute de dix secondes en arrière ou en avant, et maintenir `Ctrl` à la place saute d’une minute entière, la même distinction que fait VLC entre un saut court et un saut long. Les touches fléchées seules continuent de passer d’une photo à l’autre même pendant la lecture d’une vidéo, donc parcourir un clip ne vous fait jamais perdre votre place dans l’album. Chaque saut est confirmé à l’écran : la barre de commandes du lecteur reste masquée quand vous le pilotez au clavier, il n’y aurait donc sinon rien à voir.

Sous macOS, `Ctrl` avec les touches fléchées est réservé par Mission Control pour passer d’un bureau à l’autre, donc le saut d’une minute peut ne pas arriver jusqu’à la page ; `Shift` n’est pas touché.

Le déplacement est impossible tant qu’une vidéo est encore en cours de conversion pour la lecture : la première fois que vous lisez une vidéo que votre navigateur ne peut pas lire telle quelle, ou n’importe quelle vidéo quand vous avez activé **Convertir chaque vidéo avant sa lecture** dans vos paramètres. Tant que cette conversion tourne, le navigateur ne connaît ni la durée de la vidéo ni la façon de s’y déplacer ; le lecteur le dit donc au lieu d’ignorer la touche.

## Vidéos que votre navigateur ne peut pas lire {#videos-your-browser-cannot-play}

Tous les navigateurs ne lisent pas toutes les vidéos. Le H.265 (HEVC), dans lequel la plupart des téléphones enregistrent, se lit dans Safari, et dans Chrome et Edge sur une machine dotée d’un décodeur matériel pour lui, mais pas dans Firefox ni dans Chrome sans décodeur. Les formats d’appareils plus anciens, comme MPEG-2 ou Motion JPEG, ne se lisent nulle part.

LibrePhotos demande à votre navigateur, pour chaque vidéo, s’il peut la lire. S’il le peut, vous obtenez l’original en pleine résolution. S’il ne le peut pas, la vidéo est convertie en H.264 pour vous pendant la lecture, limitée à 720 lignes, et gardée pour la prochaine fois (voir [Vidéos dans les paramètres](./settings/index.md#experimental-options) pour savoir comment les copies converties sont stockées). Une vidéo que votre navigateur dit pouvoir lire mais qu’il n’arrive ensuite pas à décoder est convertie de la même façon, automatiquement. Vous n’avez besoin de **Convertir chaque vidéo avant sa lecture** pour rien de tout cela.

Cela vaut pour vous et pour toute personne connectée avec qui vous partagez une vidéo. Les visiteurs d’un album public sans compte ne reçoivent jamais de conversion : ils obtiennent l’original, ou une copie sans ses métadonnées, sauf si tous les réglages [Détails de la photo](./public-links.md#photo-details) du lien sont activés.

:::note
<Since version="1.3.0" /> En 1.2.1 et avant, une vidéo que votre navigateur ne pouvait pas lire demandait **Convertir chaque vidéo avant sa lecture**.
:::

## Vidéos HDR {#hdr-videos}

La plupart des téléphones enregistrent la vidéo en HDR par défaut : les iPhone en Dolby Vision, la plupart des téléphones Android en HLG. Partout où LibrePhotos convertit une telle vidéo (les miniatures de la galerie, et la lecture chaque fois qu’elle est convertie, voir [Vidéos que votre navigateur ne peut pas lire](#videos-your-browser-cannot-play)), il ramène l’image à des couleurs SDR ordinaires, pour qu’elle ait son vrai aspect au lieu d’être délavée et grise.

Dans la grille de photos, une vidéo HDR porte un badge **HDR** à côté de sa durée. Savoir si une vidéo est HDR se détermine une seule fois, quand l’analyse l’ajoute, avec son codec et son format de pixels. Les vidéos qui étaient déjà dans votre bibliothèque avant l’existence de cette fonction sont vérifiées par la tâche **Analyser les vidéos**, qui tourne toute seule après votre prochaine analyse et reconstruit les miniatures de celles en HDR, et de celles en 10 bits ou en 4:2:2, de sorte que les miniatures délavées ou qui ne se lisaient pas sont alors corrigées. Voir [Système de tâches](./job-system.md#probe-videos).

:::note
Le badge HDR, la vérification à l’analyse et **Analyser les vidéos** sont nouveaux en 1.3.0. La 1.2.0 et la 1.2.1 ramenaient déjà les vidéos HDR en SDR, mais pouvaient rendre les ciels clairs et les hautes lumières d’un blanc uniforme ; les versions plus anciennes les convertissaient délavées.
:::

## Le disque contenant vos photos n’est pas connecté {#drive-not-connected}

<Since version="1.8.0" /> Quand vous rebranchez le disque, [LibrePhotos le retrouve tout seul](./library.md#external-drive). LibrePhotos garde sur votre ordinateur des copies plus petites de vos photos. Vous pouvez ainsi les parcourir et les rechercher pendant que votre disque externe est débranché. Les fichiers d’origine ne se trouvent que sur le disque. Sans le disque, vous ne pouvez pas lire une vidéo, zoomer sur l’original, modifier une photo ni voir toutes ses métadonnées. LibrePhotos dit alors que le disque n’est pas connecté. Branchez-le et cliquez sur **Réessayer**. Rien n’a été supprimé.

Quand un autre disque se trouve à sa place, LibrePhotos dit *Ce disque semble être un autre disque que celui de vos photos.* Branchez le disque contenant vos photos. Si vous avez copié vos photos sur un nouveau disque, [analysez vos photos](./library.md#scan-photos-file-system) une fois. Quand toutes sont sur le nouveau disque, LibrePhotos l’utilise à partir de là.

## Versions antérieures {#earlier-versions}

Comment les versions plus anciennes différaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.7.0**

- [Lier vers une photo](#photo-link) : l’adresse changeait à chaque photo, aussi pendant que vous en parcouriez beaucoup vite, et Safari arrêtait la page avec une erreur après 100 photos en dix secondes.
- [Barre d’outils](#toolbar) : dans le diaporama, une photo lente pouvait être sautée avant que vous ne la voyiez, et le diaporama pouvait s’arrêter au milieu d’une chronologie ou rester immobile sur une vidéo.
- [Télécharger des photos](#downloading-photos) : la photo ouverte n’avait pas de **Télécharger** sauf si vous l’aviez modifiée, une seule photo sélectionnée arrivait aussi sous forme de fichier ZIP, et les fichiers manquants étaient omis sans un mot.
- [Zoomer sur l’original](#zooming-into-the-original) : le niveau de zoom était une étiquette dans le coin inférieur gauche de la photo, sans les boutons de zoom, et elle donnait la raison d’un aperçu dans l’étiquette elle-même.
- [Faire pivoter des photos](#rotating-photos) : quand un autre appareil tournait la photo pendant que le serveur fabriquait encore l’image de votre rotation, la visionneuse pouvait continuer à montrer la mauvaise rotation jusqu’au rechargement de la page.
- [Faire pivoter des photos](#rotating-photos) : l’une de deux rotations rapides pouvait disparaître de l’écran, et une photo à laquelle vous reveniez s’affichait comme avant la rotation jusqu’au rechargement de la page. Seul l’écran était faux : le serveur avait fait chaque rotation.

**Jusqu’à la 1.6.0**

- [Navigation](#navigation) : un balayage ramenait la photo en place puis faisait apparaître la suivante en fondu, un pincement zoomait autour du centre de la photo, et la molette ne zoomait pas.

**Jusqu’à la 1.5.x**

- [Barre d’outils](#toolbar) : le zoom, le diaporama, la copie, le plein écran, le masquage, l’archivage et les rotations avaient chacun un bouton dans la barre d’outils sur un grand écran, et le bouton du lien de partage était un globe.

**Jusqu’à la 1.4.0**

- [Zoomer sur l’original](#zooming-into-the-original) : le zoom agrandissait seulement la version à la taille d’affichage.

**Jusqu’à la 1.3.0**

- La page transparaissait à travers une couche assombrie et floutée autour de la photo.
- [Lier vers une photo](#photo-link) : ouvrir une photo laissait l’adresse telle quelle.
- [Faire pivoter des photos](#rotating-photos) : une rotation n’atteignait jamais le fichier annexe, et **Enregistrer dans le fichier multimédia** écrivait une mauvaise EXIF Orientation dans les originaux HEIC, AVIF et RAW (souvent la rotation opposée), remplaçant la valeur de l’appareil photo. Les miniatures de LibrePhotos n’étaient pas touchées. Si une autre application montre un tel fichier tourné dans le mauvais sens, réglez son orientation dans cette application ou avec `exiftool -Orientation=...`.
