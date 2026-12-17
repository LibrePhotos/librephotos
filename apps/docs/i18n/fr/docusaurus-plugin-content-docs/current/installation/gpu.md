---
title: "Accélération GPU"
description: "Exécutez les modèles d’apprentissage automatique de LibrePhotos sur un GPU Intel, AMD ou NVIDIA dans Docker, et vérifiez que cela fonctionne."
---

:::info Pour les administrateurs
Les programmes Windows et Mac fonctionnent sans aucun de ces réglages. Cette page s’adresse aux personnes qui font tourner LibrePhotos avec Docker ou qui modifient son démarrage.
:::

<Since version="1.5.0" /> L’image backend habituelle, `reallibrephotos/librephotos`, exécute les modèles d’apprentissage automatique (reconnaissance des visages, recherche sémantique, étiquettes de scène, légendes, OCR) sur un GPU de n’importe quel fabricant : Intel, AMD et NVIDIA. Elle utilise le plugin WebGPU d’ONNX Runtime, qui communique avec le GPU par Vulkan. Il n’y a plus d’image GPU séparée : les versions jusqu’à 1.4.0 publiaient `reallibrephotos/librephotos-gpu` (NVIDIA uniquement, CUDA), qui n’est plus construite. Si vous l’utilisez, remettez le service `backend` sur `reallibrephotos/librephotos:${tag}` et suivez les étapes ci-dessous pour votre GPU.

Sans GPU, ou sans les réglages ci-dessous, la même image exécute chaque modèle sur le processeur, comme avant. Il n’y a rien à configurer pour cela.

**Intel et AMD :** transmettez les fichiers de périphérique du GPU au conteneur backend. L’image contient les pilotes Vulkan de Mesa.

```yaml
services:
  backend:
    image: reallibrephotos/librephotos:${tag}
    devices:
      - /dev/dri:/dev/dri
```

**NVIDIA :** il faut un hôte Linux dont le pilote NVIDIA inclut son pilote Vulkan. Vérifiez d’abord sur l’hôte : `vulkaninfo --summary` affiche le GPU, et `/usr/share/vulkan/icd.d` ou `/etc/vulkan/icd.d` contient un fichier `nvidia_icd.json` (ou `nvidia_icd.x86_64.json`). Certaines distributions fournissent cette partie séparément, par exemple `libnvidia-gl` ou `nvidia-vulkan-icd` sur Debian et Ubuntu. Installez ensuite le [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html), réservez le GPU pour le backend et demandez la capacité `graphics` : avec elle, le toolkit monte dans le conteneur le pilote Vulkan de l’hôte. Il ne peut pas en ajouter un que l’hôte n’a pas, et avec `compute` seul, les modèles restent sur le processeur.

```yaml
services:
  backend:
    image: reallibrephotos/librephotos:${tag}
    environment:
      - NVIDIA_DRIVER_CAPABILITIES=compute,utility,graphics
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
```

Vérifiez que le pilote est arrivé dans le conteneur : `docker compose exec backend ls /usr/share/vulkan/icd.d /etc/vulkan/icd.d` affiche un fichier `nvidia_icd` à côté de ceux de Mesa.

<Since version="1.8.0" /> L’image inclut désormais `libXext`, une bibliothèque dont le pilote Vulkan de NVIDIA (`libGLX_nvidia.so.0`) a besoin.

**Docker Desktop et WSL2 sous Windows :** les modèles y tournent sur le processeur. Le pilote NVIDIA pour WSL2 apporte CUDA aux conteneurs Linux, mais pas de pilote Vulkan, et le Vulkan de Mesa sur Direct3D 12 (Dozen) voit le GPU, mais WebGPU ne l’accepte pas. LibrePhotos qui tourne directement sous Windows, hors de Docker, atteint le GPU par Direct3D 12.

**Vérifier que cela fonctionne :** quand un service d’apprentissage automatique a démarré son premier modèle sur le GPU, le journal du backend l’indique, une fois par service. Sous Linux, ONNX Runtime ne donne pas le nom du GPU, donc la ligne affiche le fabricant, les identifiants PCI et l’emplacement :

```
ML models run on the GPU through WebGPU: NVIDIA 10de:1f82 at 0000:01:00.0
```

Sans GPU utilisable, le journal affiche plutôt l’une de ces lignes, et les modèles tournent sur le processeur :

