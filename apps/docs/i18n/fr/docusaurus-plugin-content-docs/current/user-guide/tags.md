---
title: "Tags"
description: "Mettez vos propres tags sur des photos, renommez-les, fusionnez-les et supprimez-les, et laissez LibrePhotos trouver plus de photos pour un tag."
---

Les tags, c’est vous qui les saisissez : un nom de lieu, un projet, « à imprimer », tout ce qui vous sert à trier. Une photo peut en porter autant que vous voulez.

## Taguer une sélection {#tagging-a-selection}

Partout où vous pouvez sélectionner des photos (la chronologie, un résultat de recherche, une personne, un lieu, un objet ou un album d’utilisateur, ou un dossier), vous pouvez taguer toute la sélection d’un coup :

1. Sélectionnez les photos et vidéos que vous voulez taguer.
2. Appuyez sur **`t`**, ou ouvrez le menu **+** (**Ajouter à un album ou à des tags**) dans la barre de sélection et cliquez sur **Tags**.
3. Saisissez les tags, en séparant plusieurs tags par une virgule. Les suggestions se resserrent pendant que vous tapez (les tags qui *commencent* par ce que vous avez tapé viennent en premier, donc une ou deux lettres suffisent généralement), et tout ce qui est nouveau est créé pour vous.
4. Cliquez sur **Ajouter des tags** (ou appuyez sur Entrée dans une zone vide).

Chaque tag de la zone est appliqué à chaque photo de la sélection. Le tagging est additif : il ne retire jamais un tag qu’une photo a déjà.

**Tout sélectionner** fonctionne aussi : avec toute la vue sélectionnée, les tags s’appliquent à tout ce que contient la vue actuelle, quels que soient ses filtres (y compris le sélecteur Photos / Vidéos), moins les photos que vous avez décochées. C’est une seule requête pour toute la bibliothèque plutôt qu’une par photo, donc cela reste rapide sur une grande bibliothèque.

:::note
`t` est utilisé à la place de Ctrl+T parce que les navigateurs réservent Ctrl+T pour ouvrir un nouvel onglet et qu’une page web ne peut pas l’intercepter.
:::

## Taguer une seule photo {#tagging-one-photo}

