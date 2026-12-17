---
title: "Processeur et mémoire"
description: "Combien de workers en arrière-plan et de services de visages LibrePhotos lance, et comment limiter le processeur et la mémoire qu’il utilise."
---

:::info Pour les administrateurs
Les programmes Windows et Mac fonctionnent sans aucun de ces réglages. Cette page s’adresse aux personnes qui font tourner LibrePhotos avec Docker ou qui modifient son démarrage.
:::

Le conteneur backend exécute deux choses : **uvicorn**, qui répond aux requêtes de l’API, et un groupe de **workers en arrière-plan**, qui analysent votre bibliothèque (miniatures, détection des visages, légendes). Presque tout le processeur et toute la mémoire que LibrePhotos utilise vont aux workers en arrière-plan.

<Since version="1.7.0" /> LibrePhotos choisit lui-même le nombre de workers, d’après ce que le conteneur peut utiliser : les cœurs et la mémoire d’une limite Docker `cpus:`/`mem_limit:` ou Kubernetes (cgroup v1 ou v2), et non ceux de l’hôte. Le nombre visé dépend du choix **Workers en parallèle** dans la zone d’administration :

- **Doux** : un seul worker. L’analyse est lente, la machine reste pleinement utilisable.
- **Équilibré** (par défaut) : la moitié des cœurs, au maximum 4.
- **Première importation rapide** : tous les cœurs sauf un, au maximum 8, jusqu’à la fin de la première importation ; ensuite, LibrePhotos repasse tout seul sur Équilibré.

