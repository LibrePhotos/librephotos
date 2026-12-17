---
title: "Afficher les photos"
description: "La chronologie et les autres listes de vos photos : favoris, photos masquées et archivées, vidéos, dossiers et plus encore."
sidebar_position: 2
---

## Vues des photos {#photo-views}

LibrePhotos propose plusieurs façons de parcourir votre photothèque. Vous pouvez passer d’une vue à l’autre avec la barre latérale (les onglets en bas de l’écran sur un téléphone) ou avec le menu déroulant du titre de la page **Photos**, qui contient aussi Ajoutés récemment, Souvenirs, Masquées et Archives. La palette de commandes (`Ctrl+K`) ouvre chacune des vues ci-dessous.

Une photo en taille réelle se trouve sous [Visionneuse de photos](photo-viewer.md), sa date, son lieu et ses tags sous [Détails de la photo](photo-details.md), et les touches sous [Raccourcis clavier](keyboard-shortcuts.md).

### Boutons de l’en-tête de page {#header-buttons}

Les boutons à droite de l’en-tête d’une page, comme le type de média, **Trier** et **Sélectionner**, affichent leur nom sur un ordinateur et seulement leur icône sur un téléphone. Survolez une icône ou donnez-lui le focus pour voir son nom.

<Since version="1.7.0" /> Ils se transforment aussi en icônes sur un écran plus large quand leurs noms laisseraient trop peu de place au titre de la page, par exemple sur une tablette ou dans une fenêtre étroite avec la barre latérale ouverte : un long titre, comme une recherche de plusieurs mots, reste ainsi lisible.

<Since version="1.9.0" /> Sur un ordinateur, une page ouverte depuis une liste, comme un album, un événement, une recherche ou un élément partagé avec vous, a une flèche de retour ronde devant son titre. Elle vous ramène par où vous êtes venu. Si vous avez ouvert la page depuis un lien, elle vous mène à la liste dont la page fait partie, par exemple **Partage** pour une bibliothèque partagée. La page d’une tâche a plutôt son propre lien **Retour**.

### Chronologie (accueil) {#timeline-home}

La vue par défaut, qui montre toutes vos photos regroupées par date, de la plus récente à la plus ancienne. Un **curseur de défilement** sur le bord droit permet de sauter rapidement à n’importe quelle date : cliquez dessus ou faites-le glisser pour naviguer dans les grandes bibliothèques.

<Since version="1.9.0" /> Le nombre sous un titre, comme *211 photos · 17 jours*, ne compte que les jours qui ont une date : le groupe **Sans horodatage** à la fin n’est pas un jour.

#### Les plus récentes ou les plus anciennes d’abord {#photo-order}

<Since version="1.5.0" /> Pour lire vos photos comme elles se sont déroulées, par exemple des vacances du premier au dernier jour, choisissez **Plus anciennes d’abord** sous **Ordre** dans les options d’affichage (**Options d’affichage…** dans le **⋯** à droite de l’en-tête de page, ou le bouton **Options d’affichage** sur une page sans autre action). L’ordre suit la date de prise de vue, pas la date d’ajout d’une photo, et il ne change rien à vos photos ni à vos albums. Il est enregistré dans votre compte : vos autres appareils et navigateurs le suivent, et il s’applique à toutes les listes regroupées par jour :

- la chronologie et les vues Favoris, Photos, Vidéos, Captures d’écran, Documents, Masquées, Archives et Corbeille,
- vos albums et les albums partagés avec vous, les personnes, les lieux, les objets, les tags et les dossiers,
- les résultats de recherche regroupés par jour (les résultats de la recherche sémantique restent classés par pertinence),
- la chronologie d’une bibliothèque partagée et les pages publiques que vous ouvrez en étant connecté. Les visiteurs sans compte voient les pages publiques des plus récentes aux plus anciennes.

Les photos d’une même journée suivent le même ordre, et le curseur de défilement se retourne avec la liste : son sommet est votre année la plus ancienne. Les photos sans date restent à la fin dans les deux ordres. Tant que l’ordre est « plus anciennes d’abord », la ligne sous le titre de la page se termine par **Plus anciennes en premier**.

