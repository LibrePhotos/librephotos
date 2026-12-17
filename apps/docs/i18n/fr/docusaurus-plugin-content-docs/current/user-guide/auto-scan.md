---
title: "Nouvelles photos d’elles-mêmes"
description: "Les nouvelles photos de vos dossiers apparaissent d’elles-mêmes. Comment cela fonctionne sur les lecteurs réseau et dans Docker, comment le désactiver, et comment analyser selon une planification ou depuis un script"
sidebar_position: 12
---

## Les nouvelles photos apparaissent d’elles-mêmes {#by-themselves}

<Since version="1.8.0" /> Copiez des photos dans votre dossier de photos. Après une demi-minute environ, LibrePhotos commence à les lire. Vous n’avez rien à cliquer. Cela fonctionne aussi pour :

- les nouveaux dossiers, avec tout ce qu’ils contiennent,
- les photos que vous déplacez ou renommez. Elles gardent leurs albums, leurs personnes et leurs notes,
- les photos que vous modifiez dans un autre programme,
- un fichier RAW, un fichier annexe (`.xmp`) ou la vidéo d’une Live Photo qui arrive après son image.

LibrePhotos attend qu’une copie soit terminée. Des milliers de photos d’une carte d’appareil photo deviennent quelques analyses, pas des milliers. Une analyse déjà en cours n’est jamais dérangée : LibrePhotos retient ce qui est nouveau et continue après elle.

