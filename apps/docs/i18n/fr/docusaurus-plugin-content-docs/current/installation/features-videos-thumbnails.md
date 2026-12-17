---
title: "Fonctionnalités, vidéos et miniatures"
description: "Variables d’environnement qui désactivent des fonctionnalités, limitent les conversions de vidéos et règlent la taille et la qualité des miniatures."
---

:::info Pour les administrateurs
Les programmes Windows et Mac fonctionnent sans aucun de ces réglages. Cette page s’adresse aux personnes qui font tourner LibrePhotos avec Docker ou qui modifient son démarrage.
:::

Quand une variable a une clé `.env`, définissez cette clé avec l’installation Compose. Sinon, passez la variable directement au conteneur. [Variables d’environnement](environment-variables.md) explique les deux cas.

## Désactiver des fonctionnalités {#turning-features-off}

Chaque partie de l’analyse de la bibliothèque qui coûte vraiment du processeur, de la mémoire ou du réseau peut être désactivée au déploiement avec une variable d’environnement `FEATURE_*`. Toutes sont **activées** par défaut : une mise à niveau ne change donc rien tant que vous n’en définissez pas une.

Les valeurs « activé » acceptées sont `true`, `1`, `yes` et `on`, et les valeurs « désactivé » `false`, `0`, `no` et `off` (majuscules ou minuscules). Toute autre valeur compte aussi comme désactivé, et le journal du backend le signale par un avertissement qui nomme la variable. Une valeur vide (`FEATURE_VIDEO=`) compte aussi comme désactivé. Toutes les variables activé/désactivé sont lues de la même façon, y compris `DEMO_SITE`, `NEXTCLOUD_ENABLED` et `LOG_TO_CONSOLE` ; `ALLOW_UPLOAD` aussi, sauf qu’une valeur vide laisse les importations activées, comme toujours.

Les variables numériques (nombre de workers, limites `TRANSCODE_*`, `REFRESH_TOKEN_DAYS` et les autres) reprennent leur valeur par défaut quand elles sont vides. Une valeur qui n’est pas un nombre arrête le backend au démarrage avec un message qui nomme la variable.