Les événements se lisent toujours du plus ancien au plus récent, comme ils se sont déroulés : sur un événement, le contrôle **Ordre** l’indique et ne peut pas être modifié.

<Since version="1.7.0" /> La vue Vidéos et les résultats de recherche ont leur propre bouton **Trier** : ils commencent dans cet ordre jusqu’à ce que vous en choisissiez un autre là, et leurs options d’affichage n’ont pas d’**Ordre**.

#### Style de la barre de défilement {#scroll-bar-style}

<Since version="1.5.0" />

Le curseur de défilement apparaît quand vous pointez le bord droit ou que vous faites défiler sur une longue distance, et va du dessous de l’en-tête au bas de la fenêtre. Choisissez son aspect sous **Barre de défilement** dans les options d’affichage (**Options d’affichage…** dans le **⋯** à droite de l’en-tête de page). Le choix est enregistré dans votre compte et s’applique à toutes les listes de photos :

- **Simple** : une piste fine avec une poignée que vous pouvez faire glisser. Une bulle à côté de la poignée indique la date où vous êtes, et les années (ou les mois) apparaissent à côté de la piste tant que vous la pointez.
- **Densité des photos** : une barre par mois, aussi large que le nombre de photos qu’il contient, de sorte que les voyages chargés et les années calmes ressortent. Un cadre marque la partie que vous regardez, et pointer une barre affiche son mois et le nombre de photos qu’elle contient. Les très longues chronologies affichent plutôt une barre par année.

Cliquez sur une étiquette d’année ou de mois pour y sauter.

<Since version="1.8.0" /> Les options d’affichage sont enregistrées au fur et à mesure que vous les modifiez. Si un tel enregistrement ne reçoit pas de réponse en 30 secondes, LibrePhotos le signale et relit vos choix enregistrés ; un choix que vous faites entre-temps est conservé.

#### Ce que la chronologie affiche {#filtering-the-timeline}

