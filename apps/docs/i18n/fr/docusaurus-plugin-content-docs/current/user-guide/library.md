---
title: "Gestion de la bibliothèque"
description: "Analyse, intégration de Nextcloud, services et gestion du serveur"
sidebar_position: 11
---

La page **Bibliothèque** est votre centre de gestion de la bibliothèque de photos. Ouvrez-la avec **Menu du compte > Bibliothèque** (sur un téléphone, touchez votre photo à l’extrémité droite de la barre du bas), ou avec la recherche spotlight (`Ctrl+K` → « Bibliothèque »). **Voir les statistiques**, en haut à droite de la page, ouvre les graphiques des [Statistiques](./statistics.md).

## Aperçu en chiffres {#overview-stats}

En haut de la page Bibliothèque, vous voyez des chiffres rapides sur votre bibliothèque :

- **Photos** : nombre total de photos et nombre de jours distincts où elles ont été prises (les photos sans date sont regroupées dans une seule catégorie supplémentaire)
- **Personnes** : nombre de personnes reconnues et de tous les visages détectés ; survolez pour voir le détail des suggestions, des visages nommés et des visages pas encore reconnus
- **Événements** : nombre d’événements (photos regroupées selon le moment où elles ont été prises)
- **Lieux** : nombre de lieux où vos photos ont été prises

## État du traitement {#processing-status}

<Since version="1.5.0" />

Après une analyse ou un envoi, LibrePhotos continue de travailler un moment sur les nouvelles photos : il crée leurs miniatures, trouve les objets qu’elles contiennent, les prépare pour la recherche, cherche leurs lieux et trouve les visages. La carte **État du traitement** sous l’aperçu en chiffres indique où il en est, avec une ligne par étape activée. Les photos de la corbeille et les [photos manquantes](./missing-photos.md) ne sont pas comptées.

