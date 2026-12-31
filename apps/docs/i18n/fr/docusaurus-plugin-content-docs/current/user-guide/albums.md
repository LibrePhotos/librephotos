---
title: "Albums"
description: "Gérer vos albums de photos dans LibrePhotos"
sidebar_position: 4
---

# Albums

LibrePhotos prend en charge plusieurs types d’albums pour vous aider à organiser votre photothèque.

<Screenshot id="albums" />

## Types d’albums {#album-types}

### Albums d’utilisateur (Mes albums) {#user-albums-my-albums}
Des albums que vous créez à la main pour organiser vos photos comme vous le voulez. Vous pouvez y ajouter n’importe quelles photos. Pour en garder beaucoup en ordre, regroupez-les en [collections](#grouping-albums-into-collections).

### Albums de personnes {#people-albums}
Des albums générés automatiquement à partir de la reconnaissance faciale. Chaque personne reconnue a son propre album.

La page Personnes montre chaque personne sous la forme d’une image ronde de son visage de couverture, le même visage que celui de la page Albums ; son nom et son nombre de visages se trouvent en dessous. Choisir **Définir comme couverture…** sur la page d’une personne fait aussi du visage de cette personne sur la photo son visage de couverture. Une personne dont le visage n’a pas encore d’image montre à la place toute la photo de couverture, et une personne sans visages montre un espace réservé.

<Screenshot id="faces" />

La page d’une personne a un bouton **⋮** (**Actions sur la personne**) à droite de son en-tête :

- **Renommer** renomme la personne. Un nom qu’une autre personne porte déjà propose plutôt **Fusionner avec** cette personne (voir plus bas).
- **Ajouter une date de naissance…** (**Date de naissance…** quand il y en a déjà une) définit, modifie ou retire la date de naissance de la personne (voir plus bas).
- **Groupes…** place la personne dans vos groupes de personnes (voir plus bas).
- **Fusionner avec…** fusionne cette personne avec une autre que vous choisissez parmi vos personnes, puis affiche la page de cette personne.
- **Vérifier les visages** ouvre la [page Visages](./face-recognition.md#open-the-face-dashboard) sur l’onglet **Nommés**, en n’affichant que les visages de cette personne. Retirez la pastille de la personne dans sa barre d’outils pour revoir les visages de tout le monde.
- **Supprimer la personne** retire la personne de Personnes et vous y ramène. Les photos restent dans votre bibliothèque ; les visages étiquetés avec cette personne retournent parmi les visages inconnus, où vous pouvez les étiqueter de nouveau.

Une photo qui apparaît sous la mauvaise personne peut en être retirée depuis la page de cette personne : sélectionnez-la (ou plusieurs), ouvrez le menu **⋮** de la sélection et choisissez **Retirer de cette personne** sous **Actions sur l’album**. Après votre confirmation, les visages de la personne sur ces photos retournent parmi les visages inconnus de la [page Visages](./face-recognition.md), et les photos quittent la page de la personne ; elles restent dans votre bibliothèque et dans tous les albums. Cela fonctionne sur des photos sélectionnées une à une, pas après **Tout sélectionner**. Si vous écrivez les tags de visages dans vos fichiers, les fichiers sont mis à jour aussi.

#### Date de naissance et âge {#birth-date-and-age}

<Since version="1.5.0" /> Une personne peut avoir une date de naissance. Définissez-la avec **Ajouter une date de naissance…** dans le menu **⋮** de la personne, ou cliquez sur la ligne sous son nom quand il y en a une ; la boîte de dialogue a aussi **Retirer la date de naissance**. Une date dans le futur est refusée, et la boîte de dialogue avertit quand certaines photos de la personne sont antérieures à la date, car il s’agit souvent d’une mauvaise date ou d’un mauvais visage.

Avec une date de naissance, la page de la personne affiche « Né·e le _date_ · _N_ ans » sous son nom, et son âge chaque jour à côté de la date du jour (« Âge 6 », « 4 mois », « Nouveau-né·e »). Les photos sans date, ou antérieures à la naissance, n’affichent aucun âge. Une personne sans date de naissance s’affiche comme avant.

<Since version="1.8.0" /> Le même âge s’affiche dans la section **Personnes** de la photo, sous le nom de chaque visage, tel qu’il était le jour où la photo a été prise (« Âge 3 », « 4 mois », « Nouveau-né·e »). Il suit les mêmes règles : pas d’âge pour une personne sans date de naissance, une photo sans date, ou une photo antérieure à la naissance. Les liens publics, les albums partagés et les photos qu’un autre utilisateur partage avec vous ne l’affichent jamais.

<Since version="1.9.0" /> Pendant qu’un [diaporama](./photo-viewer.md#toolbar) se déroule, le coin inférieur gauche affiche les personnes de la photo qui ont une date de naissance, chacune avec son âge sur cette photo (« Emma · Âge 3 »), selon les mêmes règles. Autour de l’anniversaire d’une personne, les [Souvenirs](./memories.md#birthdays) ressortent aussi ses photos de chaque anniversaire précédent.

Vous seul voyez une date de naissance : elle ne fait pas partie des albums partagés, des liens publics ni de ce que les autres utilisateurs voient d’une photo. L’[entraînement des visages](./face-suggestions.md) l’utilise aussi : il ne propose jamais une personne pour un visage sur une photo prise avant sa date de naissance.

#### Groupes de personnes {#groups-of-people}

<Since version="1.4.0" /> Les groupes rassemblent des personnes, par exemple « Famille », « Travail » ou « Club d’escalade », pour que vous puissiez regarder un cercle à la fois. Une personne peut être dans plusieurs groupes, et vous seul voyez vos groupes.

- Pour placer une personne dans des groupes, ouvrez le **⋮** de sa vignette sur la page Personnes (ou sur sa page) et choisissez **Groupes…**. Cochez les groupes auxquels elle appartient ; chaque coche est enregistrée aussitôt. Saisissez un nom sous la liste et cliquez sur **Ajouter** pour créer un nouveau groupe contenant cette personne. <Since version="1.8.0" /> Si un enregistrement ne reçoit pas de réponse en 30 secondes, LibrePhotos le signale et relit la personne ; une coche que vous faites entre-temps est conservée.
- Pour n’afficher qu’un groupe, utilisez le bouton de groupe dans l’en-tête Personnes (il indique **Toutes les personnes** tant que vous n’en choisissez pas un). Sur un téléphone, il se trouve dans le **⋮** de l’en-tête, sous **Groupes**. La liste montre chaque groupe avec le nombre de personnes qu’il contient. La page garde le choix dans son adresse : **Retour** depuis une personne ramène donc au même groupe.
- **Gérer les groupes…** en bas de cette liste permet de renommer et de supprimer des groupes et d’en ajouter. Supprimer un groupe conserve ses personnes.

Quand vous fusionnez deux personnes, la personne avec laquelle vous fusionnez rejoint tous les groupes où se trouvait la personne fusionnée. La [page Visages](./face-suggestions.md#browse-people) offre le même choix sous **Groupes** dans son **Filtrer**, pour étiqueter un groupe à la fois.

#### Fusionner deux personnes {#merging-two-people}

<Since version="1.4.0" /> Une même personne peut se retrouver sous deux noms : une faute de frappe, un surnom, ou deux groupes de visages que vous avez étiquetés séparément. Deux personnes ne peuvent pas porter le même nom : donner à une personne un nom qu’une autre a déjà signifie donc que c’est la même personne. La boîte de dialogue de renommage (sur la page Personnes, la page de la personne ou la page Visages) affiche **Fusionner avec** suivi de ce nom au lieu de **Renommer**. Sur la page d’une personne, **Fusionner avec…** dans le menu **⋮** fait la même chose avec une personne que vous choisissez dans une liste.

Avant que quoi que ce soit change, vous confirmez la fusion. Ensuite :

- tous les visages de la personne fusionnée passent à la personne avec laquelle vous fusionnez, y compris les visages que LibrePhotos ne fait que lui suggérer, si bien que les photos apparaissent sur la page de cette personne et dans une recherche de son nom ;
- la personne fusionnée disparaît de Personnes ;
- la personne avec laquelle vous fusionnez garde son nom et sa photo de couverture.

Une fusion ne peut pas être annulée. Si vous écrivez les tags de visages dans vos fichiers, les fichiers des photos déplacées sont mis à jour en arrière-plan. Le classificateur de visages prend en compte les étiquettes fusionnées la prochaine fois que vous lancez [Trouver plus de photos de ces personnes](./face-suggestions.md).

<Since version="1.8.0" /> Le serveur s’en tient lui aussi à une personne par nom : renommer une personne avec un nom qu’une autre de vos personnes porte déjà est refusé, et deux étiquetages ou analyses de visages qui nomment une nouvelle personne au même moment n’en font qu’une, pas deux. La mise à jour vers la 1.8.0 fusionne les personnes qui partagent déjà un nom, comme le ferait **Fusionner avec** : celle qui est partagée avec quelqu’un reste, sinon celle qui a le plus de visages, sinon la plus ancienne. Elle garde son nom, sa couverture, sa date de naissance et ses partages, et reprend les visages et les groupes des autres. Comme avec **Fusionner avec**, les partages des autres disparaissent avec elles : si vous n’aviez partagé qu’une des autres avec quelqu’un, partagez de nouveau la personne conservée avec lui.

<Since version="1.10.0" /> Les majuscules, les minuscules et les espaces autour d’un nom ne comptent pas : « Anna », « anna » et « Anna  » sont une seule personne, que le nom vienne de vous ou des tags de visages d’une photo. `ß` compte comme `ss`. La mise à jour vers la 1.10.0 fusionne les personnes dont les noms ne diffèrent que par cela, avec la même règle pour choisir celle qui reste :

- La fusion ne peut pas être annulée. Avec PostgreSQL, [faites une sauvegarde](../installation/upgrading.md) avant la mise à jour ; avec SQLite et sous Windows, LibrePhotos [la fait lui-même](../installation/upgrading.md#sqlite-backups).
- Deux personnes pour lesquelles vous avez choisi **Pas la même personne** restent deux. Celle qui a le moins de visages reçoit un numéro, par exemple « anna (2) ». Renommez-la comme vous voulez.
- La personne fusionnée n’est masquée que si toutes l’étaient.
- Personne ne voit plus de photos qu’avant. La personne conservée reste partagée avec les mêmes utilisateurs ; les partages des autres prennent fin. Un utilisateur qui voyait les deux personnes voit toujours les photos des deux. Sinon, les photos venues des autres attendent votre approbation sur la personne conservée.

#### Fusions suggérées {#suggested-merges}

<Since version="1.9.0" /> LibrePhotos peut signaler les personnes qui sont probablement la même personne ([#3037](https://github.com/LibrePhotos/librephotos/issues/3037)). Sur la page **Personnes**, choisissez **Fusions suggérées** dans la barre d’outils (sur un téléphone, elle se trouve dans le menu **⋯**, **Trier, filtrer et gérer les personnes**). La boîte de dialogue liste des paires de vos personnes dont les visages se ressemblent, les plus semblables d’abord. Chaque paire montre jusqu’à quatre visages des deux personnes côte à côte, leur nombre de visages et leur ressemblance, par exemple « Ressemblance : 92 % ». Au-dessus de la liste, choisissez quelles personnes comparer : **Nommées** associe entre elles les personnes que vous avez nommées, **Sans nom** associe entre eux les groupes créés par [Rechercher les visages similaires](./face-suggestions.md), comme « Personne sans nom 14 », et **Toutes** associe aussi un tel groupe à une personne que vous avez nommée. La boîte de dialogue affiche les 50 paires les plus semblables ; rouvrez-la après y avoir répondu pour voir les suivantes.

Pour comparer deux personnes, LibrePhotos fait la moyenne des visages de chaque personne en un seul visage : jusqu’à 32 des visages ajoutés le plus récemment d’une personne nommée, et, pour une personne sans nom, les visages de son groupe tels que **Rechercher les visages similaires** les a regroupés pour la dernière fois. Deux personnes sont suggérées quand leurs visages moyens se ressemblent à au moins 60 %. Les visages supprimés et les visages des photos de la corbeille, des photos masquées et des photos manquantes sont écartés. Une personne sans nom n’est suggérée que tant qu’il lui reste un visage que vous n’avez pas nommé : un groupe dont vous avez nommé ou supprimé tous les visages n’est donc pas suggéré. Dans une grande bibliothèque, LibrePhotos compare au plus 3 000 personnes : les personnes nommées qui ont le plus de visages, puis les personnes sans nom qui ont le plus de visages restant à nommer.

Pour chaque paire :

- **Fusionner** fusionne la personne de droite avec la personne de gauche, après votre confirmation, comme le fait **Fusionner avec** (voir plus haut). La personne de gauche reste : une personne nommée plutôt que sans nom, puis celle qui a le plus de visages, puis la plus ancienne. Elle garde son nom et sa photo de couverture. Quand une personne sans nom est fusionnée avec une personne nommée, ses visages deviennent des suggestions de cette personne sur la [page Visages](./face-suggestions.md#answer-many-faces-at-once), à confirmer là ; ils ne sont pas encore nommés. Deux personnes sans nom fusionnent en une seule personne sans nom.
- **Pas la même personne** retire la paire de la liste, et LibrePhotos ne la suggère plus. La réponse tient aussi après une fusion : si vous avez dit qu’Ana et Ben ne sont pas la même personne, puis que vous fusionnez Ana avec Anna, Anna et Ben ne sont pas suggérés non plus. Supprimer une personne supprime ses réponses, et **Rechercher les visages similaires** aussi, pour les personnes sans nom qu’il regroupe de nouveau.

Pour fusionner plusieurs paires à la fois, cochez-les et choisissez **Fusionner _N_ paires sélectionnées**, ou choisissez **Fusionner les _N_ paires sûres** pour chaque paire listée qui se ressemble à 90 % ou plus. Une boîte de dialogue demande d’abord confirmation ; ces fusions ne peuvent pas non plus être annulées. Les paires sont fusionnées l’une après l’autre. Une paire dont une personne a déjà été fusionnée ou supprimée, y compris par une paire précédente du même lot, est ignorée. Une paire qui n’a pas pu être fusionnée, par exemple parce que quelqu’un a modifié les mêmes personnes pendant l’opération, n’arrête pas les autres. Le message qui suit la fusion indique combien de paires ont été fusionnées, ignorées et non fusionnées ; réessayez celles qui ne l’ont pas été.

#### Masquer des personnes et filtrer la page Personnes {#hiding-people}

<Since version="1.9.0" /> Masquez les personnes que vous ne voulez pas voir sur la page Personnes, par exemple un inconnu que vous avez nommé un jour ou quelqu’un d’il y a longtemps ([#3038](https://github.com/LibrePhotos/librephotos/issues/3038)). Une personne masquée quitte la page Personnes, la rangée de personnes des pages Albums et Explorer, les suggestions de recherche, la liste des personnes du filtre de recherche, les souvenirs d’[anniversaires](./memories.md#birthdays) et votre **Rewind** annuel. Rien d’autre ne change : ses visages gardent leur nom, ses photos restent dans la chronologie, dans les albums et sur sa propre page, et une recherche de son nom la trouve toujours.

- Pour masquer une personne, ouvrez le **⋮** de sa vignette et choisissez **Masquer**.
- Pour en masquer plusieurs, cochez la case ronde dans le coin de chaque vignette. Une barre au-dessus des personnes indique combien sont sélectionnées et propose **Masquer**, **Tout sélectionner** (toutes les personnes que la page affiche) et **Effacer la sélection**. Un message confirme combien de personnes ont été masquées et comporte **Annuler**.
- Pour voir les personnes masquées, ouvrez **Filtrer** dans l’en-tête Personnes et choisissez **Masquées**. Là, **Afficher à nouveau** (dans le **⋮** d’une vignette ou pour une sélection) ramène les personnes.
- **Nombre minimal de photos** dans le même **Filtrer** écarte les personnes présentes sur moins de photos à vous. Il compte les photos, pas les visages, et seulement les photos que la chronologie affiche.

La page garde le filtre dans son adresse : **Retour** depuis une personne ramène donc à la même liste. Un point sur le bouton **Filtrer** indique que la liste est restreinte. Le masquage fonctionne pour les personnes que vous avez nommées ; les groupes sans nom de la [page Visages](./face-recognition.md) ne figurent pas sur la page Personnes. L’application mobile liste toujours les personnes masquées.

### Événements {#events}

<Screenshot id="events" />

Des albums qui regroupent vos photos en événements selon le moment où elles ont été prises. Le regroupement est purement chronologique : une photo rejoint l’événement en cours si elle a été prise moins de **1 jour et 12 heures** après la photo précédente déjà dans cet événement, si bien qu’un voyage continu reste un seul événement, quelle que soit sa durée. Un événement a besoin d’au moins deux photos : une photo isolée ne produit aucun album. Le lieu et les personnes reconnues ne servent pas au regroupement lui-même ; ils alimentent seulement le titre généré de l’album (par exemple « Week-end à Paris ») et sa position sur la carte.

<Since version="1.9.0" /> Sur la page d’un événement, une photo qui a un fichier RAW porte le badge **RAW**, comme dans la chronologie, et un lecteur d’écran lit la date à laquelle elle a été prise.

:::note
Contrairement aux albums Personnes, Lieux et Objets, les albums d’événements ne sont **pas** créés pendant une analyse. Pour les créer, ouvrez **Menu du compte > Bibliothèque**, trouvez la section **Albums d’événements** et cliquez sur **Générer** à côté de **Générer les albums d’événements** (ou lancez la commande **Générer les albums d’événements** depuis la recherche rapide), et relancez-la après avoir importé de nouvelles photos. **Régénérer les titres d’événements** ne fait qu’actualiser les titres des albums existants, ce qui est utile quand vous avez nommé des visages ou après que le géocodage inverse a renseigné des noms de lieux. Elle nettoie aussi les titres produits par la 1.2.1 et antérieures, qui pouvaient indiquer « with Unknown - Other » ou contenir une double espace. Voir [Système de tâches](./job-system.md) pour les tâches sous-jacentes.
:::

Les titres d’événements suivent la langue que vous avez choisie pour l’application web : « Wednesday Afternoon with Anna in Berlin » s’affiche « Mercredi après-midi avec Anna à Berlin » en français, dès que cette langue a la traduction. Les noms de lieux et de personnes restent tels quels. Un événement créé avant ce changement garde son titre anglais jusqu’à la prochaine exécution de **Générer les albums d’événements** ou de **Régénérer les titres d’événements** ; l’application mobile et la recherche utilisent toujours le titre anglais.

La couverture d’un événement sur la page **Événements** est sa première photo, jusqu’à ce que vous en choisissiez une autre avec **Actions sur l’événement** (⋮) → **Définir comme couverture…** sur la page de l’événement (voir [Définir la couverture d’un album](#setting-an-album-cover)). Relancer **Générer les albums d’événements** conserve votre choix : les événements sont mis à jour sur place et ne font que gagner des photos, et quand de nouvelles photos réunissent deux événements en un, l’événement fusionné garde la couverture de l’événement le plus ancien, ou celle de l’autre si l’ancien n’en avait pas. **Supprimer tous les albums d’événements** (Administration, **Outils d’administration**) supprime les choix avec les événements. Une couverture que vous masquez ou placez ensuite dans la corbeille est de nouveau remplacée par la première photo.

<Since version="1.8.0" /> Une couverture que vous choisissez pendant l’exécution de **Générer les albums d’événements** ou de **Régénérer les titres d’événements** est conservée, choisir une couverture ne rétablit jamais un ancien titre, et un événement que vous supprimez pendant l’une ou l’autre de ces tâches reste supprimé et la tâche se termine.

### Dossiers {#folders}

La page **Dossiers** liste les dossiers de votre dossier d’analyse. Chaque vignette montre la photo la plus récente du dossier ou de ses sous-dossiers (selon sa date de prise de vue), avec un petit badge de dossier dans son coin pour que les dossiers ne ressemblent pas à des albums. Les photos masquées, les photos de la corbeille et les photos des autres utilisateurs ne sont jamais la couverture d’un dossier. La liste **Tous les sous-dossiers** sur la page d’un dossier montre la même photo à côté de chaque dossier.

<Since version="1.7.0" /> Un dossier que le serveur n’a pas le droit d’explorer est écarté de la liste, et les autres dossiers sont toujours affichés. Sous Windows, c’est par exemple le lien masqué `My Documents` dans le dossier de profil d’un utilisateur.

<Since version="1.9.0" /> Sous Windows, un dossier compte ses photos quelle que soit l’écriture de son chemin : avec `\` ou avec `/`. Avant, la page restait vide quand le dossier de photos était réglé sur `C:/Photos` alors que l’analyse avait enregistré les fichiers sous `C:\Photos\...`.

### Albums de lieux {#places-albums}
Des albums générés automatiquement à partir des données de localisation GPS de vos photos.

La carte **Lieux** sous **Collections** sur la page Albums affiche une petite carte zoomée pour contenir vos lieux, ou le monde entier tant que vous n’en avez aucun ; cliquez dessus pour ouvrir la [page Lieux](./places.md#the-places-page).

### Tags {#tags}
Des albums pour **vos propres tags** : les étiquettes que vous saisissez vous-même, par opposition aux objets que détecte OpenCLIP. Chaque tag a un album, et la carte **Tags** sous **Collections** sur la page Albums ouvre leur liste, chacun avec son nombre de photos. Les tags arrivent aussi de vos fichiers : les mots-clés enregistrés dans le `Subject` XMP ou les `Keywords` IPTC d’une photo (y compris dans les fichiers associés `.xmp`, de sorte que les tags appliqués dans Lightroom ou digiKam sont repris) deviennent des tags pendant une analyse. Voir [Étiqueter les photos](tags.md) plus bas pour savoir comment les appliquer, et [Recherche](./search.md) pour trouver des photos par tag.

### Albums d’objets {#things-albums}
Des albums générés automatiquement à partir des objets et des scènes détectés dans vos photos. LibrePhotos trouve les objets avec OpenCLIP ; il n’y a pas de modèle à choisir.

<Since version="1.5.0" /> Pour retrouver les objets de vos photos, ouvrez **Menu du compte > Bibliothèque** et, sous le titre **Objets**, cliquez sur la flèche à côté de **Rechercher** et choisissez **Rechercher de nouveau les objets dans toutes les photos**. Il demande d’abord confirmation, car sur une grande bibliothèque l’opération dure des heures. Chaque photo est de nouveau étiquetée avec la liste actuelle d’objets, et les albums d’objets suivent ; vos propres tags, mots-clés et légendes restent tels quels. **Rechercher** seul ne couvre que les photos qui n’ont pas encore d’objets, ce qu’une analyse fait aussi d’elle-même. Chaque utilisateur l’exécute pour ses propres photos. Les albums créés à partir des `#hashtags` que vous avez saisis dans les légendes de photos sont toujours affichés, quel que soit le modèle actif.

<Since version="1.6.0" /> Une photo reçoit moins d’objets, et bien moins d’objets erronés : jusqu’à cinq, chacun seulement quand le modèle est assez sûr pour ce genre d’objet. Les personnes et les types d’images (capture d’écran, discussion, mème, graphique, dessin) comptent à quelques pour cent, tandis que les activités, les sports et les occasions exigent une quasi-certitude, car le modèle les devine surtout.

<Since version="1.5.0" /> Les objets s’affichent dans la langue que vous avez choisie sous **Paramètres > Langue et apparence > Langue**, dans les albums d’objets, le panneau d’infos de la photo et le nuage de mots des statistiques, dans la mesure où cette langue est traduite ; un objet sans traduction s’affiche en anglais. Survolez un objet traduit dans le panneau d’infos ou le nuage de mots pour voir son mot anglais. La recherche ne trouve les objets que par leur mot anglais : chercher *plage* ne donne rien, *beach* oui. Cliquer sur un objet cherche pour vous son mot anglais. Vos propres mots (voir plus bas) et les albums de hashtags s’affichent tels que vous les avez écrits.

#### Apprendre de nouveaux objets à LibrePhotos {#teaching-librephotos-new-things}

<Since version="1.5.0" /> LibrePhotos trouve les objets en comparant chaque photo à une liste d’environ 500 mots livrée avec lui (plage, chien, gâteau d’anniversaire, capture d’écran, ...). Il n’a besoin d’aucun entraînement pour en apprendre un nouveau : ajouter le mot à la liste suffit. Un administrateur peut ajouter ses propres mots, comme « tortue », « levain » ou « mur d’escalade » :

1. Créez un fichier texte nommé `custom_tags.txt` dans le dossier du modèle OpenCLIP : `protected_media/data_models/openclip_vitb32/` dans votre volume de données (`/protected_media/data_models/openclip_vitb32/custom_tags.txt` dans les conteneurs Docker). Pour le garder ailleurs, faites pointer `OPENCLIP_CUSTOM_TAGS` vers lui (voir [Variables d’environnement](../installation/features-videos-thumbnails.md#your-own-words-for-things)).
2. Écrivez un mot ou une courte expression par ligne. Les lignes vides et les lignes qui commencent par `#` sont ignorées, tout comme un mot que la liste a déjà (quelle que soit la casse).
3. Redémarrez le backend, ou attendez que plus personne n’ait lancé d’analyse ni de recherche depuis quelques minutes : le service `tags` lit le fichier à chaque chargement de son modèle, et il décharge le modèle quand il reste inactif. Le journal du backend indique alors combien de vos mots ont été ajoutés.

À savoir :

- Seules les photos étiquetées à partir de ce moment reçoivent vos mots. Pour étiqueter avec eux les photos que vous avez déjà, lancez **Rechercher de nouveau les objets dans toutes les photos** (voir plus haut).
- Chaque photo reçoit les mots qui lui conviennent le mieux dans toute la liste. Un mot précis (« tortue ») fonctionne bien ; un mot très générique (« chose », « photo », « extérieur ») concurrence les mots intégrés et peut les évincer des photos où ils conviennent mieux.
- <Since version="1.6.0" /> Une photo reçoit au plus deux de vos mots, et seulement ceux dont le modèle est assez sûr. Une photo reçoit au plus cinq objets en tout, et moins quand le modèle hésite : un mot qui n’apparaît jamais est peut-être simplement difficile à voir : décrivez-le plutôt. Écrivez `word = description`, par exemple `sourdough = a loaf of sourdough bread with a dark crust`. L’album porte toujours le nom du mot avant le `=`. Plusieurs descriptions séparées par `|` sont moyennées : `tortoise = a tortoise | a tortoise shell on grass`.
- <Since version="1.8.0" /> Un redémarrage pendant que le service `tags` prépare une liste modifiée est sans danger : il recommence depuis le début.
- Le fichier reste quand vous mettez LibrePhotos à jour, car il se trouve dans votre volume de données à côté du modèle téléchargé.

---

## Trier les listes d’albums {#sorting-album-lists}

<Since version="1.4.0" /> **Mes albums**, **Événements**, **Objets**, **Lieux**, **Personnes**, **Tags** et **Dossiers** ont un bouton **Trier** à droite de leur en-tête ; sur un téléphone, ou quand l’en-tête est [trop étroit pour ses noms](./viewing-photos.md#header-buttons), c’est une icône (sur **Personnes**, il se trouve dans le **⋮** de l’en-tête). Il nomme l’ordre actuel, par exemple **Tri : Nom**. Cliquez dessus et choisissez :

- sous **Trier par**, le critère de tri ;
- sous **Ordre**, le sens : **De A à Z** ou **De Z à A** pour les noms, **Plus nombreux d’abord** ou **Moins nombreux d’abord** pour les nombres, **Plus récents d’abord** ou **Plus anciens d’abord** pour les dates ;
- **Rétablir la valeur par défaut**, pour revenir à l’ordre habituel de la page. Il n’apparaît que tant que vous utilisez un autre ordre, et le fond coloré du bouton aussi.

| Page | Ordre habituel | Autres ordres |
| --- | --- | --- |
| Mes albums | Nom, de A à Z | Nombre de photos ; Date de prise de vue |
| Événements | Date de prise de vue, les plus récents d’abord | Nom ; Nombre de photos |
| Objets, Tags, Dossiers | Nom, de A à Z | Nombre de photos |
| Lieux | Taille du lieu, les plus grands d’abord (les pays d’abord, puis les lieux qui ont le plus de photos) | Nom ; Nombre de photos |
| Personnes | Nom, de A à Z | Nombre de visages |

**Date de prise de vue** sur Mes albums est le moment où la photo la plus ancienne de l’album a été prise, pas celui où vous avez créé l’album ; les photos de la corbeille ou masquées ne comptent pas, et les albums sans photo datée viennent en dernier. Les personnes sont triées selon leur nombre de visages, le nombre sous chaque nom sur la page Personnes. Les noms sont triés comme les gens les lisent : « Album 2 » vient avant « Album 10 », et les majuscules et minuscules n’ont pas d’importance.

Chaque page se souvient de son ordre dans votre navigateur : **Retour** depuis un album ramène donc à la même liste, au même endroit. L’ordre ne change que ce que vous voyez dans l’application web ; l’application mobile garde le sien.

---

## Définir la couverture d’un album {#setting-an-album-cover}

Vous pouvez personnaliser l’image de couverture des **albums de personnes**, des **albums d’utilisateur** et des **événements**. Il y a deux façons de le faire :

### Méthode 1 : utiliser le sélecteur de couverture (recommandé) {#method-1-using-the-cover-picker-recommended}

1. Allez à l’album que vous voulez personnaliser (une personne, un album d’utilisateur ou un événement)
2. Cliquez sur le **menu à trois points** (⋮) à droite de l’en-tête de l’album (**Actions sur l’album**, **Actions sur la personne** sur la page d’une personne, **Actions sur l’événement** sur la page d’un événement)
3. Cliquez sur **« Définir comme couverture… »**
4. Une fenêtre s’ouvre avec toutes les photos de l’album
5. Cliquez sur la photo que vous voulez utiliser comme couverture
6. La couverture est définie immédiatement

Sur un événement, le sélecteur marque la couverture en cours et commence par **Automatique**, qui revient à la première photo de l’événement.

<Since version="1.8.0" /> La couverture d’un album d’utilisateur est toujours une photo que l’album affiche. Une couverture que vous masquez, placez dans la corbeille ou retirez de l’album est remplacée par la première photo de l’album sur sa carte, pour vous, pour les personnes avec lesquelles vous l’avez partagé et sur son lien public, et revient quand vous la restaurez ou la remettez. Définir comme couverture une photo qui n’est pas dans l’album, ou qui est masquée ou dans la corbeille, est refusé.

:::tip
Le sélecteur de couverture charge les photos par lots de 50 pour de meilleures performances. Cliquez sur « Charger 50 photos de plus » pour voir d’autres photos si votre album est grand.
:::

### Méthode 2 : sélection rapide (raccourci) {#method-2-quick-selection-shortcut}

Si vous savez déjà quelle photo utiliser :

1. Allez à l’album
2. **Sélectionnez exactement une photo** : cliquez sur **Sélectionner** à droite de l’en-tête puis sur la photo, ou survolez-la et cliquez sur la case qui apparaît dans son coin supérieur gauche (hors du mode de sélection, un simple clic sur une photo l’ouvre dans la visionneuse au lieu de la sélectionner)
3. Cliquez sur le **menu à trois points** (⋮) de la barre de sélection
4. Cliquez sur **« Définir la couverture de l’album »**
5. La photo sélectionnée devient immédiatement la couverture

:::note
« Définir comme couverture… » et « Définir la couverture de l’album » n’apparaissent que sur un album de personne, un album d’utilisateur ou un événement. Ils ne seront pas visibles sur d’autres pages comme la chronologie principale, Objets ou Lieux. Les couvertures de dossiers sont toujours la photo la plus récente.
:::

---

## Créer des albums d’utilisateur {#creating-user-albums}

### Un album vide {#an-empty-album}

<Since version="1.4.0" /> Sur **Mes albums**, cliquez sur **Nouvel album** (le **+** sur un téléphone), donnez-lui un titre qu’aucun de vos albums n’a, et cliquez sur **Créer l’album**. Le nouvel album s’ouvre aussitôt. Il est vide et affiche une zone de dépôt : déposez-y des photos et des vidéos, ou cliquez sur **Importer des photos**, pour [les importer dans l’album](./upload.md#uploading-into-an-album). Vous pouvez aussi le remplir depuis votre bibliothèque comme ci-dessous.

Si **Mes albums** affiche une collection (voir [Regrouper des albums en collections](#grouping-albums-into-collections)), le nouvel album va dans cette collection, et la boîte de dialogue l’indique. Créé depuis **Tous** ou **Sans collection**, il n’est dans aucune collection et s’affiche sous **Sans collection**.

Les albums vides restent sur **Mes albums** avec une vignette d’espace réservé à la place d’une couverture, y compris quand vous retirez la dernière photo d’un album.

### À partir de photos que vous sélectionnez {#from-photos-you-select}

1. Sélectionnez une ou plusieurs photos depuis n’importe quelle vue : cliquez sur **Sélectionner** à droite de l’en-tête de la page (une icône sur un téléphone ou [dans un en-tête étroit](./viewing-photos.md#header-buttons)) puis sur les photos, ou cochez la case d’une photo. La barre de sélection apparaît sous l’en-tête pendant la sélection ; sa **✕** ou la touche **Échap** met fin à la sélection et l’efface. Sur un téléphone, la barre n’a que les boutons **+** et **⋮** (favori, partage, téléchargement et placement dans la corbeille sont dans le **⋮**), et les menus s’ouvrent comme une feuille depuis le bas de l’écran
2. Cliquez sur le bouton **+** (**Ajouter à un album ou à des tags**) de la barre de sélection
3. Cliquez sur **« Album »**
4. Au choix :
   - Saisissez un nom pour un nouvel album et cliquez sur « Créer »
   - Ou cliquez sur un album existant pour y ajouter les photos

---

## Renommer et supprimer des albums d’utilisateur {#renaming-and-deleting-user-albums}

Sur la page **Albums**, chaque carte d’album d’utilisateur a un **menu à trois points** (⋮) dans son coin supérieur droit. Il permet de :

- **Renommer** : saisissez un nouveau titre et confirmez. Les titres doivent être uniques ; la boîte de dialogue bloque un nom qu’un autre de vos albums utilise déjà.
- **Partager** : ouvrez la boîte de dialogue de partage de l’album (voir le [guide du partage](./sharing.md)).
- **Collections…** : placez l’album dans des collections (voir [Regrouper des albums en collections](#grouping-albums-into-collections)).
- **Supprimer** : une boîte de dialogue de confirmation apparaît avant la suppression de l’album.

La page de l’album propose les mêmes actions : le bouton **⋮** (**Actions sur l’album**) à droite de son en-tête propose **Importer dans cet album…** (voir [Importer dans un album](./upload.md#uploading-into-an-album)), **Renommer**, **Partager**, **Collections…**, **Verrouiller l’album** ou **Déverrouiller l’album** (voir [Verrouiller des albums d’utilisateur](#locking-user-albums-since-130)) et **Supprimer l’album**. Un nouveau titre s’affiche aussitôt sur la page, et après **Supprimer l’album** vous arrivez sur **Mes albums**. Le menu n’existe que pour vos propres albums ; sur un album que quelqu’un a partagé avec vous, il propose plutôt **Quitter l’album** (voir [Quitter un album partagé avec vous](./sharing.md#leaving-an-album-shared-with-you)).

:::caution
Supprimer un album est définitif et ne peut pas être annulé, mais cela ne supprime que l’album lui-même. Les photos qu’il contenait restent dans votre bibliothèque.
:::

---

## Fusionner et supprimer des albums en lot {#merging-and-deleting-albums-in-bulk}

<Since version="1.8.0" /> Sur **Mes albums**, chaque carte d’album a une case à cocher dans son coin inférieur droit. Cochez des albums pour afficher la barre de sélection. Avec deux albums cochés ou plus, choisissez **Fusionner…** et choisissez parmi eux l’**Album à conserver** : les photos et les membres partagés des autres albums cochés y sont déplacés, et ces albums sont supprimés, le tout en une seule étape. Les photos déjà dans l’album que vous conservez ne sont pas ajoutées deux fois. Un album verrouillé ne peut pas être celui que vous conservez, mais un album verrouillé peut être fusionné dans un autre.

- Un membre d’un album fusionné rejoint l’album que vous conservez avec son rôle là-bas. Quelqu’un qui peut ajouter des photos à un album fusionné peut aussi en ajouter à l’album que vous conservez ; s’il pouvait seulement le consulter auparavant, les photos qu’il y avait laissées sont d’abord retirées, comme quand vous changez vous-même son rôle.
- Les photos qu’un membre a ajoutées ne suivent que tant que ce membre peut encore ajouter des photos à l’album fusionné. Les photos restées après un changement de rôle d’un membre sont écartées.
- Les commentaires et les mentions « J’aime » sur les photos d’un album fusionné, et son lien public, partent avec lui.

Pour supprimer plusieurs albums, cochez-les et choisissez **Supprimer** dans la barre de sélection. Une boîte de dialogue de confirmation indique combien d’albums seront supprimés. Les photos et les vidéos qu’ils contiennent restent dans votre bibliothèque.

Seuls vos propres albums peuvent être sélectionnés, fusionnés ou supprimés en lot.

---

## Regrouper des albums en collections {#grouping-albums-into-collections}

Une collection est une étiquette pour des albums, comme « Voyages », « Famille » ou « Années 2000 ». Un album peut appartenir à autant de collections que vous voulez : un voyage en famille de 2004 peut donc être à la fois dans « Voyages », « Famille » et « Années 2000 ». Les collections ne font que regrouper des albums : un album reste un album, et supprimer une collection ne supprime jamais ses albums ni ses photos.

### Filtrer Mes albums {#filtering-my-albums}

Dès que vous avez une collection, **Mes albums** affiche une rangée de pastilles sous son en-tête : **Tous**, une pastille par collection avec le nombre d’albums qu’elle contient, et **Sans collection**. Cliquez sur une pastille pour n’afficher que ces albums ; l’en-tête indique alors combien d’albums elle contient. La collection choisie reste dans l’adresse de la page : **Retour** depuis un album ramène donc à la même liste filtrée.

### Placer un album dans des collections {#putting-an-album-into-collections}

1. Ouvrez le menu **⋮** de la carte de l’album sur **Mes albums**, ou le **⋮** (**Actions sur l’album**) à droite de l’en-tête de l’album lui-même.
2. Choisissez **Collections…**.
3. Cochez les collections auxquelles l’album appartient, et décochez les autres. Chaque coche est enregistrée aussitôt. <Since version="1.8.0" /> Si un enregistrement ne reçoit pas de réponse en 30 secondes, LibrePhotos le signale et relit l’album ; une coche que vous faites entre-temps est conservée.
4. Pour créer une nouvelle collection, saisissez son nom dans **Nouvelle collection** et cliquez sur **Ajouter** : elle est créée et l’album y est placé.
5. Cliquez sur **Terminé**.

<Since version="1.8.0" /> Les coches rapides sont enregistrées l’une après l’autre, si bien que l’album se retrouve exactement dans les collections cochées. Si un enregistrement échoue, la liste revient à ce qui est enregistré, y compris les coches faites pendant l’enregistrement ; cochez-les de nouveau. La liste **Groupes…** d’une personne fonctionne de la même façon.

### Renommer et supprimer des collections {#renaming-and-deleting-collections}

Ouvrez le **⋮** à la fin de la rangée de pastilles et choisissez **Gérer les collections…** (tant que vous n’avez aucune collection, cliquez plutôt sur **Nouvelle collection** sur **Mes albums**). La boîte de dialogue liste vos collections avec leur nombre d’albums :

- le bouton en forme de crayon renomme une collection ;
- le bouton en forme de corbeille la supprime, après votre confirmation. Ses albums restent dans **Mes albums** ;
- **Nouvelle collection** en bas en ajoute une.

Les noms de collections sont uniques par utilisateur, sans tenir compte des majuscules et minuscules : vous ne pouvez pas avoir à la fois « Voyages » et « voyages ».

:::note
Les collections sont privées. Quand vous partagez un album, les personnes avec lesquelles vous le partagez voient l’album mais pas vos collections, et elles ne peuvent pas placer votre album dans leurs propres collections.
:::

---

## Faire un livre photo à partir d’un album {#photo-book-from-an-album}

<Since version="1.10.0" /> Dans un de vos albums, cliquez sur le **menu à trois points** (⋮) à droite de l’en-tête et choisissez **Faire un livre photo**. LibrePhotos met les photos de l’album en page dans un livre, que vous pouvez modifier et télécharger en PDF. Voir [Livres photo](./photo-books.md).

---

## Partager des albums {#sharing-albums}

Les albums d’utilisateur peuvent être partagés avec d’autres utilisateurs de votre instance LibrePhotos, ou publiquement via un lien. Pour tous les détails sur les fonctions de partage, voir le [guide du partage](./sharing.md).

1. Allez à l’album d’utilisateur que vous voulez partager
2. Cliquez sur le **menu à trois points** (⋮) à droite de l’en-tête de l’album et choisissez **Partager** (ou, pendant une sélection de photos, dans le ⋮ de la barre de sélection, **Partager** sous « Actions sur l’album »)
3. Recherchez et sélectionnez les utilisateurs avec lesquels vous voulez partager

---

## Partage public par lien {#public-sharing-via-link}

Vous pouvez partager des albums publiquement avec n’importe qui via un lien unique, sans qu’il ait besoin d’un compte sur votre instance LibrePhotos :

1. Allez à l’album d’utilisateur que vous voulez partager publiquement
2. Cliquez sur le **menu à trois points** (⋮) à droite de l’en-tête de l’album et choisissez **« Partager »**
3. Dans la boîte de dialogue, activez **« Partage public »** : un identifiant d’URL unique est généré automatiquement et vous pouvez le partager avec n’importe qui
4. Cliquez sur **« Afficher les réglages »** pour personnaliser l’identifiant (3 à 64 caractères), définir une expiration (7, 30 ou 90 jours, ou jamais), et contrôler les informations que les visiteurs peuvent voir :
   - Données de localisation
   - Informations sur l’appareil photo
   - Horodatages
   - Légendes
   - Visages reconnus

Désactiver **« Partage public »** demande d’abord confirmation, car cela révoque définitivement le lien : l’ancienne adresse ne fonctionne plus jamais, et réactiver le partage en crée une nouvelle. Toute personne à qui vous aviez donné l’ancien lien a besoin du nouveau.

Une fois un album public, il apparaît sous **Partage → Liens publics**, où vous pouvez copier le lien, l’ouvrir, ou rouvrir la boîte de dialogue de partage pour en modifier les réglages. Les albums qui ne sont pas encore publics n’y figurent pas.

Les paramètres de confidentialité par défaut des nouveaux liens publics se configurent dans **Paramètres → Partage → Avancé → Ce que montrent vos liens publics**.

Les albums publics sont accessibles à `/public/s/{slug}` et comprennent une visionneuse avec la même navigation que l’application principale.

---

## Retirer des photos d’albums {#removing-photos-from-albums}

Pour retirer des photos d’un album d’utilisateur :

1. Allez à l’album d’utilisateur
2. Sélectionnez les photos que vous voulez retirer
3. <Since version="1.10.0" /> Cliquez sur **Remove from album** dans la barre de sélection, ou ouvrez le **menu à trois points** (⋮) et cliquez sur **Remove from album** sous **Actions sur l’album**

<Since version="1.10.0" /> Le message qui suit a un bouton **Annuler** qui remet les photos.

:::caution
Cela ne retire les photos que de l’album. Les photos originales restent dans votre bibliothèque.
:::

## Verrouiller des albums d’utilisateur {#locking-user-albums-since-130}

<Since version="1.3.0" />

Dans la liste des albums d’utilisateur, ouvrez le menu à trois points d’un album et choisissez **Verrouiller l’album** ; sur la page de l’album lui-même, le même élément se trouve dans le **⋮** à droite de son en-tête. Une icône de cadenas marque les albums verrouillés dans la liste, et un badge gris **Verrouillé** suit le titre sur la page de l’album. Choisissez **Déverrouiller l’album** dans les mêmes menus pour autoriser de nouveau les modifications.

Le verrouillage empêche d’ajouter des photos à l’album ou d’en retirer. Les albums verrouillés sont désactivés dans le sélecteur d’ajout à un album, et **Retirer les photos** est désactivé dans le menu de sélection d’un album verrouillé, avec la mention que l’album est verrouillé et doit d’abord être déverrouillé. Le verrou protège quelles photos sont dans l’album, pas les photos elles-mêmes : vous pouvez toujours les mettre en favori, les masquer, les partager, les étiqueter ou les supprimer, renommer l’album, changer sa couverture et gérer son partage.

L’API applique le verrou d’appartenance à l’album. Cela ne protège pas les photos sous-jacentes des modifications faites ailleurs dans votre bibliothèque et n’empêche pas de supprimer l’album lui-même.

## Versions précédentes {#earlier-versions}

En quoi les anciennes versions différaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.9.0**

- [Retirer des photos d’albums](#removing-photos-from-albums) : l’action n’était que dans le menu **⋮**, sous le nom **« Retirer les photos »**, et ne pouvait pas être annulée.

**Jusqu’à la 1.7.0**

- [Date de naissance et âge](#birth-date-and-age) : les âges ne s’affichaient que sur la page de la personne.
- [Événements](#events) : pendant l’exécution de **Générer les albums d’événements** ou de **Régénérer les titres d’événements**, la tâche pouvait défaire la couverture que vous aviez choisie, le choix pouvait défaire un nouveau titre, et supprimer un événement pouvait faire échouer la tâche ou ramener l’événement.
- [Apprendre de nouveaux objets à LibrePhotos](#teaching-librephotos-new-things) : après un redémarrage pendant que le service `tags` préparait une liste modifiée, il pouvait garder les nombres d’une autre liste, et des photos recevaient de mauvais objets.
- [Méthode 1 : utiliser le sélecteur de couverture (recommandé)](#method-1-using-the-cover-picker-recommended) : la carte d’un album gardait une couverture que vous aviez masquée, supprimée ou retirée de l’album, et les personnes avec lesquelles vous aviez partagé l’album pouvaient voir la date, la note et l’état masqué de cette photo.
- [Placer un album dans des collections](#putting-an-album-into-collections) : deux coches rapides pouvaient laisser une case cochée qui n’avait jamais été enregistrée, et une case cochée pendant que **Ajouter** créait une collection pouvait être décochée de nouveau.

**Jusqu’à la 1.6.0**

- [Dossiers](#folders) : un dossier que le serveur n’a pas le droit d’explorer faisait échouer toute la page avec « Error scanning directory ».

**Jusqu’à la 1.5.x**

- [Albums d’objets](#things-albums) : une photo recevait jusqu’à dix objets issus d’une liste plus longue, et la plupart étaient faux ou disaient peu de chose, comme « teenager », « meditating », « bachelor party » ou « receipt » sur une capture d’écran de discussion. Les photos gardent leurs anciens objets jusqu’à ce que vous lanciez **Rechercher de nouveau les objets dans toutes les photos**.
- [Apprendre de nouveaux objets à LibrePhotos](#teaching-librephotos-new-things) : chaque ligne était un simple mot, et une photo recevait jusqu’à dix objets, dont beaucoup de faux.

**Jusqu’à la 1.3.0**

- [Albums de personnes](#people-albums) : la page Personnes montrait la photo de couverture entière pour tout le monde.
- [Groupes de personnes](#groups-of-people) : les personnes ne pouvaient pas être regroupées.
- [Fusionner deux personnes](#merging-two-people) : deux personnes ne pouvaient pas être fusionnées, la page d’une personne n’avait pas de menu, une photo ne pouvait être retirée d’une personne que sur la page Visages, et la page d’une personne supprimée ou inconnue affichait « Chargement » indéfiniment au lieu de « Personne introuvable ».
- [Événements](#events) : les titres d’événements étaient toujours en anglais.
- [Dossiers](#folders) : chaque dossier affichait la même icône de dossier.
- [Albums de lieux](#places-albums) : la carte de la vignette **Lieux** montrait toujours le monde entier.
- [Trier les listes d’albums](#sorting-album-lists) : les listes d’albums ne pouvaient pas être triées.
- [Méthode 2 : sélection rapide (raccourci)](#method-2-quick-selection-shortcut) : la couverture d’un événement ne pouvait pas être changée.
- [Méthode 2 : sélection rapide (raccourci)](#method-2-quick-selection-shortcut) : le sélecteur de couverture était « Définir la couverture de l’album » dans le ⋮ de la barre d’outils de sélection sans rien de sélectionné.
- [Un album vide](#an-empty-album) : un album sans photos était masqué sur **Mes albums**.
- [Renommer et supprimer des albums d’utilisateur](#renaming-and-deleting-user-albums) : un album ne pouvait être renommé, verrouillé ou supprimé que depuis sa carte.
- [Renommer et supprimer des collections](#renaming-and-deleting-collections) : les albums ne pouvaient pas être regroupés.

**Jusqu’à la 1.2.1**

- [Albums d’objets](#things-albums) : un réglage **Tagging Model** dans les Paramètres du site choisissait le modèle, et les albums d’objets n’affichaient que les objets de ce modèle. La mise à jour vers la 1.3.0 a supprimé les objets des modèles retirés et réétiquette vos photos avec OpenCLIP en arrière-plan tant que les objets sont activés.
