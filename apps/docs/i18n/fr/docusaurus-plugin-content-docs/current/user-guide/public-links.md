---
title: "Liens publics"
description: "Partagez des albums et des photos avec des personnes sans compte : liens, expiration, codes QR, photos publiques et galerie publique."
---

Avec un lien public, des personnes peuvent voir vos photos sans compte sur votre LibrePhotos. Pour partager avec des personnes qui ont un compte, voir [Partage](sharing.md).

## Partager un album public par lien {#public-album-sharing-via-link}

Vous pouvez créer un lien public pour n’importe quel album d’utilisateur, ce qui le rend accessible à tout le monde, même aux personnes sans compte sur votre instance LibrePhotos.

### Créer un lien public {#creating-a-public-link}

1. Allez à l’album que vous voulez partager publiquement
2. Ouvrez la boîte de dialogue de partage (menu à trois points → **« Partager »**)
3. Activez **« Partage public »**
4. Un identifiant d’URL unique (slug) est généré automatiquement

L’album public est accessible à l’adresse `https://your-instance/public/s/{slug}`.

Sur votre profil public, `https://your-instance/public/<username>?album={slug}` montre le même album. Un lien a toujours besoin du slug : le seul numéro de l’album n’ouvre rien pour un visiteur.

La boîte de dialogue l’affiche comme **Lien de l’album**, avec des boutons pour le copier et l’ouvrir dans un nouvel onglet.

### Qui peut ouvrir vos liens {#who-can-open-your-links}

<Since version="1.8.0" /> Un lien commence par l’adresse à laquelle vous avez ouvert LibrePhotos. Toutes les adresses ne fonctionnent pas pour les autres personnes, et la boîte de dialogue le dit :

| Vous avez ouvert LibrePhotos à l’adresse | Qui peut ouvrir le lien | Ce que dit la boîte de dialogue |
|---|---|---|
| `localhost`, `127.0.0.1` ou `::1`, par exemple dans l’application Windows | Seulement cet ordinateur | *Seul cet ordinateur peut ouvrir ce lien.* |
| Une adresse de votre réseau domestique : `192.168.…`, `10.…`, `172.16.…` à `172.31.…`, ou un nom comme `photos.local` | Tout le monde sur le même réseau domestique | *Ce lien ne fonctionne que sur votre réseau domestique.* |
| Toute autre adresse, par exemple `https://photos.example.com` | Toute personne qui peut joindre cette adresse | Rien |

