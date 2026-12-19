---
title: "Rechercher avec l’API"
description: "Recherchez vos photos depuis un script : les paramètres de filtre et de tri du point d’accès de recherche."
---

Cette page s’adresse aux personnes qui écrivent des scripts. `GET /api/photos/searchlist/` recherche les photos comme le fait la [page de recherche](search.md). La façon de se connecter est expliquée dans [Authentification de l’API](api-authentication.md).

## Filtres {#filters-in-the-api}

Les filtres sont des paramètres de requête de `GET /api/photos/searchlist/`. Ils se combinent entre eux, avec les mots de recherche et avec le filtre de média (toutes les conditions doivent être remplies), et ils fonctionnent aussi sans mot de recherche : `/api/photos/searchlist/?camera=X-T5&iso_min=3200` liste toutes les photos prises avec cet appareil à 3200 ISO ou plus.

| Paramètre | Trouve les photos… |
|-----------|---------------|
| `camera` | prises avec ce modèle d’appareil, par exemple `X-T5` (le nom entier, majuscules ou minuscules) |
| `make` | prises avec un appareil de ce fabricant, par exemple `FUJIFILM` |
| `lens` | prises avec ce modèle d’objectif |
| `iso_min`, `iso_max` | dont la sensibilité ISO est dans cette plage |
| `aperture_min`, `aperture_max` | dont l’ouverture est dans cette plage, par exemple `aperture_min=1.4&aperture_max=2` |
| `focal_min`, `focal_max` | dont la focale est dans cette plage, en millimètres |
| `focal35_min`, `focal35_max` | dont la focale équivalente 35 mm est dans cette plage |
| <Since version="1.7.0" /> `shutter_min`, `shutter_max` | dont le temps de pose est dans cette plage, en secondes : `shutter_min=0.004&shutter_max=0.008` trouve de 1/250 s à 1/125 s. Une borne correspond à la valeur de l’appareil quelle que soit la façon dont elle a été arrondie, donc `shutter_max=0.016666666666666666` (1/60) trouve aussi une valeur enregistrée `0.0166666666666667` |
| `rating_min` | notées avec au moins ce nombre d’étoiles (de 1 à 5) |
| `taken_after`, `taken_before` | prises à partir de ce jour, ou jusqu’à ce jour inclus (`2024-03-01`) |
| `has_location` | avec des coordonnées GPS (`true`) ou sans (`false`, les mêmes photos que la page **Photos sans localisation**) |
| `file_type` | dont le fichier principal est une image (`image`) ou une vidéo (`video`), ou qui ont un fichier RAW (`raw`, les photos avec le badge RAW) |
| `extension` | dont le fichier principal a cette extension, par exemple `cr3` ou `.heic` |
| `person` | montrant cette personne. Répétez-le pour plusieurs personnes (`person=3&person=7`) afin de trouver les photos où elles apparaissent toutes ensemble |
| <Since version="1.9.0" /> `album`, `event` | dans cet album à vous, ou dans cet événement |
| <Since version="1.9.0" /> `place`, `user_place` | dans cet album de lieu, ou dans ce [lieu à vous](./places.md) |
| <Since version="1.9.0" /> `thing`, `tag` | montrant cet objet, ou avec cette étiquette |
| <Since version="1.9.0" /> `folder` | dans ce dossier ou l’un de ses sous-dossiers, sous la forme d’un chemin complet sur le serveur |
| <Since version="1.9.0" /> `no_album` | dans aucun de vos albums (`true`, les mêmes photos que la page **Hors album**) |
| <Since version="1.9.0" /> `no_timestamp` | sans date (`true`, les mêmes photos que la page **Sans horodatage**) |

Les plages incluent les deux bornes, et l’une ou l’autre peut être omise. Une photo qui n’a pas la valeur, par exemple une photo dont l’appareil n’a pas enregistré l’objectif, ne correspond jamais à un filtre sur cette valeur. Une valeur que le serveur ne peut pas lire, une plage dont la plus petite valeur est supérieure à la plus grande, une extension de fichier inconnue ou la personne de quelqu’un d’autre donnent une erreur qui nomme le paramètre, et non un résultat vide.

Le fabricant de l’appareil provient des données EXIF de la photo depuis la version qui suit la 1.3.0. Les photos analysées avant n’en ont pas tant que vous ne relancez pas une analyse, donc `make` ne les trouve pas encore.

`GET /api/search/metadata-values/?field=camera` liste les modèles d’appareil de vos photos avec le nombre de photos prises par chacun, les plus utilisés d’abord. `field=make` liste les fabricants et `field=lens` les objectifs. Choisissez-y une valeur de filtre pour être sûr qu’elle correspond.

Les actions groupées acceptent les mêmes paramètres dans leur `query` de sélection globale. Envoyez-y `show_all_stack_photos: true`, car la recherche liste toutes les photos d’une pile, pas seulement celle que montre la chronologie. Les mots de recherche eux-mêmes ne font pas partie d’une sélection globale : après une recherche avec des mots, l’application web envoie donc les photos listées à la place.

## Ordre {#order-in-the-api}

Le paramètre `sort` définit l’ordre des résultats. La valeur par défaut, `relevance`, liste les meilleures correspondances d’abord quand la recherche sémantique est activée, et les plus récentes d’abord quand elle est désactivée. `sort=newest` et `sort=oldest` ordonnent les mêmes correspondances par date (regroupées par jour quand la recherche sémantique est désactivée). `sort=largest` et `sort=smallest` renvoient une liste `results` à plat d’au plus 1 000 photos, quel que soit le réglage de la recherche sémantique, avec `count`, le nombre de toutes les correspondances. Quand la recherche sémantique est activée, les filtres sans mots renvoient aussi `count`, puisqu’ils listent au plus 5 000 photos.

## Photos semblables à une autre photo {#similar-photos-in-the-api}

Le paramètre `similar_to` prend l’`id` d’une photo et trouve les photos qui lui ressemblent le plus, comme le fait [Trouver des photos similaires](search.md#find-similar-photos). Ce doit être une photo que vous pouvez voir (la vôtre, une photo partagée avec vous ou une photo d’une bibliothèque partagée avec vous), sinon la réponse est une erreur 400 qui nomme `similar_to`. La réponse est toujours la liste à plat des résumés de photos. L’embedding de la photo et celui des mots, chacun ramené à une longueur de un, sont additionnés, et les photos sont classées selon leur similarité cosinus avec cette somme.