| Variable | Clé `.env` | Ce que la désactivation arrête |
| --- | --- | --- |
| `FEATURE_VIDEO` | `featureVideo` | Les fichiers vidéo ne sont plus importés. Une analyse les ignore comme elle ignore un fichier qu’elle ne peut pas lire : aucune `Photo` n’est créée et aucune miniature de vidéo n’est générée. La vidéo animée contenue dans une « photo live » n’est pas extraite non plus : ces fichiers restent des images fixes ordinaires. |
| `FEATURE_FACE_DETECTION` | `featureFaceDetection` | Aucun visage n’est extrait des photos, ni pendant une analyse ni quand vous en importez une. L’analyse des visages est retirée de la chaîne d’analyse et **Analyser les visages** dans l’interface signale une erreur au lieu de lancer une tâche. Le service de reconnaissance des visages n’est pas démarré, son modèle n’est donc jamais chargé. <Since version="1.4.0" /> Le modèle n’est pas téléchargé non plus. |
| `FEATURE_FACE_DETECTION_IN_VIDEOS` | `featureFaceDetectionInVideos` | <Since version="1.5.0" /> Les visages des vidéos ne sont cherchés que sur leur première image, comme jusqu’à la 1.4.0, au lieu de jusqu’à 8 autres images réparties dans la vidéo (voir [Visages dans les vidéos](../user-guide/how-face-recognition-works.md#faces-in-videos)). L’analyse des visages d’une vidéo demande alors un seul appel de reconnaissance au lieu de neuf au plus. `FEATURE_FACE_DETECTION` doit aussi être activée. |
| `FEATURE_FACE_CLUSTER` | `featureFaceCluster` | Les visages sont toujours détectés, mais jamais regroupés en personnes à nommer. Le regroupement est ignoré à la fin d’une analyse des visages et **Trouver plus de photos de ces personnes** signale une erreur. |
| `FEATURE_IMAGE_CAPTIONING` | `featureImageCaptioning` | Aucune légende n’est générée, ni pour une photo ni pour toute la bibliothèque. Les légendes que vous avez saisies vous-même ne sont pas touchées. Le service de légendes n’est pas démarré. <Since version="1.4.0" /> Le modèle de légendes n’est pas téléchargé non plus. |
| `FEATURE_REVERSE_GEOCODING` | `featureReverseGeocoding` | Les coordonnées GPS ne sont plus transformées en noms de lieux : aucune recherche n’a lieu, ni hors ligne ni chez un fournisseur de cartes en ligne. Les photos gardent leurs coordonnées et apparaissent toujours sur la carte d’un album et d’une photo seule, mais sans nom de lieu elles n’apparaissent pas sur la page Lieux, n’ont pas d’album de lieu et ne peuvent pas être recherchées par lieu. La recherche d’un lieu dans la barre de recherche fonctionne toujours. |
| `FEATURE_SCENE_CLASSIFICATION` | `featureSceneClassification` | Les photos ne sont plus étiquetées selon ce qu’elles contiennent (plage, cuisine, coucher de soleil, ...) : les albums « Objets » restent donc vides pour les nouvelles photos. Le service d’étiquettes continue de tourner : le même modèle produit les embeddings de la recherche sémantique. |
| `FEATURE_VIDEO_PREVIEWS` | `featureVideoPreviews` | <Since version="1.4.0" /> Les vidéos n’ont pas d’aperçu animé dans la grille de photos. Une analyse fait deux images WebP à partir de la première image de la vidéo au lieu d’encoder deux courts clips mp4, ce qui est l’étape la plus lente de l’import d’une vidéo et prend la plus grande part de son espace de miniatures. Les vidéos se lisent toujours en entier dans la visionneuse de photos. Les aperçus faits avant restent jusqu’à ce que la vidéo soit réanalysée. |
| `FEATURE_PROCESS_EMBEDDED_MEDIA` | `featureProcessEmbeddedMedia` | La courte vidéo stockée dans une « photo live » ou une photo animée n’est plus extraite : ces fichiers restent des images fixes ordinaires. `FEATURE_VIDEO` doit aussi être activée pour que l’extraction ait lieu. Voir [Interrupteurs de fonctionnalités](../user-guide/feature-toggles.md) pour la seule façon dont cet interrupteur diffère des autres. |

Désactiver une fonctionnalité ne supprime jamais rien de ce qui a déjà été généré : les légendes, les visages et les noms de lieux existants restent dans la base de données et restent visibles. La réactiver reprend là où l’analyse s’était arrêtée.

<Since version="1.4.0" /> Toutes ces variables, sauf `FEATURE_PROCESS_EMBEDDED_MEDIA`, ont aussi un interrupteur dans la carte Fonctionnalités des paramètres du site, qu’un administrateur peut basculer sans redémarrage. Une variable réglée sur désactivé est un arrêt définitif que le paramètre du site ne peut pas contourner ; voir [Interrupteurs de fonctionnalités](../user-guide/feature-toggles.md#site-settings-switches).

Avec l’installation Compose fournie, définissez les clés en lowerCamelCase dans votre `.env` :

```bash
# A machine without much CPU: keep the photos, skip the machine learning
featureFaceDetection=false
featureFaceCluster=false
featureImageCaptioning=false
featureSceneClassification=false
```

Si vous utilisez votre propre fichier Compose ou vos propres manifestes Kubernetes, passez directement les noms `FEATURE_*` au conteneur du backend :

```yaml
services:
  backend:
    environment:
      - FEATURE_VIDEO=false
```

:::note
`FEATURE_PROCESS_EMBEDDED_MEDIA` n’est vérifiée qu’au moment où un fichier est importé pour la première fois. L’activer pour une bibliothèque déjà analysée n’extrait rien pour les photos déjà présentes, pas même avec **Réanalyser toutes les photos** : seuls les fichiers ajoutés ensuite sont concernés.
:::

### Les services d’apprentissage automatique suivent les interrupteurs {#the-machine-learning-services-follow-the-switches}

:::note
<Since version="1.2.0" /> En 1.1.0, les interrupteurs arrêtent le traitement, mais les services démarrent quand même.
:::

Le backend fait tourner ses modèles lourds dans des processus annexes séparés, et un chien de garde redémarre tous ceux qui s’arrêtent. Un interrupteur désactivé empêche son service d’être démarré, et le chien de garde le laisse tranquille au lieu de le relancer une minute plus tard : c’est de là que vient vraiment l’économie de mémoire, puisqu’un modèle chargé coûte sa mémoire que quelqu’un lui pose une question ou non.

<Since version="1.7.0" /> Un service dont l’interrupteur est désactivé pendant qu’il tourne est arrêté à la prochaine vérification du chien de garde, en moins d’une minute. Un service qui tourne encore mais ne répond à aucun contrôle de santé pendant trois minutes, plus longtemps que n’importe quelle requête ne doit prendre, est considéré comme bloqué et est redémarré ; un service seulement occupé répond à temps et est laissé tranquille.

<Since version="1.7.0" /> La première fois que le service Objets (`tags`) est sollicité pour des objets, il construit ses embeddings d’étiquettes : quelques minutes sur un ordinateur de bureau, jusqu’à une demi-heure sur un petit serveur Arm, une fois par liste d’étiquettes. Il les construit en arrière-plan, continue de répondre à son contrôle de santé (comme occupé et en chargement, pour que le chien de garde ne le redémarre pas et ne décharge pas son modèle) et enregistre sa progression au fur et à mesure : un redémarrage reprend donc là où il s’était arrêté. Les photos étiquetées entre-temps sont ignorées et reçoivent leurs objets à la prochaine analyse ; les embeddings de recherche et la recherche continuent de fonctionner.

| Interrupteur | Service qui n’est plus démarré |
| --- | --- |
| `FEATURE_FACE_DETECTION` | `face_recognition` |
| `FEATURE_IMAGE_CAPTIONING` | `image_captioning` |
| `FEATURE_NATURE_PACK` | `nature` |

Les autres services (`exif`, `thumbnail`, `tags` et `image_similarity`) portent l’analyse et la recherche sur lesquelles repose tout le reste de LibrePhotos : ils n’ont donc pas d’interrupteur et tournent toujours. `tags` fait tourner OpenCLIP, qui produit aussi bien les étiquettes que les embeddings de la recherche sémantique : `FEATURE_SCENE_CLASSIFICATION` arrête donc l’étiquetage mais pas le service (depuis la 1.3.0). Les autres indicateurs de fonctionnalités (`FEATURE_VIDEO`, `FEATURE_VIDEO_PREVIEWS`, `FEATURE_FACE_DETECTION_IN_VIDEOS`, `FEATURE_FACE_CLUSTER`, `FEATURE_REVERSE_GEOCODING`, `FEATURE_PROCESS_EMBEDDED_MEDIA`) commandent du travail qui se fait dans le backend lui-même et n’ont pas de service propre à arrêter.

`ocr` n’a pas non plus de variable d’environnement, mais il n’est pas toujours actif : il suit le choix **Modèle de reconnaissance de texte (OCR)** dans les paramètres du site. <Since version="1.9.0" /> Un modèle est sélectionné par défaut ; jusqu’à la 1.8.0, aucun ne l’était. Le service cesse d’être démarré quand le choix est **Aucun**, et démarre dès qu’un modèle est de nouveau choisi : le chien de garde relit le réglage chaque minute, donc aucun des deux sens ne demande de redémarrage. Une configuration que le backend ne peut pas lire compte comme un modèle sélectionné : une base de données encore en train de démarrer ne peut donc jamais retirer le service.

<Since version="1.4.0" /> `image_captioning` suit de la même façon le choix **Modèle de légendes** : avec **Aucun** sélectionné, le service n’est pas démarré et le modèle n’est pas téléchargé, même si `FEATURE_IMAGE_CAPTIONING` autorise les légendes.

<Since version="1.9.0" /> `nature` fait tourner le modèle d’animaux et de plantes du pack nature. Il est désactivé tant qu’un administrateur n’a pas activé le pack nature dans les paramètres du site, et il ne démarre qu’une fois ce modèle téléchargé ; le chien de garde vérifie les deux chaque minute, donc aucun des deux ne demande de redémarrage.

Un service ignoré est nommé une fois dans le journal du backend au démarrage : `docker logs backend` vous dit donc pourquoi quelque chose ne tourne pas. La liste **Services** de la zone d’administration en affiche un comme **Désactivé** plutôt que comme défaillant, et ne propose pas de bouton Démarrer pour lui.

## Conversions de vidéos mises en cache {#cached-video-conversions}

Une vidéo est convertie pendant sa lecture quand le navigateur du spectateur dit qu’il ne peut pas la lire, ou quand il s’avère qu’elle ne se décode pas (voir [Les vidéos que votre navigateur ne peut pas lire](../user-guide/photo-viewer.md#videos-your-browser-cannot-play)). Un utilisateur qui active **Convertir chaque vidéo avant sa lecture** (Paramètres → Expérimental) fait convertir chaque vidéo. Une conversion en direct n’a pas de durée connue : elle ne porte ni `Content-Length` ni `Accept-Ranges`, et on ne peut pas s’y déplacer du tout : pas de durée, pas de barre de défilement, pas de saut. La même conversion est donc écrite une fois dans un fichier, et chaque lecture suivante de cette vidéo est servie depuis le fichier, comme un mp4 ordinaire dans lequel on peut se déplacer. La première lecture est encore diffusée en direct et démarre exactement aussi vite qu’aujourd’hui : la copie ne démarre jamais en même temps qu’une conversion en direct qui vient de commencer ou qui peine à rester en avance sur la lecture, parce que cette conversion perdrait une part de la machine au profit d’un second ffmpeg. Elle démarre une fois la conversion en direct terminée ou, tant que cette conversion est limitée à `TRANSCODE_LIVE_READRATE`, une fois qu’elle a une minute d’avance sur tout ce que le spectateur peut avoir atteint, ce qui avec les réglages par défaut arrive après une demi-minute environ. Sinon (un hôte trop lent pour prendre autant d’avance, le readrate à `0`, ou un ffmpeg sans `-readrate`), elle attend que la conversion en direct soit terminée ou que le spectateur ferme la vidéo, selon ce qui arrive en premier. La copie est aussi lancée avec une priorité basse (nice) et limitée à la moitié des cœurs : la lecture, les miniatures et une analyse en cours passent donc tous avant elle.

Le cache coûte entre 10 et 20 Mo par minute de vidéo (la quantité de mouvement dans les images décide où l’on tombe dans cette fourchette), et seulement pour les vidéos converties que quelqu’un ouvre vraiment. Aucun réglage n’a besoin d’être activé pour cela : depuis la 1.3.0, une bibliothèque de vidéos HEVC de téléphone regardées dans Firefox remplit le cache toute seule. Une bibliothèque dont toutes les vidéos se lisent dans les navigateurs de vos utilisateurs, sans que personne n’utilise **Convertir chaque vidéo avant sa lecture**, n’écrit rien.

| Variable | Clé `.env` | Valeur par défaut | Ce qu’elle fait |
| --- | --- | --- | --- |
| `TRANSCODE_CACHE_MAX_GB` | `transcodeCacheMaxGb` | `10` | La taille que le cache peut atteindre, en Go. Environ une heure de vidéo par Go. Réglez-la sur `0` pour désactiver entièrement la mise en cache et ne garder que la diffusion en direct. |
| `TRANSCODE_CACHE_MIN_FREE_GB` | `transcodeCacheMinFreeGb` | `2` | L’espace libre à laisser intact sur le volume, en Go. Le cache n’écrit jamais dedans, et une conversion déjà en cours est abandonnée si l’espace libre descend dans cette réserve. |
| `TRANSCODE_CACHE_MAX_CONCURRENT` | `transcodeCacheMaxConcurrent` | `1` | Combien de conversions peuvent être écrites en même temps. Chacune est un processus ffmpeg : l’augmenter échange du processeur contre plus de vidéos qui deviennent plus tôt navigables. |
| `TRANSCODE_CACHE_NICE` | `transcodeCacheNice` | `10` | À quel point la conversion en arrière-plan se met en retrait de tout le reste, comme valeur `nice`. `0` désactive cette politesse. |

Quand l’un des deux plafonds est atteint, les entrées lues le moins récemment sont supprimées jusqu’à ce que la nouvelle tienne ; si même cela ne suffit pas, la vidéo n’est simplement pas mise en cache et se lit en direct comme avant. Rien n’est jamais servi avant la fin de sa conversion : une conversion interrompue ne laisse donc aucun fichier à moitié lisible.

Les fichiers se trouvent sous `protected_media/transcoded/`, nommés d’après le hachage de l’image, et sont supprimés avec la photo. Supprimer le dossier à la main est sans danger à tout moment : cela ne coûte que le processeur pour convertir de nouveau ces vidéos.

<Since version="1.8.0" /> Une conversion en cours écrit dans son propre `<image hash>.mp4.<token>.part` à côté d’un marqueur `<image hash>.mp4.claim`, et le dossier contient un fichier `.transcode-cache.lock` que les processus web prennent quand ils démarrent, terminent ou abandonnent une conversion. `TRANSCODE_CACHE_MAX_CONCURRENT` compte les fichiers `.part`.

## Ce qu’une conversion en direct peut prendre {#what-a-live-conversion-may-take}

La conversion qu’un spectateur attend est aussi bornée, pour une autre raison que la copie en cache. Laissé à lui-même, ffmpeg utilise tous les cœurs et convertit aussi vite que le matériel le permet : une personne qui ouvre une vidéo peut donc affamer l’interface web, une analyse en cours et tous les autres utilisateurs, alors que la lecture n’a besoin que d’une sortie un peu plus rapide que le temps réel. Le débit en plus n’apporte rien : sur un hôte rapide, il avale des images que le spectateur n’atteindra peut-être jamais.

| Variable | Clé `.env` | Valeur par défaut | Ce qu’elle fait |
| --- | --- | --- | --- |
| `TRANSCODE_LIVE_CPU_FRACTION` | `transcodeLiveCpuFraction` | `2` | Limite la conversion à 1/N des cœurs de la machine. `2` donne la moitié ; `1` lui permet de les utiliser tous. Jamais moins d’un cœur, quel que soit le nombre. La limite est proche plutôt qu’exacte : le décodage, le filtrage et l’encodage y sont chacun tenus, mais pas la lecture ni le multiplexage. |
| `TRANSCODE_LIVE_READRATE` | `transcodeLiveReadrate` | `2` | Limite la conversion à ce multiple du temps réel : une minute de vidéo prend donc environ une demi-minute à convertir. Réglez-le sur `0` pour convertir aussi vite que l’hôte le peut. |
| `TRANSCODE_LIVE_BURST_SECONDS` | `transcodeLiveBurstSeconds` | `30` | Combien de vidéo convertir à pleine vitesse avant que la limite de débit s’applique, pour que la lecture démarre toujours instantanément et que le navigateur ait toujours une avance de mémoire tampon. |

Contrairement à la copie en cache, la conversion en direct n’est **pas** lancée avec une priorité basse (nice) : quelqu’un la regarde, elle doit donc passer avant le travail d’arrière-plan plutôt que de lui céder la place.

`TRANSCODE_LIVE_READRATE` et `TRANSCODE_LIVE_BURST_SECONDS` demandent un ffmpeg récent : `-readrate` est arrivé dans ffmpeg 5.0 et `-readrate_initial_burst` dans 6.1. Les images ont les deux. Un hôte qui fournit son propre ffmpeg plus ancien (ou l’image GPU des versions jusqu’à la 1.4.0, dont le ffmpeg était 4.4) ne les a pas : ces deux réglages n’y ont aucun effet et seul `TRANSCODE_LIVE_CPU_FRACTION` s’applique. Il n’y a rien à configurer pour cela : l’option n’est simplement pas passée, et la limite de cœurs tient toujours.

`TRANSCODE_LIVE_CPU_FRACTION` est un diviseur : un nombre **plus grand** signifie donc moins de cœurs : `4` est plus strict que `2`. L’augmenter, ou baisser le readrate, rend un serveur occupé plus réactif pendant la lecture d’une vidéo ; faire l’inverse favorise la personne qui regarde. Si une vidéo saccade sur une machine lente, réglez d’abord `TRANSCODE_LIVE_CPU_FRACTION` sur `1` : une saccade signifie que la conversion ne peut pas rester en avance sur la lecture, et c’est la limite de cœurs qui décide de sa vitesse maximale, le readrate étant un plafond qu’elle n’a jamais atteint. Pour donner un ordre de grandeur, un cœur convertit du 1080p en 720p à environ 1,5 fois le temps réel, et deux à environ 2 fois : une machine avec peu de cœurs a donc peu de marge en 1080p et aucune à revendre pour un second spectateur.

## Taille et qualité des miniatures {#thumbnail-size-and-quality}

Chaque photo reçoit trois miniatures WebP : une grande, de 1080 px de haut par défaut, que montre la visionneuse et que lisent la détection des doublons, la détection des visages et la recherche, et deux carrées de 500 et 250 px, que la chronologie et les grilles d’albums affichent par centaines. La grande est encodée à la qualité 95. Les carrées sont encodées à 80 depuis la 1.3.0 (95 avant) : elles sont 60 à 70 % plus petites et s’encodent un tiers plus vite, si bien qu’une grille charge moins d’octets et que le serveur en envoie plus par seconde, pour une différence difficile à voir à leur taille. Une vidéo reçoit une grande miniature fixe et, à la place des carrées, deux courts aperçus mp4 muets de ses premières secondes, de 500 et 250 px de haut, que les grilles lisent. <Since version="1.4.0" /> Avec les aperçus animés désactivés (`FEATURE_VIDEO_PREVIEWS` ci-dessus, ou **Aperçus animés** dans la carte Fonctionnalités), une vidéo reçoit à la place deux carrés WebP de sa première image.

| Variable | Clé `.env` | Valeur par défaut | Ce qu’elle fait |
| --- | --- | --- | --- |
| `SQUARE_THUMBNAIL_QUALITY` | `squareThumbnailQuality` | `80` | Qualité WebP (1 à 100) des miniatures carrées de 500 et 250 px. `95` ramène l’ancienne taille et l’ancien aspect. |
| `BIG_THUMBNAIL_QUALITY` | `bigThumbnailQuality` | `95` | <Since version="1.4.0" /> Qualité WebP (1 à 100) de la grande miniature. |
| `BIG_THUMBNAIL_HEIGHT` | `bigThumbnailHeight` | `1080` | <Since version="1.4.0" /> Hauteur en pixels (500 à 4320) de la grande miniature. Une photo plus petite n’est jamais agrandie. |
| `VIDEO_PREVIEW_SECONDS` | `videoPreviewSeconds` | `5` | <Since version="1.4.0" /> Durée en secondes (1 à 30) des aperçus animés des vidéos. |
| `VIDEO_PREVIEW_CRF` | `videoPreviewCrf` | `20` | <Since version="1.4.0" /> Qualité x264 (CRF, 0 à 51) des aperçus animés des vidéos. Plus bas, c’est plus beau et cela prend plus de place ; chaque tranche de 6 double ou divise à peu près par deux la taille du fichier. |

Une valeur hors de sa plage est ramenée à la limite la plus proche. Les miniatures restent en WebP et les aperçus en mp4 : tous les clients et la diffusion des médias du serveur reposent sur ces formats, il n’y a donc pas de réglage du format en dehors de la désactivation des aperçus.

Une grande miniature plus grande ou de meilleure qualité paraît plus nette dans la visionneuse, surtout sur un écran 4K, mais prend plus d’espace disque et ralentit chaque analyse et les tâches qui la lisent (visages, recherche, légendes). Une grande miniature plus haute signifie aussi que moins de fichiers RAW peuvent utiliser l’aperçu intégré par leur appareil photo, et que davantage passent par la conversion RAW plus lente. Des aperçus de vidéo plus longs prennent plus de temps à produire et plus de place, et les grilles les téléchargent en entier. <Since version="1.7.0" /> Un aperçu est lu à 30 images par seconde au plus, quelle que soit la cadence de tournage de la vidéo : un clip au ralenti filmé à 120 ou 240 ips était auparavant encodé image par image, soit quatre à huit fois plus de travail pour un aperçu qui a le même aspect dans la grille, et sur un serveur lent cela pouvait dépasser les cinq minutes accordées à ffmpeg.

Ces réglages s’appliquent aux miniatures produites à partir de maintenant : celles des photos nouvellement analysées, et d’une photo que vous tournez ou dont le fichier a changé sur le disque. Les miniatures existantes gardent leur taille et leur qualité jusqu’à ce qu’elles soient produites de nouveau ; aucune tâche ne reproduit toutes les miniatures. Quand une grande miniature est reproduite à une nouvelle hauteur, les cadres de visages trouvés sur l’ancienne sont redimensionnés avec elle. Ne supprimez pas les fichiers de miniatures à la main pour les faire reproduire : un cadre de visage est stocké en pixels de la grande miniature sur laquelle son visage a été trouvé, et il ne coïnciderait plus avec le visage.

## Vos propres mots pour les Objets {#your-own-words-for-things}

<Since version="1.5.0" /> Les mots que LibrePhotos peut trouver dans une photo pour les albums Objets viennent d’une liste fournie avec lui. Un administrateur peut en ajouter dans un fichier texte, un mot ou une courte expression par ligne ; voir [Apprendre de nouveaux objets à LibrePhotos](../user-guide/albums.md#teaching-librephotos-new-things).

| Variable | Valeur par défaut | Ce qu’elle fait |
| --- | --- | --- |
| `OPENCLIP_CUSTOM_TAGS` | `$BASE_DATA/protected_media/data_models/openclip_vitb32/custom_tags.txt` | L’emplacement de ce fichier. Sans la variable, LibrePhotos lit `custom_tags.txt` dans le dossier du modèle OpenCLIP ; dans les images Docker, c’est `/protected_media/data_models/openclip_vitb32/custom_tags.txt`. Un fichier absent n’ajoute rien. |

## Versions précédentes {#earlier-versions}

Comment les anciennes versions se comportaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.7.0**

- [Conversions de vidéos mises en cache](#cached-video-conversions) : deux conversions d’une même vidéo pouvaient partager un fichier `.part`, si bien qu’une vidéo supprimée ou réanalysée pendant sa conversion pouvait laisser une copie à moitié écrite dans le cache, et que deux lectures au même moment pouvaient toutes deux passer la limite de concurrence.

**Jusqu’à la 1.6.0**

- [Les services d’apprentissage automatique suivent les interrupteurs](#the-machine-learning-services-follow-the-switches) : la construction de la liste d’objets bloquait le service, qui était alors pris pour bloqué et redémarré toutes les quelques minutes. Sur un serveur lent, la construction ne se terminait jamais.

**Jusqu’à la 1.3.0**

- [Désactiver des fonctionnalités](#turning-features-off) : `NEXTCLOUD_ENABLED=t` activait aussi l’intégration Nextcloud. Maintenant cela compte comme désactivé : écrivez donc `true`.
