---
title: "Umgebungsvariablen"
description: "Alle Umgebungsvariablen, die LibrePhotos liest, mit ihrem `.env`-Schlüssel für Docker Compose: GPU, Grenzen für CPU und Speicher, Funktionsschalter, Anmeldung, Protokolle und mehr."
sidebar_position: 14
---

:::info Für Administratoren
Die Windows- und Mac-Programme funktionieren ohne diese Einstellungen. Diese Seite ist für Leute, die LibrePhotos mit Docker betreiben oder ändern, wie es startet.
:::

Diese Seite ist die Referenz für die Umgebungsvariablen, die LibrePhotos liest, und was jede einzelne macht. Die mitgelieferte `.env`-Datei nennt die meisten davon in lowerCamelCase (der `.env`-Schlüssel). Beim Compose-Setup setzt du den `.env`-Schlüssel, und die Variable ist der Name, den der Backend-Container bekommt. Wo eine Variable keinen `.env`-Schlüssel hat, gib sie direkt an den Container weiter, wie die Beispiele unten zeigen.

### Änderung beim Volume-Mount für PostgreSQL v18+ {#postgresql-v18-volume-mount-change}

Die mitgelieferten Compose-Dateien führen `pgautoupgrade/pgautoupgrade:18-alpine` aus, PostgreSQL 18. Versionen bis 1.3.0 benutzten den Tag `latest`, der auf eine neue PostgreSQL-Hauptversion wechselt, sobald es eine gibt, sodass jedes `docker compose pull` deine Datenbank aktualisieren konnte. Die Hauptversion ist jetzt festgelegt, und der Wechsel zur nächsten ist eine LibrePhotos-Version mit eigenem Hinweis zum Update. Sichere das Datenbankverzeichnis (`${data}/db`, oder `${data}/dbcursor` mit `docker-compose.unified.yml`) vor einem solchen Update.

:::warning Inkompatible Änderung
Mit Postgres v18+ kann das Einbinden eines Volumes nach `/var/lib/postgresql/data` in Docker/Kubernetes fehlschlagen, wegen einer Änderung im Upstream, die ein neues Datenverzeichnis (`/var/lib/postgresql/MAJOR/docker`) erzwingt und einen Symlink von `/var/lib/postgresql/data` nach `/var/lib/postgresql` anlegt.

**Handlungsbedarf:** Binde dein Volume stattdessen nach `/var/lib/postgresql` ein, nicht nach `/var/lib/postgresql/data`. `pgautoupgrade` erkennt vorhandene Daten dort und migriert sie in die neue Struktur.
:::

### GPU-Beschleunigung nutzen {#utilizing-gpu-acceleration}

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

