---
title: "Paramètres"
description: "Votre profil et vos paramètres : langue, compte, photos, personnes, recherche, légendes et partage."
sidebar_position: 19
---

Votre profil et vos propres paramètres se trouvent sur cette page. Les paramètres de tout le serveur sont dans la [zone d’administration](admin-area.md).

## Profil {#profile}

Ouvrez les paramètres de votre profil avec **Menu du compte > Profil** (sur un téléphone, touchez votre photo à l’extrémité droite de la barre du bas, puis **Profil**).

Vous pouvez y modifier votre nom, votre photo, votre adresse e-mail, votre mot de passe et votre langue. Vous pouvez aussi choisir si votre profil doit être accessible à tous ou non.

- **Avatar**, **Prénom**, **Nom** seront affichés si vous partagez des images avec d’autres utilisateurs ou quand votre profil est accessible publiquement
- **E-mail** est l’adresse à laquelle votre lien de réinitialisation du mot de passe est envoyé. Le lien **Mot de passe oublié ?** n’apparaît sur la page de connexion qu’une fois qu’un administrateur a configuré l’envoi d’e-mails (Administration → Paramètres du site → E-mail (SMTP)), et réinitialiser votre propre mot de passe ne fonctionne que si votre compte a une adresse e-mail. Sinon, un administrateur peut quand même réinitialiser votre mot de passe pour vous sous Administration → Utilisateurs.
- **Modifier le mot de passe** sert à changer votre mot de passe. <Since version="1.8.0" /> Un nouveau mot de passe, ou un nouvel **E-mail**, nécessite votre **Mot de passe actuel**, que la page demande sous les champs du mot de passe. Les tentatives erronées sont limitées par connexion (10 par heure par défaut) et par compte (30 par heure), si bien que quelqu’un qui a copié une connexion ne peut pas vous empêcher de changer votre mot de passe dans votre propre navigateur. Un compte qui se connecte uniquement par connexion unique n’a pas de mot de passe à saisir là, et la page n’en demande pas : il peut définir un mot de passe, ou changer son adresse e-mail, dans les 10 minutes qui suivent la connexion ; passé ce délai, la page propose **Se reconnecter**, qui se reconnecte par connexion unique. Changer le mot de passe vous déconnecte partout ailleurs à l’instant : vos autres navigateurs, appareils et scripts d’API ont besoin du nouveau mot de passe. Le navigateur dans lequel vous l’avez changé reçoit une nouvelle connexion et reste connecté. Enregistrer le mot de passe que vous avez déjà ne change rien.
- <Since version="1.8.0" /> Un nouvel **E-mail** saisi ici n’est pas utilisé pour lier une connexion unique à votre compte tant qu’un administrateur ne l’a pas défini dans l’éditeur d’utilisateur. Voir [Quelles adresses sont de confiance](./single-sign-on.md#which-addresses-are-trusted).
- **Langue** définit la langue de LibrePhotos dans ce navigateur
- **Partage public** définit si vous pouvez être trouvé publiquement

## Paramètres {#settings}

Ces paramètres vous appartiennent. Ils changent ce que vous voyez, et la façon dont LibrePhotos lit et enregistre vos photos. Le LibrePhotos de personne d’autre ne change.

<Since version="1.8.0" /> Si l’enregistrement de ces paramètres ne répond pas dans les 30 secondes, LibrePhotos le dit et relit vos paramètres. Vos modifications restent, donc vous pouvez les enregistrer de nouveau.

<Since version="1.8.0" /> La page comporte cinq parties : **Langue et apparence**, **Compte et dossier de photos**, **Photos**, **Personnes, objets et recherche** et **Partage**. Chaque partie commence par ce que les gens modifient le plus souvent. Le reste se trouve derrière **Avancé** dans la même partie, fermé à l’ouverture de la page. La plupart des gens n’en ont jamais besoin. Rien n’a été retiré, et ce que vous aviez choisi reste tel quel.

**Avancé** s’ouvre à l’intérieur de la carte de sa partie, pour que l’on voie clairement à quelle partie appartient un paramètre. Chaque groupe de paramètres qu’il contient a son propre titre, et **Masquer les options avancées** à sa fin le referme.

Sous **Avancé**, la page liste ce que vous avez réglé autrement que le réglage standard, par exemple **Différent du réglage standard : Fuseau horaire**. Vous le voyez ainsi sans ouvrir la partie. Le réglage standard est ce qu’un nouveau compte obtient, et `GET /api/user-setting-defaults/` l’envoie.

### Trouver une section {#finding-a-section}

<Since version="1.4.0" /> La page Paramètres et la zone d’administration ont toutes deux une liste **Sur cette page**. Sur un grand écran, elle se place à droite des cartes ; sur un téléphone ou une fenêtre étroite, c’est une rangée de boutons sous la barre du haut qui défile sur le côté. L’entrée de la carte que vous regardez est mise en évidence, et en choisir une fait défiler jusqu’à sa carte.

Chaque carte a aussi son propre lien. Survolez le titre d’une carte et cliquez sur le **#** à côté pour copier le lien, par exemple `https://photos.example.com/settings#settings-faces` ou `/admin#admin-services`. Ouvrir un tel lien fait défiler directement jusqu’à cette carte et la met en évidence un instant, ce qui est pratique quand vous indiquez un paramètre à quelqu’un. <Since version="1.8.0" /> Un lien vers une carte sous **Avancé** ouvre d’abord cette partie. Les liens d’avant 1.8.0 fonctionnent toujours.

Vous pouvez aussi chercher : appuyez sur <kbd>Ctrl</kbd>+<kbd>K</kbd> et tapez ce que vous voulez modifier, par exemple `time zone`, `captions` ou `duplicate`. Le résultat ouvre la bonne carte.

### Langue et apparence {#interface}

- **Langue** est la langue de LibrePhotos dans ce navigateur. Elle sert aussi à nommer les [objets](../search.md) que LibrePhotos trouve dans vos photos.
- <Since version="1.8.0" /> **Clair ou sombre** est l’apparence de LibrePhotos sur cet appareil : clair, sombre, ou comme l’appareil.
- **Durée par photo dans un diaporama** est le temps pendant lequel chaque photo reste affichée dans un diaporama. Par défaut 5 secondes.
- <Since version="1.5.0" /> **Afficher les nouveautés après les mises à jour** Après une mise à jour de LibrePhotos, une petite carte **Nouveautés** montre une fois les points forts de la nouvelle version, dans le coin de la première page que vous ouvrez. Désactivez-la pour ne jamais voir la carte. **Menu du compte > Nouveautés** affiche les points forts à tout moment dans les deux cas. Par défaut **Activé**. Voir [La carte Nouveautés](../../installation/upgrading.md#whats-new).
- <Since version="1.8.0" /> **Afficher les souvenirs au-dessus de la chronologie** affiche la rangée de [souvenirs](../memories.md) en haut de la page **Photos**. Désactivez-le pour une chronologie sans elle ; la page **Souvenirs** reste où elle est. Par défaut **Activé**.

### Compte et dossier de photos {#account-and-photo-folder}

**Ouvrir le profil** mène à votre nom, votre photo, votre adresse e-mail et votre mot de passe ([Profil](#profile)).

Le **dossier de photos** est le dossier dont LibrePhotos affiche les photos, avec les dossiers qu’il contient. Un administrateur le voit ici et peut le modifier :

- **Choisir un autre dossier** ouvre une fenêtre avec la même liste de dossiers que les premières questions (voir [Où sont vos photos ?](../first-steps.md#photo-folder)). Cliquez sur le dossier qui contient vos photos, puis sur **Lire mes photos**. LibrePhotos commence à lire le nouveau dossier. Les photos qu’il affiche déjà depuis l’ancien dossier restent, aussi pendant que le disque de l’ancien dossier n’est pas connecté.
- <Since version="1.8.0" /> **Ne plus utiliser ce dossier** demande d’abord confirmation. Ensuite, LibrePhotos ne cherche plus de nouvelles photos à cet endroit, pas même dans une analyse en cours. Vous ne pouvez pas non plus ajouter de photos depuis le navigateur ou l’application du téléphone tant que vous n’avez pas choisi un autre dossier. Les photos que LibrePhotos affiche déjà restent, et rien n’est supprimé dans le dossier. Une bibliothèque avec des [dossiers supplémentaires](../library.md#library-folders) garde son dossier principal tant que ceux-ci ne sont pas retirés, sous **Administration > Utilisateurs > Modifier > Dossiers de la bibliothèque**.

![La fenêtre qui s’ouvre avec Choisir un autre dossier : Où sont vos photos ? Les photos que LibrePhotos affiche déjà sont conservées. La liste des dossiers avec les disques Data (D:) et Photos (E:) et les autres dossiers de Anna, le dossier Photos choisi, et les boutons Annuler et Lire mes photos.](/img/guide/choose-another-folder.webp)

Seul un administrateur peut choisir des dossiers. Les autres utilisateurs lisent ici si un dossier a été choisi pour eux. Voir [Modifier le dossier de photos d’un utilisateur](../managing-users.md#changing-a-users-scan-directory).

### Photos {#photos}

<Since version="1.4.0" /> **Comment vous marquez vos meilleures photos** choisit comment vous notez les photos sur le web. Par défaut **Favoris**.

- **Favoris** : un seul interrupteur en forme d’étoile. Ajouter un favori donne à la photo le nombre d’étoiles défini sous **Étoiles qui font un favori**. <Since version="1.9.0" /> Le retirer rend à la photo la note qu’elle avait avant, ou 0 si elle n’en avait pas. Voir [Favoris](../viewing-photos.md#favorites). Avec **Écrire les modifications dans les fichiers** activé, la nouvelle note est aussi écrite dans le fichier.
- **Étoiles** : notez les photos de 1 à 5 étoiles dans la visionneuse de photos (touches `0` à `5`) et sur la page de la photo, voyez leurs étoiles dans la grille, et définissez-les pour une sélection avec **Définir la note**. L’interrupteur des favoris disparaît dans ce mode, donc une note ne change que quand vous la définissez. Voir [Noter des photos avec des étoiles](../viewing-photos.md#rating-photos-with-stars).

<Since version="1.9.0" /> **Photos retenues et libellés de couleur** décide quand la visionneuse de photos, le menu de sélection et les options d’affichage de la chronologie proposent les [photos retenues, rejetées et libellés de couleur](../viewing-photos.md#flags-and-labels), et quand leurs touches fonctionnent. Par défaut **Auto**.

- **Auto** : ils apparaissent dès qu’une photo de votre bibliothèque en a un, par exemple depuis Lightroom ou digiKam.
- **Activé** : toujours.
- **Désactivé** : jamais. Les marques et libellés de vos fichiers sont quand même lus et conservés, donc l’activer plus tard les affiche tous. Une vue enregistrée de la chronologie qui n’affiche que les photos retenues ou une seule couleur affiche tout tant qu’ils sont masqués.

![Les paramètres des photos : Comment vous marquez vos meilleures photos, et en dessous Photos retenues et libellés de couleur avec Auto, Activé et Désactivé.](/img/guide/settings-photo-labels.webp)

Le reste de cette partie se trouve sous **Avancé**.

#### Fichiers, favoris et fuseau horaire {#metadata-options}

- **Écrire les modifications dans les fichiers** copie certaines de vos modifications dans vos fichiers, pour que d’autres applications les voient. Chaque option dit ce qu’elle écrit. Par défaut **Désactivé**.
  - **Désactivé** : les modifications restent dans LibrePhotos. Vos fichiers ne sont jamais modifiés.
  - **Enregistrer dans un fichier sidecar** : les notes, dates, rotations, légendes, tags, localisations et droits sont écrits dans un fichier `.xmp` à côté de la photo (un fichier existant, sinon un nouveau `IMG.jpg.xmp`, voir [Quel fichier sidecar est écrit](../exif-data.md#which-sidecar-is-written)). La photo elle-même n’est pas modifiée.
  - **Enregistrer dans le fichier multimédia** : les notes, dates, rotations, légendes, tags, localisations et droits sont écrits dans le fichier de la photo lui-même. Cela modifie vos originaux, donc gardez une sauvegarde. Les rotations ne sont écrites que dans les fichiers JPEG, PNG, TIFF et WebP ; les autres formats, comme HEIC, AVIF et RAW, gardent leur rotation dans LibrePhotos.

  Les tags sont écrits comme mots-clés du fichier. <Since version="1.5.0" /> Les mentions de droit d’auteur, les créateurs et les licences sont écrits aussi ([Droit d’auteur et licences](../rights.md#in-your-files)) ; les titres ne le sont pas. Les noms des personnes ne sont écrits qu’avec **Écrire les noms des personnes dans vos fichiers photo** (voir [Personnes](#face-options)). Les balises que chaque modification écrit sont listées dans [Données EXIF](../exif-data.md#what-librephotos-writes), et [Annuler l’écriture](../exif-data.md#undoing-write-back) explique comment les reprendre. Pendant que vous modifiez une date, une légende, des tags ou une localisation dans le [panneau latéral des détails de la photo](../photo-details.md), une ligne sous l’éditeur dit si cette modification atteint le fichier. Les photos importées depuis [Nextcloud](../library.md#nextcloud-integration) ne sont jamais écrites : LibrePhotos travaille sur une copie locale, que la prochaine analyse remplace quand le fichier change sur le serveur, et rien n’est renvoyé. Leurs modifications restent dans LibrePhotos.
- <Since version="1.4.0" /> **Écrire les modifications existantes dans les fichiers**, sous le choix ci-dessus, écrit avec **Écrire maintenant** les modifications que vous avez faites avant de l’activer, qui ne sont que dans LibrePhotos. Il écrit ce que portent vos photos : les notes supérieures à 0, les dates et localisations que vous avez définies à la main, les rotations, les légendes que vous avez écrites, les tags (comme mots-clés) et, avec **Écrire les noms des personnes dans vos fichiers photo** activé, les noms des personnes. Une photo sans rien de tout cela ne reçoit aucune écriture et aucun nouveau sidecar. La phrase au-dessus du bouton nomme les types et le nombre de photos ; la boîte de dialogue avant le démarrage liste chaque type avec son nombre. Pour les sidecars, c’est une simple confirmation ; pour les fichiers multimédias, elle demande en rouge, parce que vos originaux changent. Il s’exécute comme un job **Écrire les métadonnées dans les fichiers** : la ligne montre où il en est, et la liste des jobs contient les photos qui n’ont pas pu être écrites. Le bouton attend tant que **Écrire les modifications dans les fichiers** est **Désactivé** ou a une modification que vous n’avez pas enregistrée. Voir [Écrire les modifications de toute une bibliothèque](../exif-data.md#writing-the-edits-of-a-whole-library). <Since version="1.5.0" /> Il écrit aussi le droit d’auteur, le créateur et la licence que vous avez définis dans LibrePhotos.
- **Étoiles qui font un favori** est le nombre d’étoiles dont une photo a besoin pour être un favori. Les fichiers ne connaissent que les étoiles et n’ont pas de favori propre. En mode **Étoiles**, cela décide quand même quelles photos la page Favoris et le filtre des favoris de la chronologie affichent. Par défaut `4`
- **Fuseau horaire** est utilisé par les [règles de date](./date-rules) qui disent « dans le fuseau horaire par défaut de l’utilisateur » (par exemple les heures de création des vidéos, que les appareils enregistrent en UTC, et les heures des fichiers), et pour décider quel jour [Souvenirs](../memories.md) compte comme aujourd’hui. Il ne change pas la façon dont les dates sont affichées, et LibrePhotos ne l’écrit jamais dans vos fichiers. Le modifier ne redate pas les photos déjà dans votre bibliothèque : lancez **Réanalyser**, ou <Since version="1.4.0" /> cliquez ensuite sur **Appliquer** sous **Dates** sur la page Bibliothèque ([Appliquer les règles](./date-rules.md#applying-the-rules)). <Since version="1.9.0" /> Un nouveau compte reçoit le fuseau horaire du navigateur avec lequel il s’inscrit, et un utilisateur qu’un administrateur ajoute, ou qui arrive d’abord par connexion unique, reçoit celui de l’administrateur ; un administrateur créé avec `userName` et `userPass` dans `.env` démarre sur `UTC` ; les comptes créés par 1.8.0 ou plus ancienne démarraient sur `UTC`
- <Since version="1.5.0" /> **Droits de vos photos**, une carte à part, contient le créateur, la mention de droit d’auteur (`{year}` devient l’année de prise de vue d’une photo) et la licence que reçoivent vos photos quand leurs fichiers n’en indiquent aucune : les nouvelles photos à leur analyse, les photos que vous avez déjà quand vous cliquez sur **Appliquer à mes photos…**, qui demande s’il faut remplir seulement ce qui manque ou modifier chaque photo. Voir [Droit d’auteur et licences](../rights.md#default-rights-for-your-photos).

#### Comment LibrePhotos trouve la date d’une photo {#how-librephotos-finds-the-date-of-a-photo}

Une photo peut indiquer à plusieurs endroits quand elle a été prise. Ces règles décident laquelle compte. Voir [Règles de date](./date-rules).

#### Photos prises en rafale {#set-burst-detection-rules}

C’est la liste ordonnée des règles utilisées quand la [détection des piles](../stacks-and-file-variants.md) cherche des séquences en rafale, des photos prises en succession rapide. <Since version="1.9.0" /> Elle les cherche après chaque analyse et chaque importation ; avec toutes les règles désactivées, elle ne le fait pas.

Les règles se répartissent en deux catégories, indiquées par un badge **Fiable** ou **Estimation** :

- Les règles **Fiables** lisent ce que l’appareil a noté et sont activées par défaut : **EXIF Burst Mode Tag**, **EXIF Sequence Number** et **Filename Burst Pattern** (pour des noms comme `IMG_001_BURST001`).
- Les règles **Estimation** sont des estimations, présentes mais désactivées par défaut : **Timestamp Proximity** (photos à moins de deux secondes d’intervalle du même appareil) et **Visual Similarity** (photos consécutives visuellement proches).

Pour chaque règle, vous pouvez l’activer ou la désactiver, la supprimer, ou la faire glisser pour réordonner la liste. **Ajouter une règle** ouvre un catalogue de règles supplémentaires où l’on peut chercher, dont **Filename Burst Suffix Only**, **Custom Filename Pattern** et un **Timestamp Proximity (Loose)** plus large (environ cinq secondes, n’importe quel appareil). **Rétablir les valeurs par défaut** restaure l’ensemble par défaut. Les paramètres de chaque règle sont fixes et affichés à titre indicatif seulement ; il n’y a pas d’éditeur de paramètres ici.

#### Photos en double {#duplicate-detection}

Ce sont vos valeurs par défaut personnelles pour la liste déroulante **Options de détection** de la page des doublons. Elles préremplissent cette liste avant que vous ne cliquiez sur **Détecter les doublons**, plutôt que de lancer quoi que ce soit toutes seules. Voir [Détection des doublons](../duplicate-detection.md) pour le déroulement de la vérification.

- **À quel point deux photos doivent se ressembler** correspond à la **Sensibilité visuelle** de cette liste : **Stricte** (le moins de correspondances, les plus sûres), **Normale** (le réglage équilibré par défaut) ou **Souple** (le plus de correspondances, dont certaines fausses). Par défaut **Normale**
- **Commencer chaque recherche avec une liste vide** correspond à **Effacer les doublons en attente** là-bas : les doublons sur lesquels vous n’avez pas encore décidé sont retirés de la liste avant une nouvelle recherche. Aucune photo n’est supprimée. Par défaut **Désactivé**

#### Vidéos {#experimental-options}

**Convertir chaque vidéo avant sa lecture** convertit chaque vidéo en H.264 pendant que vous la lisez, y compris celles que votre navigateur aurait pu lire telles quelles. Vous en avez rarement besoin : une vidéo que votre navigateur ne peut pas lire est convertie de toute façon, sans cet interrupteur (voir [Vidéos que votre navigateur ne peut pas lire](../photo-viewer.md#videos-your-browser-cannot-play)). Les conversions sont plafonnées à 720 lignes, donc l’activer signifie aussi regarder une vidéo 4K en 720p.

La première fois que vous lisez une vidéo en cours de conversion, elle est convertie pendant la lecture. Une conversion en direct n’a pas de durée connue, donc cette première lecture n’a pas de durée et ne permet pas de se déplacer : la barre de défilement et les raccourcis de déplacement ne font rien, et le lecteur le dit. Une fois que vous avez fini de regarder, cette même conversion est écrite dans un fichier en arrière-plan, après coup plutôt qu’en même temps, pour ne jamais ralentir la vidéo que vous regardez, et chaque lecture suivante de cette vidéo en est servie : une vidéo ordinaire avec une durée, une barre de défilement et des touches de déplacement qui fonctionnent.

Les copies converties sont conservées sous `protected_media/transcoded/` et coûtent entre 10 et 20 Mo par minute de vidéo, selon la quantité de mouvement. Le stock est plafonné et supprime les vidéos que vous n’avez pas regardées depuis le plus longtemps ; un administrateur peut changer le plafond, ou tout désactiver, avec [`TRANSCODE_CACHE_MAX_GB`](../../installation/features-videos-thumbnails.md#cached-video-conversions).

### Personnes, objets et recherche {#people-things-and-search}

**Nommer des personnes** ouvre la [page pour nommer les personnes](../face-recognition.md). Le reste de cette partie se trouve sous **Avancé**.

#### Objets et recherche {#scan-confidence}

**Combien d’objets LibrePhotos nomme dans une photo** définit le degré de certitude dont LibrePhotos a besoin avant de nommer un objet, comme une plage ou un chien. **Seulement les sûrs** en nomme moins, **Plus** et **Tous** en nomment davantage, et plus d’erreurs. Cela concerne les nouvelles photos. Pour toutes les autres, choisissez **Rechercher de nouveau les objets dans toutes les photos** sur la page Bibliothèque. Par défaut **Standard**.

##### Photos qui ressemblent seulement à ce que vous cherchez {#semantic-search}

**Photos qui ressemblent seulement à ce que vous cherchez** est le nombre de photos qu’une recherche ajoute parce qu’elles ressemblent au texte recherché : jusqu’à 100, 50 ou 10. **Aucune** cherche uniquement par texte. Par défaut jusqu’à 100. Pour plus d’informations, voir [Recherche](../search.md#enabling-semantic-search).

#### Personnes {#face-options}

LibrePhotos place les visages qui se ressemblent et n’ont pas de nom dans un même groupe, pour que vous puissiez les nommer d’un coup ([regroupement des visages](../face-recognition.md)). La plupart de ces paramètres décident comment. Le degré de certitude d’une correspondance suggérée se règle sur le tableau de bord des visages avec **Certitude minimale** dans son **Filtre**, pas ici.

- <Since version="1.5.0" /> **Ignorer les petits visages** saute les visages que le détecteur de visages trouve et qui sont plus petits qu’une part du côté le plus court de la photo, comme des inconnus loin à l’arrière-plan ou des visages dans une foule. Les options sont **Désactivé**, `2%`, `4%` et `8%` ; à côté, une photo d’exemple marque d’un cadre rouge en pointillés les visages qu’un choix saute, et la ligne en dessous dit ce que cela représente en pixels (4 % fait moins de 43 px sur une photo de 1080 px de haut). Cela s’applique aux photos analysées à partir de maintenant : les visages déjà trouvés restent (supprimez-les sur le [tableau de bord des visages](../face-recognition.md#delete-faces)), et les régions de visage enregistrées dans le fichier et les visages que vous [dessinez à la main](../face-recognition.md#add-a-face-the-scan-missed) sont toujours conservés. Par défaut **Désactivé**.
- **Visages pour former un groupe** est le plus petit nombre de visages qui forment un groupe ; un nombre plus petit crée plus de groupes. Les options sont **Auto**, `2`, `4`, `8` et `16`. Par défaut **Auto**, qui laisse LibrePhotos choisir pour vous.
- **Sévérité des groupes** : un nombre plus élevé ne regroupe que les visages qui se ressemblent nettement, et laisse plus de visages sans groupe. Les options sont `1`, `2`, `4`, `8` et `16`. Par défaut `1`
- **Réunir les groupes qui semblent être la même personne** réunit les groupes dont les visages sont aussi proches ; une valeur plus élevée réunit plus de groupes d’une même personne, et **Très élevé** peut aussi réunir des personnes qui se ressemblent, comme des frères et sœurs. Les options sont **Désactivé** (0), **Petit** (0,9), **Normal** (0,95), **Élevé** (1,0) et **Très élevé** (1,05), des distances entre encodages de visages ramenés à une longueur de 1 (deux photos d’une même personne sont à environ 0,9 l’une de l’autre). Par défaut **Normal**.
- **Écrire les noms des personnes dans vos fichiers photo** : quand cette option est activée, les visages d’une photo sont écrits comme balises de région XMP MWG-RS dans un fichier sidecar ou dans vos fichiers image, selon le choix fait sous **Écrire les modifications dans les fichiers**, chaque fois que vous nommez, ajoutez, supprimez ou restaurez un visage (avec ce paramètre **Désactivé**, l’interrupteur est désactivé et rien n’est écrit), si bien que les données des visages restent portables entre des applications comme Lightroom, digiKam et XnView. Les noms des personnes sont ajoutés aux mots-clés de la photo. Voir [Régions de visage](../exif-data.md#face-regions). Par défaut **Désactivé**

#### Légendes {#caption-context}

Ces interrupteurs indiquent au modèle de légendes ce que LibrePhotos sait déjà d’une photo, pour que la légende puisse dire qui s’y trouve et où elle a été prise. Tous sont activés par défaut.

- **Utiliser ce que LibrePhotos sait d’une photo** active le contexte. Par défaut **Activé**
- **Dire qui est sur la photo** inclut le nom d’une personne reconnue dans la consigne pour qu’il puisse apparaître dans la légende. Disponible seulement quand l’interrupteur ci-dessus est activé. Par défaut **Activé**
- **Dire où la photo a été prise** inclut la localisation géocodée de la photo dans la consigne. Disponible seulement quand l’interrupteur ci-dessus est activé. Par défaut **Activé**

Voir [Légendes des images](../image-captioning.md) pour le modèle de légendes lui-même.

### Partage {#sharing}

<Since version="1.9.0" /> Cette partie apparaît [dès que le partage mène quelque part](../sharing.md#when-sharing-shows).

**Afficher les noms des personnes sur les photos que vous partagez** : les personnes avec qui vous partagez des photos voient toujours la date, le lieu et les objets d’une photo. Avec cette option activée, elles voient aussi les noms que vous avez donnés aux personnes. Par défaut **Désactivé**. Le reste de cette partie se trouve sous **Avancé**.

#### Ce que montrent vos liens publics {#public-sharing-defaults}

Ces interrupteurs décident de ce que montrent les liens publics. Les liens de photos les utilisent toujours, y compris les liens que vous avez déjà créés, donc en désactiver un masque ce détail sur tous les liens publics de photos à la fois. Les liens d’albums les utilisent, sauf si les réglages de lien propres à l’album les remplacent. <Since version="1.9.0" /> **Partager les horodatages des photos** est activé pour un nouveau compte ; les autres sont désactivés, et les cinq le sont pour un compte créé par 1.8.0 ou plus ancienne.

- **Partager les horodatages des photos** : montrer quand les photos ont été prises.
- **Partager les informations de localisation** : montrer où les photos ont été prises.
- **Partager les informations de l’appareil photo** : montrer la marque, le modèle et les réglages de l’appareil photo.
- **Partager les légendes** : montrer les descriptions des photos.
- **Partager les visages détectés** : montrer les personnes reconnues sur les photos.

#### Galerie publique {#public-gallery-user}

<Since version="1.5.0" /> Tant que l’administrateur a ouvert la [galerie publique](../public-links.md#public-gallery), une carte **Galerie publique** suit : **Afficher mes photos publiques dans la galerie publique** (désactivé par défaut) place vos photos publiques sur la page d’accueil du serveur à côté de celles de tout le monde. À côté, **Ce que voient les visiteurs de vos photos** liste ce que la galerie montre, d’après les interrupteurs ci-dessus.

## Versions antérieures {#earlier-versions}

Comment les anciennes versions différaient, de la plus récente à la plus ancienne.

**Jusqu’à 1.7.0**

- [Photos](#photos) : **Comment vous marquez vos meilleures photos** s’appelait **Style de notation**.
- [Photos prises en rafale](#set-burst-detection-rules) : **Fiable** et **Estimation** s’appelaient **Hard** et **Soft**.
- [Objets et recherche](#scan-confidence) : ce paramètre s’appelait **Niveau de confiance**.
- [Personnes](#face-options) : les options des visages s’appelaient **Taille minimale des visages**, **Taille minimale des groupes**, **Échantillons minimaux**, **Epsilon de sélection des groupes** et **Écrire les tags de visage dans les fichiers image**.

**Jusqu’à 1.6.0**

- [Photos qui ressemblent seulement à ce que vous cherchez](#semantic-search) : la valeur par défaut était **Aucune**.

**Jusqu’à 1.4.0**

- [Galerie publique](#public-gallery-user) : les interrupteurs de ce que montrent vos liens publics n’étaient pas enregistrés : après l’enregistrement (**Mettre à jour** dans l’invite **Enregistrer les modifications ?**), ils étaient de nouveau désactivés à la visite suivante, et les liens publics ne partageaient aucun de ces détails sauf si un lien d’album les activait.

**Jusqu’à 1.3.0**

- [Fichiers, favoris et fuseau horaire](#metadata-options) : **Écrire les modifications dans les fichiers** s’appelait **Synchroniser les métadonnées sur le disque**. Il n’écrivait ni légendes, ni tags, ni localisations, et il écrivait bien dans les copies locales des photos Nextcloud.
- [Personnes](#face-options) : les options de **Réunir les groupes qui semblent être la même personne** allaient de 0,025 à 0,2, trop petites pour fusionner quoi que ce soit. Un choix enregistré garde son nom lors de la mise à jour.
