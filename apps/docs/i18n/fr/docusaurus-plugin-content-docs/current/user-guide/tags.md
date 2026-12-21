---
title: "Tags"
description: "Mettez vos propres tags sur des photos, imbriquez des tags dans des tags, renommez-les, déplacez-les, fusionnez-les et supprimez-les, et laissez LibrePhotos trouver plus de photos pour un tag."
---

Les tags, c’est vous qui les saisissez : un nom de lieu, un projet, « à imprimer », tout ce qui vous sert à trier. Une photo peut en porter autant que vous voulez.

## Taguer une sélection {#tagging-a-selection}

Partout où vous pouvez sélectionner des photos (la chronologie, un résultat de recherche, une personne, un lieu, un objet ou un album d’utilisateur, ou un dossier), vous pouvez taguer toute la sélection d’un coup :

1. Sélectionnez les photos et vidéos que vous voulez taguer.
2. Appuyez sur **`t`**, cliquez sur l’icône de tag (**Ajouter des tags**) dans la barre de sélection, ou ouvrez le menu **+** (**Ajouter à un album ou à des tags**) et cliquez sur **Tags**.
3. Saisissez les tags, en séparant plusieurs tags par une virgule. Les suggestions se resserrent pendant que vous tapez (les tags qui *commencent* par ce que vous avez tapé viennent en premier, donc une ou deux lettres suffisent généralement). <Since version="1.10.0" /> Une suggestion correspond à tout son chemin, donc `ital` trouve `Travel › Italy`. Entrée ou une virgule prend la suggestion en surbrillance ; un nouveau tag vient de la ligne **Create “…”**, en surbrillance quand aucun tag ne correspond. La liste s’ouvre quand vous tapez, cliquez dans le champ ou appuyez sur la flèche vers le bas. Un tag déjà dans le champ est coché, **Create “…”** n’apparaît que pour un nom qu’aucun tag n’a, quelle que soit la casse, et une liste collée ajoute chaque nom.
4. Cliquez sur **Ajouter des tags** (ou appuyez sur Entrée dans une zone vide).

Chaque tag de la zone est appliqué à chaque photo de la sélection. Le tagging est additif : il ne retire jamais un tag qu’une photo a déjà.

<Since version="1.10.0" /> L’icône de tag se trouve dans la barre de sélection de chaque liste de photos. Sur un téléphone, ouvrez **+** et cliquez sur **Tags**.

**Tout sélectionner** fonctionne aussi : avec toute la vue sélectionnée, les tags s’appliquent à tout ce que contient la vue actuelle, quels que soient ses filtres (y compris le sélecteur Photos / Vidéos), moins les photos que vous avez décochées. C’est une seule requête pour toute la bibliothèque plutôt qu’une par photo, donc cela reste rapide sur une grande bibliothèque.

:::note
`t` est utilisé à la place de Ctrl+T parce que les navigateurs réservent Ctrl+T pour ouvrir un nouvel onglet et qu’une page web ne peut pas l’intercepter.
:::

## Taguer une seule photo {#tagging-one-photo}

