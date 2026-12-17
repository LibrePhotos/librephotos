---
title: "Importer un export Google Takeout"
description: "Importez votre bibliothèque Google Photos dans LibrePhotos avec ses dates, ses lieux et ses descriptions"
sidebar_position: 13.5
---

<Since version="1.4.0" /> Jusqu’à la version 1.3.0, LibrePhotos ignorait les fichiers JSON d’un export Google Takeout : les photos dont les propres métadonnées étaient incomplètes se retrouvaient donc sans date, sans lieu ni description.

[Google Takeout](https://takeout.google.com) exporte votre bibliothèque Google Photos sous forme de fichiers zip. À côté de chaque photo ou vidéo, il place un petit fichier JSON avec ce que Google Photos savait à son sujet : quand elle a été prise, où, et la description que vous lui aviez donnée là-bas. Dans beaucoup de fichiers exportés, une partie de ces informations manque dans leurs propres métadonnées : les captures d’écran et les images enregistrées depuis d’autres applications ne les ont jamais eues, et un lieu ou une date que vous avez modifié dans Google Photos n’existe que dans le JSON.

LibrePhotos lit ces fichiers JSON pendant l’analyse. Il ne modifie jamais vos photos : le JSON est une source de plus, de priorité la plus basse, à côté des métadonnées du fichier lui-même.

## Importer un export {#importing-an-export}

1. Exportez **Google Photos** depuis [Google Takeout](https://takeout.google.com) et téléchargez tous les fichiers zip de l’export.
2. Décompressez-les tous dans un même dossier de votre bibliothèque (le dossier d’analyse de votre utilisateur, voir [Gestion de la bibliothèque](./library.md)), par exemple `Takeout`. Gardez chaque fichier JSON à côté de sa photo : LibrePhotos trouve le JSON grâce à son nom et à son dossier.
3. Lancez **Analyser** sur la page **Bibliothèque**.

Vous n’avez pas besoin de lancer d’abord un outil qui copie les valeurs du JSON dans les fichiers.

## Ce qui est lu {#what-is-read}

| Dans LibrePhotos | Depuis le JSON | Quand |
| --- | --- | --- |
| Date et heure | `photoTakenTime` | Quand aucune des balises du fichier ne contient de date. L’heure du JSON est en UTC et s’affiche dans le fuseau horaire de la position de la photo, ou dans votre **Fuseau horaire** quand elle n’en a pas (voir [Règles de date](#the-date-rules)). Elle l’emporte sur une date dans le nom du fichier. |
| Lieu | `geoData`, sinon `geoDataExif` | Quand le fichier n’a pas de position GPS. Une position `0, 0`, que Google écrit pour « aucun lieu », est ignorée. Le nom du lieu est ensuite recherché comme pour n’importe quelle photo. |
| Altitude | l’altitude de la même position | Avec le lieu issu du JSON. |
| Légende | `description` | Quand le fichier n’a pas de description à lui (XMP, IPTC et EXIF passent d’abord). Elle devient la légende comme le fait une description dans le fichier, voir [Comment une nouvelle analyse traite vos modifications](./exif-data.md#how-a-rescan-treats-your-edits). |

Un lieu ou une légende que vous avez définis dans LibrePhotos est conservé, comme pour n’importe quelle photo. Les albums, les personnes, les favoris et les autres champs du JSON ne sont pas lus. Un fichier JSON de plus de 512 Ko ou qui n’est pas du JSON valide est ignoré avec un avertissement dans les journaux, et l’analyse continue. Un JSON sans `photoTakenTime`, comme le `metadata.json` d’un album, n’est pas le JSON d’une photo et est ignoré.

## Comment le JSON est trouvé {#how-the-json-is-found}

Google nomme le JSON d’après le fichier, et LibrePhotos suit sa façon de nommer :

- `IMG_1234.jpg.json`, ou `IMG_1234.jpg.supplemental-metadata.json` dans les exports plus récents ;
- pour un nom de fichier long, le nom avant `.json` est coupé à 46 caractères, par exemple
  `IMG_20180214_171835513.jpg.supplemental-metada.json` ou `PXL_20230715_181512345.PORTRAIT.ORIGINAL-01.jp.json` ;
- pour un second fichier du même nom, `IMG_1234(1).jpg`, le numéro passe à la fin :
  `IMG_1234.jpg(1).json` ;
- une copie modifiée, `IMG_1234-edited.jpg`, utilise le JSON de l’original, `IMG_1234.jpg.json`.

Un fichier dont le JSON ne peut pas être distingué de celui d’un autre fichier (deux noms longs que Google a coupés au même texte) n’en reçoit aucun, pour qu’aucune photo ne prenne la date d’une autre.

## Modifier le JSON plus tard {#changing-the-json-later}

Une analyse relit une photo quand son JSON a été modifié ou ajouté après la dernière analyse (d’après sa date de modification), comme pour un fichier annexe XMP. La décompression conserve les dates qu’avaient les fichiers dans l’export, donc un JSON décompressé plus tard peut paraître plus ancien que cette analyse. Pour relire tous les JSON, utilisez **Réanalyser** (la flèche à côté de **Analyser**). Les fichiers JSON ne sont pas des photos : ils n’apparaissent pas dans votre bibliothèque et ne comptent pas comme des erreurs.

## Les règles de date {#the-date-rules}

La date du JSON est lue par deux [règles de date](./settings/date-rules.md#the-different-rule-types), juste avant la règle du nom de fichier :

- « Google Takeout JSON capture time in UTC + figure out timezone using GPS coordinates » (ID 20) ;
- « Google Takeout JSON capture time in user default timezone (can't find out actual timezone) » (ID 21).

Les nouveaux comptes les ont. Après la mise à jour, un compte dont la liste de règles est encore celle par défaut de sa version de LibrePhotos les reçoit aussi ; une liste que vous avez modifiée (règles ajoutées, retirées ou déplacées) reste comme vous l’avez réglée : ajoutez les deux règles avec **Ajouter une règle**, ou utilisez **Rétablir les valeurs par défaut**. Pour les photos que vous avez analysées avant, utilisez [Appliquer les règles de date aux photos existantes](./settings/date-rules.md#applying-the-rules) pour les dates, ou **Réanalyser** pour les dates, les lieux et les légendes.
