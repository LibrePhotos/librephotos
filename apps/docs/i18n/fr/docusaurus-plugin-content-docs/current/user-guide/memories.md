---
title: "Souvenirs"
description: "Retrouvez les photos prises à cette date les années précédentes"
sidebar_position: 5
---

# Souvenirs

**Souvenirs** répond à la question « que faisais-je il y a un an, jour pour jour ? ». La page rassemble les photos prises autour de cette date lors de chaque année passée, et vous permet de les lire en diaporama.

Ouvrez-la avec **Tout voir** sur la rangée de souvenirs au-dessus de la chronologie, depuis **Souvenirs** dans la liste déroulante du titre de la page **Photos**, ou tapez « souvenirs » (ou « on this day », « years ago ») dans la [recherche rapide](./search.md). <Since version="1.6.0" /> Pour l’avoir à un clic, épinglez-la : **Personnaliser la barre latérale** sous les pages de la barre latérale, puis cochez **Souvenirs**.

<Since version="1.8.0" /> Si vous préférez une chronologie plus sobre, désactivez **Afficher les souvenirs au-dessus de la chronologie** dans [**Paramètres → Langue et apparence**](./settings/index.md#interface). La page **Souvenirs** reste disponible à tout moment.

---

## Ce que vous voyez {#what-you-see}

La page affiche une vignette par année passée contenant des photos proches de la date du jour, l’année la plus proche en premier. Chaque vignette comporte :

- Une **photo de couverture** : un favori de ce jour s’il y en a un, sinon la plus ancienne photo fixe. Les vidéos ne servent jamais de couverture. (« Favori » désigne ici le seuil de notation fixé par **Étoiles qui font un favori** dans les [Paramètres](./settings/index.md).)
- **Le temps écoulé** : « il y a 1 an », « il y a 4 ans ».
- **Le jour exact** et, si le géocodage inverse l’a renseigné, **l’endroit où vous étiez**, par exemple *14 juil. 2022 · Lisbonne*.
- **Le nombre de photos** que contient ce souvenir.

Un clic sur une vignette lance cette année en diaporama. **Tout lire**, en haut, lit toutes les années à la suite, de la plus ancienne à la plus récente, dans l’ordre de prise de vue des photos.

### Vignettes et Galerie {#tiles-and-gallery}

L’en-tête comporte un commutateur **Vignettes / Galerie** :

- **Vignettes** (par défaut) affiche une couverture par année : un aperçu rapide.
- **Galerie** affiche toutes les photos de chaque souvenir dans la grille de photos habituelle. Vous pouvez donc les sélectionner, les mettre en favori, les partager ou les ajouter à un album comme n’importe où ailleurs.

Passer en Galerie ou appuyer sur Tout lire charge l’ensemble des photos. La vue en vignettes n’a besoin que des couvertures : elle reste donc rapide sur les grandes bibliothèques.

:::note
Un souvenir renvoie au plus 200 photos par année. Si l’une de vos journées en contient davantage, le nombre affiché sur la vignette reste le vrai total et la page indique qu’elle montre *les 200 premières photos de chaque année*.
:::

---

## Comment les souvenirs sont choisis {#how-memories-are-chosen}

Un souvenir est construit à partir des jours sous lesquels votre chronologie regroupe déjà les photos : un souvenir couvre donc exactement les jours que la chronologie affiche.

- **La fenêtre.** Une correspondance exacte « à cette date » est vide la plupart des jours pour la plupart des bibliothèques. Un souvenir couvre donc la date anniversaire **plus ou moins 3 jours**. Un week-end de voyage reste groupé, sans entraîner une semaine sans rapport.
- **Le repli sur le mois.** Si aucune année n’a quoi que ce soit dans cette fenêtre, la page s’élargit à des mois entiers et affiche des vignettes du type « août 2019 ». Mieux vaut un souvenir du bon mois qu’une page vide.
- **L’année en cours est exclue.** Les photos de l’anniversaire de cette année sont encore tout en haut de votre chronologie : ce n’est pas encore un souvenir.
- **Le 29 février** se replie sur le 28 dans les années qui n’en ont pas.
- **Votre jour, pas celui du serveur.** L’anniversaire est calculé dans votre propre fuseau horaire (**Paramètres → Photos → Avancé → Fuseau horaire**) : les souvenirs changent donc à votre minuit, pas à celui du serveur.

### Anniversaires {#birthdays}

<Since version="1.9.0" /> Chacune de vos personnes ayant une [date de naissance](./albums.md#birth-date-and-age) a des souvenirs d’anniversaire : de 3 jours avant son anniversaire à 3 jours après, la rangée de souvenirs et la page Souvenirs commencent par une vignette par année passée contenant des photos de cette personne à moins de 3 jours de son anniversaire, l’année la plus proche en premier. La vignette indique « Anniversaire de Emma » avec l’âge atteint et l’année (« Âge 5 · 2024 ») ; l’année de naissance indique « Nouveau-né ». La lecture ne montre que les photos où figure la personne, et le diaporama indique son âge sur chaque photo.

- Les photos viennent de votre propre bibliothèque, d’après les visages associés à cette personne ; un visage supprimé ne compte pas. Une [personne masquée](./albums.md#hiding-people) n’a pas de souvenirs d’anniversaire.
- L’anniversaire de cette année n’est pas encore un souvenir, comme pour les autres souvenirs.
- Un anniversaire le 29 février tombe le 28 les autres années.
- Une personne sans date de naissance n’a pas de souvenirs d’anniversaire, et personne d’autre que vous ne les voit.
- Une photo présente à la fois dans un souvenir d’anniversaire et dans un souvenir ordinaire des mêmes jours n’est affichée et comptée qu’une fois dans **Galerie** et **Tout lire**.

### Ce qui est écarté {#what-is-left-out}

Les souvenirs puisent dans les mêmes photos que votre chronologie : vos propres photos, non masquées, non [archivées](./viewing-photos.md#archive), pas dans la corbeille, et seulement la photo principale d’une [pile](./stacks-and-file-variants.md), pour qu’une paire RAW/JPEG ne s’affiche pas deux fois. De plus, les photos détectées comme **captures d’écran** et **documents** sont ignorées : une capture d’écran d’il y a quatre ans n’est le souvenir de rien.

Les noms de lieux viennent du géocodage inverse. Si vous n’avez pas lancé **Ajouter la géolocalisation**, les vignettes n’affichent simplement aucun lieu : voir [Lieux](./places.md).

---

## Lecture {#playback}

Lire un souvenir ouvre la [visionneuse](./viewing-photos.md) habituelle déjà en mode diaporama : tout ce que vous y connaissez fonctionne donc encore. La liste déroulante de l’intervalle (3, 5, 10, 15 ou 30 secondes, par défaut votre **Paramètres → Langue et apparence → Durée par photo dans un diaporama**), `s` pour arrêter et relancer, les flèches pour avancer à la main, `g` pour le plein écran et `Esc` pour fermer.

Choisir un autre souvenir relance toujours son diaporama depuis le début.

---

## Quand la page est vide {#when-the-page-is-empty}

Si vous voyez *« Aucun souvenir pour l’instant »*, votre bibliothèque ne remonte pas encore à plus d’un an avant aujourd’hui : les souvenirs ne regardent que les années **précédentes**. C’est normal sur une bibliothèque fraîchement analysée contenant des photos récentes. Le message apparaît aussi si toutes les photos candidates ont été filtrées, par exemple un jour qui ne contient que des captures d’écran.

Rien n’est à générer ni à planifier : les souvenirs sont calculés à l’ouverture de la page, les photos nouvellement analysées apparaissent donc tout de suite.
