---
title: "Installation Docker standard"
description: "Déploiement classique à plusieurs conteneurs avec un proxy nginx."
sidebar_position: 11
---

:::info Pour les administrateurs
Cette page concerne Docker. Pour utiliser LibrePhotos sur votre propre ordinateur, installez plutôt [LibrePhotos pour Windows](windows-standalone.md), [pour Mac](macos.md) ou [pour Linux](linux.md).
:::

## Docker Compose {#docker-compose}

Nous vous recommandons d’utiliser docker compose, car c’est ce qui se rapproche le plus de l’environnement de démonstration et de développement.

### Compatibilité {#compatibility}

Il vous faut un processeur x86 ou ARM64, et il est recommandé d’avoir 4 Go de RAM. Avec sa mémoire et sa puissance de calcul limitées, ARM64 sera moins rapide.

### Taille {#size}

Il vous faut au moins 10 Go d’espace disque pour les images Docker, les miniatures, la base de données et les modèles d’apprentissage automatique.

### 🚀 Installation {#-installation}

Clonez le dépôt : `git clone https://github.com/LibrePhotos/librephotos.git`

Allez dans le dossier deploy/compose : `cd librephotos/deploy/compose`

Copiez le fichier de variables modèle (il contient des options comme l’emplacement de vos photos) : `cp librephotos.env .env`

:::info

Il est important de le renommer en .env. Sinon, docker compose ne trouve pas vos variables.

:::

Ouvrez `.env` dans votre éditeur de texte préféré et faites les modifications nécessaires. Par exemple, avec nano : `nano .env`

N’oubliez pas de créer les dossiers que vous avez indiqués dans le fichier `.env` s’ils n’existent pas.

:::warning Changement du montage du volume pour PostgreSQL v18+
Si vous utilisez Postgres v18+, vous devez monter votre volume de base de données sur `/var/lib/postgresql` au lieu de `/var/lib/postgresql/data`. Voir la [référence des variables d’environnement](environment-variables.md#postgresql-v18-volume-mount-change) pour les détails.
:::

Démarrez LibrePhotos avec `docker compose up -d`

LibrePhotos devrait être accessible après quelques minutes de démarrage sur [localhost:3000](http://localhost:3000)

## Étapes suivantes {#next-steps}

Ouvrez LibrePhotos dans votre navigateur. Il pose trois questions : ce que vous voulez faire, votre nom et un mot de passe, puis le dossier de vos photos. Le premier compte est l’administrateur, faites donc cette étape juste après l’installation. Les importations, les inscriptions et tout le reste se trouvent dans la **zone d’administration**.

Pour plus de détails, consultez le [guide des premiers pas](../user-guide/first-steps.md).

### Mise à jour {#updating}

Pour mettre à jour LibrePhotos avec Docker Compose, actualisez d’abord votre copie du dépôt afin de récupérer aussi les changements de `docker-compose.yml`, puis mettez à jour les conteneurs en cours d’exécution. Depuis le dossier `librephotos/deploy/compose` créé lors de l’installation de LibrePhotos, lancez :

```sh
git pull            # updates docker-compose.yml and the other tracked files
docker compose down
docker compose pull # only refreshes the container images
docker compose up -d
```

Pendant que le backend met à jour la base de données, l’application web affiche « LibrePhotos is updating », et `docker compose ps` indique le backend comme `starting` jusqu’à ce qu’il réponde (`healthy`). Si la mise à jour échoue, le backend reste actif en `unhealthy` et l’application web en donne la raison ; voir [« LibrePhotos is updating »](upgrading.md#updating-screen). <Since version="1.4.0" /> Jusqu’à la version 1.3.0, le backend n’avait pas de contrôle de santé, et une mise à jour échouée le faisait redémarrer en boucle.

:::caution Vous venez de la version 2025w44 ou plus ancienne ?

Les versions après la 1.1.0 ne peuvent pas mettre à niveau directement une base de données antérieure à 2026w10. Passez d’abord par la 1.1.0, comme décrit dans [Mise à niveau depuis une version antérieure à 2026w10](upgrading.md#old-releases).

:::

:::note Vous venez de la version 1.2.1 ou plus ancienne ?

Lancez une fois le nettoyage des miniatures après la mise à jour, pour que les anciennes miniatures ne contiennent plus la position GPS de la photo. Voir [Après une mise à niveau depuis la version 1.2.1 ou plus ancienne](upgrading.md#strip-thumbnail-metadata).

:::

:::note

`docker compose pull` télécharge seulement les images de conteneur plus récentes. `docker-compose.yml` est un fichier suivi dans le dépôt et reçoit de nouveaux réglages au fil du temps. Les versions récentes, par exemple, ont ajouté les lignes qui transmettent `workerConcurrency` et `frontendBaseUrl` de votre `.env` vers le backend, et ont changé le chemin du volume de base de données pour Postgres v18+. Si votre `docker-compose.yml` date d’avant ces changements, définir les variables correspondantes dans `.env` n’a aucun effet tant que vous n’avez pas fait `git pull`.

Votre `.env` n’est pas suivi par git, donc `git pull` ne touchera pas à vos réglages. Après la mise à jour, comparez-le au fichier `librephotos.env` fourni pour repérer les nouvelles variables documentées.

Si vous avez modifié `docker-compose.yml` vous-même (par exemple pour donner un GPU au backend ou pour fixer des limites de ressources, comme décrit dans la [référence des variables d’environnement](environment-variables.md)), `git pull` peut refuser la mise à jour ou signaler un conflit. Lancez `git stash` avant le pull et `git stash pop` ensuite, puis réappliquez vos changements sur le fichier mis à jour.

:::