<Since version="1.8.0" /> Das Image enthält jetzt `libXext`, eine Bibliothek, die der Vulkan-Treiber von NVIDIA (`libGLX_nvidia.so.0`) braucht. Bis 1.7.0 fehlte sie, sodass Vulkan den Treiber von NVIDIA nicht laden konnte, auch wenn das Toolkit ihn eingebunden hatte, und die Modelle liefen auf der CPU. Mit `VK_LOADER_DEBUG=error` am Dienst `backend` meldet der Vulkan-Loader dieser Versionen `libXext.so.6: cannot open shared object file` ([#3112](https://github.com/LibrePhotos/librephotos/issues/3112)).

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

#### Auf welchem Gerät die Modelle laufen {#which-device-the-models-run-on}

Jedes Modell für maschinelles Lernen läuft auf ONNX Runtime. Die Modelle benutzen CUDA, wenn das installierte ONNX Runtime ein CUDA-Build ist (`onnxruntime-gpu`, das die Images nicht mitliefern), dann WebGPU, wenn es eine GPU gefunden hat, dann die CPU.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `ONNX_PROVIDERS` | CUDA, wenn verfügbar, dann WebGPU, wenn es eine GPU gefunden hat, dann CPU | Durch Kommas getrennte Execution Provider von ONNX Runtime, der bevorzugte zuerst. Der erste entscheidet über das Gerät. `CPUExecutionProvider` hält die Modelle von der GPU fern, zum Beispiel um sie einer anderen Anwendung zu überlassen, und überspringt die GPU-Prüfung. Namen, die das installierte ONNX Runtime nicht anbietet, werden übersprungen. |
| `ONNX_INTRA_OP_THREADS` | Der Standard von ONNX Runtime (einer pro physischem Kern) | Wie viele Threads ein Modell gleichzeitig benutzen darf. Siehe [Threads pro Modell](#threads-per-model). |
| `CUDA_VISIBLE_DEVICES` | `0`, wenn der Container `nvidia-smi` hat | Welche GPUs CUDA benutzen darf, als durch Kommas getrennte Liste von Indizes (`1`, `0,1`). Der Entrypoint gibt `nvidia-smi` aus und setzt `0`, außer du setzt es. Versionen bis 1.3.0 haben im GPU-Image immer `0` gesetzt. |

Keine davon steht in der mitgelieferten `.env`-Datei. Gib sie direkt an den Backend-Container weiter:

```yaml
services:
  backend:
    environment:
      - ONNX_PROVIDERS=CPUExecutionProvider
```

*Vor 1.2.0 lief jedes Modell auf der CPU, auch im GPU-Image.*

### CPU- und Speichernutzung begrenzen {#limiting-cpu-and-memory-usage}

Der Backend-Container führt zwei Dinge aus: **uvicorn**, das API-Anfragen beantwortet, und einen Pool von **Hintergrund-Workern**, die deine Bibliothek scannen: Vorschaubilder, Gesichtserkennung, Bildbeschreibungen. Fast die ganze CPU und der ganze Speicher, die LibrePhotos benutzt, gehen an die Hintergrund-Worker.

<Since version="1.7.0" /> LibrePhotos wählt die Zahl der Worker selbst, nach dem, was der Container benutzen darf: die Kerne und der Speicher eines Docker-`cpus:`/`mem_limit:` oder eines Kubernetes-Limits (cgroup v1 oder v2), nicht die des Hosts. Wie viele es anstrebt, ist die Wahl **Parallele Worker** in der Administration:

- **Sanft**: ein Worker. Das Scannen ist langsam, die Maschine bleibt voll benutzbar.
- **Ausgewogen** (der Standard): die Hälfte der Kerne, höchstens 4.
- **Schneller erster Import**: alle Kerne außer einem, höchstens 8, bis der erste Import fertig ist. Dann schaltet es von selbst zurück auf Ausgewogen.

Jede Wahl wird dann auf den Speicher begrenzt, den sie benutzen darf, aus 60 % des verfügbaren Speichers (80 % bei Schneller erster Import), wobei das, was LibrePhotos selbst schon hält, als für es verfügbar zählt. Das Budget addiert, was läuft: etwa 300 MB für den Webserver, die Hilfsdienste, die eingeschaltet sind (Metadaten 150 MB, RAW-Vorschaubilder 150 MB, ähnliche Fotos 120 MB, Tags und Suche 700 MB, Bildbeschreibungen 1,1 GB, Texterkennung 400, 550 oder 950 MB für PP-OCRv6 Tiny, Small oder Medium), die Gesichtsdienste (siehe [Gesichter parallel](#faces-in-parallel)) und 600 MB pro Worker. Bei SQLite laufen höchstens 4 Worker, weil SQLite einen Schreiber hat. Mindestens einer läuft immer. Wenn selbst das nicht passt, sagt es die Administration. Es laufen nur die Worker der aktuellen Wahl, ein untätiger Server mit Ausgewogen hält also den Speicher von 4 Workern, nicht von den 8, die Schneller erster Import starten darf. Wenn dem Container der Speicher knapp wird, beendet LibrePhotos jeweils einen untätigen Worker, was dessen Speicher zurückgibt, und startet sie ohne Neustart wieder, sobald wieder ein ganzer Worker passt (600 MB über der Marke für wenig Speicher). Ein Worker über 1,5 GB wird beendet und ersetzt, und sein Auftrag läuft noch einmal. Bis 1.6.0 gab es einen Worker pro Kern des *Hosts*, egal wie das Limit des Containers war.

Um die Zahl selbst festzulegen, benutze `workerConcurrency` in deiner `.env` (die Variable, die sie füllt, ist `WORKER_CONCURRENCY`). Sie hat Vorrang vor der Wahl in der Administration:

```bash
# One background worker
workerConcurrency=1
```

#### Gesichter parallel {#faces-in-parallel}

<Since version="1.7.0" /> Gesichter scannen läuft auf den schweren Workern, und jeder schwere Worker bekommt einen eigenen Gesichtsdienst, sodass die Worker nicht auf die Fotos der anderen warten. Bis 1.6.0 gab es einen Gesichtsdienst, und jeder Worker stellte sich bei ihm an. Wie viele laufen, stellst du nicht als Zahl ein: LibrePhotos errechnet es zusammen mit den Workern, aus dem Speicherbudget oben und, bei einer GPU, dem Speicher der GPU:

- höchstens einer pro schwerem Worker, **Sanft** hat also immer einen;
- so viele, wie in den Speicher passen, der nach den Workern übrig ist, mit den Kosten unten je Dienst;
- bei einer GPU so viele, wie in 80 % des freien GPU-Speichers passen, und höchstens zwei: Eine GPU arbeitet ihre Fotos nacheinander ab, und in unseren Messungen haben ein dritter und vierter Gesichtsdienst Gesichter scannen nicht schneller gemacht. LibrePhotos liest den GPU-Speicher aus `nvidia-smi`. Bei einer AMD- oder Intel-GPU oder einer NVIDIA-GPU ohne `nvidia-smi` im Container kann es ihn nicht erkennen, deshalb läuft auf der GPU nur ein Gesichtsdienst;
- höchstens 8.

| Gesichtsmodell | Speicher pro Gesichtsdienst, CPU | GPU (WebGPU): Speicher | GPU-Speicher |
| --- | --- | --- | --- |
| `buffalo_sc` (Standard) | 250 MB | 450 MB | 150 MB |
| `buffalo_s` | 350 MB | 550 MB | 200 MB |
| `buffalo_m` | 450 MB | 750 MB | 450 MB |
| `buffalo_l` | 600 MB | 1,1 GB | 550 MB |
| `antelopev2` | 650 MB | 1,25 GB | 700 MB |

Die Zahlen kommen aus der Messung jedes Modells mit etwas Spielraum: auf der CPU unter Windows und Linux (glibc), auf der GPU mit WebGPU unter Windows (GTX 1660 Ti). Bis der erste Gesichtsdienst sein Modell geladen hat, weiß LibrePhotos noch nicht, ob es auf der GPU läuft, deshalb plant es mit den Kosten der GPU und einem Gesichtsdienst und fügt mehr hinzu, sobald es es weiß. Die Administration (**Seiteneinstellungen → Parallele Worker**) zeigt, wie viele Gesichtsdienste die Wahl ergibt, was sie kosten, was sie begrenzt und wie viele gerade laufen.

Die zusätzlichen Gesichtsdienste starten, wenn für Gesichter scannen Arbeit in der Warteschlange ist, beenden sich zwei Minuten nach ihrem letzten Foto und hören auf dem Port der Gesichtserkennung plus 100, 200, ... (standardmäßig 8105, 8205, ...; `SIDECAR_PORT_FACE_RECOGNITION` verschiebt sie mit). Wenn der Speicher knapp wird, wird pro Runde ein Gesichtsdienst beendet, bevor ein Worker es muss. Ein Gesichtsdienst, der über das Doppelte seiner Kosten hinauswächst (mindestens 500 MB mehr), wird neu gestartet. Auf der CPU führen die zusätzlichen Gesichtsdienste ONNX Runtime mit ihrem Anteil der Kerne aus (die Kerne geteilt durch die Gesichtsdienste), damit sie nicht um sie kämpfen. `ONNX_INTRA_OP_THREADS` gilt, wenn du es setzt, stattdessen für alle.

`FACE_SIDECAR_REPLICAS` (`faceSidecarReplicas` in deiner `.env`) fordert eine Anzahl Gesichtsdienste an. Sie wird immer nur auf das gesenkt, was passt, nie darüber hinaus erhöht, und das Protokoll sagt es, wenn sie gesenkt wird:

```bash
# At most two face services, even when more would fit
faceSidecarReplicas=2
```

Mit einem Speicherlimit für den Container (`mem_limit:` in Compose) wird all das auf das Limit begrenzt, nicht auf den Speicher des Hosts: Bei einem Limit von 4 GB laufen ein Worker und ein Gesichtsdienst, egal welches Modell. Bei 8 GB mit 4 Kernen gibt Ausgewogen zwei Worker mit je einem Gesichtsdienst und Schneller erster Import drei, mit `buffalo_sc` wie mit `buffalo_l`. Auf einem Raspberry Pi oder einem anderen kleinen ARM64-Board ist die CPU die Grenze, bevor es der Speicher ist: Jeder Gesichtsdienst benutzt für ein Foto alle Kerne, ein zweiter hilft also weniger als auf einem PC. Wähle dort Sanft, wenn das Board noch andere Dinge tut. Die Kosten oben wurden auf ARM64 nicht gemessen.

#### Wenn du auch eine feste Obergrenze willst {#if-you-also-want-a-hard-cap}

Sobald die Zahl der Worker vernünftig ist, ist ein Limit für den Container ein sinnvolles Sicherheitsnetz:

```yaml
services:
  backend:
    cpus: 2.0
    mem_limit: 4g
```

`cpuset` funktioniert auch, wenn du LibrePhotos lieber an bestimmte Kerne binden willst, statt ihm einen Bruchteil aller zu geben:

```yaml
services:
  backend:
    cpuset: "0-2"
```

Unter Docker Swarm ist das Gegenstück ein Block `deploy.resources`:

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
`cpu_shares` legt nur eine *relative* Priorität zwischen Containern fest und hat keine sichtbare Wirkung, wenn sonst nichts um die CPU konkurriert. Deshalb sieht es oft so aus, als täte es nichts.
:::

#### Threads pro Modell {#threads-per-model}

Jeder Dienst für maschinelles Lernen ist ein eigener Prozess, und standardmäßig darf jedes Modell darin einen Thread pro physischem Kern benutzen. Wenn bei einem Scan mehrere davon beschäftigt sind, konkurrieren sie um dieselben Kerne. `ONNX_INTRA_OP_THREADS` begrenzt jedes Modell auf so viele Threads (`0` oder nicht gesetzt behält den Standard), was gut zu einem `cpus:`-Limit passt: Setze es auf die Zahl der Kerne, die du dem Container gibst, oder weniger. <Since version="1.5.0" /> Die Modelle für die Gesichtserkennung befolgen es jetzt auch. Bis 1.4.0 hat die Bibliothek, die sie lädt, die Einstellung nicht weitergegeben.

#### Speicher, den die Modelle zwischen Fotos behalten {#memory-the-models-keep-between-photos}

ONNX Runtime hält pro Modell eine Speicher-Arena: Sobald ein Modell einen Puffer gebraucht hat, behält es ihn, solange das Modell geladen bleibt. Bei der Texterkennung (OCR) und den Bildbeschreibungen, deren Eingabegrößen sich von Foto zu Foto ändern, hat das den Speicher des größten Fotos behalten, das sie je gesehen haben, jeweils mehrere hundert MB. Seit 1.3.0 laufen diese beiden ohne die Arena, was ein paar Prozent ihrer Geschwindigkeit kostet. Die anderen Modelle behalten sie. `ONNX_CPU_ARENA=1` gibt jedem Modell die Arena wieder, `ONNX_CPU_ARENA=0` nimmt sie jedem Modell. <Since version="1.5.0" /> Das schließt die Modelle für die Gesichtserkennung ein, die bis 1.4.0 ihren Standard behalten haben.

Die Dienste starten außerdem mit `OPENBLAS_NUM_THREADS=1`, außer du setzt es: Sie machen ihre schwere Arbeit in ONNX Runtime, und sonst hat jeder von ihnen Puffer für einen Thread pro Kern reserviert.

<Since version="1.7.0" /> Die Docker-Images starten jeden Prozess mit zwei Einstellungen des Speicherallokators von glibc, außer du setzt sie: `MALLOC_ARENA_MAX=2` (höchstens zwei Heaps pro Prozess statt acht pro Kern, von denen jeder seinen eigenen freien Speicher behielt) und `MALLOC_MMAP_THRESHOLD_=131072` (ein Puffer von 128 KB oder mehr, ein dekodiertes Foto, ein Vorschaubild, ein ONNX-Runtime-Tensor, kommt vom System und geht beim Freigeben dorthin zurück, wo glibc diese Grenze sonst nach dem ersten großen Puffer auf 32 MB angehoben und die freigegebenen im Heap behalten hat). Gemessen bei einem Scan von 159 Dateien auf 12 Kernen mit vier Workern ging der Spitzenwert des Containers in derselben Zeit von 3,25 GB auf 2,33 GB zurück. Die Worker, der Dienst für Dinge und der Dienst für Vorschaubilder hielten jeweils etwa ein Drittel weniger. Setze eine von beiden auf einen leeren Wert, um den Standard von glibc zurückzubekommen.

:::warning
Begrenze den Container nicht so stark, dass der erste Scan nicht fertig werden kann. Gesichtserkennung und Bildbeschreibungen laden ansehnliche Modelle. Unter etwa 2 GB Speicher wird das Backend vom Kernel beendet, und das ist *wirklich* ein Kill wegen Speichermangel.
:::

#### Anfragen gleichzeitig {#requests-at-the-same-time}

Zwei Einstellungen bestimmen die Größe der Web-API, getrennt von den Hintergrund-Workern. `WEB_CONCURRENCY` ist die Zahl der uvicorn-Worker-Prozesse, die Anfragen beantworten. Die mitgelieferte `.env` setzt sie über `gunniWorkers` (Standard `2`). Das Backend-Image hat den Standard `1` und das Einzel-Container-Image `4`. `WEB_THREADS` (Standard `16`) ist, wie viele Anfragen jeder Worker gleichzeitig bedient, wobei jede einen Thread hält, solange sie läuft. Bei mehr als einem Worker wird jeder nach `WEB_MAX_REQUESTS` Anfragen neu gestartet.

<Since version="1.7.0" /> In den Docker-Images (Linux) mit mehr als einem Worker lädt der Webserver Django und jede Route einmal und forkt seine Worker aus diesem Prozess (`python -m librephotos.web_server`, ein dünner Starter um uvicorn), sodass die Worker sich den Speicher des geladenen Codes teilen, statt jeweils eine eigene Kopie zu laden: Der Elternprozess hält etwa 105 MB, und jeder weitere Worker hat im Leerlauf etwa 15 MB für sich und nach einem Lasttest etwa 95 MB, wo bis 1.6.0 jeder Worker im Leerlauf etwa 110 MB brauchte. Siehe [Speicher der Django-Prozesse](../development/contribution/backend/memory.md). Ein Worker, der nach `WEB_MAX_REQUESTS` neu gestartet wird, wird wieder aus demselben Elternprozess geforkt. Mit einem Worker, mit `--reload` (`DEBUG=1`) und unter Windows und macOS startet uvicorn wie bisher.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `WEB_CONCURRENCY` | `gunniWorkers` | `1` (Backend-Image), `4` (Einzel-Container-Image) | Zahl der uvicorn-Worker-Prozesse. Über `1` wird jeder Worker nach `WEB_MAX_REQUESTS` Anfragen neu gestartet, sodass ein neu gestarteter nie die ganze API mitreißt. |
| `WEB_MAX_REQUESTS` | _(keiner)_ | `10000` | Bei mehr als einem Worker die Anfragen, die ein Worker beantwortet, bevor er neu gestartet wird, plus ein zufälliger Zuschlag von bis zu einem Zehntel, damit die Worker nicht im selben Moment neu starten. <Since version="1.7.0" /> Bis 1.6.0 war der Standard `50` im Backend-Image und `2000` im Einzel-Container-Image, und alle Worker starteten gemeinsam neu: Allein die Web-App zu öffnen sind etwa 70 Anfragen, und ein ausgelasteter Server hat viel CPU damit verbracht, Worker neu zu starten, und währenddessen einige Anfragen mit 502 beantwortet. |
| `WEB_THREADS` | _(keiner)_ | `16` | Anfragen, die ein uvicorn-Worker gleichzeitig bedient. Weitere Anfragen warten auf einen freien Thread. |

### Funktionen ausschalten {#turning-features-off}

Jeder Teil des Bibliotheksscans, der echte CPU, echten Speicher oder echtes Netzwerk kostet, lässt sich bei der Bereitstellung mit einer Umgebungsvariablen `FEATURE_*` ausschalten. Alle sind standardmäßig **an**, ein Update ändert also nichts, bis du eine setzt.

Als „an“ gelten die Werte `true`, `1`, `yes` und `on`, als „aus“ die Werte `false`, `0`, `no` und `off` (in jeder Groß- und Kleinschreibung). Alles andere zählt auch als aus, und das Backend-Protokoll sagt es mit einer Warnung, die die Variable nennt. Ein leerer Wert (`FEATURE_VIDEO=`) zählt ebenfalls als aus. Jede An/Aus-Variable auf dieser Seite wird auf dieselbe Weise gelesen, auch `DEMO_SITE`, `NEXTCLOUD_ENABLED` und `LOG_TO_CONSOLE`. `ALLOW_UPLOAD` auch, nur dass ein leerer Wert Uploads eingeschaltet lässt, wie es schon immer war. <Since version="1.4.0" /> Bis 1.3.0 hat `NEXTCLOUD_ENABLED=t` die Nextcloud-Integration auch eingeschaltet. Es zählt jetzt als aus, schreibe also `true`.

Zahlenvariablen (Zahl der Worker, die `TRANSCODE_*`-Limits, `REFRESH_TOKEN_DAYS` und ähnliche) fallen auf ihren Standard zurück, wenn sie leer sind. Ein Wert, der keine Zahl ist, bricht den Start des Backends mit einer Meldung ab, die die Variable nennt.

| Variable | `.env`-Schlüssel | Was das Ausschalten anhält |
| --- | --- | --- |
| `FEATURE_VIDEO` | `featureVideo` | Videodateien werden nicht mehr importiert. Ein Scan überspringt sie so, wie er eine Datei überspringt, die er nicht lesen kann, es wird also kein `Photo` angelegt und kein Video-Vorschaubild erzeugt. Das Bewegtbild in einem „Live Photo“ wird auch nicht extrahiert, diese bleiben also gewöhnliche Standbilder. |
| `FEATURE_FACE_DETECTION` | `featureFaceDetection` | Aus Fotos werden keine Gesichter extrahiert, weder bei einem Scan noch beim Hochladen eines Fotos. Der Gesichtsscan wird aus der Scan-Pipeline herausgenommen, und **Gesichter scannen** in der Oberfläche meldet einen Fehler, statt einen Auftrag zu starten. Der Dienst für die Gesichtserkennung wird nicht gestartet, sein Modell wird also nie geladen. <Since version="1.4.0" /> Das Modell wird auch nicht heruntergeladen. |
| `FEATURE_FACE_DETECTION_IN_VIDEOS` | `featureFaceDetectionInVideos` | <Since version="1.5.0" /> Videos werden wie bis 1.4.0 nur auf ihrem ersten Bild nach Gesichtern durchsucht, statt auf bis zu 8 weiteren Bildern quer durch das Video (siehe [Gesichter in Videos](../user-guide/face-recognition.md#faces-in-videos)). Der Gesichtsscan eines Videos braucht dann einen Aufruf der Gesichtserkennung statt bis zu neun. `FEATURE_FACE_DETECTION` muss auch an sein. |
| `FEATURE_FACE_CLUSTER` | `featureFaceCluster` | Gesichter werden weiterhin erkannt, aber nie zu Personen gruppiert, die du benennen kannst. Das Gruppieren wird am Ende eines Gesichtsscans übersprungen, und **Weitere Fotos dieser Personen finden** meldet einen Fehler. |
| `FEATURE_IMAGE_CAPTIONING` | `featureImageCaptioning` | Es werden keine automatischen Bildbeschreibungen erzeugt, weder bei einem Scan noch mit der Schaltfläche „Bildbeschreibung erstellen“ an einem Foto. Bildbeschreibungen, die du selbst getippt hast, bleiben unberührt. Der Dienst für Bildbeschreibungen wird nicht gestartet. <Since version="1.4.0" /> Das Modell für Bildbeschreibungen wird auch nicht heruntergeladen. |
| `FEATURE_REVERSE_GEOCODING` | `featureReverseGeocoding` | GPS-Koordinaten werden nicht mehr in Ortsnamen umgewandelt, es laufen also keine Abfragen, weder offline noch bei einem Online-Kartenanbieter. Fotos behalten ihre Koordinaten und erscheinen weiterhin auf der Karte eines Albums und eines einzelnen Fotos, aber ohne Ortsnamen erscheinen sie nicht auf der Seite Orte, bekommen kein Ortsalbum und lassen sich nicht nach Ort durchsuchen. Die Suche nach einem Ort in der Suchleiste funktioniert weiterhin. |
| `FEATURE_SCENE_CLASSIFICATION` | `featureSceneClassification` | Fotos werden nicht mehr danach getaggt, was auf ihnen zu sehen ist (Strand, Küche, Sonnenuntergang, ...), die Alben unter „Dinge“ bleiben also für neue Fotos leer. Der Dienst für Tags läuft weiter: Dasselbe Modell erzeugt die Embeddings für die semantische Suche. |
| `FEATURE_VIDEO_PREVIEWS` | `featureVideoPreviews` | <Since version="1.4.0" /> Videos bekommen keine animierte Vorschau im Fotoraster. Ein Scan macht zwei WebP-Standbilder aus dem ersten Bild des Videos, statt zwei kurze mp4-Clips zu kodieren, was der langsamste Schritt beim Import eines Videos ist und den größten Teil seines Platzes für Vorschaubilder braucht. Videos werden in der Fotoansicht weiterhin vollständig abgespielt. Vorschauen, die vorher gemacht wurden, bleiben, bis das Video erneut gescannt wird. |
| `FEATURE_PROCESS_EMBEDDED_MEDIA` | `featureProcessEmbeddedMedia` | Das kurze Video, das in einem „Live Photo“ oder Bewegungsfoto gespeichert ist, wird nicht mehr extrahiert, diese Dateien bleiben also gewöhnliche Standbilder. `FEATURE_VIDEO` muss auch an sein, damit extrahiert wird. In [Funktionen ein- und ausschalten](../user-guide/feature-toggles.md) steht, worin sich dieser Schalter von den anderen unterscheidet. |

Eine Funktion auszuschalten löscht nie etwas, das schon erzeugt wurde: Die vorhandenen Bildbeschreibungen, Gesichter und Ortsnamen bleiben in der Datenbank und bleiben sichtbar. Sie wieder einzuschalten macht dort weiter, wo der Scan aufgehört hat.

<Since version="1.4.0" /> Alle außer `FEATURE_PROCESS_EMBEDDED_MEDIA` haben auch einen Schalter in der Karte Funktionen der Seiteneinstellungen, den ein Admin ohne Neustart umlegen kann. Eine Variable, die auf aus gesetzt ist, ist ein hartes Aus, das die Seiteneinstellung nicht überschreiben kann. Siehe [Funktionen ein- und ausschalten](../user-guide/feature-toggles.md#site-settings-switches).

Beim mitgelieferten Compose-Setup setze die lowerCamelCase-Schlüssel in deiner `.env`:

```bash
# A machine without much CPU: keep the photos, skip the machine learning
featureFaceDetection=false
featureFaceCluster=false
featureImageCaptioning=false
featureSceneClassification=false
```

Wenn du deine eigene Compose-Datei oder Kubernetes-Manifeste benutzt, gib die `FEATURE_*`-Namen direkt an den Backend-Container weiter:

```yaml
services:
  backend:
    environment:
      - FEATURE_VIDEO=false
```

:::note
`FEATURE_PROCESS_EMBEDDED_MEDIA` wird nur in dem Moment geprüft, in dem eine Datei zum ersten Mal importiert wird. Es für eine Bibliothek einzuschalten, die schon gescannt wurde, extrahiert für die Fotos, die schon da sind, nichts, auch nicht mit **Alle Fotos erneut scannen**. Es sind also nur Dateien betroffen, die danach hinzukommen.
:::

#### Die Dienste für maschinelles Lernen folgen den Schaltern {#the-machine-learning-services-follow-the-switches}

:::note
<Since version="1.2.0" /> Unter 1.1.0 halten die Schalter die Verarbeitung an, aber die Dienste starten trotzdem.
:::

Das Backend führt seine schweren Modelle in getrennten Sidecar-Prozessen aus, und ein Watchdog startet jeden davon neu, der stirbt. Ein Schalter, der aus ist, verhindert, dass sein Dienst überhaupt gestartet wird, und der Watchdog lässt ihn in Ruhe, statt ihn eine Minute später zurückzuholen. Genau daher kommt die Speicherersparnis, denn ein geladenes Modell kostet seinen Speicher, egal ob ihm jemand eine Frage stellt.

<Since version="1.7.0" /> Ein Dienst, dessen Schalter ausgeschaltet wird, während er läuft, wird bei der nächsten Prüfung des Watchdogs beendet, innerhalb einer Minute. Ein Dienst, der noch läuft, aber drei Minuten lang keine Gesundheitsprüfung beantwortet, länger als eine Anfrage an ihn dauern darf, gilt als hängend und wird neu gestartet. Einer, der nur beschäftigt ist, antwortet rechtzeitig und wird in Ruhe gelassen.

<Since version="1.7.0" /> Wenn der Dienst für Dinge (`tags`) zum ersten Mal nach Dingen gefragt wird, baut er seine Tag-Embeddings: ein paar Minuten auf einem Desktop, bis zu einer halben Stunde auf einem kleinen Arm-Server, einmal pro Tag-Liste. Er baut sie im Hintergrund, beantwortet weiter seine Gesundheitsprüfung (als beschäftigt und ladend, sodass der Watchdog ihn weder neu startet noch sein Modell entlädt) und speichert seinen Fortschritt laufend, ein Neustart macht also dort weiter, wo er aufgehört hat. Fotos, die währenddessen getaggt werden, werden übersprungen und bekommen ihre Dinge beim nächsten Scan. Embeddings für die Suche und die Suche selbst funktionieren weiter. Bis 1.6.0 hat der Aufbau den Dienst blockiert, der Watchdog hat ihn für hängend gehalten und alle paar Minuten neu gestartet, und auf einem langsamen Server wurde der Aufbau nie fertig.

| Schalter | Dienst, der nicht mehr gestartet wird |
| --- | --- |
| `FEATURE_FACE_DETECTION` | `face_recognition` |
| `FEATURE_IMAGE_CAPTIONING` | `image_captioning` |
| `FEATURE_NATURE_PACK` | `nature` |

Die übrigen Dienste, `exif`, `thumbnail`, `tags` und `image_similarity`, tragen das Scannen und die Suche, auf denen der Rest von LibrePhotos aufbaut, sie haben also keinen Schalter und laufen immer. `tags` führt OpenCLIP aus, das die Tags und die Embeddings für die semantische Suche gleichermaßen erzeugt, deshalb hält `FEATURE_SCENE_CLASSIFICATION` das Taggen an, aber nicht den Dienst (seit 1.3.0). Die anderen Feature-Flags (`FEATURE_VIDEO`, `FEATURE_VIDEO_PREVIEWS`, `FEATURE_FACE_DETECTION_IN_VIDEOS`, `FEATURE_FACE_CLUSTER`, `FEATURE_REVERSE_GEOCODING`, `FEATURE_PROCESS_EMBEDDED_MEDIA`) steuern Arbeit, die im Backend selbst stattfindet, und haben keinen eigenen Dienst, den sie anhalten könnten.

`ocr` hat auch keine Umgebungsvariable, ist aber nicht immer an: Es folgt der Wahl **Modell für Texterkennung (OCR)** in den Seiteneinstellungen, die ohne ausgewähltes Modell ausgeliefert wird. Der Dienst startet, sobald ein Modell gewählt ist, und wird nicht mehr gestartet, wenn die Wahl auf Keine zurückgesetzt wird. Der Watchdog liest die Einstellung jede Minute neu, keine der beiden Richtungen braucht also einen Neustart. Eine Konfiguration, die das Backend nicht lesen kann, zählt als ausgewähltes Modell, sodass eine Datenbank, die noch startet, den Dienst nie wegnehmen kann.

<Since version="1.4.0" /> `image_captioning` folgt der Wahl **Modell für Bildbeschreibungen** auf dieselbe Weise: Mit **Keine** wird der Dienst nicht gestartet und das Modell nicht heruntergeladen, auch wenn `FEATURE_IMAGE_CAPTIONING` Bildbeschreibungen erlaubt.

<Since version="1.9.0" /> `nature` führt das Modell des Naturpakets für Tiere und Pflanzen aus. Es ist aus, bis eine Administration das Naturpaket in den Seiteneinstellungen einschaltet, und startet erst, wenn dieses Modell heruntergeladen ist. Der Watchdog prüft beides jede Minute, keins von beiden braucht also einen Neustart.

Ein übersprungener Dienst wird beim Start einmal im Backend-Protokoll genannt, `docker logs backend` sagt dir also, warum etwas nicht läuft. Die Liste **Dienste** der Administration zeigt ihn als **Deaktiviert** statt als nicht gesund und bietet dafür keine Schaltfläche zum Starten an.

### Zwischengespeicherte Videoumwandlungen {#cached-video-conversions}

Ein Video wird beim Abspielen umgewandelt, wenn der Browser des Betrachters sagt, dass er es nicht abspielen kann, oder wenn sich herausstellt, dass es sich nicht dekodieren lässt (siehe [Videos, die dein Browser nicht abspielen kann](../user-guide/viewing-photos.md#videos-your-browser-cannot-play)). Bei einem Benutzer, der **Jedes Video vor dem Abspielen umwandeln** einschaltet (Einstellungen → Experimentelle Optionen), wird jedes Video umgewandelt. Eine Umwandlung, die live geschieht, hat keine bekannte Länge, trägt also kein `Content-Length` und kein `Accept-Ranges`, und man kann in ihr überhaupt nicht spulen: keine Dauer, keine Suchleiste, kein Springen. Dieselbe Umwandlung wird deshalb einmal in eine Datei geschrieben, und jedes spätere Abspielen dieses Videos wird stattdessen aus der Datei bedient, als gewöhnliches mp4, in dem man spulen kann. Das erste Abspielen wird weiterhin live gestreamt und startet genau so schnell wie heute: Die Kopie startet nie neben einer Live-Umwandlung, die erst begonnen hat oder Mühe hat, dem Abspielen voraus zu bleiben, weil diese Umwandlung einen Teil der Maschine an ein zweites ffmpeg verlieren würde. Sie startet, sobald die Live-Umwandlung fertig ist, oder, solange diese Umwandlung auf `TRANSCODE_LIVE_READRATE` gehalten wird, sobald sie eine Minute weiter ist als alles, was der Betrachter erreicht haben kann, was bei den Standardeinstellungen nach etwa einer halben Minute der Fall ist. Sonst (ein Host, der zu langsam ist, um so weit voraus zu kommen, die Readrate auf `0` oder ein ffmpeg ohne `-readrate`) wartet sie, bis die Live-Umwandlung fertig ist oder der Betrachter das Video schließt, je nachdem, was zuerst eintritt. Die Kopie läuft außerdem mit niedriger Priorität (nice) und ist auf die Hälfte der Kerne begrenzt, sodass Abspielen, Vorschaubilder und ein laufender Scan alle Vorrang vor ihr haben.

Der Cache kostet zwischen 10 und 20 MB pro Minute Video (wie viel Bewegung im Material ist, entscheidet, wo in diesem Bereich), und das nur für die umgewandelten Videos, die jemand wirklich öffnet. Dafür muss keine Einstellung an sein: Seit 1.3.0 füllt eine Bibliothek mit HEVC-Handyvideos, die in Firefox angesehen wird, den Cache von selbst. Eine Bibliothek, deren Videos alle in den Browsern deiner Benutzer laufen, ohne dass jemand **Jedes Video vor dem Abspielen umwandeln** benutzt, schreibt nichts.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `TRANSCODE_CACHE_MAX_GB` | `transcodeCacheMaxGb` | `10` | Wie groß der Cache werden darf, in GB. Etwa eine Stunde Video pro GB. Setze es auf `0`, um das Zwischenspeichern ganz auszuschalten und nur das Live-Streaming zu behalten. |
| `TRANSCODE_CACHE_MIN_FREE_GB` | `transcodeCacheMinFreeGb` | `2` | Wie viel freier Platz auf dem Volume in Ruhe gelassen wird, in GB. Der Cache schreibt nie in diesen Platz, und eine Umwandlung, die schon läuft, wird abgebrochen, wenn der freie Platz in ihn hineinsinkt. |
| `TRANSCODE_CACHE_MAX_CONCURRENT` | `transcodeCacheMaxConcurrent` | `1` | Wie viele Umwandlungen gleichzeitig geschrieben werden dürfen. Jede ist ein ffmpeg-Prozess, mehr davon tauscht also CPU dagegen ein, dass mehr Videos früher spulbar werden. |
| `TRANSCODE_CACHE_NICE` | `transcodeCacheNice` | `10` | Wie weit die Umwandlung im Hintergrund hinter allem anderen zurücksteht, als `nice`-Wert. `0` schaltet diese Rücksicht aus. |

Wenn eine der beiden Obergrenzen erreicht ist, werden die am längsten nicht abgespielten Einträge gelöscht, bis der neue passt. Wenn selbst das nicht reicht, wird das Video einfach nicht zwischengespeichert und wie bisher live abgespielt. Nichts wird je ausgeliefert, bevor seine Umwandlung fertig ist, eine unterbrochene hinterlässt also keine halb abspielbare Datei.

Die Dateien liegen unter `protected_media/transcoded/`, nach dem Bild-Hash benannt, und werden zusammen mit dem Foto gelöscht. Das Verzeichnis von Hand zu löschen ist jederzeit sicher: Es kostet nur die CPU, um diese Videos erneut umzuwandeln.

<Since version="1.8.0" /> Eine laufende Umwandlung schreibt in ihre eigene `<image hash>.mp4.<token>.part` neben einer Markierung `<image hash>.mp4.claim`, und der Ordner enthält eine Datei `.transcode-cache.lock`, die die Webprozesse nehmen, während sie eine Umwandlung starten, beenden oder verwerfen. `TRANSCODE_CACHE_MAX_CONCURRENT` zählt die `.part`-Dateien. Bis 1.7.0 konnten zwei Umwandlungen eines Videos sich eine `.part`-Datei teilen, sodass ein Video, das gelöscht oder erneut gescannt wurde, während es umgewandelt wurde, eine halb geschriebene Kopie im Cache hinterlassen konnte, und zwei Wiedergaben im selben Moment beide an der Begrenzung für Gleichzeitigkeit vorbeikommen konnten.

### Was eine Live-Umwandlung nehmen darf {#what-a-live-conversion-may-take}

Auch die Umwandlung, auf die ein Betrachter wartet, ist begrenzt, und aus einem anderen Grund als die zwischengespeicherte Kopie. Sich selbst überlassen benutzt ffmpeg jeden Kern und wandelt so schnell um, wie die Hardware es erlaubt, sodass eine Person, die ein Video öffnet, die Web-Oberfläche, einen laufenden Scan und jeden anderen Benutzer aushungern kann, während das Abspielen nur eine Ausgabe braucht, die etwas schneller als Echtzeit ist. Der zusätzliche Durchsatz bringt nichts: Auf einem schnellen Host rast er durch Material, das der Betrachter vielleicht nie erreicht.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `TRANSCODE_LIVE_CPU_FRACTION` | `transcodeLiveCpuFraction` | `2` | Begrenzt die Umwandlung auf 1/N der Kerne der Maschine. `2` ist die Hälfte, `1` lässt sie alle benutzen. Nie weniger als ein Kern, egal welche Zahl. Die Begrenzung ist ungefähr statt exakt: Dekodieren, Filtern und Kodieren werden jeweils darauf gehalten, Lesen und Muxen aber nicht. |
| `TRANSCODE_LIVE_READRATE` | `transcodeLiveReadrate` | `2` | Hält die Umwandlung auf dieses Vielfache der Echtzeit, sodass eine Minute Video etwa eine halbe Minute zur Umwandlung braucht. Setze es auf `0`, um so schnell umzuwandeln, wie der Host kann. |
| `TRANSCODE_LIVE_BURST_SECONDS` | `transcodeLiveBurstSeconds` | `30` | Wie viel Video mit voller Geschwindigkeit umgewandelt wird, bevor die Ratenbegrenzung greift, damit das Abspielen sofort startet und der Browser noch einen Puffer vor sich hat. |

Anders als die zwischengespeicherte Kopie läuft die Live-Umwandlung **nicht** mit niedriger Priorität (nice): Jemand sieht ihr zu, sie sollte also Vorrang vor der Arbeit im Hintergrund haben, statt ihr zu weichen.

`TRANSCODE_LIVE_READRATE` und `TRANSCODE_LIVE_BURST_SECONDS` brauchen ein neueres ffmpeg: `-readrate` kam mit ffmpeg 5.0 und `-readrate_initial_burst` mit 6.1. Die Images haben beides. Ein Host, der sein eigenes älteres ffmpeg mitbringt (oder das GPU-Image der Versionen bis 1.4.0, dessen ffmpeg 4.4 war), hat es nicht: Dort haben diese beiden Einstellungen keine Wirkung, und nur `TRANSCODE_LIVE_CPU_FRACTION` gilt. Dafür muss nichts eingestellt werden: Die Option wird einfach nicht übergeben, und die Begrenzung der Kerne gilt weiter.

`TRANSCODE_LIVE_CPU_FRACTION` ist ein Divisor, eine **größere** Zahl bedeutet also weniger Kerne: `4` ist strenger als `2`. Sie zu erhöhen oder die Readrate zu senken macht einen ausgelasteten Server reaktionsfähiger, während ein Video abgespielt wird. Der andere Weg begünstigt die Person, die zuschaut. Wenn ein Video auf einer langsamen Maschine ruckelt, setze zuerst `TRANSCODE_LIVE_CPU_FRACTION` auf `1`: Ein Ruckeln heißt, dass die Umwandlung dem Abspielen nicht voraus bleiben kann, und es ist die Begrenzung der Kerne, die entscheidet, wie schnell sie sein kann. Die Readrate ist eine Obergrenze, die sie nie erreicht hat. Zum Maßstab: Ein Kern wandelt 1080p in 720p mit etwa 1,5-facher Echtzeit um, zwei mit etwa 2-facher, eine Maschine mit wenigen Kernen hat bei 1080p also wenig Spielraum und keinen für einen zweiten Betrachter.

### Größe und Qualität der Vorschaubilder {#thumbnail-size-and-quality}

Jedes Foto bekommt drei WebP-Vorschaubilder: ein großes, standardmäßig 1080 px hoch, das die Fotoansicht zeigt und das die Duplikaterkennung, die Gesichtserkennung und die Suche lesen, und zwei Quadrate von 500 und 250 px, die die Raster der Zeitleiste und der Alben zu Hunderten zeigen. Das große wird mit Qualität 95 kodiert. Die Quadrate werden seit 1.3.0 mit 80 kodiert (davor 95): Sie werden 60–70 % kleiner und lassen sich ein Drittel schneller kodieren, sodass ein Raster weniger Bytes lädt und der Server mehr davon pro Sekunde sendet, für einen Unterschied, der bei ihrer Größe schwer zu sehen ist. Ein Video bekommt ein großes Standbild als Vorschaubild und statt der Quadrate zwei kurze stumme mp4-Vorschauen seiner ersten Sekunden, 500 und 250 px hoch, die die Raster abspielen. <Since version="1.4.0" /> Bei ausgeschalteten animierten Vorschauen (`FEATURE_VIDEO_PREVIEWS` oben oder **Animierte Vorschauen** in der Karte Funktionen) bekommt ein Video stattdessen zwei WebP-Quadrate seines ersten Bildes.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `SQUARE_THUMBNAIL_QUALITY` | `squareThumbnailQuality` | `80` | WebP-Qualität (1–100) der quadratischen Vorschaubilder mit 500 und 250 px. `95` bringt die alte Größe und das alte Aussehen zurück. |
| `BIG_THUMBNAIL_QUALITY` | `bigThumbnailQuality` | `95` | <Since version="1.4.0" /> WebP-Qualität (1–100) des großen Vorschaubilds. |
| `BIG_THUMBNAIL_HEIGHT` | `bigThumbnailHeight` | `1080` | <Since version="1.4.0" /> Höhe in Pixeln (500–4320) des großen Vorschaubilds. Ein Foto, das kleiner ist, wird nie vergrößert. |
| `VIDEO_PREVIEW_SECONDS` | `videoPreviewSeconds` | `5` | <Since version="1.4.0" /> Länge in Sekunden (1–30) der animierten Video-Vorschauen. |
| `VIDEO_PREVIEW_CRF` | `videoPreviewCrf` | `20` | <Since version="1.4.0" /> x264-Qualität (CRF, 0–51) der animierten Video-Vorschauen. Niedriger sieht besser aus und braucht mehr Platz. Je 6 Punkte verdoppeln oder halbieren die Dateigröße etwa. |

Ein Wert außerhalb seines Bereichs wird auf die nächste Grenze gesetzt. Die Vorschaubilder bleiben WebP und die Vorschauen mp4: Jeder Client und die Medienauslieferung des Servers verlassen sich auf diese Formate, es gibt also keine Einstellung für das Format, außer die Vorschauen auszuschalten.

Ein größeres oder höherwertiges großes Vorschaubild sieht in der Fotoansicht schärfer aus, besonders auf einem 4K-Bildschirm, braucht aber mehr Speicherplatz und macht jeden Scan und die Aufträge, die es lesen (Gesichter, Suche, Bildbeschreibungen), langsamer. Ein höheres großes Vorschaubild heißt auch, dass weniger RAW-Dateien die Vorschau nutzen können, die ihre Kamera eingebettet hat, und mehr von ihnen durch die langsamere RAW-Umwandlung gehen. Längere Video-Vorschauen brauchen länger in der Herstellung und mehr Platz, und die Raster laden sie vollständig herunter. <Since version="1.7.0" /> Eine Vorschau spielt höchstens 30 Bilder pro Sekunde ab, egal mit wie vielen das Video gefilmt wurde: Ein Zeitlupenclip mit 120 oder 240 fps wurde früher Bild für Bild kodiert, vier- bis achtmal so viel Arbeit für eine Vorschau, die im Raster gleich aussieht, und auf einem langsamen Server konnte es länger dauern als die fünf Minuten, die ffmpeg bekommt.

Diese Einstellungen gelten für Vorschaubilder, die ab dann erzeugt werden: die neu gescannter Fotos und die eines Fotos, das du drehst oder dessen Datei sich auf der Festplatte geändert hat. Vorhandene Vorschaubilder behalten Größe und Qualität, bis sie neu erzeugt werden. Es gibt keinen Auftrag, der jedes Vorschaubild neu erzeugt. Wenn ein großes Vorschaubild mit einer neuen Höhe neu erzeugt wird, werden die Gesichtsrahmen, die auf dem alten gefunden wurden, mit skaliert. Lösche Dateien mit Vorschaubildern nicht von Hand, damit sie neu erzeugt werden: Ein Gesichtsrahmen wird in Pixeln des großen Vorschaubilds gespeichert, auf dem sein Gesicht gefunden wurde, und würde dann nicht mehr zum Gesicht passen.

### Deine eigenen Wörter für Dinge {#your-own-words-for-things}

<Since version="1.5.0" /> Die Wörter, die LibrePhotos in einem Foto für die Alben unter „Dinge“ finden kann, kommen aus einer Liste, die mitgeliefert wird. Ein Admin kann in einer Textdatei weitere hinzufügen, ein Wort oder eine kurze Wendung pro Zeile. Siehe [LibrePhotos neue Dinge beibringen](../user-guide/albums.md#teaching-librephotos-new-things).

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `OPENCLIP_CUSTOM_TAGS` | `$BASE_DATA/protected_media/data_models/openclip_vitb32/custom_tags.txt` | Wo diese Datei liegt. Ohne die Variable liest LibrePhotos `custom_tags.txt` im Ordner des OpenCLIP-Modells. In den Docker-Images ist das `/protected_media/data_models/openclip_vitb32/custom_tags.txt`. Eine fehlende Datei fügt nichts hinzu. |

### Hängende Aufträge {#stuck-jobs}

Einmal pro Stunde markiert LibrePhotos einen Auftrag als fehlgeschlagen, wenn er einen Tag lang keinen Fortschritt gemacht hat, damit ein Auftrag, dessen Worker beendet wurde (Speichermangel, ein Neustart), die Warteschlange nicht für immer beschäftigt hält. Der Tag zählt ab dem letzten Fortschritt des Auftrags, nicht ab seinem Start: Ein erster Scan einer großen Bibliothek auf langsamer Hardware kann mehrere Tage dauern und wird in Ruhe gelassen, solange er weiter Fotos importiert. <Since version="1.4.0" /> Bis 1.3.0 wurde jeder Auftrag 24 Stunden nach seinem Start als fehlgeschlagen markiert.

<Since version="1.5.0" /> Ein Auftrag, mit dem ein laufender Worker noch beschäftigt ist, wird nie als fehlgeschlagen markiert, egal wie lange er ohne Fortschritt bleibt. Manche Aufträge melden während eines langen Schritts keinen, zum Beispiel **Ähnliche Gesichter finden**, während er die Gesichter einer großen Bibliothek gruppiert. Bis 1.4.0 konnte ein solcher Auftrag als fehlgeschlagen markiert werden, während er arbeitete, und stand auch dann noch als fehlgeschlagen da, nachdem er geklappt hatte.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `STUCK_JOB_HOURS` | `stuckJobHours` | `24` | Stunden ohne Fortschritt, nach denen ein Auftrag, mit dem kein Worker beschäftigt ist, als hängend zählt. |

### Nach neuen Versionen suchen {#update-check}

<Since version="1.5.0" /> Einmal am Tag und direkt nach dem ersten Start fragt das Backend nach, welche LibrePhotos-Version die neueste ist, und sagt Admins Bescheid, wenn sie neuer ist als die, die sie benutzen: eine Karte **Update verfügbar** in der Administration, ein Punkt neben der Version in der Seitenleiste und in der [Windows-App](windows-standalone.md#update-notifications) ein Menüpunkt im Infobereich der Taskleiste und eine Benachrichtigung. Benutzer, die keine Admins sind, sehen nichts.

Was gesendet wird: eine einfache Anfrage `GET https://stats.librephotos.app/api/releases` mit drei Werten, damit das Projekt zählen kann, wie viele Server LibrePhotos benutzen:

- `instance`: eine zufällige Kennung, die dein Server bei seiner ersten Prüfung für sich erzeugt und in der Datenbank behält. Sie wird aus nichts über den Server abgeleitet.
- `version`: die Version, die dein Server benutzt, zum Beispiel `1.8.0`.
- `install`: `docker`, `windows`, `macos` oder `source`.

Sonst nichts: keine Anmeldung, kein Cookie, kein Benutzer, kein Foto, keine Einstellung und keine Adresse deines Servers. stats.librephotos.app antwortet mit der Versionsliste von GitHub, speichert nur einen Hashwert der Kennung mit Tag, Version und Installationsart für 40 Tage und veröffentlicht die Summen auf [stats.librephotos.app](https://stats.librephotos.app); siehe die [Datenschutzerklärung](/datenschutz). Ist die Seite nicht erreichbar, fragt das Backend stattdessen bei `https://api.github.com/repos/LibrePhotos/librephotos/releases` nach, ohne die drei Werte. Beide Seiten sehen die IP-Adresse deines Servers, wie bei jeder Anfrage. Die Antwort wird in der Datenbank gehalten, die Seiten, die sie zeigen, kontaktieren also keine der beiden. Entwicklungs-Builds (`dev`, ein Checkout des Quellcodes) haben keine Version zum Vergleichen und fragen nie.

<Since version="1.8.0" /> Bis 1.7.0 fragte die Prüfung direkt bei GitHub nach und sendete keine Kennung.

#### Diesen Server zählen {#update-check-count}

<Since version="1.8.0" /> Um die Suche zu behalten, aber nicht gezählt zu werden, schalte **Administration > Seiteneinstellungen > Diesen Server zählen** aus. Die Suche fragt dann direkt bei GitHub nach, ohne die drei Werte, und die Kennung wird nie erzeugt. Um das Zählen dauerhaft auszuschalten, setze `UPDATE_CHECK_COUNT` unten. Der Schalter ist dann auf aus gesperrt.

Admins können die ganze Suche unter **Administration > Seiteneinstellungen > Nach neuen Versionen suchen** ausschalten. Um sie dauerhaft auszuschalten, zum Beispiel auf einem Server ohne Internetzugang, setze `UPDATE_CHECK`. Dann ist auch dieser Schalter auf aus gesperrt.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `UPDATE_CHECK` | `updateCheck` | `true` | `false` sendet überhaupt keine Anfrage und sperrt **Nach neuen Versionen suchen** auf aus. Setze sie in der Windows-App in einer kleinen `.cmd`-Datei, die LibrePhotos startet, wie [Einen anderen Port benutzen](windows-standalone.md#using-another-port) es für die Ports der Dienste zeigt. |
| `UPDATE_CHECK_COUNT` | `updateCheckCount` | `true` | <Since version="1.8.0" /> `false` behält die Suche, fragt aber direkt bei GitHub nach, ohne Kennung, Version und Installationsart, sodass dein Server nicht gezählt wird. Sperrt **Diesen Server zählen** auf aus. |

### Fehlerberichte senden {#error-reporting}

<Since version="1.6.0" /> LibrePhotos hält die Fehler seines Backends und seiner Web-App, bereinigt, auf deinem Server und sendet nichts, bis ein Admin unter **Administration > Seiteneinstellungen > Fehlerberichte senden** einen Server wählt oder unter **Fehlerberichte** einen Bericht sendet. [Fehlerberichte senden](../user-guide/error-reporting.md) erklärt die Möglichkeiten und listet genau auf, was ein Bericht enthält.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `SENTRY_DSN` | `sentryDsn` | leer | Der DSN deines eigenen GlitchTip- oder Sentry-Projekts. Ist er gesetzt, macht er **Mein eigener Server** verfügbar, und Einmal senden und Alle senden gehen dorthin, solange er gewählt ist. |
| `ERROR_REPORTING_MAINTAINERS_DSN` | (keiner) | das Projekt der Maintainer | Wohin **Mit den LibrePhotos-Maintainern teilen** und Einmal senden gehen. Setze sie auf leer, damit das Teilen mit den Maintainern nicht verfügbar ist. Setze sie in der Umgebung des Backends, nicht in `.env`. |

### Telemetrie von ONNX Runtime {#onnx-runtime-telemetry}

<Since version="1.6.0" /> Die Modelle für maschinelles Lernen laufen auf ONNX Runtime, der Inferenz-Bibliothek von Microsoft. Seit ihrer Version 1.29 senden ihre Linux- und macOS-Builds standardmäßig Nutzungstelemetrie an Microsoft: welche Modelle laufen (Namen und Hashes der Modelldateien), die Hardware und der Execution Provider, Fehler und Zeiten und eine Geräte-ID, die sie unter `~/.cache/Microsoft/DeveloperTools/` aufbewahrt. Die Ereignisse beschreiben die Modelle und die Maschine, nicht die Fotos, die die Modelle ansehen. LibrePhotos schaltet das aus: Die Docker-Images setzen `ORT_DISABLE_TELEMETRY=1`, das Backend startet seine Dienste für maschinelles Lernen damit, außer du setzt es selbst, und die Dienste schalten auch die Ereignisprotokollierung aus, die der Windows-Build von ONNX Runtime stattdessen macht.

LibrePhotos 1.5.0 und 1.5.1 haben ONNX Runtime 1.31 ohne das ausgeliefert, ihre Docker-Images haben die Telemetrie also gesendet. 1.4.0 und älter benutzten ONNX Runtime 1.27, das unter Linux keine hatte. Die Geräte-ID lebte im Container und ist weg, sobald der Container neu erstellt wird.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `ORT_DISABLE_TELEMETRY` | `1` | `0` lässt ONNX Runtime seine Telemetrie wieder an Microsoft senden. |

### Interne Adresse der Dienste {#internal-service-address}

Das Backend spricht mit seinen Hilfsdiensten (Vorschaubilder, Metadaten, Gesichter, Tags, Bildbeschreibungen, OCR, Suche) per HTTP innerhalb des Containers. Sie haben keine Authentifizierung, deshalb hören sie nur auf `127.0.0.1` und sind von außerhalb des Containers nicht erreichbar.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `SERVICE_HOST` | `127.0.0.1` | Adresse, auf der die Hilfsdienste hören. Das Backend ruft sie immer auf `127.0.0.1` auf, es gibt also selten einen Grund, sie zu ändern. Alles andere macht Dienste ohne Authentifizierung für alles erreichbar, was diese Adresse erreichen kann. |

*Versionen vor 1.2.0 hören auf `0.0.0.0`.*

<Since version="1.4.0" /> Jeder Hilfsdienst hat seinen eigenen Port. In Docker läuft sonst nichts im Container, sie müssen also nie verschoben werden. Beim [Windows-Standalone](windows-standalone.md)-Build und anderen Installationen ohne Docker benutzt vielleicht ein anderes Programm auf dem PC schon einen davon. Der Dienst kann dann nicht starten, das Protokoll und die Liste **Dienste** in der Administration nennen das Programm, das den Port hält, und eine dieser Variablen verschiebt den Dienst auf einen freien Port. Setze sie für das ganze Backend (jeder Prozess liest sie), nicht für einen Dienst allein.

| Variable | Standard | Dienst |
| --- | --- | --- |
| `SIDECAR_PORT_IMAGE_SIMILARITY` | `8002` | Ähnliche Fotos und der zweite Schritt der semantischen Suche |
| `SIDECAR_PORT_THUMBNAIL` | `8003` | Vorschaubilder von RAW-Dateien |
| `SIDECAR_PORT_FACE_RECOGNITION` | `8005` | Gesichter finden und erkennen |
| `SIDECAR_PORT_IMAGE_CAPTIONING` | `8007` | Bildbeschreibungen |
| `SIDECAR_PORT_EXIF` | `8010` | Metadaten lesen und schreiben (ExifTool) |
| `SIDECAR_PORT_TAGS` | `8011` | Tags und Such-Embeddings (OpenCLIP) |
| `SIDECAR_PORT_OCR` | `8012` | Texterkennung |
| `SIDECAR_PORT_NATURE` | `8013` | <Since version="1.9.0" /> Tiere und Pflanzen (Naturpaket, BioCLIP 2) |

Ein Wert, der keine Portnummer zwischen 1 und 65535 ist, bricht den Start des Backends mit einer Meldung ab, die die Variable nennt. <Since version="1.7.0" /> Die zusätzlichen Gesichtsdienste hören auf `SIDECAR_PORT_FACE_RECOGNITION` plus 100, 200, ... bis 700 (siehe [Gesichter parallel](#faces-in-parallel)). Ein Port eines anderen Dienstes darunter bricht den Start des Backends mit einer Meldung ab, die beide nennt.

### Welche Nextcloud-Server kontaktiert werden dürfen {#which-nextcloud-servers-may-be-contacted}

Bei eingeschalteter Nextcloud-Integration gibt jeder Benutzer die Adresse seines eigenen Nextcloud-Servers ein, und das Backend ist es, das sich damit verbindet. Damit sich das nicht dazu benutzen lässt, das Backend Dinge erreichen zu lassen, die nur es erreichen kann, schlägt LibrePhotos die Adresse vor jeder Verbindung und vor dem Speichern nach und lehnt sie ab, wenn der Hostname zu einer dieser Adressen aufgelöst wird:

- Loopback-Adressen (`localhost`, `127.0.0.1`, `::1`), die die eigenen Dienste des Backends wären
- Link-Local-Adressen (`169.254.0.0/16`, `fe80::/10`), zu denen der Metadaten-Endpunkt von Cloud-Anbietern gehört
- nicht spezifizierte, Multicast- und reservierte Adressen

Weiterleitungen vom Nextcloud-Server werden auf dieselbe Weise geprüft. Nur Adressen mit `http://` und `https://` werden akzeptiert.

Adressen in einem privaten Netzwerk, dein LAN (`192.168.x.x`, `10.x.x.x`), ein Docker-Netzwerk wie `http://nextcloud` im selben Compose-Projekt, eine Tailscale-Adresse (`100.64.0.0/10`) oder eine lokale IPv6-Adresse (Unique Local Address), sind erlaubt, weil dort die meisten selbst gehosteten Nextcloud-Instanzen stehen.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `NEXTCLOUD_ALLOW_PRIVATE_ADDRESSES` | `nextcloudAllowPrivateAddresses` | `true` | Setze sie auf `false`, wenn Benutzer deiner Instanz sich nur mit Nextcloud-Servern im öffentlichen Internet verbinden können sollen, zum Beispiel wenn du LibrePhotos für Leute betreibst, die du nicht kennst, und nicht willst, dass sie etwas in deinem lokalen Netzwerk erreichen. |
| `NEXTCLOUD_CA_BUNDLE` | `nextcloudCaBundle` | _(leer)_ | <Since version="1.4.0" /> Pfad innerhalb des Containers zu einer PEM-Datei mit den Zertifikaten, gegen die Nextcloud-Server geprüft werden, für eine Nextcloud mit selbst signiertem Zertifikat oder einem von deiner eigenen Zertifizierungsstelle. Leer heißt die öffentlichen Zertifizierungsstellen. Ist ein Pfad gesetzt, wird für Nextcloud nur den Zertifikaten in der Datei vertraut, und eine fehlende oder unlesbare Datei hält das Durchsuchen und Scannen mit einer Meldung an, die diese Variable nennt. Die Zertifikatsprüfung lässt sich nicht ausschalten. Siehe [Nextcloud mit selbst signiertem Zertifikat](../user-guide/library.md#nextcloud-with-a-self-signed-certificate). |

Eine Nextcloud auf derselben Maschine wie LibrePhotos kann nicht als `localhost` erreicht werden. Benutze ihren Docker-Servicenamen, oder `host.docker.internal` für eine, die direkt auf dem Host läuft.

### Protokolle {#logging}

Das Backend schreibt seine Protokolldateien in das Verzeichnis, das `BASE_LOGS` nennt. `librephotos.log` ist die, die du zuerst ansehen solltest (`ownphotos.log` in 1.3.0 und älter, siehe [Aktualisieren](upgrading.md#log-file-renamed)). Sie lässt sich auch aus der Administration herunterladen (siehe [Interne Dateien](../user-guide/internal-files.md) und [Bibliothek](../user-guide/library.md)).

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `BASE_LOGS` | `/logs/` | Verzeichnis, in das die Protokolldateien geschrieben werden. Es wird beim Start angelegt, wenn es fehlt. Wenn es sich nicht anlegen lässt, beendet das Backend mit einem Fehler, der den Pfad nennt, den es versucht hat, statt ganz ohne Protokoll zu starten. Beim mitgelieferten Compose-Setup musst du das nicht setzen: Der Pfad im Container ist fest `/logs`, und das Host-Verzeichnis dahinter folgt `data` aus deiner `.env` (`${data}/logs:/logs`). Setze es, wenn du das Backend außerhalb dieses Setups betreibst, zum Beispiel direkt auf dem Host. |
| `LOG_LEVEL` | `INFO` | Niedrigste Stufe, die geschrieben wird. Eine von `CRITICAL`, `ERROR`, `WARNING`, `INFO`, `DEBUG`. Ein nicht erkannter Wert fällt auf `INFO` zurück und sagt das im Protokoll. |
| `LOG_LEVELS` | _(leer)_ | Überschreibungen von `LOG_LEVEL` pro Logger, als durch Kommas getrennte Paare `logger=LEVEL`, zum Beispiel `api.directory_watcher=DEBUG,nextcloud=WARNING`. Loggernamen sind Python-Modulpfade, ein Paketname deckt also jedes Modul darin ab. Ein fehlerhafter Eintrag wird übersprungen und sagt das im Protokoll. |
| `LOG_TO_CONSOLE` | `1` | Sendet das Protokoll auch an die Standardausgabe des Containers, wo `docker logs backend` (oder `kubectl logs`) es lesen kann. Setze es auf `0`, um nur die Datei zu schreiben. Als „an“ werden dieselben Werte akzeptiert wie bei den Schaltern für Funktionen oben. |

`LOG_LEVEL=DEBUG` fügt Einzelheiten pro Foto und pro Anfrage hinzu. Das willst du, während du einen Fehler nachstellst, aber bei einer großen Bibliothek wächst die Datei schnell: Stelle es danach zurück. Wenn du schon weißt, welcher Teil sich falsch verhält, hält `LOG_LEVELS=api.directory_watcher=DEBUG` (in diesem Beispiel der Scanner) den Rest des Protokolls bei seinem üblichen Umfang.

Lass `LOG_TO_CONSOLE` an, wenn das Protokollverzeichnis einen Neustart nicht übersteht. Unter Kubernetes ist `/logs` oft ein `emptyDir`, und dann ist die Standardausgabe, die ein Log-Sammler des Clusters aufbewahrt, die einzige Kopie des Protokolls, die den Pod überleben kann.

Keine davon steht in der mitgelieferten `.env`-Datei. Gib sie direkt an den Backend-Container weiter:

```yaml
services:
  backend:
    environment:
      - LOG_LEVEL=DEBUG
```

:::warning
In 1.3.0 und älter liegt `secret.key` in `BASE_LOGS`, neben den Protokolldateien. Wenn du diesen ganzen Ordner für einen Fehlerbericht zippst, gibst du deinen Django-Secret-Key weiter, mit dem jede Sitzung und jedes Token deiner Instanz signiert ist. Hänge stattdessen `ownphotos.log` allein an. `secret.key` zu löschen ist auch keine Lösung: Es meldet jeden Benutzer ab.

Versionen nach 1.3.0 halten den Schlüssel stattdessen in `protected_media` und verschieben ein vorhandenes `BASE_LOGS/secret.key` beim ersten Start dorthin. Siehe [Interne Dateien](../user-guide/internal-files.md).
:::

### Debug-Modus {#debug-mode}

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `DEBUG` | _(aus)_ | Setze sie auf genau `1`, um die Entwicklungseinstellungen (`librephotos.settings.development`) auszuführen, mit eingeschaltetem Debug-Modus von Django, der jedem, der einen Fehler bekommt, Tracebacks zeigt, und uvicorn mit `--reload`. `true` zählt nicht. <Since version="1.7.0" /> Die veröffentlichten Images enthalten die Entwicklungswerkzeuge nicht (Silk unter `/api/silk`). Der Entwicklungs-Compose-Build fügt sie hinzu. Die mitgelieferte Compose-Datei setzt `DEBUG=0`. |

Das ist für die Arbeit an LibrePhotos gedacht, nicht für einen Server, den andere Leute benutzen.

### Datenverzeichnis {#data-directory}

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `BASE_DATA` | `/` | Die Wurzel der Daten, die LibrePhotos hält: `protected_media/` (Vorschaubilder, umgewandelte Videos und die Modelle für maschinelles Lernen) und bei SQLite `db/`. Die Container benutzen `/`. Die Windows-Standalone-App zeigt damit auf ihren Datenordner. |
| `PHOTOS` | `$BASE_DATA/data` | Der oberste Ordner, aus dem eine Bibliothek gescannt werden darf: Scan-Verzeichnisse müssen darin liegen. <Since version="1.8.0" /> Die Windows- und Mac-Apps setzen keinen: Dort können Ordner in deinem Benutzerordner und auf jedem anderen Laufwerk gewählt werden (siehe [Windows](windows-standalone.md#photo-folder) und [Mac](macos.md#photo-folder)), außer du setzt ihn oder gibst `--photos` an. Bis 1.7.0 haben sie deinen Benutzerordner benutzt. |

### Windows- und Mac-App {#desktop-app}

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `LIBREPHOTOS_LANGUAGE` | _(die Sprache des Computers)_ | <Since version="1.8.0" /> Die Sprache des Menüs im Infobereich der Taskleiste oder der Menüleiste, der Benachrichtigungen, der Meldungsfenster und der Startseiten der [Windows](windows-standalone.md#language)- und [Mac](macos.md)-Apps: `en` oder `de`. Jeder andere Wert bekommt Englisch. Die Sprache von LibrePhotos selbst steht in den **Einstellungen**. |
| `LIBREPHOTOS_OPEN_IN` | _(ein eigenes Fenster)_ | <Since version="1.8.0" /> `browser` öffnet die [Windows](windows-standalone.md#app-window)- und [Mac](macos.md#app-window)-Apps in einem Tab deines Webbrowsers statt in einem eigenen Fenster, wie `run --browser-tab`. Jeder andere Wert bekommt das Fenster. |

### Geheimer Schlüssel {#secret-key}

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `SECRET_KEY` | `shhhhKey` | _(erzeugt)_ | Der geheime Schlüssel von Django, der Sitzungen und Tokens signiert. Setze ihn, dann benutzt LibrePhotos ihn. Lässt du ihn ungesetzt, erzeugt das Backend einen und hält ihn in `secret.key` in `protected_media` (in 1.3.0 und älter im Protokollverzeichnis. Eine neuere Version verschiebt ihn beim ersten Start, siehe [Interne Dateien](../user-guide/internal-files.md)). Den Schlüssel zu ändern meldet jeden Benutzer ab. |

### LibrePhotos seine eigene öffentliche Adresse sagen {#telling-librephotos-its-own-public-address}

`FRONTEND_BASE_URL` ist die URL, die deine Benutzer tatsächlich im Browser aufrufen, zum Beispiel `https://photos.example.com` (ohne abschließenden Schrägstrich). Lässt du sie ungesetzt, fällt LibrePhotos auf den Ursprung zurück, von dem jede Anfrage zu kommen scheint.

Dieser Rückfall ist hinter dem mitgelieferten Proxy falsch, der `/api/` an das Backend weiterleitet und dabei den `Host`-Header in `backend` umschreibt, einen Namen, der nur innerhalb des Docker-Netzwerks aufgelöst wird. Das Umschreiben ist Absicht (damit besteht die Host-Prüfung von Django, welche Domain du auch benutzt), bedeutet aber, dass das Backend seine eigene öffentliche Adresse nicht allein herausfinden kann.

Setze sie also immer, wenn LibrePhotos eine URL an etwas außerhalb des Containers weitergeben muss:

- **E-Mails zum Zurücksetzen des Passworts:** der Link in der E-Mail. Ohne sie kann der Rückfall einen Link erzeugen, der auf `http://backend/...` zeigt, den kein E-Mail-Empfänger öffnen kann. Das Unified-Image und das Standalone-Image akzeptieren jeden `Host`-Header, dort wird deshalb der Ursprung der Anfrage nur benutzt, wenn er in `CSRF_TRUSTED_ORIGINS` steht. Sonst wird keine E-Mail zum Zurücksetzen gesendet, und das Backend-Protokoll bittet um `FRONTEND_BASE_URL`. Ein Link, der aus einem `Host`-Header gebaut wird, den der Anfragende gewählt hat, würde das Token zum Zurücksetzen an die Website geben, die er genannt hat.
- **Single Sign-on:** die OAuth-`redirect_uri`, die an deinen Identitätsanbieter gesendet wird, der der Browser folgen muss und die der Anbieter erkennen muss. Single Sign-on weigert sich zu starten, statt eine kaputte zu senden, deshalb ist sie für [OIDC](../user-guide/settings/single-sign-on.md) praktisch Pflicht.

### Ausgehende E-Mail {#outgoing-email}

Der E-Mail-Server selbst wird in der App eingestellt, unter Administration → Seiteneinstellungen → E-Mail. Die Variable hier liefert nur einen Standard. Das Limit für das Zurücksetzen des Passworts steht unter [Limits für die Anmeldung](#sign-in-rate-limits).

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `DEFAULT_FROM_EMAIL` | `LibrePhotos <no-reply@localhost>` | Die Absenderadresse für E-Mails, wenn die E-Mail-Einstellungen keine Absenderadresse haben. Eine dort gespeicherte Absenderadresse hat Vorrang. |

### Limits für die Anmeldung {#sign-in-rate-limits}

<Since version="1.4.0" /> Bis 1.3.0 war nur die Anfrage zum Zurücksetzen des Passworts begrenzt.

Anmelden, ein Token erneuern, ein neues Passwort über einen Link zum Zurücksetzen setzen und sich registrieren sind pro Client begrenzt. Ein Client, der ein Limit überschreitet, bekommt `429 Too Many Requests` mit einem Header `Retry-After`, bis sein Zähler abgelaufen ist. Die Anmeldung zählt pro Client-Adresse und Benutzername zusammen, sodass Leute, die sich eine Adresse teilen (ein Haushalt hinter einem Router), nur gegenseitig ihre Versuche für dasselbe Konto aufbrauchen, und jemand, der Passwörter für ein Konto errät, die anderen nicht aussperrt. Ein Admin, der im Benutzereditor Benutzer hinzufügt, wird nicht begrenzt. Falsche Passwörter in Anfragen mit Basic-Auth (`curl -u`) kommen aus demselben Budget pro Adresse und Benutzername wie die Anmeldung. Anfragen mit dem richtigen Passwort werden nicht gezählt. <Since version="1.8.0" /> Das gilt auch für fehlgeschlagene Anmeldungen am Django-Admin (`/api/django-admin/`).

| Variable | Standard | Was sie begrenzt |
| --- | --- | --- |
| `AUTH_THROTTLE_RATE` | `10/minute` | Die Anmeldung (`/api/auth/token/obtain/`), fehlgeschlagene Anmeldungen am Django-Admin und falsche Passwörter in Anfragen mit Basic-Auth, zusammen, pro Adresse und Benutzername. Das Setzen des neuen Passworts über einen Link zum Zurücksetzen. Die Registrierung und die Ersteinrichtung. |
| `TOKEN_REFRESH_THROTTLE_RATE` | `60/minute` | `/api/auth/token/refresh/`, pro Adresse. Jeder offene Tab und die mobile App erneuern ihr Token alle paar Minuten, und eine abgelehnte Erneuerung meldet die Web-App ab, halte dies also deutlich über der Zahl der Geräte hinter einer Adresse. |
| `CURRENT_PASSWORD_THROTTLE_RATE` | `10/hour` | <Since version="1.8.0" /> Falsche aktuelle Passwörter, wenn du dein eigenes Passwort oder deine E-Mail-Adresse änderst (**Einstellungen > Profil**, `PATCH /api/user/<id>/` und **Passwort ändern** im Django-Admin), pro Anmeldung, von welcher Adresse sie auch kommen. Jede Anmeldung des Kontos (ein Browser, die mobile App, das Token eines Skripts) hat ein eigenes Budget, sodass ein kopiertes Token, das sein Budget aufbraucht, die anderen Anmeldungen des Besitzers nicht davon abhält, das Passwort zu ändern. Nur falsche werden gezählt, Anmeldungen nicht. Ist ein Budget aufgebraucht, wird die Änderung in dieser Anmeldung abgelehnt, auch mit dem richtigen Passwort, bis die Stunde weiterläuft. |
| `CURRENT_PASSWORD_ACCOUNT_THROTTLE_RATE` | `30/hour` | <Since version="1.8.0" /> Dieselben falschen aktuellen Passwörter, für das ganze Konto über alle seine Anmeldungen gezählt: die Obergrenze für mehrere kopierte Tokens gleichzeitig. |
| `PASSWORD_RESET_THROTTLE_RATE` | `5/hour` | Eine E-Mail zum Zurücksetzen des Passworts anfordern, pro Adresse. |
| `PUBLIC_GALLERY_THROTTLE_RATE` | `300/minute` | <Since version="1.5.0" /> Die Antworten der [öffentlichen Galerie](../user-guide/sharing.md#public-gallery), pro angemeldetem Benutzer und, bei Besuchern, die nicht angemeldet sind, pro Adresse. Ein Besucher, der durch die Zeitleiste scrollt, fragt pro Tag auf dem Bildschirm nach einer Seite mit Fotos. |
| `NUM_PROXIES` | `1` (Compose, Kubernetes); `0` ([Unified-Image](unified-deployment.md), [Windows-Standalone](windows-standalone.md)) | Wie viele Reverse Proxys vor dem Backend die Client-Adresse an `X-Forwarded-For` anhängen. Siehe unten. |

<Since version="1.8.0" /> Die Compose-Dateien reichen diese aus der `.env` als `authThrottleRate`, `tokenRefreshThrottleRate`, `currentPasswordThrottleRate`, `currentPasswordAccountThrottleRate` und `publicGalleryThrottleRate` weiter. Bis 1.7.0 taten sie das nicht, und dort galten nur die Standardwerte.

Ein Limit ist eine Zahl, ein Schrägstrich und `second`, `minute`, `hour` oder `day` (nur der erste Buchstabe zählt, `10/m` funktioniert also auch).

Das Backend zählt pro Client-Adresse, die es aus dem Header `X-Forwarded-For` nimmt: der Eintrag, den der Proxy, der ihm am nächsten ist, hinzugefügt hat, `NUM_PROXIES` Einträge vom Ende. Einträge davor wurden vom Client geschrieben und werden ignoriert, ein Client kann sich seine Adresse also nicht selbst aussuchen. Stelle es passend zu deinem Setup ein:

- **Mitgeliefertes Compose-Setup:** `1`, der Standard. Der Proxy-Container hängt die Client-Adresse an.
- **Dein eigener Reverse Proxy (Traefik, Caddy, nginx, ein Load Balancer) vor dem mitgelieferten Proxy:** `2`, solange dein Proxy auch an `X-Forwarded-For` anhängt (alle tun das standardmäßig). Die Kubernetes-Manifeste setzen `2` für den Ingress-Controller vor dem Proxy-Container.
- **Unified-Image oder Windows-Standalone, direkt erreicht:** `0`, ihr Standard. Die Adresse der Verbindung wird benutzt, und der Header wird ignoriert.
- **Unified-Image hinter deinem eigenen Reverse Proxy:** `1`.

Bei einem zu niedrigen Wert erscheint jeder Client mit der Adresse deines Proxys und teilt dessen Zähler, die Limits werden also früher erreicht. Die Anmeldung zählt jeden Benutzernamen trotzdem getrennt. Bei einem zu hohen Wert können Clients wählen, unter welcher Adresse sie gezählt werden, und die Limits umgehen.

Die Zähler werden im Speicher jedes Backend-Prozesses gehalten. Bei `WEB_CONCURRENCY` über 1 zählt jeder Prozess für sich, ein Client bekommt also bis zu so viel Mal das Limit, bevor jeder Prozess ihn ablehnt, und ein Neustart des Backends startet jeden Zähler neu.

<Since version="1.8.0" /> Passwortprüfungen werden gezählt, wenn sie beginnen, nicht wenn sie fehlschlagen: Anmeldungen am Django-Admin, Anfragen mit Basic-Auth und Prüfungen des aktuellen Passworts nehmen jeweils zuerst einen Versuch vom Budget, und eine Prüfung, deren Passwort richtig war, gibt ihn zurück. Die Anmeldung unter `/api/auth/token/obtain/` zählt wie bisher jeden Versuch, richtig oder falsch. So können Versuche, die alle auf einmal gesendet werden, nicht mehr Prüfungen ausführen, als das Budget erlaubt. Diese Budgets laufen ab dem ersten gezählten Versuch für die Länge des Zeitfensters des Limits (eine Minute bei `10/minute`) und beginnen dann von vorn. Ein Skript, das im selben Moment mehr Anfragen mit Basic-Auth sendet, als das Budget erlaubt, bekommt für die überzähligen `429`, auch mit dem richtigen Passwort. Bei `WEB_CONCURRENCY` auf N hat jeder der N Backend-Prozesse seine eigenen Zähler, das tatsächliche Limit ist also N Mal das Limit.

### Vertrauenswürdige Ursprünge für den Django-Admin {#trusted-origins-for-the-django-admin}

`CSRF_TRUSTED_ORIGINS` (`csrfTrustedOrigins` in `.env`) listet die Adressen auf, von denen der Django-Admin unter `/api/django-admin/` Anmeldungen akzeptiert. Setze es auf die URL, die deine Benutzer im Browser aufrufen, mit dem Schema, zum Beispiel `https://photos.example.com`. Mehrere Ursprünge werden durch Kommas getrennt:

```bash
csrfTrustedOrigins=https://photos.example.com,https://photos.internal.lan
```

Jeder Eintrag muss genau zur Adresse im Browser passen, mit Schema und Port. Die Foto-App selbst authentifiziert sich mit JWT und ist von dieser Einstellung nicht betroffen.

:::note
Versionen vor 1.2.0 haben den ganzen Wert als einen einzigen Ursprung behandelt, eine Liste mit Kommas hat deshalb nur mit dem [Unified-Image](unified-deployment.md) funktioniert.
:::

<Since version="1.8.0" /> Das Backend-Image liefert die Styles und Skripte des Django-Admins selbst aus, unter `/api/static/`, sodass der Admin in den Compose- und Kubernetes-Setups ohne zusätzliche Proxy-Regeln richtig aussieht. Bis 1.7.0 hat das nur das [Unified-Image](unified-deployment.md) getan, und der Admin der anderen Setups erschien ohne seine Styles.

### Sichere Cookies für die Anmeldung {#secure-auth-cookies}

<Since version="1.4.0" /> Bis 1.3.0 waren die Cookies für die Anmeldung nie `Secure`.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `AUTH_COOKIE_SECURE` | `0` | Gibt den Cookies für die Anmeldung (`jwt`, und `access`/`refresh` nach einer Anmeldung per Single Sign-on) das Flag `Secure`, sodass der Browser sie nur über HTTPS sendet. |

Das Backend markiert die Cookies schon als `Secure`, wenn eine Anfrage es über HTTPS erreicht. Hinter dem mitgelieferten Proxy tut es das nie: Der Proxy spricht mit dem Backend über einfaches HTTP und gibt sein eigenes Schema weiter, das `http` ist, wenn dein Reverse Proxy davor TLS beendet, und das Backend vertraut einem weitergegebenen Schema ohnehin nicht (`SECURE_PROXY_SSL_HEADER` von Django ist nicht gesetzt). Also:

- **Nur über HTTPS erreicht** (eine Domain hinter Traefik, Caddy, nginx oder einem Tunnel): Setze `AUTH_COOKIE_SECURE=1` am Backend-Container.
- **Über einfaches HTTP erreicht**, auch nur manchmal (`http://192.168.1.10` im LAN): Lass es aus. Browser lehnen ein `Secure`-Cookie über einfaches HTTP ab. Die Anmeldung funktioniert weiterhin, aber Fotos und Videos laden nicht mehr.

Die anderen Flags sind fest: siehe [Cookie-Flags](../user-guide/api-authentication.md#cookie-flags).

### Anmeldesitzungen {#sign-in-sessions}

Wie lange eine Anmeldung dauert. Jede Anmeldung benutzt ein Access-Token, das nach 5 Minuten abläuft und im Hintergrund mit einem Refresh-Token erneuert wird. Wenn das Refresh-Token abläuft, muss sich der Benutzer neu anmelden.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `REFRESH_TOKEN_DAYS` | `7` | Tage, die das Refresh-Token einer normalen Anmeldung gilt. Im Browser endet eine solche Anmeldung auch, wenn der Browser geschlossen wird. |
| `REMEMBER_ME_DAYS` | `30` | Tage, die eine Anmeldung mit angekreuztem **Angemeldet bleiben** gilt, auch über das Schließen des Browsers hinaus. `0` entfernt das Kontrollkästchen von der Anmeldeseite. |

<Since version="1.5.0" /> Bis 1.4.0 gab es kein **Angemeldet bleiben**: Jede Anmeldung im Browser endete, wenn der Browser geschlossen wurde, oder nach `REFRESH_TOKEN_DAYS`.

Single Sign-on meldet immer wie eine normale Anmeldung an. Eine Anmeldung wird durch Benutzung nicht länger: Nach `REMEMBER_ME_DAYS` meldet sich der Benutzer neu an. Das Abmelden beendet eine gemerkte Anmeldung in diesem Browser sofort.

### Single Sign-on in der Handy-App {#mobile-sso-redirects}

<Since version="1.9.0" />

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `MOBILE_SSO_REDIRECTS` | `librephotos://` | Kommagetrennte App-Adressen, an die der Server das [Single Sign-on](../user-guide/settings/single-sign-on.md#mobile-app) der Handy-App zurückgeben darf. Ein Eintrag nur mit Schema (`librephotos://`) erlaubt jede Adresse dieses Schemas, einer mit Host (`exp://192.168.1.20:8081`) nur diesen Host und Port. Web-Adressen (`http`, `https`) sind nie erlaubt. Leer schaltet Single Sign-on in der App aus. Die Desktop-App braucht keinen Eintrag: siehe `DESKTOP_SSO_LOOPBACK`. |
| `DESKTOP_SSO_LOOPBACK` | `true` | <Since version="1.9.0" /> Lässt das Single Sign-on der [Desktop-App](../user-guide/settings/single-sign-on.md#desktop-app) zu `http://127.0.0.1:<port>/sso` auf dem eigenen Computer zurückkehren. `false` schaltet Single Sign-on in der Desktop-App aus; die Anmeldung mit Passwort geht weiter. |

### Datenbankpasswort {#database-password}

`DB_PASS` (`dbPass` in `.env`) ist das Passwort des PostgreSQL-Benutzers in `DB_USER`. Die mitgelieferte Compose-Datei, die Anleitung für das Unified-Image und die Kubernetes-Manifeste geben es alle weiter. Fehlt es, fällt das Backend weiterhin auf das alte eingebaute Standardpasswort zurück, damit bestehende Installationen weiter starten, aber es protokolliert jetzt bei jedem Start eine Warnung `librephotos.W001` (in der Ausgabe von `migrate`). Setze `DB_PASS` ausdrücklich, um sie zum Schweigen zu bringen. Der Rückfall kann in einer künftigen Version entfernt werden.

### Datenbankverbindung {#database-connection}

Diese beschreiben den PostgreSQL-Server. Die mitgelieferte `.env` setzt die ersten drei, `DB_PORT` steht nicht darin.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `DB_HOST` | `dbHost` | `db` | Hostname des PostgreSQL-Servers. Die mitgelieferte Compose-Datei benutzt den Service `db`. |
| `DB_PORT` | _(keiner)_ | `5432` | Port des PostgreSQL-Servers. |
| `DB_NAME` | `dbName` | `db` | Name der Datenbank. |
| `DB_USER` | `dbUser` | `docker` | Der Benutzer, als der sich das Backend verbindet. Sein Passwort ist `DB_PASS`. |

<Since version="1.7.0" /> Das Backend schaltet den JIT-Compiler von PostgreSQL für seine eigenen Verbindungen aus (`-c jit=off`). Die Abfragen, die LibrePhotos ausführt, dauern Millisekunden, und JIT hat bis zu einer Sekunde damit verbracht, manche davon zu kompilieren: Bei einer Bibliothek mit 19.000 Fotos haben die Zählungen der Bibliothek, nach denen die Web-App beim Öffnen fragt, 1,1 s statt 0,1 s gedauert. Andere Clients desselben PostgreSQL-Servers behalten die Einstellung des Servers. PgBouncer vor PostgreSQL lehnt einen Startparameter ab, den es nicht behandelt, außer `ignore_startup_parameters` listet ihn auf. Mit `options` dort verbindet sich das Backend, und JIT bleibt bei der Einstellung des Servers.

### Einzel-Container-Image {#single-container-image}

Das Einzel-Container-Image (siehe [Installation mit einem einzigen Container](unified-deployment.md)) hat drei eigene Variablen. Der Compose-Stack setzt `DB_BACKEND=postgresql` und lässt die anderen ungesetzt.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `SERVE_FRONTEND` | _(aus)_ | `true` lässt das Image die Web-App aus Django auf Port 8001 ausliefern, ohne Proxy davor. Sein Entrypoint benutzt dann die Einstellungen ohne Proxy. |
| `DB_BACKEND` | `sqlite` | `sqlite` hält die Datenbank in `BASE_DATA/db`. `postgresql` verbindet sich mit den `DB_*`-Variablen oben. Der Compose-Stack benutzt immer PostgreSQL. |
| `DB_BACKUP_KEEP` | `3` | <Since version="1.4.0" /> Bei SQLite, wie viele der Datenbanksicherungen, die vor einer Migration gemacht wurden, in `BASE_DATA/db/backups` bleiben. Ältere werden gelöscht. Gilt auch für den [Windows-Standalone](windows-standalone.md)-Build. Siehe [Automatische Sicherungen](upgrading.md#sqlite-backups). |

### Demo-Modus {#demo-mode}

`DEMO_SITE=true` betreibt LibrePhotos als öffentliche Demo, in der man nur ansehen kann. Sie ist aus, außer sie wird auf `true`, `1`, `yes` oder `on` gesetzt. (Vor 1.2.0 hat jeder Wert außer genau `False`, auch `false`, `0` oder ein leerer Wert, den Demo-Modus eingeschaltet.) Ein vollständiges Setup steht unter [Eine öffentliche Demo betreiben](demo-site.md).

<Since version="1.7.0" /> Bis 1.6.0 hat der Demo-Modus nur Passwortänderungen ignoriert. Jetzt lehnt der Server jede Änderung mit einem 403 ab (Fehlercode `demo_site_read_only`): Uploads, Scans, Bearbeitungen, Löschungen, Teilen, Einstellungen und Benutzerverwaltung, für jedes Konto, auch für Admins. Nur Anmelden und Abmelden funktionieren noch. Die Web-App zeigt eine Markierung **Demo, nur ansehen** und blendet Hochladen, Auswählen, Bearbeiten, Teilen und Löschen aus. Der Container startet keine Hintergrund-Worker und von den Diensten für maschinelles Lernen nur die in `DEMO_SERVICES`, er ist also im Leerlauf sparsam.

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `DEMO_USERNAME` | _(leer)_ | <Since version="1.7.0" /> Mit `DEMO_SITE` das Konto, das die Anmeldeseite einträgt. Lege es an, bevor du den Demo-Modus einschaltest: Danach lässt sich nichts mehr anlegen. |
| `DEMO_PASSWORD` | _(leer)_ | <Since version="1.7.0" /> Mit `DEMO_SITE` das Passwort dieses Kontos. Die Anmeldeseite zeigt es, und `/api/sitesettings` zeigt es jedem, benutze also nie ein echtes Passwort wieder. |
| `DEMO_SERVICES` | `image_similarity` | <Since version="1.7.0" /> Mit `DEMO_SITE` die Dienste, die der Entrypoint weiterhin startet, getrennt durch Leerzeichen oder Kommas. Der Standard lässt Ähnliche Fotos funktionieren. Füge `tags` für die Suche nach Bedeutung hinzu (etwa 1 GB mehr Speicher). Setze ihn auf leer, um keinen zu starten. |

### Unter einem Unterpfad (Unterverzeichnis) betreiben {#hosting-under-a-sub-path-subdirectory}

Standardmäßig wird LibrePhotos von der Wurzel einer Domain ausgeliefert (z. B. `https://photos.example.com/`). Wenn du es stattdessen unter einem Unterpfad betreiben musst (z. B. `https://example.com/photos/`), muss das Frontend diesen Basispfad kennen.

Das Frontend liest ihn aus der Variablen `VITE_PUBLIC_URL` zur Build-Zeit. Sie legt den Basispfad fest, von dem die statischen Dateien der App geladen werden, und das Präfix, unter dem ihre API-Aufrufe gemacht werden, und hat den Standard `/`. (`PUBLIC_URL` wird auch von `vite.config.ts` gelesen, aber nur für die Pfade der Dateien: Setzt du sie allein, zeigen die API-Aufrufe der App weiter auf die Wurzel der Domain und schlagen fehl, benutze also `VITE_PUBLIC_URL`.)

Weil sie angewendet wird, wenn das Frontend **gebaut** wird, werden die vorgebauten Images von `/` ausgeliefert. Um einen Unterpfad zu benutzen, musst du das Frontend selbst mit gesetzter Variable bauen, zum Beispiel:

```bash
# building the frontend directly
VITE_PUBLIC_URL=/photos yarn build
```

:::note
Füge keinen abschließenden Schrägstrich hinzu: Benutze `/photos`, nicht `/photos/`. Die App hängt diesen Wert direkt an `/api` und `/login`, ein abschließender Schrägstrich erzeugt also doppelte Pfade wie `/photos//api`. Vite fügt den Schrägstrich, den es für die URLs der Dateien braucht, selbst hinzu.
:::

Der mitgelieferte Proxy, nicht der Frontend-Container, ist der, der auf dem Host veröffentlicht wird (auf `httpPort`, standardmäßig `3000`), und seine nginx-Konfiguration passt auf `/api`, `/media` und die anderen Backend-Pfade, die an der Wurzel verankert sind. Ein äußerer Reverse Proxy muss den Unterpfad deshalb entfernen, bevor er Anfragen an ihn weitergibt, zum Beispiel:

```nginx
location /photos/ {
  # the trailing slash on proxy_pass strips the /photos/ prefix
  proxy_pass http://127.0.0.1:3000/;
}
```

Oder verankere die location-Blöcke in `deploy/docker/proxy/nginx.conf` selbst unter dem Unterpfad neu.

:::warning
Der Betrieb unter einem Unterpfad funktioniert heute nicht vollständig. `VITE_PUBLIC_URL` verlegt die Dateien und die API-Aufrufe auf die neue Basis, aber der Router im Client (`apps/frontend/src/App.tsx`) wird ohne einen passenden Basispfad erzeugt. Sobald die App geladen ist, werden ihre Routen im Browser deshalb weiter gegen Pfade ab der Wurzel verglichen, und die Navigation geht kaputt. Das zu beheben braucht eine Änderung im Frontend, nicht nur die Variable beim Build.
:::

### Die Namen der Container ändern {#changing-the-container-names}

Die Namen der Container werden direkt in `docker-compose.yml` über die Schlüssel `container_name` gesetzt (`proxy`, `db`, `frontend` und `backend`). Ändere diese Werte, wenn du andere Namen willst, zum Beispiel wenn du mehr als einen LibrePhotos-Stack auf demselben Host betreibst:

```yaml
services:
  backend:
    container_name: myphotos-backend
```

Das sind die Namen, die du an `docker exec`, `docker logs` und ähnliche Befehle übergibst.

Sie sind getrennt von den **Service**-Namen, den Schlüsseln `proxy:`, `db:`, `frontend:` und `backend:` selbst, mit denen sich die Container über das Compose-Netzwerk erreichen. Der mitgelieferte Proxy löst `frontend` und `backend` über den Service-Namen auf, lass diese Schlüssel also, wie sie sind.

:::note
Ältere Anleitungen erwähnen ein Hilfsprogramm `make rename`, das diese Namen aus deiner `.env`-Datei umgeschrieben hat. Es wurde zusammen mit `deploy/Makefile` entfernt. Bearbeite stattdessen `docker-compose.yml` direkt.
:::

### Hostname des Backends und Benutzer-IDs des Proxys {#backend-host-name-and-proxy-user-ids}

| Variable | Standard | Was sie macht |
| --- | --- | --- |
| `BACKEND_HOST` | `backend` | Der Hostname, den der mitgelieferte Proxy dem Backend im `Host`-Header gibt. Django akzeptiert ihn in `ALLOWED_HOSTS`, und Anfragen, die ihn tragen, zählen als von innerhalb der Bereitstellung kommend. Ändere ihn nur zusammen mit dem Service-Namen `backend`, den der Proxy auflöst. |
| `WEBSERVER_UID` | `101` | Die Benutzer-ID, als die das nginx des Proxys in seinem Container läuft. Die Mediendiagnose benutzt sie, um zu erklären, warum eine Datei nicht ausgeliefert werden kann. |
| `WEBSERVER_GID` | `101` | Die Gruppen-ID, wie `WEBSERVER_UID`. Setze beide nur, wenn du den Proxy neu gebaut hast, damit er als anderer Benutzer läuft. Die Kubernetes-Konfiguration setzt `65534`, den Benutzer, als der der Pod läuft. |

### Alte Umgebungsvariablen {#old-environment-variables}

Diese sind jetzt Seiteneinstellungen: Sie hier zu setzen liefert nur den Standard für die erste Einrichtung, danach lebt der Wert in den Seiteneinstellungen, und jede Änderung, die du dort machst, hat Vorrang.

```bash
# Comma delimited list of patterns to ignore (e.g. "@eaDir,#recycle" for synology devices)
skipPatterns=
# Allow uploading files
allowUpload=true
# Where place names come from: exiftool (offline, the default), nominatim,
# mapbox, maptiler, tomtom or opencage.
mapApiProvider=exiftool
# API key for the geocoding map provider. Only needed if you switch the provider
# to Mapbox, MapTiler, TomTom or OpenCage; ExifTool and Nominatim
# (OpenStreetMap) need no key.
mapApiKey=
```

Dieselben Einstellungen haben Umgebungsvariablen, die den Standard für den ersten Start auf dieselbe Weise setzen:

| Variable | `.env`-Schlüssel | Standard | Was sie bei der ersten Einrichtung macht |
| --- | --- | --- | --- |
| `SKIP_PATTERNS` | `skipPatterns` | _(leer)_ | Die Muster für Dateien und Ordner, die ignoriert werden, wie im Beispiel oben. |
| `ALLOW_UPLOAD` | `allowUpload` | `true` | Ob Uploads erlaubt sind. Ein leerer Wert lässt sie erlaubt. |
| `MAPBOX_API_KEY` | `mapApiKey` | _(leer)_ | Der Schlüssel für den Anbieter der Geokodierung, wie im Beispiel oben. |
| `MAP_API_PROVIDER` | `mapApiProvider` | `exiftool` | Der Anbieter der Geokodierung: `exiftool` (offline, kein Schlüssel nötig), `nominatim` (kein Schlüssel nötig), `mapbox`, `maptiler`, `tomtom` oder `opencage`. Er gilt nur, bis die Einstellung zum ersten Mal gespeichert wird, was bei der ersten Ortsabfrage oder beim Speichern in den Seiteneinstellungen passiert. Ihn bei einer Installation zu ändern, die schon Fotos geokodiert hat, bewirkt also nichts: Ändere stattdessen **Kartenanbieter** in den Seiteneinstellungen. <Since version="1.4.0" /> Der Standard war bis 1.3.0 `nominatim`, und die Compose-Dateien haben ihn nicht weitergereicht. |
| `MAP_TILE_PROVIDER` | _(keiner)_ | `photoprism` | Der Kartenhintergrund hinter den Fotomarkierungen. Du kannst ihn danach in den Seiteneinstellungen ändern, ohne Neustart. |
| `GEOCODE_LANGUAGE` | _(keiner)_ | _(leer)_ | <Since version="1.5.0" /> Die Sprache, in der Online-Kartenanbieter Orte benennen: ein Code wie `de` oder `pt-BR`, oder bei Nominatim eine Liste in der Reihenfolge der Vorliebe wie `de,en`. Leer fragt wie bisher nach dem Standard des Anbieters. Mapbox und ExifTool ignorieren sie. Du kannst sie danach in den Seiteneinstellungen ändern, als **Sprache der Ortsnamen**. Siehe [Ortsnamen in deiner Sprache](../user-guide/places.md#place-names-in-your-language). |

### Entfernte Variablen {#removed-variables}

<Since version="1.4.0" /> `DEFAULT_FAVORITE_MIN_RATING` gibt es als Variable nicht mehr. Bis 1.3.0 hat sie die Bewertung festgelegt, die ein Foto für Benutzer, die danach angelegt wurden, braucht, um als Favorit zu zählen (Standard `4`). Sie ist jetzt immer `4`, und ein Wert, den du setzt, wird ignoriert. Benutzer, die es schon gibt, behalten ihren eigenen Wert, den sie unter Einstellungen bei **Sterne für einen Favoriten** ändern (siehe [Einstellungen](../user-guide/settings/index.md)). Wenn deine `.env` sie setzt, kannst du die Zeile entfernen. Ein anderer Wert als `4` hat auch dazu geführt, dass die Modelle mit den Datenbankmigrationen nicht übereinstimmten. Das passiert nicht mehr.

### Variablen für das Admin-Konto {#admin-account-variables}

`userName`, `userPass` und `adminEmail` sind **keine** Seiteneinstellungen. Sie sind weiterhin aktive Umgebungsvariablen, in `docker-compose.yml` mit `ADMIN_USERNAME`, `ADMIN_PASSWORD` und `ADMIN_EMAIL` verbunden:

```bash
# Username for the Administrator login.
userName=admin
# Password for the administrative user you set above.
userPass=admin
# Email for the administrative user.
adminEmail=admin@example.com
```

Wann immer `userName` und `userPass` beide gesetzt sind, führt der Entrypoint bei **jedem** Start des Containers `createadmin` aus. Alle Images machen das auf dieselbe Weise, auch das Einzel-Container-Image:

- Beim ersten Start legt es den Superuser an. Der Benutzername wird in Kleinbuchstaben umgewandelt, und `adminEmail` wird für das Konto benutzt. Eine leere `adminEmail` legt das Konto ohne Adresse an. Du kannst später in der Oberfläche eine hinzufügen.
- Bei jedem späteren Start wird das Passwort des vorhandenen Benutzers mit `userPass` überschrieben. `userPass` gesetzt zu lassen setzt das Admin-Passwort deshalb bei jedem Neustart zurück: Ein Passwort, das du in der Oberfläche geändert hast, übersteht kein `docker compose restart`. Das ist dasselbe Verhalten, das unter [So änderst du das Admin-Passwort, wenn du dich nicht anmelden kannst](../user-guide/managing-users.md#change-admin-password) beschrieben ist. <Since version="1.8.0" /> Wenn mehrere Konten diesen Namen in verschiedener Groß- und Kleinschreibung haben, wird das Passwort des Superusers gesetzt.
- `adminEmail` wird nur angewendet, wenn das Konto zum ersten Mal angelegt wird. Bei späteren Starts ignoriert `createadmin` sie (und sagt das im Protokoll, wenn sie abweicht), die Adresse, die du in der Oberfläche gesetzt hast, bleibt also. Bei Versionen bis 1.3.0 hat das Einzel-Container-Image `adminEmail` bei jedem Start in das Konto geschrieben und die Adresse gelöscht, wenn `adminEmail` leer war.

Um zu verhindern, dass das Passwort zurückgesetzt wird, leere `userPass` (oder `userName`): Der Entrypoint überspringt dann `createadmin`. Versionen bis 1.3.0 haben es mit nur gesetztem `userName` trotzdem ausgeführt, und es ist bei jedem Start mit „Admin password cannot be empty“ (Das Admin-Passwort darf nicht leer sein) abgebrochen.
