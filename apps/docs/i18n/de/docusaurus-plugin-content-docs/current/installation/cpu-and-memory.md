---
title: "CPU und Arbeitsspeicher"
description: "Wie viele Hintergrund-Worker und Gesichtsdienste LibrePhotos ausführt und wie du die CPU und den Speicher begrenzt, die es benutzt."
---

:::info Für Administratoren
Die Windows- und Mac-Programme funktionieren ohne diese Einstellungen. Diese Seite ist für Leute, die LibrePhotos mit Docker betreiben oder ändern, wie es startet.
:::

Der Backend-Container führt zwei Dinge aus: **uvicorn**, das API-Anfragen beantwortet, und einen Pool von **Hintergrund-Workern**, die deine Bibliothek scannen: Vorschaubilder, Gesichtserkennung, Bildbeschreibungen. Fast die ganze CPU und der ganze Speicher, die LibrePhotos benutzt, gehen an die Hintergrund-Worker.

<Since version="1.7.0" /> LibrePhotos wählt die Zahl der Worker selbst, nach dem, was der Container benutzen darf: die Kerne und der Speicher eines Docker-`cpus:`/`mem_limit:` oder eines Kubernetes-Limits (cgroup v1 oder v2), nicht die des Hosts. Wie viele es anstrebt, ist die Wahl **Parallele Worker** in der Administration:

- **Sanft**: ein Worker. Das Scannen ist langsam, die Maschine bleibt voll benutzbar.
- **Ausgewogen** (der Standard): die Hälfte der Kerne, höchstens 4.
- **Schneller erster Import**: alle Kerne außer einem, höchstens 8, bis der erste Import fertig ist. Dann schaltet es von selbst zurück auf Ausgewogen.

