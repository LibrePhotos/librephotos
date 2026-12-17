---
title: "Utiliser les règles de date"
description: "Comment utiliser les règles de date"
sidebar_position: 1
---

## Informations de fond {#background-information}

### Le but des règles de date {#goal-of-the-date-rules}

La plupart des images ont des métadonnées de date, mais elles sont réparties à plusieurs endroits, et environ 10 à 20 % des photos « de la vie réelle » ont des métadonnées de date incomplètes. L’analyseur de date et d’heure configurable nous permet de retrouver ces dates et de les afficher joliment, comme l’utilisateur le souhaite.

### Comment ça marche ? {#how-does-it-work}

La logique d’extraction de l’heure locale est décrite comme une liste de règles à appliquer
l’une après l’autre jusqu’à ce qu’une règle réussisse à extraire une date et une heure (ou jusqu’à ce que toutes les règles
aient été essayées sans succès).

Si une règle ne peut pas obtenir l’heure (par exemple parce que la valeur de la balise EXIF est absente ou que le chemin ne correspond pas
à la règle), cette règle est considérée comme non applicable.

<Since version="1.8.0" /> Un nombre dans un nom de fichier qui n’est pas une date (`IMG_11319041.jpg` donnerait le mois 90) rend une règle de nom de fichier non applicable, sans un mot dans le journal. Une règle à vous dont l’expression régulière ne donne ni année, ni mois, ni jour utilisables, ou des parties qui ne sont pas des nombres, écrit un avertissement dans le journal. Jusqu’à la 1.7.0, les deux écrivaient une erreur et enregistraient un rapport d’erreur.

### Les dates que vous fixez à la main {#dates-you-set-by-hand}

