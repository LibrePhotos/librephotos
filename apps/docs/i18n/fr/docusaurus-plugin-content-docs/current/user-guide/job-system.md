---
title: "Système de tâches"
description: "Ce que fait chaque tâche en arrière-plan, et où voir les tâches qui ont été exécutées."
sidebar_position: 23
---

## Comment ça marche {#how-does-it-work}

Le système de tâches vous renseigne sur les tâches longues : laquelle est en cours, laquelle est en file d’attente, où elle en est et quand elle a démarré et s’est arrêtée. Si une tâche n’avance plus, voir [Quand une tâche reste bloquée](stuck-jobs.md). Voici les tâches longues disponibles :

### Analyser les photos {#scan-photos}

L’analyse des photos examine tous les fichiers multimédias de votre dossier d’analyse et les ajoute à la bibliothèque.

Une analyse normale ne lit que les fichiers qui sont nouveaux ou modifiés (le fichier ou l’un de ses fichiers sidecar) depuis le début de la dernière analyse réussie de tout le dossier d’analyse. Une analyse annulée ou en échec avant d’avoir atteint tous les fichiers ne compte pas, pas plus qu’une analyse de quelques fichiers choisis ou qu’une analyse Nextcloud. Une analyse complète relit chaque fichier.

<Since version="1.8.0" /> Un fichier déplacé ou supprimé pendant que l’analyse le lit, par exemple par une application de synchronisation qui renomme ses téléchargements, est un avertissement dans le journal, pas un rapport d’erreur. L’analyse le liste quand même parmi ses fichiers en échec ; l’analyse suivante le retrouve là où il est allé.

### Générer les albums d’événements {#generate-event-albums}

Cette tâche examine tous les fichiers multimédias qui existent déjà. Elle essaie de trouver des événements communs en regardant l’horodatage et en regroupant les images. Si les fichiers multimédias se suivent à moins de 1 jour et 12 heures d’intervalle, ils apparaissent dans le même album d’événement.

### Régénérer les titres d’événements {#regenerate-event-titles}

Cela crée un titre pour l’album d’événement à partir des informations des fichiers multimédias de l’album. Depuis la version 1.3.0, les titres omettent les visages « Pas encore reconnus » et ne contiennent plus de double espace quand une partie manque. Lancez cette tâche une fois pour corriger les titres des albums créés par une version plus ancienne. Elle enregistre aussi de quoi chaque titre est fait, pour que l’application web puisse l’afficher dans votre langue.

### Trouver plus de photos des personnes que vous avez nommées {#train-faces}

Compare chaque visage sans nom avec les personnes que vous avez nommées et avec les groupes de visages semblables, et enregistre son degré de certitude. Les résultats sont les suggestions de la [page Visages](./face-suggestions.md).

### Supprimer les photos manquantes {#delete-missing-photos}

Trouve tous les fichiers multimédias manquants et les supprime de la base de données.

### Analyser les photos manquantes {#scan-missing-photos}

Parcourt chaque photo de la base de données et signale celles dont le fichier est introuvable sur le disque. Elle ne supprime rien : utilisez **Supprimer les photos manquantes** pour cela. Elle s’exécute automatiquement après une analyse complète et après toute analyse de votre dossier d’analyse configuré ; elle est ignorée quand vous analysez un autre dossier ou seulement une liste précise de fichiers, et quand l’analyse a dû ignorer un dossier qu’elle ne pouvait pas lire. Elle vérifie chaque photo avant de modifier quoi que ce soit. <Since version="1.4.0" /> Elle échoue sans rien modifier quand le dossier d’analyse semble démonté ou que plus de photos que la **Limite de photos manquantes** seraient marquées comme manquantes. Voir [Photos manquantes](./missing-photos.md).

### Calculer les embeddings CLIP {#calculate-clip-embeddings}

Calcule l’embedding de recherche OpenCLIP de chaque photo qui n’en a pas, puis reconstruit l’index de similarité. Il sert à la recherche sémantique et à la recherche d’images similaires. **Rechercher les objets** enregistre les embeddings pendant qu’il attribue des tags : quand le tagging est activé, cette tâche ne comble donc que les manques. Après une mise à jour depuis une version avec un autre modèle, elle recalcule ces photos sur place et leur donne leurs tags lors de la même exécution.

<Since version="1.5.0" /> Les envois la lancent aussi : quelques minutes après votre dernier envoi, LibrePhotos calcule les embeddings des photos envoyées qui n’en ont pas encore et reconstruit l’index de similarité, puis exécute **Générer les embeddings de visages** pour les visages qui n’en ont pas. Une série d’envois ne donne lieu qu’à une exécution.