Chaque choix est ensuite limité à la mémoire qu’il peut utiliser, soit 60 % de la mémoire disponible (80 % pour Rapide), en comptant comme disponible ce que LibrePhotos occupe déjà lui-même. Le budget additionne ce qui tourne : environ 300 Mo pour le serveur web, les services auxiliaires activés (métadonnées 150 Mo, miniatures RAW 150 Mo, photos similaires 120 Mo, étiquettes et recherche 700 Mo, légendes 1,1 Go, reconnaissance de texte 400, 550 ou 950 Mo pour PP-OCRv6 Tiny, Small ou Medium), les services de visages (voir [Visages en parallèle](#faces-in-parallel)) et 600 Mo par worker. Sur SQLite, 4 workers au maximum tournent, car SQLite n’a qu’un seul rédacteur. Un worker au moins tourne toujours ; quand même celui-ci ne tient pas, la zone d’administration le signale. Seuls les workers du choix actuel tournent : un serveur Équilibré au repos occupe donc la mémoire de 4 workers, et non des 8 que Première importation rapide peut lancer. Quand le conteneur manque de mémoire, LibrePhotos arrête un worker inactif à la fois, ce qui libère sa mémoire, puis les relance dès qu’un worker entier tient de nouveau (600 Mo au-dessus du seuil de mémoire faible), sans redémarrage. Un worker qui dépasse 1,5 Go est arrêté et remplacé, et sa tâche est relancée.

Pour fixer vous-même le nombre, utilisez `workerConcurrency` dans votre `.env` (la variable qu’il renseigne est `WORKER_CONCURRENCY`) ; il l’emporte sur le choix de la zone d’administration :

```bash
# One background worker
workerConcurrency=1
```

## Visages en parallèle {#faces-in-parallel}

<Since version="1.7.0" /> Rechercher les visages s’exécute sur les workers lourds, et chaque worker lourd dispose de son propre service de visages, de sorte que les workers n’attendent pas les photos des autres. Ce nombre ne se règle pas : LibrePhotos le calcule avec les workers, d’après le budget de mémoire ci-dessus et, sur un GPU, la mémoire du GPU :

- au plus un par worker lourd, donc **Doux** en a toujours un ;
- autant que la mémoire restante après les workers le permet, au coût indiqué ci-dessous pour chacun ;
- sur un GPU, autant que peuvent en contenir 80 % de la mémoire GPU libre, et deux au maximum : un GPU traite leurs photos l’une après l’autre, et dans nos mesures un troisième et un quatrième service de visages n’ont pas accéléré la recherche des visages. LibrePhotos lit la mémoire du GPU avec `nvidia-smi` ; pour un GPU AMD ou Intel, ou un GPU NVIDIA sans `nvidia-smi` dans le conteneur, il ne peut pas la connaître, donc un seul service de visages tourne sur le GPU ;
- 8 au maximum.

| Modèle de visages | Mémoire par service de visages, CPU | GPU (WebGPU) : mémoire | Mémoire GPU |
| --- | --- | --- | --- |
| `buffalo_sc` (par défaut) | 250 Mo | 450 Mo | 150 Mo |
| `buffalo_s` | 350 Mo | 550 Mo | 200 Mo |
| `buffalo_m` | 450 Mo | 750 Mo | 450 Mo |
| `buffalo_l` | 600 Mo | 1,1 Go | 550 Mo |
| `antelopev2` | 650 Mo | 1,25 Go | 700 Mo |

Ces chiffres viennent de mesures de chaque modèle, avec une marge : sur le processeur sous Windows et Linux (glibc), et sur le GPU avec WebGPU sous Windows (GTX 1660 Ti). Tant que le premier service de visages n’a pas chargé son modèle, LibrePhotos ne sait pas encore s’il tourne sur le GPU ; il prévoit donc avec les coûts du GPU et un seul service de visages, et en ajoute dès qu’il le sait. La zone d’administration (**Paramètres du site → Workers en parallèle**) montre combien de services de visages le choix donne, ce qu’ils coûtent, ce qui les limite et combien tournent en ce moment.

Les services de visages supplémentaires démarrent quand Rechercher les visages a du travail en attente, s’arrêtent deux minutes après leur dernière photo, et écoutent sur le port de reconnaissance des visages plus 100, 200, ... (8105, 8205, ... par défaut ; `SIDECAR_PORT_FACE_RECOGNITION` les décale en conséquence). Quand la mémoire devient faible, un service de visages s’arrête à chaque tour avant qu’un worker ne doive le faire ; un service de visages qui dépasse deux fois son coût (au moins 500 Mo de plus) est redémarré. Sur le processeur, les services de visages supplémentaires exécutent ONNX Runtime avec leur part des cœurs (les cœurs divisés par le nombre de services de visages), pour ne pas se les disputer ; `ONNX_INTRA_OP_THREADS`, si vous le définissez, s’applique plutôt à tous.

`FACE_SIDECAR_REPLICAS` (`faceSidecarReplicas` dans votre `.env`) demande un nombre de services de visages. Il est seulement abaissé à ce qui tient, jamais relevé au-delà, et le journal le dit quand il est abaissé :

```bash
# At most two face services, even when more would fit
faceSidecarReplicas=2
```

Avec une limite de mémoire du conteneur (`mem_limit:` dans Compose), tout cela est limité par cette limite, et non par la mémoire de l’hôte : avec 4 Go, un worker et un service de visages tournent, quel que soit le modèle ; avec 8 Go et 4 cœurs, Équilibré donne deux workers avec un service de visages chacun et Rapide en donne trois, avec `buffalo_sc` comme avec `buffalo_l`. Sur un Raspberry Pi ou une autre petite carte ARM64, le processeur est la limite avant la mémoire : chaque service de visages utilise tous les cœurs pour une photo, donc un deuxième aide moins que sur un PC. Choisissez Doux si la carte fait autre chose. Les coûts ci-dessus n’ont pas été mesurés sur ARM64.

## Si vous voulez aussi un plafond strict {#if-you-also-want-a-hard-cap}

Une fois le nombre de workers raisonnable, une limite du conteneur est une bonne sécurité :

```yaml
services:
  backend:
    cpus: 2.0
    mem_limit: 4g
```

`cpuset` fonctionne aussi, si vous préférez attacher LibrePhotos à des cœurs précis plutôt que de lui donner une fraction de tous :

```yaml
services:
  backend:
    cpuset: "0-2"
```

Sous Docker Swarm, l’équivalent est un bloc `deploy.resources` :

```yaml
services:
  backend:
    deploy:
      resources:
        limits:
          cpus: "2.0"
          memory: 4G
```

:::note
`cpu_shares` ne définit qu’une priorité *relative* entre conteneurs et n’a aucun effet visible quand rien d’autre ne se dispute le processeur, ce qui explique qu’il semble souvent ne rien faire.
:::

## Threads par modèle {#threads-per-model}

Chaque service d’apprentissage automatique est un processus distinct, et par défaut chaque modèle peut y utiliser un thread par cœur physique. Quand plusieurs sont occupés pendant une analyse, ils se disputent les mêmes cœurs. `ONNX_INTRA_OP_THREADS` limite chaque modèle à ce nombre de threads (`0` ou non défini garde la valeur par défaut), ce qui va bien avec une limite `cpus:` : réglez-le sur le nombre de cœurs que vous donnez au conteneur, ou moins. <Since version="1.5.0" /> Les modèles de reconnaissance des visages le suivent aussi ; jusqu’à la 1.4.0, la bibliothèque qui les charge ne transmettait pas ce réglage.

## Mémoire que les modèles gardent entre les photos {#memory-the-models-keep-between-photos}

ONNX Runtime garde une réserve de mémoire (arena) par modèle : dès qu’un modèle a eu besoin d’un tampon, il le conserve tant que le modèle reste chargé. Pour la reconnaissance de texte (OCR) et les légendes, dont la taille d’entrée change d’une photo à l’autre, cela gardait la mémoire de la plus grande photo jamais vue, plusieurs centaines de Mo chacun. Depuis la 1.3.0, ces deux services tournent sans l’arena, ce qui coûte quelques pour cent de vitesse ; les autres modèles la gardent. `ONNX_CPU_ARENA=1` redonne l’arena à tous les modèles, `ONNX_CPU_ARENA=0` l’enlève à tous. <Since version="1.5.0" /> Cela inclut les modèles de reconnaissance des visages, qui gardaient leur valeur par défaut jusqu’à la 1.4.0.

Les services démarrent aussi avec `OPENBLAS_NUM_THREADS=1`, sauf si vous le définissez : leur gros du travail se fait dans ONNX Runtime, et sinon chacun réservait des tampons pour un thread par cœur.

<Since version="1.7.0" /> Les images Docker démarrent chaque processus avec deux réglages de l’allocateur de mémoire de glibc, sauf si vous les définissez : `MALLOC_ARENA_MAX=2` (au plus deux tas par processus au lieu de huit par cœur, chacun gardant sa propre mémoire libre) et `MALLOC_MMAP_THRESHOLD_=131072` (un tampon de 128 Ko ou plus, une photo décodée, une miniature, un tenseur ONNX Runtime, vient du système et lui est rendu quand il est libéré, alors que glibc relevait sinon cette limite à 32 Mo après le premier grand tampon et gardait les tampons libérés dans le tas). Mesuré sur une analyse de 159 fichiers sur 12 cœurs avec quatre workers, le pic du conteneur est passé de 3,25 Go à 2,33 Go dans le même temps ; les workers, le service Objets et le service de miniatures occupaient chacun environ un tiers de moins. Donnez à l’un ou l’autre une valeur vide pour retrouver la valeur par défaut de glibc.

:::warning
Ne limitez pas le conteneur au point que la première analyse ne puisse pas se terminer. La détection des visages et les légendes chargent des modèles volumineux ; en dessous d’environ 2 Go de mémoire, le noyau tuera le backend, et *cela* est bien une mort par manque de mémoire.
:::

## Requêtes simultanées {#requests-at-the-same-time}

Deux réglages dimensionnent l’API web, séparément des workers en arrière-plan. `WEB_CONCURRENCY` est le nombre de processus uvicorn qui répondent aux requêtes. Le `.env` fourni le règle via `gunniWorkers` (par défaut `2`) ; l’image backend utilise `1` par défaut et l’image à conteneur unique `4`. `WEB_THREADS` (par défaut `16`) est le nombre de requêtes que chaque worker traite à la fois, chacune occupant un thread tant qu’elle s’exécute. Avec plus d’un worker, chacun est redémarré après `WEB_MAX_REQUESTS` requêtes.

<Since version="1.7.0" /> Dans les images Docker (Linux) avec plus d’un worker, le serveur web charge Django et chaque route une seule fois et crée ses workers par fork à partir de ce processus (`python -m librephotos.web_server`, un lanceur léger autour d’uvicorn), de sorte que les workers partagent la mémoire du code chargé au lieu de charger chacun sa copie : le parent occupe environ 105 Mo et chaque worker supplémentaire environ 15 Mo en propre au repos et environ 95 Mo après un test de charge, alors que jusqu’à la 1.6.0 chaque worker prenait environ 110 Mo au repos. Voir [Mémoire des processus Django](../development/contribution/backend/memory.md). Un worker redémarré après `WEB_MAX_REQUESTS` est de nouveau créé par fork à partir du même parent. Avec un seul worker, avec `--reload` (`DEBUG=1`) et sous Windows et macOS, uvicorn démarre comme avant.

| Variable | Clé `.env` | Par défaut | Ce qu’elle fait |
| --- | --- | --- | --- |
| `WEB_CONCURRENCY` | `gunniWorkers` | `1` (image backend), `4` (image à conteneur unique) | Nombre de processus uvicorn. Au-dessus de `1`, chaque worker est recyclé après `WEB_MAX_REQUESTS` requêtes, pour qu’un worker recyclé n’arrête jamais toute l’API. |
| `WEB_MAX_REQUESTS` | _(aucune)_ | `10000` | Avec plus d’un worker, le nombre de requêtes qu’un worker traite avant d’être redémarré, plus un supplément aléatoire pouvant aller jusqu’à un dixième, pour que les workers ne redémarrent pas au même moment. <Since version="1.7.0" /> Jusqu’à la 1.6.0, la valeur par défaut était `50` dans l’image backend et `2000` dans l’image à conteneur unique, et tous les workers redémarraient ensemble : l’ouverture de l’application web seule représente environ 70 requêtes, et un serveur très sollicité passait une grande partie de son processeur à relancer des workers et répondait entre-temps à certaines requêtes par une erreur 502. |
| `WEB_THREADS` | _(aucune)_ | `16` | Requêtes qu’un worker uvicorn traite en même temps ; les requêtes suivantes attendent un thread libre. |

## Versions antérieures {#earlier-versions}

Comment les versions plus anciennes différaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.6.0**

- Il y avait un worker par cœur de l’hôte, quelle que soit la limite du conteneur.
- [Visages en parallèle](#faces-in-parallel) : il y avait un seul service de visages, et chaque worker l’attendait.
