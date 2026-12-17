---
title: "Statistiques et visualisation des données"
description: "Explorez votre bibliothèque de photos grâce à des visualisations interactives"
sidebar_position: 10
---

LibrePhotos comprend une section **Statistiques** avec plusieurs visualisations interactives qui vous aident à explorer les tendances de votre bibliothèque de photos. Elle ne figure pas dans la barre latérale : ouvrez-la avec **Voir les statistiques** en haut à droite de la page **Bibliothèque** (**Menu du compte > Bibliothèque**), ou appuyez sur `Ctrl+K` (`Cmd+K` sur macOS) et cherchez « Statistiques ». Vous pouvez aussi aller directement à `/statistics`. La page commence par les mêmes totaux que la page Bibliothèque, puis une barre d’onglets permet de passer d’une des six vues à l’autre : **Chronologie** (celle qui s’ouvre), **Appareils photo**, **Arborescence des lieux**, **Nuages de mots**, **Graphe social** et **Visages similaires**.

## Arborescence des lieux {#place-tree}

L’arborescence des lieux affiche tous les lieux de vos photos organisés en arbre hiérarchique, des pays jusqu’aux régions et aux villes. Elle vous donne une vue d’ensemble de tous les endroits où vous avez pris des photos.

- **Plusieurs dispositions** : passez de la disposition en arbre (horizontale ou verticale) à une disposition radiale
- **Style des liaisons** : faites passer les connecteurs de lignes courbes à des lignes en escalier ou droites
- **Développer / réduire** : cliquez sur un nœud pour développer ou réduire ses enfants
- **Déplacement** : faites glisser n’importe où sur le canevas pour vous déplacer dans l’arbre
- **Zoom** : faites défiler pour zoomer, ou utilisez les boutons de zoom avant / arrière / réinitialisation ; les raccourcis clavier `+`, `-` et `0` (réinitialiser) fonctionnent aussi
- **Survol** : survolez un nœud pour voir son nom complet et son nombre de photos

## Chronologie {#timeline}

La vue Chronologie propose trois graphiques qui montrent comment vos habitudes de prise de vue ont évolué au fil du temps :

### Nombre de photos par mois {#photo-count-per-month}

Un diagramme en barres qui montre combien de photos vous avez prises chaque mois. Il permet de repérer facilement les mois chargés (vacances, événements) par rapport aux périodes plus calmes.

### Photos par jour {#photos-per-day}

<Since version="1.7.0" />

Une carte de chaleur calendaire, comme un graphique de contributions : chaque colonne est une semaine et chaque case un jour, et plus la couleur est foncée, plus vous avez pris de photos ce jour-là. Elle montre une année civile à la fois, de janvier à décembre ; pour l’année en cours, les jours après aujourd’hui sont dessinés en cases au contour seul, pour que chaque année ait la même largeur et que les jours à venir ne ressemblent pas à des jours sans photos, et sur un grand écran l’année remplit la page. Le sélecteur d’année à côté du titre liste chaque année où vous avez des photos datées, y compris les années avant 2000, et commence par la plus récente. Les cinq nuances sont relatives à l’année affichée : le jour le plus chargé de l’année reçoit toujours la nuance la plus foncée, si bien qu’une année calme, même avec une seule photo, ressort quand même. Sans aucune photo datée, la section indique *Aucune photo datée pour l’instant*.

Seules comptent les photos que vous voyez dans votre bibliothèque : les photos masquées, celles de la corbeille et celles sans date sont écartées, de sorte qu’un clic sur un jour ouvre toujours les photos qu’il compte.

Survolez ou activez une case pour voir la date et son total, et cliquez sur un jour (ou appuyez sur `Enter` dessus) pour ouvrir les photos de ce jour dans la vue de recherche. Au clavier, les flèches gauche et droite avancent d’une semaine, haut et bas d’un jour, et `Home` et `End` sautent au premier et au dernier jour. Sur un écran étroit, les cases gardent une taille que l’on peut toucher et l’année défile latéralement, en commençant par sa dernière semaine, tandis que les noms des jours restent en place à gauche.

### Durée par lieu {#location-duration}

Une seule barre horizontale empilée qui couvre toute votre bibliothèque, disposée dans l’ordre chronologique. Chaque segment coloré est un séjour continu à un endroit, et la **largeur** du segment montre la durée de ce séjour. Survolez un segment pour voir le nom du lieu et la période, en mois et années, qu’il couvre ; la légende des couleurs en dessous liste chaque segment. Notez que chaque séjour a sa propre couleur : un lieu où vous êtes allé plus d’une fois apparaît donc plus d’une fois. C’est idéal pour voir d’un coup d’œil vos habitudes de voyage.

## Appareils photo {#cameras}

<Since version="1.7.0" />

La vue Appareils photo montre quels appareils et objectifs ont pris vos photos, et la répartition de vos réglages d’exposition. La recherche rapide (`Ctrl+K`) la trouve sous « Appareils photo ».