```
No GPU found for WebGPU, ML models run on the CPU. Docker: pass /dev/dri to the container for Intel and AMD GPUs, ...
WebGPU failed, ML models run on the CPU from now on: ...
```

Les résultats sont les mêmes que sur le processeur. Sur une GTX 1660 Ti, les modèles ont tourné environ 1,6 à 5 fois plus vite que sur un processeur Ryzen à 6 cœurs.

<Since version="1.5.1" /> Le Vulkan de l’image inclut le moteur de rendu logiciel de Mesa (lavapipe), qui dessine sur le processeur. Dans la version 1.5.0, un conteneur qui voyait le GPU de l’hôte sans recevoir son pilote exécutait les modèles sur lavapipe, environ 20 fois plus lentement que le code CPU propre à ONNX Runtime, alors que le journal affichait `ML models run on the GPU through WebGPU:` avec un nom vide ([#2445](https://github.com/LibrePhotos/librephotos/issues/2445)). Les services d’apprentissage automatique démarrent maintenant avec `VK_LOADER_DRIVERS_DISABLE=*lvp*`, si bien que Vulkan ignore lavapipe et que les modèles basculent correctement sur le processeur. Si vous définissez vous-même `VK_LOADER_DRIVERS_DISABLE` (même avec une valeur vide), cela remplace cette valeur par défaut. Avec la version 1.5.0, `ONNX_PROVIDERS=CPUExecutionProvider` évite le problème.

:::note
Les GPU dans Docker sous Linux n’ont pas encore été testés sur toutes les configurations (voir [#2445](https://github.com/LibrePhotos/librephotos/issues/2445)). Si le journal indique que WebGPU a échoué alors que vous avez transmis un GPU, vérifiez les fichiers du pilote Vulkan indiqués plus haut, sur l’hôte et dans le conteneur. Signalez ce que vous constatez dans le ticket. Pour garder les modèles hors du GPU, définissez `ONNX_PROVIDERS=CPUExecutionProvider`.
:::

## Sur quel appareil tournent les modèles {#which-device-the-models-run-on}

Chaque modèle d’apprentissage automatique tourne sur ONNX Runtime. Les modèles utilisent CUDA quand l’ONNX Runtime installé est une version CUDA (`onnxruntime-gpu`, que les images ne fournissent pas), puis WebGPU s’il a trouvé un GPU, puis le processeur.

| Variable | Valeur par défaut | Rôle |
| --- | --- | --- |
| `ONNX_PROVIDERS` | CUDA si disponible, puis WebGPU si un GPU a été trouvé, puis le processeur | Fournisseurs d’exécution ONNX Runtime séparés par des virgules, le plus souhaité en premier ; le premier décide de l’appareil. `CPUExecutionProvider` garde les modèles hors du GPU, par exemple pour le laisser à une autre application, et saute la vérification du GPU. Les noms que l’ONNX Runtime installé ne propose pas sont ignorés. |
| `ONNX_INTRA_OP_THREADS` | Valeur par défaut d’ONNX Runtime (un par cœur physique) | Combien de threads un modèle peut utiliser à la fois. Voir [Threads par modèle](cpu-and-memory.md#threads-per-model). |
| `CUDA_VISIBLE_DEVICES` | `0` quand le conteneur a `nvidia-smi` | Quels GPU CUDA peut utiliser, sous forme de liste d’indices séparés par des virgules (`1`, `0,1`). Le point d’entrée affiche `nvidia-smi` et définit `0` si vous ne le définissez pas ; les versions jusqu’à 1.3.0 définissaient toujours `0` dans l’image GPU. |

Aucune de ces variables n’est dans le fichier `.env` fourni ; transmettez-les directement au conteneur backend :

```yaml
services:
  backend:
    environment:
      - ONNX_PROVIDERS=CPUExecutionProvider
```

## Versions antérieures {#earlier-versions}

Comment les anciennes versions différaient, de la plus récente à la plus ancienne.

**Jusqu’à 1.7.0**

- Il manquait `libXext.so.6` dans l’image, donc Vulkan ne pouvait pas charger le pilote de NVIDIA même quand le toolkit l’avait monté, et les modèles tournaient sur le processeur. Avec `VK_LOADER_DEBUG=error` défini sur le service `backend`, le chargeur Vulkan signale `libXext.so.6: cannot open shared object file` ([#3112](https://github.com/LibrePhotos/librephotos/issues/3112)).

**Avant 1.2.0**

- Tous les modèles tournaient sur le processeur, même dans l’image GPU.
