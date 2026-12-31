---
title: "Recherche"
description: "Retrouvez vos photos avec la recherche instantanée, la recherche sémantique et la recherche de texte"
sidebar_position: 3
---

LibrePhotos propose plusieurs façons de parcourir votre bibliothèque de photos, de la navigation rapide au clavier à la recherche sémantique reposant sur l’IA.

## Le champ de recherche {#the-search-field}

<Since version="1.9.0" /> Cliquez sur le champ de recherche en haut de n’importe quelle page (**Rechercher des photos, personnes et lieux** ; sur un téléphone, il indique seulement **Rechercher**) et commencez à taper. Une liste s’ouvre sous le champ ; sur un téléphone, elle a la largeur de l’écran. Jusqu’à la version 1.8.0, un clic ouvrait plutôt le [spotlight](#spotlight-search-cmdk).

- **Vide**, la liste affiche vos dernières recherches et des pistes à explorer dans votre bibliothèque.
- **Pendant que vous tapez**, elle affiche les personnes, les lieux, les objets et les albums qui correspondent, et **Rechercher « … »** en haut.

Appuyez sur **Entrée** pour rechercher les mots, ou choisissez une suggestion pour ouvrir sa page. Les touches fléchées parcourent la liste, et **Échap** la ferme.

Cliquer à côté de la liste ne fait jamais perdre ce que vous avez tapé : les mots restent dans le champ jusqu’à ce que vous les effaciez avec la croix ou que vous choisissiez une suggestion. Après une recherche, le champ affiche ses mots, y compris quand vous y revenez avec le bouton Retour du navigateur.

Vos cinq dernières recherches sont conservées dans ce navigateur, séparément pour chaque utilisateur. **Effacer** à côté du titre les supprime.

L’icône de filtre à droite du champ trouve des photos sans aucun mot, voir [Filtres de recherche](#search-filters).

## Recherche instantanée, le spotlight (Cmd+K) {#spotlight-search-cmdk}

Le spotlight est une palette de commandes puissante qui vous donne un accès instantané à la recherche, à la navigation et aux actions, le tout au clavier.

### Ouvrir le spotlight {#opening-the-spotlight}

Appuyez sur l’un de ces raccourcis clavier pour ouvrir le spotlight :

| Raccourci | Plateforme |
|----------|----------|
| `Ctrl + K` | Windows / Linux |
| `Cmd + K` | macOS |
| `Ctrl + P` | Windows / Linux |
| `Cmd + P` | macOS |
| `/` | Toute plateforme |

:::note
`Ctrl + P` / `Cmd + P` ouvre le spotlight plutôt que la boîte de dialogue d’impression du navigateur. Utilisez le menu du navigateur si vous devez imprimer la page.
:::

<Since version="1.9.0" /> Fermer le spotlight garde ce que vous avez tapé, qui est donc encore là la fois suivante. Choisir quelque chose l’efface.

### Ce que vous pouvez faire {#what-you-can-do}

Le spotlight propose trois types d’actions :

#### Rechercher {#search}

Commencez à taper pour chercher dans toute votre bibliothèque :

- **Personnes** : chercher par nom de personne
- **Lieux** : chercher par nom de lieu
- **Objets** : chercher par objets détectés ou types de scènes
- **Albums d’utilisateur** : chercher dans les noms de vos albums
- **Texte libre** : chercher dans les légendes et les métadonnées des photos

Choisissez « Rechercher [votre requête] » pour lancer une recherche complète et voir tous les résultats correspondants.

#### Navigation {#navigation}

Passez rapidement à n’importe quelle page de LibrePhotos :

- Photos, Albums, Mes albums, Personnes, Lieux, Objets, Tags, Événements, Dossiers
- Souvenirs, Favoris, Masquées, Archives, Vidéos, Captures d’écran, Documents, Corbeille, Ajoutées récemment, Photos sans horodatage, Photos sans localisation, photos hors album
- <Since version="1.4.0" /> Filtrer les photos : la page de recherche avec des [filtres](#search-filters) et sans mots
- Partage, Nommer les personnes (la page Visages), Statistiques, et ses sous-pages Arbre des lieux, Nuages de mots, Chronologie, Graphe social et Visages similaires
- Paramètres, Profil, Bibliothèque, Administration

Paramètres et Profil proposent aussi des raccourcis par mots-clés : taper par exemple `password`, `language`, `clustering`, `metadata` ou `caption` fait apparaître des entrées comme Changer le mot de passe, Changer de langue, Paramètres des personnes, Fichiers, favoris et fuseau horaire, et Légendes. <Since version="1.8.0" /> Chacune ouvre la partie de la page qu’elle nomme, même quand cette partie est sous **Avancé**.

#### Actions {#actions}

Lancez directement des actions courantes depuis le spotlight :

- **Analyser les photos** / **Réanalyser toutes les photos** : lancer une analyse des photos
- **Trouver plus de photos de ces personnes** / **Détecter les visages dans les photos** : lancer la reconnaissance des visages
- **Générer les albums d’événements** : regrouper les photos en événements
- **Supprimer les photos manquantes** : nettoyer les fichiers manquants
- **Activer ou désactiver le mode sombre** : passer du mode clair au mode sombre

## Pendant que vos photos sont préparées {#while-your-photos-are-being-prepared}

<Since version="1.8.0" /> La recherche ne peut trouver que les photos que LibrePhotos a lues et examinées. Tant que ce n’est pas terminé, par exemple pendant la première analyse ou le téléchargement des modèles, une recherche par mots affiche **Vos photos sont encore en préparation** et l’avancement, au-dessus des résultats et à la place de « Aucune photo correspondante ». Les résultats se complètent tout seuls à la fin. Avec des [filtres](#search-filters), le même avis se trouve au-dessus des résultats et **Effacer les filtres** reste en place. Analyser ou reconnaître de nouveau une bibliothèque déjà consultable n’affiche aucun avis. Si les modèles manquent, il indique **LibrePhotos ne peut pas encore reconnaître vos photos**, avec **Réessayer** après un téléchargement qui a échoué et **Télécharger maintenant** quand aucun n’a été lancé.

## Recherche de texte {#text-search}

Quand vous lancez une recherche (depuis le spotlight ou la barre de recherche), LibrePhotos cherche dans plusieurs champs :

- Les légendes des photos (générées par l’IA et manuelles)
- Les noms des personnes
- Les noms de lieux (issus du géocodage inverse)
- Les mots-clés et tags intégrés à la photo (XMP `Subject` et IPTC `Keywords`, y compris dans les fichiers annexes `.xmp`), par exemple les tags appliqués dans Lightroom ou digiKam
- Les chemins de fichiers
- Les informations sur l’appareil photo et l’objectif
- Le type de fichier
- Le texte reconnu dans la photo, quand la [reconnaissance de texte](./text-recognition.md) est activée et a lu la photo (reçus, panneaux, captures d’écran)
- Les fragments de date au format ISO (par exemple `2024`, `2024-01`, `2024-01-15`) : l’horodatage est comparé comme du texte brut, les noms de mois ou de jours comme « janvier » ou « jeudi » ne correspondent donc pas

Chaque mot de votre requête doit correspondre, pas forcément dans le même champ : chercher `beach sunset` ne renvoie que les photos où `beach` et `sunset` apparaissent quelque part dans le texte indexé (légende, nom de personne, lieu, chemin de fichier, appareil photo, etc.). Les virgules séparent les mots comme les espaces. Pour chercher une expression exacte, mettez-la entre guillemets : `"golden gate bridge"` ne correspond qu’aux photos contenant toute cette expression.

Les accents et la casse n’ont pas d’importance, dans les deux sens : `Zurich` trouve des photos prises à Zürich, `café` trouve une légende qui dit « cafe », et `Lodz` trouve « Łódź ». Cela couvre tout ce qui est dans la liste ci-dessus sauf la date, ainsi que vos tags. Le texte trouvé dans les photos par OCR est toujours comparé tel qu’il est écrit. Les suggestions du spotlight ignorent les accents de la même façon.

<Since version="1.8.0" /> Vous avez trouvé la photo et il vous faut son fichier ? Ouvrez-la et choisissez **Afficher dans l’Explorateur de fichiers** (**Afficher dans le Finder** sur un Mac) dans le menu ⋮, ou **Télécharger** là où cet élément n’existe pas. Voir [Afficher le fichier d’une photo dans son dossier](./photo-details.md#show-in-folder).

<Since version="1.9.0" /> La barre au-dessus des résultats les restreint par personne, appareil photo, date et plus encore (voir [Filtres de recherche](#search-filters)). Jusqu’à la version 1.8.0, l’en-tête avait pour cela un bouton de média et un bouton **Filtres**.

Avec la [recherche sémantique](#semantic-search) activée (par défaut), les résultats forment une seule liste avec les meilleures correspondances d’abord ; désactivée, ils sont regroupés par date, comme dans la vue chronologique principale.

<Since version="1.7.0" /> Le bouton **Trier** de l’en-tête choisit l’ordre des résultats : **Meilleure correspondance**, **Plus récents d’abord**, **Plus anciens d’abord**, **Fichiers les plus lourds d’abord** ou **Fichiers les plus légers d’abord**. Avec la recherche sémantique activée, une recherche avec des mots commence sur **Meilleure correspondance** ; sinon, les résultats suivent votre [ordre des photos](./viewing-photos.md#photo-order). Un tri que vous choisissez est mémorisé dans ce navigateur, et **Rétablir la valeur par défaut** revient en arrière. Avec la recherche sémantique activée, les photos sans date viennent en dernier dans les deux ordres de date. Comme le bouton Trier décide, les options d’affichage des résultats n’ont pas d’**Ordre**.

Les deux ordres de taille listent les correspondances par taille de fichier dans une seule liste plate au lieu de les regrouper par jour, une façon de trouver ce qui prend le plus de place. Ils demandent un terme de recherche ou un filtre : sur la page de recherche sans l’un ni l’autre, la page Explorer reste affichée. Dans un ordre de taille, chaque vignette affiche la taille du fichier (un fichier dont la taille n’est pas encore connue n’en affiche aucune et vient en dernier), et au plus les 1 000 correspondances les plus lourdes ou les plus légères sont listées ; quand il y en a davantage, le nombre sous le titre l’indique, par exemple *4 250 photos · 1 000 plus lourdes affichées*. <Since version="1.8.0" /> Tant qu’il y en a davantage, la barre de sélection propose **Sélectionner les photos chargées** à la place de **Tout sélectionner** et indique *1 000 sur 4 250 sélectionnées* : une action comme **Placer dans la corbeille** ne prend que les photos listées. Le même tri se trouve sur la [page Vidéos](./viewing-photos.md#videos-only).

## Filtres de recherche {#search-filters}

Une recherche peut être restreinte par les personnes présentes sur la photo, l’appareil photo, le jour, le lieu et plus encore, avec des mots ou sans.

### Filtrer sans mots {#filter-without-words}

<Since version="1.9.0" /> Cliquez sur l’icône de filtre à droite du [champ de recherche](#the-search-field). Choisissez un groupe à gauche, par exemple **Objectif**, et une valeur à droite : la page de recherche s’ouvre avec les photos prises avec cet objectif. Sur un téléphone, les groupes s’ouvrent dans une feuille depuis le bas de l’écran. Jusqu’à la version 1.8.0, les filtres n’étaient que sur la page de recherche.

Ouverte sur un album, une personne, un lieu, un objet, un tag, un dossier ou une liste comme **Favoris**, la recherche ne couvre que les photos de cette page. La barre de filtres nomme alors la page, et sa croix étend la recherche à toute votre bibliothèque. Un album que quelqu’un a partagé avec vous ne peut pas être cherché seul : là, la recherche couvre votre bibliothèque.

**Filtrer les photos** dans le spotlight et l’adresse `/search/` ouvrent la page de recherche sans aucun filtre.

### La barre de filtres {#the-filter-bar}

<Since version="1.9.0" /> La barre au-dessus des résultats a un bouton par groupe. Un groupe utilisé est bleu et nomme sa valeur ; cliquez dessus pour changer la valeur, ou sur sa croix pour la retirer.

- **Personnes** : une ou plusieurs personnes, jusqu’à 20. Avec plusieurs, vous obtenez les photos où elles sont toutes ensemble.
- **Appareil photo** et **Objectif** : ceux de vos propres photos, les plus utilisés d’abord, avec le nombre de photos de votre bibliothèque que chacun a prises.
- **Date** : à partir d’un jour et jusqu’à un jour, **Cette année**, **L’année dernière**, **12 derniers mois**, ou **Sans date**.
- **Localisation** : l’un des lieux de vos photos, **Avec localisation** ou **Sans localisation**.
- **Type** : **Photos**, **Vidéos**, **Captures d’écran**, **Documents**, **Favoris** (sauf si vous notez avec des étoiles) ou **Hors album**.

**Plus** ouvre le reste sur le côté, ou dans une feuille sur un téléphone. Le nombre qui s’y affiche indique combien de ces filtres sont utilisés :

- **Exposition** : ISO, ouverture, focale, focale équivalente 35 mm et <Since version="1.7.0" /> vitesse d’obturation, chacune avec une valeur minimale et une valeur maximale (l’une ou l’autre peut rester vide). Une valeur s’applique quand vous quittez le champ ou appuyez sur Entrée. Tapez une vitesse d’obturation comme l’affiche l’appareil photo, `1/250` ou `2 s` (ou `0.5` seconde) ; la plus basse est la plus rapide. Des raccourcis règlent en un clic des plages courantes d’ISO, de focale et de vitesse d’obturation ; ceux de la vitesse d’obturation sont *1/500 s ou plus rapide*, *1/500–1/60 s*, *1/60–1 s* et *1 s ou plus longue*. <Since version="1.9.0" /> Appliquer une valeur laisse le curseur où il est, donc **Tab** passe au champ suivant.
- **Note** : avec des notes en étoiles, le nombre minimal d’étoiles qu’une photo doit avoir.
- **Fichier** : la marque de l’appareil photo, **Avec un fichier RAW** (trouve aussi les fichiers RAW associés à un JPEG) et l’extension du fichier principal, par exemple `cr3`.

Chaque changement s’applique immédiatement. **Tout effacer** retire tous les filtres mais garde vos mots. Les filtres font partie de l’adresse de la page : vous pouvez donc mettre une recherche filtrée en favori ou la partager, et Retour annule le dernier changement. Si un filtre ne peut pas être appliqué, par exemple une personne supprimée entre-temps, la page l’indique et propose d’effacer les filtres.

Sélectionner tous les résultats puis agir dessus (mettre en favori, masquer, taguer, partager, ajouter à un album, télécharger, placer dans la corbeille) agit exactement sur les photos que la recherche a listées.

## Recherche sémantique {#semantic-search}

La recherche sémantique utilise l’IA (des embeddings CLIP) pour trouver des photos d’après leur sens plutôt qu’une correspondance exacte du texte. Elle comprend le concept qui se cache derrière votre requête, et ces correspondances s’ajoutent aux résultats normaux de la recherche de texte au lieu de les remplacer : une recherche renvoie donc à la fois les photos dont les légendes ou les métadonnées contiennent vos mots et les photos qui ressemblent simplement à ce que vous avez décrit. De ce fait, un résultat peut ne pas contenir tous les mots de votre requête.

Par exemple, chercher « coucher de soleil sur la plage » trouvera des photos qui ressemblent à un coucher de soleil sur une plage, même si aucun de ces mots n’apparaît dans les métadonnées ou la légende de la photo.

### Comment les résultats sont classés {#how-results-are-ranked}

<Since version="1.7.0" /> Avec la recherche sémantique activée, une recherche lit vos mots en trois étapes :

1. **Les dates, les personnes et les lieux deviennent des filtres.** Une année (`2022`), un mois ou une saison avec ou sans année (`October 2026`, `summer 2022`, `Dezember 2020`), *cette année* ou *l’année dernière*, le nom d’une personne que vous avez nommée, et le nom de l’un de vos [lieux](./places.md) ou d’un lieu auquel une photo a été géocodée (`Berlin`, `Provence`, `Zurich`) restreignent les résultats à ces photos. <Since version="1.10.0" /> La ponctuation dans le nom d’une personne (un trait d’union, une apostrophe, un point) n’a pas d’importance : `Jean Luc` et `Jean-Luc` trouvent la même personne. `sea in France` cherche *sea* parmi les photos prises en France ; `Halloween 2022` cherche *Halloween* parmi les photos de 2022. Une requête qui n’est qu’une date, une personne ou un lieu liste ces photos, les plus récentes d’abord et les photos sans date en dernier. Comme beaucoup de photos n’ont pas de localisation (la plupart des appareils photo n’en enregistrent pas), les photos du lieu viennent en premier et la même recherche sans le lieu suit, si bien que `beach in Tenerife` trouve quand même plus bas les photos de plage d’un appareil sans GPS. Quand le lieu a déjà 10 photos ou plus dans les résultats, cette seconde recherche n’ajoute que les photos qui correspondent aux mots, ou qui correspondent par le sens nettement mieux que le seuil habituel : `lake in Zurich` sans aucune photo de lac prise à Zurich liste donc les photos de Zurich et quelques correspondances proches d’ailleurs plutôt que cent lacs.
2. **Le reste est comparé comme des mots.** Chaque mot doit apparaître comme un mot entier (un pluriel compte : `dogs` trouve *dog*), et l’endroit où il apparaît décide de son poids : le nom d’une personne compte le plus, puis le lieu, les objets et vos tags, les légendes, le texte de la photo, et enfin tout le reste, comme le chemin du fichier. Ainsi, `car` ne trouve plus un dossier appelé *cartes*, et une photo de *Berlin* se classe avant une photo dont le chemin contient ce mot.
3. **Le reste est aussi comparé par le sens**, par le modèle CLIP. Les mots d’une autre langue sont cherchés dans les noms traduits des objets que LibrePhotos détecte (les mêmes traductions que celles de la page Objets), si bien que `Strand`, `plage` ou `spiaggia` cherchent *beach*. Le mot d’origine correspond toujours aux légendes et aux textes de cette langue. <Since version="1.7.0" /> Le modèle lit les mots deux fois, tels que vous les avez tapés et sous la forme *a photo of …*, et cherche les photos proches des deux : une seule formulation passe à côté de photos que l’autre trouve.

Les deux listes sont fusionnées par rang (fusion de rangs réciproques) : une photo bien placée dans les deux vient en premier, et une photo trouvée d’une seule façon apparaît quand même. Les correspondances par le sens dont la similarité avec la requête est très faible sont écartées.

<Since version="1.7.0" /> Une bibliothèque que quelqu’un [partage avec vous](./sharing.md#a-library-shared-with-you) et que vous affichez dans votre chronologie est cherchée de la même façon : toujours par le sens, et par les mots uniquement dans ce que son propriétaire partage (les objets toujours ; les lieux, les noms de personnes, les légendes et les appareils photo avec leurs interrupteurs). Ses correspondances sont classées avec les vôtres, si bien qu’une meilleure correspondance de sa bibliothèque passe avant une plus faible de la vôtre.

### Activer la recherche sémantique {#enabling-semantic-search}

<Since version="1.7.0" /> La recherche sémantique est activée par défaut, sur **Jusqu’à 100**, et la mise à jour l’active pour tous les utilisateurs qui l’avaient désactivée.

Elle repose sur les embeddings CLIP, que LibrePhotos calcule pour vos photos pendant une analyse, plus un index de similarité construit à partir de ces embeddings. Pour la modifier :

1. Allez dans **Paramètres** et ouvrez **Avancé** sous **Personnes, objets et recherche**
2. Trouvez le paramètre **Photos qui ressemblent seulement à ce que vous cherchez**
3. Choisissez **Jusqu’à 100**, **Jusqu’à 50** ou **Jusqu’à 10** (le nombre maximal de correspondances par le sens qu’une recherche ajoute), ou **Aucune** pour chercher uniquement par les mots, avec des résultats regroupés par date.

Activer le paramètre met aussi en file d’attente une tâche en arrière-plan qui calcule les embeddings CLIP des photos qui n’en ont pas encore, puis construit l’index de similarité. Les résultats sémantiques n’apparaissent qu’une fois cette tâche terminée, ce qui peut prendre un certain temps sur une grande bibliothèque dont aucune photo n’a encore été traitée. Le service de similarité d’images conserve l’index sur le disque sous `protected_media/similarity/`, il survit donc à un redémarrage de ce service, et il est reconstruit automatiquement à chaque démarrage du conteneur backend. La première requête après un moment sans recherche peut prendre un instant, le temps que le modèle CLIP se recharge, puis les requêtes sont rapides.

:::tip
La tâche de calcul des **embeddings CLIP** doit être terminée pour que la recherche sémantique fonctionne. Elle s’exécute automatiquement pendant l’analyse des photos, ou vous pouvez la lancer à la main depuis la page Bibliothèque.
:::

### Quel modèle cherche {#which-model-searches}

Un seul modèle transforme les photos et les requêtes en embeddings et détecte les objets de vos photos : [OpenCLIP](https://huggingface.co/laion/CLIP-ViT-B-32-DataComp.XL-s13B-b90K) ViT-B/32, entraîné par LAION sur DataComp-XL et publié sous licence MIT. La détection des objets d’une photo fournit son embedding de recherche dans le même passage : une analyse n’exécute donc qu’un modèle de vision par photo. Il n’y a rien à choisir dans les paramètres.

### Comment ça marche {#how-it-works}

1. Pendant l’analyse, LibrePhotos calcule un embedding CLIP pour chaque photo : une représentation numérique du contenu visuel de l’image
2. Quand vous cherchez, les mots qui restent après les dates, les personnes et les lieux (en anglais, voir plus haut) sont convertis en embedding CLIP
3. Le service de similarité d’images classe vos photos par similarité cosinus avec lui, les meilleures d’abord (`POST /search/` avec `"metric": "cosine"` et `"with_scores": true` renvoie aussi les scores ; la métrique par défaut `ip`, le produit scalaire brut, sert toujours les photos similaires)
4. Ce classement est fusionné avec les correspondances de mots comme décrit dans [Comment les résultats sont classés](#how-results-are-ranked), et la liste fusionnée est renvoyée avec la meilleure correspondance d’abord

## Trouver des photos similaires {#find-similar-photos}

<Since version="1.7.0" /> Pour chercher à partir d’une photo plutôt que de mots, ouvrez-la dans la visionneuse et choisissez **Trouver des photos similaires** dans le menu ⋮ (**Plus d’actions**). La page de recherche liste vos photos qui lui ressemblent le plus, la meilleure correspondance d’abord, la photo elle-même exclue. Les photos des bibliothèques [partagées avec vous](./sharing.md#a-library-shared-with-you) et affichées dans votre chronologie sont incluses, comme dans toute recherche. Cela fonctionne que la [recherche sémantique](#semantic-search) soit activée ou non ; désactivée, jusqu’à 100 photos sont listées.

La photo apparaît dans la [barre de filtres](#search-filters), **Comme cette photo**, avec une petite image. Sa croix la retire, et **Tout effacer** la retire avec les filtres. Le bouton **Trier** et les filtres fonctionnent avec elle. Les mots aussi, par l’adresse de la page : `/search/beach?similar_to=<id>` classe les photos à la fois selon leur ressemblance avec la photo et selon leur correspondance avec *beach* (comme mots et par le sens), si bien que les photos de plage qui ressemblent le plus à la vôtre viennent en premier, et une date, une personne ou un lieu dans les mots restreint la liste comme d’habitude. Une nouvelle recherche depuis le champ de recherche repart sans la photo. Une photo qui n’a pas encore d’embedding de recherche (un nouvel envoi avant l’exécution de sa tâche d’embedding) ne trouve rien seule.

## Photos similaires {#similar-photos}

Quand vous regardez une photo dans la visionneuse, la section **Photos similaires** de la barre latérale affiche des photos visuellement similaires de votre bibliothèque. Elles sont trouvées avec la même technologie d’embedding CLIP que la recherche sémantique.

Cliquez sur une photo similaire pour y aller directement. La section montre les quelques plus proches ; [Trouver des photos similaires](#find-similar-photos) les liste toutes, la meilleure correspondance d’abord. C’est utile pour :

- Trouver des photos de la même scène ou du même événement
- Découvrir des contenus visuellement proches
- Repérer des doublons potentiels

## Chercher depuis un script {#search-from-a-script}

La recherche a une API avec les mêmes filtres et les mêmes ordres, voir [Rechercher avec l’API](search-api.md).

## Versions antérieures {#earlier-versions}

En quoi les anciennes versions différaient, les plus récentes d’abord.

**Jusqu’à la version 1.7.0**

- [Navigation](#navigation) : un mot-clé comme `password` ouvrait le haut de la page Paramètres au lieu de la partie qu’il nomme.
- [Recherche de texte](#text-search) : dans un ordre de taille, **Tout sélectionner** pour un filtre sans mots prenait aussi les correspondances qui n’étaient pas listées.

**Jusqu’à la version 1.6.0**

- [Comment les résultats sont classés](#how-results-are-ranked) : les correspondances d’une bibliothèque partagée avec vous venaient après toutes les vôtres, par les mots uniquement.
- [Activer la recherche sémantique](#enabling-semantic-search) : la recherche sémantique était désactivée par défaut, et ses correspondances revenaient dans un ordre quelconque.

**Jusqu’à la version 1.4.0**

- [Filtres de recherche](#search-filters) : pendant que vous tapiez le nom d’une personne, les correspondances restaient dans l’ordre des noms.

**Jusqu’à la version 1.3.0**

- [Recherche de texte](#text-search) : une recherche devait écrire chaque accent. La mise à niveau prépare une fois les photos existantes, pendant la migration de la base de données.

**Jusqu’à la version 1.2.x**

- [Quel modèle cherche](#which-model-searches) : LibrePhotos cherchait avec CLIP ViT-B/32 et trouvait les objets avec un autre modèle. Après la mise à niveau, une tâche **Calculer les embeddings CLIP** relit chaque photo une fois de plus avec OpenCLIP en arrière-plan et retrouve ses objets ; rien n’est supprimé d’abord. Tant qu’elle n’est pas terminée, la recherche sémantique, les photos similaires et les albums d’objets couvrent les photos converties jusqu’ici.
