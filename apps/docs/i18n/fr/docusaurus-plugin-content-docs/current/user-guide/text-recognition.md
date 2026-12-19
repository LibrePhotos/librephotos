---
title: "Reconnaissance de texte (OCR)"
description: "Rendez le texte de vos photos consultable par la recherche, sélectionnez-le dans la visionneuse de photos, et ce que cela signifie pour la confidentialité."
sidebar_position: 9.5
---

## Qu’est-ce que la reconnaissance de texte ? {#what-is-text-recognition}

La reconnaissance de texte (OCR, reconnaissance optique de caractères) lit le texte qu’elle trouve sur vos photos : tickets de caisse, courriers, panneaux, captures d’écran, tableaux blancs, pages de livres. LibrePhotos enregistre ce texte avec la photo, ce qui vous permet de le [rechercher](#searching-for-text) et de le [sélectionner et copier](#selecting-text-in-the-photo-viewer) dans la visionneuse de photos. Elle aide aussi LibrePhotos à distinguer les [documents](#documents) des photos ordinaires.

<Since version="1.9.0" /> La reconnaissance de texte est activée. Elle lit vos photos toute seule après une analyse ou un envoi, et un administrateur peut la [désactiver](#turning-it-off) pour tout le serveur. Jusqu’à la 1.8.0, elle était désactivée tant qu’un administrateur n’avait pas choisi de modèle. Un serveur qui ne l’a jamais utilisée commence à lire après la mise à jour ; un serveur qui l’a utilisée puis désactivée la garde désactivée.

## Confidentialité {#privacy}

Quand un administrateur réactive la reconnaissance de texte après l’avoir désactivée, LibrePhotos lui demande de confirmer, sous le titre **La reconnaissance de texte lit tout** :

> La reconnaissance de texte enregistre tout le texte lisible de chaque photo dans la base de données, en clair. Cela inclut les documents, reçus, courriers et pièces d’identité présents dans votre bibliothèque. Les modèles plus grands sont plus précis, mais demandent plus de temps et de mémoire par photo.

Quelques points à savoir :

- Le texte reste sur votre serveur. Le modèle fonctionne en local, comme tous les autres modèles de LibrePhotos.
- Le texte n’est pas chiffré. Toute personne qui peut lire votre base de données ou une sauvegarde de la base de données peut le lire.
- Seul le propriétaire d’une photo voit son texte. Les personnes avec qui vous partagez une photo ou un album, et les visiteurs d’un lien public, ne le reçoivent pas, et la recherche ne regarde jamais que vos propres photos.
- Désactiver la fonction ne supprime pas le texte déjà lu. Voir [Désactiver de nouveau](#turning-it-off).

## Choisir le modèle {#enabling}

Un administrateur choisit le modèle dans **Menu du compte > Administration**, sous **Paramètres du site**, avec **Modèle de reconnaissance de texte (OCR)** :

| Modèle | Téléchargement | Quand le choisir |
| --- | --- | --- |
| **Aucun** | | La reconnaissance de texte est désactivée. Pour un serveur avec peu de mémoire ou un processeur lent, ou quand le texte ne doit pas être enregistré. |
| **PP-OCRv6 Tiny** (le plus rapide) | environ 6 Mo | Machines anciennes ou peu puissantes, ou quand la vitesse compte plus que chaque mot. |
| **PP-OCRv6 Small** | environ 26 Mo | Le choix par défaut. Un équilibre entre vitesse et précision. |
| **PP-OCRv6 Medium** (le plus précis) | environ 100 Mo | Petits caractères et photos difficiles, quand la machine a de la mémoire et du temps à revendre. |

Choisir un modèle alors que **Aucun** est sélectionné ouvre la confirmation décrite [plus haut](#privacy), et **Annuler** la laisse désactivée. Ensuite :

- Une tâche **Télécharger les modèles** récupère le modèle s’il n’est pas encore sur le serveur.
- Le service `ocr` démarre en une minute environ, sans redémarrage. Vous pouvez le voir sous **Services** dans la zone d’administration (voir [Gestion des services](./library.md#service-management)).

La prochaine analyse ou le prochain envoi lance la lecture, ou chaque utilisateur la lance depuis sa page Bibliothèque, comme décrit ci-dessous.

## Extraire le texte de vos photos {#extracting-text}

Ouvrez **Menu du compte > Bibliothèque**. Sous le titre **Reconnaissance de texte** se trouve la ligne **Extraire le texte** :

- **Extraire** lit les photos qui n’ont pas encore été lues. La première fois, il s’agit de toutes vos photos. Ensuite, il lit les photos encore sans texte : les nouvelles, et celles qu’une exécution précédente n’a pas pu lire. <Since version="1.5.0" /> Jusqu’à la 1.4.0, il lisait les photos ajoutées depuis la dernière exécution, si bien qu’une photo en échec ou dont la miniature n’était pas encore prête pouvait être oubliée pour toujours.
- La flèche à côté de **Extraire** ouvre **Extraire de nouveau le texte de toutes les photos**, qui relit chaque photo, y compris celles qui ont déjà du texte.

Les deux lancent une tâche **Extraire le texte (OCR)**, que vous pouvez suivre sous **Menu du compte > Mes tâches**. Elle ne lit que les photos, pas les vidéos. Chaque utilisateur la lance pour ses propres photos : sur un serveur partagé, chaque utilisateur clique donc sur **Extraire** pour lui-même.

<Since version="1.5.0" /> Tant qu’un modèle est sélectionné, la tâche démarre aussi toute seule après une analyse et quelques minutes après un envoi, pour les photos encore sans texte. Toute votre bibliothèque est donc lue après la prochaine analyse ou le prochain envoi, petit à petit. Jusqu’à la 1.4.0, elle ne s’exécutait que quand vous cliquiez sur **Extraire**.

Une photo sur laquelle le service de reconnaissance de texte a échoué trois fois n’est plus lue par ces exécutions automatiques. <Since version="1.7.0" /> **Extraire** la réessaie, et **Extraire de nouveau le texte de toutes les photos** aussi. Jusqu’à la 1.6.0, seul **Extraire de nouveau le texte de toutes les photos** le faisait. Quand le service n’a pas pu être joint du tout, cela ne compte pas comme un échec. <Since version="1.7.0" /> Une photo sur laquelle le service échoue est un avertissement dans le journal, pas un [rapport d’erreur](./error-reporting.md), et les erreurs de la tâche disent ce que le service a rencontré (par exemple `Failed to process image: MemoryError: ...`) ; jusqu’à la 1.6.0, elles disaient seulement `Failed to process image`.

Si l’administrateur change de modèle plus tard, **Extraire** relit aussi les photos qui avaient été lues avec le modèle précédent.

<Since version="1.8.0" /> Vos photos sont lues avec le modèle choisi par l’administrateur. Jusqu’à la 1.7.0, PP-OCRv6 Small les lisait quel que soit le modèle choisi, et quand seul un autre modèle était sur le serveur, chaque photo échouait. Après la mise à jour, un serveur réglé sur **PP-OCRv6 Tiny** ou **PP-OCRv6 Medium** relit donc ses photos avec ce modèle, après la prochaine analyse ou le prochain envoi ou quand vous cliquez sur **Extraire** ; les photos qui avaient échoué trois fois sont aussi réessayées. Une tâche dont le modèle n’est pas sur le serveur échoue avec « The text recognition model ... is not downloaded. » au lieu d’essayer chaque photo.

<Since version="1.8.0" /> Les longues lignes de texte sont lues en entier. Jusqu’à la 1.7.0, des lettres manquaient dans les lignes de plus de 20 caractères environ, et davantage avec les modèles plus grands.

:::tip Texte lu par la 1.7.0 ou une version antérieure

Les photos lues avant la mise à jour gardent le texte qu’elles ont, même quand ses longues lignes sont déformées. Si vous utilisez la reconnaissance de texte depuis la 1.7.0 ou avant avec **PP-OCRv6 Small**, ouvrez la flèche à côté de **Extraire** et choisissez **Extraire de nouveau le texte de toutes les photos** une fois après la mise à jour. Avec Tiny ou Medium sélectionné, les photos sont relues toutes seules, comme décrit plus haut.

:::

La durée dépend de la machine et de la quantité de texte d’une photo. Sur un processeur de bureau avec quatre threads, une photo avec quelques lignes a pris environ une demi-seconde avec Tiny, une seconde avec Small et cinq secondes avec Medium, et une page entière de texte environ une, trois et douze secondes. Une page de petits caractères, 32 lignes sur toute sa largeur, a pris environ 3, 7 et 30 secondes. Le service `ocr` a utilisé jusqu’à environ 400 Mo, 550 Mo et 950 Mo de mémoire, y compris pour cette page.

<Since version="1.8.0" /> Une page avec plus de texte que le service n’en lit en une demi-minute est lue en plusieurs étapes, de sorte qu’une page dense ne dépasse pas la limite de temps d’une photo (trois minutes) sur un serveur lent. Si la photo est pivotée ou si son fichier change entre deux étapes, la page est reprise depuis le début, jusqu’à trois fois ; après cela, cela compte comme un échec de la photo. Annuler la tâche l’arrête aussi entre deux étapes d’une page.

Quand aucun modèle n’est sélectionné, les boutons sont désactivés. Les administrateurs voient alors « Choisissez un modèle de reconnaissance de texte dans la zone d’administration pour activer cette fonction. », et les autres utilisateurs voient « La reconnaissance de texte est désactivée sur ce serveur. Demandez à votre administrateur de choisir un modèle de reconnaissance de texte. »

## Rechercher du texte {#searching-for-text}

Une fois le texte d’une photo lu, une recherche normale regarde aussi ce texte. Rechercher `invoice` ou `Main Street` trouve le ticket de caisse ou le panneau de rue qui montre ces mots, avec les photos qui correspondent par légende, lieu, personne, etc. Voir [Recherche de texte](./search.md#text-search).

Sur PostgreSQL (les installations Docker), le texte est comparé mot par mot. Sur SQLite (l’application Windows et la base de données interne du conteneur unique), toute photo dont le texte contient votre terme de recherche correspond, même au milieu d’un mot.

## Sélectionner du texte dans la visionneuse de photos {#selecting-text-in-the-photo-viewer}

Quand LibrePhotos a trouvé du texte sur l’une de vos photos, la visionneuse de photos affiche un bouton supplémentaire dans la barre d’outils, **Sélectionner le texte de la photo (T)**. Cliquez dessus, ou appuyez sur `t` : le texte reconnu est superposé à la photo, et vous pouvez le sélectionner avec la souris et le copier comme du texte d’une page web. Appuyez de nouveau sur `t`, ou cliquez sur **Arrêter la sélection de texte (T)**, pour revenir à la photo simple.

Le bouton n’apparaît que sur vos propres photos, et seulement quand du texte y a été trouvé.

## Documents {#documents}

LibrePhotos utilise le texte reconnu, avec les objets qu’il voit sur la photo (les mêmes étiquettes que les albums **Objets**), pour trouver des documents : tickets de caisse, courriers, formulaires et pages de livres. Une photo est marquée comme **Document** quand elle montre un objet comme un ticket de caisse, une facture ou une page de livre, ou quand deux indices se rejoignent, par exemple beaucoup de texte, un montant à côté d’un mot comme « total », ou un objet comme un menu ou un tableau blanc. La tâche **Extraire le texte (OCR)** vérifie cela pour chaque photo qu’elle lit. Vous pouvez ensuite masquer les documents dans la chronologie (voir [Ce que la chronologie affiche](./viewing-photos.md#filtering-the-timeline)), les parcourir sur la page **Documents**, ou choisir **Documents** sous **Type** dans les [filtres de recherche](./search.md#search-filters).

Sans reconnaissance de texte, LibrePhotos n’a rien sur quoi s’appuyer et aucune photo n’est détectée comme document. Vous pouvez quand même marquer vous-même des photos comme documents, voir [Catégorie](./photo-details.md#category).

## Désactiver de nouveau {#turning-it-off}

Remettez **Modèle de reconnaissance de texte (OCR)** sur **Aucun**. Le service `ocr` n’est plus démarré dans la minute qui suit, et **Extraire** est désactivé pour tout le monde.

Cela arrête seulement la lecture de nouveau texte. <Since version="1.8.0" /> Le texte qu’une tâche est en train de lire à ce moment-là n’est pas enregistré non plus. **Le texte déjà lu reste dans la base de données, et la recherche continue de le trouver.** Si vous avez désactivé la reconnaissance de texte pour des raisons de confidentialité, gardez-le en tête. LibrePhotos n’a pas encore de bouton pour supprimer le texte enregistré.

Pour les autres interrupteurs qui se trouvent dans les paramètres du site plutôt que dans des variables d’environnement, voir [Interrupteurs de fonctionnalités](./feature-toggles.md#switches-in-site-settings).
