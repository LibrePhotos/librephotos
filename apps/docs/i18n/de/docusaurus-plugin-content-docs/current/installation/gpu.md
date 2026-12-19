---
title: "GPU-Beschleunigung"
description: "Die Modelle für maschinelles Lernen von LibrePhotos in Docker auf einer GPU von Intel, AMD oder NVIDIA ausführen und prüfen, ob es funktioniert."
---

:::info Für Administratoren
Die Windows- und Mac-Programme funktionieren ohne diese Einstellungen. Diese Seite ist für Leute, die LibrePhotos mit Docker betreiben oder ändern, wie es startet.
:::

<Since version="1.5.0" /> Das normale Backend-Image, `reallibrephotos/librephotos`, führt die Modelle für maschinelles Lernen (Gesichtserkennung, semantische Suche, Szenen-Tags, Bildbeschreibungen, OCR) auf einer GPU jedes Herstellers aus: Intel, AMD und NVIDIA. Es benutzt das WebGPU-Plugin von ONNX Runtime, das über Vulkan mit der GPU spricht. Es gibt kein eigenes GPU-Image mehr: Versionen bis 1.4.0 haben `reallibrephotos/librephotos-gpu` veröffentlicht (nur NVIDIA, CUDA), das nicht mehr gebaut wird. Wenn du es benutzt, stelle den Service `backend` zurück auf `reallibrephotos/librephotos:${tag}` und folge unten den Schritten für deine GPU.

Ohne GPU oder ohne die Einstellungen unten führt dasselbe Image jedes Modell wie bisher auf der CPU aus. Dafür muss nichts eingestellt werden.

**Intel und AMD:** Gib die Gerätedateien der GPU an den Backend-Container weiter. Das Image enthält die Vulkan-Treiber von Mesa.

```yaml
services:
  backend:
    image: reallibrephotos/librephotos:${tag}
    devices:
      - /dev/dri:/dev/dri
```

**NVIDIA:** Dafür brauchst du einen Linux-Host, dessen NVIDIA-Treiber seinen Vulkan-Treiber enthält. Prüfe das zuerst auf dem Host: `vulkaninfo --summary` listet die GPU auf, und in `/usr/share/vulkan/icd.d` oder `/etc/vulkan/icd.d` liegt eine `nvidia_icd.json` (oder `nvidia_icd.x86_64.json`). Manche Distributionen liefern diesen Teil getrennt aus, zum Beispiel `libnvidia-gl` oder `nvidia-vulkan-icd` unter Debian und Ubuntu. Installiere dann das [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html), reserviere die GPU für das Backend und fordere die Fähigkeit `graphics` an: Damit bindet das Toolkit den Vulkan-Treiber des Hosts in den Container ein. Es kann keinen hinzufügen, den der Host nicht hat, und mit nur `compute` bleiben die Modelle auf der CPU.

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

Prüfe, ob der Treiber im Container angekommen ist: `docker compose exec backend ls /usr/share/vulkan/icd.d /etc/vulkan/icd.d` listet neben der von Mesa eine Datei `nvidia_icd` auf.

<Since version="1.8.0" /> Das Image enthält jetzt `libXext`, eine Bibliothek, die der Vulkan-Treiber von NVIDIA (`libGLX_nvidia.so.0`) braucht.

**Docker Desktop und WSL2 unter Windows:** Die Modelle laufen dort auf der CPU. Der Treiber von NVIDIA für WSL2 bringt CUDA in Linux-Container, aber keinen Vulkan-Treiber, und Vulkan von Mesa auf Direct3D 12 (Dozen) sieht die GPU, aber WebGPU akzeptiert sie nicht. LibrePhotos, das direkt unter Windows läuft, außerhalb von Docker, erreicht die GPU stattdessen über Direct3D 12.

**Prüfe, ob es funktioniert:** Wenn ein Dienst für maschinelles Lernen sein erstes Modell auf der GPU gestartet hat, sagt das Backend-Protokoll das, einmal pro Dienst. Unter Linux meldet ONNX Runtime den Namen der GPU nicht, deshalb zeigt die Zeile den Hersteller, die PCI-IDs und den Steckplatz:

```
ML models run on the GPU through WebGPU: NVIDIA 10de:1f82 at 0000:01:00.0
```

Ohne brauchbare GPU sagt das Protokoll stattdessen eins von diesen, und die Modelle laufen auf der CPU:

