---
title: "Unraid"
description: "Comment installer LibrePhotos sur Unraid avec Docker Compose."
sidebar_position: 12
---

:::info Pour les administrateurs
Cette page parle de Docker. Pour utiliser LibrePhotos sur votre propre ordinateur, installez plutôt [LibrePhotos pour Windows](windows-standalone.md), [pour Mac](macos.md) ou [pour Linux](linux.md).
:::

## Docker Compose {#docker-compose}

Vous devez télécharger docker-compose. Vous pouvez ajouter ceci à votre fichier /boot/config/go pour qu’il soit toujours disponible :

```bash
curl -L "https://github.com/docker/compose/releases/download/v2.5.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
chmod +x /usr/local/bin/docker-compose
```

Vérifiez qu’il fonctionne :

```bash
docker-compose --version
```

Créez un dossier sous /mnt/user (par exemple librephotos) ; il vous faudra y mettre deux fichiers :

```bash
mkdir /mnt/user/librephotos && cd /mnt/user/librephotos
```

Téléchargez ce fichier et enregistrez-le sous le nom .env :

```bash
wget -O .env https://raw.githubusercontent.com/LibrePhotos/librephotos/dev/deploy/compose/librephotos.env
```

​Téléchargez ce fichier dans le même dossier, en gardant son nom d’origine :

```bash
wget https://raw.githubusercontent.com/LibrePhotos/librephotos/dev/deploy/compose/docker-compose.yml
```

Vous devez modifier le fichier .env et définir les deux variables obligatoires : `scanDirectory`, le dossier qui contient vos photos (par exemple `/mnt/user/pictures`), et `data`, un dossier pour l’état interne de LibrePhotos : sa base de données, ses médias protégés, ses journaux et le cache de ses modèles (par exemple `/mnt/user/appdata/librephotos`). Créez les deux dossiers avant de démarrer la pile, et notez le port HTTP par défaut, 3000.

La clé de l’API de cartes ne se définit plus dans ce fichier. Après le premier démarrage, définissez-la sous votre avatar -> Administration -> Paramètres du site. Voir [Anciennes variables d’environnement](environment-variables.md#old-environment-variables) si vous préférez la fournir comme valeur par défaut au premier démarrage.

LibrePhotos devrait être accessible après quelques minutes de démarrage sur unraidip:3000, sauf si vous avez changé cela dans le fichier .env.

​Une fois cela fait, vous pouvez lancer les conteneurs en tapant :

```bash
docker-compose up -d
```

Les conteneurs démarrent alors en arrière-plan. Vous pouvez vérifier leur état avec :

```bash
docker logs {container name}
```

Vous obtenez le nom de chaque conteneur en tapant :

```bash
docker ps | grep librephoto
```

Enfin, vous pouvez accéder à l’interface à l’adresse http://unraidip:3000

Vous pouvez aussi suivre la progression depuis le shell en suivant le journal du backend. Il se trouve dans `logs/librephotos.log`, à l’intérieur du dossier `data` défini dans .env (avec l’exemple ci-dessus, c’est `/mnt/user/appdata/librephotos/logs/librephotos.log` ; `ownphotos.log` en 1.3.0 et avant, voir [Mise à niveau](upgrading.md#log-file-renamed)) :

```bash
tail -f /mnt/user/appdata/librephotos/logs/librephotos.log
```

Ou, quel que soit l’endroit où vous l’avez monté : le conteneur backend s’appelle toujours `backend` :

```bash
docker exec backend tail -f /logs/librephotos.log
```

Pour tout arrêter :

```bash
docker-compose down
```

Pour récupérer les mises à jour, exécutez :

```bash
docker-compose down
docker-compose pull
docker-compose up -d
```

Exécuter `docker-compose pull` seul ne télécharge que les nouvelles images ; les conteneurs continuent d’exécuter les anciennes jusqu’à ce qu’ils soient recréés, donc téléchargez les images puis relancez la pile.

Si votre installation est en 2025w44 ou plus ancienne, passez d’abord par la version 1.1.0 ; voir [Mise à niveau depuis une version antérieure à 2026w10](upgrading.md#old-releases).

Si vous venez de la 1.2.1 ou plus ancienne, exécutez une fois le nettoyage des miniatures après la mise à jour ; voir [Après une mise à niveau depuis la 1.2.1 ou plus ancienne](upgrading.md#strip-thumbnail-metadata).

## Problèmes de docker-compose après un redémarrage {#docker-compose-issues-when-rebooting}

Après un redémarrage, docker-compose n’est plus installé, car unRAID charge tout depuis la mémoire vive. Quelqu’un a créé une application Docker Compose Manager dans le catalogue d’applications d’unRAID. Elle s’assure que docker-compose est installé à chaque redémarrage d’unRAID, et ses auteurs travaillent actuellement sur une interface web.

Merci à [u/Tusc00](https://old.reddit.com/user/Tusc00) et à Martijn (Spiek90) pour cet [article](https://old.reddit.com/r/unRAID/comments/knaniy/librephotos/goeyy4l/) !

## Étapes suivantes {#next-steps}

Ensuite, consultez les [premiers pas après l’installation](../user-guide/first-steps.md).