Ouvrez une photo et utilisez la section **Tags** de la [barre latérale](./viewing-photos.md) : le bouton en forme de crayon ouvre le même éditeur à virgules, et ici il ajoute comme il retire : ce que vous laissez dans la zone est ce que la photo a au final. Cliquez sur un badge de tag pour aller à l’album de ce tag. Un tag venu des mots-clés du fichier y porte une petite icône de fichier ; voir [Tags](./photo-details.md#tags).

## Renommer, fusionner et supprimer des tags {#renaming-merging-and-deleting-tags}

Sur la page Albums, cliquez sur la carte **Tags** sous **Collections**. Le menu à trois points de n’importe quel tag propose :

- **Renommer** : le tag garde ses photos.
- **Fusionner** : choisissez un autre tag à intégrer à celui-ci ; ses photos passent dans celui-ci et il est supprimé.
- **Supprimer** : supprime le tag. Vos photos ne sont pas touchées.

<Since version="1.8.0" /> Une modification de tag qui s’exécute pendant que quelqu’un d’autre modifie les mêmes tags attend celle-ci : une photo ajoutée à un tag pendant qu’il est fusionné se retrouve dans le tag dans lequel vous fusionnez, ou l’ajout échoue parce que ce tag n’existe plus ; un renommage pendant l’ajout de photos conserve le nombre de photos du tag ; et renommer un tag qui vient d’être fusionné échoue au lieu de le ramener vide.

<Since version="1.4.0" /> Avec [Écrire les modifications dans les fichiers](./settings/index.md#metadata-options) activé, les tags sont écrits dans les fichiers comme mots-clés, donc renommer, fusionner ou supprimer change aussi le mot-clé dans les fichiers de chaque photo qui porte le tag, en arrière-plan. Taguer une sélection ou une seule photo écrit de la même façon.

:::note
Les tags sont propres à chaque utilisateur : deux comptes peuvent chacun avoir un tag appelé `holiday` sans voir celui de l’autre.
:::

Un tag survit à ses photos. Mettre à la corbeille, masquer ou supprimer la dernière photo qui portait un tag laisse le tag en place : il reste dans la liste des Tags avec une vignette de remplacement pour que vous puissiez encore le renommer ou le supprimer, et sa propre page indique qu’il est vide. C’est voulu : vous pouvez très bien vouloir créer un tag avant que quoi que ce soit ne le porte, et supprimer des photos ne doit jamais supprimer des tags en silence.

:::caution
Un tag que vous ajoutez dans LibrePhotos n’est réécrit dans le fichier image que si [Écrire les modifications dans les fichiers](./settings/index.md#metadata-options) est activé. Sinon, il n’existe que dans la base de données de LibrePhotos. Un tag qui *vient* des mots-clés d’un fichier reste dans ce fichier.
:::

## Trouver plus de photos pour un tag (tags intelligents) {#smart-tags}

<Since version="1.9.0" /> Un tag peut apprendre ce que ses photos ont en commun et en trouver d’autres : une espèce d’oiseau, votre ancien appartement, la salle d’escalade. Cela fonctionne pour tout ce que vous pouvez montrer avec quelques photos, dans n’importe quelle langue, parce que vous nommez vous-même le tag ; il n’a pas besoin d’un mot que OpenCLIP connaît.

1. Taguez quelques photos qui montrent clairement ce que vous voulez dire. Une suffit pour commencer ; cinq ou plus fonctionnent beaucoup mieux.
2. Ouvrez le tag (page Albums, carte **Tags**) et cliquez sur **Trouver plus** dans son en-tête (l’icône d’étincelles sur un téléphone).
3. LibrePhotos ouvre en grand la photo qui ressemble le plus aux photos du tag, et demande **Cette photo appartient-elle à ce tag ?** Cliquez sur **Appartient** (ou appuyez sur **c**) ou sur **Pas celle-ci** (**x**) : votre réponse est enregistrée aussitôt et la photo suivante s’ouvre. Utilisez les flèches pour en passer une. Une série compte jusqu’à 30 photos ; fermez la visionneuse pour arrêter plus tôt.
4. Les photos qui appartiennent rejoignent le tag. À la fin de la série, **Nouvelle série** montre de nouvelles suggestions qui apprennent de toutes vos réponses, donc répétez quelques séries : chacune est meilleure.

À partir de cinq photos dans le tag, LibrePhotos entraîne un petit classificateur pour le tag et montre son degré de certitude à côté de la question. À la fin d’une série, vous pouvez alors activer **Ajouter automatiquement les photos correspondantes** : le tag ajoute toutes les photos dont il est assez sûr, maintenant et après chaque analyse, si bien que les nouvelles photos de votre martin-pêcheur sont taguées sans vous. L’interrupteur s’active une fois que vous avez répondu à une série de suggestions et marqué au moins une photo avec ✗ : votre ✗ sur les sosies, comme d’autres oiseaux, est ce qui apprend au tag la différence. **Strict**, **Équilibré** et **Souple** règlent le degré de certitude requis. Il n’ajoute que les photos dont il est sûr : dans des tests sur une vraie bibliothèque, une poignée par tag, neuf sur dix correctes, tandis que deux ou trois séries de **Trouver plus** ont trouvé la plupart des autres. **Souple** ajoute aussi les quasi-réussites. Une photo que vous avez marquée comme non correspondante, ou que vous avez retirée vous-même du tag, n’est plus jamais ajoutée ; une photo que vous avez ajoutée vous-même n’est jamais retirée. Les photos que le tag a ajoutées tout seul sont exclues de ce dont il apprend, et le rendre plus strict plus tard retire de nouveau celles qui ne remplissent plus les conditions.

Les tags intelligents apprennent à partir des représentations d’images que LibrePhotos stocke déjà pour la recherche, donc ils n’ont besoin d’aucun téléchargement supplémentaire et s’entraînent en un instant, sur votre serveur ; rien ne le quitte. Ils ont besoin que la [recherche sémantique](./search.md) ait analysé vos photos, et fonctionnent aussi bien que le modèle de recherche sait distinguer vos photos : des sujets très semblables (deux rapaces de même taille et de même couleur) demandent plus d’exemples, et quelques séries de réponses.

<Since version="1.9.0" /> Pour les animaux et les plantes, un administrateur peut ajouter le [pack nature](./feature-toggles.md#nature-pack) : un second modèle qui distingue les espèces, par exemple un faucon d’une buse. Un tag de photos d’animaux ou de plantes l’utilise alors tout seul.

Un tag intelligent est un tag ordinaire partout ailleurs : dans la recherche, la liste des Tags et, avec [Écrire les modifications dans les fichiers](./settings/index.md#metadata-options) activé, comme mot-clé dans les fichiers des photos que vous avez ajoutées. Les photos qu’il a ajoutées tout seul ne sont pas écrites dans les fichiers : une supposition dans un fichier reviendrait comme un tag que vous avez défini vous-même après la prochaine analyse.

---

## Versions antérieures {#earlier-versions}

Comment les anciennes versions différaient, de la plus récente à la plus ancienne.

**Jusqu’à 1.7.0**

- [Renommer, fusionner et supprimer des tags](#renaming-merging-and-deleting-tags) : deux tags fusionnés l’un dans l’autre en même temps pouvaient disparaître tous les deux, et une photo ajoutée pendant une fusion pouvait perdre son tag.
