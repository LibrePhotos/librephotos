---
title: "Fragen und Antworten"
description: "Antworten in einfachen Worten: warum du deine Fotos nicht siehst, Fotos auf einem externen Laufwerk, Suche findet nichts, ein vergessenes Passwort, wo LibrePhotos ist, wie du es beendest und was ins Internet geht."
sidebar_position: 1.2
---

Die meisten Antworten hier gelten für LibrePhotos für [Windows](../installation/windows-standalone.md), [Mac](../installation/macos.md) und [Linux](../installation/linux.md). Antworten für Docker und Server stehen unter [Für Administratoren](#administrators).

## Warum sehe ich meine Fotos nicht? {#no-photos}

<Since version="1.8.0" /> Die Seite **Fotos** sagt dir, was gerade passiert. Achte auf eine dieser Meldungen:

**Deine Fotos werden vorbereitet**, **Deine Fotos werden gesucht** oder **Deine Fotos werden eingelesen.** LibrePhotos liest deine Fotos noch. Sie erscheinen von selbst. Du musst auf dieser Seite nicht warten. Beim ersten Mal lädt LibrePhotos außerdem herunter, was es braucht, um zu erkennen, was auf deinen Fotos ist. Die Seite zeigt, wie weit das ist.

![Die Fotoseite, während LibrePhotos die Fotos liest: Deine Fotos werden eingelesen. 21 von 38 Fotos sind gelesen. Die anderen erscheinen hier von selbst. Darunter die ersten Tage mit Fotos, die schon gelesen sind.](/img/guide/reading-your-photos.webp)

**Das Laufwerk mit deinen Fotos ist nicht angeschlossen.** Stecke das Laufwerk ein und klicke auf **Erneut versuchen**. Siehe [Meine Fotos liegen auf einem externen Laufwerk](#external-drive).

![Die Fotoseite, wenn das Laufwerk nicht angeschlossen ist: Das Laufwerk mit deinen Fotos ist nicht angeschlossen. Stecke es ein oder wähle einen anderen Ordner. Dein Fotoordner ist E:\Fotos. Eine Schaltfläche Erneut versuchen.](/img/guide/drive-not-connected.webp)

**Dein Fotoordner lässt sich nicht öffnen.** LibrePhotos darf den Ordner nicht lesen. Der Text unter der Meldung sagt, warum. Klicke dann auf **Erneut versuchen**.

- **Windows**: Sagt der Text, du sollst die Berechtigungen prüfen, klicke im Explorer mit der rechten Maustaste auf den Ordner und wähle **Eigenschaften**. Prüfe auf der Registerkarte **Sicherheit**, ob dein Windows-Konto ihn lesen darf. Sagt er, dass LibrePhotos den Ordner nicht öffnen kann, [wähle einen anderen Ordner](#change-folder): einen von deinen oder einen auf einem anderen Laufwerk.
- **Mac**: Öffne **Systemeinstellungen > Datenschutz & Sicherheit > Dateien und Ordner** und schalte den Ordner für **LibrePhotos Server** ein.

**Dein Fotoordner wurde nicht gefunden.** Den Ordner gibt es nicht mehr, zum Beispiel weil du ihn umbenannt oder verschoben hast. [Wähle den Ordner erneut](#change-folder).

**Willkommen bei LibrePhotos** mit der Schaltfläche **Meinen Fotoordner wählen**. Du hast noch keinen Ordner gewählt. Klicke auf die Schaltfläche und dann auf den Ordner mit deinen Fotos.

**Noch keine Fotos**, und ein Administrator hat LibrePhotos für dich eingerichtet. Bitte diese Person, einen Fotoordner für dich zu wählen. Fotos, die andere mit dir teilen, findest du unter **Teilen**.

**Du siehst einige Fotos, aber nicht alle.** Vielleicht liegen die anderen in einem anderen Ordner. LibrePhotos zeigt nur die Fotos in deinem Fotoordner und den Ordnern darin. [Wähle den Ordner](#change-folder), der alle enthält. Oder die Zeitleiste zeigt nicht jede Art: Öffne oben rechts die **Ansichtsoptionen** und sieh unter **In my timeline** (In meiner Zeitleiste) nach.

Bis 1.7.0 zeigte die Seite in all diesen Fällen **Noch keine Fotos**. [Fehlende Fotos](missing-photos.md) erklärt Fotos, deren Dateien weg sind.

## Wie wähle ich einen anderen Fotoordner? {#change-folder}

1. Klicke oben rechts auf die runde Schaltfläche mit deinen Initialen und wähle **Einstellungen**.
2. Klicke unter **Konto und Fotoordner** auf **Anderen Ordner wählen**.
3. Klicke auf den Ordner mit deinen Fotos.

Die Fotos, die LibrePhotos schon zeigt, bleiben. Nur ein Administrator, etwa die Person, die LibrePhotos eingerichtet hat, kann einen Ordner wählen. Siehe [Einstellungen](settings/index.md#account-and-photo-folder).

## Meine Fotos liegen auf einem externen Laufwerk {#external-drive}

<Since version="1.8.0" /> Das funktioniert gut. Wähle den Ordner auf dem Laufwerk einmal aus. Danach kannst du das Laufwerk abziehen: LibrePhotos behält kleinere Kopien deiner Fotos auf deinem Computer. So kannst du trotzdem darin blättern und suchen. Nichts wird gelöscht.

Steckst du das Laufwerk wieder ein, bemerkt LibrePhotos es und fügt deine neuen Fotos von selbst hinzu. Es findet das Laufwerk auch dann, wenn es einen anderen Buchstaben oder Namen bekommen hat, etwa F: statt E: oder „Fotos 1“.

Ohne das Laufwerk kannst du kein Video abspielen, kein Foto bearbeiten und nicht ins Original hineinzoomen. LibrePhotos sagt dann, dass das Laufwerk nicht angeschlossen ist. Stecke es ein und versuche es noch einmal.

Mehr: [Fotos auf einem externen Laufwerk](library.md#external-drive) und [Das Laufwerk mit deinen Fotos ist nicht angeschlossen](photo-viewer.md#drive-not-connected).

## Warum findet die Suche nichts? {#search-finds-nothing}

<Since version="1.8.0" /> **LibrePhotos ist noch nicht fertig.** Die Suche kann nur Fotos finden, die LibrePhotos schon gelesen und angesehen hat. Bis dahin sagt die Suchseite **Deine Fotos werden noch vorbereitet** und zeigt, wie weit das ist. Die Ergebnisse füllen sich von selbst.

![Suchergebnisse für Berg, während LibrePhotos noch nicht fertig ist: Deine Fotos werden noch vorbereitet. LibrePhotos hat 21 von 38 Fotos angesehen. Die Suche kann noch nicht alle finden. Darunter die drei Fotos mit Bergen, die bisher gefunden wurden.](/img/guide/search-still-preparing.webp)

**LibrePhotos kann deine Fotos noch nicht erkennen.** Dafür muss LibrePhotos einmalig etwas herunterladen, und dafür braucht es eine Internetverbindung. Klicke auf der Suchseite auf **Jetzt herunterladen** oder **Erneut versuchen**.

**Probiere andere Wörter.** Einfache Wörter funktionieren am besten, etwa *Hund*, *Strand*, *Geburtstag* oder *Schnee*. Du kannst auch nach dem Namen einer Person suchen, die du benannt hast, nach einem Ort oder einer Jahreszahl, etwa *2019* oder *Paris*. Wörter in deiner Sprache funktionieren für die Dinge, die LibrePhotos erkennt. Mehr: [Suche](search.md).

## Ich habe mein Passwort vergessen {#forgotten-password}

Auf deinem eigenen Computer brauchst du vielleicht keins: Solange sich LibrePhotos nur auf diesem Computer öffnen lässt, öffnet es sich ohne Passwort.

Hast du ein Passwort festgelegt und es vergessen, öffne LibrePhotos auf dem Computer, auf dem es läuft. Klicke auf der Anmeldeseite auf **Einen neuen auf diesem Computer wählen**. Windows oder dein Mac fragt, ob du es bist, mit deiner PIN, deinem Fingerabdruck oder dem Passwort deines Computers. Dann tippst du ein neues Passwort ein. Siehe [Wenn du dein Passwort vergessen hast](other-devices.md#forgotten-password).

Hat jemand anderes LibrePhotos für dich eingerichtet, bitte diese Person um ein neues Passwort. Sie kann eines unter **Administration > Benutzer** festlegen. Für Docker siehe [Wie ändere ich das Administratorpasswort?](managing-users.md#change-admin-password).

## Wo ist LibrePhotos? Ich sehe kein Fenster. {#where-is-it}

LibrePhotos zeigt deine Fotos in einem eigenen Fenster. Schließt du das Fenster, läuft LibrePhotos im Hintergrund weiter.

- **Windows**: LibrePhotos hat ein Symbol im Infobereich unten rechts neben der Uhr. Es kann hinter dem kleinen Pfeil dort versteckt sein. Klicke auf das Symbol, um deine Fotos zu öffnen.
- **Mac**: LibrePhotos hat ein Symbol in der Menüleiste oben rechts. Klicke darauf und wähle **Meine Fotos öffnen**.

Du kannst LibrePhotos auch wie jedes andere Programm über das Startmenü oder über Programme wieder öffnen. Dann erscheint sein Fenster wieder.

## Wie beende ich LibrePhotos? {#quit}

<Since version="1.8.0" /> Klicke oben rechts in LibrePhotos auf die runde Schaltfläche mit deinen Initialen und wähle **LibrePhotos beenden**. Die Seite sagt dann **LibrePhotos ist geschlossen**. Das sieht nur ein Administrator, und nur in einem Browser auf dem Computer, auf dem LibrePhotos läuft.

Du kannst auch auf das LibrePhotos-Symbol im Infobereich (Windows) oder in der Menüleiste (Mac) klicken und **LibrePhotos beenden** wählen. Das Fenster zu schließen beendet LibrePhotos nicht. Siehe [Windows](../installation/windows-standalone.md#quitting) und [Mac](../installation/macos.md#quitting).

## Sind meine Fotos im Internet? {#internet}

Nein. LibrePhotos liest deine Fotos dort, wo sie liegen. Es lädt sie nicht hoch, kopiert sie nicht und verschiebt sie nicht. Es braucht auch kein Konto bei einem Unternehmen.

<Since version="1.8.0" /> LibrePhotos für Windows und für Mac öffnet sich nur auf deinem eigenen Computer, bis du [dein Handy zulässt](other-devices.md).

LibrePhotos nutzt das Internet für ein paar Dinge, und keins davon sendet deine Fotos:

- Es lädt herunter, was es braucht, um zu erkennen, was auf deinen Fotos ist, einmalig, etwa 650 MB.
- Es fragt GitHub einmal am Tag, ob es eine neue Version gibt. Dabei wird nichts über dich gesendet.
- Karten laden ihren Hintergrund aus dem Internet, wenn du eine Karte ansiehst.
- Fehlerberichte bleiben auf deinem Computer, außer du entscheidest dich, sie zu teilen. Siehe [Fehlerberichte](error-reporting.md).

[Offline-Nutzung](offline-setup.md) zeigt, wie du das alles abschaltest.

## Verändert LibrePhotos meine Fotos? {#changes-files}

Nein, außer du bittest es darum. LibrePhotos speichert deine Bewertungen, Namen, Bildbeschreibungen und anderen Bearbeitungen in seiner eigenen Datenbank, nicht in deinen Fotodateien.

- Wenn du ein Foto bearbeitest (Helligkeit, Zuschnitt und so weiter), entsteht eine Kopie im eigenen Ordner von LibrePhotos. Siehe [Verändert das Bearbeiten eines Fotos meine Originaldatei?](#does-editing-a-photo-change-my-original-file)
- Willst du deine Bearbeitungen in den Fotodateien, damit andere Programme sie sehen, schalte in den Einstellungen **Änderungen in Dateien schreiben** ein. Das ist aus, bis du es einschaltest. Siehe [Einstellungen](settings/index.md#photos).
- Fotos in LibrePhotos zu verschieben oder umzubenennen verändert deine Dateien, und das Leeren des **Papierkorbs** ebenso: Das löscht die Dateien. Ein Foto, das du löschst, kommt zuerst in den **Papierkorb**.

## Wird LibrePhotos noch gepflegt? {#is-librephotos-still-maintained}

Ja. Version 1.0.0 erschien im Juni 2026, und seitdem kommen alle paar Wochen neue Versionen. Jede Version wird im [Blog](/blog) und auf der [GitHub-Seite der Releases](https://github.com/LibrePhotos/librephotos/releases) beschrieben. Testberichte und Vergleichsartikel, die vor 2026 geschrieben wurden, beschreiben oft eine ältere Version von LibrePhotos. Der [Funktionsvergleich](features.md) zeigt, was es heute kann.

## Gibt es eine App für das Handy? {#is-there-a-mobile-app}

Noch keine offizielle. Die offizielle App, [LibrePhotos Mobile](mobile/librephotos-mobile.md), wird entwickelt und kann aus dem Quellcode ausprobiert werden. Bis sie veröffentlicht ist, ist [UhuruPhotos](https://uhuru.photos/) eine Drittanbieter-App für Android für LibrePhotos. Siehe [Mobile Apps](mobile/index.md). Du kannst LibrePhotos auch im Browser deines Handys öffnen, siehe [Handy und andere Geräte](other-devices.md).

## Verändert das Bearbeiten eines Fotos meine Originaldatei? {#does-editing-a-photo-change-my-original-file}

<Since version="1.7.0" />

Nein. Der [Fotoeditor](editing-photos.md) speichert deine Bearbeitung als Liste von Einstellungen und zeigt eine bearbeitete Kopie, die LibrePhotos in seinem eigenen Ordner erstellt. Die Originaldatei bleibt, wie sie war. Du kannst sie mit **Original herunterladen** holen, und **Zum Original zurück...** entfernt die Bearbeitung.

## Welche Schrift benutzt LibrePhotos? {#font}

Unter Windows, auf dem Mac und unter Android benutzt es die Schrift deines Systems. <Since version="1.9.0" /> Unter
Linux benutzt es [Inter](https://rsms.me/inter/). Die Schrift kommt mit LibrePhotos, Text sieht also auf jedem
Linux-Desktop gleich aus. Vorher zeigten die meisten Linux-Desktops einen alten Ersatz für Helvetica mit ungleichen
Abständen zwischen den Buchstaben. Aus dem Internet wird dafür nichts geladen, und Sprachen, für die Inter keine
Zeichen hat, etwa Chinesisch, Arabisch oder Hindi, benutzen eine Schrift deines Systems. Siehst du Kästchen statt Buchstaben,
installiere eine: Die Noto-Schriften (`fonts-noto-core` und `fonts-noto-cjk` unter Debian und Ubuntu) decken sie alle
ab.

## Für Administratoren {#administrators}

Die Antworten unten sind für Docker, Server und andere technische Einrichtungen.

### Proxmox: Scan schlägt immer fehl, nachdem nur wenige Bilder importiert wurden {#proxmox---scan-always-fails-after-importing-few-images}

#### Symptom {#symptom}

Dein Scan stürzt mit `Fatal Python error: Illegal instruction` auf einem Proxmox-Gast ab, meist nachdem nur wenige Bilder importiert wurden.

Der Traceback unten ist ein Beispiel aus einer älteren Version von LibrePhotos, die dlib / `face_recognition` mit Python 3.9 nutzte. In aktuellen Builds sehen die Frames anders aus, denn die Gesichtserkennung läuft jetzt in einem eigenen Prozess. Erkennbar ist das Problem also am `Illegal instruction`-Absturz während eines Scans und nicht an den hier gezeigten Frames.

```
Thread 0x00007fc8dcf3f640 (most recent call first):
  File "/usr/lib/python3.9/threading.py", line 316 in wait
  File "/usr/lib/python3.9/threading.py", line 574 in wait
  File "/usr/local/lib/python3.9/dist-packages/tqdm/_monitor.py", line 59 in run
  File "/usr/lib/python3.9/threading.py", line 954 in _bootstrap_inner
  File "/usr/lib/python3.9/threading.py", line 912 in _bootstrap

Current thread 0x00007fc998cf8640 (most recent call first):
  File "/usr/local/lib/python3.9/dist-packages/face_recognition/api.py", line 162 in <listcomp>
  File "/usr/local/lib/python3.9/dist-packages/face_recognition/api.py", line 162 in _raw_face_landmarks
  File "/usr/local/lib/python3.9/dist-packages/face_recognition/api.py", line 209 in face_encodings
  File "/code/api/models/photo.py", line 507 in _extract_faces
  File "/code/api/directory_watcher.py", line 168 in handle_new_image
  File "/code/api/directory_watcher.py", line 261 in photo_scanner
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 51 in starmapstar
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 125 in worker
  File "/usr/lib/python3.9/multiprocessing/process.py", line 108 in run
  File "/usr/lib/python3.9/multiprocessing/process.py", line 315 in _bootstrap
  File "/usr/lib/python3.9/multiprocessing/popen_fork.py", line 71 in _launch
  File "/usr/lib/python3.9/multiprocessing/popen_fork.py", line 19 in __init__
  File "/usr/lib/python3.9/multiprocessing/context.py", line 277 in _Popen
  File "/usr/lib/python3.9/multiprocessing/process.py", line 121 in start
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 326 in _repopulate_pool_static
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 337 in _maintain_pool
  File "/usr/lib/python3.9/multiprocessing/pool.py", line 513 in _handle_workers
  File "/usr/lib/python3.9/threading.py", line 892 in run
  File "/usr/lib/python3.9/threading.py", line 954 in _bootstrap_inner
  File "/usr/lib/python3.9/threading.py", line 912 in _bootstrap
```

#### Lösung: {#solution}

Das Problem liegt bei Proxmox, genauer gesagt daran, wie die CPU emuliert wird. Standardmäßig nutzt QEMU in Proxmox einen eigenen CPU-Typ kvm64 mit einer reduzierten Menge an CPU-Flags, damit es überall läuft. Dadurch fehlen Flags wie SSE und AVX, was den Fehler Fatal Python error: Illegal instruction auslöst.

Dagegen hilft entweder, die Datei .conf von Hand zu bearbeiten und die nötigen Flags beim CPU-Typ kvm64 hinzuzufügen, oder eine andere Methode der CPU-Emulation zu wählen.

Um die Flags hinzuzufügen, bearbeite die Datei xxx.conf in /etc/pve/qemu-server/, wobei xxx die ID der VM ist. Das Handbuch dazu findest du hier: https://pve.proxmox.com/wiki/Manual:_qm.conf

Wenn dir Live-Migration und das Verschieben von VMs zwischen Knoten egal sind, ist es viel einfacher, den CPU-Typ auf **Host** zu setzen. Mit dieser Option passt sich die VM an den CPU-Typ des Host-Rechners an.

#### Schritte für Proxmox 6.4: {#steps-for-proxmox-64}

Wähle deine VM und dann die Registerkarte **Hardware**.

![Wähle deine VM und dann die Registerkarte Hardware](/img/135711616-14903f44-2bdc-4830-82e9-a29562f75762.png)

Doppelklicke dann auf **Processors** oder wähle es aus und klicke auf **Edit**:

![Doppelklicke dann auf Processors oder wähle es aus und klicke auf Edit](/img/135711657-3cdc2600-2368-440c-af75-00313c8c8997.png)

### error decoding 'Volumes[0]': invalid spec: :/data: empty section between colons / „The "scanDirectory" variable is not set. Defaulting to a blank string.“ {#error-decoding-volumes0-invalid-spec-data-empty-section-between-colons--the-scandirectory-variable-is-not-set-defaulting-to-a-blank-string}

Dieser Fehler bedeutet meist, dass du vergessen hast, die Datei librephotos.env in .env umzubenennen.

### Warum ist das Scan-Verzeichnis nicht schreibgeschützt eingebunden? {#why-is-the-scan-directory-not-mounted-read-only}

Du kannst das Scan-Verzeichnis als schreibgeschützt festlegen. Dann stehen aber einige Funktionen nicht zur Verfügung. Betroffen sind:

- das Zurückschreiben von Metadaten in Mediendateien,
- das Hochladen von Bildern,
- das Löschen von Bildern.

Für Uploads und Löschungen ist das noch nicht sauber gelöst. Deshalb bekommst du dort wahrscheinlich nur unklare Fehlermeldungen. Schlägt das Schreiben von Metadaten fehl, behält LibrePhotos deine Bearbeitung und meldet den Fehler stattdessen: siehe [Schreibvorgänge, die fehlschlagen](exif-data.md#writes-that-fail).

### Können zwei Benutzer einen Fotoordner teilen? {#can-two-users-share-one-photo-folder}

Nein. Jedes Foto gehört genau einem Benutzer. LibrePhotos lehnt deshalb ein Scan-Verzeichnis ab, das sich mit dem eines anderen Benutzers überschneidet. Um Fotos im Haushalt zu teilen, behalte sie in einer Bibliothek und teile Alben oder Fotos von dort. Oder lass jede Person [ihre ganze Bibliothek](sharing.md#sharing-your-whole-library) schreibgeschützt mit den anderen teilen. [Fotos in der Familie teilen](sharing.md#sharing-photos-in-a-family) vergleicht die Einrichtungen.

### „could not resize shared memory segment ... No space left on device“ {#could-not-resize-shared-memory-segment--no-space-left-on-device}

Eine Seite schlägt ab und zu mit „Something went wrong on the server“ fehl, meist die Administration, die Statistiken oder die Listen der Dinge und Orte. Das Backend-Protokoll zeigt:

```
psycopg.errors.DiskFull: could not resize shared memory segment "/PostgreSQL.…" to … bytes: No space left on device
```

Deine Festplatte ist nicht voll. Postgres hält den gemeinsamen Speicher paralleler Abfragen in `/dev/shm`, und Docker gibt jedem Container dort nur 64 MB. Bei einer großen Bibliothek brauchen einige solche Abfragen gleichzeitig mehr, und die Abfrage, die zuletzt Speicher anfordert, schlägt fehl. Dieselbe Seite funktioniert meist kurz darauf wieder.

<Since version="1.5.0" /> Die mitgelieferten Compose-Dateien geben dem Dienst `db` `shm_size: 256mb`, und das Kubernetes-Manifest hängt ein speichergestütztes `emptyDir` unter `/dev/shm` ein. Beides sind Obergrenzen: Speicher wird nur für das belegt, was Postgres wirklich reserviert. Bei einer kleinen Bibliothek kostet das also nichts. Seit 1.5.0 brauchen die oben genannten Seiten außerdem gar nicht mehr so viel gemeinsamen Speicher.

<Since version="1.7.0" /> Ein Scan konnte einzelne Dateien mit derselben Meldung scheitern lassen („could not process file group ... could not resize shared memory segment“ in den Fehlern des Scan-Jobs). Der Grund war, dass die Suche nach dem Foto, zu dem eine Datei gehört, jedes Foto der Bibliothek mit jeder Datei verband. Jetzt wird jede Datei über ihren eigenen Index gesucht, und dafür braucht es keinen gemeinsamen Speicher. Dateien, die so fehlschlugen, werden beim nächsten Scan erneut gelesen.

Wenn du deine eigene Compose-Datei nutzt oder eine Version bis 1.4.0, füge die Einstellung dem Dienst `db` hinzu und erstelle ihn mit `docker compose up -d db` neu:

```yaml
services:
  db:
    shm_size: 256mb
```

Zur Prüfung: `docker exec db df -h /dev/shm` sollte 256M anzeigen.

### Videos werden nicht abgespielt, und es erscheint ein 404-Fehler {#videos-are-not-playing-and-showing-a-404-error}

#### Grund 1: {#reason-1}
Das Video liegt vielleicht in einem Format, das dein Browser nicht dekodieren kann, am häufigsten H.265 (HEVC) in Firefox oder in Chrome auf einem Gerät ohne Hardware-Dekodierung dafür. LibrePhotos wandelt ein solches Video während des Abspielens für deinen Browser um, ohne jede Einstellung (siehe [Videos, die dein Browser nicht abspielen kann](photo-viewer.md#videos-your-browser-cannot-play)). Bei Version 1.2.1 und älter aktiviere unter „Experimental Settings“ die Option „Always transcode videos“. Sie wandelt jedes Video um und braucht daher viel Prozessorleistung.

#### Grund 2: {#reason-2}
Der Fehler kann durch falsche Dateiberechtigungen entstehen. Du kannst ihn mit den folgenden Befehlen beheben, die die Berechtigungen anpassen:

```
find . -type d -exec chmod 755 {} +
find . -type f -exec chmod 644 {} +
```

Diese Befehle setzen die Berechtigungen für Ordner auf 755 und für Dateien auf 644. Damit sollten Berechtigungsprobleme, die den 404-Fehler verursachen, behoben sein.