Ouvrez une photo et utilisez la section **Tags** de la [barre latérale](./viewing-photos.md). <Since version="1.10.0" /> Les modifications sont enregistrées tout de suite, sans bouton Enregistrer : tapez un nom dans **Ajouter un tag** et appuyez sur Entrée, ou choisissez une suggestion, pour l’ajouter ; cliquez sur le **×** d’un tag pour le retirer. Un tag que la photo a déjà est listé avec une coche et n’est pas ajouté deux fois ; le texte collé attend Entrée dans le champ. Échap ferme d’abord la liste, puis vide le champ. Cliquez sur le nom d’un tag pour aller à la page de ce tag. Un tag venu des mots-clés du fichier y porte une petite icône de fichier ; voir [Tags](./photo-details.md#tags).

## Retirer des photos d’un tag {#removing-photos-from-a-tag}

<Since version="1.10.0" /> Sur la page d’un tag, sélectionnez les photos et cliquez sur **Remove from tag** dans la barre de sélection (sur un téléphone, son icône dans la barre de sélection, ou la première entrée du menu **⋮**). Les photos quittent ce tag et les tags qu’il contient ; elles restent dans votre bibliothèque. **Mettre à la corbeille** est toujours dans le menu **⋮**.

Un message indique combien de photos ont été retirées, et si les tags qu’il contient en ont aussi perdu. Son **Annuler** les remet, dans les mêmes tags ; si un tag a disparu ou qu’une requête échoue, les autres récupèrent quand même leurs photos et un message nomme le tag qui ne les a pas récupérées.

**Tout sélectionner** fonctionne aussi. Il demande d’abord, avec le nombre de photos et le nom du tag, et dit quand les tags qu’il contient les perdent aussi. Il n’a pas d’Annuler.

## Tags dans des tags {#nested-tags}

<Since version="1.10.0" /> Un tag peut se trouver dans un autre tag, comme `Italy` dans `Travel`. La liste des Tags de la page Albums montre les tags de premier niveau ; chaque carte compte les photos du tag et de tous les tags qu’il contient, et combien de tags il contient.

La page d’un tag montre son chemin en haut (**Tags › Travel › Italy** ; cliquez sur une étape pour y aller), les tags qu’il contient sous forme de rangée de cartes au-dessus des photos, et les photos du tag et de tous les tags qu’il contient. Cliquez sur **New tag** dans cette rangée pour créer un tag dans celui-ci. <Since version="1.10.0" /> **New tag** en haut de la liste des Tags crée un tag de premier niveau.

<Since version="1.10.0" /> Une analyse imbrique les nouveaux tags selon le chemin d’un mot-clé hiérarchique : `Places|Italy|Rome` fait de `Rome` un tag dans `Italy` dans `Places`. Si un nom du chemin est déjà un tag, l’analyse ne crée que les noms après le dernier d’entre eux, dans celui-ci : avec un tag `Italy`, elle n’ajoute que `Rome`, dans `Italy`. Les tags que vous avez déjà ne sont jamais déplacés.

<Since version="1.10.0" /> Chercher le nom d’un tag trouve aussi les photos des tags qu’il contient : `Italy` trouve les photos de `Rome`, mais `Rome` ne trouve pas les photos qui n’ont que `Italy`.

Un tag a au plus un parent, et un nom de tag n’est utilisé qu’une fois dans toute votre bibliothèque, quel que soit son parent. Là où vous choisissez un tag, par exemple pour taguer une sélection, un tag imbriqué montre son chemin, estompé, avant son nom.

## Renommer, déplacer, fusionner et supprimer des tags {#renaming-merging-and-deleting-tags}

<Since version="1.10.0" /> Sur la page d’un tag, cliquez sur son nom pour le renommer sur place : Entrée enregistre, Échap annule. Cliquer ailleurs enregistre aussi et vous laisse là où vous avez cliqué. Le nouveau nom est la seule confirmation, aucun message n’apparaît. Le menu **⋮** de la page (**Tag actions**) propose :

- **Renommer** : le tag garde ses photos.
- **Move to…** : placez le tag dans un autre tag, ou remettez-le au **Top level**. Un tag ne peut pas aller dans lui-même ni dans un tag qu’il contient. Tapez pour filtrer : Entrée choisit le premier résultat, une seconde Entrée déplace.
- **Merge into…** : choisissez un autre tag ; les photos de ce tag et les tags qu’il contient y passent, et ce tag est supprimé.
- **Delete tag** : demande d’abord, puis supprime le tag et vous emmène à son parent. Vos photos ne sont pas touchées, et les tags qu’il contient remontent dans son parent.

Le menu à trois points d’une carte de la liste des Tags (page Albums, carte **Tags** sous **Collections**) propose la même chose.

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

**Jusqu’à 1.9.0**

- [Taguer une sélection](#tagging-a-selection) : Entrée ajoutait ce que vous aviez tapé comme nouveau tag, même quand c’était le début d’un tag existant.
- [Taguer une seule photo](#tagging-one-photo) : le crayon ouvrait un éditeur, et la coche enregistrait ce qui restait dans la zone.
- [Retirer des photos d’un tag](#removing-photos-from-a-tag) : la page d’un tag n’avait pas de Retirer du tag ; la barre de sélection proposait **Mettre à la corbeille** à sa place.
- [Tags dans des tags](#nested-tags) : chaque tag était au premier niveau.
- [Renommer, déplacer, fusionner et supprimer des tags](#renaming-merging-and-deleting-tags) : les actions n’étaient que dans la liste des Tags, et son **Fusionner** intégrait le tag choisi à celui-ci.

**Jusqu’à 1.7.0**

- [Renommer, fusionner et supprimer des tags](#renaming-merging-and-deleting-tags) : deux tags fusionnés l’un dans l’autre en même temps pouvaient disparaître tous les deux, et une photo ajoutée pendant une fusion pouvait perdre son tag.
