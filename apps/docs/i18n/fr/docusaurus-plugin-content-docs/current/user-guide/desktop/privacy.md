---
title: "Politique de confidentialité"
description: "Ce que l’application de bureau LibrePhotos Viewer enregistre, ce qu’elle envoie et à qui : aucune télémétrie, aucune analyse d’audience, aucun compte ; les photos vont uniquement vers le serveur LibrePhotos que vous choisissez."
sidebar_position: 6
---

Cette politique concerne LibrePhotos Viewer, l’[application de bureau](./index.md), sous toutes les formes sous lesquelles elle est distribuée : l’installateur Windows, l’image disque Mac et les paquets Linux de GitHub, le paquet du Microsoft Store et l’app du Mac App Store. Dernière mise à jour le 14 décembre 2026.

## En bref {#in-short}

- L’application n’a ni télémétrie, ni analyse d’audience, ni publicité, ni compte chez nous.
- Vos photos, votre bibliothèque et vos modifications restent sur votre ordinateur.
- L’application ne se connecte à internet que pour ce que vous activez vous-même : un serveur LibrePhotos auquel vous vous connectez, la carte OpenStreetMap, et les téléchargements uniques de la recherche intelligente et du texte dans les images.
- Le projet LibrePhotos ne reçoit aucune donnée de l’application.

## Ce qui reste sur votre ordinateur {#what-stays-on-your-computer}

