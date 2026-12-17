---
title: "Importation"
description: "Comment importer des photos dans LibrePhotos"
sidebar_position: 13
---

Sur un téléphone ou une tablette, touchez l’icône d’importation en haut à droite et choisissez vos photos et vidéos. Vous pouvez sélectionner plusieurs fichiers.

Sur un ordinateur, glissez des photos et vidéos sur n’importe quelle page de l’application. <Since version="1.4.0" /> Jusqu’à la 1.3.0, seul le bouton d’importation acceptait les fichiers déposés. Pendant que vous glissez, toute la fenêtre montre où iront les fichiers : *Déposez des photos et vidéos pour les importer*, ou *Ajouter à l’importation en cours* quand une importation est déjà en cours, auquel cas les nouveaux fichiers rejoignent la fin de la file d’attente. Sur la page de profil, déposer une image sur votre avatar définit toujours votre avatar à la place.

<Screenshot id="upload-drop" />

### Sauvegarder votre téléphone {#backing-up-your-phone}

<Since version="1.9.0" /> Sur un ordinateur, cliquez sur l’icône de téléphone (**Téléphone et famille**) en haut à droite. La page affiche un code à scanner avec votre téléphone, l’application qui sauvegarde toute seule un téléphone Android, et ce qu’il faut faire sur un iPhone. Voir [Téléphone et autres appareils](./other-devices.md#back-up-your-phone). Jusqu’à la 1.8.0, l’icône d’importation s’y trouvait aussi sur un ordinateur.

### Importer dans un album {#uploading-into-an-album}

<Since version="1.4.0" /> Vous pouvez importer directement dans l’un de vos propres albums : les nouvelles photos arrivent ainsi dans l’album sans qu’il faille les y ajouter ensuite :

- Sur la page de l’album, ouvrez le menu **⋮** à droite de son en-tête et choisissez **Importer dans cet album…**, puis choisissez les fichiers.
- Ou glissez des fichiers sur la page de l’album. La superposition indique alors *Déposez pour ajouter à* et le nom de l’album.
- Un album vide affiche une zone de dépôt avec un bouton **Importer des photos**. Utilisez **Nouvel album** sous **Mes albums** pour créer un album vide dans lequel importer (voir [Albums](./albums.md#creating-user-albums)).

Les fichiers vont dans votre dossier d’importation et dans votre bibliothèque comme d’habitude, et sont ajoutés à l’album dès que chacun est importé. La carte d’importation nomme l’album (*Ajout à Porto 2025*) et, une fois terminée, indique combien de fichiers ont été ajoutés, avec un lien **Ouvrir l’album**. Un fichier déjà présent dans votre bibliothèque n’est pas importé de nouveau mais est ajouté à l’album ; sa ligne indique *Déjà dans votre bibliothèque : ajouté à l’album*.

Un album verrouillé n’accepte aucune importation : son entrée de menu explique pourquoi, et les fichiers déposés sur sa page vont uniquement dans votre bibliothèque. Si un album est verrouillé ou supprimé pendant son importation, les fichiers restants vont uniquement dans votre bibliothèque et leurs lignes l’indiquent. Seuls vos propres albums acceptent des importations, pas les albums que d’autres partagent avec vous.

### Quels types de fichiers sont pris en charge ? {#what-kinds-of-files-are-supported}

Nous acceptons tous les fichiers dont le type MIME est image ou vidéo, ainsi que les fichiers HEIC, HEIF, JPEG XL, AVIF et RAW d’appareils photo (`.arw`, `.cr3`, `.dng`, `.nef`, ...), que certains navigateurs transmettent sans type MIME. Si vous glissez d’autres fichiers avec (un PDF, par exemple), la superposition indique *Seules les photos et vidéos peuvent être importées*, et seules les photos et vidéos sont importées.

### Suivre, annuler et quitter une importation {#following-cancelling-and-leaving-an-upload}

Pendant l’importation des fichiers, une carte dans le coin inférieur droit les liste avec leur état. Les fichiers sont importés un par un, et la carte reste affichée pendant que vous parcourez d’autres pages.

<Since version="1.4.0" />

- **Annuler** dans la carte arrête l’importation. Le fichier en cours d’envoi s’arrête après son fragment de 1 Mo en cours, et chaque fichier qui n’avait pas encore été importé est marqué *Annulé*. Les fichiers déjà terminés restent dans votre bibliothèque. **Réessayer** dans la carte importe de nouveau les fichiers annulés et en échec, tant que l’onglet est ouvert.
- Fermer ou recharger l’onglet pendant une importation demande d’abord confirmation, avec la boîte de dialogue *Quitter le site ?* propre à votre navigateur. Passer à une autre page dans LibrePhotos n’arrête pas l’importation.
- Se déconnecter pendant une importation demande aussi confirmation d’abord : **Interrompre et se déconnecter** annule l’importation, **Poursuivre l’importation** la laisse continuer.
- <Since version="1.8.0" /> Les deux restent vrais après l’ouverture d’une page extérieure à l’application, comme vos photos publiques, pendant l’importation : l’importation continue, la carte la réaffiche à votre retour, et fermer l’onglet ou se déconnecter demande toujours confirmation d’abord. Jusqu’à la 1.7.0, la carte avait disparu après une telle page et rien ne demandait confirmation.
- <Since version="1.8.0" /> Se déconnecter, ou une session qui expire, annule l’importation et efface la carte, même si vous restez sur la page. La personne qui se connecte ensuite dans cet onglet commence avec une carte vide.
- <Since version="1.8.0" /> Se connecter en tant qu’une autre personne, ou se déconnecter, dans un autre onglet du même navigateur arrête les importations de cet onglet : chaque onglet LibrePhotos ouvert efface sa carte et se recharge, en affichant la page de connexion ou le compte actuellement connecté. Le texte saisi dans un formulaire de ces onglets et non enregistré est perdu. Les fichiers qui n’avaient pas encore été envoyés ne sont pas importés vers l’autre compte. Jusqu’à la 1.7.0, l’onglet continuait d’importer, et les fichiers atterrissaient dans le compte connecté en dernier. Se reconnecter avec le même utilisateur, ou changer votre mot de passe, laisse l’importation continuer et ne recharge rien.
- Une importation annulée ou abandonnée laisse un fichier partiel sur le serveur. Un nettoyage quotidien sur le serveur le supprime quand il n’a reçu aucune nouvelle donnée depuis un jour. `python manage.py delete_expired_uploads` fait la même chose à la main. <Since version="1.7.0" /> Jusqu’à la 1.6.0, le jour se comptait à partir du début de l’importation, si bien qu’une importation très longue pouvait être supprimée alors qu’elle était encore en cours.
- <Since version="1.8.0" /> Un serveur arrêté pendant qu’il enregistre une importation peut laisser un fichier caché `.upload-*.part`, ou un fichier vide portant le nom de la photo, dans le dossier d’importation. Un nettoyage horaire sur le serveur les supprime quand ils ont six heures, et jamais pendant qu’une importation dans ce dossier est encore en cours d’enregistrement.

### Après l’importation : le traitement sur le serveur {#after-the-upload-processing-on-the-server}

<Since version="1.5.0" /> Envoyer les fichiers n’est que la première moitié : le serveur crée ensuite leurs miniatures, lit leurs dates et recherche des objets, des lieux et des visages. La carte suit aussi cette étape, et ne dit donc plus *Importation terminée* avant que vos photos soient dans la chronologie :

- **Traitement de vos importations** avec *12/40 prêts* : la barre devient bicolore, verte pour les photos prêtes et bleue pour celles importées et encore en cours de traitement. La ligne de chaque fichier passe de *Importation* à *Traitement* puis à *Prêt*, et une ligne prête affiche la miniature de la photo. Le compte inclut les importations de l’application mobile faites en même temps, puisque le serveur les importe ensemble. La chronologie se remplit à mesure que les photos sont prêtes ; vous n’avez pas besoin de recharger.
- **Mise à jour de la recherche et des visages** : chaque photo est dans la chronologie, et le serveur les rend maintenant consultables par leur contenu et regroupe leurs visages.
- **38 photos prêtes**, avec le nombre de fichiers importés et le nombre de ceux qui étaient déjà dans votre bibliothèque.

Un fichier que le serveur n’a pas pu lire (un format RAW non pris en charge, un fichier endommagé) indique *Non importé* sur sa propre ligne, avec la raison et un lien vers **Mes tâches**. Une photo qui est dans votre bibliothèque mais pour laquelle l’une des étapes suivantes a échoué (la recherche de visages, par exemple) est *Prêt* avec une note qui nomme l’étape. Si le serveur ne progresse pas pendant deux minutes, par exemple parce qu’une analyse est en cours, la carte l’indique ; vos fichiers sont en sécurité et sont traités dès que le serveur s’en occupe.

Vous pouvez fermer la carte pendant que le serveur travaille. Tant que des importations sont en cours de traitement, depuis ce navigateur ou depuis l’application mobile, l’anneau autour de votre avatar l’indique et le menu du compte comporte une section **Importation de vos envois en cours** avec le même compte. Elle s’exécute en parallèle d’autres tâches : **Analyser** reste donc disponible, et elle ne peut pas être annulée. Une chronologie vide affiche *Importation de vos envois en cours* au lieu de vous demander de lancer une analyse. Jusqu’à la 1.4.0, la carte disait *Importation terminée* dès que les fichiers étaient envoyés, et la chronologie était actualisée avant que les photos aient des miniatures.

### Comment ça marche ? {#how-does-it-work}

Le processus d’importation fonctionne ainsi :

- Vérifier si le fichier est sur le serveur en comparant le hachage `md5 + user_id`
- S’il y est, ne pas l’importer (lors d’une importation dans un album, la photo que vous avez déjà est ajoutée à l’album à la place)
- S’il n’y est pas, l’importer
- Nous importons les fichiers par fragments de 1 Mo
- Quand chaque fichier est entièrement importé, le backend enregistre cette photo, la compte dans votre tâche **Importer les envois** et met son traitement en file d’attente (métadonnées et miniatures, puis ajout à l’album dans lequel elle a été importée, légende, géolocalisation, dates d’album, extraction des visages). Aucune analyse de dossier n’est déclenchée.
- <Since version="1.5.0" /> Quand le dernier fichier est envoyé, l’application web indique au serveur que l’importation est terminée (`POST /api/upload/seal/`), et suit l’importation avec `GET /api/upload/status/` (voir [l’API d’importation](../development/contribution/backend/upload.md)).
- Une importation dans un album envoie l’identifiant de l’album avec la dernière requête (`album_id` sur `/api/upload/complete/`). Le serveur vérifie que l’album est le vôtre et n’est pas verrouillé avant d’enregistrer le fichier ; sinon il répond 400 avec le code `album_not_found` ou `album_locked`, et l’application web termine la même importation sans l’album.

### Où les fichiers sont-ils enregistrés ? {#where-are-the-files-saved}

Le comportement de l’importation dépend de la présence d’un dossier d’analyse configuré pour l’utilisateur :

#### Quand le dossier d’analyse est correctement configuré : {#when-scan-directory-is-properly-configured}
- Les fichiers sont enregistrés dans : `{scan_directory}/uploads/web/{filename}`, y compris quand l’application mobile les sauvegarde
- C’est le comportement normal et attendu
- Les fichiers sont stockés dans le dossier hôte monté et sont persistants
- Un administrateur peut diriger les importations d’un utilisateur vers un autre dossier avec le champ **Dossier d’importation** de la boîte de dialogue de modification de l’utilisateur (voir [Gérer les utilisateurs](./managing-users.md#upload-folder)). Les fichiers vont alors dans `{upload folder}/web/{filename}` à la place.

#### Quand le dossier d’analyse n’est PAS configuré : {#when-scan-directory-is-not-configured}
Les importations sont bloquées et rien n’est écrit sur le disque.

- Si votre compte n’a pas de dossier d’analyse défini, l’icône d’importation de votre téléphone est désactivée, et **Sauvegarder votre téléphone** affiche *« Dossier d’analyse non configuré – contactez l’administrateur »*. Les fichiers glissés sur l’application ne sont pas importés ; la superposition indique *L’importation n’est pas encore configurée*.
- Si un dossier d’analyse est défini mais que le chemin n’existe pas sur le serveur, l’icône d’importation reste active, mais l’importation est rejetée quand le dernier fragment est soumis.
- Dans les deux cas, l’API répond par un HTTP 400 et dit quoi faire. Aucun fichier n’est enregistré. Quand le dossier se trouve sur un disque qui n’est pas connecté, le message est *« Le disque contenant vos photos n’est pas connecté. Branchez-le et réessayez. »* <Since version="1.8.0" />

### Prérequis pour l’importation {#prerequisites-for-upload}

Pour utiliser correctement la fonction d’importation, vous **devez** avoir :

1. **Fonction d’importation activée** : <Since version="1.9.0" /> Elle est activée dans une nouvelle installation. Un administrateur peut désactiver et réactiver **Autoriser les importations** dans la zone d’administration. Les utilisateurs de Docker Compose peuvent démarrer avec les importations désactivées en ajoutant `allowUpload=false` à leur `.env` avant le premier démarrage. Compose le transmet au backend sous le nom `ALLOW_UPLOAD` (notez que la variable dans `.env` est `allowUpload`, pas `ALLOW_UPLOAD`)
2. **Dossier d’analyse configuré** : chaque utilisateur doit avoir un dossier d’analyse défini par un administrateur

### Comment configurer le dossier d’analyse {#how-to-configure-scan-directory}

1. **Administrateurs uniquement** : seuls les administrateurs peuvent définir les dossiers d’analyse des utilisateurs
2. **Accéder au panneau d’administration** : cliquez sur votre avatar (en haut à droite) → **Administration**
3. **Choisir le dossier** : ouvrez l’utilisateur sous Utilisateurs et choisissez son **Dossier de photos**
4. **Vérifier le chemin** : le dossier doit exister et être accessible au conteneur

### Activer / désactiver la fonction d’importation {#activate--deactivate-the-upload-feature}

<Screenshot id="admin-site-settings" />

Vous pouvez l’activer ou la désactiver en allant, en tant qu’administrateur, dans la zone d’administration et en cliquant sur l’interrupteur **Autoriser les importations**. Cet interrupteur est le réglage de référence. La variable d’environnement `ALLOW_UPLOAD` (définie via `allowUpload` dans votre `.env` pour le déploiement Docker Compose) ne fournit que la valeur par défaut initiale : une fois qu’une valeur a été enregistrée dans la base de données (en basculant l’interrupteur, ou par l’assistant de première configuration), le réglage enregistré l’emporte et la variable d’environnement est ignorée.

### Analyser les photos importées {#scanning-uploaded-photos}

Après l’importation, vous pouvez analyser les photos importées de deux façons :

1. **Analyse automatique** : le processus d’importation déclenche automatiquement le traitement de la photo importée
2. **Analyse manuelle** : vous pouvez analyser manuellement toutes les photos importées en allant sur la page Bibliothèque et en cliquant sur le bouton d’analyse. Cette analyse couvre votre dossier d’analyse : elle n’atteint donc pas un dossier d’importation qu’un administrateur a placé en dehors.

### Dépannage {#troubleshooting}

#### L’icône d’importation est grisée {#upload-button-is-greyed-out}
**Cause** : votre compte n’a pas de dossier d’analyse configuré.
**Solution** : demandez à un administrateur de définir votre dossier d’analyse (voir [Comment configurer le dossier d’analyse](#how-to-configure-scan-directory)).

#### L’importation échoue avec « Scan directory does not exist » {#upload-fails-with-scan-directory-does-not-exist}
**Cause** : le chemin du dossier d’analyse configuré n’est pas présent dans le conteneur backend.
**Solution** : vérifiez que le chemin correspond au montage `${scanDirectory}:/data` de votre fichier compose, et que le dossier existe sur l’hôte.

#### Les fichiers importés disparaissent après le redémarrage du conteneur {#uploaded-files-disappear-after-container-restart}
**Cause** : la racine des données n’est pas adossée à un dossier de l’hôte. Un dossier d’analyse doit se trouver dans la racine des données du backend (`/data` par défaut) : tout ce qui est en dehors est rejeté avec *« Scan directory must be inside the data root. »* L’importation elle-même réussit donc, mais si `/data` n’est pas monté depuis l’hôte, tout ce qui y est écrit ne vit que dans le système de fichiers du conteneur et est perdu quand le conteneur est recréé.
**Solution** : assurez-vous que votre fichier compose monte un dossier de l’hôte sur `/data` (la ligne `${scanDirectory}:/data` du service `backend`) et que `scanDirectory` dans votre `.env` pointe vers un chemin réel et persistant de l’hôte.

#### L’importation échoue avec des erreurs de permissions {#upload-fails-with-permission-errors}
**Cause** : le conteneur n’a pas les droits d’écriture sur le dossier d’analyse.
**Solution** : vérifiez les permissions du dossier et assurez-vous que le conteneur peut écrire dans le dossier monté.

#### L’icône d’importation ou l’icône de téléphone n’est pas visible {#upload-button-not-visible}
**Cause** : la fonction d’importation est désactivée. Sur un ordinateur, les administrateurs voient toujours l’icône de téléphone, et sa page indique *Les importations sont désactivées.*
**Solution** : activez **Autoriser les importations** dans la zone d’administration. Notez que la variable d’environnement `allowUpload` ne fournit que la valeur *par défaut* : une fois le réglage enregistré depuis la zone d’administration (ou, jusqu’à la 1.7.0, la première configuration), la valeur se trouve dans la base de données et modifier la variable d’environnement n’a aucun effet.
