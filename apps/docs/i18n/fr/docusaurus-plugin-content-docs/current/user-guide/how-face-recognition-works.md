---
title: "Comment fonctionne la reconnaissance faciale"
description: "Comment LibrePhotos trouve les visages dans les photos et les vidéos, les regroupe et propose des noms."
---

Vous n’avez pas besoin de cette page pour nommer des personnes. Elle explique, étape par étape, ce que LibrePhotos fait de vos photos. Pour nommer des personnes, commencez par [Reconnaissance faciale](face-recognition.md).

## Détection des visages {#face-detection}

Les visages sont détectés avec [InsightFace](https://github.com/deepinsight/insightface). Son détecteur (SCRFD) trouve les visages de chaque photo et renvoie un cadre pour chaque visage qu’il voit. Il remplace les anciens détecteurs dlib : il n’y a donc plus de choix séparé `hog` / `cnn`, un seul détecteur est utilisé pour tout le monde.

Les photos qui portent déjà des régions de visage XMP `RegionInfo` dans le fichier ou dans son fichier XMP associé, par exemple écrites par digiKam, Lightroom ou XnView, sont lues en premier. Toute région marquée `Type="Face"` avec des coordonnées utilisables est reprise telle quelle, et si la région porte un `Name`, la personne correspondante est créée et le visage est étiqueté automatiquement. Le détecteur InsightFace examine ensuite quand même la photo, car les autres gestionnaires de photos ne stockent généralement des régions que pour les visages que quelqu’un y a étiquetés. Un visage détecté qui chevauche une région est le même visage : il n’est pas ajouté une seconde fois, et il donne à ce visage son embedding ArcFace. Tous les autres visages détectés sont ajoutés comme d’habitude. Les régions sans détection qui les chevauche reçoivent leur embedding lors de la prochaine formation ou réanalyse, de sorte que le regroupement et la classification fonctionnent normalement avec elles.

<Since version="1.7.0" /> Une photo dont le fichier n’est plus connu, par exemple dont le fichier a été supprimé pendant l’analyse des visages, reçoit les visages que le détecteur trouve dans sa miniature ; ses régions de visage ne sont pas lues.

<Since version="1.5.0" /> Le détecteur enregistre chaque visage qu’il trouve, sauf si vous définissez une taille **Ignorer les petits visages** dans [Paramètres](./settings/index.md#face-options) → Personnes, objets et recherche → Avancé : les visages dont la hauteur est inférieure à cette part du plus petit côté de la photo sont alors ignorés lors des nouvelles analyses. Les régions de visage venant du fichier sont toujours conservées.

## Visages dans les vidéos {#faces-in-videos}

<Since version="1.5.0" /> Une vidéo n’est pas lue seulement sur sa première image, celle que montre sa miniature. L’analyse des visages lit aussi jusqu’à 8 images réparties de 5 % à 95 % de la vidéo (une par seconde au plus, donc un clip court en a moins) et y cherche des visages. Une personne vue dans plusieurs images reçoit un seul visage pour la vidéo, le plus grand trouvé : un visage qui ressemble à un visage que la vidéo a déjà (celui de sa première image, ou un visage trouvé par une analyse précédente) est la même personne et n’est pas ajouté une seconde fois. La vidéo apparaît ensuite dans l’album de cette personne dès que le visage est étiqueté ou reconnu. Les vidéos de moins de 2 secondes, ou dont l’analyse n’a pas pu lire la durée, sont lues sur leur première image seulement, comme avant.

La lecture des images coûte quelques secondes par vidéo, et au plus deux minutes pour une longue vidéo. Pour n’analyser les vidéos que sur leur première image, désactivez **Visages dans les vidéos** sous **Détection des visages** dans la carte Fonctionnalités (voir [Fonctions activables](./feature-toggles.md#site-settings-switches)).

### Ouvrir une vidéo à l’endroit où un visage apparaît {#open-a-video-where-a-face-appears}

<Since version="1.5.0" /> Un visage trouvé dans une image ultérieure affiche son moment dans la vidéo, par exemple **▶ 0:42**, dans le coin de sa vignette sur la page Visages. Ouvrir la photo à partir de ce visage (**Afficher la photo**) lance la vidéo une seconde avant ce moment, et une note au-dessus de la vidéo l’indique pendant quelques secondes : « Démarré à 0:42, là où apparaît Anna », avec un bouton **Lire depuis le début**. Sur la page d’une personne, une vidéo où la personne apparaît plus tard affiche ce moment dans le coin de sa vignette et s’ouvre là aussi. <Since version="1.8.0" /> Depuis la page Visages, la vidéo s’ouvre désormais en pause sur la seconde du visage, avec le visage signalé (voir [Vérifier un visage sur sa photo](face-suggestions.md#check-a-face-on-its-photo)), et **Lire depuis le début** la lit à partir de 0:00. Une vidéo ouverte ailleurs, depuis la chronologie ou un album, démarre à 0:00 comme avant.

Dans la liste **Personnes** de la barre latérale, un visage venant d’une image ultérieure a un bouton de temps à côté de son nom : cliquez dessus pour lire la vidéo à partir de là. Si la vidéo est en cours de conversion pendant sa lecture (voir [Se déplacer dans les vidéos](./photo-viewer.md#seeking-in-videos)), le lecteur ne peut pas avancer ; la note indique alors où se trouve le visage et que la vidéo ne peut être lue que depuis le début.

Un visage venant d’une image ultérieure a sa vignette et son embedding issus de l’analyse, puisque l’image elle-même n’est pas conservée : **Trouver plus de photos de ces personnes** ne l’encode pas de nouveau, une vignette disparue n’est pas redécoupée, et **Écrire les noms des personnes dans vos fichiers photo** ne l’écrit pas dans la vidéo comme région de visage, car son cadre se trouve dans une autre image que celle que d’autres applications montreraient.

## Qualité des visages {#face-quality}

Pour l’instant, quelles que soient les méthodes de détection utilisées, certains visages détectés ne sont pas de vrais visages. L’utilisateur doit les supprimer à la main. À l’avenir, nous aurons un nouveau classificateur qui détermine s’il s’agit d’un visage et avec quelle probabilité.

<Since version="1.9.0" /> Chaque visage conserve trois mesures qui aident à distinguer les vrais visages des fausses détections, des inconnus à l’arrière-plan et des mauvaises vignettes :

- **Confiance du détecteur** : à quel point le détecteur de visages était sûr que son cadre contient un visage, de 0,5 (le minimum qu’il conserve) à 1. Les visages avec une valeur faible ne sont souvent pas des visages du tout. Chaque modèle de reconnaissance faciale a son propre détecteur, qui note différemment : ne comparez donc cette valeur qu’entre des visages trouvés avec le même modèle.
- **Netteté** : à quel point la vignette du visage est nette, mesurée comme la variance du laplacien de la vignette en gris, ramenée à 112 × 112 pixels. Les visages flous ou hors de la zone de netteté obtiennent des valeurs faibles, tout comme les très petits visages, dont les vignettes sont agrandies à cette taille. Elle n’a pas de limite supérieure.
- **Taille relative** : la hauteur du visage en proportion du plus petit côté de la photo, la même mesure que **Ignorer les petits visages** : 0,04 correspond à un visage haut de 4 % de ce côté. Un visage sur une photo en portrait peut être plus haut que la photo n’est large, donc la valeur peut dépasser 1.

La page Visages ne les affiche pas et ne permet pas encore de trier selon elles. La liste des visages de l’API les renvoie avec chaque visage (`det_score`, `sharpness` et `relative_size` sur `GET /api/faces/`, vides quand un visage n’en a pas).

Les visages trouvés avant la 1.9.0 n’ont d’abord aucune des trois. Une fois après la mise à jour, la tâche **Mesurer les visages** donne à chaque visage qui n’en a pas sa netteté et sa taille relative, à partir de sa vignette et de son cadre, sans le service de visages (voir [Mesurer les visages](./job-system.md#measure-faces)). La confiance du détecteur nécessite le détecteur : [Réanalyser les visages](face-recognition.md#re-scan-faces), ou **Détecter à nouveau les visages** pour certaines photos, la donne à chaque visage qu’elle retrouve, et après un changement de modèle de reconnaissance faciale, elle remplace là la confiance du modèle précédent. Un visage lu à partir des régions de visage de votre fichier reçoit la confiance de la détection au même endroit, et un visage que vous avez dessiné reçoit la confiance du visage trouvé dans votre cadre. Un cadre conservé tel que vous l’avez dessiné n’en a pas tant qu’une analyse ultérieure de la photo n’y trouve pas un visage. Un visage trouvé dans une image ultérieure d’une vidéo a sa taille relative dans cette image ; un visage trouvé avant la 1.9.0 n’en reçoit pas, car l’image n’est pas conservée.

Faire pivoter ou retoucher une photo mesure de nouveau la taille relative de chaque visage sur la nouvelle image, et de nouvelles vignettes d’une autre taille mais de même forme la conservent. Quand les vignettes d’une photo sont refaites dans une autre forme sans retouche, ses cadres de visage restent où ils étaient et leur taille relative est effacée.

## Reconnaissance faciale {#face-recognition}

Crée un embedding [ArcFace](https://github.com/deepinsight/insightface) de 512 dimensions pour chaque visage détecté, ce qui permet de comparer les visages entre eux. Vous pouvez choisir le modèle utilisé dans **Administration → Paramètres du site → Modèle de reconnaissance faciale** : les petits packs (comme `buffalo_sc`, par défaut) sont plus rapides et plus légers, tandis que les plus grands (`buffalo_l`, `antelopev2`) sont plus précis mais utilisent plus de mémoire.

:::warning Changer de modèle plus tard
Changer de modèle n’affecte que les visages qui n’ont pas encore d’embedding. Les visages déjà encodés gardent l’embedding produit par le modèle précédent : **Trouver plus de photos de ces personnes** ne réencode que les visages qui n’ont pas encore d’embedding, et **Réanalyser les visages** ignore les visages qui chevauchent des visages déjà enregistrés. Les embeddings de packs InsightFace différents ne sont pas comparables, même s’ils ont tous 512 dimensions : tant que tous les visages ne sont pas réencodés, le regroupement et la classification mélangent donc deux espaces d’embedding. Pour changer complètement de pack aujourd’hui, vous devez supprimer les visages concernés et les réanalyser.
:::

:::note Mise à jour depuis une ancienne version
Les anciennes versions de LibrePhotos utilisaient dlib avec des encodages de 128 dimensions. Quand vous passez au moteur ArcFace, ces anciens encodages et les groupes de visages existants sont effacés automatiquement, car ils ne sont pas compatibles avec les nouveaux embeddings de 512 dimensions. Lancez simplement une fois **Trouver plus de photos de ces personnes** / **Réanalyser les visages** et vos visages seront réencodés avec le nouveau modèle.
:::

## Regroupement des visages {#face-clustering}

Le regroupement résout le problème d’un système qui n’a pas encore de personnes étiquetées. Les utilisateurs obtiennent des groupes qu’ils peuvent nommer, au lieu de parcourir de nombreux visages pour les nommer. Le regroupement est stable : vous obtenez les mêmes groupes si vous fournissez les mêmes données. Les étiquettes ne sont pas transmises à l’algorithme de regroupement lui-même : les encodages sont regroupés de la même façon quels que soient les visages que vous avez déjà nommés. Elles modifient toutefois les groupes obtenus : tout groupe qui contient au moins un visage étiqueté est divisé en un groupe par personne étiquetée, au lieu de produire un nouveau groupe inconnu que vous auriez à nommer.

Si vous voulez changer la façon dont le regroupement lui-même est fait, ajoutez des images, supprimez les mauvais visages, ou modifiez les réglages de regroupement sous **[Paramètres](./settings/index.md#face-options) → Personnes, objets et recherche → Avancé** :

- **Visages pour former un groupe** (par défaut **Auto**) : le plus petit groupe que l’algorithme traitera comme un ensemble. **Auto** s’applique aussi quand la valeur enregistrée est 0 ou 1, et passe de 2 à 4, 8 puis 16 quand votre bibliothèque dépasse 1 000, 10 000 et 100 000 visages encodés.
- **Sévérité des groupes** (par défaut **1**) : le degré de prudence du regroupement ; une valeur plus élevée est plus prudente et laisse plus de visages sans groupe.
- **Réunir les groupes qui semblent être la même personne** (par défaut **0,95**, affiché « Normal ») : la facilité avec laquelle des groupes voisins sont fusionnés ; une valeur plus élevée fusionne plus de groupes. Le regroupement compare des encodages de visages ramenés à la longueur 1 : deux visages sont donc distants de 0 à 2, et deux photos d’une même personne d’environ 0,9. De **Petit** à **Très élevé** (0,9 à 1,05), on fusionne de plus en plus de groupes d’une même personne ; **Très élevé** peut aussi mettre des sosies, comme des frères et sœurs, dans un même groupe.

<Since version="1.8.0" /> Sur une grande bibliothèque, **Rechercher les visages similaires** et la tâche **Trouver plus de photos des personnes que vous avez nommées** qui la suit se terminent désormais dans la mémoire dont un worker d’arrière-plan peut disposer.

Parmi les étapes qui pourraient améliorer le regroupement, on peut combiner des visages très semblables, par exemple issus d’un enregistrement en série ou d’une séance photo, pour éviter que trop de petites images soient regroupées.

## Fusion des groupes de visages {#face-cluster-merging}

Nous pourrions entraîner un classificateur à fusionner des visages à partir des décisions de fusion précédentes, ce qui pourrait améliorer encore les groupes.

## Classification des visages {#face-classification}

La classification associe les visages inconnus aux personnes déjà connues. Contrairement au regroupement (qui regroupe tous les visages à partir de zéro), la classification respecte vos étiquettes précédentes et essaie seulement d’associer les visages aux personnes que vous avez déjà identifiées. Elle est donc beaucoup plus précise pour les grands jeux de données où la plupart des personnes sont déjà connues. Vous pouvez filtrer entre les résultats de regroupement et de classification sur la page Visages (**Tout le monde** ou **Personnes que vous avez nommées** dans son **Filtrer**), et voir la probabilité d’étiquette de chaque visage déduit. Les probabilités de classification sont enregistrées à côté des probabilités de regroupement, de sorte que vous pouvez comparer les deux approches.

## Noms venant d’autres utilisateurs {#shared-names}

<Since version="1.10.0" /> Quand un autre utilisateur [partage ses noms](./sharing.md#sharing-names) avec vous, LibrePhotos compare vos visages sans nom aux personnes qu’il a nommées. Cela se passe sur votre serveur, et vous ne voyez un nom que s’il correspond à l’une de vos propres photos.

- Un visage qui est clairement la même personne reçoit la suggestion, même si c’est votre seule photo d’elle.
- Un visage moins net la reçoit quand le [groupe](#face-clustering) où il se trouve ressemble à cette personne et que le visage lui-même n’est pas trop différent.
- Les personnes que vous avez nommées vous-même sont laissées de côté. Pas celles que vous avez nommées par un **Oui** : les autres visages sous ce nom restent jusqu’à votre réponse. Vos propres suggestions passent en premier.
- Les visages ne sont comparés que si le même modèle de reconnaissance faciale a produit les deux embeddings. Après un changement de modèle, les anciens visages ne reçoivent pas de noms partagés tant que vous ne les avez pas supprimés et réanalysés (voir l’avertissement sous [Reconnaissance faciale](#face-recognition)).

Les limites sont strictes, car un inconnu avec un mauvais nom est pire qu’une suggestion manquante. Dans un test avec des photos publiques, environ 99 % des visages ont reçu le bon nom et environ 1 inconnu sur 2 000 un mauvais. Des parents qui se ressemblent et de jeunes enfants peuvent être confondus plus souvent : rien ne reçoit donc de nom sans votre **Oui**.

Un nouveau nom arrive environ une minute après avoir été donné, et les nouvelles photos sont comparées dès que leurs visages sont trouvés. **Trouver plus de photos de ces personnes** n’est nécessaire dans aucun des deux cas.

## Versions précédentes {#earlier-versions}

En quoi les anciennes versions différaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.7.0**

- [Regroupement des visages](#face-clustering) : l’enregistrement des groupes chargeait d’un coup tous les visages du groupe des visages qui ne rentraient dans aucun groupe, souvent la plupart des visages de la bibliothèque. Sur une bibliothèque d’environ 200 000 visages, le worker était donc arrêté pour dépassement de sa limite de mémoire après des heures de regroupement, et la tâche échouait un jour plus tard avec « Job made no progress for 24 hours » ([#3257](https://github.com/LibrePhotos/librephotos/issues/3257)). Sur l’application Windows et les autres installations SQLite, la même étape échouait avec « too many SQL variables » dès que ce groupe contenait plus de 32 766 visages.

**Jusqu’à la 1.6.0**

- [Détection des visages](#face-detection) : une photo dont le fichier n’était plus connu faisait échouer l’analyse des visages et était réessayée à chaque exécution.

**Jusqu’à la 1.4.0**

- [Visages dans les vidéos](#faces-in-videos) : seule la première image d’une vidéo était lue. Après la mise à jour, la prochaine analyse des visages (après une analyse des photos, ou **Analyser les visages** sur la page Bibliothèque) lit une fois les autres images de chaque vidéo ; les visages que les vidéos ont déjà restent tels quels.

**Jusqu’à la 1.3.0**

- [Détection des visages](#face-detection) : une photo avec ne serait-ce qu’une région de visage n’était pas du tout donnée au détecteur, donc les autres personnes qu’elle contenait n’étaient jamais trouvées, pas même par **Réanalyser les visages**. Lancez une fois **Réanalyser les visages** après la mise à jour pour les trouver.
- [Détection des visages](#face-detection) : les régions de visage d’une photo HEIC ou AVIF dont l’orientation EXIF diffère de la rotation propre au fichier (par exemple une photo tournée avec **Enregistrer dans le fichier multimédia** dans une version antérieure) étaient lues, et écrites, dans la mauvaise partie de la photo.