- **Appareils photo** et **Objectifs** : les modèles d’appareils et d’objectifs avec lesquels vos photos ont été prises, ceux qui ont le plus de photos en premier, les douze plus utilisés étant affichés jusqu’à ce que vous cliquiez sur **Tout afficher** (avec le nombre de modèles, et **Afficher moins** pour les replier). Les noms qui ne diffèrent que par la casse comptent pour un seul, comme la recherche les rapproche. Un appareil est compté avec son fabricant : le même nom de modèle de deux fabricants est donc listé deux fois. Quand certaines photos d’un modèle n’indiquent pas de fabricant (les photos analysées avant la 1.4.0 n’en ont pas tant que vous ne les réanalysez pas), le modèle est listé une seule fois avec toutes ses photos.
- **Graphiques d’exposition** : un diagramme en barres pour chacun de ces réglages : ISO, ouverture, focale, focale équivalente 35 mm et vitesse d’obturation. Les valeurs proches partagent une barre : les ISO 51 et 64 d’un téléphone, ou ses 1/121 s et 1/125 s, n’ont donc pas chacun la leur. ISO et ouverture par tiers de valeur (ISO 100, 125, 160, f/1.8, f/2, f/2.2), vitesses d’obturation par valeurs entières (1/250, 1/125, 1/60), et focales par tranches de millimètres (24–28 mm, 28–35 mm).

Chaque ligne et chaque barre ouvre la recherche dont son total est issu. Une ligne d’appareil recherche ce modèle, et son fabricant quand toutes les photos du modèle en indiquent un. Une barre recherche la plage de ses propres photos, de la valeur la plus basse à la plus haute qu’elles portent, de sorte que la recherche trouve exactement les photos que la barre compte. Sur un téléphone, un premier toucher sur une barre affiche son total et un second toucher sur la même barre ouvre la recherche.

`GET /api/camera-stats/` renvoie les mêmes listes pour vos propres photos (ni masquées, ni à la corbeille, ni manquantes). Chaque appareil et chaque objectif a un `label`, la `value` à rechercher et son `count`, un appareil aussi le `make` avec lequel chercher (vide quand la ligne compte le modèle quel que soit le fabricant). Chaque barre d’exposition a un `label`, son `count`, et les valeurs `min` et `max` de ses photos, prêtes pour les filtres de recherche `iso_min`/`iso_max`, `aperture_min`/`aperture_max`, `focal_min`/`focal_max`, `focal35_min`/`focal35_max` et `shutter_min`/`shutter_max` (vitesses d’obturation en secondes).

## Nuages de mots {#word-clouds}

Trois nuages de mots interactifs générés à partir de votre bibliothèque de photos :

| Nuage | Basé sur |
|-------|----------|
| **Lieux** | Noms de lieux issus du géocodage inverse (codes postaux et points d’intérêt écartés) |
| **Objets** | Ce qu’OpenCLIP a détecté dans vos photos. Ce sont aussi ces éléments qui alimentent vos albums d’objets. |
| **Personnes** | Noms des personnes reconnues dans vos photos |

Chaque nuage affiche au plus les 100 premiers termes, et les mots plus grands apparaissent plus souvent dans votre bibliothèque. **Cliquez sur un mot** pour rechercher les photos qui correspondent à ce terme.

## Graphe social {#social-graph}

Un graphe à forces qui montre les relations entre les personnes de vos photos. Chaque nœud représente une personne, et les arêtes relient les personnes qui apparaissent ensemble sur les mêmes photos.

- Les **nœuds** sont tous dessinés à la même taille et portent le nom de la personne ; le contour d’un nœud devient orange quand vous le survolez
- Les **arêtes** relient les personnes qui apparaissent ensemble sur au moins une photo : le graphe n’est pas pondéré, chaque nœud et chaque arête sont donc dessinés à la même taille
- **Faites glisser** les nœuds pour réorganiser la disposition
- **Zoomez** pour explorer les zones denses du graphe

C’est une façon amusante de voir qui apparaît ensemble sur les photos.

## Visages similaires {#face-clusters}

Un nuage de points de chaque visage détecté dans votre bibliothèque. Chaque point est un visage, positionné d’après une projection de son empreinte de visage, si bien que des visages qui se ressemblent se retrouvent proches : cela donne une vue d’ensemble de la façon dont la reconnaissance faciale a séparé les personnes.

- La **couleur** identifie la personne ; les visages sans nom sont dessinés en petits points gris
- **Survolez** un point pour voir l’aperçu du visage et le nom de la personne
- **Cliquez** sur un point pour ouvrir cette photo dans la visionneuse
- **Filtrer par personne** : cliquez sur un badge de nom au-dessus du graphique pour mettre en évidence les visages de cette personne et atténuer tous les autres. Les badges listent les personnes ayant le plus de visages détectés, plus **Tous** pour supprimer le filtre et **Pas encore reconnus** pour les visages qui ne sont pas encore attribués à quelqu’un (affiché seulement quand vous avez des visages sans nom). Cliquez de nouveau sur le badge actif pour le désélectionner.
- **Résumé** : les cartes sous le graphique indiquent combien de personnes ont été identifiées et le nombre total de visages du graphique.
- Utile pour repérer des erreurs de regroupement ou trouver des visages sans nom

<Since version="1.9.0" /> Dans le thème sombre, la puce **Tous** sélectionnée a un texte foncé sur son fond clair ; jusqu’à la 1.8.0, son texte blanc était illisible. Il en va de même pour chaque bouton ou badge plein dans une couleur à lui.
