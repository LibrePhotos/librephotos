---
title: "Interrupteurs de fonctionnalités"
description: "Les interrupteurs de fonctionnalités de LibrePhotos"
sidebar_position: 20
---

## Les interrupteurs de fonctionnalités de LibrePhotos {#librephotos-feature-toggles}

Dans certains cas, vous voudrez activer ou désactiver certaines fonctionnalités de LibrePhotos pour économiser des ressources matérielles ou profiter de fonctions plus avancées. Le tableau suivant vous indique comment faire.

Les interrupteurs de fonctionnalités sont des variables d’environnement que vous devez configurer avant de démarrer le backend.

<table>
  <tr>
    <th>Fonctionnalité</th>
    <th>Description</th>
    <th>État</th>
    <th>Variable d’environnement</th>
  </tr>
  <tr>
    <td>Médias intégrés</td>
    <td>
      Extraire les médias intégrés des « live photos »
    </td>
    <td>🟢</td>
    <td>
      FEATURE_PROCESS_EMBEDDED_MEDIA=true
    </td>
  </tr>
  <tr>
    <td>Vidéo</td>
    <td>
      Importer les fichiers vidéo pendant une analyse
    </td>
    <td>🟢</td>
    <td>
      FEATURE_VIDEO=true
    </td>
  </tr>
  <tr>
    <td>Aperçus vidéo animés</td>
    <td>
      <Since version="1.4.0" /> Lire un court clip muet de chaque vidéo dans la grille de photos
    </td>
    <td>🟢</td>
    <td>
      FEATURE_VIDEO_PREVIEWS=true
    </td>
  </tr>
  <tr>
    <td>Détection des visages</td>
    <td>
      Trouver les visages dans vos photos
    </td>
    <td>🟢</td>
    <td>
      FEATURE_FACE_DETECTION=true
    </td>
  </tr>
  <tr>
    <td>Visages dans les vidéos</td>
    <td>
      <Since version="1.5.0" /> Trouver les visages dans quelques images de chaque vidéo, et pas seulement dans la première
    </td>
    <td>🟢</td>
    <td>
      FEATURE_FACE_DETECTION_IN_VIDEOS=true
    </td>
  </tr>
  <tr>
    <td>Animaux et plantes (pack nature)</td>
    <td>
      <Since version="1.9.0" /> Télécharger un second modèle d’image qui distingue les animaux et les plantes pour les tags intelligents ; désactivé tant qu’un administrateur ne l’ajoute pas
    </td>
    <td>🟢</td>
    <td>
      FEATURE_NATURE_PACK=true
    </td>
  </tr>
  <tr>
    <td>Regroupement des visages</td>
    <td>
      Rassembler les visages trouvés en personnes que vous pouvez nommer
    </td>
    <td>🟢</td>
    <td>
      FEATURE_FACE_CLUSTER=true
    </td>
  </tr>
  <tr>
    <td>Légendes d’images</td>
    <td>
      Décrire les photos avec une légende générée automatiquement
    </td>
    <td>🟢</td>
    <td>
      FEATURE_IMAGE_CAPTIONING=true
    </td>
  </tr>
  <tr>
    <td>Géocodage inverse</td>
    <td>
      Transformer les coordonnées GPS en noms de lieux
    </td>
    <td>🟢</td>
    <td>
      FEATURE_REVERSE_GEOCODING=true
    </td>
  </tr>
  <tr>
    <td>Objets (classification de scènes)</td>
    <td>
      Détecter ce qui se trouve dans les photos (plage, cuisine, coucher de soleil, ...) pour les albums d’objets
    </td>
    <td>🟢</td>
    <td>
      FEATURE_SCENE_CLASSIFICATION=true
    </td>
  </tr>
</table>

Toutes ces fonctionnalités sont activées par défaut. Consultez [Variables d’environnement](../installation/environment-variables.md) pour savoir ce que la désactivation de chacune arrête réellement, et pour les clés `.env` correspondantes de la configuration Compose fournie.

Désactiver la détection des visages, les légendes d’images ou les objets empêche aussi le service d’apprentissage automatique correspondant de démarrer : son modèle n’est jamais chargé et n’est jamais relancé par le chien de garde. C’est de là que vient la mémoire réellement économisée par ces interrupteurs. (Depuis la version 1.2.0 ; dans la 1.1.0, les interrupteurs arrêtent le traitement, mais les services démarrent quand même.)

