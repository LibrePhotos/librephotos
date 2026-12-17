---
title: "Connecter un serveur et sauvegarder"
description: "Connectez l’application de bureau à votre serveur LibrePhotos, sauvegardez les dossiers de votre bibliothèque, importez des images une par une et voyez les personnes et les albums dans la visionneuse."
sidebar_position: 4
---

L’application de bureau fonctionne seule. La connecter à votre serveur LibrePhotos ajoute la sauvegarde, la recherche du serveur et ce que le serveur sait d’une image.

## Se connecter {#signing-in}

Ouvrez **LibrePhotos** dans la barre latérale, saisissez l’**Adresse du serveur** (`photos.example.com` ; `https://` est supposé, `http://` pour `localhost` et les adresses de votre réseau domestique), votre **Nom d’utilisateur** et votre **Mot de passe**, puis cliquez sur **Se connecter**. Votre mot de passe est envoyé uniquement à votre serveur. L’application conserve la connexion dans le Gestionnaire d’identifiants Windows (sur un Mac, dans le trousseau de la session ; sous Linux, dans le trousseau de votre bureau), elle reste donc connectée après un redémarrage. **Se déconnecter** l’oublie, voir [Votre compte](#your-account).

<Since version="1.9.0" /> Quand votre serveur a configuré la [connexion unique](../settings/single-sign-on.md#desktop-app), la page affiche un bouton pour chaque fournisseur sous les champs du mot de passe, comme la page de connexion web. Saisissez d’abord l’**Adresse du serveur** ; les boutons apparaissent quand vous quittez le champ et que l’application a trouvé le serveur. Un bouton ouvre le fournisseur dans votre navigateur habituel. Connectez-vous là-bas, et l’onglet du navigateur vous dit de revenir à l’application, qui est alors connectée. **Annuler** arrête l’attente ; au bout de cinq minutes, l’application arrête d’attendre d’elle-même.

<Since version="1.9.0" /> L’application reste connectée pendant que vous l’utilisez : quand il reste moins d’un tiers de la durée de vie de la connexion (7 jours par défaut, réglés par `REFRESH_TOKEN_DAYS` sur le serveur), elle la renouvelle, au plus tard une minute avant que la prochaine requête au serveur en ait besoin. Une application que vous ouvrez au moins tous les deux jours reste connectée ; une application que vous ouvrez moins souvent vous demande de vous reconnecter une fois la connexion expirée. Un changement de mot de passe la déconnecte toujours, comme toutes les autres connexions. Si une copie de la connexion est utilisée après que l’application l’a renouvelée, le serveur met fin à la connexion et l’application vous demande de vous reconnecter. Si le Gestionnaire d’identifiants Windows (sur un Mac, le trousseau de la session ; sous Linux, le trousseau) ne peut pas enregistrer la connexion, par exemple parce qu’aucun trousseau n’est lancé, la page **LibrePhotos** le dit ; l’application reste connectée jusqu’à ce que vous la quittiez et peut vous demander de vous connecter au prochain démarrage.

### Votre compte {#your-account}

<Since version="1.9.0" /> Le bouton rond en haut à droite de la bibliothèque affiche votre photo de LibrePhotos, ou vos initiales. Il ouvre le menu du compte : votre nom, l’utilisateur et le serveur auxquels vous êtes connecté, **Sauvegarde**, **Gérer le compte dans l’application web**, qui ouvre votre profil LibrePhotos dans votre navigateur, et **Se déconnecter**. La page **LibrePhotos** affiche la même chose en haut.

**Se déconnecter** déconnecte l’application du serveur, supprime la connexion du Gestionnaire d’identifiants Windows (sur un Mac, le trousseau de la session ; sous Linux, le trousseau), arrête les importations du compte et oublie les images du serveur que l’application avait conservées. Quand des importations sont en cours, l’application demande d’abord : **Poursuivre l’importation** ou **Interrompre et se déconnecter**. Vos dossiers de bibliothèque et l’état de sauvegarde de vos fichiers restent ; en vous reconnectant, la sauvegarde reprend là où elle s’était arrêtée.

## Sauvegarde {#backup}

**Sauvegarder cette bibliothèque sur** *votre serveur* sur la page **LibrePhotos** importe chaque image et chaque vidéo des dossiers de votre bibliothèque que le serveur n’a pas encore, et les nouvelles à mesure qu’elles arrivent. L’application reconnaît une image à son contenu (une somme de contrôle MD5, la même que celle du serveur) : les images déjà sur le serveur, importées depuis votre téléphone ou analysées depuis un dossier du serveur, ne sont donc pas importées de nouveau.

La page indique combien de fichiers sont sur le serveur, combien sont **Uniquement sur cet ordinateur**, et les importations en cours. <Since version="1.9.0" /> Les fichiers sur lesquels l’application n’a pas interrogé le serveur, parce que la sauvegarde est désactivée, comptent comme **Pas encore vérifiés**, pour que les nombres fassent le total des fichiers de votre bibliothèque ; activer la sauvegarde les vérifie. Le panneau d’infos interroge le serveur une fois sur l’image affichée et montre sa réponse, aussi pendant les importations ; jusqu’à 1.8.0, il pouvait rester sur **Vérification** et interroger le serveur à nouveau toutes les quelques secondes. **Mettre les importations en pause** arrête l’importation (les vérifications continuent), et une importation échouée peut être relancée. Les importations reprennent là où elles s’étaient arrêtées après un redémarrage. Les importations ont lieu pendant que l’application est ouverte.

<Since version="1.8.0" /> **Mettre les importations en pause** arrête aussi le fichier en cours d’importation à ce moment-là, en plein milieu ; **Reprendre les importations** le reprend là où il s’était arrêté. Se connecter à un autre compte arrête les importations du précédent, et une réponse que le serveur du compte précédent envoie en retard ne marque plus un fichier comme sauvegardé pour le nouveau compte.

<Since version="1.8.0" /> L’application envoie chaque fichier par morceaux d’au plus 1 Mo, de sorte que les importations passent par un proxy inverse avec la limite par défaut de nginx (`client_max_body_size 1m`), que le proxy de l’installation Docker de LibrePhotos conserve. Avant, elle envoyait des morceaux de 8 Mo, et un tel proxy refusait tout fichier de plus de 1 Mo. Si le proxy refuse ne serait-ce qu’un morceau comme trop grand (HTTP 413), l’application arrête d’essayer ce fichier et la carte **Sauvegarde** le dit : augmentez la limite du proxy (`client_max_body_size` dans nginx), par exemple à `2m`, puis relancez les fichiers échoués. Une importation que le serveur a abandonnée au bout d’un jour, y compris une dont le dernier morceau était déjà arrivé, repart du début au lieu d’échouer à chaque essai.

<Since version="1.8.0" /> Quand l’application remarque que le serveur a une nouvelle base de données, par exemple parce que vous l’avez réinstallé, elle revérifie d’elle-même auprès du serveur toutes les images qu’elle a sauvegardées et importe celles que le serveur n’a pas. Elle le remarque dans les dix minutes quand elle est ouverte, ou au prochain démarrage.

Pour importer une seule image, y compris une image hors de la bibliothèque, choisissez **Importer vers LibrePhotos** dans le menu **⋮** de la visionneuse ou dans le panneau d’infos.

Les importations doivent être autorisées sur le serveur (**Autoriser les importations** dans les paramètres d’administration), et votre utilisateur a besoin d’un dossier d’analyse.

## Ce que le serveur ajoute à la visionneuse {#what-the-server-adds-to-the-viewer}

Pour une image qui est sur le serveur, le [panneau d’infos](./viewer.md#the-info-panel) affiche aussi :

![Le panneau Infos de la visionneuse de bureau pour une image qui est sur le serveur : sous les mots-clés, la section Albums liste l’album du serveur dans lequel se trouve l’image, avec un bouton Ajouter à l’album](/img/shots/desktop/server-sections.webp)

- **Personnes** : les noms des personnes que le serveur y a reconnues.
- **Albums** : les albums dans lesquels elle se trouve, et **Ajouter à l’album**, qui l’ajoute à l’un de vos albums ou en crée un nouveau.
- **LibrePhotos** : le nom du lieu et les objets que le serveur y a trouvés.

Vos modifications de son favori, de sa note, de sa légende, de ses mots-clés et de sa date de prise de vue sont aussi envoyées au serveur, voir [Les images de votre serveur LibrePhotos](./editing.md#pictures-on-your-librephotos-server).

Sans connexion, ou pour une image que le serveur n’a pas, ces parties sont masquées.

### Photos similaires, piles et plus {#similar-photos-stacks-and-more}

<Since version="1.9.0" /> Pour une image sur le serveur, le panneau d’infos suit davantage l’application web :

- **Personnes** : pointez un nom, et un cadre marque ce visage sur l’image, même quand vous avez zoomé ou tourné l’image.
- **Détails** : le bouton **ⓘ** à côté de la date de prise de vue ouvre **Pourquoi cette date ?**, qui montre chacune de vos règles de date et ce qu’elle a lu dans cette photo. Pour vos propres photos, le type (**Photo**, **Capture d’écran** ou **Document**) est un menu qui permet de le changer ; votre choix reste même quand la bibliothèque est analysée de nouveau. **+1 format** liste les autres fichiers de la même photo, comme le RAW à côté d’un JPEG, et **Doublons** indique quand le serveur a d’autres copies du fichier.
- **Localisation** : le crayon ouvre **Choisir une localisation**. Cherchez un lieu, collez des coordonnées (`48.137, 11.575`, ou `48,137 11,575` avec des virgules décimales), ou cliquez sur la carte, affichée quand **Afficher une carte OpenStreetMap** est activé dans les [Paramètres](./settings.md#maps), puis **Enregistrer**. Le serveur recherche le nom du lieu. <Since version="1.9.0" /> Pour un fichier de cet ordinateur, le crayon modifie la localisation du fichier lui-même, qui est aussi enregistrée sur le serveur : voir [Localisation](./editing.md#location).
- **Pile** : les photos regroupées avec elle, comme une rafale ou une paire RAW + JPEG. Cliquez sur l’une d’elles pour l’ouvrir.
- **Photos similaires** : des photos qui se ressemblent. Cliquez sur l’une d’elles pour les parcourir dans la visionneuse.

Le menu **⋮** propose plus pour une image sur le serveur :

- **Télécharger** (photos qui sont uniquement sur le serveur) : enregistre le fichier d’origine à l’endroit que vous choisissez. Se connecter à un autre compte pendant le téléchargement l’arrête, et le fichier que vous avez choisi reste tel qu’il était.
- **Lien de partage** : crée un lien qui ouvre la photo sans connexion, avec **Copier le lien**, une expiration (7, 30 ou 90 jours, ou jamais), **Remplacer le lien** et **Révoquer**. Un lien vers un serveur de cet ordinateur ou de votre réseau domestique ne fonctionne que là, et la boîte de dialogue le dit.
- **Trouver des photos similaires** : ouvre les photos qui ressemblent à celle-ci.
- **Masquer la photo** et **Archiver la photo** (photos qui sont uniquement sur le serveur ; pour un fichier de cet ordinateur, utilisez [Masquer et Archiver de la bibliothèque](./library.md#hidden-archived-trash), qui modifient aussi le serveur), et **Afficher la photo** et **Désarchiver la photo** pour la reprendre. Une photo masquée n’est affichée que quand vous choisissez de voir les photos masquées dans LibrePhotos ; une photo archivée n’est plus dans votre chronologie ni dans les Souvenirs, mais reste dans les albums et la recherche.

**Lien de partage**, **Trouver des photos similaires**, masquer, archiver, le type, la localisation et **Pourquoi cette date ?** ne sont proposés que pour vos propres photos ; les photos que quelqu’un partage avec vous affichent le reste.

## Photos uniquement sur le serveur {#photos-only-on-the-server}

<Since version="1.9.0" /> Un résultat de recherche sous **Uniquement sur LibrePhotos** s’ouvre dans la visionneuse. Les touches fléchées et la bande de miniatures parcourent tous les résultats, ceux de cet ordinateur d’abord ; le zoom, le diaporama et le plein écran fonctionnent comme pour un fichier. Un zoom au-delà de la taille de l’écran charge l’original depuis le serveur quand la visionneuse peut l’afficher comme LibrePhotos le fait (JPEG, PNG, WebP, AVIF et GIF) ; les photos RAW, HEIC, TIFF et JPEG XL, et les photos que vous avez tournées dans LibrePhotos, restent à la grande prévisualisation du serveur, comme dans le navigateur. Une vidéo est lue depuis le serveur. Pendant que LibrePhotos convertit une vidéo qu’il ne peut pas lire telle quelle, la visionneuse le dit avec **Réessayer** ; le serveur continue la conversion, et une fois terminée, la vidéo se lit et on peut s’y déplacer.

Le panneau d’infos montre ce que LibrePhotos montre : la légende, les personnes, la note, la date de prise de vue, le nom et la taille du fichier, l’appareil photo, le lieu sur une carte, vos étiquettes, les objets trouvés par LibrePhotos, les albums, et **Sur** *votre serveur*. Pour vos propres photos, la légende, la note, le favori (**F**), la date de prise de vue et les étiquettes peuvent être modifiés, et **Ajouter à l’album** fonctionne ; la modification va directement au serveur, et une modification que le serveur refuse est annulée avec un message. Les photos que quelqu’un partage avec vous, et les photos d’un compte dont vous vous êtes déconnecté depuis, s’affichent sans modification.

**Placer dans la corbeille** place l’une de vos photos dans la corbeille du serveur, après la même question que pour un fichier, sauf si vous l’avez désactivée ; **Annuler** dans le message la ramène. Ce n’est pas proposé pour les photos que quelqu’un partage avec vous ou qui sont déjà dans la corbeille. Tourner, **Copier** et **Afficher dans le dossier** ont besoin d’un fichier sur cet ordinateur et ne sont pas proposés.