Une date que vous fixez à la main dans le panneau d’informations d’une photo, ou pour beaucoup de photos à la fois avec
[Modifier la date et l’heure…](../photo-details.md#changing-the-date-of-many-photos), n’est pas une règle : elle l’emporte toujours sur toutes les règles
de la liste, à chaque analyse et réanalyse, quel que soit l’ordre ou la modification de vos règles. Le panneau d’informations affiche
**Définie par vous** sous une telle date. Pour rendre la photo aux règles, ouvrez-la, modifiez sa date et
cliquez sur **Supprimer l’horodatage** ; les règles décident alors de nouveau de sa date, et la photo garde donc une date lue
dans son fichier si elle en a une. <Since version="1.4.0" /> Jusqu’à la version 1.3.0, une date fixée à la main ne s’appliquait
que par une règle appelée *Timestamp set by user*, et elle cessait de tenir une fois cette règle supprimée
ou placée sous une autre ; cette règle disparaît de toutes les listes enregistrées après la mise à jour.

### Les photos sans date {#photos-without-a-date}

<Since version="1.9.0" /> Un scan ou une capture d’écran ne dit souvent nulle part quand il a été fait. La dernière règle par défaut, « File modified time
in user default timezone » (ID 7), le date alors d’après l’heure de dernière modification de son fichier, dans votre fuseau horaire, de sorte qu’il figure dans
la chronologie à un jour vraisemblable au lieu d’être sous **Sans horodatage**. Toute meilleure date l’emporte sur elle : une date dans le fichier ou
dans son nom, et une date que vous fixez.

- Le jour reste quand LibrePhotos ou un autre programme écrit plus tard dans le fichier : une réanalyse, ou une nouvelle application des règles,
  garde la plus ancienne des deux heures.
- Une photo que vous importez dans le navigateur est datée par l’heure que votre ordinateur connaît pour le fichier, et non par l’heure de l’import,
  tant qu’une règle de votre liste lit l’heure du fichier.
- Les comptes créés par la 1.8.0 ou plus ancienne gardent leur liste. Pour y avoir la règle, cliquez sur **Ajouter une règle** et choisissez-la, ou sur
  **Rétablir les valeurs par défaut**, et [appliquez les règles](#applying-the-rules).
- Pour garder de telles photos sans date, supprimez la règle de votre liste.

### Déterminer le fuseau horaire {#figuring-out-the-timezone}

Certaines sources de données peuvent nous donner des informations très riches, par exemple un horodatage et un fuseau horaire,
mais d’autres ne permettent d’obtenir que l’heure locale (sans connaître l’horodatage réel).

Pour des raisons historiques, on attend un horodatage et un fuseau horaire.

Dans certains cas, on sait que l’heure locale que la règle obtiendrait n’est pas dans le fuseau horaire voulu. Par exemple, la balise de date et d’heure des vidéos QuickTime:CreateDate est écrite par la norme en UTC et non en heure locale. Dans ce cas, chaque règle peut avoir le réglage « transform_tz » à « 1 » : cette règle doit alors aussi indiquer les réglages « source_tz » et « report_tz », où
« source_tz » décrit le fuseau horaire que la règle obtient et « report_tz » décrit
le fuseau horaire du lieu où la photo ou la vidéo a été prise. « source_tz » et « report_tz »
doivent tous deux être l’une des valeurs suivantes :

- « utc » : le fuseau horaire UTC
- « gps_timezonefinder » : le fuseau horaire de la position GPS associée à la photo ou à la vidéo. <Since version="1.7.0" /> C’est le fuseau horaire de la ville la plus proche dans la base de données hors ligne Geolocation d’ExifTool (villes de 2 000 habitants ou plus) à moins de 200 km de la position ; plus loin de toute ville, comme en pleine mer ou près des pôles, c’est le fuseau horaire nautique de la longitude (`Etc/GMT+3` au milieu de l’Atlantique, une heure par 15 degrés). Le nom est conservé pour les règles existantes : jusqu’à la 1.6.0, la bibliothèque timezonefinder cherchait la position dans les frontières des fuseaux horaires. Les deux peuvent différer là où une ville d’un autre fuseau est plus proche que toute ville du fuseau de la position (Little Diomede, en Alaska, reçoit le fuseau de la Russie), en mer à moins de 200 km d’une ville (le fuseau de la côte avec son heure d’été au lieu du fuseau nautique, par exemple dans le détroit de Floride ou la Manche), à plus de 200 km de toute ville (le centre du Groenland, l’outback australien et les îles de la Ligne reçoivent le fuseau nautique) et au pôle Sud.
- « user_default » : le **Fuseau horaire** défini dans vos paramètres d’utilisateur ; plusieurs des règles intégrées s’y appuient, dont « Video creation datetime in user default timezone »
- « server_local » : le fuseau horaire local de la machine qui exécute LibrePhotos (dans Docker, c’est normalement UTC, sauf si vous définissez un `TZ` pour le conteneur)
- « name:&lt;timezone_name&gt; » : le fuseau horaire de nom &lt;timezone_name&gt;, par exemple « name:Europe/Berlin »

<Since version="1.9.0" /> L’application Windows jusqu’à la 1.8.0 ne pouvait pas charger les fuseaux horaires situés dans un sous-dossier (`America/Argentina/Cordoba`, `America/Indiana/Knox`, `America/Kentucky/Louisville`, `America/North_Dakota/Center`) : une photo datée dans l’un d’eux, par sa position GPS, votre fuseau horaire par défaut ou une règle nommant le fuseau, échouait à l’import avec « No time zone found with key ... ». Le fichier n’est pas daté dans un autre fuseau à la place ; après la mise à jour, la prochaine analyse le relit et le date dans son propre fuseau.

Les règles prédéfinies utilisent « utc » pour « source_tz » et « gps_timezonefinder » ou « user_default » pour « report_tz ». <Since version="1.5.0" /> Une règle que vous écrivez vous-même (voir [Écrire vos propres règles](#writing-your-own-rules)) peut aussi convertir vers un fuseau horaire que vous choisissez ; « server_local » ne fonctionne que dans une liste de règles enregistrée par l’API (les `datetime_rules` de votre utilisateur). Jusqu’à la 1.4.0, la page des paramètres ne pouvait pas du tout modifier une règle.

Si « source_tz » ou « report_tz » n’a pas pu être obtenu, la règle est considérée comme non applicable.

### Les vidéos {#videos}

Les vidéos gardent leur date dans d’autres balises que les photos, et les règles par défaut en lisent trois :

- **Les vidéos de téléphone** (iPhone, beaucoup de téléphones Android) indiquent l’heure locale à laquelle elles ont été enregistrées, avec son décalage UTC, dans `QuickTime:CreationDate`. La règle « Local time from the video’s QuickTime:CreationDate tag (phones) » utilise cette heure telle quelle, donc aucun fuseau horaire n’est à deviner. Elle est classée au-dessus des règles qui convertissent le `QuickTime:CreateDate` en UTC.
- **Les autres fichiers MP4 et MOV** n’ont que le `QuickTime:CreateDate` en UTC, converti avec le fuseau horaire de la position de la vidéo ou, sans position, votre fuseau horaire par défaut.
- **Les fichiers MKV et WebM** ont un `Matroska:DateTimeOriginal` en UTC, converti de la même façon par les deux règles « MKV/WebM creation date ».

<Since version="1.4.0" /> Après la mise à jour, les comptes dont les règles contiennent encore à la fois « Get Video creation tag in UTC + figure out timezone using GPS coordinates » (ID 2) et « Video creation datetime in user default timezone » (ID 4) reçoivent les trois nouvelles règles (ID 17, 18 et 19) à côté d’elles ; une liste sans l’une de ces deux règles reste telle que vous l’avez réglée, et **Rétablir les valeurs par défaut** les ajoute. Les vidéos déjà dans votre bibliothèque reçoivent les nouvelles dates avec [Appliquer les règles de date aux photos existantes](#applying-the-rules) ou une **Réanalyse**.

### Ce qui est enregistré, et pourquoi les heures ne sont pas converties pour vous {#what-gets-stored-and-why-times-are-not-converted-for-you}

Quand une règle réussit, LibrePhotos enregistre l’**heure locale que l’appareil a notée**, l’heure que vous auriez lue sur l’appareil au moment de la prise de vue.

C’est voulu. Une photo prise à 14:00 à Tokyo et une photo prise à 14:00 à Berlin sont toutes deux affichées à 14:00, car c’est l’heure à laquelle chacune a réellement été prise. LibrePhotos ne ramène **pas** votre bibliothèque au fuseau horaire depuis lequel vous la consultez ; s’il le faisait, chaque photo bougerait à chaque voyage, et les photos de vacances à l’étranger ne tomberaient plus le jour dont vous vous souvenez.

<Since version="1.5.0" /> À côté de l’heure locale, LibrePhotos enregistre son décalage UTC quand la règle
qui l’a lue en connaît un : le décalage écrit après l’heure (`2024:04:03 03:00:00-07:00`), sinon la
balise de décalage qui accompagne la balise de date (`EXIF:OffsetTimeOriginal` pour `EXIF:DateTimeOriginal` et
`XMP:DateCreated`, `EXIF:OffsetTime` pour `EXIF:ModifyDate`), ou, pour une règle qui convertit une heure
UTC, le décalage du fuseau horaire vers lequel elle a converti, ce jour-là. Le panneau d’informations l’affiche après
l’heure, par exemple « Dimanche, 23:30 (UTC-07:00) ». Une date lue dans un nom de fichier et une date fixée à la main n’ont pas de décalage. Les photos déjà dans votre bibliothèque l’obtiennent avec
[Appliquer les règles de date aux photos existantes](#applying-the-rules) ou une **Réanalyse**.

:::note
En interne, l’heure locale est étiquetée UTC avant d’être enregistrée. C’est un détail de stockage interne, pas une affirmation que la photo a été prise en UTC : c’est ce qui garde l’heure affichée par l’horloge murale stable pour tous ceux qui la regardent. Si vous interrogez directement la base de données, lisez les horodatages tels quels et ne les convertissez pas.
:::

### Les différents types de règles {#the-different-rule-types}

Types de règles actuellement pris en charge :

- « exif » : l’heure locale est prise avec la balise exif params["exif_tag"], obtenue avec exiftool.
  Un fichier annexe XMP à côté de la photo l’emporte sur le fichier (voir
  [Quels fichiers annexes sont lus](../exif-data.md#which-sidecars-are-read)). Pour `EXIF:DateTimeOriginal` et
  `Composite:GPSDateTime`, le fichier annexe est aussi lu sous son nom XMP (`exif:DateTimeOriginal`,
  `exif:GPSTimeStamp`) ; toute autre balise EXIF d’une règle n’est pas cherchée dans le fichier annexe, donc pour utiliser
  une propriété que seul un fichier annexe contient, nommez directement sa balise XMP (par exemple `XMP:<tag>`).
  `XMP:DateCreated`, où LibrePhotos écrit les dates que vous fixez quand
  [Écrire les modifications dans les fichiers](./index.md#metadata-options) est activé, est la première règle de la liste par défaut. Les comptes créés avant la 1.1.0 n’ont pas cette règle, sauf s’ils
  l’ajoutent avec **Ajouter une règle** ou **Rétablir les valeurs par défaut**.
  <Since version="1.5.0" /> Ces balises de date contiennent l’heure locale : `XMP:DateCreated`,
  `EXIF:DateTimeOriginal`, `EXIF:ModifyDate` et `QuickTime:CreationDate`. Certaines applications les écrivent encore
  en UTC, avec un `Z` final (`2025:06:02 06:30:00Z`) ; une telle valeur est transformée en heure locale
  avec la balise de décalage de la date (voir ci-dessus), sinon avec le fuseau horaire de la position de la photo, sinon votre
  fuseau horaire par défaut. Jusqu’à la 1.4.0, le `Z` était ignoré, donc une telle photo était décalée de son décalage UTC et
  pouvait tomber un autre jour ; [appliquez de nouveau les règles](#applying-the-rules) pour corriger les photos déjà
  dans votre bibliothèque. Une règle avec « transform_tz » dit elle-même dans quel fuseau est sa balise et n’est pas
  modifiée par cela.
- « path » : l’heure est prise dans le nom de fichier par correspondance avec une expression régulière. Avec
  « path_part » réglé sur « full_path », c’est le chemin entier qui est cherché au lieu du nom de fichier.
  <Since version="1.5.0" /> Une règle que vous écrivez vous-même indique où est la date avec un
  « date_pattern » tel que `YYYY-MM-DD HH.mm.ss` (voir [Écrire vos propres règles](#writing-your-own-rules)).
  Une ancienne règle enregistrée par l’API avec sa propre expression régulière (« custom_regexp ») continue
  de fonctionner, mais une règle nouvelle ou modifiée ne peut plus en définir une.
- « filesystem » : l’heure est prise dans une propriété du fichier. params["file_property"] doit être « mtime »
  (heure de modification du fichier) ou « ctime » (heure de création du fichier). Comme ce sont des horodatages UNIX sans
  fuseau horaire, ils sont toujours traduits en heure locale en utilisant UTC.
- « takeout_json » : l’heure de prise de vue dans le JSON de Google Takeout à côté du fichier
  (`photoTakenTime`). C’est un horodatage UTC, donc les règles prédéfinies le convertissent vers le fuseau horaire de
  la position de la photo (ID 20) ou vers votre fuseau horaire par défaut (ID 21). Elles se placent juste avant la règle de nom de
  fichier. Voir [Importer un export Google Takeout](../google-takeout.md). <Since version="1.4.0" />
  Après la mise à jour, un compte dont la liste de règles est encore une liste par défaut (règles par défaut seulement, dans l’
  ordre par défaut) reçoit les deux règles avant la règle de nom de fichier ; une liste que vous avez modifiée reste telle quelle.
- « user_defined » : l’ancienne règle *Timestamp set by user*. Elle ne correspond plus à rien, puisqu’une
  date fixée à la main l’emporte toujours (voir ci-dessus), et la page des paramètres ne la propose plus.

## Comment l’utiliser {#how-to-use-it}

### Ajouter des règles facultatives {#adding-optional-rules}

Pour ajouter une nouvelle règle, allez dans les paramètres et ouvrez les règles d’analyse de date et d’heure. Cliquez sur le bouton **Ajouter une règle**. Vous pouvez maintenant ajouter des règles facultatives, comme utiliser l’heure de création du fichier.

Pour supprimer de nouveau une règle, cliquez sur le X (**Supprimer la règle**) à l’extrémité droite de sa ligne. Le bouton **Rétablir les valeurs par défaut** à côté de **Ajouter une règle** remet la liste aux règles fournies avec LibrePhotos ; il est grisé tant que votre liste correspond déjà aux règles par défaut dans leur ordre par défaut.

### Écrire vos propres règles {#writing-your-own-rules}

<Since version="1.5.0" /> Quand aucune règle prédéfinie ne lit les dates de vos fichiers, écrivez les vôtres. Cliquez sur
**Nouvelle règle** à côté de **Ajouter une règle**, ou sur **Dupliquer et modifier** (l’icône de copie) sur une règle prédéfinie pour
partir d’elle. Une règle que vous avez écrite a à la place un crayon **Modifier la règle** ; les règles prédéfinies restent
telles qu’elles sont. Dans le formulaire :

- **Lire la date à partir de** : une **Balise de métadonnées**, le **Nom du fichier** ou l’**Heure du fichier**.
- **Balise** : l’une des balises de date que LibrePhotos peut lire, comme `EXIF:CreateDate`,
  `QuickTime:MediaCreateDate` ou `Composite:SubSecDateTimeOriginal`. Les balises qui contiennent d’habitude l’heure
  en UTC le disent. Les autres balises ne peuvent pas être choisies : un nom de balise qu’ExifTool ne connaît pas ne lit rien, et une
  règle sur lui ne s’appliquerait jamais.
- **Emplacement de la date** (nom du fichier) : n’importe où dans le nom, un nom WhatsApp, ou **Mon propre modèle**,
  écrit avec `YYYY` (année), `MM` (mois), `DD` (jour), `HH` (heure), `mm` (minute), `ss` (seconde) et
  `?` (n’importe quel caractère) ; tout autre caractère se représente lui-même. Pour des fichiers nommés
  `2023-01-01 12.00.00 (2).jpg`, c’est `YYYY-MM-DD HH.mm.ss`, et `DD.MM.YYYY` lit une date avec le jour en premier.
  L’année, le mois et le jour sont obligatoires. **Essayer sur un nom de fichier** montre la date que le modèle
  lit. **Chercher dans le chemin complet** cherche aussi dans les dossiers, par exemple `YYYY/MM/DD`.
- **Fuseau horaire** : **Tel qu’enregistré** garde l’heure comme l’heure locale qu’elle est, **Enregistré en UTC** la convertit
  vers le fuseau horaire du lieu de la photo, votre fuseau horaire par défaut ou un fuseau que vous choisissez.
- **Seulement si…** : n’applique la règle que si le chemin du dossier, le nom du fichier ou une balise (le modèle d’appareil photo,
  par exemple) contient un texte.
- **Nom** : rempli d’après vos choix tant que vous n’écrivez pas le vôtre.

**Enregistrer la règle** vérifie d’abord la règle auprès du serveur et affiche tout ce qu’il refuse à côté du champ ;
la règle est ensuite ajoutée à la fin de la liste. Comme tout changement de la liste, elle est enregistrée dès que vous
confirmez **Enregistrer les modifications ?**, et les photos déjà dans votre bibliothèque reçoivent ses dates avec
[Appliquer les règles de date aux photos existantes](#applying-the-rules).

### Voir pourquoi une photo a sa date {#seeing-why-a-photo-has-its-date}

<Since version="1.5.0" /> Ouvrez une de vos photos et cliquez sur **Pourquoi cette date ?** sous sa date dans le
panneau d’informations. Il liste dans l’ordre chaque règle enregistrée avec ce qu’elle lit dans cette photo (une date,
**Ne s’applique pas**, ou pourquoi elle ne peut pas s’exécuter), et marque celle dont une analyse prend la date avec
**Utilisée**. Il dit aussi quand la photo affiche maintenant une autre date, ce que l’application des règles ou une réanalyse
changerait, et quand la date a été fixée à la main, ce qui l’emporte sur toutes les règles. Rien n’est modifié ;
enregistrez d’abord les règles pour tester un changement.

### Changer l’ordre {#changing-the-order}

Les règles du haut sont appliquées en premier et celles du bas en dernier. Pour changer l’ordre, faites glisser et déposez les règles. Ajouter, supprimer, réordonner et rétablir des règles ne prend effet qu’une fois vos paramètres enregistrés : LibrePhotos vous demande **Enregistrer les modifications ?** et vous confirmez en cliquant sur **Mettre à jour**.

### Appliquer les règles {#applying-the-rules}

Les règles de date sont appliquées à chaque analyse, donc les photos analysées après un changement utilisent les nouvelles règles. <Since version="1.4.0" /> Pour les appliquer aux photos déjà dans votre bibliothèque, utilisez **Appliquer les règles de date aux photos existantes**.

- Juste après avoir enregistré des règles modifiées, la carte des règles de date affiche **Vos règles de date ont changé** avec un bouton **Appliquer aux photos existantes**.
- À tout moment, ouvrez la page **Bibliothèque** (dans le menu du profil, en haut à droite, choisissez **Bibliothèque** ; ou appuyez sur Ctrl+K et cherchez « Bibliothèque ») et cliquez sur **Appliquer** dans la section **Dates**.

Les deux lancent la même tâche en arrière-plan, **Réappliquer les règles de date**. Elle relit la date de chaque photo avec vos règles actuelles et déplace chaque photo dont la date a changé vers son nouveau jour. Elle ne fait rien d’autre : ni miniatures, ni visages, ni autres métadonnées ne sont refaits, et rien n’est écrit dans vos fichiers. Une date que vous avez fixée à la main n’est jamais modifiée. Quand elle est terminée, un message dit combien de photos ont changé de jour et combien gardent la date que vous avez fixée à la main ; la liste des tâches contient les photos dont la date n’a pas pu être lue. Les albums d’événements n’en sont pas reconstruits : cliquez ensuite sur **Générer** sous **Générer les albums d’événements** sur la page Bibliothèque pour que vos événements suivent les nouvelles dates.

Jusqu’à la version 1.3.0, la seule façon était une **Réanalyse** complète : dans la section **Analyser la bibliothèque**, cliquez sur la flèche à côté du bouton **Analyser** et choisissez **Réanalyser** (ou **Réanalyser toutes les photos** dans la palette de commandes). Elle fonctionne toujours, mais retraite chaque fichier, ce qui prend beaucoup plus de temps. Une simple **Analyse** n’applique pas les règles modifiées aux photos qu’elle a déjà vues : elle ne regarde que les fichiers nouveaux ou modifiés depuis la dernière analyse.

### Dépannage {#troubleshooting}

**Toutes les photos sont décalées du même nombre d’heures.**

Si toute votre bibliothèque est décalée d’une valeur constante, et que cette valeur correspond à votre propre décalage UTC, aucune règle de date ne la corrigera, car les règles ne sont pas en cause. C’était un bogue d’affichage : les heures étaient bien enregistrées, mais l’interface web les convertissait dans le fuseau horaire du navigateur depuis lequel vous regardiez, si bien qu’un spectateur à UTC+3 voyait chaque photo avec trois heures de retard. C’est corrigé dans les versions actuelles ; mettez à jour et rechargez la page, et les heures enregistrées s’afficheront comme elles l’ont toujours été. Aucune réanalyse n’est nécessaire.

**Un changement de règle n’a eu aucun effet.**

Vérifiez que vous avez appliqué les règles aux photos déjà dans votre bibliothèque avec **Appliquer les règles de date aux photos existantes** ou **Réanalyser**, et non par une analyse normale (voir ci-dessus), et que la règle que vous attendez en premier est au-dessus de celle qui correspond actuellement : la première règle capable de produire une heure est celle qui est utilisée. Une règle qui nomme une balise EXIF que vos fichiers n’ont pas est ignorée en silence, donc il vaut la peine de confirmer que la balise existe bien dans vos photos : **Pourquoi cette date ?** sur l’une d’elles montre ce que lit chaque règle.

**Une photo en particulier ignore toutes les règles.**

Si vous avez un jour corrigé la date de cette photo à la main, LibrePhotos s’en est souvenu, et une date fixée à la main l’emporte sur toutes les règles (le panneau d’informations affiche **Définie par vous** dessous). Pour rendre la photo aux règles, ouvrez-la, modifiez sa date et cliquez sur **Supprimer l’horodatage**.
