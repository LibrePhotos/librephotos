---
title: "Légendes d’images"
description: "Qu’est-ce que la génération de légendes d’images et comment l’utiliser ?"
sidebar_position: 9
---

## Qu’est-ce que la génération de légendes d’images ? {#what-is-image-captioning}

La génération automatique de légendes d’images vise à comprendre le contenu d’une image, puis à produire une phrase cohérente et pertinente qui décrit ce qui s’y passe.

Pour utiliser cette fonction, ouvrez l’une de vos propres photos et cliquez sur l’icône d’information (**Afficher le panneau d’infos**, ou `i`) dans la barre du haut pour afficher le panneau de détails ; sur un téléphone, l’icône se trouve dans la barre du bas. Dans la section **Légende**, cliquez sur l’icône de crayon dans le coin supérieur droit de la zone de légende pour commencer à modifier, puis cliquez sur l’icône de baguette qui apparaît à sa place. Une fois la légende générée, elle apparaît comme suggestion juste au-dessus de la zone de légende : cliquez dessus pour placer le texte dans le champ de légende, puis appuyez sur la coche verte sous la zone pour l’enregistrer. (Si une légende a déjà été générée pour cette photo, la suggestion apparaît dès que vous commencez à modifier.) Les commandes baguette, annuler et coche ne s’affichent que pendant la modification, et les légendes ne peuvent pas être générées sur des photos partagées publiquement.

## Hashtags dans une légende {#hashtags}

<Since version="1.7.0" /> Saisissez `#` dans la zone de légende pour ajouter un hashtag à la photo. Une liste s’ouvre sous le `#` avec les hashtags que vous utilisez déjà et qui correspondent à votre saisie, ainsi que ce que vous avez saisi comme nouveau hashtag. Choisissez-en un avec les touches fléchées et **Entrée** ou **Tab**, ou en cliquant ou touchant dessus ; **Échap** ferme la liste et conserve ce que vous avez saisi. Chaque hashtag est marqué dans la zone pendant la saisie, et chacun devient un album de hashtag à l’enregistrement. La zone de légende conserve les retours à la ligne tels que vous les saisissez. Jusqu’à la 1.6.0, un hashtag choisi dans la liste pouvait être enregistré avec un double `##`.

## Générer les légendes de toute la bibliothèque {#captioning-the-whole-library}

<Since version="1.4.0" /> Pour ajouter des légendes à de nombreuses photos à la fois, ouvrez **Menu du compte > Bibliothèque**. Sous le titre **Légendes** se trouve la ligne **Générer les légendes** :

- **Générer** crée les légendes des photos qui n’ont pas encore de légende générée. La première fois, il s’agit de toutes vos photos ; ensuite, des photos ajoutées depuis. Une exécution que vous avez annulée reprend là où elle s’était arrêtée la prochaine fois que vous cliquez sur **Générer**.
- La flèche à côté de **Générer** ouvre **Générer de nouveau les légendes de toutes les photos**, qui écrit une nouvelle légende générée pour chaque photo. Elle demande d’abord confirmation, car sur une grande bibliothèque elle dure des heures.

Les deux lancent une tâche **Générer les légendes**, que vous pouvez suivre sous **Menu du compte > Mes tâches** et annuler à cet endroit. Elle ne légende que les photos, pas les vidéos, et ignore les photos placées dans la corbeille et celles qui n’ont pas encore de miniature. Chaque utilisateur la lance pour ses propres photos. Une légende que vous avez écrite vous-même n’est jamais modifiée : la tâche n’écrit que la légende générée, que la recherche trouve à côté de la vôtre.

La tâche ne s’exécute pas toute seule après une analyse. Quand vous avez ajouté de nouvelles photos, cliquez de nouveau sur **Générer**. Elle prend le temps d’une légende par photo (voir plus bas) : une bibliothèque de 30 000 photos à environ 2 secondes par photo occupe donc la file de tâches pendant environ 17 heures ; les autres tâches, comme une analyse, attendent qu’elle soit terminée ou que vous l’annuliez. Une tâche qui continue de progresser n’est pas arrêtée par la [vérification des tâches bloquées](./stuck-jobs.md), quelle que soit sa durée.

La section **Légendes** ne s’affiche que lorsque la génération de légendes est activée : l’interrupteur **Légendes d’images** de la [carte Fonctionnalités](./feature-toggles.md#site-settings-switches) est activé et **Modèle de légendes** n’est pas **Aucun**. Quand le modèle de légendes n’est pas encore téléchargé, la tâche le télécharge d’abord, puis commence à générer les légendes.

## Quel modèle écrit les légendes ? {#which-model-writes-the-captions}

Les légendes viennent de [LFM2.5-VL](https://huggingface.co/LiquidAI/LFM2.5-VL-450M), un petit modèle vision-langage de Liquid AI qui fonctionne avec ONNX Runtime comme tous les autres modèles de LibrePhotos. Il n’y a rien à choisir : les fichiers (environ 370 Mo) sont téléchargés la première fois que quelqu’un sur le serveur demande une légende, avec la baguette ou avec **Générer**. <Since version="1.9.0" /> Jusqu’à la 1.8.0, ils arrivaient avec les autres modèles sur chaque serveur, que quelqu’un utilise les légendes ou non. Un serveur qui les a les garde. Quand la génération de légendes est désactivée, ils ne sont pas téléchargés. Le modèle a besoin d’environ 0,9 Go de RAM pendant qu’il génère une légende et prend quelques secondes par photo sur un ancien processeur de bureau, moins d’une seconde sur un récent.

Il écrit une phrase naturelle, par exemple « A rocket is taking off from a launch pad at night, with two tall metal towers flanking the launch site. » Comme c’est un modèle vision-langage, il accepte aussi des instructions, ce qu’utilisent les réglages de contexte des légendes ci-dessous.

Pour désactiver la génération automatique de légendes, réglez **Modèle de légendes** sur **Aucun** dans la **zone d’administration** ; un administrateur peut aussi désactiver la fonction pour tout le déploiement avec la variable d’environnement `FEATURE_IMAGE_CAPTIONING`. Les anciens modèles de légendes (im2txt, BLIP, Florence-2 et Moondream) et le modèle de langage Mistral séparé ont été retirés ; une installation qui en avait un de sélectionné passe automatiquement à LFM2.5-VL.

## Contexte des légendes : noms et lieux {#caption-context-names-and-places}

Une légende est meilleure quand elle peut dire qui figure sur la photo et où elle a été prise. LibrePhotos connaît déjà les deux, grâce à la reconnaissance faciale et au géocodage inversé, et les transmet au modèle de légendes dans son invite. Chaque utilisateur règle cela dans ses propres **Paramètres**, sous **Personnes, objets et recherche → Avancé → Légendes** :

- **Utiliser ce que LibrePhotos sait d’une photo** active le contexte. Par défaut **Activé**.
- **Dire qui est sur la photo** ajoute à l’invite la personne reconnue et nommée. Le modèle est invité à utiliser directement le nom, comme le ferait un ami qui identifie quelqu’un sur une photo (« Grace in a simple gray shirt, standing against a blue background »). N’a d’effet que si la photo comporte une personne reconnue et nommée. Par défaut **Activé**.
- **Dire où la photo a été prise** ajoute le lieu géocodé de la photo. N’a d’effet que si la photo en a un. Par défaut **Activé**.

Quand le contexte est désactivé, on demande simplement au modèle de décrire la photo.