Réactiver la recherche sémantique dans vos paramètres (**Photos qui ressemblent seulement à ce que vous cherchez**, de **Aucune** à un nombre) la lance aussi pour vos photos, pour que la recherche ait des embeddings pour répondre. Passer d’un nombre de résultats à un autre ne lance rien.

### Détecter les objets {#find-things}

Trouve les objets de vos photos (plage, chien, coucher de soleil, ...) avec OpenCLIP, pour les albums Objets et pour la recherche. Elle s’exécute automatiquement après chaque analyse et couvre chaque photo qui n’a pas encore d’objets, y compris celles qu’une exécution précédente n’a pas atteintes parce qu’elle a été annulée ou a échoué.

<Since version="1.5.0" /> Vous pouvez aussi la lancer depuis **Menu du compte > Bibliothèque**, sous le titre **Objets** : **Rechercher** couvre les photos sans objets, et **Rechercher de nouveau les objets dans toutes les photos** (la flèche à côté) étiquette de nouveau chaque photo avec la liste actuelle d’objets, en remplaçant les objets trouvés avant. Vos propres tags et mots-clés ne sont jamais modifiés. Voir [Albums Objets](./albums.md#things-albums).

### Ajouter la géolocalisation {#add-geolocation}

Recherche les noms de lieux des coordonnées GPS de chaque photo (géocodage inverse) pour qu’ils apparaissent dans la vue des lieux et dans la recherche par lieu. Elle s’exécute automatiquement après chaque analyse ; une analyse normale traite les photos ajoutées depuis le début de la dernière exécution réussie, plus chaque photo dont la position n’a pas encore de nom de lieu recherché (son GPS a changé dans le fichier, ou une recherche précédente a échoué ; une position pour laquelle le fournisseur n’a trouvé aucun lieu, comme la pleine mer, n’est pas redemandée tant qu’elle ne change pas), alors qu’une analyse complète passe en revue chaque photo. Une photo dont le lieu a déjà été recherché pour sa position est ignorée dans les deux cas, si bien que changer le Fournisseur de carte ne renomme rien ; [Rechercher les noms de lieux](#look-up-place-names) le fait. Elle recherche la position que LibrePhotos a enregistrée, que l’analyse maintient en accord avec le fichier, sauf si vous avez défini la localisation vous-même. Une exécution annulée ou en échec avant d’avoir atteint chaque photo ne compte pas comme réussie.

### Analyser les visages {#scan-faces}

Cherche les visages dans vos photos et les enregistre. Elle s’exécute automatiquement après chaque analyse et examine chaque photo dont les visages n’ont pas encore été cherchés : les nouvelles photos, les photos dont le fichier a été remplacé, et les photos sur lesquelles le service de reconnaissance faciale a échoué la dernière fois, par exemple parce qu’il redémarrait ou manquait de mémoire. Chacun de ces échecs est listé dans les erreurs de la tâche, et la photo est réessayée à l’exécution suivante. Une image que le service ne peut pas lire du tout est listée une fois et n’est plus réessayée. Quand le service est inaccessible pour 20 photos de suite, la tâche s’arrête avec l’erreur « Face service unreachable » et les photos restantes attendent l’exécution suivante. **Réanalyser les visages** examine de nouveau chaque photo.

<Since version="1.8.0" /> Vous pouvez continuer à utiliser votre bibliothèque pendant qu’elle s’exécute. Une photo dont le fichier est remplacé, ou que vous pivotez ou modifiez, pendant que ses visages sont cherchés est relue, si bien que les visages de l’ancienne image ne se retrouvent jamais sur la nouvelle. Si elle change de nouveau entre-temps, la prochaine **Analyse des visages** la prend. Une photo dont LibrePhotos ne peut plus faire de nouvelle miniature (un fichier endommagé, par exemple) est lue telle que sa dernière miniature la montre.

### Générer les embeddings de visages {#generate-face-embeddings}

Calcule l’encodage numérique des visages qui ont été détectés mais pas encore encodés, pour qu’ils puissent être regroupés et comparés. Elle s’exécute automatiquement dans le cadre de **Analyser les visages**. Si aucun visage n’attend d’être encodé, elle se termine immédiatement : vous ne verrez donc pas toujours une ligne pour elle.

<Since version="1.5.1" /> Une région de visage dans laquelle le modèle de visages ne trouve aucun visage (souvent une région importée de vos fichiers) n’est pas un échec : la tâche la compte comme non appariée, la garde comme tag de personne sans encodage, et la laisse de côté aux exécutions suivantes jusqu’à ce que le réglage du site **Modèle de reconnaissance faciale** change ou que vous appuyiez sur **Réessayer** dans l’[état du traitement](./library.md#processing-status).

<Since version="1.9.0" /> Quand les fichiers du **Modèle de reconnaissance faciale** sélectionné ne sont pas sur le disque (son téléchargement a échoué, ou il a été supprimé), **Analyser les visages** et **Générer les embeddings de visages** s’arrêtent à la première photo ou au premier visage, échouent avec « The face model is not installed » et laissent le reste à faire pour l’exécution suivante, une fois le modèle téléchargé. Un envoi indique que son étape des visages a échoué avec la même raison, avec un avertissement dans le journal par tâche d’envoi ; ses visages sont lus par la prochaine **Analyse des visages**. Jusqu’à la version 1.8.0, chaque photo, visage et envoi échouait avec un rapport d’erreur.

### Rechercher les visages similaires {#find-similar-faces}

Regroupe les visages en groupes connus et inconnus.

<Since version="1.5.0" /> Les envois la lancent aussi, une fois assez de nouveaux visages arrivés : au moins 20, et au moins 2 % de tous vos visages. Pour qu’elle ne renumérote pas les groupes sans nom pendant que vous les parcourez, elle attend 30 minutes après votre dernier envoi et 15 minutes après votre dernière action d’étiqueter, de supprimer ou de restaurer un visage, s’exécute au plus une fois par heure, et attend tant qu’une analyse, une analyse des visages, **Trouver plus de photos de ces personnes** ou un de vos envois est encore en cours. Toute exécution, y compris celle qu’une analyse ou le bouton **Rechercher** a lancée, compte comme la dernière.

### Télécharger les modèles {#download-models}

Elle télécharge les modèles d’apprentissage automatique nécessaires dans data/protected_media/data_models/.

<Since version="1.8.0" /> Un modèle que vous choisissez dans les paramètres du site pendant que cette tâche s’exécute est toujours téléchargé aussi, par la même tâche ou par une qui démarre juste après. Quand des modèles manquent, une analyse lance cette tâche à côté : vos photos apparaissent tout de suite, et les tâches de tags, de visages, de texte et de recherche de l’analyse attendent les modèles. Si le téléchargement échoue, les tâches de tags et de recherche se terminent aussitôt en échec au lieu d’essayer chaque photo sans leur modèle ; la prochaine analyse, ou **Réessayer** sur la page de recherche, le télécharge de nouveau. Dès que le modèle de recherche est là, quelle que soit la façon dont il a été téléchargé, les tâches de tags, de recherche et de visages qui s’étaient terminées sans lui sont remises en file d’attente d’elles-mêmes. Les tâches qui ont besoin de modèles attendent le téléchargement déjà présent dans la liste au lieu d’en ajouter un autre. Un téléchargement que d’autres tâches attendent s’affiche maintenant dans la liste dès le début, et un téléchargement interrompu par un redémarrage recommence.

### Télécharger les photos sélectionnées {#download-selected-photos}

Regroupe un téléchargement dans un fichier ZIP en arrière-plan. Elle démarre quand vous sélectionnez des photos et choisissez **Télécharger**, et l’application enregistre le fichier ZIP une fois la tâche terminée. <Since version="1.8.0" /> Une photo avec un seul fichier n’a pas besoin de tâche : l’application enregistre elle-même le fichier.

<Since version="1.8.0" /> Quand certains fichiers sont introuvables, la tâche se termine en échec partiel. Elle liste jusqu’à 100 des fichiers manquants et les compte tous. Quand aucun n’a pu être trouvé, la tâche échoue et il n’y a pas de fichier ZIP. Un disque non connecté en est la raison habituelle : connectez-le et téléchargez de nouveau.

### Réparer les variantes de fichiers {#repair-file-variants}

S’exécute après chaque analyse pour réparer les fichiers RAW qui ont été analysés comme des photos à part. Pour chaque photo dont le fichier principal est un fichier RAW, elle le fusionne avec la photo image correspondante (comme un JPEG ou un HEIC) du même dossier et supprime l’entrée RAW seule restante, ou bien, si un fichier image est déjà rattaché, fait de cette image le fichier principal. <Since version="1.9.0" /> Elle rattache aussi la vidéo d’une Live Photo qui est une photo à part à son image, et donne une entrée à part à une vidéo qui était cachée dans une photo du même nom. Elle traite les photos RAW par lots de 100 et fait avancer sa barre de progression au fur et à mesure, si bien qu’une bibliothèque de dizaines de milliers de photos RAW ne fait plus dépasser sa limite de mémoire au worker. Voir [Piles et variantes de fichiers](./stacks-and-file-variants.md) pour plus de détails.

<Since version="1.8.0" /> Une entrée RAW seule que vous avez mise dans un album, taguée, notée, modifiée, partagée ou commentée, dont vous avez corrigé la catégorie, qui est la couverture d’un album, d’un événement ou d’une personne, ou qui est dans la corbeille, masquée, archivée ou publique alors que la photo image ne l’est pas, reste une photo à part.

### Importer les envois {#import-uploads}

<Since version="1.5.0" /> Montre les photos et vidéos que vous avez envoyées, depuis l’application web, l’application mobile ou un autre client, pendant que LibrePhotos les traite : miniatures, dates, tags, lieux et visages. Les envois faits à la suite comptent dans une seule tâche, si bien que sa progression indique « 12 sur 40 » pour tous. Elle se termine quelques minutes après votre dernier envoi, une fois chaque envoi traité, puis lance les étapes de recherche et de visages décrites sous **Calculer les embeddings CLIP**. Une photo dont le traitement a échoué est listée dans la tâche avec le nom du fichier et l’étape qui a échoué. Elle s’exécute à côté des autres tâches et ne vous empêche jamais de lancer une analyse, et elle ne peut pas être annulée ni retirée pendant son exécution.

### Analyser les vidéos {#probe-videos}

Vérifie les vidéos qui ont été ajoutées à votre bibliothèque avant que LibrePhotos enregistre la couleur, le codec et le format de pixel de chaque vidéo pendant l’analyse. Elle s’exécute d’elle-même après une analyse, seulement tant qu’il reste de telles vidéos, si bien que la plupart des analyses ne l’affichent jamais. Elle reconstruit les miniatures de chaque vidéo HDR, qu’une ancienne version rendait délavées (voir [Vidéos HDR](./photo-viewer.md#hdr-videos)). Elle fait de même pour chaque vidéo qui n’est pas stockée en 8 bits 4:2:0 ordinaire, comme les clips en 10 bits ou les fichiers Motion JPEG en 4:2:2 qu’enregistrent les appareils plus anciens, dont une ancienne version faisait les miniatures animées sous une forme qu’aucun navigateur ne lit. Pour chacune de ces vidéos, elle supprime aussi toute copie convertie conservée d’avant, si bien que la lecture suivante la convertit de nouveau. Si une reconstruction échoue, l’ancienne miniature est conservée. Une vidéo dont le fichier ne peut pas être lu à ce moment-là, par exemple sur un disque non monté, est simplement réessayée après la prochaine analyse. Depuis la version 1.3.0.

<Since version="1.4.0" /> Après une mise à jour, un administrateur peut aussi la lancer pour les anciennes vidéos de chaque utilisateur avec **Démarrer** sur la [carte Terminer la mise à jour](../installation/upgrading.md#finish-the-upgrade).

### Extraire le texte (OCR) {#extract-text-ocr}

Lit le texte de vos photos pour que la recherche puisse le trouver, et l’utilise pour détecter les documents. Elle ne s’exécute pas tant que l’administrateur a réglé le modèle de reconnaissance de texte sur **Aucun** : quand vous cliquez sur **Extraire** (ou **Extraire de nouveau le texte de toutes les photos**) sur la page Bibliothèque, et <Since version="1.5.0" /> d’elle-même après une analyse ou un envoi, pour les photos encore sans texte. Voir [Reconnaissance de texte](./text-recognition.md).

### Générer les légendes {#generate-captions}

<Since version="1.4.0" /> Lancée avec **Générer** (ou **Générer de nouveau les légendes de toutes les photos**) sous **Légendes** sur la page Bibliothèque. Écrit une légende générée pour chacune de vos photos qui n’en a pas, ou de nouveau pour chaque photo ; une légende que vous avez écrite vous-même n’est jamais modifiée. Elle ne s’exécute jamais d’elle-même après une analyse. Voir [Légender toute la bibliothèque](./image-captioning.md#captioning-the-whole-library).

### Détecter les piles {#detect-stacks}

Regroupe les séquences de rafales en piles, selon vos [règles de détection des rafales](./settings/index.md#set-burst-detection-rules). Elle démarre quand vous cliquez sur **Détecter les piles** sur la page Organisation → Piles, et reconstruit alors toutes les piles de rafales. <Since version="1.9.0" /> Elle démarre aussi après une analyse qui a ajouté des photos, et n’examine alors que les nouvelles photos et celles prises autour d’elles. Voir [Piles et variantes de fichiers](./stacks-and-file-variants.md).

### Détecter les photos en double {#detect-duplicate-photos}

Trouve les photos en double dans votre bibliothèque grâce au hachage perceptuel. Elle détecte à la fois les copies exactes (par comparaison de hachages) et les doublons visuels (par un algorithme en deux passes). Les résultats s’affichent sur la page Organisation, où vous pouvez les examiner et les gérer ; le bouton qui lance cette tâche s’y appelle **Détecter les doublons**. Voir [Détection des doublons](./duplicate-detection.md) pour plus de détails.

### Retirer les détails des photos des miniatures {#remove-photo-details-from-thumbnails}

Retire les EXIF et XMP de la photo (position GPS, numéro de série de l’appareil photo, mots-clés) et la localisation d’une vidéo des miniatures que LibrePhotos 1.2.1 et les versions plus anciennes ont écrites, dans la bibliothèque de chaque utilisateur. Un administrateur la lance avec **Retirer les détails des photos des anciennes miniatures** sous **Administration > Outils d’administration** ; voir [Après une mise à jour depuis la version 1.2.1 ou plus ancienne](../installation/upgrading.md#strip-thumbnail-metadata). Elle ne réécrit que les miniatures qui portent encore des métadonnées, si bien que la relancer est rapide et sans risque.

### Relire les vitesses d’obturation {#read-shutter-speeds-again}

<Since version="1.4.0" /> Relit le temps d’exposition des photos dont la vitesse d’obturation a été mal enregistrée par la version 1.3.0 ou plus ancienne, dans la bibliothèque de chaque utilisateur. Elle s’exécute d’elle-même une fois après une mise à jour depuis une telle version, et s’affiche sur la [carte Terminer la mise à jour](../installation/upgrading.md#finish-the-upgrade). Seule cette valeur est relue pour chaque photo ; rien n’est écrit dans vos fichiers. Voir [Après une mise à jour depuis la version 1.3.0 ou plus ancienne](../installation/upgrading.md#refresh-exposure-time).

### Vider la corbeille {#empty-trash}

<Since version="1.4.0" /> Lancée avec le bouton **Vider la corbeille** de la page Corbeille. Supprime définitivement chaque photo de votre corbeille, y compris les fichiers originaux sur le disque. Elle ne touche que vos propres photos, et une photo qu’elle ne peut pas supprimer est ignorée et fait se terminer la tâche en échec. Voir [Vider la corbeille](./trash.md#emptying-the-trash).

### Réappliquer les règles de date {#apply-date-rules}

<Since version="1.4.0" /> Lancée avec **Appliquer** sous **Dates** sur la page Bibliothèque, ou avec **Appliquer aux photos existantes** sur la carte des règles de date après avoir enregistré des règles modifiées. Relit la date de chacune de vos photos avec vos règles de date actuelles et déplace les photos dont la date a changé vers leur nouveau jour ; une date que vous avez définie à la main reste, et rien n’est écrit dans vos fichiers. Une photo dont la date ne peut pas être lue garde sa date et est listée dans la tâche. Voir [Appliquer les règles](./settings/date-rules.md#applying-the-rules).

### Écrire les métadonnées dans les fichiers {#write-metadata-to-files}

<Since version="1.4.0" /> Lancée avec **Écrire maintenant** sous **Écrire les modifications dans les fichiers** dans Paramètres → Photos → Avancé. Écrit les modifications qui ne sont que dans LibrePhotos (notes, dates et localisations que vous avez définies, rotations, légendes, tags et tags de visages) dans vos fichiers sidecar ou multimédias, comme ce réglage l’indique ; une photo sans rien à écrire est laissée de côté. Elle se termine en indiquant combien de photos elle a écrites, et liste les photos qu’elle n’a pas pu écrire. Voir [Écrire les modifications de toute une bibliothèque](./exif-data.md#writing-the-edits-of-a-whole-library).

### Rechercher les noms de lieux {#look-up-place-names}

<Since version="1.4.0" /> Redemande au Fournisseur de carte défini dans les paramètres du site le lieu de chaque photo qui a une localisation, dans la bibliothèque de chaque utilisateur, par exemple après être passé à ExifTool. Un administrateur la lance avec **Rechercher à nouveau les noms de lieux** sous **Administration > Outils d’administration**, après une confirmation. Les photos passent dans les albums Lieux de leurs nouveaux noms, et les albums de jours nomment de nouveau leurs lieux ; une photo dont la recherche échoue garde son ancien lieu. Voir [Changer de fournisseur](./places.md#switching-the-provider).

### Déplacer les photos {#move-photos}

<Since version="1.4.0" /> Lancée avec **Déplacer vers un dossier…** pour une sélection de plus de 100 photos. Déplace vos photos, avec tous leurs fichiers, vers un autre dossier de votre bibliothèque, une photo après l’autre ; une photo dont le nom est déjà pris là est renommée ou ignorée selon votre choix. Une annulation s’arrête après la photo en cours, et les photos déplacées jusque-là restent déplacées. Elle se termine en indiquant combien de photos ont été déplacées et combien sont restées où elles étaient. Voir [Déplacer des photos vers un autre dossier](./library.md#moving-photos-to-another-folder).

<Since version="1.5.0" /> Avec **Trier dans des dossiers par date**, chaque photo va dans le dossier de sa date de prise de vue, et les photos sans date sont comptées comme restées en place.

### Supprimer les visages en double {#remove-duplicate-faces}

<Since version="1.5.0" /> Supprime les visages qui ont été enregistrés deux fois sur la même photo, dans la bibliothèque de chaque utilisateur : quand deux visages d’une photo se chevauchent, celui qui a un nom reste (le plus ancien, quand les deux ont un nom ou qu’aucun n’en a). Un administrateur la lance avec **Supprimer les visages en double** sous **Administration > Outils d’administration**, après une confirmation ; les doublons supprimés ne vont pas dans l’onglet Supprimés et ne peuvent pas être restaurés. Elle se termine en indiquant combien de photos elle a vérifiées et combien de visages elle a supprimés. Le même travail s’exécute depuis la ligne de commande, pour chaque utilisateur ou pour un seul :

```bash
docker compose exec backend python manage.py deduplicate_faces
docker compose exec backend python manage.py deduplicate_faces --user anna --chunk-size 200
```

`--chunk-size` (500 par défaut) est le nombre de photos comparées à la fois.

### Créer les affiches vidéo {#make-video-posters}

<Since version="1.5.0" /> Donne aux vidéos ajoutées avant la version 1.5.0 l’image fixe que la grille de photos affiche jusqu’à ce que vous pointiez une vidéo, dans la bibliothèque de chaque utilisateur. Elle s’exécute d’elle-même une fois après la mise à jour et s’affiche sur la [carte Terminer la mise à jour](../installation/upgrading.md#finish-the-upgrade). Chaque image est faite à partir de la grande miniature de la vidéo, si bien que c’est rapide et qu’aucune vidéo n’est décodée ni modifiée. Une vidéo sans grande miniature est ignorée, et une dont l’image ne peut pas être faite est listée dans la tâche ; les deux continuent de lire leur clip dans la grille comme avant. Voir [Aperçus vidéo dans la grille](./feature-toggles.md#animated-video-previews).

### Vérifier le contenu des fichiers {#check-file-contents}

<Since version="1.5.0" /> Relit chaque fichier de la bibliothèque de chaque utilisateur et le compare avec ce que LibrePhotos a enregistré, pour trouver les fichiers qui ont été remplacés en gardant leur ancienne date de modification (`cp -p`, `rsync --times`, certaines applications de synchronisation), ce qu’une analyse ne remarque pas. Un administrateur la lance avec **Vérifier le contenu des fichiers** sous **Administration > Outils d’administration**, pour tous les utilisateurs ou un seul et, facultativement, un dossier de la bibliothèque de cet utilisateur ; la commande `rehash_files` fait la même chose. Un fichier modifié est réimporté comme le ferait une analyse (voir [Fichiers remplacés sur place](./library.md#files-replaced-in-place)), puis les photos qui le contiennent sont relues par une analyse de leur propriétaire. La page de la tâche indique combien de fichiers ont été lus, ce qu’il est advenu des fichiers modifiés, par utilisateur, et les fichiers qui n’ont pas pu être lus. Elle lit chaque octet, si bien qu’elle prend des heures sur une grande bibliothèque, et les autres tâches attendent qu’elle se termine.

<Since version="1.8.0" /> Si un redémarrage interrompt cette tâche, la prochaine analyse lit les fichiers qu’elle avait déjà trouvés modifiés.

### Renommer les photos {#rename-photos}

<Since version="1.5.0" /> Lancée avec **Renommer les fichiers…** pour une sélection de plus de 100 photos. Donne à vos photos, avec tous leurs fichiers, le nom formé de leur date de prise de vue, une photo après l’autre ; un nom déjà pris reçoit ` (1)`, ` (2)`. Une annulation s’arrête après la photo en cours, et les photos renommées jusque-là gardent leurs nouveaux noms. Elle se termine en indiquant combien de photos ont été renommées, combien ont gardé leur nom, et combien n’ont pas pu être renommées (leurs fichiers gardent leurs anciens noms). Voir [Renommer les photos selon leur date](./library.md#renaming-photos-by-their-date).

### Réparer les visages tournés {#repair-turned-faces}

<Since version="1.5.1" /> Certaines applications tournent les pixels d’une photo quand elles l’exportent, mais gardent les tags de visages qu’elles ont écrits pour l’image avant la rotation. Cette tâche déplace ces visages sur le visage, dans la bibliothèque de chaque utilisateur. Un administrateur la lance depuis la [carte Terminer la mise à jour](../installation/upgrading.md#finish-the-upgrade).

Un visage n’est déplacé que si exactement un des deux quarts de tour tombe sur un visage que LibrePhotos a trouvé sur la photo, et que ce visage n’a pas de nom ou le même nom. Le visage prend alors la place et l’encodage de ce visage, et la copie est supprimée ; elle ne va pas dans l’onglet Supprimés. Tout le reste est laissé tel quel, par exemple un visage trouvé là que vous avez nommé comme quelqu’un d’autre. Vos fichiers ne sont pas modifiés, et les visages de la photo ne sont pas cherchés de nouveau. Elle se termine en indiquant combien de visages elle a réparés et combien elle a laissés. Le même travail s’exécute depuis la ligne de commande ; `--dry-run` se contente de compter les visages :

```bash
docker compose exec backend python manage.py repair_turned_faces --dry-run
docker compose exec backend python manage.py repair_turned_faces
```

### Mesurer les visages {#measure-faces}

<Since version="1.9.0" /> Donne aux visages trouvés avant la version 1.9.0 la netteté de leur miniature et leur taille relative dans la photo (voir [Qualité des visages](./how-face-recognition-works.md#face-quality)), dans la bibliothèque de chaque utilisateur. Elle s’exécute d’elle-même une fois après la mise à jour et affiche sa progression sur la [carte Terminer la mise à jour](../installation/upgrading.md#finish-the-upgrade) ; les analyses de visages ne l’attendent pas. La netteté vient de la miniature de chaque visage et la taille relative de son cadre sur la grande miniature de la photo, si bien qu’il n’y a pas besoin de service de visages et qu’aucun fichier n’est modifié. Un visage qui a déjà les deux est ignoré. Un visage sans miniature ne reçoit que sa taille relative, et un visage d’une image ultérieure d’une vidéo que sa netteté. Un visage dont la miniature ou la photo ne peut pas être lue, ou dont la photo est pivotée ou modifiée entre-temps, est laissé tel quel ; la tâche se termine en indiquant combien de visages elle a mesurés et combien elle a laissés. La confiance du détecteur ne peut pas être mesurée ainsi ; [Réanalyser les visages](./face-recognition.md#re-scan-faces) la donne aux visages qu’elle retrouve.

Un administrateur peut exécuter la même chose depuis la ligne de commande, pour les visages de chaque utilisateur ou ceux d’un seul avec `--user`, par exemple pour réessayer les visages laissés. Elle se termine en indiquant combien de visages elle a mesurés et combien elle n’a pas pu mesurer :

```bash
docker compose exec backend python manage.py measure_faces
docker compose exec backend python manage.py measure_faces --user anna
```

### Exporter un film {#export-movie}

<Since version="1.10.0" /> Lancée avec **Créer le film** dans l’[éditeur de films](./editing-videos.md#make-the-video). Fabrique la vidéo du film et l’ajoute à votre bibliothèque. Elle continue quand vous fermez la page. Une annulation l’arrête et ne laisse rien derrière elle ; le film lui-même reste. Si un redémarrage l’interrompt, elle recommence d’elle-même.

## Où trouver des informations sur les tâches déjà exécutées {#where-to-get-information-about-previous-run-jobs}

Quand vous êtes connecté en tant qu’administrateur, cliquez sur la photo de profil en haut à droite puis allez dans **Administration**. Vous devriez voir les tâches en bas de la page, dans un tableau appelé **Journaux du worker**.

Cliquez sur une ligne du tableau **Journaux du worker** pour ouvrir la page de détail de cette tâche. Elle montre l’identifiant et le statut de la tâche, quand elle a été mise en file d’attente, démarrée et terminée, combien de temps elle a duré, qui l’a lancée, et l’étape de progression actuelle. Si la tâche a échoué, une section **Détails de l’erreur** affiche le message d’erreur capturé et toutes les données du résultat. La page a le même bouton **Annuler** (tant que la tâche n’est pas terminée) que sa ligne, et un bouton **Retirer**, que la ligne propose sous le nom **Retirer l’entrée** dans son menu **⋮**, avec la même confirmation ; après **Retirer**, on revient à la liste. <Since version="1.9.0" /> La page a un seul lien **Retour** au-dessus du titre. Sur un téléphone, le bouton **Annuler** d’une tâche non terminée se place au-dessus du **⋮** de la ligne, pour que les deux restent à l’écran.

## Versions précédentes {#earlier-versions}

En quoi les versions plus anciennes différaient, de la plus récente à la plus ancienne.

**Jusqu’à la version 1.7.0**

- [Analyser les photos](#scan-photos) : un fichier déplacé ou supprimé pendant que l’analyse le lisait enregistrait un rapport d’erreur.
- [Trouver plus de photos des personnes que vous avez nommées](#train-faces) : cette tâche s’appelait **Train Faces** ; l’administration Django l’appelle toujours ainsi.
- [Télécharger les modèles](#download-models) : choisir un autre modèle alors que la tâche en était déjà à ses derniers téléchargements pouvait le laisser de côté jusqu’à la prochaine analyse.
- [Télécharger les modèles](#download-models) : l’analyse elle-même attendait les modèles.
- [Télécharger les modèles](#download-models) : un téléchargement interrompu restait dans la liste comme en cours pendant un jour, et un modèle choisi entre-temps n’était pas téléchargé.
- [Télécharger les photos sélectionnées](#download-selected-photos) : un téléchargement qui laissait des photos de côté était signalé comme terminé.
- [Réparer les variantes de fichiers](#repair-file-variants) : une photo que vous aviez notée, taguée ou mise dans un album était quand même fusionnée dans l’autre fichier, et ce que vous lui aviez donné était perdu.
- [Vérifier le contenu des fichiers](#check-file-contents) : les photos dont le fichier avait été remplacé gardaient la date, le lieu et la taille de l’ancienne image.

**Jusqu’à la version 1.5.0**

- [Générer les embeddings de visages](#generate-face-embeddings) : chaque exécution redemandait les régions de visages qui ne peuvent pas être encodées et comptait chacune comme un élément en échec, si bien qu’une bibliothèque qui en avait beaucoup affichait la tâche comme en échec, et la liste des tâches n’en donnait pas la raison.
- [Réparer les visages tournés](#repair-turned-faces) : LibrePhotos plaçait un visage issu du fichier d’une photo tournée à un quart de tour du visage : il n’obtenait jamais d’encodage, et **Analyser les visages** retrouvait le visage comme un second visage sans nom.

**Jusqu’à la version 1.4.0**

- [Calculer les embeddings CLIP](#calculate-clip-embeddings) : les photos envoyées n’apparaissaient dans la recherche sémantique qu’après la prochaine analyse ou le prochain redémarrage. Le premier démarrage après la mise à jour les ajoute une fois pour chaque utilisateur qui a des photos.
- [Détecter les objets](#find-things) : cette tâche s’appelait **Generate Tags**.
- [Rechercher les visages similaires](#find-similar-faces) : les visages des photos envoyées restaient parmi les visages inconnus jusqu’à ce que vous lanciez l’entraînement à la main.
- [Importer les envois](#import-uploads) : les envois n’affichaient aucune tâche.
- [Extraire le texte (OCR)](#extract-text-ocr) : cette tâche ne s’exécutait jamais d’elle-même.
- [Supprimer les visages en double](#remove-duplicate-faces) : seule l’action **Deduplicate faces** sur des photos sélectionnées dans l’administration Django le faisait.

**Jusqu’à la version 1.3.0**

- [Analyser les photos](#scan-photos) : toute analyse terminée comptait comme référence pour la suivante, y compris les analyses annulées et les exécutions de **Détecter les piles**, et un fichier modifié pendant la dernière analyse pouvait être ignoré. La première analyse normale après la mise à jour vérifie donc une fois chaque fichier.
- [Régénérer les titres d’événements](#regenerate-event-titles) : les titres étaient toujours en anglais.
- [Détecter les objets](#find-things) : une analyse normale ne couvrait que les photos ajoutées depuis la dernière exécution, si bien que les photos qu’une exécution annulée avait laissées de côté restaient sans objets jusqu’à une analyse complète.
- [Analyser les visages](#scan-faces) : une erreur de reconnaissance faciale comptait comme « aucun visage sur cette photo », la tâche ne signalait aucune erreur, et seule **Réanalyser les visages** retrouvait ces visages plus tard. Si le service de reconnaissance faciale a eu des problèmes pendant l’analyse de votre bibliothèque, lancez **Réanalyser les visages** une fois après la mise à jour.
- [Détecter les piles](#detect-stacks) : cette tâche était listée comme **Scan photos**.
- [Retirer les détails des photos des miniatures](#remove-photo-details-from-thumbnails) : ce n’était que la commande `strip_thumbnail_metadata`.
- [Où trouver des informations sur les tâches déjà exécutées](#where-to-get-information-about-previous-run-jobs) : la page de détail d’une tâche n’avait ni **Annuler** ni **Retirer**.