- **Vos photos** sont lues là où elles se trouvent. L’application ne les déplace jamais ailleurs, sauf si vous le demandez, par exemple en supprimant une photo, qui est alors placée dans la Corbeille (sur un Mac et sous Linux, la corbeille).
- **La bibliothèque**, la liste de vos dossiers de photos avec ce que l’application a appris sur chaque photo (dates, tailles, métadonnées, miniatures), est une base de données dans le dossier de données de l’application.
- **Vos modifications** (favoris, notes, légendes, mots-clés, dates, lieux) sont enregistrées où vous le choisissez dans les [Paramètres](./settings.md#where-edits-are-saved) : dans des fichiers sidecar XMP à côté des photos, dans les fichiers JPEG, ou seulement dans la base de données de l’application.
- <Since version="1.9.0" /> **Les retouches de photos** faites dans l’[éditeur de photos](./photo-editor.md) sont enregistrées dans la base de données de l’application sur cet ordinateur et ne sont envoyées nulle part. L’application conserve dans son cache d’images les photos retouchées qu’elle a affichées.
- **Les paramètres** sont enregistrés dans le dossier de données de l’application.
- **Les noms de lieux** sont recherchés sur votre ordinateur, dans une liste de villes fournie avec l’application ([GeoNames](https://www.geonames.org) au 12 décembre 2026, sous licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Nommer le lieu d’une photo n’envoie rien nulle part.
- <Since version="1.9.0" /> **La recherche intelligente**, quand vous l’activez, analyse vos photos sur votre ordinateur. Ce qu’elle trouve (une liste de nombres par photo, et ses [objets](./library.md#smart-search)) est conservé dans la base de données de l’application, jamais dans vos fichiers. Aucune photo, aucun mot recherché et aucun résultat ne quitte votre ordinateur.
- <Since version="1.9.0" /> **Le texte dans les images**, quand vous l’activez, lit le texte de vos photos sur votre ordinateur. Le texte, et les photos qui sont des [documents](./library.md#views), sont conservés dans la base de données de l’application, jamais dans vos fichiers. Il n’est jamais envoyé nulle part, pas même à votre serveur LibrePhotos.

La désinstallation du paquet du Microsoft Store supprime son dossier de données. La désinstallation de la version avec installateur le conserve. Les fichiers sidecar et les photos modifiées restent à côté de vos photos dans les deux cas.

## Quand vous connectez un serveur LibrePhotos {#when-you-connect-a-librephotos-server}

La connexion à un [serveur LibrePhotos](./server.md) est facultative. Un serveur LibrePhotos est un logiciel que vous ou une personne de confiance faites fonctionner ; le projet LibrePhotos ne fait pas fonctionner de serveurs pour vous.

- **Connexion :** votre nom d’utilisateur et votre mot de passe sont envoyés uniquement à l’adresse de serveur que vous saisissez. L’application conserve le jeton de connexion dans le Gestionnaire d’informations d’identification de Windows (sur un Mac, dans le trousseau de session ; sous Linux, dans le trousseau de votre bureau). **Se déconnecter** le supprime.
- **Sauvegarde et envois :** les photos et vidéos que vous choisissez de sauvegarder ou d’envoyer sont transmises à ce serveur. Pour ignorer les fichiers que le serveur possède déjà, l’application lui envoie une somme de contrôle de chaque fichier.
- **Modifications :** les changements apportés à des photos qui sont aussi sur le serveur lui sont envoyés.
- **Informations du serveur :** l’application charge depuis ce serveur les personnes, albums, lieux et résultats de recherche de vos photos.

Ce que le serveur fait de ces données dépend de la personne qui le fait fonctionner. Sur un serveur que vous gérez vous-même, c’est vous.

## Quand vous activez la carte {#when-you-turn-on-the-map}

La carte du panneau d’informations est désactivée tant que vous n’activez pas **Afficher une carte OpenStreetMap** dans les [Paramètres](./settings.md#maps). Une fois activée, l’application charge des tuiles de carte depuis `tile.openstreetmap.org`. La fondation OpenStreetMap voit alors votre adresse IP et, d’après les tuiles demandées, à peu près où les photos que vous regardez ont été prises. Sa [politique de confidentialité](https://osmfoundation.org/wiki/Privacy_Policy) s’applique.

<Since version="1.9.0" /> Le même interrupteur affiche la [carte de vos photos](./library.md#map) dans **Lieux**, dont les tuiles montrent à la fondation OpenStreetMap à peu près où vos photos ont été prises. L’application demande elle-même les tuiles, comme le demande la [politique d’utilisation des tuiles](https://operations.osmfoundation.org/policies/tiles/) : elle se présente sous son nom (LibrePhotos-Viewer), télécharge au plus deux tuiles à la fois, et garde chaque tuile sur votre ordinateur au moins une semaine (jusqu’à 256 Mo, vidées par **Vider le cache des miniatures** dans le menu **⋮** du Viewer), si bien qu’un lieu que vous regardez de nouveau n’est pas redemandé. Les tuiles d’un lieu que vous avez déjà quitté ne sont pas téléchargées, une tuile de plus d’une semaine n’est téléchargée de nouveau que si elle a changé, et quand openstreetmap.org demande à l’application d’attendre, elle attend et affiche les tuiles qu’elle a déjà.

Quand la carte est désactivée, **Ouvrir dans la carte** ouvre le lieu dans votre navigateur web seulement si vous cliquez dessus.

## Quand vous activez la recherche intelligente {#when-you-turn-on-smart-search}

<Since version="1.9.0" /> La [recherche intelligente](./settings.md#smart-search) est désactivée tant que vous ne l’activez pas dans les Paramètres. L’activer télécharge ses fichiers une seule fois : le modèle de recherche depuis `huggingface.co` et, sous Windows, ONNX Runtime depuis les versions de Microsoft sur `github.com` (sous Linux, depuis le paquet de Microsoft sur `nuget.org`). Ces sites voient votre adresse IP et quels fichiers sont téléchargés ; la [politique de confidentialité](https://huggingface.co/privacy) de Hugging Face et la [déclaration de confidentialité](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) de GitHub s’appliquent. Chaque fichier est vérifié avec une somme de contrôle fournie avec l’application avant d’être utilisé.

Après le téléchargement, la recherche intelligente fonctionne sans internet. Elle n’envoie jamais une photo, vos mots recherchés ni ce qu’elle a trouvé. La désactiver avec **Supprimer les fichiers** supprime les fichiers téléchargés et ce qu’elle a trouvé dans vos photos.

## Quand vous activez le texte dans les images {#when-you-turn-on-text-in-pictures}

<Since version="1.9.0" /> Le [texte dans les images](./settings.md#text-in-pictures) est désactivé tant que vous ne l’activez pas dans les Paramètres. Il télécharge ses fichiers une seule fois depuis les mêmes endroits que la recherche intelligente (les modèles de lecture depuis `huggingface.co`, ONNX Runtime depuis `github.com`, sous Linux depuis `nuget.org`), avec les mêmes vérifications, puis fonctionne sans internet. Le désactiver avec **Supprimer les fichiers** supprime les fichiers téléchargés et le texte trouvé.

## Microsoft et Windows {#microsoft-and-windows}

L’application fonctionne dans Microsoft Edge WebView2, un composant de Windows. Si vous installez l’application depuis le Microsoft Store, Microsoft gère le téléchargement et ses mises à jour. Microsoft peut collecter des données de diagnostic selon sa propre [déclaration de confidentialité](https://privacy.microsoft.com/privacystatement) et vos paramètres de confidentialité Windows. Via le Centre partenaires, Microsoft fournit aux éditeurs d’applications des statistiques agrégées, comme le nombre d’installations et les rapports de plantage, qui ne vous identifient pas.

## Apple et macOS {#apple-and-macos}

Sur un Mac, l’application fonctionne dans WebKit, un composant de macOS. Si vous installez l’application depuis le Mac App Store, Apple gère le téléchargement et ses mises à jour, et macOS garde l’application dans un bac à sable qui ne lui permet de lire que les photos et dossiers que vous ouvrez ou choisissez, ainsi que votre dossier Images. Apple peut collecter des données de diagnostic selon sa propre [politique de confidentialité](https://www.apple.com/legal/privacy/) et vos réglages de confidentialité macOS. Via App Store Connect, Apple fournit aux éditeurs d’applications des statistiques agrégées, comme le nombre d’installations et les rapports de plantage des utilisateurs qui ont accepté de les partager, qui ne vous identifient pas.

## Enfants {#children}

L’application ne collecte de données personnelles de personne, y compris des enfants.

## Modifications et contact {#changes-and-contact}

Les modifications de cette politique sont publiées sur cette page avec une nouvelle date. L’historique de la politique se trouve dans le [dépôt LibrePhotos](https://github.com/LibrePhotos/librephotos/commits/dev/apps/docs/docs/user-guide/desktop/privacy.md).

Les questions vont au [suivi des problèmes de LibrePhotos](https://github.com/LibrePhotos/librephotos/issues). Signalez les problèmes de sécurité en privé via les [avis de sécurité GitHub](https://github.com/LibrePhotos/librephotos/security/advisories/new).