<Since version="1.4.0" /> Désactiver la détection des visages ou les légendes d’images évite aussi le téléchargement de leurs modèles : la tâche **Télécharger les modèles** ne récupère plus le modèle de reconnaissance des visages ni celui des légendes, et rien après une analyse ne les attend. Cela économise de l’espace disque, et un serveur hors ligne n’échoue plus à télécharger un modèle qu’il n’utilise jamais. Réactiver la fonctionnalité télécharge alors le modèle : enregistrer les paramètres du site lance le téléchargement, de même que l’analyse suivante. <Since version="1.9.0" /> Le modèle de légendes attend que quelqu’un demande une légende. Les modèles déjà téléchargés restent sur le disque ; supprimez à la main leur dossier sous `data_models/` si vous voulez récupérer l’espace (voir [Utilisation hors ligne](./offline-setup.md#step-2-place-the-models-in-the-correct-location) pour l’emplacement de chacun).

### Les interrupteurs des paramètres du site {#site-settings-switches}

<Since version="1.4.0" /> Chaque fonctionnalité du tableau, sauf **Médias intégrés**, a aussi un interrupteur dans la carte **Fonctionnalités**, sous **Menu du compte > Administration > Paramètres du site**, qu’un administrateur peut actionner sans rien redémarrer. Les deux niveaux se combinent ainsi :

- Une variable d’environnement définie sur `false` est une désactivation ferme. La fonctionnalité reste désactivée quels que soient les paramètres du site, et son interrupteur dans la carte Fonctionnalités est grisé, avec un badge **Verrouillée** et le nom de la variable. Pour activer la fonctionnalité, changez la variable dans votre fichier Compose ou `.env` et redémarrez.
- Tant que la variable d’environnement autorise une fonctionnalité (c’est le cas par défaut), c’est son interrupteur qui décide. Tous sont activés au départ, sauf <Since version="1.9.0" /> **Animaux et plantes**, qu’un administrateur ajoute.

| Fonctionnalité | Nom dans la carte Fonctionnalités | Paramètre du site |
| --- | --- | --- |
| Vidéo | Vidéos | `VIDEO_ENABLED` |
| Aperçus vidéo animés | Aperçus animés, sous Vidéos | `VIDEO_PREVIEWS_ENABLED` |
| Détection des visages | Détection des visages | `FACE_DETECTION_ENABLED` |
| Visages dans les vidéos | Visages dans les vidéos, sous Détection des visages | `FACE_DETECTION_IN_VIDEOS_ENABLED` |
| Regroupement des visages | Regrouper les visages similaires | `FACE_CLUSTER_ENABLED` |
| Légendes d’images | Légendes d’images | `IMAGE_CAPTIONING_ENABLED` |
| Géocodage inverse | Noms de lieux | `REVERSE_GEOCODING_ENABLED` |
| Objets (classification de scènes) | Objets | `SCENE_CLASSIFICATION_ENABLED` |
| Animaux et plantes (pack nature) | Animaux et plantes | `NATURE_PACK_ENABLED` |

Un interrupteur s’enregistre dès que vous l’actionnez, comme les autres paramètres du site. Un changement s’applique au fichier, à la photo ou à la tâche suivante. Les travailleurs en arrière-plan mettent jusqu’à une minute à le voir, tout comme le chien de garde qui démarre et arrête les services de reconnaissance des visages et de légendes. Désactiver une fonctionnalité ne supprime pas les visages, les légendes, les objets ou les noms de lieux qu’elle a déjà produits.

### Animaux et plantes (pack nature) {#nature-pack}

<Since version="1.9.0" /> Les [tags intelligents](./tags.md#smart-tags) apprennent à partir du même modèle d’image que la recherche, qui connaît bien « un oiseau » mais confond un faucon et une buse. Le pack nature ajoute un second modèle, BioCLIP-2, entraîné sur l’arbre du vivant, qui distingue les espèces. Il est désactivé tant qu’un administrateur ne l’ajoute pas, car il télécharge environ 300 Mo et demande un peu de temps à chaque analyse.

Dans la carte **Fonctionnalités**, la ligne **Animaux et plantes** affiche un bouton de téléchargement avec la taille. Un clic télécharge le modèle ; la ligne suit alors le téléchargement et indique **Installé**. Ensuite, LibrePhotos examine les photos qu’il avait déjà étiquetées comme animal ou plante (une étiquette d’**Objets** telle que oiseau, chien, fleur ou arbre), soit environ 1 photo sur 20 dans une bibliothèque familiale, et fait de même pour les nouvelles photos après chaque analyse. La tâche s’appelle **Examiner les photos d’animaux et de plantes** et demande environ 0,8 seconde de temps de processeur par photo : 10 000 photos dont 500 d’animaux et de plantes prennent donc environ 7 minutes. Pendant qu’il s’exécute, le modèle occupe environ 750 Mo de mémoire ; il se décharge après deux minutes d’inactivité.

Un tag intelligent utilise le modèle de la nature seul dès qu’au moins 8 de ses photos sur 10 ont été examinées ; tout autre tag reste sur le modèle de recherche. Il n’y a rien à choisir.

Le menu **⋯** de la ligne propose **Désactiver** et **Supprimer**. **Désactiver** cesse d’examiner les nouvelles photos et conserve le modèle et ce qu’il a trouvé : un tag qui l’utilise continue de fonctionner et le réactiver ne demande aucun téléchargement. **Supprimer** efface le modèle et ce qu’il a trouvé ; les tags qui l’utilisaient réapprennent à partir du modèle de recherche. Les photos qu’un tag a ajoutées de lui-même peuvent alors être retirées si le modèle de recherche ne les retient pas.

Les poids du modèle sont sous licence MIT ; certaines des photos qui ont servi à son entraînement ne peuvent être utilisées qu’à des fins non commerciales. `FEATURE_NATURE_PACK=false` garde la ligne verrouillée et désactivée pour tout le déploiement.

### Aperçus vidéo animés {#animated-video-previews}

<Since version="1.4.0" /> Par défaut, la grille de photos lit un court clip muet de chaque vidéo quand vous la pointez, et une analyse encode deux clips de ce type par vidéo (de 500 et 250 px de haut, d’une durée de `VIDEO_PREVIEW_SECONDS`). Sur une grande bibliothèque de vidéos en haute résolution, cet encodage représente l’essentiel du temps d’analyse et de l’espace de miniatures que prennent les vidéos. Désactivez **Aperçus animés**, l’interrupteur sous **Vidéos** dans la carte Fonctionnalités, et une analyse crée à la place deux images fixes WebP de la première image de chaque vidéo, à partir de la grande miniature qu’elle crée de toute façon : aucun lancement de ffmpeg, et quelques dizaines de kilo-octets par vidéo là où les clips en prennent souvent des centaines. La grille affiche alors l’image fixe avec l’icône de lecture et la durée dans son coin, si bien qu’une vidéo ressemble toujours à une vidéo, et l’ouvrir lit toute la vidéo comme avant. L’interrupteur est grisé tant que **Vidéos** est désactivé.

Les vidéos qui ont déjà un aperçu animé le gardent : désactiver l’interrupteur ne change rien sur le disque. **Réanalyser** (dans la liste déroulante à côté de **Analyser**) donne à chaque vidéo le type d’aperçu que demande l’interrupteur : une nouvelle analyse après l’avoir désactivé supprime donc les clips et libère leur espace, et une nouvelle analyse après l’avoir réactivé encode de nouveau les clips.

<Since version="1.5.0" /> Jusqu’à la version 1.4.0, chaque vidéo visible chargeait son clip, et les images fixes n’étaient créées qu’avec l’interrupteur désactivé.

Avec l’interrupteur activé, une analyse crée aussi les deux images fixes WebP, et la grille affiche l’image fixe d’une vidéo avec sa durée jusqu’à ce que vous posiez le pointeur dessus (ou l’atteigniez au clavier) : alors seulement son clip se charge et se lit, et il s’arrête quand vous passez à autre chose. Une page pleine de vidéos charge ainsi de petites images au lieu d’un lecteur vidéo pour chacune. Les téléphones et les tablettes affichent l’image fixe, puisqu’il n’y a pas de pointeur à poser, et avec la réduction des animations activée sur votre appareil, la grille ne lit jamais les clips. Les vidéos ajoutées avant la version 1.5.0 obtiennent leurs images fixes grâce à la tâche [Créer les affiches vidéo](./job-system.md#make-video-posters), qui s’exécute toute seule après la mise à jour ; d’ici là, elles lisent leur clip comme avant.

<Since version="1.7.0" /> Un clip que ffmpeg ne peut pas encoder en cinq minutes, comme une longue vidéo au ralenti sur un serveur lent, ne fait plus échouer les miniatures de la vidéo : la vidéo garde son image fixe dans la grille, le journal indique qu’elle n’a pas obtenu d’aperçu animé, et l’analyse continue. Une **Réanalyse** retente le clip.

La détection des visages, les légendes d’images et les objets reposent sur un modèle d’apprentissage automatique. Sous chacun de ces interrupteurs, une ligne indique si son modèle est prêt. Quand un modèle manque, enregistrer un interrupteur lance la tâche **Télécharger les modèles**, et la ligne en montre l’avancement avec un lien vers la tâche. Si le téléchargement échoue, la ligne l’indique et propose **Réessayer**.

:::note Médias intégrés
L’interrupteur **Médias intégrés** n’est vérifié qu’à la première importation d’un fichier. L’activer sur une bibliothèque déjà analysée n’extrait rien pour les photos qui s’y trouvent déjà, pas même avec **Réanalyser toutes les photos**, qui saute l’extraction des fichiers déjà importés. Seuls les fichiers ajoutés ensuite sont concernés. Le désactiver ne supprime jamais les clips déjà extraits ; ils restent sur le disque sous `protected_media/embedded_media/`.
:::

#### Légende {#legend}

<table>
  <tr>
    <td>🟢</td>
    <td>Implémenté</td>
  </tr>
  <tr>
    <td>🔴</td>
    <td>Prévu, pas implémenté</td>
  </tr>
  <tr>
    <td>🟡</td>
    <td>En cours</td>
  </tr>
  <tr>
    <td>⚪</td>
    <td>Pas prévu</td>
  </tr>
</table>

## Les interrupteurs des paramètres du site {#switches-in-site-settings}

En plus de la carte Fonctionnalités [ci-dessus](#site-settings-switches), certaines fonctionnalités se règlent par un choix de modèle dans l’application, sous **Menu du compte > Administration > Paramètres du site**. Un changement s’y applique sans redémarrage.

- **Modèle de légendes** : **Aucun** désactive les légendes automatiques. <Since version="1.4.0" /> Il garde aussi le service de légendes arrêté et empêche le téléchargement du modèle de légendes. Voir [Légendes d’images](./image-captioning.md). La variable `FEATURE_IMAGE_CAPTIONING` ci-dessus les désactive plutôt pour tout le déploiement.
- **Modèle de reconnaissance de texte (OCR)** : **Aucun** désactive la reconnaissance de texte et garde son service arrêté. <Since version="1.9.0" /> `PP-OCRv6 Small` est la valeur par défaut ; jusqu’à la version 1.8.0, c’était **Aucun**. Le texte déjà lu reste consultable par la recherche. Voir [Reconnaissance de texte (OCR)](./text-recognition.md#turning-it-off).
- **Fonds de carte** : **Aucun (masquer la carte)** masque les cartes, si bien que les fonds de carte ne sont jamais chargés depuis un serveur extérieur. Voir [Paramètres du site](./settings/admin-area.md#site-settings).

La connexion unique n’est pas un interrupteur de fonctionnalité : elle s’active dans le groupe **Connexion unique (SSO)** de la même carte Paramètres du site, une fois un fournisseur d’identité configuré. Voir [Connexion unique](./settings/single-sign-on.md).

## Fonctionner avec un minimum d’apprentissage automatique {#minimal-machine-learning}

<Since version="1.4.0" /> Sur un petit serveur, ou un serveur sans accès à Internet, vous pouvez désactiver l’apprentissage automatique dont vous n’avez pas besoin. Définissez ces valeurs dans votre `.env` (ou dans les interrupteurs des paramètres du site ci-dessus) :

- `FEATURE_FACE_DETECTION=false` : pas de détection des visages, pas de service de reconnaissance des visages, pas de téléchargement du modèle de reconnaissance des visages.
- `FEATURE_IMAGE_CAPTIONING=false` (ou **Modèle de légendes** **Aucun**) : pas de légendes automatiques, pas de service de légendes, pas de téléchargement du modèle de légendes (environ 370 Mo, sinon avec la première légende).
- `FEATURE_SCENE_CLASSIFICATION=false` : pas de tags pour les albums d’objets.
- Définissez **Modèle de reconnaissance de texte (OCR)** sur **Aucun** : pas de service OCR et pas de téléchargement du modèle OCR.

Ce qui continue de tourner et d’être téléchargé : OpenCLIP ViT-B/32 (environ 600 Mo). Il produit les représentations qui servent à la recherche sémantique et aux photos similaires, donc le service `tags` continue de tourner même quand les objets sont désactivés, et il n’y a pas d’interrupteur pour lui. Les services de miniatures, d’EXIF et de similarité continuent aussi de tourner ; ils ne contiennent aucun gros modèle. Il n’existe pas d’image séparée sans l’environnement d’exécution de l’apprentissage automatique.