<Since version="1.9.0" /> Sous **Dans ma chronologie**, dans les **Options d’affichage** à droite de l’en-tête de page, désactivez ce que vous ne voulez pas voir chaque jour : **Photos**, **Vidéos**, **Captures d’écran** ou **Documents** (voir [Corriger une mauvaise catégorie](./photo-details.md#category)). Les photos et les vidéos ne peuvent pas être désactivées toutes les deux.

Le choix est enregistré dans votre compte au fur et à mesure que vous le modifiez, et vos autres navigateurs le suivent. Il ne s’applique qu’à la chronologie principale. Les favoris, les photos masquées, la corbeille, les albums, les dossiers, les personnes, les lieux et les pages publiques montrent toujours tout, et la recherche trouve toujours tout.

<Since version="1.9.0" /> En dessous, **Retenues uniquement** n’affiche que vos [photos retenues](#flags-and-labels), désactiver **Rejetées** masque vos photos rejetées, et une couleur n’affiche que les photos portant ce libellé (cliquez de nouveau dessus pour tout afficher). Les photos des bibliothèques que d’autres partagent avec vous n’ont ni vos drapeaux ni vos libellés : **Retenues uniquement** et une couleur les écartent.

Sélectionner toutes les photos de la chronologie ne sélectionne que ce qu’elle affiche : **Tout sélectionner** suivi de **Placer dans la corbeille** n’atteint donc jamais les captures d’écran ou les documents que vous avez désactivés.

Pour chercher des photos précises, par exemple seulement les favoris ou celles d’un seul objectif, utilisez les [filtres de recherche](./search.md#filter-without-words).

Jusqu’à la 1.8.0, la chronologie avait un bouton **Filtrer** avec **Enregistrer par défaut** à la place. Un réglage par défaut que vous y aviez enregistré est conservé ; s’il n’affiche que les favoris, les options d’affichage ont un interrupteur **Favoris uniquement** pour le désactiver.

### Favoris {#favorites}

Les photos que vous avez marquées comme favorites. Pour mettre une photo en favori, cliquez sur l’icône d’étoile dans la barre d’outils de la visionneuse (ou appuyez sur `f`), ou utilisez le menu des actions de sélection. L’étoile devient jaune dès que la note de la photo atteint la valeur **Étoiles qui font un favori** de vos paramètres utilisateur.

<Since version="1.9.0" /> Retirer un favori rend à la photo la note qu’elle avait avant d’en devenir un : une photo à 2 étoiles a de nouveau 2 étoiles. Sans note antérieure, ou si la photo est arrivée dans LibrePhotos comme favorite, la note devient 0. La remettre en favori lui rend la note qu’elle avait comme favorite : une photo à 5 étoiles venant de Lightroom ou de digiKam a donc de nouveau 5 étoiles. Si vous avez vous-même défini les étoiles entre-temps, ou si un autre programme l’a fait, LibrePhotos se fie à cette note plus récente.

Le message qui suit un changement (favoris, masquage, archivage, passage de photos en public) comporte un bouton **Annuler** pendant 8 secondes. <Since version="1.8.0" /> Annuler un changement des favoris rétablit les notes en étoiles que les photos avaient, y compris une note que seul un autre programme donne, comme « rejetée » (-1) depuis Adobe Bridge ou darktable. Une photo que vous avez notée de nouveau depuis garde sa nouvelle note, et un message l’indique. Quand le serveur ne répond pas à une annulation en 30 secondes, un message indique qu’elle n’est pas encore confirmée. Les notes en étoiles et les favoris sont enregistrés l’un après l’autre : tant que le serveur ne répond pas à l’un, le suivant attend jusqu’à 30 secondes.

#### Noter les photos avec des étoiles {#rating-photos-with-stars}

<Since version="1.4.0" /> Définissez **Comment vous marquez vos meilleures photos** sur **Étoiles** dans les [Paramètres](./settings/index.md#metadata-options) pour noter les photos de 1 à 5 étoiles au lieu de les marquer comme favorites :

- Dans la visionneuse de photos, cinq étoiles remplacent l’étoile de favori dans la barre d’outils, et sur la [page de la photo](photo-details.md#photo-page) une vignette **Note** remplace **Favori**. Cliquez sur une étoile pour définir la note, cliquez de nouveau sur la note actuelle pour l’effacer, ou appuyez sur `1` à `5` (`0` l’efface). Sur une photo que quelqu’un a partagée avec vous, les étoiles montrent la note du propriétaire et ne peuvent pas être modifiées.
- Dans la grille, une photo notée affiche sa note, par exemple **4 ★**, dans le coin supérieur droit. Les photos non notées n’affichent rien.
- Pour noter plusieurs photos, sélectionnez-les et choisissez **Définir la note** dans le menu des actions de sélection. **Définir la note** n’est pas disponible après **Tout sélectionner** : sélectionnez plutôt les photos une à une.

La note est la même note de 0 à 5 que celle lue dans les métadonnées du fichier et écrite dedans : elle correspond donc à ce qu’affichent l’application mobile et d’autres outils photo. Les photos à partir de **Étoiles qui font un favori** apparaissent toujours sur la page Favoris.

#### Photos retenues, rejetées et libellés de couleur {#flags-and-labels}

<Since version="1.9.0" /> Pour trier une séance photo comme le font Lightroom, digiKam ou darktable, chaque photo peut être **retenue** ou **rejetée**, et peut porter un libellé de couleur : rouge, jaune, vert, bleu ou violet. Ils s’ajoutent à la note, sans la remplacer.

Les commandes qui leur correspondent apparaissent d’elles-mêmes dès qu’une photo de votre bibliothèque est retenue, rejetée ou porte un libellé de couleur, par exemple depuis Lightroom ou digiKam. Avant cela, elles sont masquées ; pour les utiliser dès le début, définissez **Photos retenues et libellés de couleur** sur **Activé** sous [Paramètres > Photos](./settings/index.md#photos).

- Dans la visionneuse de photos, le bouton de drapeau à côté de la note les définit. Ou appuyez sur `Shift` + `P` pour retenir, `x` pour rejeter et `u` pour retirer le drapeau, et sur `6` à `9` pour rouge, jaune, vert et bleu ; appuyer de nouveau sur la touche du libellé actuel le retire.
- Pour marquer ou étiqueter plusieurs photos, sélectionnez-les et choisissez **Drapeau et libellé** dans le menu des actions de sélection. Cela fonctionne aussi après **Tout sélectionner**.
- Une photo rejetée reste où elle est et n’est pas placée dans la corbeille. Pour garder les photos rejetées hors de vue, désactivez **Rejetées** dans [ce que la chronologie affiche](#filtering-the-timeline).

Les drapeaux et les libellés sont lus dans le fichier de la photo et réécrits dedans comme la note (voir [Métadonnées EXIF et XMP](./exif-data.md#what-librephotos-writes)). Vous seul les voyez : les personnes avec lesquelles vous partagez des photos ne les voient pas.

### Masquées {#hidden}

Les photos que vous avez masquées. Masquer une photo la retire de toutes les vues (la chronologie, les albums, les personnes, les lieux, la recherche et les dossiers) sans la supprimer ; cette page est le seul endroit où elle apparaît encore. Pour masquer des photos, sélectionnez-les et choisissez **« Masquer »** dans le menu des actions de sélection. Pour garder une photo dans vos albums mais hors de la chronologie, archivez-la plutôt (voir [Masquée ou archivée ?](#hidden-or-archived)).

### Archives {#archive}

<Since version="1.4.0" /> Les photos que vous avez archivées. Archiver une photo la retire de la chronologie principale et des [Souvenirs](./memories.md), et rien d’autre : elle reste dans ses albums, sur les pages des personnes et des lieux, dans les dossiers et dans la recherche. Utilisez-le pour les photos que vous avez classées dans des albums et devant lesquelles vous ne voulez plus passer en faisant défiler, ou pour les reçus et autres photos que vous voulez garder sans les voir tous les jours.

- Pour archiver des photos, sélectionnez-les et choisissez **Archiver** dans le menu des actions de sélection (le bouton ⋮). **Désarchiver** dans le même menu les remet dans la chronologie. Les deux fonctionnent aussi après **Tout sélectionner**.
- Dans la visionneuse de photos, **Archiver la photo** dans le **⋮** (**Plus d’actions**), ou la touche `a`, archive la photo que vous regardez, ou la désarchive. Sur la [page de la photo](photo-details.md#photo-page), elle se trouve sous **Plus**.
- Ouvrez la page Archives depuis le menu déroulant de l’en-tête Photos (après **Masquées**) ou en cherchant « Archives » avec `Ctrl` + `k`. Elle a le même [filtre de médias](#media-filter) que la page Masquées.
- Dans les albums, la recherche et les autres vues, une photo archivée porte une petite marque d’archive dans son coin supérieur droit, pour que vous voyiez pourquoi elle n’est pas dans votre chronologie.

#### Masquée ou archivée ? {#hidden-or-archived}

| Où la photo apparaît | Archivée | Masquée |
| --- | --- | --- |
| Chronologie (Photos) | Non | Non |
| Souvenirs | Non | Non |
| Albums, événements | Oui | Non |
| Personnes, lieux, objets, tags | Oui | Non |
| Recherche | Oui | Non |
| Dossiers | Oui | Non |
| Favoris, Vidéos, Captures d’écran et les autres vues de cette page | Oui | Non |
| Sa propre page | Archives | Masquées |

Une photo peut être à la fois masquée et archivée ; elle est alors masquée, et n’apparaît que sur la page Masquées jusqu’à ce que vous la réaffichiez. Ni l’un ni l’autre ne supprime la photo ni ne modifie son fichier.

### Ajoutés récemment {#recently-added}

N’affiche que votre dernier lot d’imports : les photos dont la date d’*ajout* tombe le même jour calendaire que la photo la plus récemment ajoutée de votre bibliothèque. Elles apparaissent dans une seule grille à plat sous une ligne **« Ajouté le … »** dans l’en-tête de la page ; il n’y a pas de regroupement par jour. Les imports plus anciens n’y figurent pas : utilisez la chronologie pour parcourir toute votre bibliothèque. Avec un [filtre de médias](#media-filter), la page affiche le dernier jour où une photo correspondante a été ajoutée, par exemple le dernier jour où vous avez importé des vidéos.

<Since version="1.8.0" /> Avec une base de données SQLite, la page s’ouvre aussi quand plus d’environ 32 000 photos ont été ajoutées ce jour-là, par exemple après la première analyse d’une grande bibliothèque.

### Photos uniquement {#photos-only}

N’affiche que les photos fixes, en écartant toutes les vidéos.

### Vidéos uniquement {#videos-only}

N’affiche que les fichiers vidéo, en écartant toutes les photos fixes.

<Since version="1.7.0" /> Le bouton **Trier** de l’en-tête choisit l’ordre : **Plus récents d’abord** ou **Plus anciens d’abord** pour les jours, qui commencent selon votre [ordre des photos](#photo-order), ou **Fichiers les plus lourds d’abord** et **Fichiers les plus légers d’abord**. Les ordres par taille listent les vidéos selon la taille de leur fichier, sous forme d’une liste à plat au lieu de groupes par jour, et chaque vignette affiche la taille du fichier, pratique pour trouver les vidéos qui prennent le plus de place. Au plus 1 000 des vidéos les plus lourdes ou les plus légères sont listées, et quand il y en a davantage, le nombre sous le titre l’indique (*4 250 vidéos · les 1 000 plus lourdes affichées*). <Since version="1.8.0" /> **Sélectionner les photos chargées** ne sélectionne alors que les vidéos listées, et la barre de sélection indique *1 000 sur 4 250 sélectionnées*. Tant qu’il n’y a pas de vidéos, la page n’affiche pas de bouton **Trier**. Comme c’est le bouton Trier qui décide, les options d’affichage de la vue Vidéos n’ont pas d’**Ordre**.

### Captures d’écran et documents {#screenshots-and-documents}

**Captures d’écran** liste les photos détectées ou marquées comme captures d’écran. **Documents** liste les photos de tickets de caisse, de lettres, de formulaires et d’autres papiers (voir [Documents](./text-recognition.md#documents)). Ouvrez-les depuis la palette de commandes (`Ctrl+K`), ou choisissez-les sous **Type** dans les [filtres de recherche](./search.md#the-filter-bar). <Since version="1.9.0" /> Jusqu’à la 1.8.0, Photos, Vidéos, Captures d’écran et Documents figuraient aussi dans le menu du titre de la page. Quand une photo est dans la mauvaise, changez sa [catégorie](./photo-details.md#category).

:::note
<Since version="1.4.0" /> Cela s’applique à la page Documents.
:::

### Filtrer une liste par type de média {#media-filter}

Ajoutés récemment, Masquées, Archives et Corbeille ont un bouton de média dans l’en-tête de la page. Il nomme ce que la page affiche : **Tous les médias**, **Photos uniquement**, **Vidéos uniquement**, **Captures d’écran uniquement** ou **Documents uniquement**. Cliquez dessus pour en choisir un autre. Tant qu’un filtre est actif, le bouton est mis en évidence, l’en-tête indique ce que la page affiche, et **Tout afficher** à côté revient à tous les médias. Sur un téléphone, le bouton est une icône avec un point tant qu’un filtre est actif.

<Since version="1.9.0" /> Sur les favoris, les albums, les personnes, les lieux, les objets, les tags et les dossiers, utilisez plutôt l’icône de filtre du champ de recherche : elle [recherche uniquement dans cette page](./search.md#filter-without-words), par type, appareil photo, date et plus encore. Jusqu’à la 1.8.0, ces pages avaient aussi le bouton de média.

Le choix fait partie de l’adresse de la page (par exemple `?media=videos`) : il survit à un rechargement et peut être mis en favori dans le navigateur. Chaque page commence avec tous les médias : [ce que la chronologie affiche](#filtering-the-timeline) ne s’y applique jamais.

Sélectionner toutes les photos d’une liste filtrée ne sélectionne que ce qu’elle affiche. Dans la Corbeille, filtrez sur **Vidéos uniquement**, puis **Tout sélectionner** et **Supprimer définitivement** supprime les vidéos de la corbeille et laisse toutes les autres photos dans la corbeille.

### Sans horodatage {#without-timestamp}

Les photos qui n’ont pas de date et d’heure dans leurs métadonnées EXIF. Utile pour trouver et corriger les photos dont l’horodatage manque.

<Since version="1.4.0" /> Pour leur donner une date, sélectionnez-les et choisissez **Modifier les informations → Modifier la date et l’heure…** dans le menu des actions de sélection, puis **Définir** (voir [Changer la date de plusieurs photos](photo-details.md#changing-the-date-of-many-photos)).

### Sans localisation {#without-location}

<Since version="1.4.0" />

Les photos qui n’ont pas de coordonnées GPS, les plus anciennement ajoutées d’abord. Ouvrez une photo et définissez son lieu depuis la section [Localisation](photo-details.md#location) de la barre latérale des détails ; dès qu’elle a des coordonnées, elle quitte cette vue. Une photo dont les coordonnées n’ont pas pu être converties en nom de lieu a quand même une localisation : elle n’est donc pas listée ici.

Pour donner un même lieu à plusieurs d’entre elles, sélectionnez-les et choisissez **Modifier les informations → Définir la localisation…** dans le menu des actions de sélection (voir [Définir le lieu de plusieurs photos](./places.md#setting-the-location-of-many-photos)). **Tout sélectionner** atteint chaque photo de la page, pas seulement celles chargées jusqu’ici.

### Hors album {#not-in-an-album}

<Since version="1.4.0" />

Vos photos qui ne sont dans aucun de vos propres albums, les plus récentes d’abord, pour voir ce qu’il reste à classer. Un album qu’un autre utilisateur partage avec vous ne compte pas : une photo à vous qui n’est que dans son album apparaît quand même ici. Les photos masquées et celles de la corbeille sont écartées.

Ouvrez-la depuis la palette de commandes (`Ctrl+K`, « hors album »), ou choisissez **Hors album** sous **Type** dans les [filtres de recherche](./search.md#the-filter-bar). <Since version="1.9.0" /> Jusqu’à la 1.8.0, cette vue, **Sans horodatage** et **Sans localisation** figuraient aussi dans le menu du titre de la page. Sélectionnez des photos et ajoutez-les à un album depuis les actions de sélection ; elles quittent la liste dès qu’elle s’actualise. **Tout sélectionner** atteint chaque photo de la page, pas seulement celles chargées jusqu’ici.

### Mes photos publiques {#my-public-photos}

Les photos que vous avez marquées comme visibles publiquement, accessibles à l’adresse de votre profil public.

### Dossiers {#folders}

Parcourez vos photos selon la structure de dossiers du système de fichiers. La vue racine affiche les sous-dossiers de votre dossier d’analyse, chacun avec le nombre de photos qu’il contient (y compris les photos des sous-dossiers imbriqués). Cliquez sur un dossier pour voir ses photos et ses sous-dossiers. Seuls les dossiers qui contiennent des photos indexées sont listés : les dossiers vides, masqués (dont le nom commence par `.`) ou pas encore analysés n’apparaissent pas.

---

## Versions précédentes {#earlier-versions}

En quoi les anciennes versions différaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.8.0**

- [Favoris](#favorites) : retirer un favori mettait toujours la note à 0.

**Jusqu’à la 1.7.0**

- [Favoris](#favorites) : une photo à 5 étoiles que vous retiriez des favoris puis y remettiez revenait avec juste assez d’étoiles pour être un favori.
- [Ajoutés récemment](#recently-added) : avec une base de données SQLite, la page affichait une erreur quand plus d’environ 32 000 photos étaient ajoutées le même jour.

**Jusqu’à la 1.6.0**

- [Boutons de l’en-tête de page](#header-buttons) : sur une tablette, ou dans une fenêtre étroite avec la barre latérale ouverte, le titre était réduit à quelques lettres par ligne.

**Jusqu’à la 1.4.0**

- [Les plus récentes ou les plus anciennes d’abord](#photo-order) : toutes les listes allaient des plus récentes aux plus anciennes.

**Jusqu’à la 1.3.0**

- [Archives](#archive) : les photos ne pouvaient pas être archivées.
