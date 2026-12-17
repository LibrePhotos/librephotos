---
title: "Lieux"
description: "Une vue d’ensemble du fonctionnement de la géolocalisation et des lieux dans LibrePhotos"
sidebar_position: 8
---

LibrePhotos peut afficher vos photos sur une carte interactive d’après leurs coordonnées GPS. Cette page explique comment fonctionne la géolocalisation et comment tirer le meilleur parti de la fonction Lieux.

<Screenshot id="places" />

## Comment ça marche {#how-it-works}

### 1. Coordonnées GPS des photos {#1-gps-coordinates-from-photos}

Quand vous prenez une photo avec un appareil équipé du GPS (smartphone, appareil photo avec GPS, etc.), l’emplacement est enregistré dans les métadonnées EXIF de la photo sous forme de coordonnées de latitude et de longitude. LibrePhotos lit ces coordonnées pendant l’analyse :

- `Composite:GPSLatitude` : la latitude
- `Composite:GPSLongitude` : la longitude

L’analyse enregistre tout de suite la position, même quand le géocodage inverse est désactivé, si bien que la photo apparaît sur la carte avant d’avoir un nom de lieu (ou sans en avoir). Les règles de date l’utilisent dans la même analyse : l’heure de création d’une vidéo ou l’heure GPS d’une photo est enregistrée en UTC, et la position de la photo indique dans quel fuseau horaire la convertir. <Since version="1.4.0" /> Jusqu’à la version 1.3.0, la position n’était enregistrée que par la tâche de géocodage après l’analyse, si bien que lors de la première analyse ces dates utilisaient votre fuseau horaire par défaut ; **Réanalyser** corrige les photos analysées auparavant.

