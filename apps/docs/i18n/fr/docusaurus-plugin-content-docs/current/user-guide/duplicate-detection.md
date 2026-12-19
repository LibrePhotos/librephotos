---
title: "Détection des doublons"
description: "Trouvez et gérez les photos en double dans votre bibliothèque"
sidebar_position: 15
---

LibrePhotos peut détecter les photos en double dans votre bibliothèque, à la fois par correspondance exacte des fichiers et par analyse de la similarité visuelle. Cela vous aide à récupérer de l’espace de stockage et à garder votre bibliothèque propre.

## Types de doublons {#types-of-duplicates}

### Copies exactes {#exact-copies}

Des photos identiques octet pour octet. Elles sont détectées en comparant les empreintes de fichier (MD5). Cela repère les fichiers qui ont été copiés à plusieurs endroits ou importés plusieurs fois.

<Since version="1.8.0" /> Deux copies exactes dans un même dossier qu’une analyse traitait au même moment pouvaient devenir deux photos d’un seul fichier, montrant deux fois la même image. Une analyse n’en fait désormais toujours qu’une seule photo, et la mise à jour vers la 1.8.0 fusionne en une seule les photos qu’une telle analyse avait créées, en conservant les albums, les étiquettes, les visages et la meilleure note de chacune. La photo conservée garde sa propre légende, sa date, son lieu et sa retouche ; la retouche d’une copie écartée n’est conservée que si la photo conservée n’en avait aucune.

### Doublons visuels {#visual-duplicates}

Des photos qui se ressemblent mais peuvent différer par la résolution, la qualité, la compression ou de petites retouches. Elles sont détectées par **hachage perceptuel**, une technique qui crée une empreinte de l’apparence d’une image plutôt que de ses octets bruts. Deux images dont les hachages perceptuels sont proches se ressemblent visuellement, même si les fichiers sont techniquement différents.

## Comment fonctionne la détection {#how-detection-works}

### Hachage perceptuel {#perceptual-hashing}

LibrePhotos calcule un hachage perceptuel (pHash) de 64 bits pour chaque image à l’aide d’un algorithme fondé sur la DCT (transformée en cosinus discrète). Ce hachage capture la structure visuelle de l’image et résiste à :

- Le redimensionnement
- De légères différences de compression
- De petits ajustements de couleur
- Les conversions de format (par exemple JPEG → PNG)

Deux images sont considérées comme visuellement semblables quand leur **distance de Hamming** (le nombre de bits différents) est inférieure à un seuil.

:::note Les doublons visuels ont d’abord besoin d’un hachage perceptuel
Le hachage perceptuel est calculé pendant l’analyse d’une photo, à partir de sa grande miniature, et la détection des doublons visuels ne regarde que les photos qui en ont déjà un. Les photos indexées avant l’ajout de cette fonction n’ont pas de hachage, et une analyse ordinaire ignore les fichiers déjà indexés : **Détecter les doublons** peut donc ne signaler aucun doublon visuel sur une ancienne bibliothèque.

