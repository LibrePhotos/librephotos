---
title: "Installation"
description: "Comment installer LibrePhotos : d’abord les programmes pour Windows, Mac et Linux, puis Docker pour un NAS ou un serveur."
sidebar_position: 2
---

# Comment installer LibrePhotos ?

:::tip Vous ne savez pas lequel choisir ?
[**De quel programme ai-je besoin ?**](/download) pose deux ou trois questions courtes et vous donne le bon téléchargement.
La page compare aussi LibrePhotos avec [LibrePhotos Viewer](/viewer) et le téléphone.
:::

## Pour mon propre ordinateur {#own-computer}

La plupart des gens installent LibrePhotos sur l’ordinateur où se trouvent leurs photos. Vous n’avez besoin d’aucun autre logiciel pour cela.

| Votre ordinateur | Ce qu’il faut installer | Bon à savoir |
| --- | --- | --- |
| PC Windows | [LibrePhotos pour Windows](windows-standalone.md) | Un installateur, comme les autres programmes. |
| Mac avec une puce Apple (M1 ou plus récente) | [LibrePhotos pour Mac](macos.md) <Since version="1.7.0" /> | Une app à placer dans le dossier Applications. |
| Mac avec une puce Intel | [LibrePhotos Viewer](/viewer), ou [Docker](#docker) | Le programme pour Mac ne fonctionne pas sur ces Mac. Le Viewer, si, mais il ne peut pas chercher selon ce qui figure sur une photo. |
| Linux | [LibrePhotos pour Linux](linux.md) <Since version="1.9.0" /> | Une seule commande dans un terminal. Ensuite, il se met à jour tout seul. |

### Quelle puce mon Mac possède-t-il ? {#mac-chip}

Cliquez sur le menu Apple en haut à gauche de l’écran et choisissez **À propos de ce Mac**. À côté de **Puce**, il est écrit
**Apple M1**, **M2** ou plus récent : c’est une puce Apple. Si c’est écrit **Processeur** et **Intel**, votre Mac a une puce
Intel.

### Que se passe-t-il après l’installation ? {#after-installing}

1. LibrePhotos s’ouvre dans sa propre fenêtre. Vos photos restent sur votre ordinateur.
   Le premier démarrage prend une minute ou deux.

   ![La page que LibrePhotos affiche au premier démarrage : LibrePhotos se prépare. C’est le premier démarrage. Cela prend une minute ou deux. LibrePhotos s’ouvre ensuite ici tout seul.](/img/guide/first-start-getting-ready.webp)

2. <Since version="1.8.0" /> LibrePhotos vous demande ce que vous voulez faire, votre nom et où se trouvent vos photos. Ce sont trois
   questions courtes.

   ![La première question : Que voulez-vous faire avec vos photos ? Retrouver mes photos, Les voir aussi sur mon téléphone, ou Les partager avec ma famille](/img/guide/first-start-question.webp)

3. <Since version="1.8.0" /> LibrePhotos lit vos photos. Les premières apparaissent après quelques secondes, les autres suivent toutes seules.

[Premiers pas](../user-guide/first-steps.md) continue à partir de là.

### LibrePhotos envoie-t-il mes photos sur internet ? {#uploads}

Non. LibrePhotos lit vos photos là où elles sont et ne les déplace pas, ne les copie pas et ne les envoie pas. Il télécharge
une seule fois depuis internet ce dont il a besoin pour reconnaître ce qui figure sur vos photos. Ensuite, vos photos et la
recherche fonctionnent aussi sans connexion internet.

## Pour un NAS ou un serveur, avec Docker {#docker}

Cette partie s’adresse aux personnes qui connaissent Docker. Choisissez-la pour un ordinateur toujours allumé, pour plusieurs personnes, ou pour un
Mac avec une puce Intel. Il y a deux configurations, et des guides pour deux plateformes :

- [Conteneur unique](unified-deployment.md) : un seul conteneur qui contient tout. La façon la plus simple avec Docker,
  avec la base de données SQLite intégrée ou votre propre PostgreSQL, y compris derrière votre propre reverse proxy.
- [Configuration Docker standard](standard-install.md) : Docker Compose avec des conteneurs séparés pour l’application web, le
  backend, PostgreSQL et un proxy nginx. Choisissez-la pour les serveurs très sollicités, ou quand vous voulez nginx devant.
- [Unraid](unraid.md) : Docker Compose sur un NAS Unraid.
- [Kubernetes](https://github.com/LibrePhotos/librephotos/tree/dev/deploy/k8s#kubernetes-installation) : des manifestes Kustomize
  dans `deploy/k8s`, avec leurs propres étapes d’installation et de mise à jour.

:::note
<Since version="1.5.0" /> Le conteneur unique exécute les modèles d’apprentissage automatique sur un GPU Intel, AMD ou NVIDIA, comme la configuration standard : donnez à son conteneur les mêmes réglages qu’au service `backend` dans [Utiliser l’accélération GPU](gpu.md). Jusqu’à la version 1.4.0, il ne fonctionnait que sur le CPU, et l’accélération GPU demandait la configuration standard avec l’image `reallibrephotos/librephotos-gpu`, réservée à NVIDIA.
:::
