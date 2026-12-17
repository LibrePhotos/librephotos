---
title: "Applications mobiles"
description: "Quelles applications existent pour Librephotos ?"
sidebar_position: 25
---

## UhuruPhotos {#uhuruphotos}

[UhuruPhotos](https://uhuru.photos/) est un client Android natif pour LibrePhotos, écrit avec les dernières technologies Android. C’est l’application la plus complète pour LibrePhotos.

Elle vise à devenir un remplaçant complet d’un album photo, avec des fonctions comme le mode hors ligne, la sauvegarde et la synchronisation, etc.

:::tip Les envois restent « Queued »
UhuruPhotos n’envoie des photos, même celles que vous choisissez vous-même, que si **Cloud backup & sync** est activé dans le menu de son compte et qu’elle dispose de toutes les autorisations demandées (accès complet aux photos, pas seulement aux photos sélectionnées). Vérifiez aussi ses conditions de réseau et de charge pour la synchronisation. Avec la synchronisation activée, elle envoie aussi chaque photo de son fil qui n’est pas encore sur le serveur. Les importations doivent aussi être autorisées sur le serveur (**Autoriser les importations** dans les paramètres d’administration), et votre utilisateur a besoin d’un dossier d’analyse.
:::

L’application est actuellement en [bêta ouverte sur le Google Play Store](https://play.google.com/apps/testing/com.savvasdalkitsis.uhuruphotos). Vous pouvez contacter [l’auteur](https://github.com/savvasdalkitsis/) sur [gitter](https://app.gitter.im/#/room/#uhuruphotos:gitter.im) ou [discord](https://discord.gg/xwRvtSDGWb) pour plus d’informations.

## LibrePhotos Mobile {#librephotos-mobile}

[LibrePhotos Mobile](./librephotos-mobile.md) est l’application officielle : une application **Android et iOS** conçue pour le hors ligne, qui garde une copie locale de votre bibliothèque pour la parcourir sans connexion et peut sauvegarder votre pellicule sur votre serveur.

*Pas encore publiée : LibrePhotos Mobile n’est pas encore sur le Google Play Store, l’App Store, F-Droid ni TestFlight. Vous pouvez l’essayer en la lançant depuis le code source.* Consultez le [guide de LibrePhotos Mobile](./librephotos-mobile.md) pour savoir comment l’essayer, la première connexion, le mode hors ligne, la sauvegarde et la synchronisation.

Elle est destinée à remplacer l’application React Native d’origine. Les fichiers `.apk` de cette application, sur la [page des versions](https://github.com/LibrePhotos/librephotos-mobile/releases), ne sont plus mis à jour.