Pour renseigner les hachages manquants, lancez une fois une **Réanalyse** depuis la [page Bibliothèque](./library.md#library-actions) : ouvrez le menu déroulant à côté de **Analyser** et choisissez **Réanalyser** ; cela retraite chaque photo. La détection des copies exactes utilise le hachage MD5 du fichier et n’est pas concernée.
:::

### Algorithme en deux passes {#two-pass-algorithm}

Pour les grandes collections, LibrePhotos utilise un algorithme en deux passes qui ménage la mémoire :

1. **Passe 1** : les photos sont traitées par lots (10 000 par défaut). Dans chaque lot, une structure de données en arbre BK permet des recherches rapides de distance de Hamming pour trouver les doublons.

2. **Passe 2** : la comparaison entre lots garantit que les doublons répartis sur des lots différents sont eux aussi trouvés.

Cette approche garde la consommation de mémoire raisonnable, même avec des centaines de milliers de photos.

## Utiliser la détection des doublons {#using-duplicate-detection}

### Trouver les doublons {#finding-duplicates}

1. Ouvrez **Organisation → Doublons de photos** : dans le menu déroulant du titre de la page **Photos**, choisissez **Doublons** sous **Organisation**. Tant que des doublons attendent d’être vérifiés, une carte **_N_ doublons à vérifier** en bas de la barre latérale ouvre la même page.
2. Ouvrez le menu déroulant **Options de détection** et choisissez ce que vous voulez chercher. Faites-le *avant* de lancer la détection : le bouton de détection s’exécute immédiatement avec les options actuellement définies :
   - **Copies exactes de fichiers (contenu identique)** : trouve les fichiers identiques octet pour octet
   - **Doublons visuels (images semblables)** : trouve les photos visuellement semblables
   - **Sensibilité visuelle** : Stricte (moins de correspondances, plus de certitude), Normale ou Souple (plus de correspondances, avec des faux positifs possibles). Elle n’apparaît que lorsque *Doublons visuels* est activé.
   - **Effacer les doublons en attente** : retire les groupes en attente existants avant l’exécution de la détection. <Since version="1.8.0" /> Un groupe que vous traitez pendant l’effacement reste traité, avec son **Annuler et restaurer les photos** ; jusqu’à la 1.7.0, il pouvait être supprimé avec les groupes en attente.
3. Cliquez sur **« Détecter les doublons »**. La détection démarre aussitôt avec les options que vous avez choisies.

Les options de détection ne sont pas mémorisées d’une exécution à l’autre : définissez-les à chaque détection. Les valeurs par défaut de **Sensibilité visuelle** et de **Effacer les doublons en attente** viennent de **Paramètres → Photos → Avancé → Photos en double** (où elles s’appellent **À quel point deux photos doivent se ressembler** et **Commencer chaque recherche avec une liste vide**) et peuvent y être modifiées ; les cases *Copies exactes de fichiers* et *Doublons visuels* sont toujours cochées au départ.

La détection s’exécute comme une tâche en arrière-plan. Vous pouvez suivre sa progression dans le [système de tâches](./job-system.md).

### Vérifier les doublons {#reviewing-duplicates}

Une fois la détection terminée, les doublons apparaissent sous forme de groupes sur la page **Organisation → Doublons de photos** :

- Chaque groupe affiche des miniatures d’aperçu des photos en double
- Des badges indiquent le **type** (copie exacte ou doublon visuel) et le **statut de vérification**
- **Espace potentiellement libéré** indique combien d’espace de stockage vous libéreriez en ne gardant qu’une seule copie

#### Filtrer les résultats {#filtering-results}

Utilisez les filtres en haut pour affiner les résultats :

- **Statut de vérification** : En attente de vérification, Traités, Ignorés ou Tous
- **Type** : Copies exactes ou Doublons visuels

#### Traiter un groupe de doublons {#resolving-a-duplicate-group}

Cliquez sur un groupe de doublons pour ouvrir la fenêtre de vérification :

1. Chaque photo est affichée avec sa **résolution**, sa **taille de fichier**, son **appareil photo**, sa **date** et son **chemin de fichier**
2. La photo de plus haute résolution est automatiquement présélectionnée comme celle à conserver
3. Le bouton de la photo présélectionnée indique **« À conserver »** ; chaque autre photo affiche un bouton **« Sélectionner »**. Pour conserver une autre photo, cliquez sur son bouton **« Sélectionner »** : le bouton de cette photo devient alors **« À conserver »**
4. Cliquez sur **« Conserver la sélection et mettre les autres dans la corbeille »** : les autres photos sont placées dans la corbeille
5. Le statut du groupe passe à **Traités**

<Since version="1.7.0" /> Les copies exactes ont la même image, donc deux photos d’un groupe peuvent partager un hachage d’image ; celle que vous sélectionnez est celle qui est conservée. Jusqu’à la 1.6.0, conserver l’une d’elles échouait avec « Something went wrong on the server », et en sélectionner une marquait les deux. Pour les scripts, `POST /api/duplicates/{id}/resolve/` prend l’identifiant de la photo comme `keep_photo_id` ; `keep_photo_hash` fonctionne toujours et conserve la première des photos ayant ce hachage. <Since version="1.8.0" /> Il conserve la première d’entre elles qui n’est pas dans la corbeille : traiter le groupe visuel par hachage après le groupe exact conserve donc la copie que le groupe exact a conservée ; ce n’est que lorsque toutes les photos ayant ce hachage sont dans la corbeille qu’il répond `409` `kept_photo_in_trash`. Jusqu’à la 1.7.0, il prenait la première photo ayant ce hachage, même si elle était dans la corbeille.

<Since version="1.8.0" /> Une photo est souvent dans deux groupes : une copie exacte est aussi dans le groupe de doublons visuels de la même image. Un groupe n’affiche donc que ses photos qui ne sont pas dans la corbeille, plus celles que son propre traitement y a placées, et ne présélectionne jamais une photo qui est dans la corbeille. Quand la photo que vous conservez est entre-temps passée dans la corbeille (le traitement de l’autre groupe l’y a placée, peut-être dans un autre onglet), le traitement répond « The photo to keep is in the trash. Restore it first, or keep another photo. » (La photo à conserver est dans la corbeille. Restaurez-la d’abord, ou conservez une autre photo.) et ne change rien. Jusqu’à la 1.7.0, traiter le groupe exact puis le groupe visuel pouvait placer toutes les copies d’une photo dans la corbeille. Les scripts reçoivent un `409` avec le code `kept_photo_in_trash`. <Since version="1.8.0" /> Le nombre de photos d’un groupe, dans la liste et dans le groupe lui-même, compte les mêmes photos que celles que le groupe affiche, donc un groupe qui en compte moins de deux n’est plus listé. Après un refus de traitement, le groupe se recharge, et la photo placée dans la corbeille en disparaît. Jusqu’à la 1.7.0, la liste comptait toutes les photos du groupe, y compris celles de la corbeille.

#### Autres actions {#other-actions}

- **« Pas des doublons »** : ignore le groupe si les photos ne sont en réalité pas des doublons. Le statut du groupe passe à **Ignorés** et il est listé avec ses photos sous le filtre **Ignorés**. La détection ne propose plus ces photos ; un groupe qui reçoit une nouvelle photo (une autre copie trouvée plus tard) repasse à **En attente de vérification**. Ignorer un groupe traité sort d’abord de la corbeille les photos que son traitement y avait placées. <Since version="1.7.0" /> Jusqu’à la 1.6.0, ignorer dissociait les photos, si bien qu’un groupe ignoré n’était listé nulle part et que la détection suivante proposait de nouveau les mêmes photos.
- **« Annuler et restaurer les photos »** : uniquement pour les groupes **traités** : annule le traitement, restaure les photos que le traitement avait placées dans la corbeille et remet le groupe sur **En attente de vérification**. Une photo du groupe que vous avez vous-même placée dans la corbeille, avant ou après le traitement, y reste. Les groupes ignorés ne peuvent pas être annulés. <Since version="1.7.0" /> Jusqu’à la 1.6.0, l’annulation restaurait toutes les photos du groupe qui étaient dans la corbeille.
- **Supprimer le groupe** : supprime entièrement l’enregistrement du groupe de doublons.

### Opérations groupées {#batch-operations}

Vous pouvez sélectionner plusieurs groupes de doublons avec les cases à cocher et les supprimer en une fois.

## Conseils {#tips}

- **Commencez par les copies exactes** : ce sont des doublons garantis et vous pouvez les nettoyer sans risque
- **Vérifiez attentivement les doublons visuels** : des photos d’apparence semblable, issues d’une rafale ou prises sous des angles différents, ne sont pas forcément de vrais doublons
- **Utilisez d’abord la sensibilité stricte** : la sensibilité stricte vous donne des correspondances très sûres à vérifier. Une exécution ultérieure peut encore former de nouveaux groupes avec des photos qui n’avaient pas été associées, mais la détection visuelle ignore toute photo déjà présente dans un groupe de doublons visuels : une nouvelle exécution plus souple n’ajoutera donc pas de membres aux groupes déjà créés par l’exécution stricte. Pour réévaluer ces photos, effacez d’abord leurs groupes : activez **Effacer les doublons en attente** quand vous relancez (cela ne supprime que les groupes en attente ; les groupes traités sont conservés et leurs photos restent exclues), ou supprimez les groupes un par un
- Le paramètre **taille de lot** peut être ajusté dans l’API de détection pour les systèmes à mémoire limitée (des lots plus petits utilisent moins de RAM mais prennent plus de temps)