Jede Wahl wird dann auf den Speicher begrenzt, den sie benutzen darf, aus 60 % des verfügbaren Speichers (80 % bei Schneller erster Import), wobei das, was LibrePhotos selbst schon hält, als für es verfügbar zählt. Das Budget addiert, was läuft: etwa 300 MB für den Webserver, die Hilfsdienste, die eingeschaltet sind (Metadaten 150 MB, RAW-Vorschaubilder 150 MB, ähnliche Fotos 120 MB, Tags und Suche 700 MB, Bildbeschreibungen 1,1 GB, Texterkennung 400, 550 oder 950 MB für PP-OCRv6 Tiny, Small oder Medium), die Gesichtsdienste (siehe [Gesichter parallel](#faces-in-parallel)) und 600 MB pro Worker. Bei SQLite laufen höchstens 4 Worker, weil SQLite einen Schreiber hat. Mindestens einer läuft immer. Wenn selbst das nicht passt, sagt es die Administration. Es laufen nur die Worker der aktuellen Wahl, ein untätiger Server mit Ausgewogen hält also den Speicher von 4 Workern, nicht von den 8, die Schneller erster Import starten darf. Wenn dem Container der Speicher knapp wird, beendet LibrePhotos jeweils einen untätigen Worker, was dessen Speicher zurückgibt, und startet sie ohne Neustart wieder, sobald wieder ein ganzer Worker passt (600 MB über der Marke für wenig Speicher). Ein Worker über 1,5 GB wird beendet und ersetzt, und sein Job läuft noch einmal.

Um die Zahl selbst festzulegen, benutze `workerConcurrency` in deiner `.env` (die Variable, die sie füllt, ist `WORKER_CONCURRENCY`). Sie hat Vorrang vor der Wahl in der Administration:

```bash
# One background worker
workerConcurrency=1
```

## Gesichter parallel {#faces-in-parallel}

<Since version="1.7.0" /> Gesichter scannen läuft auf den schweren Workern, und jeder schwere Worker bekommt einen eigenen Gesichtsdienst, sodass die Worker nicht auf die Fotos der anderen warten. Wie viele laufen, stellst du nicht als Zahl ein: LibrePhotos errechnet es zusammen mit den Workern, aus dem Speicherbudget oben und, bei einer GPU, dem Speicher der GPU:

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

## Wenn du auch eine feste Obergrenze willst {#if-you-also-want-a-hard-cap}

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

## Threads pro Modell {#threads-per-model}

Jeder Dienst für maschinelles Lernen ist ein eigener Prozess, und standardmäßig darf jedes Modell darin einen Thread pro physischem Kern benutzen. Wenn bei einem Scan mehrere davon beschäftigt sind, konkurrieren sie um dieselben Kerne. `ONNX_INTRA_OP_THREADS` begrenzt jedes Modell auf so viele Threads (`0` oder nicht gesetzt behält den Standard), was gut zu einem `cpus:`-Limit passt: Setze es auf die Zahl der Kerne, die du dem Container gibst, oder weniger. <Since version="1.5.0" /> Die Modelle für die Gesichtserkennung befolgen es jetzt auch. Bis 1.4.0 hat die Bibliothek, die sie lädt, die Einstellung nicht weitergegeben.

## Speicher, den die Modelle zwischen Fotos behalten {#memory-the-models-keep-between-photos}

ONNX Runtime hält pro Modell eine Speicher-Arena: Sobald ein Modell einen Puffer gebraucht hat, behält es ihn, solange das Modell geladen bleibt. Bei der Texterkennung (OCR) und den Bildbeschreibungen, deren Eingabegrößen sich von Foto zu Foto ändern, hat das den Speicher des größten Fotos behalten, das sie je gesehen haben, jeweils mehrere hundert MB. Seit 1.3.0 laufen diese beiden ohne die Arena, was ein paar Prozent ihrer Geschwindigkeit kostet. Die anderen Modelle behalten sie. `ONNX_CPU_ARENA=1` gibt jedem Modell die Arena wieder, `ONNX_CPU_ARENA=0` nimmt sie jedem Modell. <Since version="1.5.0" /> Das schließt die Modelle für die Gesichtserkennung ein, die bis 1.4.0 ihren Standard behalten haben.

Die Dienste starten außerdem mit `OPENBLAS_NUM_THREADS=1`, außer du setzt es: Sie machen ihre schwere Arbeit in ONNX Runtime, und sonst hat jeder von ihnen Puffer für einen Thread pro Kern reserviert.

<Since version="1.7.0" /> Die Docker-Images starten jeden Prozess mit zwei Einstellungen des Speicherallokators von glibc, außer du setzt sie: `MALLOC_ARENA_MAX=2` (höchstens zwei Heaps pro Prozess statt acht pro Kern, von denen jeder seinen eigenen freien Speicher behielt) und `MALLOC_MMAP_THRESHOLD_=131072` (ein Puffer von 128 KB oder mehr, ein dekodiertes Foto, ein Vorschaubild, ein ONNX-Runtime-Tensor, kommt vom System und geht beim Freigeben dorthin zurück, wo glibc diese Grenze sonst nach dem ersten großen Puffer auf 32 MB angehoben und die freigegebenen im Heap behalten hat). Gemessen bei einem Scan von 159 Dateien auf 12 Kernen mit vier Workern ging der Spitzenwert des Containers in derselben Zeit von 3,25 GB auf 2,33 GB zurück. Die Worker, der Dienst für Dinge und der Dienst für Vorschaubilder hielten jeweils etwa ein Drittel weniger. Setze eine von beiden auf einen leeren Wert, um den Standard von glibc zurückzubekommen.

:::warning
Begrenze den Container nicht so stark, dass der erste Scan nicht fertig werden kann. Gesichtserkennung und Bildbeschreibungen laden ansehnliche Modelle. Unter etwa 2 GB Speicher wird das Backend vom Kernel beendet, und das ist *wirklich* ein Kill wegen Speichermangel.
:::

## Anfragen gleichzeitig {#requests-at-the-same-time}

Zwei Einstellungen bestimmen die Größe der Web-API, getrennt von den Hintergrund-Workern. `WEB_CONCURRENCY` ist die Zahl der uvicorn-Worker-Prozesse, die Anfragen beantworten. Die mitgelieferte `.env` setzt sie über `gunniWorkers` (Standard `2`). Das Backend-Image hat den Standard `1` und das Einzel-Container-Image `4`. `WEB_THREADS` (Standard `16`) ist, wie viele Anfragen jeder Worker gleichzeitig bedient, wobei jede einen Thread hält, solange sie läuft. Bei mehr als einem Worker wird jeder nach `WEB_MAX_REQUESTS` Anfragen neu gestartet.

<Since version="1.7.0" /> In den Docker-Images (Linux) mit mehr als einem Worker lädt der Webserver Django und jede Route einmal und forkt seine Worker aus diesem Prozess (`python -m librephotos.web_server`, ein dünner Starter um uvicorn), sodass die Worker sich den Speicher des geladenen Codes teilen, statt jeweils eine eigene Kopie zu laden: Der Elternprozess hält etwa 105 MB, und jeder weitere Worker hat im Leerlauf etwa 15 MB für sich und nach einem Lasttest etwa 95 MB, wo bis 1.6.0 jeder Worker im Leerlauf etwa 110 MB brauchte. Siehe [Speicher der Django-Prozesse](../development/contribution/backend/memory.md). Ein Worker, der nach `WEB_MAX_REQUESTS` neu gestartet wird, wird wieder aus demselben Elternprozess geforkt. Mit einem Worker, mit `--reload` (`DEBUG=1`) und unter Windows und macOS startet uvicorn wie bisher.

| Variable | `.env`-Schlüssel | Standard | Was sie macht |
| --- | --- | --- | --- |
| `WEB_CONCURRENCY` | `gunniWorkers` | `1` (Backend-Image), `4` (Einzel-Container-Image) | Zahl der uvicorn-Worker-Prozesse. Über `1` wird jeder Worker nach `WEB_MAX_REQUESTS` Anfragen neu gestartet, sodass ein neu gestarteter nie die ganze API mitreißt. |
| `WEB_MAX_REQUESTS` | _(keiner)_ | `10000` | Bei mehr als einem Worker die Anfragen, die ein Worker beantwortet, bevor er neu gestartet wird, plus ein zufälliger Zuschlag von bis zu einem Zehntel, damit die Worker nicht im selben Moment neu starten. <Since version="1.7.0" /> Bis 1.6.0 war der Standard `50` im Backend-Image und `2000` im Einzel-Container-Image, und alle Worker starteten gemeinsam neu: Allein die Web-App zu öffnen sind etwa 70 Anfragen, und ein ausgelasteter Server hat viel CPU damit verbracht, Worker neu zu starten, und währenddessen einige Anfragen mit 502 beantwortet. |
| `WEB_THREADS` | _(keiner)_ | `16` | Anfragen, die ein uvicorn-Worker gleichzeitig bedient. Weitere Anfragen warten auf einen freien Thread. |

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.6.0**

- Es gab einen Worker pro Kern des *Hosts*, egal wie das Limit des Containers war.
- [Gesichter parallel](#faces-in-parallel): Es gab einen Gesichtsdienst, und jeder Worker stellte sich bei ihm an.