```
No GPU found for WebGPU, ML models run on the CPU. Docker: pass /dev/dri to the container for Intel and AMD GPUs, ...
WebGPU failed, ML models run on the CPU from now on: ...
```

Die Ergebnisse sind dieselben wie auf der CPU. Auf einer GTX 1660 Ti liefen die Modelle etwa 1,6 bis 5 Mal schneller als auf einer 6-Kern-Ryzen-CPU.

<Since version="1.5.1" /> Das Vulkan des Images enthält den Software-Renderer von Mesa (lavapipe), der auf der CPU zeichnet. In 1.5.0 hat ein Container, der die GPU des Hosts sah, ohne ihren Treiber zu bekommen, die Modelle auf lavapipe ausgeführt, etwa 20 Mal langsamer als der eigene CPU-Code von ONNX Runtime, während das Protokoll `ML models run on the GPU through WebGPU:` mit einem leeren Namen sagte ([#2445](https://github.com/LibrePhotos/librephotos/issues/2445)). Die Dienste für maschinelles Lernen starten jetzt mit `VK_LOADER_DRIVERS_DISABLE=*lvp*`, sodass Vulkan lavapipe überspringt und die Modelle richtig auf die CPU zurückfallen. Wenn du `VK_LOADER_DRIVERS_DISABLE` selbst setzt (auch auf einen leeren Wert), ersetzt das diesen Standard. Unter 1.5.0 vermeidet `ONNX_PROVIDERS=CPUExecutionProvider` das.

:::note
GPUs in Docker unter Linux sind noch nicht bei jedem Setup getestet (siehe [#2445](https://github.com/LibrePhotos/librephotos/issues/2445)). Wenn das Protokoll sagt, dass WebGPU fehlgeschlagen ist, obwohl du eine GPU weitergegeben hast, prüfe die oben genannten Vulkan-Treiberdateien auf dem Host und im Container. Berichte im Issue, was du siehst. Um die Modelle von der GPU fernzuhalten, setze `ONNX_PROVIDERS=CPUExecutionProvider`.
:::

## Auf welchem Gerät die Modelle laufen {#which-device-the-models-run-on}

Jedes Modell für maschinelles Lernen läuft auf ONNX Runtime. Die Modelle benutzen CUDA, wenn das installierte ONNX Runtime ein CUDA-Build ist (`onnxruntime-gpu`, das die Images nicht mitliefern), dann WebGPU, wenn es eine GPU gefunden hat, dann die CPU.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `ONNX_PROVIDERS` | CUDA, wenn verfügbar, dann WebGPU, wenn es eine GPU gefunden hat, dann CPU | Durch Kommas getrennte Execution Provider von ONNX Runtime, der bevorzugte zuerst. Der erste entscheidet über das Gerät. `CPUExecutionProvider` hält die Modelle von der GPU fern, zum Beispiel um sie einer anderen Anwendung zu überlassen, und überspringt die GPU-Prüfung. Namen, die das installierte ONNX Runtime nicht anbietet, werden übersprungen. |
| `ONNX_INTRA_OP_THREADS` | Der Standard von ONNX Runtime (einer pro physischem Kern) | Wie viele Threads ein Modell gleichzeitig benutzen darf. Siehe [Threads pro Modell](cpu-and-memory.md#threads-per-model). |
| `CUDA_VISIBLE_DEVICES` | `0`, wenn der Container `nvidia-smi` hat | Welche GPUs CUDA benutzen darf, als durch Kommas getrennte Liste von Indizes (`1`, `0,1`). Der Entrypoint gibt `nvidia-smi` aus und setzt `0`, außer du setzt es. Versionen bis 1.3.0 haben im GPU-Image immer `0` gesetzt. |

Keine davon steht in der mitgelieferten `.env`-Datei. Gib sie direkt an den Backend-Container weiter:

```yaml
services:
  backend:
    environment:
      - ONNX_PROVIDERS=CPUExecutionProvider
```

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- Im Image fehlte `libXext.so.6`. Vulkan konnte deshalb den Treiber von NVIDIA nicht laden, auch wenn das Toolkit ihn eingebunden hatte, und die Modelle liefen auf der CPU. Mit `VK_LOADER_DEBUG=error` am Dienst `backend` meldet der Vulkan-Loader dann `libXext.so.6: cannot open shared object file` ([#3112](https://github.com/LibrePhotos/librephotos/issues/3112)).

**Vor 1.2.0**

- Jedes Modell lief auf der CPU, auch im GPU-Image.