Un GPS modifié dans un autre programme est repris à l’analyse suivante : une photo que vous géolocalisez dans digiKam, darktable ou un outil de balisage GPX reçoit la nouvelle position et, une fois la tâche de géocodage exécutée, son nouveau lieu. Quand le GPS est retiré du fichier (par exemple avec `exiftool -gps:all=` avant de partager un dossier), la photo perd sa position, son lieu et ses albums Lieux aussi. Une localisation que vous définissez dans LibrePhotos (voir [Définir une localisation à la main](#setting-a-location-manually)) est conservée dans les deux cas. Les photos indexées avant ce changement gardent une position que le fichier n’a plus, car LibrePhotos ne peut pas savoir si vous l’avez définie ; un nouveau GPS dans leurs fichiers la remplace quand même. <Since version="1.4.0" /> Jusqu’à la version 1.3.0, une analyse ne modifiait ni ne supprimait jamais la position d’une photo qui en avait déjà une.

### 2. Géocodage inverse {#2-reverse-geocoding}

Des coordonnées GPS ne sont que des nombres. Pour afficher des noms de lieux utiles (comme « Paris, France » ou « Central Park, New York »), LibrePhotos utilise le **géocodage inverse** : un processus qui convertit des coordonnées en adresses lisibles.

Vous pouvez configurer votre fournisseur de géocodage préféré dans **Administration → Paramètres du site** :

| Fournisseur | Clé API requise | Remarques |
|----------|-----------------|-------|
| **ExifTool** (hors ligne, intégré) | Non | Par défaut pour les nouvelles installations. Fonctionne hors ligne ; nomme la ville la plus proche, pas les rues (voir [Noms de lieux hors ligne](#offline-place-names-with-exiftool)) |
| **Nominatim** (OpenStreetMap) | Non | Gratuit et open source ; nomme les rues ; environ une recherche par seconde |
| **Mapbox** | Oui | Service commercial avec offre gratuite |
| **MapTiler** | Oui | Service commercial avec offre gratuite |
| **OpenCage** | Oui | Service commercial avec offre gratuite |
| **TomTom** | Oui | Service commercial avec offre gratuite |

:::tip Configuration recommandée
**ExifTool** est l’option recommandée : il est intégré, ne demande ni clé API ni accès à internet, et les coordonnées de vos photos ne quittent jamais votre serveur. Il nomme les villes plutôt que les rues. <Since version="1.4.0" /> Les nouvelles installations commencent avec lui ; une installation qui a déjà recherché des noms de lieux garde le fournisseur qu’elle avait (Nominatim, sauf si vous en avez choisi un autre), voir [Changer de fournisseur](#switching-the-provider).

Choisissez **Nominatim** si vous voulez des noms de rues et de points d’intérêt. Il est gratuit et ne demande pas de clé API, mais il reçoit les coordonnées de vos photos. Pour respecter les conditions d’utilisation publiques de Nominatim, LibrePhotos se limite à environ une recherche par seconde pour ce fournisseur, et cette limite est partagée entre tous les workers en arrière-plan : en ajouter ne l’accélérera pas. La première analyse d’une grande bibliothèque géolocalisée prendra donc un certain temps, et les lieux continuent de se remplir après que l’analyse indique qu’elle est terminée. Si vous avez des dizaines de milliers de photos géolocalisées, un fournisseur commercial avec une clé API géocode bien plus vite.
:::

#### Noms de lieux hors ligne avec ExifTool {#offline-place-names-with-exiftool}

<Since version="1.4.0" />

Choisissez **ExifTool (hors ligne, intégré)** comme **Fournisseur de carte** pour rechercher les noms de lieux sur votre propre serveur. ExifTool, que LibrePhotos utilise déjà pour lire les métadonnées, est fourni avec une base de données des villes du monde, si bien que la recherche ne demande ni connexion internet ni clé API, n’a pas de limite de débit (environ 9 ms par photo au lieu de plus d’une seconde avec Nominatim), et les coordonnées de vos photos ne quittent jamais le serveur.

À quoi s’attendre :

- **Niveau de la ville.** Une photo reçoit sa ville ou son quartier le plus proche (villes de 2 000 habitants ou plus), le district, la région et le pays, par exemple *Zermatt, Visp District, Valais, Switzerland*. Il n’y a pas de noms de rues, de parcs ou de points d’intérêt ; choisissez Nominatim ou un fournisseur commercial si vous en voulez. Un nom qui se répète à plusieurs niveaux n’est gardé qu’une fois, si bien que Lisbonne donne *Lisbon, Portugal*.
- **Noms en anglais ou en alphabet latin.** Les noms viennent de GeoNames et sont les mêmes pour tous les utilisateurs (*Germany*, *Tokyo*), pas dans la langue de chaque pays.
- **Rien à moins de 50 km, pas de lieu.** Une photo à plus de 50 km de toute ville (pleine mer, grand parc national, Antarctique) garde sa position et reste sur la carte, mais n’a pas de nom de lieu et ne rejoint aucun album Lieux, plutôt que de recevoir le nom d’une ville lointaine.
- **Frontières.** La base de données connaît les villes, pas les frontières : une photo prise près d’une frontière peut recevoir le nom d’une ville de l’autre côté (au Kilimandjaro, la ville la plus proche est au Kenya).
- **La recherche de lieux dans le sélecteur de localisation** utilise toujours Nominatim, car ExifTool ne peut pas chercher des adresses. Seul le texte que vous tapez est envoyé, jamais la position d’une photo. Sur un serveur sans accès à internet, la recherche échoue, mais cliquer sur la carte et coller des coordonnées fonctionnent toujours.

Les noms de lieux d’ExifTool viennent de [GeoNames](https://www.geonames.org/) et sont sous licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

#### Changer de fournisseur {#switching-the-provider}

Changer le **Fournisseur de carte** ne renomme pas les photos qui ont déjà un lieu : les nouvelles photos, et les photos dont la position change, reçoivent des noms du nouveau fournisseur, si bien que vos albums Lieux mélangent les noms des deux.

<Since version="1.4.0" /> Pour donner à chaque photo les noms du nouveau fournisseur, un administrateur ouvre **Administration → Outils d’administration** et clique sur **Démarrer** à côté de **Rechercher à nouveau les noms de lieux**, puis confirme. Une tâche **Rechercher les noms de lieux** demande au fournisseur actuellement défini le lieu de chaque photo qui a une localisation, pour chaque utilisateur, et vous pouvez la suivre dans **Journaux du worker** :

- Chaque photo passe dans les albums Lieux de ses nouveaux noms. Les albums Lieux des anciens noms finissent vides, y compris ceux qui sont en favoris ou partagés.
- Les albums de jours (et les souvenirs construits à partir d’eux) nomment de nouveau leurs lieux au fur et à mesure que la tâche atteint leurs photos.
- Les titres d’événements gardent leur formulation jusqu’à ce que les albums d’événements soient générés de nouveau (**Régénérer les titres d’événements**).
- Avec ExifTool, cela prend quelques minutes pour une grande bibliothèque. Avec un fournisseur en ligne, cela prend environ une seconde par photo (la limite de Nominatim), donc des heures pour des dizaines de milliers de photos.
- Une photo dont la recherche échoue garde son ancien lieu, et la prochaine exécution la réessaie.

#### Noms de lieux dans votre langue {#place-names-in-your-language}

<Since version="1.5.0" /> Les fournisseurs en ligne nomment les lieux dans leur propre langue par défaut : l’anglais pour certains, le nom local pour Nominatim (*Wien* pour Vienne, *Москва* pour Moscou). Pour demander une autre langue, un administrateur la choisit sous **Administration → Paramètres du site → Langue des noms de lieux**, juste sous le Fournisseur de carte. **Par défaut du fournisseur**, le choix par défaut, ne demande aucune langue, comme avant.

- Nominatim, OpenCage, TomTom et MapTiler répondent dans la langue que vous choisissez. Nominatim accepte aussi une liste par ordre de préférence : tapez `de,en` dans le champ pour des noms en allemand, ou en anglais là où un lieu n’en a pas en allemand.
- Mapbox et le fournisseur ExifTool hors ligne répondent toujours dans leur propre langue ; le champ est désactivé tant que l’un d’eux est le Fournisseur de carte, et il garde votre choix pour quand vous changerez.
- La langue s’applique aux nouvelles recherches. Les photos déjà nommées gardent leurs noms jusqu’à ce que vous les recherchiez de nouveau : après un changement, le réglage propose **Rechercher à nouveau les noms de lieux**, la même tâche que dans les outils d’administration (voir [Changer de fournisseur](#switching-the-provider)).
- C’est une seule langue pour tout le serveur. La variable d’environnement `GEOCODE_LANGUAGE` la définit lors de la première configuration.

#### Sous quel nom une photo est classée {#which-name-a-photo-is-filed-under}

Chaque fournisseur répond avec plusieurs noms, de la rue ou de la ville jusqu’au pays. Les albums de jours, les souvenirs, les titres d’événements et le bouton de carte d’un événement (« Zermatt sur la carte ») utilisent la ville (Zermatt, pas le canton du Valais) ; l’arbre des lieux utilise le pays, la région et la ville ; la chronologie des localisations utilise le pays. <Since version="1.4.0" /> Ils lisent le niveau que chaque nom a. Jusqu’à la version 1.3.0, ils prenaient le nom à une position fixe de la liste, ce qui nommait la région pour certains fournisseurs, et l’arbre des lieux omettait les lieux ayant moins de trois noms (*Lisbon, Portugal*). Les photos géocodées avant la version 1.4.0 gardent les noms qu’elles affichaient jusqu’à ce que vous recherchiez de nouveau les noms de lieux.

### 3. Affichage de la carte {#3-map-display}

LibrePhotos affiche les cartes avec **MapLibre GL**. Par défaut, le fond de carte (les « tuiles ») vient du serveur de tuiles gratuit de PhotoPrism, qui offre :

- Des cartes vectorielles fluides et de grande qualité
- Un affichage et un zoom rapides
- Aucune clé API nécessaire pour afficher la carte
- Fonctionne hors ligne une fois les tuiles en cache

Les administrateurs peuvent changer l’origine des tuiles sous **Administration → Paramètres du site → Fonds de carte**, qui se trouve directement sous la liste du Fournisseur de carte. Trois options sont disponibles :

- **PhotoPrism (par défaut)** : des tuiles vectorielles MapLibre de `cdn.photoprism.app` et `maps.photoprism.app`.
- **OpenStreetMap** : des tuiles raster de `tile.openstreetmap.org` (les glyphes des étiquettes viennent de `fonts.openmaptiles.org`).
- **Aucun (masquer la carte)** : aucune carte n’est affichée nulle part ; un espace réservé s’affiche à la place.

<Since version="1.9.0" /> L’[application mobile](./mobile/librephotos-mobile.md) ne peut pas dessiner de cartes vectorielles : pour **PhotoPrism** comme pour **OpenStreetMap**, elle charge donc des tuiles raster de `tile.openstreetmap.org`, en se présentant comme `LibrePhotos-mobile` comme l’exige la politique de tuiles d’OpenStreetMap. Avec **Aucun**, l’application n’affiche pas non plus de carte.

En mode sombre, chaque carte est assombrie : LibrePhotos inverse la carte claire dans le navigateur puis en rétablit les couleurs, si bien que l’eau reste bleue et les parcs restent verts, et les marqueurs de lieux gardent leurs couleurs. Cela fonctionne pour les deux sources de tuiles et ne charge rien de plus. <Since version="1.4.0" /> Jusqu’à la version 1.3.0, les cartes restaient claires en mode sombre.

Ce réglage est global. Choisir **Aucun** masque la carte dans chaque vue de carte, y compris la page Lieux, les cartes de localisation des albums, la mini-carte des informations de la photo et le sélecteur de localisation. La valeur initiale vient de la variable d’environnement `MAP_TILE_PROVIDER` (par défaut `photoprism`), mais c’est ensuite un réglage du site modifiable par un administrateur, si bien que vous n’avez pas besoin de redémarrer pour le changer.

## La page Lieux {#the-places-page}

La page Lieux (`/album/places`) affiche vos photos sur une carte interactive, chacune à l’endroit où elle a été prise, et sous la carte les lieux (albums Lieux) qui ont une photo dans la partie du monde que la carte montre.

<Since version="1.5.0" /> La carte montre des photos, pas des noms de lieux :

- **Les photos là où elles ont été prises** : chaque photo avec une position est un point à cette position. Les photos prises à environ un mètre les unes des autres forment un seul point, avec leur nombre dessus.
- **Les groupes comptent des photos** : en dézoomant, les points proches sont regroupés, et le nombre affiché est celui des photos qu’il contient. Une photo compte une fois, quel que soit son nombre de noms de lieux.
- **Cliquer pour zoomer** : cliquez sur un groupe pour zoomer jusqu’à ce qu’il se divise.
- **Cliquer pour ouvrir** : cliquez sur un point, ou sur un groupe une fois zoomé au niveau de la rue, pour voir combien de photos ont été prises là et les plus récentes. Cliquez sur une miniature, ou sur **Ouvrir N photos**, pour les parcourir dans la visionneuse de photos.
- **Lieux visibles** : quand vous déplacez la carte et zoomez, la grille en dessous liste les lieux qui ont au moins une photo à l’intérieur de la carte. Un pays ou une région reste dans la liste tant qu’une de ses photos est visible. La ligne sous le titre indique combien de photos sont sur la carte et combien de lieux sont visibles.
- **Une carte plus haute** : faites glisser la poignée sous la carte vers le bas pour l’agrandir (jusqu’à 560 pixels), ou donnez-lui le focus et utilisez les touches fléchées. La page se souvient de la hauteur.
- **Carte de chaleur** : <Since version="1.7.0" /> l’interrupteur **Affichage de la carte** en bas à gauche de la carte (sur sa propre pastille blanche, pour qu’il se lise sur n’importe quelle carte) transforme les marqueurs en carte de chaleur de densité : plus il y a de photos prises à un endroit, plus sa couleur est profonde (sur une carte sombre, plus elle est vive). Chaque position de photo compte pour elle-même plutôt que dans un groupe, pondérée par le nombre de photos prises là, si bien que la chaleur reste en place quand vous zoomez et reste visible du monde entier jusqu’à une rue. En dézoomant, chaque lieu apparaît comme une tache douce et seules les vraies concentrations atteignent la couleur la plus profonde ; en zoomant sur une ville, les endroits proches fusionnent en une seule zone. Passer à la carte de chaleur ferme la carte d’un endroit ouvert. Revenez à **Groupes** pour compter et ouvrir de nouveau les endroits. La page se souvient du choix.

Jusqu’à la version 1.4.0, la carte dessinait un marqueur par nom de lieu au centre de ce lieu : une photo apparaissait une fois pour sa rue, une fois pour sa ville et une fois pour sa région, un groupe comptait des noms de lieux plutôt que des photos, et des marqueurs se trouvaient au centre d’un département où aucune photo n’avait été prise.

La carte et ses totaux ne montrent jamais que vos propres photos. Les photos masquées et celles de la corbeille sont exclues, et les photos que d’autres utilisateurs ont partagées avec vous n’y figurent pas.

## Vos lieux {#your-places}

<Since version="1.5.0" /> Nommez les lieux qui comptent pour vous, comme *Maison*, *Bureau* ou *Chez mamie*, et LibrePhotos classe chaque photo prise là sous ce nom, quel que soit le nom que le fournisseur de carte donne à la rue.

### Ajouter un lieu {#adding-a-place}

1. Ouvrez **Albums → Lieux** et cliquez sur **Ajouter un lieu** au-dessus de la carte. La carte s’agrandit pour qu’il y ait de la place pour dessiner.
2. Cliquez sur la carte à l’endroit du lieu. Un cercle apparaît autour de cet endroit ; la carte zoome s’il est trop petit pour être vu. Cliquez ailleurs pour le déplacer.
3. Faites glisser le point blanc au bord du cercle, ou le curseur **Rayon**, pour lui donner la taille du lieu : de 25 m (une maison) à 2 km (un village).
4. Saisissez un **Nom**, choisissez une icône et laissez **Utiliser le nom dans les titres d’événements** activé pour que les événements pris là s’appellent « Dimanche à la maison » plutôt que « Dimanche à Munich ».
5. Pendant que vous dessinez, l’éditeur indique combien de vos photos ont été prises à l’intérieur du cercle et montre les plus récentes. Quand le cercle en chevauche un autre de vos lieux, il indique combien de photos sont dans les deux.
6. Cliquez sur **Enregistrer le lieu**. Les photos prises à l’intérieur sont classées tout de suite sous le lieu.

Vos lieux sont dessinés sur la carte sous forme de cercles bleus avec leurs noms, et listés sous **Vos lieux** au-dessus des lieux visibles, quelle que soit la partie de la carte que vous regardez. Cliquez sur l’un d’eux pour ouvrir sa page avec ses photos par jour et son cercle sur une petite carte ; **Modifier le lieu** y rouvre l’éditeur sur la carte Lieux, et **⋮ → Supprimer le lieu** le supprime. Supprimer un lieu conserve ses photos et leurs noms de lieux issus du fournisseur de carte.

### Quelles photos sont dans un lieu {#which-photos-are-in-a-place}

- Une photo est dans un lieu quand sa position se trouve à l’intérieur du cercle. Une photo qui se trouve dans deux de vos lieux est dans le plus petit : une photo du jardin est dans *Maison*, pas dans le quartier qui l’entoure.
- Les photos entrent et sortent toutes seules : quand une analyse trouve une position nouvelle ou modifiée dans un fichier, et quand vous définissez ou retirez une localisation à la main (pour une photo ou plusieurs). Déplacer ou redimensionner un lieu classe de nouveau vos photos. <Since version="1.8.0" /> Ces mises à jour s’exécutent une par une pour chaque utilisateur, si bien qu’une photo dont la localisation change pendant qu’un lieu est déplacé se retrouve quand même dans le bon lieu. Jusqu’à la version 1.7.0, une telle photo pouvait rester hors de son lieu jusqu’au changement suivant, et l’enregistrement d’un lieu pouvait échouer avec une erreur du serveur.
- Une photo sans position n’est dans aucun lieu. Donnez-lui d’abord une localisation (voir [Définir une localisation à la main](#setting-a-location-manually)).
- Une photo dans l’un de vos lieux affiche d’abord le nom du lieu dans les détails de la photo, avec le nom du fournisseur de carte en dessous, et chercher le nom du lieu la trouve.
- Un événement pris en majorité dans l’un de vos lieux (au moins la moitié de ses photos) porte son nom, comme « Dimanche à la maison » ou « Samedi avec Anna à la maison », une fois son titre généré : tout de suite pour les nouveaux événements, après **Régénérer les titres d’événements** pour les existants. Désactivez **Utiliser le nom dans les titres d’événements** pour garder la ville dans le titre. L’application web affiche ces titres ; l’application mobile affiche encore la ville.
- Vous pouvez avoir jusqu’à 100 lieux.

### Vos lieux restent à vous {#your-places-stay-yours}

Un lieu appelé *Maison* indique où vous habitez : vos lieux sont donc privés. Leurs noms et leurs cercles ne sont jamais montrés à personne d’autre : ni dans les albums ou événements que vous partagez, ni dans les photos partagées avec d’autres utilisateurs (leur page **Partagé avec vous** les regroupe uniquement selon les noms de lieux du fournisseur de carte), ni sur les liens publics, ni dans la recherche d’un autre utilisateur. Les titres des événements partagés gardent la ville. Vos lieux ne sont pas non plus écrits dans vos fichiers de photos.

## Configurer les lieux {#setting-up-places}

### Étape 1 : configurer les fournisseurs de carte (facultatif) {#step-1-configure-map-providers-optional}

1. Allez dans **Administration → Paramètres du site**
2. Choisissez votre **Fournisseur de carte** préféré : c’est le service de géocodage utilisé pour transformer les coordonnées en noms de lieux
3. Si vous utilisez un fournisseur commercial, saisissez votre clé dans le champ **Clé API pour le fournisseur de carte**
4. Si vous le souhaitez, choisissez la source des **Fonds de carte** juste en dessous (PhotoPrism, OpenStreetMap ou Aucun) : elle contrôle le fond de carte et non le géocodage
5. Enregistrez les paramètres

### Étape 2 : analyser vos photos {#step-2-scan-your-photos}

1. Cliquez sur votre avatar (en haut à droite) et choisissez **Bibliothèque**
2. Dans la carte **Analyser la bibliothèque**, cliquez sur **Analyser** pour reprendre les photos récemment ajoutées. Si vos photos sont déjà indexées, ouvrez plutôt la liste déroulante à côté du bouton et choisissez **Réanalyser** : une simple analyse ignore les fichiers qui n’ont pas changé
3. L’analyse extrait les coordonnées GPS et effectue le géocodage inverse

Voir [Gestion de la bibliothèque](./library.md) pour la liste complète des actions de la page Bibliothèque.

### Étape 3 : voir vos lieux {#step-3-view-your-places}

Allez dans **Albums → Lieux** pour voir vos photos sur la carte.

## Fonctions rendues possibles par la géolocalisation {#features-enabled-by-geolocation}

Une fois que vos photos ont des données de localisation :

- **Recherche par lieu** : cherchez des photos par nom de lieu (par exemple « Paris », « plage »)
- **Événements avec lieux** : les titres d’événements incluent le lieu
- **Chronologie des localisations** : voyez où vous êtes allé au fil du temps
- **Arbre des lieux** : vue hiérarchique de tous vos lieux
- **Informations de la photo** : chaque photo affiche sa localisation sur une mini-carte (quand l’affichage de la carte est activé), et vous pouvez y définir ou corriger la localisation d’une photo

## Définir une localisation à la main {#setting-a-location-manually}

Si une photo n’a pas de données GPS, ou a une mauvaise localisation, vous pouvez la définir à la main :

1. Ouvrez la photo et trouvez la ligne de localisation dans le panneau d’informations.
2. Cliquez sur le crayon (**Mettre à jour la localisation**) à côté pour ouvrir la boîte de dialogue **Choisir une localisation**.
3. Définissez la position en cherchant un nom de lieu, en collant des coordonnées comme `48.8566, 2.3522` dans la zone de recherche et en choisissant **Utiliser les coordonnées**, en cliquant sur le marqueur ou en le faisant glisser sur la carte, ou en cliquant sur le bouton en forme de viseur pour utiliser la position actuelle de votre navigateur.
4. Vérifiez le nom du lieu sous la carte : c’est le nom que la photo reçoit quand vous enregistrez. Il indique **Nom du lieu indisponible** quand le serveur n’a pas de nom pour cet endroit (les coordonnées sont enregistrées quand même), et le dit quand les noms de lieux sont désactivés sur le serveur.
5. Cliquez sur **Enregistrer**.

La photo est géocodée immédiatement et ajoutée aux albums de lieux correspondants, sans nouvelle analyse. Le crayon n’est pas affiché sur les photos partagées publiquement. Si les cartes sont désactivées dans les paramètres du site, le volet de la carte est masqué, mais la recherche de noms de lieux, les coordonnées collées et « utiliser ma position actuelle » fonctionnent toujours. <Since version="1.5.0" /> Jusqu’à la version 1.4.0, la recherche de noms de lieux ne trouvait rien quand le Fournisseur de carte était OpenCage, Mapbox ou MapTiler.

Pour une photo sans localisation, la boîte de dialogue s’ouvre là où se trouve la photo géolocalisée la plus proche prise dans la journée qui l’entoure, ou sur une carte du monde s’il n’y en a pas. Le navigateur ne demande votre position que lorsque vous cliquez sur le bouton en forme de viseur. <Since version="1.4.0" /> Jusqu’à la version 1.3.0, il la demandait dès l’ouverture de la boîte de dialogue, et partait de Paris sans autorisation.

<Since version="1.4.0" /> Au-dessus de la zone de recherche, **Copier depuis une photo prise à proximité dans le temps** affiche jusqu’à 20 de vos photos qui ont une localisation et ont été prises dans la journée qui entoure celle-ci, les plus proches d’abord, chacune avec son lieu et le temps écoulé avant ou après sa prise. Cliquez sur l’une d’elles pour placer le marqueur sur sa localisation ; son nom de lieu s’affiche tout de suite. Pratique pour des photos d’appareil photo prises à côté d’un téléphone qui a enregistré le GPS.

### Définir la localisation de plusieurs photos {#setting-the-location-of-many-photos}

<Since version="1.4.0" /> Les photos d’un appareil photo sans GPS, les numérisations et les captures d’écran ont souvent besoin de la même localisation. Sélectionnez-les dans la chronologie ou sur n’importe quelle page de photos (ou utilisez **Tout sélectionner**), ouvrez le menu **⋮** des actions sur les photos et choisissez **Modifier les informations → Définir la localisation…** :

1. La boîte de dialogue indique combien des photos sélectionnées ont déjà une localisation. Par défaut, **Uniquement les _N_ photos sans localisation** est choisi, et seules celles-ci reçoivent la nouvelle ; choisissez **Les _N_ photos, en remplaçant leurs _M_ localisations** pour remplacer aussi les autres. La boîte de dialogue nomme alors les lieux qui seraient remplacés. Quand chaque photo sélectionnée a une localisation, l’enregistrement les remplace toutes, et la boîte de dialogue le dit.
2. Choisissez l’endroit comme pour une seule photo : recherche, coordonnées collées, clic sur la carte, position actuelle, ou clic sur une photo sous **Copier depuis une photo prise à proximité dans le temps** (vos photos géolocalisées prises dans la journée qui entoure la sélection).
3. Cliquez sur **Définir la localisation de N photos**.

Le nom du lieu est recherché une seule fois pour toutes. Chaque photo reçoit la position, ses albums de lieux et la recherche par lieu, et sa propre entrée dans l’historique des modifications ; la confirmation indique combien de photos ont reçu la localisation et combien ont gardé la leur. Si le nom du lieu ne peut pas être trouvé, les coordonnées sont enregistrées quand même et la confirmation le dit. Quand [Écrire les modifications dans les fichiers](./settings/index.md#metadata-options) est activé, la nouvelle localisation est écrite dans les fichiers ou les fichiers side-car des photos par une seule tâche en arrière-plan. Pour supprimer la localisation de photos, utilisez **Supprimer la localisation** sur chaque photo.

### Supprimer une localisation {#removing-a-location}

<Since version="1.4.0" /> Si une photo a une mauvaise localisation (un téléphone qui a réutilisé une position GPS périmée, une analyse qui a hérité de la position du scanner), ouvrez la boîte de dialogue **Choisir une localisation** et cliquez sur **Supprimer la localisation**, puis confirmez. La photo quitte la carte, ses albums de lieux et la recherche par lieu, et une nouvelle analyse ne ramène pas la localisation ; définissez de nouveau une localisation dans la même boîte de dialogue. Quand [Écrire les modifications dans les fichiers](./settings/index.md#metadata-options) est réglé sur **Enregistrer dans le fichier multimédia**, la localisation est aussi supprimée du fichier de la photo ; avec **Enregistrer dans un fichier sidecar**, elle est supprimée du fichier side-car, et une localisation enregistrée dans le fichier de la photo lui-même y reste. Avec **Désactivé**, le fichier de la photo n’est pas modifié. La boîte de dialogue indique ce qui s’applique. **Supprimer la localisation** n’est affiché que pour une photo qui en a une.

Si aucun nom de lieu ne peut être trouvé pour la nouvelle position (le géocodage inverse est désactivé, le fournisseur échoue ou limite le débit, ou l’endroit n’a pas d’adresse, comme la pleine mer), les nouvelles coordonnées sont quand même enregistrées. La photo perd alors le lieu qu’elle avait avant : elle quitte ses anciens albums de lieux, n’est plus trouvée en cherchant l’ancien nom de lieu, et le panneau d’informations affiche les coordonnées au lieu d’un nom de lieu. Quand la recherche a échoué, un avis indique que le nom du lieu n’a pas pu être trouvé ; quand elle a fonctionné mais qu’il n’y a pas de lieu à cet endroit, la confirmation le dit à la place. <Since version="1.4.0" /> Jusqu’à la version 1.3.0, la photo gardait dans ce cas l’ancien nom de lieu et les anciens albums, et la boîte de dialogue indiquait un simple succès.

## Dépannage {#troubleshooting}

### L’onglet Lieux est vide {#places-tab-is-empty}

1. **Vérifiez si les photos ont des données GPS** : ouvrez le panneau d’informations d’une photo et cherchez les coordonnées GPS
2. **Analysez les nouvelles photos** : si vous avez récemment ajouté des photos, lancez une **Analyse** depuis la page Bibliothèque
3. **Vérifiez le fournisseur de géocodage** : assurez-vous que votre fournisseur de géocodage est correctement configuré dans **Administration → Paramètres du site**. Un fournisseur commercial avec une clé API manquante ou invalide échoue en silence : l’analyse indique qu’elle a réussi, mais aucun nom de lieu n’est enregistré
4. **Analysez de nouveau après avoir corrigé le fournisseur** : allez dans **Bibliothèque → Analyser la bibliothèque** et cliquez sur **Analyser**. La tâche de géocodage qui suit recherche chaque photo dont la position n’a pas encore de nom de lieu, y compris celles dont la recherche a échoué auparavant, mais pas celles pour lesquelles le fournisseur n’a trouvé aucun lieu, comme la pleine mer. <Since version="1.4.0" /> Jusqu’à la version 1.3.0, elle ne recherchait que les photos ajoutées depuis la précédente exécution de géolocalisation, si bien qu’une **Réanalyse** complète était nécessaire
5. **Laissez le temps au géocodage de finir** : le géocodage s’exécute comme tâche en arrière-plan après l’analyse. Avec Nominatim sur une grande bibliothèque, cela peut prendre un certain temps, et les lieux continuent de se remplir après que l’analyse indique qu’elle est terminée : attendez avant de réanalyser

### Certaines photos n’affichent pas de localisation {#some-photos-dont-show-locations}

- Tous les appareils n’intègrent pas de données GPS dans les photos
- Les photos d’intérieur peuvent ne pas avoir de GPS précis
- Certains appareils photo demandent d’activer explicitement le GPS
- Vérifiez si les services de localisation étaient activés quand la photo a été prise

Une nouvelle analyse ne peut pas ajouter des coordonnées qui n’ont jamais été dans le fichier. Pour placer vous-même une telle photo, voir [Définir une localisation à la main](#setting-a-location-manually).

### Les tuiles de la carte ne se chargent pas {#map-tiles-not-loading}

- Vérifiez votre connexion internet
- Vérifiez **Administration → Paramètres du site → Fonds de carte**. S’il est réglé sur **Aucun**, les cartes sont désactivées volontairement
- Avec **PhotoPrism (par défaut)**, les tuiles viennent de `cdn.photoprism.app` et `maps.photoprism.app`
- Avec **OpenStreetMap**, elles viennent de `tile.openstreetmap.org` et `fonts.openmaptiles.org` à la place
- Assurez-vous que les domaines concernés ne sont pas bloqués par votre pare-feu ou votre bloqueur de publicités. Si les domaines de PhotoPrism sont inaccessibles, passer les **Fonds de carte** sur **OpenStreetMap** (ou sur **Aucun** pour masquer la carte) est une alternative

## Considérations de confidentialité {#privacy-considerations}

- Les coordonnées GPS des photos peuvent révéler des informations sensibles sur des lieux
- Quand vous partagez des photos, pensez à supprimer les données EXIF si la confidentialité est un souci
- LibrePhotos garde vos données de localisation privées au sein de votre instance
- Ouvrir une carte récupère les tuiles de la zone autour de vos photos, ce qui révèle leur position approximative au fournisseur de tuiles choisi. La mini-carte des informations de la photo zoome de près, si bien que les tuiles qu’elle demande situent assez précisément la localisation de cette photo
- Vous contrôlez cela avec **Fonds de carte** dans **Administration → Paramètres du site** : *PhotoPrism* (par défaut, tuiles de `cdn.photoprism.app` / `maps.photoprism.app`), *OpenStreetMap* (tuiles de `tile.openstreetmap.org`, ce qui déplace l’exposition vers un autre fournisseur sans la supprimer), ou *Aucun* pour désactiver entièrement l’affichage de la carte, si bien qu’aucune requête de tuiles tierces n’est faite
