---
title: "Données Exif"
description: "Quelles métadonnées LibrePhotos lit dans vos photos et leurs fichiers sidecar XMP, et ce qu’il y réécrit"
sidebar_position: 18
---

LibrePhotos lit les métadonnées d’une photo avec [ExifTool](https://exiftool.org) quand il analyse la
photo : dans le fichier lui-même et dans les fichiers sidecar XMP qui se trouvent à côté. Ce que vous modifiez dans LibrePhotos
(une date, une légende, des tags, un lieu, une note, une rotation, les personnes d’une photo) est enregistré dans la
base de données de LibrePhotos. Avec **Paramètres → Photos → Avancé → Écrire les modifications dans les fichiers** réglé sur
**Enregistrer dans un fichier sidecar** ou **Enregistrer dans le fichier multimédia**, certaines de ces modifications sont aussi réécrites, pour que d’autres
applications les voient.

Les noms de tags de cette page sont ceux d’ExifTool. Un groupe de famille 0 comme `XMP:` correspond à tous les espaces de noms
XMP, un groupe de famille 1 comme `XMP-dc:` à l’un d’entre eux. Pour voir ce que contient un fichier, lancez
`exiftool -G1 -a -s photo.jpg`. Certains noms diffèrent de la norme EXIF : ExifTool appelle l’ISO
`EXIF:ISO` (et non `ISOSpeedRatings`), la focale équivalente 35 mm `EXIF:FocalLengthIn35mmFormat` (et non
`FocalLengthIn35mmFilm`) et le tag EXIF `DateTime` `EXIF:ModifyDate`.

:::info
<Since version="1.4.0" /> Une grande partie de cette page est nouvelle. Jusqu’à la 1.3.0 :

- le réglage s’appelait **Synchroniser les métadonnées sur le disque**. Il écrivait les notes, dates, régions de visages
  et rotations, mais jamais les légendes, les lieux ni les tags, et les rotations n’arrivaient jamais dans un sidecar.
  Dans un original HEIC, AVIF ou RAW, il écrivait une mauvaise orientation, souvent la rotation opposée ;
- une analyse réécrivait sur le disque une note trouvée dans un fichier, ce qui, en mode sidecar, créait un `.xmp`
  ne contenant que cette note (sans gravité, sauf si la note est modifiée plus tard dans l’original par
  une autre application) ;
- une écriture allait toujours vers `IMG.xmp`, même à côté d’un `IMG.jpg.xmp` existant, et une écriture en échec
  ressemblait à une réussite ;
- les régions de visages des photos pivotées étaient écrites au mauvais endroit, ajouter des noms de personnes remplaçait les
  mots-clés de la photo, et supprimer un visage laissait sa région dans le fichier ;
- la date, la position et l’appareil d’un sidecar (ses propriétés `exif:`, `tiff:` et `exifEX:`) et le
  sidecar du fichier RAW ou vidéo d’une photo n’étaient pas lus, pas plus que les légendes IPTC et EXIF, le
  titre, l’auteur et le copyright, les mots-clés `PersonInImage` et `HierarchicalSubject`, le fabricant
  de l’appareil et de l’objectif, le numéro de série et les autres champs d’exposition, l’altitude, ni la date et
  l’appareil des vidéos MKV, WebM et de téléphone ;
- les vitesses d’obturation plus rapides qu’environ 1/2000 s étaient enregistrées comme `0`, et les photos et vidéos tournées
  d’un quart de tour par leur orientation étaient enregistrées à leur taille non tournée (la mise à jour corrige la taille) ;
- une photo avec un sidecar était enregistrée avec la taille de fichier du sidecar, affichée dans Infos.

Après la mise à jour, une **Réanalyse** depuis la page Bibliothèque lit les nouveaux champs des photos déjà présentes dans
votre bibliothèque. `python manage.py save_metadata --types face_tags` réécrit les régions de visages des
photos écrites par une ancienne version, et `python manage.py refresh_exposure_time` relit seulement leurs
vitesses d’obturation.
:::

<Since version="1.7.0" /> Les images Docker lisent les métadonnées des fichiers JPEG XL qui les stockent dans une
boîte `brob` compressée en Brotli (la façon dont écrivent la plupart des encodeurs `.jxl`). Jusqu’à la 1.6.0, il manquait aux images
le décompresseur Brotli dont ExifTool a besoin pour de telles boîtes : les fichiers `.jxl` étaient donc importés sans
métadonnées. <Since version="1.10.0" /> Les applications Mac et Linux les lisent aussi ; jusqu’à la 1.9.0, elles
importaient ces fichiers `.jxl` sans métadonnées.

## Ce que LibrePhotos lit {#what-librephotos-reads}

Quand un champ liste plusieurs tags, le premier que la photo possède est utilisé.

| Dans LibrePhotos | Tags, du meilleur au moins bon | Remarques |
| --- | --- | --- |
| Date et heure | `XMP:DateCreated`, `EXIF:DateTimeOriginal`, `EXIF:ModifyDate`, `QuickTime:CreationDate`, `QuickTime:CreateDate`, `Matroska:DateTimeOriginal`, `Composite:GPSDateTime`, puis le nom du fichier | Décidée par vos [règles de date](./settings/date-rules.md), dans l’ordre de votre liste ; c’est l’ordre par défaut. Une date que vous définissez à la main l’emporte sur toutes les règles. `QuickTime:CreationDate` est l’heure locale à laquelle un téléphone a enregistré une vidéo ; `QuickTime:CreateDate` (MP4, MOV), `Matroska:DateTimeOriginal` (MKV, WebM) et `Composite:GPSDateTime` sont en UTC et sont convertis avec le fuseau horaire de la position de la photo, ou sinon votre fuseau horaire par défaut. `XMP:DateCreated` est l’endroit où LibrePhotos écrit les dates. Les comptes créés avant la 1.1.0 n’ont pas sa règle, sauf s’ils l’ajoutent avec **Ajouter une règle** ou **Rétablir les valeurs par défaut**. <Since version="1.4.0" /> Entre les tags et le nom du fichier, un [JSON Google Takeout](./google-takeout.md) à côté du fichier fournit la date. |
| Fuseau horaire de la date | `EXIF:OffsetTimeOriginal`, `EXIF:OffsetTime` | <Since version="1.5.0" /> Le décalage UTC que l’appareil photo ou le téléphone a écrit pour l’heure de prise de vue (`-07:00`), enregistré dans les métadonnées de la photo tel qu’il est écrit ; les valeurs vides que certains appareils écrivent sont ignorées. Les règles de date l’utilisent aussi : Infos affiche le décalage de la date de la photo après l’heure, par exemple « 23:30 (UTC-07:00) », et un tag de date écrit en UTC (`2025:06:02 06:30:00Z`) est converti en heure locale avec lui (voir [règles de date](./settings/date-rules.md#what-gets-stored-and-why-times-are-not-converted-for-you)). |
| Lieu | `Composite:GPSLatitude`, `Composite:GPSLongitude` | ExifTool les construit à partir du bloc GPS EXIF, du XMP intégré ou du `GPSCoordinates` d’une vidéo. Le nom du lieu (ville, pays) est recherché à partir de la position. <Since version="1.4.0" /> Un fichier sans position prend celle de son [JSON Google Takeout](./google-takeout.md), s’il en a un. |
| Altitude | `Composite:GPSAltitude` | En mètres, négative sous le niveau de la mer, enregistrée dans les métadonnées de la photo. |
| Note, favori | `Rating` | Sans groupe, ExifTool répond avec `XMP-xmp:Rating` ou le `Rating` EXIF. Une photo notée au moins **Étoiles qui font un favori** est un favori. |
| Étiquette de couleur | `XMP:Label`, `XMP:ColorLabel` | <Since version="1.9.0" /> Le nom d’étiquette de Lightroom (`Red`, `Yellow`, `Green`, `Blue`, `Purple` ; `Magenta` compte comme violet), sinon le numéro de digiKam (1 rouge, 3 jaune, 4 vert, 5 bleu, 6 magenta). L’orange, le gris, le noir et le blanc de digiKam, et un nom d’étiquette de votre cru, sont ignorés. Voir [Sélections, rejets et étiquettes de couleur](./viewing-photos.md#flags-and-labels). |
| Sélection ou rejet | `XMP:PickLabel`, `Rating` | <Since version="1.9.0" /> L’étiquette de sélection de digiKam (1 rejetée, 2 en attente, ce qui compte comme sans drapeau, 3 acceptée), sinon un `Rating` de -1 (rejetée dans darktable, Lightroom et Bridge). |
| Tags | `XMP:Subject`, `IPTC:Keywords`, `XMP:PersonInImage`, `XMP:HierarchicalSubject` | Les quatre sont fusionnés, et chaque mot-clé devient un tag avec une petite icône de fichier. <Since version="1.5.0" /> Un sidecar avec une liste de mots-clés remplace les mots-clés du fichier photo ([sidecars XMP](#which-sidecars-are-read)). Pour un mot-clé hiérarchique (Lightroom, digiKam, darktable), le dernier niveau compte : `Places\|USA\|San Francisco` ajoute `San Francisco`. <Since version="1.10.0" /> Un nouveau est imbriqué selon son chemin, `San Francisco` dans `USA` dans `Places` ; si des noms du chemin sont déjà des tags, seuls les noms après le dernier d’entre eux sont créés, dans celui-ci, et aucun tag existant n’est déplacé. Les noms de `XMP-iptcExt:PersonInImage` deviennent des tags, pas des personnes : les personnes viennent des régions de visages. |
| Légende | `XMP:Description`, `XMP:Description-*`, `IPTC:Caption-Abstract`, `EXIF:ImageDescription` | L’entrée de la description dans la langue par défaut d’abord, sinon n’importe quelle langue, puis la légende IPTC (anciens Photoshop et Lightroom, Picasa, outils de rédaction), puis celle d’EXIF. Les textes que les appareils y mettent, comme `OLYMPUS DIGITAL CAMERA` ou `SONY DSC`, et une description qui ne fait que répéter le modèle de l’appareil sont ignorés. <Since version="1.4.0" /> Sans aucun d’eux, la `description` d’un [JSON Google Takeout](./google-takeout.md) à côté du fichier. |
| Titre | `XMP:Title`, `XMP:Headline`, `IPTC:ObjectName` | Enregistré dans les métadonnées de la photo (`/api/photos/{id}/metadata/`). |
| Auteur | `XMP:Creator`, `IPTC:By-line`, `EXIF:Artist` | Le premier nom quand il y en a plusieurs. Enregistré dans les métadonnées de la photo. |
| Copyright | `XMP:Rights`, `IPTC:CopyrightNotice`, `EXIF:Copyright` | Enregistré dans les métadonnées de la photo. <Since version="1.5.0" /> Affiché dans la section **Droits** des détails de la photo, voir [Copyright et licences](./rights.md). |
| Licence | `XMP-cc:License`, `XMP-xmpRights:WebStatement`, `XMP-xmpRights:Marked` | <Since version="1.5.0" /> L’une d’une liste fixe (Tous droits réservés, les licences Creative Commons 4.0, CC0, Public Domain Mark) : d’après `XMP-cc:License`, sinon un `WebStatement` qui est un acte Creative Commons ; `Marked` vrai sans l’un ni l’autre vaut Tous droits réservés. Voir [Copyright et licences](./rights.md#in-your-files). |
| Visages et personnes | `XMP:RegionInfo` | Régions de visages MWG (`XMP-mwg-rs:RegionInfo`) avec des zones normalisées. Une région avec un nom devient un visage de la personne de ce nom. La détection de visages propre à LibrePhotos s’exécute aussi ; un visage détecté qui chevauche une région est le même visage. |
| Orientation | `EXIF:Orientation` ; pour HEIC et AVIF `QuickTime:Rotation` et `QuickTime:Mirroring` | Une orientation de 5 à 8 tourne la photo d’un quart de tour, ses largeur et hauteur sont donc échangées. Une photo HEIC ou AVIF est affichée selon ses propriétés `irot` et `imir`, qu’ExifTool indique comme `QuickTime:Rotation` et `QuickTime:Mirroring`, quoi que dise son orientation EXIF. Les régions de visages sont placées avec la même orientation. |
| Largeur, hauteur | `ImageWidth`, `ImageHeight` ; pour les vidéos aussi `Composite:Rotation` | La taille à laquelle la photo est affichée, utilisée pour son rapport d’aspect. Une vidéo enregistrée à la verticale sur un téléphone est stockée en paysage avec une rotation de 90 ou 270 degrés ; ses largeur et hauteur sont échangées. |
| Photo sphérique 360° | `XMP:ProjectionType`, `XMP:UsePanoramaViewer` | <Since version="1.5.0" /> Le XMP Photo Sphere de Google (`XMP-GPano`), intégré ou dans un sidecar : `equirectangular` fait de la photo une [photo sphérique](./photo-viewer.md#photo-spheres), sauf si `UsePanoramaViewer` est faux. Sans lui, une photo exactement deux fois plus large que haute et large d’au moins 6000 pixels en compte comme une. Les vidéos ne sont jamais marquées. |
| Durée de la vidéo | `QuickTime:Duration`, `Matroska:Duration` | Les fichiers MKV et WebM n’ont pas de `QuickTime:Duration`. |
| Appareil photo | `EXIF:Make`, `EXIF:Model` ; pour les vidéos `QuickTime:Make`, `QuickTime:Model` | Infos affiche le fabricant devant le modèle (« Fujifilm X-T5 »), sauf si le modèle commence déjà par lui (« NIKON D850 », et non « NIKON CORPORATION NIKON D850 »). Les mots d’entreprise à la fin du nom d’un fabricant y sont omis (« OLYMPUS IMAGING CORP. » s’affiche « OLYMPUS »). |
| Objectif | `EXIF:LensMake`, `EXIF:LensModel` | Affiché comme l’appareil photo. |
| Exposition | `EXIF:FNumber`, `EXIF:ExposureTime`, `EXIF:ISO`, `EXIF:FocalLength`, `EXIF:FocalLengthIn35mmFormat` | Affichée dans Infos. La vitesse d’obturation s’affiche comme ExifTool l’imprime : `1/4000` jusqu’à un quart de seconde, puis en secondes (`0.3 s`, `2.5 s`, `30 s`). |
| Autres détails d’exposition | `EXIF:ExposureCompensation`, `EXIF:Flash`, `EXIF:MeteringMode`, `EXIF:WhiteBalance`, `EXIF:SubjectDistance`, `EXIF:DigitalZoomRatio` | Enregistrés dans les métadonnées de la photo ; mode de mesure et balance des blancs sous les noms qu’ExifTool imprime (Multi-segment, Auto, ...). La distance au sujet et le zoom numérique sont affichés sous **Afficher plus** dans Infos ; 0, que l’EXIF utilise pour « inconnu » et « non utilisé », est laissé vide. |
| Numéro de série de l’appareil | `EXIF:SerialNumber` | Enregistré dans les métadonnées de la photo, non affiché dans Infos. |
| Espace colorimétrique, profondeur de bits | `EXIF:ColorSpace`, `File:BitsPerSample` | Enregistrés dans les métadonnées de la photo. La profondeur de bits n’est lue que dans les fichiers JPEG. |
| Taille du fichier | `File:FileSize` | Affichée dans Infos. Lue dans le fichier photo, jamais dans un sidecar. |
| Rafales | `EXIF:SubSecTimeOriginal`, `EXIF:ImageNumber` ; `MakerNotes:BurstMode`, `MakerNotes:ContinuousDrive`, `MakerNotes:SequenceNumber` | Utilisés par la [détection de piles](./stacks-and-file-variants.md) pour trouver les séquences de rafales. Les tags `MakerNotes` ne sont lus que lorsque la règle de détection de rafales correspondante est activée dans vos paramètres. |

<Since version="1.7.0" /> Un nombre entier qui ne tient pas dans la base de données, comme le `0xFFFFFFFF` que certains appareils écrivent dans
`EXIF:ImageNumber` ou `EXIF:ISO` pour « inconnu », est ignoré : la photo est importée sans lui,
comme si le fichier n’avait pas le tag. La note, l’ISO, la focale 35 mm, la largeur, la hauteur, l’orientation, la
profondeur de bits et le numéro d’image sont des nombres entiers.

## Sidecars XMP {#xmp-sidecars}

### Quels sidecars sont lus {#which-sidecars-are-read}

Un sidecar est un fichier `.xmp` à côté de la photo. LibrePhotos lit les deux conventions de nommage, en minuscules
ou en majuscules. Pour une photo `IMG_2.jpg`, de la plus haute priorité à la plus basse :

1. `IMG_2.xmp`, puis `IMG_2.XMP` (Lightroom, LibrePhotos jusqu’à la 1.3.0) ;
2. `IMG_2.jpg.xmp`, puis `IMG_2.jpg.XMP` (digiKam, darktable, Immich, LibrePhotos à partir de la version
   suivante) ;
3. les sidecars nommés d’après les autres fichiers de la photo, comme `IMG_2.CR2.xmp` pour le fichier RAW d’une paire
   RAW+JPEG, ou la vidéo d’une Live Photo ;
4. d’autres fichiers `.xmp` que l’analyse a regroupés avec la photo ;
5. le fichier photo lui-même.

Chaque tag est pris dans le plus haut qui l’a, si bien qu’un champ peut venir du sidecar et
le suivant de la photo. Les mots-clés font exception : <Since version="1.5.0" /> quand un sidecar a une
liste de mots-clés (`XMP:Subject`, `XMP:PersonInImage` ou `XMP:HierarchicalSubject`), c’est toute la
liste de mots-clés de la photo, et les propres mots-clés du fichier photo, y compris son `IPTC:Keywords`, ne sont pas lus.
Un mot-clé que vous avez retiré dans digiKam ou Lightroom, qui écrivent des sidecars, ne revient donc plus depuis
l’original. Jusqu’à la 1.4.0, l’`IPTC:Keywords` de la photo, qu’un sidecar ne peut pas contenir, était tout de même
ajouté. Sur un système de fichiers qui ignore la casse (Windows, macOS), `IMG_2.xmp` et `IMG_2.XMP` sont le même
fichier et il n’est lu qu’une fois.

Les applications qui laissent l’original intact (géotaggers, digiKam, darktable, Lightroom) stockent les propriétés
EXIF d’une photo dans le sidecar sous des noms XMP. LibrePhotos les lit à cet endroit :

| Champ | Lu dans le sidecar comme |
| --- | --- |
| `EXIF:DateTimeOriginal` | `exif:DateTimeOriginal` |
| `Composite:GPSLatitude`, `Composite:GPSLongitude` | `exif:GPSLatitude`, `exif:GPSLongitude` |
| `Composite:GPSDateTime` | `exif:GPSTimeStamp` |
| `EXIF:Make`, `EXIF:Model` | `tiff:Make`, `tiff:Model` |
| `EXIF:LensMake`, `EXIF:LensModel` | `exifEX:LensMake`, `exifEX:LensModel` |
| `EXIF:FNumber`, `EXIF:ExposureTime`, `EXIF:ISO`, `EXIF:FocalLength`, `EXIF:FocalLengthIn35mmFormat` | `exif:FNumber`, `exif:ExposureTime`, `exif:ISOSpeedRatings`, `exif:FocalLength`, `exif:FocalLengthIn35mmFilm` |
| `EXIF:ExposureCompensation`, `EXIF:MeteringMode`, `EXIF:WhiteBalance`, `EXIF:SubjectDistance`, `EXIF:DigitalZoomRatio` | `exif:ExposureBiasValue`, `exif:MeteringMode`, `exif:WhiteBalance`, `exif:SubjectDistance`, `exif:DigitalZoomRatio` |

La colonne de droite indique comment les propriétés sont nommées dans le fichier `.xmp` ; ExifTool les affiche comme
`XMP:DateTimeOriginal`, `XMP:GPSDateTime`, `XMP:ISO`, etc. Les champs XMP (note, mots-clés,
description, titre, auteur, copyright, `XMP:DateCreated`, régions de visages) sont lus dans un sidecar
sous leur propre nom. La date de modification et l’orientation d’un sidecar ne sont jamais lues : elles décrivent la
dernière modification, pas la photo, et l’orientation d’un sidecar ne doit pas faire pivoter les miniatures de LibrePhotos. Son
flash, son espace colorimétrique et son numéro de série ne sont pas lus non plus. Pas davantage les tags qui décrivent un fichier
plutôt que la photo : la taille du fichier et la profondeur de bits (tags `File:`), et la largeur et la hauteur. Ceux-ci
viennent toujours du fichier photo, même quand le sidecar d’un éditeur RAW contient la taille du RAW
(`tiff:ImageWidth`, `tiff:ImageLength`).

### Quel sidecar est écrit {#which-sidecar-is-written}

Avec **Écrire les modifications dans les fichiers** réglé sur **Enregistrer dans un fichier sidecar**, une modification va dans le sidecar du fichier
photo qui existe déjà : un sidecar de digiKam ou darktable est donc mis à jour sur place et garde ses autres
tags. Quand `IMG_2.xmp` et `IMG_2.jpg.xmp` existent tous les deux, la modification va dans `IMG_2.xmp`, celui qui est
lu en premier (le journal du backend avertit à ce sujet). Quand il n’y en a aucun, LibrePhotos crée
`IMG_2.jpg.xmp`, que les autres applications lisent aussi et qui ne peut pas être confondu avec le sidecar d’un fichier RAW
à côté du JPEG (`IMG_2.CR2`). Le sidecar du fichier RAW d’une photo (`IMG_2.CR2.xmp`) est lu mais
non écrit : la modification va dans le sidecar du fichier principal de la photo, le JPEG.

Une photo qui, jusqu’à la 1.3.0, a reçu un `IMG_2.xmp` à côté d’un `IMG_2.jpg.xmp` existant garde les deux :
LibrePhotos lit et écrit `IMG_2.xmp`, et l’autre application garde son propre fichier.

<Since version="1.7.0" /> Un sidecar existant est réécrit sur place : le fichier reste le même fichier,
son propriétaire, ses permissions, son ACL et ses attributs étendus restent tels que vous ou l’autre application les avez définis. Jusqu’à
la 1.6.0, chaque écriture remplaçait le sidecar par un nouveau fichier et lui copiait les anciens bits de mode. Sur un
partage géré par des ACL, comme un dossier partagé Synology, les bits de mode valent `000` : le sidecar
perdait donc son ACL et seul root pouvait l’ouvrir. Une écriture dans la photo ou la vidéo elle-même
(**Enregistrer dans le fichier multimédia**) va toujours dans un nouveau fichier qui remplace l’ancien, si bien qu’un plantage en cours d’écriture
ne peut pas endommager la photo.

### Les sidecars dans un téléchargement {#sidecars-in-a-download}

<Since version="1.4.0" /> Un téléchargement ZIP de photos contient aussi les sidecars XMP à côté de leurs fichiers,
de sorte que les modifications enregistrées dans un sidecar voyagent avec la photo et qu’une autre application les lit depuis le
téléchargement. Cela inclut un sidecar que LibrePhotos a créé après la dernière analyse et les sidecars du
fichier RAW d’une photo. Quand deux photos ont le même nom de fichier, la seconde est ajoutée sous le nom `IMG_2_1.jpg`
et son sidecar sous `IMG_2_1.jpg.xmp`, de sorte que chaque sidecar garde le nom de son fichier. Jusqu’à la 1.3.0, un
téléchargement ne contenait que les sidecars qu’une analyse avait trouvés, et aucun de ceux que l’écriture venait de créer.
<Since version="1.8.0" /> Une photo avec un sidecar donne un fichier ZIP contenant les deux ; une photo sans
sidecar arrive comme le fichier de la photo.

## Toutes les métadonnées {#all-metadata}

<Since version="1.4.0" /> Pour voir chaque tag que porte le fichier d’une photo, et pas seulement les champs ci-dessus, ouvrez
**Toutes les métadonnées** : dans le panneau d’infos de la visionneuse, c’est le lien de la ligne du fichier (à côté de la taille),
sur la page de la photo le bouton à la fin de la carte **Fichier**. Seul le propriétaire de la photo le voit.

La boîte de dialogue demande à ExifTool chaque tag du fichier multimédia et de chaque sidecar XMP que l’analyse lit
(voir [Quels sidecars sont lus](#which-sidecars-are-read)), un onglet par fichier : le fichier multimédia, puis les
sidecars, du plus haut niveau de priorité au plus bas. Les tags sont groupés comme ExifTool les groupe (`IFD0`, `ExifIFD`,
`GPS`, les notes du fabricant de l’appareil, `XMP-dc`, `QuickTime`, ...), triés par nom dans un groupe, et
leurs valeurs se lisent comme dans la sortie d’ExifTool (`1/250`, `Horizontal (normal)`) ; les images intégrées et
autres données binaires s’affichent comme `(Binary data N bytes)`. Les notes du fabricant sont repliées au départ, car elles peuvent contenir
des centaines de tags.

- **Filtrer les tags et les valeurs** réduit la liste aux tags dont le groupe, le nom ou la valeur contiennent
  le texte, et indique combien correspondent.
- **Copier en JSON** copie les tags de l’onglet ouvert sous la forme de `exiftool -json -G1`, prêts à être collés
  dans un ticket ou un message de forum.

Les tags sont lus dans les fichiers à l’ouverture de la boîte de dialogue et ne sont jamais enregistrés ; les détails du système de fichiers
(le dossier du serveur, les permissions du fichier) sont omis, et le fichier est désigné par son chemin
sous votre dossier de bibliothèque. Si le fichier n’est plus sur le disque, la boîte de dialogue l’indique : réanalysez son dossier
ou remettez le fichier en place. <Since version="1.8.0" /> Si le disque contenant le fichier n’est pas connecté, elle vous demande
de brancher le disque. C’est le moyen le plus rapide de découvrir pourquoi une règle de date a choisi un tag, pourquoi la valeur d’un
sidecar a été ou n’a pas été utilisée, ou dans quel tag un appareil écrit un réglage.

Pour les clients de l’API : la réponse de détail d’une photo ne contient plus le champ `exif_json`, qui était
toujours vide. Les tags viennent à la place de `GET /api/photos/{photo_id}/metadata/raw/`.

## Ce que LibrePhotos écrit {#what-librephotos-writes}

Avec **Désactivé**, le réglage par défaut, LibrePhotos n’écrit jamais dans vos fichiers. Une analyse n’écrit jamais non plus : elle
ne fait que lire. Avec **Enregistrer dans un fichier sidecar** ou **Enregistrer dans le fichier multimédia**, ces modifications sont écrites une fois
enregistrées dans LibrePhotos. Une modification de nombreuses photos à la fois (une note, **Modifier la date et l’heure…**, un
lieu pour une sélection, le renommage d’un tag) est écrite par une tâche de fond : les fichiers peuvent donc avoir un léger retard sur la
bibliothèque.

| Modification | **Enregistrer dans un fichier sidecar** | **Enregistrer dans le fichier multimédia** |
| --- | --- | --- |
| Note et favori, aussi depuis l’application mobile | `XMP-xmp:Rating` | `XMP-xmp:Rating`, et le `Rating` EXIF si le fichier en a un |
| Date et heure | `XMP-photoshop:DateCreated` | `XMP-photoshop:DateCreated` ; les dates EXIF de l’appareil restent telles quelles |
| Rotation | `XMP-tiff:Orientation`, pour tous les formats d’image | `EXIF:Orientation`, dans les fichiers JPEG, PNG, TIFF et WebP uniquement |
| Légende que vous saisissez | `XMP-dc:Description` | `XMP-dc:Description` et `EXIF:ImageDescription`, et `IPTC:Caption-Abstract` si le fichier a déjà des données IPTC |
| Lieu | `XMP-exif:GPSLatitude`, `XMP-exif:GPSLongitude` | Dans une image `GPS:GPSLatitude`, `GPS:GPSLatitudeRef`, `GPS:GPSLongitude`, `GPS:GPSLongitudeRef` ; dans un MP4 ou MOV `Keys:GPSCoordinates` |
| Tags | `XMP-dc:Subject` | `XMP-dc:Subject`, et `IPTC:Keywords` si le fichier a déjà des données IPTC |
| Visages et leurs noms, seulement avec **Écrire les noms des personnes dans vos fichiers photo** | `XMP-mwg-rs:RegionInfo`, noms ajoutés à `XMP-dc:Subject` | la même chose, dans le fichier |
| Copyright, auteur, licence | <Since version="1.5.0" /> `XMP-dc:Rights`, `XMP-dc:Creator`, `XMP-cc:License`, `XMP-xmpRights:WebStatement`, `XMP-xmpRights:UsageTerms`, `XMP-xmpRights:Marked` | la même chose, et `EXIF:Copyright`, `EXIF:Artist`, et `IPTC:CopyrightNotice`, `IPTC:By-line` si le fichier a déjà des données IPTC ; voir [Copyright et licences](./rights.md#in-your-files) |
| Sélection, rejet, étiquette de couleur | <Since version="1.9.0" /> `XMP-xmp:Label` (Lightroom), `XMP-digiKam:ColorLabel`, `XMP-digiKam:PickLabel` | la même chose, dans le fichier |
| Titre | non écrit | non écrit |

Jamais écrits : le nom du lieu (ville, pays), qui est recherché de nouveau à partir de la position ; une légende
générée ; les albums, les photos masquées et archivées ; et tous les autres tags de cette page. Les
options de **Écrire les modifications dans les fichiers** dans les paramètres listent les mêmes modifications, et l’éditeur de date, les éditeurs de
légende et de tags et la boîte de dialogue **Choisir une localisation** indiquent dans une ligne sous l’éditeur si
la modification atteint le fichier, avec un lien vers le réglage.

Les photos importées depuis [Nextcloud](./library.md#nextcloud-integration) ne sont jamais écrites :
LibrePhotos travaille sur une copie locale, que la prochaine analyse remplace quand le fichier change sur le
serveur, et rien n’est renvoyé. Leurs modifications restent dans LibrePhotos.

### Formats {#formats}

**Enregistrer dans un fichier sidecar** fonctionne pour tous les formats, puisque la photo elle-même n’est jamais ouverte en écriture.

**Enregistrer dans le fichier multimédia** demande un format qu’ExifTool sait écrire : JPEG, PNG, TIFF, WebP, HEIC, AVIF, JPEG XL,
GIF, MP4, MOV et la plupart des formats RAW (CR2, CR3, NEF, ARW, DNG, ORF, RAF, RW2, ...). BMP, MKV, WebM,
AVI et quelques formats RAW ne peuvent pas être écrits, et une modification d’un tel fichier reste dans LibrePhotos (voir
[Écritures qui échouent](#writes-that-fail)). Une rotation n’atteint que les fichiers JPEG, PNG, TIFF et WebP,
dont les visionneuses appliquent une orientation EXIF. Les formats HEIC, AVIF, RAW, GIF et les autres ne sont pas
réécrits pour une rotation et la gardent dans LibrePhotos : libheif affiche un HEIC ou AVIF selon ses propriétés `irot`
et `imir`, et un décodeur RAW ignore le tag, si bien qu’un tag écrit ne ferait que remplacer la valeur propre
à l’appareil.

### Dates, rotations, légendes et lieux {#dates-rotations-captions-and-locations}

Une date est écrite comme l’heure locale que LibrePhotos affiche, sans décalage UTC. Supprimer une date que vous avez
définie à la main (**Supprimer l’horodatage** dans l’éditeur de date) supprime de nouveau `XMP-photoshop:DateCreated` ; dans
un fichier multimédia, cela supprime aussi une date qu’une autre application y avait écrite.

Une rotation dans un sidecar est l’orientation qui montre l’original comme LibrePhotos le montre
maintenant ; pour un HEIC ou AVIF, elle part des `irot` et `imir` du fichier, pas de son orientation EXIF,
qui peut être en désaccord. Les applications qui prennent l’orientation dans un sidecar, comme digiKam, affichent la photo
tournée de la même façon. Dans un fichier multimédia, la rotation est intégrée à l’orientation propre du fichier, et
la rotation propre à LibrePhotos revient à zéro, pour qu’elle ne soit pas appliquée deux fois. Voir
[Faire pivoter les photos](./photo-viewer.md#rotating-photos).

Une légende conserve ses retours à la ligne. Effacer la légende supprime la description, et supprimer un
lieu supprime les tags de position. Définir un lieu dans un fichier image supprime aussi l’ancienne
altitude du fichier (`GPS:GPSAltitude`, `GPS:GPSAltitudeRef`), qui appartenait à l’ancienne position, et un
`XMP-exif:GPSLatitude`/`GPSLongitude` intégré qui serait en désaccord avec le nouveau. Dans un MP4 ou
MOV, les anciennes copies `UserData:GPSCoordinates` et `ItemList:GPSCoordinates` disparaissent.

### Tags et mots-clés {#tags-and-keywords}

Les tags sont écrits comme mots-clés, un changement à la fois : ajouter un tag ajoute ce mot-clé (une fois, jamais
deux), le retirer retire ce mot-clé, et les autres mots-clés du fichier restent. Renommer, fusionner ou
supprimer un tag sur la page Albums modifie le mot-clé dans les fichiers de chaque photo qui porte le
tag, dans une seule tâche de fond.

<Since version="1.8.0" /> Une seule tâche à la fois écrit dans le fichier d’une photo, quoi qu’elle écrive : une note,
des tags, une date, une légende, un lieu, le copyright, une rotation ou des visages. Une tâche qui trouve une autre
tâche en train d’écrire la même photo attend qu’elle ait fini, et la tâche qui écrit les tags revérifie les tags de la photo
après chaque écriture : deux modifications rapides laissent donc toujours le fichier avec les tags que vous voyez. Une
écriture de tags qui échoue est réessayée toutes les heures, jusqu’à cinq fois de suite ; après cela, votre prochaine modification
des tags de la photo réessaie. Une réanalyse pendant qu’une tâche écrit le fichier d’une photo ne prend aucun de ses
mots-clés comme nouveaux tags ; la réanalyse suivante le fait, et un mot-clé qu’une autre application a ajouté entre-temps devient alors un tag.
Jusqu’à la 1.7.0, deux modifications à la suite pouvaient laisser le fichier avec une ancienne liste de mots-clés, un tag écrit
au même moment qu’une note, une légende, un lieu ou un copyright de la même photo était perdu, et une
réanalyse pouvait ramener un tag que vous veniez de retirer.

`XMP:PersonInImage` et `XMP:HierarchicalSubject` ne sont jamais écrits. Un tag issu de l’un
d’eux n’est pas écrit comme mot-clé, sauf si vous l’ajoutez vous-même, et retirer un tel tag laisse le nom
ou le chemin de mot-clé dans le fichier. Les noms de personnes que l’écriture des visages a ajoutés restent,
même quand vous retirez un tag du même nom.

Un nouveau sidecar part des propres mots-clés de la photo (`XMP:Subject` et `IPTC:Keywords`), pour ne
pas les masquer. En mode sidecar, un retrait n’atteint que le sidecar : une description, une position ou un
mot-clé stocké dans le fichier photo lui-même y reste, et une application qui lit le fichier (ou une nouvelle importation
dans LibrePhotos) le voit de nouveau. Retirer le dernier mot-clé laisse le sidecar sans liste de mots-clés,
si bien que les mots-clés du fichier photo s’affichent de nouveau. Dans LibrePhotos, le retrait reste.

### Régions de visages {#face-regions}

Écrire les visages demande à la fois **Écrire les noms des personnes dans vos fichiers photo** (Paramètres → Personnes, objets et recherche → Avancé, désactivé par
défaut) et un sidecar ou un fichier multimédia choisi sous **Écrire les modifications dans les fichiers**. Ensuite, nommer, ajouter,
supprimer ou restaurer un visage réécrit les régions de la photo, comme régions MWG dans
`XMP-mwg-rs:RegionInfo` avec `AppliedToDimensions` et des zones normalisées. Les zones sont dans les
coordonnées de l’image stockée, comme le demande la norme : sur une photo pivotée (la plupart des portraits
de téléphone, et les photos que vous avez tournées dans LibrePhotos), les autres applications les affichent donc sur les visages.

Seuls les visages de personnes que vous avez nommées reçoivent un nom ; les autres visages sont écrits comme des régions sans nom. Les
noms sont ajoutés aux mots-clés (`XMP-dc:Subject`) pour Lightroom et digiKam, qui affichent les personnes comme
mots-clés. Les autres mots-clés de la photo restent, et le nom d’une personne qui n’est plus sur la photo quitte
les mots-clés, sauf si la photo a un tag de ce nom.

Supprimer le dernier visage retire `XMP-mwg-rs:RegionInfo` du fichier photo ; en mode sidecar, le
sidecar reçoit à la place un `RegionInfo` vide, de sorte que les régions qu’une autre application a écrites dans l’original restent
masquées. Une photo qui n’a aucun visage dans LibrePhotos (pas encore analysée pour les visages) garde les
régions de son fichier. `XMP-MP:RegionInfoMP` (Windows Photo Gallery) et `XMP-digiKam:TagsList` ne sont
jamais modifiés.

### Écrire les modifications de toute une bibliothèque {#writing-the-edits-of-a-whole-library}

<Since version="1.4.0" /> **Écrire les modifications dans les fichiers** écrit une modification au moment où vous la faites. Les modifications faites
avant de l’activer ne sont que dans LibrePhotos ; **Écrire maintenant** sous le réglage (Paramètres → Photos →
Avancé, voir [Paramètres](./settings/index.md#metadata-options)) les écrit comme une tâche **Écrire les métadonnées dans les
fichiers**, avec les mêmes écritures qu’une modification en direct. Seule une valeur qui dit quelque chose est écrite :

| Type (`types`) | Photos qu’il écrit |
| --- | --- |
| `ratings` | Notées de 1 à 5 étoiles ; une note de 0 n’est pas écrite. |
| `dates` | Une date que vous avez définie à la main. |
| `rotations` | Tournées dans LibrePhotos. |
| `captions` | Une légende que vous avez écrite ; une légende générée n’est jamais écrite. |
| `locations` | Une position que vous avez définie ; une position lue dans le fichier y est déjà. |
| `keywords` | Avec des tags : chaque tag est ajouté aux mots-clés. |
| `labels` | <Since version="1.9.0" /> Sélectionnées, rejetées ou avec une étiquette de couleur. |
| `face_tags` | Avec des visages non supprimés, nommés ou non. Seulement avec **Écrire les noms des personnes dans vos fichiers photo** activé. |

Une photo qui n’a rien de tout cela n’est pas touchée : une bibliothèque sans notes ne reçoit donc pas un sidecar par photo. La
tâche écrit par lots de 200 photos, chacun via un seul processus ExifTool ; elle affiche sa progression dans la liste des
tâches, peut y être annulée, et se termine en indiquant combien de photos elle a écrites (`written`), laissées de côté (`skipped` :
une copie locale d’une photo Nextcloud, ou le réglage a changé pendant son exécution) et n’a pas pu écrire (`errors`,
les 100 premières listées avec le fichier et la raison d’ExifTool). Une écriture qu’elle fait est celle de LibrePhotos lui-même : la
prochaine analyse ne relit donc pas ces photos pour cela (voir
[Comment une réanalyse traite vos modifications](#how-a-rescan-treats-your-edits)).

`GET /api/savemetadata/` indique ce qu’il écrirait maintenant (la cible et un compte par type), et
`POST /api/savemetadata/` démarre la tâche : `{"types": [...]}` choisit des types, et l’omettre écrit
tout ce que vos réglages écrivent. Il répond 202 avec le `job_id`, 400 tant que **Écrire les modifications dans les fichiers** est
**Désactivé** ou pour un type qu’il ne connaît pas, et 409 pendant que la tâche s’exécute. Jusqu’à la 1.3.0, il écrivait les notes de
chaque photo, 0 compris, dans la requête.

`python manage.py save_metadata` fait les mêmes écritures pour chaque utilisateur dont **Écrire les modifications dans les fichiers** est
activé (les photos des utilisateurs qui l’ont **Désactivé** sont ignorées), avec les types que les réglages de chaque utilisateur écrivent.
`--types` limite les types, `--user` limite à un utilisateur, `--sidecar` ou `--media-file` remplace
le réglage pour cet utilisateur seulement, et `--dry-run` ne fait que compter.

## Comment une réanalyse traite vos modifications {#how-a-rescan-treats-your-edits}

Une **Réanalyse** relit chaque fichier, et une analyse relit un fichier quand lui ou son sidecar a changé.

<Since version="1.4.0" /> Une écriture que LibrePhotos fait lui-même n’est pas un tel changement. Une analyse mémorise la
date de modification de chaque fichier qu’elle lit et de ses sidecars, et une écriture qu’ExifTool signale comme
terminée met à jour ce qui a été mémorisé : noter ou redater un millier de photos ne fait donc pas relire toutes ces photos à la prochaine
analyse. En mode fichier multimédia, l’écriture déplace tout de même la date de modification du fichier,
pour que les outils de sauvegarde et de synchronisation voient que le fichier a changé. Un changement qu’une autre application fait est toujours pris en compte :
un fichier qu’elle a modifié, un sidecar qu’elle a ajouté ou un sidecar supprimé, avant ou après l’écriture de LibrePhotos.
Une photo indexée par une version antérieure voit ses dates mémorisées lors de la première analyse qui la lit ou
la trouve inchangée ; d’ici là, une écriture fait relire la photo une fois de plus à la prochaine analyse, comme avant.

Ce qu’une analyse fait d’une valeur que vous avez modifiée dans LibrePhotos :

| Champ | Lors d’une réanalyse |
| --- | --- |
| Date et heure | Une date que vous avez définie à la main l’emporte sur toutes les règles de date et est conservée. **Supprimer l’horodatage** dans l’éditeur de date rend la photo aux règles. |
| Lieu | Une position que vous avez définie est conservée. Une position venue du fichier suit le fichier : elle bouge quand la position du fichier change et est effacée quand le fichier n’en a plus. |
| Légende | Conservée. Une description dans le fichier ne devient la légende que si elle est nouvelle ou modifiée depuis sa dernière importation, et seulement tant que votre légende est vide ou encore celle importée auparavant. Une légende que vous avez effacée reste effacée. |
| Titre, auteur, copyright | Conservés une fois que vous les avez modifiés via l’API des métadonnées, jusqu’à ce que vous restauriez la photo depuis son fichier. |
| Tags | Seul un mot-clé que le fichier n’avait pas lors de la dernière analyse devient un tag, comme un mot-clé qu’une autre application a ajouté ; un tag que vous avez retiré reste retiré, même si le fichier porte encore le mot-clé. Une première analyse fait un tag de chaque mot-clé. <Since version="1.5.0" /> Cela vaut aussi avec **Écrire les modifications dans les fichiers** **Désactivé** ; jusqu’à la 1.4.0, chaque mot-clé du fichier redevenait un tag dans ce cas. Les `keywords` de l’API des métadonnées (`PATCH /api/photos/{id}/metadata/`) définissent les tags de la photo de la même façon : un mot-clé retiré par ce moyen reste retiré. |
| Note | <Since version="1.5.0" /> Prise dans le fichier seulement quand le `Rating` du fichier ou du sidecar a changé depuis la dernière analyse, y compris vers 0 ; une note ou un favori que vous avez défini dans LibrePhotos reste tant que le fichier dit la même chose. Un fichier sans `Rating` ne change rien. Lors de la première réanalyse après la mise à jour, une photo dont vous avez changé la note dans LibrePhotos la garde. Jusqu’à la 1.4.0, avec **Désactivé**, la note du fichier remplaçait la vôtre à chaque réanalyse. <Since version="1.8.0" /> Tant qu’une note que vous avez définie attend d’être écrite dans le fichier, une réanalyse laisse la note tranquille, et il en va de même quand vous notez la photo pendant que la réanalyse la lit : le fichier peut encore contenir une ancienne note que LibrePhotos a écrite. Une fois l’écriture terminée, une note qu’une autre application définit est de nouveau prise en compte. Une écriture qui a échoué laisse la note à LibrePhotos jusqu’à la prochaine réussie ; LibrePhotos la réessaie toutes les heures, jusqu’à cinq fois de suite (après cela, votre prochaine note de la photo ou **Écrire les métadonnées dans les fichiers** réessaie, et d’ici là une réanalyse ne prend pas non plus une note qu’une autre application écrit dans ce fichier), et il y met fin dès que vous mettez **Écrire les modifications dans les fichiers** sur **Désactivé**, y compris après les cinq essais ; une réanalyse garde alors la note que vous avez définie dans LibrePhotos. Une écriture que LibrePhotos ignore (la copie locale d’une photo Nextcloud, qui n’est jamais écrite) ne compte pas comme la note du fichier. Une seule tâche à la fois écrit la note d’une photo, même avec plusieurs workers ; quand vous notez de nouveau la photo pendant que son fichier est en cours d’écriture, cette tâche l’écrit de nouveau avec la nouvelle note. Restaurer la photo depuis son fichier met fin à une écriture encore en attente ; pendant qu’une tâche écrit le fichier, la note restaurée y est écrite après l’écriture de cette tâche, et une note que vous définissez pendant que la restauration lit le fichier l’emporte sur celle du fichier. Pendant que **Écrire les métadonnées dans les fichiers** écrit une note, une réanalyse laisse aussi cette note tranquille. Jusqu’à la 1.7.0, une réanalyse après avoir noté une photo deux fois de suite pouvait ramener la première note. |
| Sélection, rejet, étiquette de couleur | <Since version="1.9.0" /> Pris dans le fichier, sauf si vous l’avez défini dans LibrePhotos, jusqu’à ce que vous restauriez la photo depuis son fichier. Un fichier qui n’en a pas ne change rien. |
| Rotation | Conservée. L’orientation d’un sidecar n’est jamais lue. |
| Visages | Les visages que LibrePhotos a restent. Une région de visage du fichier qui chevauche l’un d’eux n’est pas ajoutée de nouveau. |

<Since version="1.8.0" /> Cela vaut aussi pour une modification que vous faites pendant qu’une analyse s’occupe de la photo,
en produisant ses miniatures ou en lisant son fichier : une date (même la même date définie de nouveau), un lieu (défini
ou supprimé) et une catégorie que vous avez choisie (photo, capture d’écran, document) restent. L’analyse n’écrit que les
valeurs qu’elle a lues dans le fichier, et n’écrit le lieu, la date et son indicateur de capture d’écran que si la
photo a toujours le lieu, la date et la catégorie dont elle est partie. La recherche de lieu après une analyse
fait de même : une photo que vous avez déplacée pendant que son ancienne position était recherchée garde le nouveau lieu. Jusqu’à
la 1.7.0, une telle modification était défaite par l’analyse. Les tâches OCR et **Classer les catégories de médias** peuvent encore changer la
catégorie d’une photo que vous avez corrigée pendant leur exécution.

<Since version="1.8.0" /> Une légende que vous saisissez, modifiez ou effacez pendant qu’une tâche qui génère des légendes
ou trouve des objets travaille sur la photo reste aussi, et une légende générée que la tâche enregistre pendant que vous enregistrez
la vôtre reste à côté. Jusqu’à la 1.7.0, la tâche remettait la légende qu’avait la photo au démarrage.

`POST /api/photos/{id}/metadata/revert-all/` restaure une photo depuis son fichier : il relit le fichier et
ses sidecars et définit chaque champ (date, lieu, note, légende, tags, titre, copyright,
auteur) selon ce qu’ils disent, ou le vide quand ils ne disent rien. Rien n’est écrit. En mode
sidecar, le sidecar contient les modifications que LibrePhotos y a écrites : elles reviennent donc telles qu’elles y sont.

<Since version="1.8.0" /> Annuler un changement de note dans l’historique des modifications d’une photo remet la note que l’analyse a enregistrée,
même quand une autre application l’a définie hors de 0 à 5 (`-1` pour rejetée dans Lightroom, digiKam et darktable, ou `99` depuis
l’échelle de Windows), et l’écrit dans le fichier ou le sidecar quand **Écrire les modifications dans les fichiers** est activé. Jusqu’à la 1.7.0, l’annulation était
refusée comme valeur invalide. Une nouvelle note en étoiles reste limitée de 0 à 5.

## Annuler l’écriture dans les fichiers {#undoing-write-back}

Remettre **Écrire les modifications dans les fichiers** sur **Désactivé** arrête les écritures suivantes ; cela ne restaure pas ce qui
a été écrit. Vos modifications restent dans LibrePhotos dans les deux cas.

Le **mode sidecar** ne modifie jamais les fichiers photo. Pour retirer les écritures de LibrePhotos, supprimez les
sidecars qu’il a créés : `IMG_2.jpg.xmp`, ou `IMG_2.xmp` pour les écritures jusqu’à la 1.3.0. Un sidecar qu’une autre
application a créé et que LibrePhotos a mis à jour contient aussi les données de cette application : ne les supprimez donc pas à l’aveugle ;
retirez plutôt des tags un par un avec ExifTool, par exemple `exiftool -XMP-tiff:Orientation= IMG_2.jpg.xmp`.

Le **mode fichier multimédia** modifie vos originaux sur place. ExifTool s’exécute avec `-overwrite_original`, donc
aucune sauvegarde `IMG_2.jpg_original` n’est conservée ; les données d’image elles-mêmes ne sont pas ré-encodées. Faites une sauvegarde
avant de l’activer. Pour voir ce que LibrePhotos a changé dans un fichier, comparez
`exiftool -G1 -a -s IMG_2.jpg` du fichier et de sa sauvegarde ; LibrePhotos ne touche que les tags du
tableau sous [Ce que LibrePhotos écrit](#what-librephotos-writes).

## Écritures qui échouent {#writes-that-fail}

Une écriture qu’ExifTool ne peut pas faire, par exemple dans une bibliothèque en lecture seule, un fichier endommagé ou un format
qui ne peut pas contenir le tag, n’annule jamais votre modification : la note, la date, la légende, le lieu, les tags, le nom d’un visage
ou la rotation reste dans LibrePhotos. Le journal du backend nomme la photo et la raison d’ExifTool.
Nommer un visage, en dessiner un et faire pivoter une photo renvoient aussi la raison sous la forme `write_error` dans la
réponse de l’API, et la tâche **Écrire les métadonnées dans les fichiers** et `manage.py save_metadata` listent les photos
qu’ils n’ont pas pu écrire.

<Since version="1.7.0" /> La tâche **Écrire les métadonnées dans les fichiers** liste aussi, avec la raison, une photo
dont le service exif n’a d’abord pas pu lire le fichier : écrire les tags de visages lit la taille et l’orientation de la photo
avant d’écrire. Jusqu’à la 1.6.0, la tâche disait seulement « could not be written » pour elle.

Dans l’application web, un nom de visage, un visage dessiné ou une rotation qui n’a pas atteint le fichier affiche un
avis orange **Non écrit dans le fichier** à côté de la confirmation habituelle : « Enregistré dans LibrePhotos,
mais non écrit dans le fichier », suivi de la raison. Il reste jusqu’à ce que vous le fermiez. Modifier une
date, une note, une légende, des tags ou un lieu écrit le fichier après l’enregistrement de la modification : un
échec à cet endroit n’apparaît donc que dans le journal du backend.