Vous pouvez quand même créer et copier un tel lien. Pour donner une photo à quelqu’un qui ne peut pas l’ouvrir, [téléchargez la photo](./photo-viewer.md#downloading-photos) et envoyez-la, par exemple par e-mail. La boîte de dialogue **Lien de partage** d’une photo ouverte a pour cela un bouton **Télécharger la photo**. Pour une photo [modifiée](./editing-photos.md#downloads-and-sharing), il enregistre l’image modifiée, jamais l’original. Tant que l’image modifiée n’est pas prête, le bouton est grisé et dit pourquoi.

La remarque figure dans la boîte de dialogue de partage de l’album, dans la boîte de dialogue **Lien de partage** d’une photo, au-dessus de vos liens de photos sous [Liens publics](#public-links) et dans le panneau du code QR. **Rendre public** l’indique quand il copie les liens.

Si LibrePhotos tourne sur votre propre serveur avec une adresse Internet, ouvrez-le à cette adresse avant de créer un lien (voir [Derrière un proxy inverse](../installation/unified-deployment.md#behind-a-reverse-proxy)).

### Lien de diaporama {#slideshow-link}

<Since version="1.4.0" /> Sous le lien de l’album, la boîte de dialogue affiche aussi un **Lien du diaporama** : la même adresse avec `?slideshow=1` ajouté (`https://your-instance/public/s/{slug}?slideshow=1`), avec ses propres boutons de copie et d’ouverture. Toute personne qui l’ouvre voit l’album démarrer en diaporama depuis sa première photo, dans le [visualiseur](./viewing-photos.md), au lieu de la grille de photos. C’est pratique pour un cadre photo, une télévision ou un écran de fête.

- Le lien du diaporama est le lien de l’album avec un autre départ : il montre les mêmes photos et les mêmes Détails de la photo, expire avec le lien de l’album et cesse de fonctionner quand vous désactivez le partage public. Il n’y a pas de lien séparé à révoquer.
- Les visiteurs n’ont pas de réglages LibrePhotos, donc une photo reste à l’écran 5 secondes. Ils peuvent changer l’intervalle dans le visualiseur, mettre en pause avec le bouton de lecture ou `s`, et avancer avec les touches fléchées.
- Le diaporama s’arrête à la dernière photo. Fermer le visualiseur affiche la grille de photos de l’album, et l’adresse revient au simple lien de l’album.
- <Since version="1.8.0" /> **Affichage mural** dans le menu ⋮ propose **Afficher un code QR**, désactivé par défaut. Il place un code QR changeant dans un coin ; le scanner ouvre sur un téléphone la photo actuelle de l’album.
- Quand l’appareil du visiteur demande une animation réduite, les photos s’enchaînent en fondu au lieu de zoomer.

Seuls des albums entiers peuvent être partagés en diaporama : il n’y a pas de lien de diaporama pour une sélection de photos choisies à la main. Mettez les photos dans un album et partagez-le.

### Codes QR {#qr-codes}

<Since version="1.7.0" /> Chaque lien public a un bouton **Afficher le code QR** à côté de son bouton de copie : le **Lien de l’album** et le **Lien du diaporama** dans la boîte de dialogue de partage de l’album, la boîte de dialogue **Lien de partage** d’une photo depuis le visualiseur, et chaque lien de photo sous l’onglet **Photos** de votre page **Liens publics**. Il ouvre le lien complet sous forme de code QR. Pointez l’appareil photo d’un téléphone dessus pour ouvrir le lien sur le téléphone, ou cliquez sur **Télécharger le SVG** pour enregistrer le code comme image à imprimer ou à mettre sur une diapositive. Le code reste noir sur blanc dans le thème sombre, car c’est ce que lisent les appareils photo des téléphones. Tant qu’un nouveau lien d’album est en cours de création, le bouton est grisé et le dit.

### Révoquer un lien public {#revoking-a-public-link}

Désactivez de nouveau **« Partage public »** et le lien cesse de fonctionner immédiatement. Le slug est brûlé en même temps, donc réactiver le partage public génère une toute nouvelle URL au lieu de ranimer l’ancienne. Toute personne qui détient encore le lien retiré, y compris quelqu’un avec qui vous l’avez partagé par erreur, continue d’obtenir une page « introuvable ».

Cela signifie aussi qu’un slug personnalisé n’est pas conservé après une révocation : définissez-le de nouveau après avoir réactivé le lien si vous voulez le retrouver.

<Since version="1.8.0" /> Un lien révoqué le reste quand une autre modification du même lien, comme de nouveaux réglages des détails de la photo ou une nouvelle expiration, est enregistrée au même moment.

### Configurer les réglages d’un lien public {#configuring-public-link-settings}

Quand le partage public est activé, cliquez sur **Afficher les réglages** dans la boîte de dialogue de partage pour déplier le panneau de configuration. Vous pouvez y configurer :

#### Slug personnalisé {#custom-slug}
Changez le slug de l’URL pour quelque chose de mémorable : 3 à 64 caractères, uniquement des lettres minuscules, des chiffres et des tirets. Les majuscules que vous saisissez sont converties automatiquement en minuscules ; les espaces, les tirets bas et les autres signes de ponctuation sont refusés. Les slugs doivent être uniques sur l’instance, et le champ vérifie la disponibilité pendant la saisie. Par exemple : `summer-vacation-2025` → `/public/s/summer-vacation-2025`.

#### Expiration {#expiration}
L’expiration est facultative. Choisissez n’importe quelle date et heure d’expiration dans le champ (à la minute près ; il utilise le contrôle de date et d’heure de votre navigateur, et une expiration enregistrée avec des secondes par une version plus ancienne s’affiche sans elles), ou cliquez sur **7 jours**, **30 jours** ou **90 jours** en dessous pour un choix rapide. Cliquez sur **Jamais** (ou videz le champ) pour supprimer l’expiration afin que le lien n’expire jamais. Après l’expiration, le lien ne fonctionne plus : un visiteur voit la même page « Album introuvable ou lien expiré » que pour un lien retiré, avec un bouton **Aller à l’accueil**.

#### Détails de la photo {#photo-details}

Le panneau **Détails de la photo** règle finement les informations que les visiteurs peuvent voir quand ils ouvrent une photo d’un album public :

| Réglage | Ce qu’il contrôle |
|---------|-----------------|
| **Partager les horodatages des photos** | Si les dates et heures des photos sont visibles. Sans lui, les photos ne sont pas regroupées par jour et sont listées dans un ordre qui n’indique rien sur le moment où elles ont été prises. |
| **Partager les informations de localisation** | Si les coordonnées GPS et les noms de lieux sont affichés |
| **Partager les informations de l’appareil photo** | Si le modèle d’appareil, l’objectif, la focale, l’ouverture, l’ISO et la vitesse d’obturation sont affichés |
| **Partager les légendes** | Si les légendes sont visibles : les vôtres, et les tags. Une légende écrite par le modèle de légendes peut nommer la personne et le lieu (voir [Légendes](./settings/index.md#caption-context)), donc elle n’est affichée que si les informations de localisation et les visages détectés sont aussi partagés. |
| **Partager les visages détectés** | Si les noms des personnes que vous avez nommées sont affichés. Les visages que vous n’avez pas nommés et les groupes de visages ne sont jamais montrés. |

<Since version="1.5.0" /> Le [droit d’auteur, le créateur et la licence](./rights.md#on-public-pages) d’une photo ne suivent aucun de ces réglages : une photo avec une licence les montre sur chaque page publique, pour que les visiteurs sachent ce qu’ils peuvent en faire. Une photo sans licence n’en montre aucun aux visiteurs, pas même un droit d’auteur ou un créateur que son fichier contient.

Chacun de ces réglages peut être activé indépendamment pour chaque album. Quand il n’est pas défini, les **valeurs par défaut de l’utilisateur** de vos paramètres sont utilisées ; vous pouvez les configurer sous **Paramètres → Partage → Avancé → Ce que montrent vos liens publics**.

<Since version="1.9.0" /> **Un nouveau compte démarre avec les dates activées et les quatre autres désactivés.** Les comptes créés par la 1.8.0 ou plus ancienne gardent ce qu’ils avaient : les cinq désactivés, sauf si vous les avez activés. Donc, sur un nouveau lien public, les visiteurs voient quand une photo a été prise, mais pas où, avec quel appareil ni qui est dessus, tant que vous ne l’activez pas.

Ces réglages couvrent ce que la page montre, et les fichiers qui se trouvent derrière. Les miniatures sont enregistrées sans l’EXIF et le XMP de la photo (position GPS, numéro de série de l’appareil photo, mots-clés), en ne gardant que le profil colorimétrique. Les miniatures créées par la 1.2.1 et plus ancienne peuvent encore en contenir. Un administrateur les nettoie une fois après la mise à niveau, avec **Retirer les détails des photos des anciennes miniatures** dans **Administration > Outils d’administration** ou la commande `strip_thumbnail_metadata` ; voir [Après une mise à niveau depuis la version 1.2.1 ou plus ancienne](../installation/upgrading.md#strip-thumbnail-metadata).

Un fichier original porte toutes ses métadonnées à la fois (lieu, appareil, date, mots-clés, personnes), donc un visiteur n’obtient le fichier original d’une photo ou d’une vidéo que lorsque **les cinq** réglages sont activés. Sinon, un téléchargement est une copie en taille réelle sans métadonnées (une photo en JPEG ne gardant que son profil colorimétrique, une vidéo avec ses flux tels quels mais sans le lieu enregistré ni les autres métadonnées du conteneur), et la vidéo d’une photo animée n’est pas disponible. Le texte dans lequel LibrePhotos cherche, les noms de fichiers et les dossiers, les notes, les favoris et les piles ne sont jamais montrés aux visiteurs, quels que soient les réglages.

Les mêmes règles s’appliquent partout où un visiteur peut atteindre la photo : la page de l’album public, une [photo rendue publique](#making-individual-photos-public), votre profil public et un [lien de photo](#revocable-photo-links). Les utilisateurs de votre instance qui ouvrent une photo publique qui n’est pas partagée avec eux la voient comme un visiteur.

:::caution
Les modifications du slug, de l’expiration et des réglages des Détails de la photo **ne sont pas appliquées tant que vous ne cliquez pas sur « Enregistrer les paramètres du lien »** en bas du panneau de réglages. Ce bouton reste désactivé tant que vous n’avez rien changé ; l’interrupteur **Partage public** lui-même n’enregistre que l’état activé/désactivé.
:::

### L’expérience de l’album public {#the-public-album-experience}

Les visiteurs d’un lien d’album public voient :

- Une grille de photos avec les photos de l’album
- Un bouton **Lancer le diaporama** au-dessus de la grille (une icône de lecture sur un téléphone), qui lance le même diaporama que le [lien du diaporama](#slideshow-link)
- Un visualiseur pour parcourir les photos une à une ; la photo ouverte figure dans l’adresse, donc un visiteur peut [créer un lien vers une seule photo de l’album](./photo-viewer.md#photo-link)
- Les détails de la photo (selon les réglages des Détails de la photo de l’album)
- Aucune connexion requise

## Rendre des photos individuelles publiques {#making-individual-photos-public}

En plus de partager des albums entiers, vous pouvez rendre des photos individuelles publiques sans les mettre dans un album :

1. Sélectionnez une ou plusieurs photos dans n’importe quelle vue
2. Cliquez sur le **menu à trois points** (⋮, **Actions sur les photos**) et choisissez **« Rendre public »**

Quand vous sélectionnez les photos une à une, les liens directs vers les images (`https://your-instance/media/photos/<hash>.jpg`) sont copiés dans votre presse-papiers pour que vous puissiez les coller aussitôt. En mode *tout sélectionner*, les photos sont quand même rendues publiques, mais aucun lien n’est copié.

Ce sont des URL brutes de fichiers image, donc elles se comportent autrement que les liens d’albums publics. Il n’y a pas de page d’album, pas de slug personnalisé et pas d’expiration : toute personne qui a le lien peut ouvrir directement le fichier image. Ce qu’il montre suit vos **Paramètres → Partage → Avancé → Ce que montrent vos liens publics** : le fichier original seulement quand les cinq détails sont partagés, sinon une copie sans ses métadonnées (voir [Détails de la photo](#photo-details)). Si vous avez besoin de contrôles par lien, partagez plutôt un album public.

Les photos publiques apparaissent sous l’onglet **Photos** de votre page **Liens publics**, sur votre profil public à l’adresse `https://your-instance/public/<username>`, et dans votre propre vue [Mes photos publiques](./viewing-photos.md#my-public-photos). Votre profil public montre les détails que vos paramètres pour les liens publics autorisent ; sans **Partager les horodatages des photos**, ses photos forment un seul groupe sans date au lieu de jours.

Pour annuler, sélectionnez de nouveau les photos et choisissez **« Rendre privé »** dans le même menu.

### Liens de photo révocables {#revocable-photo-links}

Le bouton **Lien de partage** du visualiseur (l’icône de partage, raccourci **P** ; sur un téléphone, il se trouve dans la barre en bas) fait autre chose que l’action groupée [*Rendre public*](#making-individual-photos-public) : il crée un *lien de partage* pour cette seule photo et ouvre une boîte de dialogue qui l’affiche, avec un bouton pour le copier. Le lien ressemble à `https://your-instance/public/p/{slug}`, où le slug est composé de 12 caractères aléatoires qui appartiennent au partage plutôt qu’à la photo. Créer un lien ne rend **pas** la photo publique : elle n’apparaît ni sur votre profil public ni sous *Rendre public*, et les propres URL `/media/...` de la photo exigent toujours une connexion.

Comme le slug est aléatoire, le lien peut être retiré :

- **Remplacer le lien** crée un nouveau slug. L’URL précédente, et les URL des images et des vidéos qui en dépendent, cessent de fonctionner aussitôt.
- **Révoquer** désactive le partage et brûle le slug, donc toute personne qui détient encore ce lien obtient une page « introuvable ». Partager de nouveau la photo crée un tout nouveau lien au lieu de ranimer l’ancien.

<Since version="1.8.0" /> Une révocation le reste quand une nouvelle expiration ou un autre partage de la même photo est enregistré au même moment, même quand votre connexion est lente et que vous avez changé l’expiration juste avant. Changer l’expiration d’un lien que vous avez révoqué dans un autre onglet le signale et ne le rouvre pas, même quand vous le révoquez au même moment. **Modifier l’expiration** sur votre page **Liens publics** montre le lien tel qu’il est listé et ne change rien tant que vous n’avez pas choisi une nouvelle expiration. Il en va de même pour les liens d’albums.

Vos liens de photo actifs sont listés sous l’onglet **Photos** de votre page **Liens publics**, chacun avec ses propres boutons de copie, de code QR, de modification de l’expiration, de remplacement et de révocation (sur un téléphone, les boutons se trouvent sous le lien) et, quand il y en a une, la date où il expire (« Expire dans 3 jours ») ou a expiré (« A expiré il y a 2 jours », en orange).

<Since version="1.7.0" /> Un lien de photo peut expirer comme un lien d’album : la boîte de dialogue **Lien de partage** a un champ **Expiration (facultatif)** avec le même contrôle de date et d’heure et les préréglages **7 jours**, **30 jours**, **90 jours** et **Jamais**, enregistrés dès que vous les changez. Sous les préréglages, la boîte de dialogue indique quand le lien expire (« Expire dans 30 jours ») ou qu’il **N’expire jamais** ; les préréglages comptent à partir de maintenant, à la minute près. Depuis la page **Liens publics**, le bouton en forme d’horloge d’un lien ouvre la même boîte de dialogue.

- Jusqu’à l’expiration, le lien fonctionne comme d’habitude ; à partir de ce moment, sa page, son image et sa vidéo cessent de fonctionner. Un visiteur voit « Ce lien a expiré » au lieu de la photo.
- Un lien expiré garde son adresse et reste dans votre liste : la boîte de dialogue indique qu’il a expiré, et choisir une nouvelle date (ou **Jamais**) rouvre le même lien. Son code QR ouvre toujours cette adresse, donc il montre aussi l’avis d’expiration, et le panneau du code QR le dit.
- **Remplacer le lien** garde l’expiration. **Révoquer** la supprime avec le slug, donc partager de nouveau la photo démarre un nouveau lien sans expiration.

Ce que peut voir un visiteur qui a le lien :

- La photo sous forme de grand aperçu (pas le fichier original). Pour une vidéo, la vidéo elle-même, pour qu’elle puisse être lue : le fichier original seulement quand les cinq interrupteurs des liens publics sont activés, sinon une copie sans ses métadonnées.
- Les détails de la photo que vous autorisez dans **Paramètres → Partage → Avancé → Ce que montrent vos liens publics** (date, lieu, appareil, légendes, noms des personnes). Les liens de photo n’ont pas de réglages propres à chaque lien.

Ce qu’il ne peut pas voir : le fichier original d’une photo, les miniatures de visages, toute autre photo, ni rien qui identifie le hachage du contenu du fichier. Tant que la photo est masquée ou dans la corbeille, son lien affiche aussi « introuvable ».

Les liens protégés par mot de passe ne sont pas disponibles pour les partages de photos.

:::caution
Rendre une photo privée l’empêche d’être servie par les vues publiques, mais cela ne peut pas invalider rétroactivement un lien direct que quelqu’un a déjà ouvert ou dont il a enregistré une copie de l’image.
:::

## Liens publics {#public-links}

Ouvrez **Partage** et cliquez sur la tuile **Liens publics** pour voir tout ce que vous avez rendu accessible publiquement. Elle a deux onglets : **Albums** (les albums avec un lien public) et **Photos** (les photos individuelles que vous avez marquées comme publiques).

La ligne **Liens publics** de la page Partage montre vos dernières photos publiques et les compte toutes.

## Profils d’utilisateurs publics {#public-user-profiles}

Les utilisateurs peuvent rendre leur profil accessible publiquement en activant **Partage public** dans les paramètres de leur profil (**Menu du compte > Profil**). Les autres utilisateurs de l’instance peuvent alors les trouver dans la section **Photos publiques** de la page **Partage**, qui liste chaque utilisateur ayant activé le partage public avec son nombre de photos publiques. Les photos publiques d’un utilisateur peuvent être parcourues à l’adresse `https://your-instance/public/<username>`.

<Since version="1.5.0" /> Cette page, et l’API qui se trouve derrière, ne fonctionnent que tant que le profil public de l’utilisateur est activé (l’utilisateur voit quand même ses propres photos publiques sous **Liens publics**).

## Galerie publique {#public-gallery}

<Since version="1.5.0" />

La galerie publique réunit sur une seule page, à l’adresse de votre serveur, les photos publiques de toutes les personnes qui participent. Elle est désactivée jusqu’à ce qu’un administrateur l’active sous **Administration > Galerie publique** ([paramètres](./settings/admin-area.md#public-gallery)) : **Membres uniquement** la montre à chaque utilisateur connecté sous **Partage**, **Tout le monde** l’ouvre à l’adresse du serveur pour les visiteurs sans compte. Tant qu’elle est désactivée, l’adresse du serveur ouvre la page de connexion comme avant.

Personne ne participe par défaut. Pour y montrer vos photos publiques, activez **Paramètres > Galerie publique > Afficher mes photos publiques dans la galerie publique**. Vous seul pouvez l’activer ou le désactiver pour vous-même ; un administrateur ne peut pas le faire à votre place. La carte liste ce que les visiteurs voient de vos photos. La désactiver retire de nouveau vos photos de la galerie ; elles restent publiques sur leurs propres liens et sur votre [profil public](#public-user-profiles) dans les deux cas. Seules les photos que vous avez rendues publiques ([Rendre public](#making-individual-photos-public)) sont montrées, jamais les photos qui sont seulement dans un album public ou derrière un lien de photo.

La galerie a quatre onglets :

- **Chronologie** : les jours des photos de tout le monde, les plus récents en premier, chaque photo indiquant à qui elle est. Les photos des personnes qui ne partagent pas les dates (ou qui n’ont pas de date) viennent en dernier, dans un seul groupe sans date et sans ordre particulier, donc l’ordre n’indique pas quand elles ont été prises. Un jour ne nomme sa ville que si chaque photo du jour appartient à quelqu’un qui partage les lieux.
- **Lieux** : les villes où les photos ont été prises, avec les photographes qui les ont prises. Seulement des villes, jamais une rue ni un point sur une carte, et seulement pour les personnes qui partagent où leurs photos ont été prises. Une ville ouvre ses photos dans la chronologie.
- **Personnes** : les personnes que chaque photographe a nommées, pour les photographes qui partagent les noms des personnes sur leurs photos. Les *Mia* de deux photographes restent deux tuiles, chacune indiquant à qui sont les photos. Une personne ouvre ses photos dans la chronologie. Les visages sans nom ne s’affichent jamais.
- **Photographes** : toutes les personnes qui participent, chacune ouvrant ses photos dans la chronologie.

Les pastilles au-dessus des onglets restreignent la chronologie, les lieux et les personnes à un seul photographe. L’adresse conserve l’onglet et les filtres, donc un lien montre la même vue à tout le monde.

Ce qu’un visiteur voit de chaque photo suit les [paramètres pour les liens publics](./settings/index.md#public-sharing-defaults) de son propriétaire, propriétaire par propriétaire, comme sur un lien de photo : la photo, le nom de son propriétaire, et les dates, noms de villes, personnes nommées, détails de l’appareil et légendes seulement là où le propriétaire les partage. Les listes de la galerie ne contiennent jamais les coordonnées ni l’adresse d’une photo, même pour les propriétaires qui partagent leur localisation. Les noms et dossiers de fichiers, les photos masquées, archivées et privées, les albums, les tags, les favoris et les notes ne s’affichent jamais. Un utilisateur connecté voit la galerie exactement comme un visiteur, ses propres photos comprises.

Les moteurs de recherche reçoivent la demande de ne pas indexer la galerie, sauf si l’administrateur l’autorise.

## Versions antérieures {#earlier-versions}

Comment les versions plus anciennes différaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.7.0**

- [Révoquer un lien public](#revoking-a-public-link) : une modification des réglages du lien enregistrée pendant que vous le révoquiez pouvait ramener le lien révoqué.
- [Liens de photo révocables](#revocable-photo-links) : une modification enregistrée pendant que vous révoquiez un lien de photo pouvait ramener le lien révoqué.

**Jusqu’à la 1.6.0**

- [Codes QR](#qr-codes) : les liens n’avaient pas de code QR.
- [Expiration](#expiration) : les préréglages se trouvaient dans la liste déroulante du sélecteur de date.

**Jusqu’à la 1.4.0**

- [Profils d’utilisateurs publics](#public-user-profiles) : l’API répondait aussi sans nom d’utilisateur, avec les photos publiques de tous les utilisateurs ensemble, quel que soit le réglage de leur profil. Les photos publiques de tout le monde ensemble forment maintenant la [galerie publique](#public-gallery), désactivée tant qu’un administrateur ne l’active pas et qui ne montre que les utilisateurs qui participent.

**Jusqu’à la 1.3.0**

- [Lien de diaporama](#slideshow-link) : un lien d’album public s’ouvrait toujours sur la grille de photos.
- [Liens publics](#public-links) : les photos publiques s’affichaient et se comptaient rarement sur la page Partage ou l’onglet Photos, et l’onglet Photos listait aussi les photos publiques d’autres utilisateurs.