| Étape | Ce qui reste |
| --- | --- |
| **Miniatures** | Les photos sans miniature, ou dont la miniature n’a pas encore de taille ; ces photos affichent un carré gris ou manquent dans la chronologie. **Lancer** relit leurs fichiers (comme une [réanalyse](#rescan-some-photos)), et la prochaine **Analyse** aussi. <Since version="1.7.0" /> Un fichier de miniature supprimé du disque avant que la photo n’ait reçu sa taille est refait de la même façon ; jusqu’à la version 1.6.0, chaque analyse le consignait aussi comme une erreur. |
| **Objets** | Les photos dont les objets n’ont pas encore été vérifiés (seulement quand les [Objets](./feature-toggles.md) sont activés). |
| **Recherche** | Les photos sans données de recherche pour le modèle de recherche actuel. |
| **Lieux** | Les photos avec une position GPS dont le nom de lieu n’a pas encore été cherché (seulement quand le géocodage inverse est activé). |
| **Détection des visages** | Les photos dont les visages n’ont pas encore été vérifiés (seulement quand la détection des visages est activée). |
| **Données de reconnaissance faciale** | Les visages qui ne peuvent pas encore être regroupés en personnes. **Lancer** les prépare et, quand le regroupement des visages est activé, les regroupe. |
| **Texte dans les photos** | Les photos que le modèle de [reconnaissance de texte](./text-recognition.md) choisi n’a pas encore lues. Une photo sur laquelle il a échoué trois fois est laissée de côté ; **Extraire** sur la page Bibliothèque la réessaie. |
| **Légendes** | Les photos sans légende générée (seulement quand les [légendes](./image-captioning.md) sont activées). |

L’en-tête indique combien d’étapes sont terminées. **Lancer** démarre la tâche qui fait ce qui reste de cette étape, pour vos photos uniquement : la même tâche que l’analyse exécute ensuite, jamais une tâche qui recommence de zéro. Tant que la tâche de l’étape s’exécute, sa ligne affiche l’avancement et un lien **Voir la tâche** à la place. Quand la dernière exécution d’une étape n’a pas pu traiter certaines photos, la ligne indique combien et renvoie vers la [liste des tâches](./job-system.md), où la tâche les énumère. Comme tous les boutons de tâche, **Lancer** attend qu’une autre tâche en cours se termine.

Quand toutes les étapes sont terminées, la carte tient en une seule ligne, « Les N photos sont traitées » ; **Afficher les détails** rouvre les lignes. Une bibliothèque sans photos n’a pas de carte.

<Since version="1.5.1" /> Une zone de visage importée de vos fichiers là où le modèle de visages ne trouve aucun visage (ou un cadre que vous avez dessiné autour de quelque chose qu’il ne voit pas comme un visage) reste un tag de personne sans données de reconnaissance, si bien qu’elle n’est jamais regroupée avec un inconnu. **Données de reconnaissance faciale** ne compte pas ces zones comme restant à faire : la ligne indique « N zones de visage sans correspondance (conservées comme tags de personnes) », y compris sur la ligne unique quand tout le reste est terminé. LibrePhotos ne les soumet plus au modèle de visages tant qu’un administrateur n’a pas choisi un autre **Modèle de reconnaissance faciale** dans les paramètres du site ou que vous n’avez pas appuyé sur **Réessayer** à côté de cette ligne, ce qui demande une fois de plus puis lance l’étape. Jusqu’à la version 1.5.0, elles comptaient éternellement comme restant à faire, chaque exécution les soumettait de nouveau, et avec assez d’entre elles la tâche apparaissait comme échouée.

Si vos photos ne viennent que d’envois (vous n’avez pas de dossier d’analyse), les photos envoyées avant LibrePhotos 1.4.0 qui n’ont pas de visages comptent comme non vérifiées pour les visages tant qu’une analyse des visages ne les a pas examinées une fois : appuyez sur **Lancer** sur **Détection des visages**. La ligne le précise.

Pour les scripts : la carte lit `GET /api/library/processing-status/`, et **Lancer** est `POST /api/library/processing-status/run/` avec la clé de l’étape, par exemple `{"stage": "places"}` (clés : `thumbnails`, `things`, `search`, `places`, `face_detection`, `face_recognition`, `text`, `captions`). Une étape désactivée donne un 403 ; sa tâche déjà en cours donne un 409 qui nomme la tâche.

## Analyse {#scanning}

<Since version="1.8.0" /> Les nouvelles photos de vos dossiers [apparaissent toutes seules](./auto-scan.md#by-themselves), vous avez donc rarement besoin d’une analyse. Lancez-en une quand vous ne voulez pas attendre, ou quand un administrateur a désactivé cela.

### Analyser les photos (système de fichiers) {#scan-photos-file-system}

Dans la ligne **Analyser la bibliothèque**, cliquez sur **Analyser** pour analyser votre dossier d’analyse configuré à la recherche de nouvelles photos. <Since version="1.8.0" /> Tant que les [nouvelles photos apparaissent toutes seules](./auto-scan.md#by-themselves), le bouton s’appelle **Rechercher de nouvelles photos maintenant** et lance la même analyse. L’analyse :

1. Découvre les nouveaux fichiers d’image et de vidéo
2. Regroupe les fichiers liés (paires RAW+JPEG, Live Photos) comme [variantes de fichier](./stacks-and-file-variants.md). Un RAW et un JPEG de même nom dans le même dossier deviennent une seule photo avec une variante RAW ; il n’y a aucun paramètre pour cela.
3. Crée les miniatures, et pour une vidéo un court aperçu animé pour la grille (qui peut être [désactivé](./feature-toggles.md#animated-video-previews))
4. Extrait les métadonnées EXIF
5. Lance la détection des visages
6. Détecte les objets de chaque photo avec OpenCLIP, qui donne aussi à chaque photo son embedding de recherche sémantique
7. Effectue le géocodage inverse
8. Calcule les embeddings de recherche que la détection d’objets n’a pas pu produire

L’analyse importe les images, les vidéos, les fichiers RAW et les fichiers annexes XMP. Tout autre fichier de vos dossiers, comme un fichier annexe d’éditeur (`.pp3`, `.aae`) ou `Thumbs.db`, est ignoré et ne compte pas comme une erreur. Les fichiers `.json` d’un export Google Takeout sont lus pour la date, la localisation et la description de leur photo et ne sont pas des photos eux-mêmes (voir [Importer un export Google Takeout](./google-takeout.md)). <Since version="1.4.0" /> Jusqu’à la version 1.3.0, ils étaient ignorés aussi. Un fichier qui ressemble à une photo ou à une vidéo mais ne peut pas être lu, comme un `.jpg` vide ou dont l’en-tête est abîmé, figure toujours dans les erreurs de la tâche d’analyse (voir [Système de tâches](./job-system.md)). <Since version="1.7.0" /> Un fichier EPS (`.eps`, Encapsulated PostScript) est ignoré comme tout autre fichier qui n’est pas une photo : seul [Ghostscript](https://www.ghostscript.com) sait en dessiner un, et ni les images Docker ni l’application Windows ne l’incluent. Jusqu’à la version 1.6.0, un fichier EPS était pris pour une photo puis échouait à ses miniatures à chaque analyse. Un serveur que vous exécutez depuis les sources avec Ghostscript dans son `PATH` les importe toujours.

<Since version="1.8.0" /> Un Windows Metafile (`.wmf`, `.emf`) est ignoré de la même façon sous Linux, où rien ne sait en dessiner un ; l’application Windows les importe toujours. Une photo que LibrePhotos ne peut pas du tout décoder, comme une photo déjà importée depuis un tel fichier ou un HEIC abîmé, reçoit un avertissement dans le journal plutôt qu’un rapport d’erreur à chaque essai de sa miniature, tout comme une miniature qui ne peut pas être lue quand on cherche des visages ou qu’on mesure son rapport largeur/hauteur. Jusqu’à la version 1.7.0, chaque essai enregistrait un rapport d’erreur. <Since version="1.9.0" /> Un fichier RAW que le décodeur RAW ne peut pas lire (un appareil photo qu’il ne connaît pas encore, un fichier abîmé) reçoit le même avertissement, qui nomme la raison du décodeur, plutôt qu’un rapport d’erreur. Un Windows Metafile que la version 1.7.0 ou une version antérieure a importé sous Linux reste dans la bibliothèque comme une vignette sans image : supprimez-le dans LibrePhotos, et une analyse ultérieure ne le reprend pas.

<Since version="1.8.0" /> Un fichier vide (0 octet) n’est jamais importé, quelle que soit son extension : un fichier qui ressemble à une photo, une vidéo ou un fichier annexe, comme un `.dng`, `.cr3` ou `.xmp` vide, est rejeté et figure dans les erreurs de la tâche d’analyse, comme un `.jpg` vide. Jusqu’à la version 1.7.0, un fichier RAW ou un fichier annexe XMP vide était importé sur sa seule extension.

<Since version="1.9.0" /> Une vidéo QuickTime (`.mov`) à la structure classique, avec ses données multimédias en premier, la description du film à la fin et aucun en-tête de type de fichier au début, comme l’écrivent les anciens appareils photo numériques, est importée comme une vidéo. LibrePhotos suit la structure du fichier jusqu’à la description du film : un fichier abîmé qui n’a que l’extension `.mov`, ou un fichier QuickTime avec seulement une piste sonore, n’est donc toujours pas pris pour une vidéo. Quelques octets ou zéros après la description du film, comme en laissent certains appareils photo et outils de copie, sont acceptés. Jusqu’à la version 1.8.0, une telle vidéo n’était pas importée : la tâche d’analyse la listait avec l’erreur « No valid files in group ».

Une **Analyse** traite les fichiers nouveaux et modifiés, ainsi que toute photo dont les métadonnées n’ont pas pu être lues la fois précédente (par exemple parce que le service exif redémarrait ou a dépassé le délai) : une telle photo figure dans les erreurs de la tâche, et l’analyse suivante la relit, même si le fichier n’a pas changé. <Since version="1.4.0" /> Jusqu’à la version 1.3.0, seule une **Réanalyse** relisait ces photos ; après la mise à jour, la première **Analyse** relit aussi les photos que les analyses précédentes avaient laissées sans métadonnées.

Pour retraiter toutes les photos existantes, ouvrez la liste déroulante à côté de **Analyser** (le chevron) et choisissez **Réanalyser**.

### Dossiers toujours exclus {#system-folders}

<Since version="1.9.0" /> Un NAS et Windows créent leurs propres dossiers dans un dossier de photos : de petites copies de vos photos, une corbeille, d’anciennes versions. LibrePhotos n’y regarde jamais, quoi que dise **Motifs à ignorer** : `@eaDir`, `#recycle` et `#snapshot` (Synology), `@Recycle`, `@Recently-Snapshot` et `@__thumb` (QNAP), `$RECYCLE.BIN` et `System Volume Information` (Windows). Un administrateur peut en exclure davantage avec les [Motifs à ignorer](./settings/admin-area.md#site-settings).

### Dossiers illisibles {#unreadable-folders}

<Since version="1.4.0" /> Un dossier que LibrePhotos n’a pas le droit de lire, comme un dossier `lost+found` appartenant à root ou la corbeille d’un NAS, est ignoré et le reste de la bibliothèque est quand même analysé. L’analyse se termine alors par un échec partiel et sa tâche liste le dossier avec la raison. Comme les photos de ce dossier n’ont pas été examinées, cette analyse ne cherche pas les [photos manquantes](./missing-photos.md). Si le dossier d’analyse lui-même ne peut pas être lu, l’analyse échoue.

### Dossiers de la bibliothèque {#library-folders}

<Since version="1.5.0" /> Une bibliothèque peut avoir plus d’un dossier. La carte **Dossiers de la bibliothèque** au-dessus de **Photos** les liste : le dossier d’analyse (marqué **Dossier principal**), les autres dossiers qu’un administrateur a ajoutés, et le dossier d’envoi quand il se trouve en dehors d’eux. Chaque ligne indique combien de vos photos s’y trouvent, et son menu (⋮) ouvre le dossier sur la page Dossiers. Une **Analyse** lit tous les dossiers de la bibliothèque.

Les administrateurs ajoutent un dossier avec **Ajouter un dossier** sous la liste et en retirent un avec **Retirer…** dans son menu ; voir [Plusieurs dossiers de bibliothèque par utilisateur](./managing-users.md#several-library-folders-per-user). Les autres utilisateurs voient leurs dossiers ici et demandent les changements à un administrateur.

Un dossier qui ne peut pas être lu en ce moment, comme un dossier sur un disque débranché, affiche **Introuvable**. Les analyses l’ignorent et continuent avec le reste de la bibliothèque, le listent dans les erreurs de la tâche, et ne marquent pas ses photos comme [manquantes](./missing-photos.md) : elles reviennent telles qu’elles étaient quand le disque revient.

### Photos sur un disque externe {#external-drive}

<Since version="1.8.0" /> Ceci concerne le programme [Windows](../installation/windows-standalone.md) et [Mac](../installation/macos.md). Vous pouvez laisser débranché le disque contenant vos photos. Vous pouvez toujours parcourir vos photos et les rechercher, voir [Le disque contenant vos photos n’est pas connecté](./photo-viewer.md#drive-not-connected).

**Quand vous branchez le disque**, LibrePhotos le remarque après quelques secondes et l’analyse une fois à la recherche de nouvelles photos. Vous n’avez rien à cliquer. L’avancement est celui de toute analyse. Il analyse aussi le disque au démarrage du programme quand le disque est connecté. Après une analyse, il attend cinq minutes avant la suivante, pour qu’un câble mal branché ne déclenche pas une analyse après l’autre.

**Quand le disque a une autre lettre ou un autre nom.** Windows peut donner au disque la lettre F: au lieu de E:, et un Mac peut l’appeler « Photos 1 ». LibrePhotos y retrouve vos photos :

- Si c’est le disque que LibrePhotos connaît, il bascule tout seul et indique *Votre disque de photos est maintenant F:*. Vos albums, personnes et notes restent. **Changer de dossier** vous permet de choisir un autre dossier.
- Si LibrePhotos ne peut pas en être sûr, il demande : *Vos photos sont maintenant sur F:*. Cliquez sur **Utiliser ce dossier**.
- Si c’est un autre disque avec une copie de vos photos, par exemple une sauvegarde, il l’indique et ne bascule jamais tout seul. Quand certaines photos n’y sont pas, il dit combien. Si vous utilisez une telle copie, l’analyse suivante marque ces photos comme manquantes.
- Si deux disques connectés contiennent vos photos, vous en choisissez un.

Le disque qu’il connaît est aussi retrouvé après que vous avez déplacé des photos dans d’autres dossiers sur un autre ordinateur. Tout autre disque demande que les photos soient dans les mêmes dossiers qu’avant. LibrePhotos ne suit pas une bibliothèque sur un disque réseau vers une autre lettre. Choisissez de nouveau le dossier quand vous changez la lettre. Il attend d’en avoir fini avec les autres travaux sur vos photos. Quand plusieurs personnes ont leurs photos sur le disque, toutes basculent, ou personne. Les messages sont destinés aux administrateurs.

**Quand vous retouchez des photos pendant que le disque est absent.** Vos notes, tags, légendes, dates et lieux sont conservés tout de suite dans LibrePhotos. Si vous avez activé [Écrire les modifications dans les fichiers](./settings/index.md#metadata-options), LibrePhotos les écrit dans les fichiers au retour du disque. Vous n’avez rien à faire. Déplacer et renommer des fichiers demande le disque : branchez-le et réessayez.

LibrePhotos reconnaît un disque grâce au numéro et au nom qu’il a reçus lors du formatage. Il les lit tant que le disque est connecté et les garde sur votre ordinateur. Il n’écrit rien sur votre disque.

**Quand un autre disque a la lettre ou le nom de votre disque de photos**, par exemple une carte d’appareil photo, LibrePhotos ne l’analyse pas. Il n’ajoute pas ses images, et vos propres photos restent telles qu’elles sont, même quand les images ont les mêmes noms. Il ne les affiche, ne les modifie, ne les déplace ni ne les télécharge comme étant les vôtres. Le bouton d’analyse indique alors *Ce disque semble être un autre disque, pas celui de vos photos. Branchez le disque contenant vos photos et réessayez.* Si c’est tout de même votre disque de photos, voir [Quand un disque externe est débranché](./missing-photos.md#when-an-external-drive-is-unplugged).

### Exclure des sous-dossiers {#leaving-subfolders-out}

<Since version="1.5.0" /> Vous pouvez exclure de votre bibliothèque des dossiers situés dans vos dossiers de bibliothèque, par exemple les voyages d’un proche dans un dossier familial partagé. Choisissez **Exclure des sous-dossiers…** dans le menu (⋮) d’un dossier : la boîte de dialogue affiche ses sous-dossiers avec une case à cocher chacun et le nombre de vos photos qu’ils contiennent. Décochez un dossier pour l’exclure, avec tout ce qu’il contient ; ouvrez un dossier avec la flèche pour accéder aux dossiers qu’il contient. **Enregistrer** applique le changement à tous les dossiers à la fois.

- Les analyses ignorent désormais les dossiers que vous avez exclus, de même que les analyses de fichiers choisis et les [surveillants de dossiers](./auto-scan.md#tell-librephotos-about-new-files). La ligne du dossier de la bibliothèque indique combien de sous-dossiers sont exclus.
- <Since version="1.8.0" /> Une analyse déjà en cours quand vous enregistrez les ignore aussi. Jusqu’à la version 1.7.0, elle importait quand même les fichiers qu’elle y avait trouvés.
- Les photos déjà importées depuis ces dossiers restent dans votre bibliothèque tant que vous ne les placez pas dans la corbeille : cochez **Placer aussi mes photos situées hors de ma bibliothèque dans la corbeille** avant d’enregistrer. Cela place dans la corbeille toutes vos photos qui sont en dehors de vos dossiers de bibliothèque, y compris celles des dossiers que vous avez exclus ; vous pouvez les restaurer depuis la [corbeille](./trash.md) tant qu’elle n’est pas vidée. Les fichiers sur le disque ne sont jamais touchés.
- Déplacer des photos vers un dossier exclu est refusé.
- Cochez de nouveau le dossier pour le reprendre ; l’analyse suivante importe de nouveau ses photos.

Vous ne pouvez pas exclure un dossier de bibliothèque lui-même (demandez à un administrateur de le retirer) ni un dossier qui contient votre dossier d’envoi. Exclure des dossiers ne change que votre propre bibliothèque ; les mêmes dossiers restent dans les bibliothèques des autres.

Une seule tâche s’exécute à la fois, pour tous les utilisateurs ensemble. Tant qu’une tâche s’exécute, les boutons de tâche de cette page sont grisés et une note au-dessus l’indique : elle nomme la tâche et renvoie vers la liste des tâches quand c’est la vôtre (ou que vous êtes administrateur), et indique « La tâche d’un autre utilisateur est en cours » sinon. <Since version="1.4.0" /> Pointez un bouton grisé, ou atteignez-le avec Tab, pour voir pourquoi il est indisponible.

:::note
Les *légendes* par IA ne sont pas générées pendant une analyse : elles sont créées photo par photo, à la demande. Ouvrez une photo, affichez le panneau de détails et utilisez l’icône de baguette dans la section **Légende**. Voir [Légendes d’images](./image-captioning.md).
:::

### Fichiers remplacés sur place {#files-replaced-in-place}

Si vous écrasez un fichier avec une image différente mais le même nom, l’analyse suivante prend le changement en compte et le réindexe : les miniatures sont reconstruites à partir de la nouvelle image et la photo retourne dans la file d’attente de la détection des visages, des objets et du géocodage. Elle garde son appartenance aux albums, son partage et son lien, si bien que tout ce qui pointe vers elle fonctionne encore.

<Since version="1.5.0" /> Ce que LibrePhotos avait déduit de l’ancienne image part avec elle : ses objets, sa légende générée, ses données de recherche et le texte qu’on y avait trouvé. Les tâches qui suivent cette analyse retrouvent les objets et refont les données de recherche à partir de la nouvelle image ; le texte et une légende générée sont refaits la prochaine fois que **Extraire le texte** ou **Générer les légendes** s’exécute. Ce que vous avez saisi reste : votre propre légende, vos tags, votre note, vos albums, et une date ou une localisation que vous avez définie à la main. Jusqu’à la version 1.4.0, les anciens objets, la légende et le texte restaient avec la nouvelle image. <Since version="1.8.0" /> C’est aussi vrai quand une tâche décrivait l’ancienne image pendant l’analyse : ce qu’elle a trouvé est abandonné. Jusqu’à la version 1.7.0, une telle légende ou de tels objets se retrouvaient sur la nouvelle image et y restaient.

Un fichier dont les octets ont changé alors que son image est restée la même est seulement renuméroté en interne. Cela couvre une note ou un tag de visage que LibrePhotos a écrit dans l’original, et des métadonnées qu’un autre outil a modifiées sur place : rien n’est régénéré et rien de ce que vous avez corrigé à la main n’est perdu.

<Since version="1.5.0" /> Il en va de même pour une image qu’une autre application a enregistrée de nouveau, recompressée ou légèrement retouchée (une version un peu plus claire, par exemple) : elle garde ses visages, ses objets, sa légende et sa place dans la chronologie, et seules ses miniatures sont refaites pour montrer le fichier tel qu’il est maintenant. Envoyer de nouveau un tel fichier est reconnu comme une photo que vous avez déjà. Jusqu’à la version 1.4.0, tout changement de l’empreinte de l’image comptait comme une nouvelle image et coûtait ses visages à la photo.

<Since version="1.5.0" /> Une analyse ne relit un fichier que lorsque sa date de modification a changé. Un fichier remplacé par une copie qui a gardé l’ancienne date (`cp -p`, `rsync --times`, certaines applications de synchronisation) n’est pas remarqué ; un administrateur les trouve avec **Vérifier le contenu des fichiers** dans la zone d’administration (voir [Vérifier le contenu des fichiers](./job-system.md#check-file-contents)), ou avec `python manage.py rehash_files` (`--user <name>` pour une bibliothèque, `--path <folder>` pour l’un de ses dossiers).

Pour une vidéo, et pour une photo que vous avez fait pivoter dans LibrePhotos, les deux cas ne peuvent pas être distingués. L’analyse prend alors la voie prudente : les miniatures sont reconstruites une fois et la conversion vidéo en cache est abandonnée, mais les visages que vous avez nommés sont conservés et la photo reste à sa place dans la chronologie.

<Since version="1.8.0" /> Une vidéo garde ses anciennes miniatures jusqu’à ce que les nouvelles soient prêtes, même quand son fichier est déplacé ou qu’une autre tâche la reconstruit en même temps. Jusqu’à la version 1.7.0, une vidéo dont les miniatures étaient reconstruites deux fois en même temps, ou qui était déplacée entre-temps, pouvait se retrouver avec la miniature de la vidéo remplacée ou sans aucune. Les photos de tous les utilisateurs qui partagent un dossier suivent désormais un fichier remplacé, et une image que vous retouchez dans un autre programme est aussi prise en compte après que ses métadonnées ont été modifiées. Jusqu’à la version 1.7.0, une seule note ou un seul mot-clé écrit dans le fichier suffisait pour que LibrePhotos continue d’afficher l’ancienne image après une retouche ultérieure.

:::note
La première analyse après une mise à niveau peut renuméroter des fichiers dans lesquels LibrePhotos avait écrit des métadonnées auparavant. C’est de la comptabilité interne, sans changement visible dans votre bibliothèque, et cela n’arrive qu’une fois par fichier.
:::

### Réanalyser certaines photos {#rescan-some-photos}

<Since version="1.4.0" />

Quand une photo pose problème (une mauvaise miniature, une date qui ne correspond pas au fichier après qu’une autre application l’a modifié, un fichier remplacé par un autre qui a gardé l’ancienne date de modification), vous pouvez relire uniquement ses fichiers au lieu de réanalyser toute la bibliothèque :

- **Plusieurs photos** : sélectionnez-les, ouvrez le menu **⋮** (Actions sur les photos) et choisissez **Réanalyser les fichiers** dans le groupe **Fichiers**. Jusqu’à 1 000 photos à la fois ; après **Tout sélectionner**, choisissez plutôt les photos une par une.
- **Une photo** : dans la visionneuse de photos, ouvrez le menu **⋮** (**Plus d’actions**) à l’extrémité droite de la barre d’outils et choisissez **Réanalyser le fichier**. Sur la page de la photo, il se trouve sous **Plus**.

Une réanalyse relit tous les fichiers de la photo, même quand ils n’ont pas changé : le fichier principal, ses [variantes](./stacks-and-file-variants.md) et ses fichiers annexes. Elle recrée les miniatures (les anciennes restent en cas d’échec), lit les métadonnées et la date, et vérifie l’empreinte du fichier. Ce que vous avez changé dans LibrePhotos reste : une date définie à la main, une localisation que vous avez définie, les légendes et les albums (voir [Comment une réanalyse traite vos modifications](./exif-data.md#how-a-rescan-treats-your-edits) pour chaque champ). Les tâches d’objets, de lieux et de visages qui suivent ne regardent que ce qui est nouveau, comme après une **Analyse** : une réanalyse ne détecte donc pas de nouveau les visages ; utilisez pour cela **Détecter à nouveau les visages** à côté (voir [Reconnaissance faciale](./face-recognition.md#detect-faces-again-in-some-photos-or-a-folder)).

Ces éléments ne sont affichés que pour vos propres photos, pas pour celles que quelqu’un a partagées avec vous. Comme toute tâche, une réanalyse attend qu’une autre tâche en cours se termine. Ce n’est jamais ce à quoi l’**Analyse** suivante compare la bibliothèque : un fichier modifié ailleurs dans la bibliothèque est donc quand même pris en compte à ce moment-là.

### Avancement de l’analyse {#scan-progress}

L’avancement de l’analyse est affiché dans le [Système de tâches](./job-system.md). L’analyse est découpée en tâches plus petites, qui donnent la priorité à la création des miniatures pour que les photos apparaissent vite dans l’interface pendant que les traitements plus lourds (visages, objets) se font en arrière-plan.

## Déplacer des photos vers un autre dossier {#moving-photos-to-another-folder}

<Since version="1.4.0" />

Vous pouvez déplacer vos propres photos vers un autre dossier de votre bibliothèque sans quitter LibrePhotos. Sélectionnez les photos et choisissez **Modifier les informations → Déplacer vers un dossier…** dans le menu des actions sur les photos (⋮), ou ouvrez une photo et choisissez **Plus → Déplacer vers un dossier…**.

La boîte de dialogue affiche les dossiers de votre bibliothèque : votre dossier d’analyse et, quand il est ailleurs, votre dossier d’envoi. Les dossiers que l’analyse ignore (les dossiers cachés et ceux qui correspondent aux motifs à ignorer) ne sont pas listés, et vous ne pouvez pas déplacer de photos en dehors de votre bibliothèque. Choisissez un dossier dans l’arborescence ou tapez son chemin complet. **Nouveau dossier** nomme un dossier à l’intérieur de celui que vous avez choisi ; il est créé au moment du déplacement des photos.

Avant le déplacement, la boîte de dialogue indique combien de photos et de fichiers sont déplacés et quelles photos restent où elles sont :

- les photos déjà dans ce dossier ;
- les copies locales de fichiers Nextcloud, que l’analyse Nextcloud suivante téléchargerait de nouveau à l’ancien emplacement ;
- les photos qui partagent un fichier avec une autre photo ;
- les photos dont les fichiers sont manquants sur le disque.

Une photo est déplacée avec tous ses fichiers : le fichier principal, sa variante RAW ou JPEG, la vidéo d’une Live Photo et ses fichiers annexes XMP (`IMG_1.xmp` comme `IMG_1.jpg.xmp`). Elle est déplacée entièrement ou pas du tout : si un fichier ne peut pas être déplacé, les autres sont remis en place. Une vidéo de Motion Photo que LibrePhotos a extraite dans son propre dossier de données y reste.

<Since version="1.8.0" /> Quand LibrePhotos est arrêté au milieu d’un déplacement, il termine le déplacement au redémarrage, ou l’annule quand un fichier du dossier de destination gêne, si bien qu’un fichier RAW et son JPEG ne se retrouvent jamais dans deux dossiers. Un déplacement qui ne peut être ni terminé ni annulé, par exemple parce qu’un dossier est devenu en lecture seule, est conservé et retenté toutes les heures, et apparaît comme une tâche **Déplacer les photos** en échec jusqu’à ce qu’il se règle. Déplacer vers un dossier d’un autre disque copie chaque fichier, s’assure que la copie est sur le disque, et ne supprime l’original qu’ensuite. Jusqu’à la version 1.7.0, un arrêt en cours de route pouvait laisser les fichiers d’une photo répartis entre les deux dossiers.

Si un fichier du même nom se trouve déjà dans le dossier, une seconde boîte de dialogue liste les noms et vous laisse choisir :

- **Renommer, garder les deux** : la photo déplacée reçoit un nom libre, comme `IMG_1 (1).jpg`, pour tous ses fichiers, qui restent ainsi associés.
- **Passer** : ces photos restent où elles sont.

Un fichier du dossier n’est jamais écrasé.

<Since version="1.8.0" /> Un déplacement et un renommage ne peuvent pas s’exécuter en même temps : en lancer un pendant que l’autre s’exécute indique qu’une tâche est déjà en cours. Jusqu’à la version 1.7.0, un renommage vers le dossier de destination pendant un déplacement pouvait remplacer le fichier d’une photo par celui d’une autre.

<Since version="1.8.0" /> Une photo dont LibrePhotos est en train d’écrire le fichier, par exemple une note ou des tags réécrits dans le fichier, attend la fin de cette écriture : un déplacement ou un renommage de 100 photos au plus vous demande de réessayer dans un instant, et dans un plus grand, cette photo est déplacée dans une nouvelle tâche **Déplacer les photos** ou **Renommer les photos** une fois l’écriture terminée. Déplacer vers un autre disque conserve les dates de modification et les permissions des fichiers. Les photos de la corbeille ne sont ni déplacées ni renommées.

Les albums, les visages, les tags, les notes et le partage restent avec la photo, et les vues de dossiers l’affichent aussitôt dans son nouveau dossier. L’analyse suivante ne relit pas une photo déplacée. Une sélection de plus de 100 photos est déplacée en arrière-plan sous la forme d’une tâche **Déplacer les photos** (voir [Système de tâches](./job-system.md)) ; un déplacement ne peut pas démarrer pendant qu’une analyse de votre bibliothèque s’exécute.

### Trier dans des dossiers par date {#sorting-into-folders-by-date}

<Since version="1.5.0" />

Activez **Trier dans des dossiers par date** dans la même boîte de dialogue pour donner à chaque photo un dossier de sa propre date de prise de vue à l’intérieur de la destination, par exemple `/photos/sorted/2025/06` et `/photos/sorted/2025/07`. Choisissez les dossiers avec `{year}`, `{year}/{month}` ou `{year}/{month}/{day}`. Les dossiers manquants sont créés au moment du déplacement des photos.

La boîte de dialogue liste les dossiers où vont les photos, combien de photos chacun reçoit et où un nom est déjà pris, et montre un exemple de chemin avec les dossiers de date en couleur. Les photos sans date de prise de vue restent où elles sont ; **Modifier la date et l’heure…** à côté de leur nombre leur donne une date sans quitter la boîte de dialogue. Tout le reste fonctionne comme pour un seul dossier : noms déjà pris, photos qui restent, et tâche pour plus de 100 photos. Un dossier de date que l’analyse ignorerait est refusé.

## Renommer des photos selon leur date {#renaming-photos-by-their-date}

<Since version="1.5.0" />

Vous pouvez donner à vos propres photos des noms de fichiers construits à partir de leur date de prise de vue, comme `20250601_233000.jpg` au lieu de `IMG_4711.jpg`, pour les retrouver et les partager facilement en dehors de LibrePhotos. Sélectionnez les photos et choisissez **Modifier les informations → Renommer les fichiers…** dans le menu des actions sur les photos (⋮), ou ouvrez une photo et choisissez **Plus → Renommer les fichiers…**.

Choisissez un préréglage (**Date et heure**, **Date, heure et ancien nom**, **Date et ancien nom**) ou écrivez votre propre nom avec ces jetons ; les boutons sous le champ en placent un là où se trouve le curseur :

| Jeton | Devient |
| --- | --- |
| `{year}` `{month}` `{day}` | la date de prise de vue, comme `2025` `06` `01` |
| `{hour}` `{minute}` `{second}` | l’heure de prise de vue à l’endroit où la photo a été prise, comme `23` `30` `00` |
| `{name}` | le nom actuel du fichier sans son extension, comme `IMG_4711` |

L’extension reste. Un nom ne peut pas contenir `\ / : * ? " < > |` ni commencer par un point, si bien qu’un fichier renommé reste dans son dossier sur tous les systèmes.

Avant le renommage, la boîte de dialogue liste les premières photos avec une miniature, leur nom actuel et le nom qu’elles reçoivent, et compte le reste :

- les photos qui ont déjà ce nom le gardent ;
- les photos sans date de prise de vue sont ignorées (**Modifier la date et l’heure…** leur en donne une) ;
- les mêmes photos que pour un déplacement gardent leur nom : copies locales de fichiers Nextcloud, photos qui partagent un fichier avec une autre photo, photos dont les fichiers sont manquants sur le disque.

Une photo est renommée avec tous ses fichiers, comme pour un déplacement : sa variante RAW ou JPEG, la vidéo d’une Live Photo et ses fichiers annexes XMP (`IMG_1.CR2` devient `20250601_233000.CR2`, `IMG_1.jpg.xmp` devient `20250601_233000.jpg.xmp`), si bien que l’analyse voit toujours une seule photo. Quand un nom est pris, par exemple par deux photos de la même seconde, la photo reçoit le suivant libre : `20250601_233000 (1).jpg`. Rien n’est jamais écrasé, et une photo qui ne peut pas être renommée garde tous ses fichiers sous leur ancien nom. Les albums, les visages, les tags, les notes et le partage restent avec la photo.

Une sélection de plus de 100 photos est renommée en arrière-plan sous la forme d’une tâche **Renommer les photos** ; un renommage ne peut pas démarrer pendant qu’une analyse de votre bibliothèque s’exécute.

## Intégration de Nextcloud {#nextcloud-integration}

Si vous avez une instance Nextcloud, vous pouvez analyser des photos directement depuis elle sans transférer les fichiers à la main.

### Activer l’intégration {#enabling-the-integration}

L’intégration est désactivée par défaut, et la section **Nextcloud** est masquée sur la page Bibliothèque tant qu’un administrateur ne l’active pas. Ouvrez **Menu du compte > Administration** → **Paramètres du site** et activez l’interrupteur **Activer l’intégration Nextcloud**. Sur une nouvelle installation, vous pouvez aussi l’activer d’avance en définissant `nextcloudEnabled=true` dans `librephotos.env` avant le premier démarrage.

### Configuration {#setup}

1. Sur la page Bibliothèque, trouvez la section **Nextcloud**
2. Saisissez l’URL de votre serveur Nextcloud, votre nom d’utilisateur et votre mot de passe
3. Enregistrez vos changements quand la boîte de dialogue **Enregistrer les modifications** apparaît (cliquez sur **Mettre à jour**). La ligne **Statut** en haut de la section Nextcloud affiche alors un badge vert **Connecté**. Elle indique **Identifiants manquants**, **Connexion en cours** ou **Déconnecté** tant que la connexion n’est pas configurée, est en cours ou échoue.
4. Cliquez sur **Parcourir** (icône de dossier) pour choisir votre dossier de photos Nextcloud

Une analyse Nextcloud apparaît comme une tâche **Analyser les photos** qui compte les fichiers nouveaux et modifiés qu’elle importe. Quand elle se termine, elle lance les mêmes tâches de suite qu’une analyse locale : tags, lieux, embeddings de recherche et visages. <Since version="1.5.0" /> Jusqu’à la version 1.4.0, la tâche apparaissait comme terminée après sa première photo, et les photos importées n’obtenaient leurs tags, lieux et visages qu’à l’analyse locale suivante.

<Since version="1.8.0" /> Un fichier modifié sur le serveur qu’une analyse a téléchargé sans avoir le temps de l’importer, parce que vous avez annulé l’analyse ou que le serveur s’est arrêté, est importé par l’analyse suivante. Jusqu’à la version 1.7.0, toutes les analyses suivantes l’ignoraient, et la photo gardait l’ancienne version jusqu’à ce que le fichier change de nouveau sur le serveur.

<Since version="1.8.0" /> Annuler une analyse Nextcloud arrête aussi ses téléchargements, après le fichier en cours. Jusqu’à la version 1.7.0, elle téléchargeait chaque fichier nouveau et modifié avant de s’en apercevoir. Enregistrer une autre adresse de serveur, un autre compte ou un autre dossier pendant qu’une analyse s’exécute ne change pas cette analyse ; la suivante les utilise.

### Nextcloud avec un certificat auto-signé {#nextcloud-with-a-self-signed-certificate}

LibrePhotos vérifie le certificat d’un serveur Nextcloud en `https://`, et refuse un serveur dont il ne fait pas confiance au certificat. Un Nextcloud avec un certificat auto-signé (par exemple le certificat par défaut de TrueNAS) ou un certificat de votre propre autorité de certification affiche alors **Déconnecté**. LibrePhotos n’a aucun interrupteur qui désactive cette vérification. <Since version="1.4.0" /> À la place, un administrateur lui indique quel certificat approuver :

1. Enregistrez le certificat dans un fichier PEM, un fichier texte qui commence par `-----BEGIN CERTIFICATE-----`. Utilisez le certificat de l’autorité qui a signé le certificat de Nextcloud, ou, pour un certificat auto-signé, le certificat lui-même. Exportez-le depuis l’endroit où il a été créé ; dans TrueNAS, c’est **Credentials** → **Certificates**.
2. Donnez le fichier à LibrePhotos et définissez `NEXTCLOUD_CA_BUNDLE` sur son chemin, comme ci-dessous.
3. Rouvrez la page Bibliothèque. La section Nextcloud affiche maintenant **Connecté**.

**Docker :** placez le fichier à côté de `docker-compose.yml`, par exemple sous le nom `certs/nextcloud-ca.pem`, montez-le dans le service `backend` en ajoutant une ligne à ses `volumes` :

```yaml
  backend:
    volumes:
      - ./certs/nextcloud-ca.pem:/certs/nextcloud-ca.pem:ro
```

puis définissez le chemin à l’intérieur du conteneur dans `librephotos.env` et redémarrez avec `docker compose up -d` :

```bash
nextcloudCaBundle=/certs/nextcloud-ca.pem
```

**Windows autonome :** enregistrez le fichier n’importe où sur le PC, par exemple `C:\LibrePhotos\nextcloud-ca.pem`, et lancez LibrePhotos depuis un petit fichier `.cmd` à côté de `librephotos.exe` qui définit la variable (de la même façon que [Utiliser un autre port](../installation/windows-administrators.md#using-another-port) déplace un service) :

```bat
@echo off
set NEXTCLOUD_CA_BUNDLE=C:\LibrePhotos\nextcloud-ca.pem
start "" "%~dp0librephotos.exe"
```

À savoir :

- L’adresse de serveur que vous saisissez doit être un nom pour lequel le certificat a été créé. Un certificat pour `nextcloud.lan` n’est pas accepté quand vous vous connectez à `https://192.168.1.10`.
- Avec `NEXTCLOUD_CA_BUNDLE` défini, chaque serveur Nextcloud est vérifié uniquement par rapport à ce fichier, et non par rapport aux autorités de certification publiques. Si d’autres utilisateurs de votre LibrePhotos se connectent à un Nextcloud avec un certificat public (par exemple de Let’s Encrypt), faites du fichier une copie d’un bundle public tel que `/etc/ssl/certs/ca-certificates.crt` avec votre certificat ajouté à la fin.
- Si le fichier est manquant ou ne contient aucun certificat PEM, LibrePhotos ne se connecte pas du tout : la section Nextcloud affiche **Déconnecté**, et **Analyser** répond par un message qui nomme `NEXTCLOUD_CA_BUNDLE`.

### Analyser depuis Nextcloud {#scanning-from-nextcloud}

Dans la section **Nextcloud**, cliquez sur **Analyser** pour télécharger et analyser les photos de votre dossier Nextcloud configuré. Les fichiers sont copiés dans le système de fichiers local sous `nextcloud_media/<username>/` avant d’être traités. <Since version="1.8.0" /> Chaque compte a son propre dossier et le garde, même quand il est renommé. Quand un dossier de ce nom existe déjà, le nouveau s’appelle `nextcloud_media/<username>~<number>/`.

Après la mise à jour vers la version 1.8.0, la plupart des comptes gardent le dossier qu’ils ont. Là où LibrePhotos ne peut pas savoir à qui sont les fichiers qu’il contient, la prochaine **Analyse** crée un nouveau dossier et télécharge tout une fois de plus : prévoyez donc l’espace. La plupart des photos déjà dans votre bibliothèque n’apparaissent pas en double ; la [détection des doublons](./duplicate-detection.md) trouve celles qui le sont. L’ancien dossier reste tel qu’il est. Un administrateur peut le supprimer après avoir vérifié que les photos de personne n’y sont plus : des photos qui en ont été importées auparavant peuvent encore y pointer.

<Since version="1.8.0" /> Ces téléchargements appartiennent à l’utilisateur dont ils viennent du Nextcloud. Une analyse de bibliothèque ne les importe jamais, même quand son dossier d’analyse contient `nextcloud_media` (par exemple un dossier d’analyse placé à la racine des données), et un dossier d’analyse, un dossier d’envoi ou un dossier de bibliothèque situé dans `nextcloud_media` est refusé. Un lien symbolique vers `nextcloud_media` n’y est pas suivi non plus. Jusqu’à la version 1.7.0, une analyse du dossier de données entrait dans le dossier des téléchargements Nextcloud.

<Since version="1.5.0" /> Si un téléchargement est interrompu par une panne de connexion, un délai dépassé ou une réponse incomplète, LibrePhotos le retente jusqu’à trois fois au total, en attendant une seconde avant la deuxième tentative et deux secondes avant la troisième. Chaque tentative repart du début. Les téléchargements partiels sont supprimés, et une copie locale existante n’est remplacée qu’une fois le nouveau téléchargement terminé. Si les trois tentatives échouent, la tâche d’analyse échoue ; réparez la connexion à Nextcloud et relancez **Analyser**. Les erreurs de certificat, d’authentification et de système de fichiers local ne sont pas retentées.

<Since version="1.4.0" /> Une analyse répétée garde les copies locales en phase avec le serveur :

- Un fichier nouveau sur le serveur est téléchargé et importé.
- Un fichier modifié sur le serveur (plus récent ou d’une autre taille) est téléchargé de nouveau et retraité. Un fichier annexe XMP modifié fait retraiter sa photo, si bien que les notes et les mots-clés modifiés dans une autre application arrivent.
- Un fichier inchangé n’est ni téléchargé ni retraité.
- <Since version="1.5.0" /> Une copie exacte inchangée à un autre chemin est aussi ignorée, plutôt que de retraiter la même photo à chaque analyse.
- Un fichier supprimé sur le serveur est marqué comme manquant, comme un fichier supprimé d’une bibliothèque locale : il apparaît sous **Supprimer les photos manquantes**, et la photo et la copie locale restent jusqu’à ce que vous les supprimiez. Si le fichier revient, l’analyse suivante le rattache de nouveau. <Since version="1.7.0" /> L’analyse les marque en dernière étape, une fois chaque nouveau fichier importé : une analyse annulée ou échouée n’en marque donc aucun, et un fichier déplacé sur le serveur est rattaché à son nouvel emplacement avant de quitter l’ancien. Jusqu’à la version 1.6.0, une analyse les marquait avant d’importer quoi que ce soit.

Une copie téléchargée garde la date de modification du fichier sur le serveur : les [règles de date](./settings/date-rules.md) « Date de modification du fichier » la datent donc selon l’heure du serveur, et non selon le jour du téléchargement. Les copies téléchargées par une version plus ancienne reçoivent cette heure à l’analyse suivante, qui les retraite une fois de plus pour relire leur date.

« Écrire les modifications dans les fichiers » n’écrit pas dans les photos Nextcloud ; voir [Paramètres](./settings/index.md).

:::note
L’analyse Nextcloud indexe les mêmes médias qu’une analyse locale : images, vidéos, fichiers RAW et fichiers annexes XMP.
:::

:::info Photos en double issues d’anciennes analyses Nextcloud
<Since version="1.4.0" /> Jusqu’à la version 1.3.0, chaque analyse Nextcloud ajoutait une nouvelle copie de chaque photo qu’elle avait déjà importée. Le premier démarrage après la mise à niveau fusionne ces copies en une seule photo par fichier. La photo fusionnée garde les albums, les tags, les visages, les partages et l’historique de modifications de chaque copie, et la note la plus haute parmi elles ; sa légende, sa date et sa localisation viennent d’une seule copie : une qui n’est pas dans la corbeille, de préférence celle que vous avez le plus retouchée, puis la plus ancienne.
:::

## Actions de la bibliothèque {#library-actions}

La page Bibliothèque donne un accès rapide aux actions de maintenance courantes :

| Ligne | Bouton | Description |
|-----|--------|-------------|
| **Analyser la bibliothèque** | **Analyser** (**Rechercher de nouvelles photos maintenant** tant que les nouvelles photos apparaissent toutes seules) | Rechercher de nouvelles photos dans le système de fichiers |
| **Analyser la bibliothèque** (liste déroulante) | **Réanalyser** | Retraiter toutes les photos existantes |
| **Générer les albums d’événements** | **Générer** | Regrouper les photos en événements selon le moment où elles ont été prises |
| **Régénérer les titres d’événements** | **Générer** | Régénérer les titres des événements existants |
| **Trouver plus de photos de ces personnes** | **Trouver** | Chercher les personnes que vous avez nommées dans toutes les photos, et regrouper les autres visages qui se ressemblent |
| **Réanalyser les visages** | **Réanalyser** | Détecter de nouveau les visages dans toutes les photos ; pour certaines photos ou un dossier, voir [Détecter à nouveau les visages](./face-recognition.md#detect-faces-again-in-some-photos-or-a-folder) |
| **Nextcloud** | **Analyser** | Analyser les photos d’une instance Nextcloud connectée |
| **Extraire le texte** | **Extraire** | Lire le texte des photos qui n’ont pas encore été lues (voir [Reconnaissance de texte](./text-recognition.md#extracting-text)) |
| **Extraire le texte** (liste déroulante) | **Extraire de nouveau le texte de toutes les photos** | Lire de nouveau le texte de chaque photo |
| **Appliquer les règles de date aux photos existantes** | **Appliquer** | <Since version="1.4.0" /> Relire la date de chaque photo avec vos [règles de date](./settings/date-rules.md#applying-the-rules) actuelles ; une date définie à la main reste. |

Si LibrePhotos détecte des photos qui ne sont plus sur le disque, un badge rouge **N photos manquantes** apparaît à côté du titre **Photos**. Cliquez dessus pour ouvrir la boîte de dialogue **Supprimer les photos manquantes** et confirmer la suppression de ces entrées de la base de données. Le badge est masqué quand rien ne manque.

## Gestion des services {#service-management}

LibrePhotos fait tourner plusieurs services d’apprentissage automatique en arrière-plan. Les administrateurs peuvent les surveiller et les contrôler depuis la **zone d’administration** :

| Service | Description |
|---------|-------------|
| **image_similarity** | Index de similarité d’images fondé sur CLIP |
| **thumbnail** | Création des miniatures |
| **face_recognition** | Détection et reconnaissance des visages |
| **image_captioning** | Génération des légendes d’images |
| **exif** | Extraction des métadonnées EXIF |
| **tags** | Objets et embeddings de recherche sémantique (OpenCLIP) ; tourne toujours, car la recherche en a besoin |
| **ocr** | [Reconnaissance de texte](./text-recognition.md) ; non démarré tant que le modèle de reconnaissance de texte (OCR) des paramètres du site est sur **Aucun** |

Pour chaque service, vous pouvez :

- Voir son **état de santé**
- **Démarrer** ou **arrêter** le service ; l’arrêt demande d’abord confirmation, car le service s’arrête pour tous les utilisateurs du serveur
- Les services sont démarrés automatiquement avec Django et surveillés par une tâche cron

## Informations sur le serveur {#server-information}

### Statistiques du serveur {#server-stats}

Les administrateurs peuvent télécharger un rapport de statistiques du serveur depuis la zone d’administration (**Outils d’administration** → **Télécharger les statistiques du serveur**), qui enregistre un fichier `serverstats.json` contenant :

- **Processeur** : modèle, nombre de cœurs, architecture et indicateurs du jeu d’instructions
- **Mémoire** : mémoire totale du système
- **Carte graphique** : modèle et mémoire de la carte graphique (renseignés uniquement quand le conteneur voit une carte NVIDIA via `nvidia-smi`)
- **Stockage** : espace disque total, utilisé et libre
- **Statistiques par utilisateur** : décomptes détaillés par utilisateur (photos, vidéos, albums, visages, etc.)

<Since version="1.7.0" /> Le nombre de cœurs et la mémoire sont ce que LibrePhotos peut utiliser : dans un conteneur
avec une limite de mémoire ou de processeur (Docker `mem_limit`/`cpus`, une limite de pod Kubernetes, cgroup v1 ou v2), ce sont
la limite, et non celles de l’hôte ; sous Windows, une limite de mémoire d’un Job Object compte de la même façon. Jusqu’à la version 1.6.0, c’étaient celles de
l’hôte.

Les statistiques ne sont pas affichées dans l’interface : téléchargez le JSON pour les consulter. Le nombre de photos par utilisateur est aussi affiché directement dans le tableau des utilisateurs de la zone d’administration.

### Affichage du stockage {#storage-display}

Une carte **Stockage** en bas de la barre latérale affiche une barre pour le disque qui contient le dossier de données de LibrePhotos (`/data` dans l’installation Docker par défaut), avec le texte `<used> of <total> used` (« utilisé sur total ») en dessous. La barre devient orange à 75 % et rouge à 90 %. Elle indique le remplissage de tout ce volume, y compris le système d’exploitation et tout le reste sur le même disque, pas seulement vos photos.

### Journaux du serveur {#server-logs}

La zone d’administration affiche un panneau **Journaux du serveur** avec les lignes de journal les plus récentes (1 à 1000, 100 par défaut) et un bouton **Actualiser**. L’icône de téléchargement enregistre le fichier complet `librephotos.log` (`ownphotos.log` dans la version 1.3.0 et les précédentes).

### Version de l’image {#image-version}

Le bas de la barre latérale affiche la version sous la forme **Version : _tag_** (`dev` quand `IMAGE_TAG` n’est pas défini), à côté des liens **Documentation** et **Nous soutenir**. Survolez-la pour voir le hash git du backend.

## Commandes de gestion {#management-commands}

Pour les utilisateurs avancés ayant un accès au shell, LibrePhotos fournit plusieurs commandes de gestion :

```bash
# Scan all users' photo directories (users without a scan directory are skipped)
python manage.py scan

# Full rescan (re-process all photos)
python manage.py scan -f

# Scan specific files, given by full path; each file goes to every user whose
# library folders contain it (normally exactly one; /data/alice2/x.jpg is not
# in /data/alice), and a file outside every library is ignored.
# Since 1.5.0 a folder is scanned too, with its subfolders
python manage.py scan -s /path/to/file.jpg /path/to/folder

# Scan Nextcloud directories for every user that has one configured
# (users without a Nextcloud scan directory are skipped; -n cannot be combined with -f or -s)
python manage.py scan -n

# Build similarity index for all users
python manage.py build_similarity_index

# Write the edits already in LibrePhotos to XMP sidecars or image files, as each
# owner's "Write edits to files" setting says (users with it Off are skipped;
# --sidecar or --media-file overrides it for the one user named with --user;
# --types limits what is written, --dry-run only counts). The same writes as
# Settings > Photos > Advanced > Write now.
python manage.py save_metadata

# Start all ML services (individual services are managed from the Admin Area)
python manage.py start_service all

# Clear site-wide cache
python manage.py clear_cache

# Back up an SQLite database into db/backups next to it and keep the newest 3
# (--keep N, or DB_BACKUP_KEEP); --if-pending-migrations only does it when
# migrate has work to do. On PostgreSQL it does nothing: use pg_dump.
python manage.py backup_database

# Remove the original's metadata (EXIF incl. GPS, XMP, a video's location) from
# thumbnails created by 1.2.1 and older; pixels and colour profiles are kept,
# clean files are not touched, so it is safe to run again (--dry-run only counts)
python manage.py strip_thumbnail_metadata

# Read every indexed file again and import the ones whose contents changed while
# their modification date stayed (cp -p, rsync --times); --user <name> for one
# library, --path <folder inside it> for one folder. Reads every byte: slow.
python manage.py rehash_files

# Read the exposure time again where 1.3.0 and older stored the shutter speed
# wrongly ("0" for anything faster than about 1/2000 s, "1/1000" for 1/1250 to
# 1/2000 s, "5/2" for 2.5 s); only that tag is read (--dry-run only counts)
python manage.py refresh_exposure_time

# Measure the sharpness and the relative size of the faces found before 1.9.0,
# from their thumbnails and boxes, without the face service; --user <name> for
# one library. The Measure Faces upgrade task does it once after the update
python manage.py measure_faces

# Queue the automatic tasks an update left (the Admin Area's Finish the
# upgrade card), each once; the Docker image and the Windows app run it at start
python manage.py start_upgrade_tasks

# Create a new user (username and email are required; the password is
# autogenerated unless --password is given, and --admin grants admin rights)
python manage.py createuser <username> <email>

# Create an admin user; the password is read from the ADMIN_PASSWORD
# environment variable, otherwise a random one is generated and not printed
ADMIN_PASSWORD=... python manage.py createadmin <username> <email>
```