<Since version="1.8.0" /> La ligne **Analyser la bibliothèque** dans **Bibliothèque** indique que les photos nouvelles et modifiées apparaissent d’elles-mêmes, si un dossier se trouve sur un lecteur réseau, si LibrePhotos ne peut regarder qu’une fois par heure (voir [plus bas](#too-few-folders)), et quand il a regardé vos dossiers de lui-même pour la dernière fois. Son bouton s’appelle alors **Rechercher de nouvelles photos maintenant** : il lance la même analyse que **Analyser**, pour quand vous ne voulez pas attendre. La chronologie vide et les pages vides **Photos**, **Vidéos**, **Captures d’écran**, **Documents** et **Ajoutés récemment** indiquent que ce que vous copiez dans votre dossier de photos y apparaît d’elles-mêmes, et combien de temps cela peut prendre quand vos dossiers ne sont regardés que de temps en temps. Un utilisateur qui n’est pas administrateur et peut importer est informé que ce qu’il importe y apparaît. Une page que vous avez ouverte affiche les nouvelles photos sans rechargement.

**Pendant que LibrePhotos était fermé**, il ne peut rien remarquer. Il compare donc vos dossiers avec votre bibliothèque une fois après chaque démarrage, quand votre ordinateur n’est pas occupé, et une fois par jour tant qu’il tourne. Il ne lit pour cela que les noms, les tailles et les dates, pas vos photos.

**Quand vous supprimez des photos** dans un dossier, LibrePhotos les marque un peu plus tard comme [manquantes](./missing-photos.md). Rien n’est retiré de votre bibliothèque tout seul : les photos restent avec leurs albums et leurs personnes jusqu’à ce que vous les retiriez. Une photo que vous avez déplacée vers un autre dossier de votre bibliothèque est retrouvée à sa nouvelle place et n’est pas manquante, y compris pendant qu’elle est encore copiée, jusqu’à 2 minutes ; une copie plus longue peut la faire apparaître comme manquante jusqu’à la fin de la copie. Tant qu’un disque est débranché ou qu’un autre disque a pris sa place, rien dessus n’est marqué manquant. Quand la plupart de vos photos semblent supprimées d’un coup, rien n’est marqué non plus ; **Rechercher de nouvelles photos maintenant** en donne alors la raison.

**Les photos qui ne sont que dans le cloud** (OneDrive, iCloud Drive, Dropbox) y restent. LibrePhotos ne les télécharge pas tout seul. Elles apparaissent quand elles sont sur votre ordinateur, par exemple après « Toujours conserver sur cet appareil ». Le bouton **Rechercher de nouvelles photos maintenant** les lit, et donc les télécharge.

### Quelle est la rapidité {#by-themselves-places}

| Où sont vos photos | Ce que fait LibrePhotos |
| --- | --- |
| Un disque de votre ordinateur, ou un lecteur USB | Les remarque tout de suite |
| Un lecteur réseau (NAS, SMB, NFS) | Regarde toutes les 6 heures, et après un démarrage |
| Docker sur un ordinateur Linux, photos sur son propre disque | Les remarque tout de suite |
| Docker Desktop sous Windows ou sur un Mac, et quelques autres montages spéciaux | Les remarque tout de suite quand le système le lui indique, et regarde aussi toutes les heures |
| Une bibliothèque avec des dossiers liés (liens symboliques) | Remarque tout de suite les dossiers qui ne sont pas liés, et regarde tous les dossiers toutes les heures |

Un lecteur réseau ne signale pas à LibrePhotos les changements qu’un autre ordinateur y fait. LibrePhotos regarde donc de lui-même, et laisse le lecteur tranquille entre-temps pour qu’il puisse se mettre en veille. 6 heures, c’est trop long pour vous ? Cliquez sur **Rechercher de nouvelles photos maintenant**, ou définissez une [planification](#scan-on-a-schedule).

Un lecteur USB peut être éjecté à tout moment. LibrePhotos le lâche quand Windows le demande. Quand vous le rebranchez, LibrePhotos y cherche de nouvelles photos.

### Activer ou désactiver {#switch-it-on-or-off}

Un administrateur trouve le commutateur **Les nouvelles photos apparaissent d’elles-mêmes** dans **Menu du compte > Administration > Paramètres du site**. Il s’applique à tout le monde.

- Il est activé dans le programme Windows et Mac, y compris après une mise à jour.
- Il est activé dans une nouvelle installation Docker.
- Il est désactivé dans une installation Docker que vous mettez à jour vers la 1.8.0. Activez-le quand vous voulez.

### « Les nouvelles photos n’apparaissent qu’une fois par heure » {#too-few-folders}

Ce message se trouve sous le commutateur quand un système Linux autorise trop peu de dossiers surveillés. LibrePhotos a besoin d’une surveillance par dossier, y compris pour un nouveau dossier bien après le démarrage, comme celui que crée une importation depuis un appareil photo. D’ici là, il regarde vos dossiers toutes les heures. <Since version="1.9.0" /> Les dossiers qu’un NAS crée pour lui-même, comme `@eaDir`, sont [ignorés](./library.md#system-folders) et n’en ont pas besoin. Augmentez la limite sur l’ordinateur qui fait tourner LibrePhotos (pour Docker : sur l’hôte, pas dans le conteneur) :

```bash
echo fs.inotify.max_user_watches=524288 | sudo tee /etc/sysctl.d/90-inotify.conf
sudo sysctl --system
```

LibrePhotos réessaie toutes les 5 minutes, donc les nouvelles photos apparaissent d’elles-mêmes quelques minutes après que vous avez augmenté la limite.

## Analyser selon une planification {#scan-on-a-schedule}

<Since version="1.4.0" />

Vous n’en avez besoin que lorsque les photos [n’apparaissent pas d’elles-mêmes](#by-themselves) assez vite, par exemple sur un lecteur réseau. La planification fonctionne que ce commutateur soit activé ou non.

Ouvrez **Menu du compte > Administration > Paramètres du site** et choisissez une planification sous **Analyser les bibliothèques automatiquement** :

- **Désactivée** (par défaut) : rien n’est analysé tant qu’un utilisateur ne clique pas sur **Analyser** dans la page Bibliothèque.
- **Toutes les heures** : au début de chaque heure.
- **Tous les jours**, à l’heure que vous saisissez.
- **Personnalisée** : les jours que vous choisissez, à l’heure que vous saisissez. Sans jour choisi, rien n’est enregistré et la planification que vous aviez reste.

Le réglage est enregistré dès que vous le changez, comme les autres paramètres du site. Rien ne demande de redémarrage.

### Ce que fait une exécution {#what-a-run-does}

Chaque exécution lance, pour chaque utilisateur qui a un dossier d’analyse, la même analyse que le bouton **Analyser** de la page Bibliothèque : une analyse incrémentale de leur dossier d’analyse, suivie de la détection habituelle des visages, des objets et des lieux. Tant que l’[intégration Nextcloud](./library.md#nextcloud-integration) est activée, le dossier Nextcloud d’un utilisateur est analysé aussi, juste après son dossier d’analyse. Les analyses apparaissent dans la liste des tâches comme n’importe quelle autre tâche **Analyser les photos**, lancée par l’utilisateur dont elles analysent la bibliothèque.

Une exécution n’empile jamais une analyse sur une autre. Un utilisateur dont l’analyse est encore en file d’attente ou en cours, depuis l’exécution précédente ou depuis un clic sur **Analyser**, est ignoré cette fois et repris par l’exécution suivante. C’est ce qui évite qu’une longue première analyse d’une grande bibliothèque soit relancée toutes les heures.

Un utilisateur dont le dossier d’analyse n’existe pas, ou dont l’adresse Nextcloud n’est pas autorisée, est compté comme échoué pour cette exécution, et aucune tâche n’est lancée pour lui.

### Heures et fuseaux horaires {#times-and-time-zones}

L’heure que vous saisissez est dans le fuseau horaire du serveur, que la ligne indique. Les images Docker tournent en UTC, donc **Tous les jours** à `03:00` signifie 03:00 UTC : 05:00 à Berlin en été, 23:00 la veille au soir à New York. La ligne d’état affiche la prochaine exécution dans votre propre fuseau horaire, pour que vous puissiez vérifier ce que vous avez défini.

Une exécution **Personnalisée** qui a dû attendre dans une file d’attente chargée au-delà de minuit compte quand même comme une exécution du jour où elle était prévue.

### La ligne d’état {#the-status-line}

Sous le réglage, une ligne indique ce qu’a fait la dernière exécution et quand aura lieu la suivante, par exemple :

- _Dernière exécution le 14 oct. 2026, 03:00 : 3 bibliothèques analysées. Prochaine exécution le 15 oct. 2026, 03:00._
- _Analyse en cours : anna._ Les analyses de cette exécution sont en file d’attente ou en cours.
- _bob ignoré : une analyse était encore en cours._
- _Impossible d’analyser carla ; voir Journaux du worker._ Sa bibliothèque n’a pas pu être analysée, ou son analyse a échoué. La tâche dans **Journaux du worker** en donne la raison, par exemple que le dossier d’analyse semble démonté (voir [Photos manquantes](./missing-photos.md#when-a-scan-asks-is-the-library-mounted)).

### Pourquoi une analyse toutes les heures coûte peu {#why-a-scan-every-hour-is-cheap}

Une analyse incrémentale ne lit que les fichiers nouveaux ou modifiés depuis la dernière fois qu’une analyse les a lus. Un fichier dans lequel LibrePhotos a lui-même écrit des métadonnées ne compte pas comme modifié (voir [Comment une nouvelle analyse traite vos modifications](./exif-data.md#how-a-rescan-treats-your-edits)). Sur une bibliothèque où rien n’a changé, une exécution parcourt les dossiers, compare la date de modification de chaque fichier avec celle qu’elle a enregistrée, et se termine.

Seule une analyse qui a parcouru toute la bibliothèque sert de référence à l’analyse suivante. Une analyse annulée, échouée, ou qui n’a couvert que quelques fichiers (un import, un seul dossier) n’en est pas une, donc la prochaine analyse planifiée reprend aussi ce que celle-là n’a pas atteint.

Une analyse qui ne progresse plus, par exemple parce qu’un worker est mort, est marquée échouée au bout d’un moment ([`STUCK_JOB_HOURS`](../installation/environment-variables.md#stuck-jobs), 24 heures par défaut) et ne compte plus comme en cours, donc la planification reprend cette bibliothèque. Une longue analyse qui progresse encore est laissée tranquille.

## Informer LibrePhotos de nouveaux fichiers {#tell-librephotos-about-new-files}

<Since version="1.4.0" />

Sur la plupart des ordinateurs, les nouveaux fichiers [apparaissent d’eux-mêmes](#by-themselves), et vous n’avez besoin de rien de ceci. Quand quelque chose en dehors de LibrePhotos sait déjà quels fichiers sont nouveaux, comme un outil de synchronisation, un script d’envoi depuis un appareil photo ou un surveillant de dossier, il peut les nommer, et ils apparaissent quelques secondes après l’appel :

```bash
curl -u myuser:mypassword -H 'Content-Type: application/json' \
  -d '{"paths": ["/data/2026/10/IMG_2041.jpg", "/data/2026/10/IMG_2041.CR3"]}' \
  "http://localhost:3000/api/scan-files/"
```

`POST /api/scan-files/` accepte jusqu’à 1 000 chemins, **tels que LibrePhotos les voit** (dans le conteneur, c’est le dossier d’analyse défini pour votre utilisateur, comme `/data/...`, pas le dossier de l’hôte). Il s’authentifie comme tous les autres points d’accès, avec le mot de passe de votre utilisateur en authentification Basic ou avec un jeton d’accès JWT (voir [Authentification de l’API](./api-authentication.md)) ; un script qui tourne pendant des jours est plus simple avec l’authentification Basic, car un jeton d’accès expire au bout de 5 minutes. Utilisez HTTPS, ou appelez-le depuis la même machine.

L’appel lance une tâche **Analyser les photos** pour ces fichiers et répond tout de suite :

```json
{"status": true, "job_id": "…", "job_ids": ["…"], "file_count": 2, "removed_count": 0, "ignored_paths": []}
```

- Un fichier est lu quand il est nouveau ou modifié, comme avec **Analyser**. Ses objets, ses lieux et ses visages suivent comme après n’importe quelle analyse.
- <Since version="1.5.0" /> Un chemin peut aussi être un dossier. Ses fichiers, et ceux de ses sous-dossiers, sont analysés, donc un dossier copié ou déplacé d’un coup dans la bibliothèque est repris avec un seul chemin. Les dossiers cachés et les dossiers qui correspondent aux motifs à ignorer dans les paramètres du site sont écartés, comme avec **Analyser**. Un dossier compte pour un seul chemin dans `file_count`. Un sous-dossier illisible est listé dans les erreurs de la tâche et n’arrête pas l’analyse.
- Seuls les fichiers et dossiers existants dans votre dossier d’analyse ou d’import sont analysés. Les chemins qui n’existent pas et tout ce qui est hors de votre bibliothèque sont listés dans `ignored_paths`. Quand il ne reste aucun chemin dans l’une ou l’autre liste, la réponse est une erreur 400 avec le code `no_files_to_scan`.
- Tant qu’une de vos analyses tourne, la réponse est une erreur 409 (`job_already_running`) avec le `job_id` de cette tâche. Rien n’est mis en file d’attente ni modifié alors : renvoyez les chemins plus tard. La prochaine analyse planifiée reprend aussi les fichiers.
- Une telle analyse ne compte jamais comme l’analyse de toute la bibliothèque à laquelle la prochaine **Analyse** se compare, donc elle ne peut pas faire manquer un fichier à une analyse ultérieure.

### Informer LibrePhotos des fichiers supprimés {#tell-librephotos-about-deleted-files}

<Since version="1.5.0" />

Les fichiers supprimés ou sortis de la bibliothèque vont dans une seconde liste, `removed_paths` (jusqu’à 1 000 aussi). Leurs photos sont marquées manquantes tout de suite, comme le ferait la prochaine analyse de toute la bibliothèque (voir [Photos manquantes](./missing-photos.md)), au lieu d’afficher un fichier cassé d’ici là. Un appel peut ne nommer que des chemins supprimés ; il ne lance alors aucune analyse, et `job_id` vaut `null`.

```bash
curl -u myuser:mypassword -H 'Content-Type: application/json' \
  -d '{"paths": ["/data/2026/sorted/IMG_2041.jpg"], "removed_paths": ["/data/2026/10/IMG_2041.jpg"]}' \
  "http://localhost:3000/api/scan-files/"
```

- Un chemin supprimé doit se trouver dans votre bibliothèque et ne doit plus exister. Il désigne le fichier d’une de vos photos à ce chemin ou, s’il n’y en a pas, tous les fichiers de vos photos en dessous, donc un dossier supprimé ou déplacé est un seul chemin. `removed_count` dans la réponse indique combien de fichiers ont été marqués manquants. Les chemins qui existent encore, qui sont hors de votre bibliothèque ou qui ne désignent aucun fichier à vous sont listés dans `ignored_paths`.
- Un fichier dont la copie exacte est encore dans votre bibliothèque n’est pas marqué manquant : la copie le reprend, comme lors d’une analyse.
- Un fichier déplacé dans la bibliothèque a son ancien chemin dans `removed_paths` et son nouveau chemin dans `paths`, comme ci-dessus. La photo garde ses albums, ses visages et ses modifications : l’analyse retrouve le même fichier à sa nouvelle place et le rend à la photo.
- Les vérifications de la détection des fichiers manquants de l’analyse s’appliquent. Quand votre dossier d’analyse semble démonté, ou que plus de photos que la limite de photos manquantes des paramètres du site ne l’autorise perdraient tous leurs fichiers, la réponse est une erreur 409 avec le code `library_unavailable`, son message en donne la raison, et rien n’est modifié. Renvoyez les chemins une fois la bibliothèque de retour. <Since version="1.8.0" /> Cela inclut un fichier supprimé qui ne peut pas être lu, ou un fichier sur un disque ou un partage de votre bibliothèque qui semble démonté (voir [Quand un partage de votre bibliothèque tombe](./missing-photos.md#when-a-share-in-your-library-drops)).
- `paths` et `removed_paths` sont des listes séparées exprès : une faute de frappe dans `paths` est ignorée, jamais lue comme « ce fichier a disparu ».

### Un surveillant de dossier {#a-folder-watcher}

Ce script surveille la bibliothèque sur l’hôte avec `inotifywait` (paquet `inotify-tools`, plus `curl` et `jq`). Il collecte ce qui a changé et l’envoie quand plus rien n’a changé depuis 30 secondes, donc une rafale d’imports est un seul appel. Les fichiers et dossiers nouveaux et modifiés vont dans `paths`, les supprimés et déplacés ailleurs dans `removed_paths`. Un lot est conservé quand la réponse est une erreur 409 et renvoyé avec le suivant.

```bash
#!/usr/bin/env bash
# The library on the host, and the same folder as LibrePhotos sees it.
HOST_ROOT=/srv/photos
LP_ROOT=/data
URL=http://localhost:3000/api/scan-files/
# LP_USER and LP_PASSWORD come from the environment.

paths=()
removed=()

to_json() { printf '%s\n' "$@" | jq -R . | jq -sc 'map(select(. != ""))'; }

send() {
  [ $(( ${#paths[@]} + ${#removed[@]} )) -eq 0 ] && return
  body=$(jq -nc --argjson p "$(to_json "${paths[@]}")" \
    --argjson r "$(to_json "${removed[@]}")" '{paths: $p, removed_paths: $r}')
  status=$(curl -s -o /dev/null -w '%{http_code}' -u "$LP_USER:$LP_PASSWORD" \
    -H 'Content-Type: application/json' -d "$body" "$URL")
  # 409: a scan is running, or the library looks unmounted. Keep the batch.
  if [ "$status" != 409 ]; then paths=(); removed=(); fi
}

inotifywait -m -r -q -e close_write -e moved_to -e create -e delete -e moved_from \
  --format $'%e\t%w%f' "$HOST_ROOT" |
  # Ends when inotifywait does; a read that times out (status above 128) means 30 quiet seconds.
  while IFS=$'\t' read -r -t 30 events path || [ $? -gt 128 ]; do
    if [ -z "$path" ]; then send; continue; fi
    path="$LP_ROOT${path#"$HOST_ROOT"}"
    case "$events" in
      DELETE*|MOVED_FROM*) removed+=("$path") ;;
      # A new file is sent once it is written (CLOSE_WRITE), a new folder at once.
      CREATE,ISDIR|CLOSE_WRITE*|MOVED_TO*) paths+=("$path") ;;
    esac
    [ $(( ${#paths[@]} + ${#removed[@]} )) -ge 1000 ] && send
  done
```

Pour éviter qu’une bibliothèque calme soit appelée toutes les 30 secondes, le script n’envoie que lorsqu’il a quelque chose.

#### L’exécuter comme un service {#run-it-as-a-service}

Enregistrez le script sous `/usr/local/bin/librephotos-watcher` et rendez-le exécutable (`chmod +x`). Mettez vos identifiants dans `/etc/librephotos-watcher.env`, lisible par root seulement (`chmod 600`) :

```
LP_USER=myuser
LP_PASSWORD=mypassword
```

Laissez ensuite systemd démarrer le script au démarrage de l’ordinateur, et chaque fois qu’il s’arrête, avec `/etc/systemd/system/librephotos-watcher.service` :

```ini
[Unit]
Description=Tell LibrePhotos about changed photos
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/local/bin/librephotos-watcher
EnvironmentFile=/etc/librephotos-watcher.env
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

Démarrez-le avec `sudo systemctl enable --now librephotos-watcher`, et lisez ce qu’il signale avec `journalctl -u librephotos-watcher`.

#### Limites {#limits}

<Since version="1.5.0" />

Un surveillant de dossier n’entend parler que des changements que voit sa propre machine. Gardez aussi la [planification](#scan-on-a-schedule) activée, par exemple **Tous les jours**, pour rattraper ce que le surveillant manque.

- **Partages réseau.** inotify ne signale que les changements faits via le noyau de la machine sur laquelle il tourne. Faites tourner le surveillant sur la machine qui écrit les fichiers, comme le NAS ou le serveur de fichiers, pas sur une machine qui monte le partage. Sur un montage NFS ou SMB, les fichiers qu’une autre machine ajoute, modifie ou supprime ne produisent aucun événement ; comptez sur la planification dans ce cas.
- **Grandes bibliothèques.** `inotifywait -r` pose une surveillance par dossier, et le noyau limite le nombre de surveillances qu’un utilisateur peut poser (`fs.inotify.max_user_watches`, seulement 8 192 sur les anciens noyaux). Pour une grande bibliothèque, augmentez la limite :

  ```bash
  echo fs.inotify.max_user_watches=524288 | sudo tee /etc/sysctl.d/90-inotify.conf
  sudo sysctl --system
  ```

  Quand la limite est trop basse, `inotifywait` signale `upper limit on inotify watches reached` au démarrage (dans le journal du service), et les dossiers au-delà de la limite ne sont pas surveillés. Mettre en place les surveillances d’une grande bibliothèque prend aussi un moment ; les changements faits pendant ce temps ne sont pas signalés.
- **Conteneurs.** Faites tourner le surveillant sur l’hôte, pas dans un conteneur dans lequel la bibliothèque est montée. Avec Docker Desktop sous macOS ou Windows, et pour une bibliothèque sur un lecteur Windows sous WSL (`/mnt/c/...`), les changements faits sur l’hôte ne produisent souvent aucun événement dans le conteneur.
- **Interruptions.** Rien n’est signalé tant que le surveillant ne tourne pas, par exemple pendant un redémarrage.

## Avec une tâche cron sur l’hôte {#with-a-cron-job-on-the-host}

Vous pouvez aussi lancer une analyse depuis l’hôte, par exemple quand vous voulez une planification différente par utilisateur ou que vous gérez déjà vos tâches avec cron :

```
sudo docker exec --user root backend python3 manage.py scan
```

`backend` est le nom de conteneur par défaut défini par `container_name:` dans `docker-compose.yml` ; remplacez-le par le vôtre si vous l’avez changé (voir [Changer les noms des conteneurs](../installation/environment-variables.md#changing-the-container-names)).

La commande simple `scan` est aussi incrémentale. Utilisez `scan -f` pour forcer un retraitement complet de chaque fichier, ou `scan -s /path/a.jpg /path/b.jpg` pour analyser des fichiers précis. <Since version="1.5.0" /> `scan -s` accepte aussi des dossiers et analyse les fichiers qu’ils contiennent. Voir [Commandes de gestion](./library.md#management-commands) pour la liste complète.

:::note Utilisateurs de Nextcloud
`manage.py scan` n’analyse que le dossier d’analyse local. Pour analyser depuis la ligne de commande une [bibliothèque Nextcloud](./library.md#nextcloud-integration) connectée, lancez `manage.py scan -n`, et planifiez-le séparément avec cron.
:::

Une entrée cron qui appelle régulièrement cette commande :

```
# Every day at 3 AM
0 3 * * * sudo docker exec --user root backend python3 manage.py scan >/dev/null 2>&1
```

Contrairement à la planification des paramètres du site, la commande analyse chaque bibliothèque à tour de rôle pendant que vous attendez et ne vérifie pas si une analyse tourne déjà, donc gardez un intervalle plus long que la durée d’une analyse. Utilisez l’une ou l’autre, pas les deux.
