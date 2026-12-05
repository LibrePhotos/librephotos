---
title: "Neue Fotos von selbst"
description: "Neue Fotos in deinen Ordnern erscheinen von selbst. Wie das auf Netzlaufwerken und in Docker funktioniert, wie du es abschaltest und wie du nach Zeitplan oder per Skript scannst"
sidebar_position: 12
---

## Neue Fotos erscheinen von selbst {#by-themselves}

<Since version="1.8.0" /> Kopiere Fotos in deinen Fotoordner. Nach etwa einer halben Minute beginnt LibrePhotos, sie zu lesen. Du musst nichts anklicken. Das funktioniert auch bei:

- neuen Ordnern mit allem, was darin liegt,
- Fotos, die du verschiebst oder umbenennst. Sie behalten ihre Alben, Personen und Bewertungen,
- Fotos, die du in einem anderen Programm änderst,
- einer RAW-Datei, einer Begleitdatei (`.xmp`) oder dem Video eines Live Photos, das später kommt als sein Bild.

LibrePhotos wartet, bis eine Kopie fertig ist. Tausende Fotos von einer Kamerakarte werden so zu wenigen Scans und nicht zu Tausenden. Ein Scan, der schon läuft, wird nie gestört. LibrePhotos merkt sich, was neu ist, und macht danach weiter.

<Since version="1.8.0" /> Die Zeile **Bibliothek scannen** auf der Seite **Bibliothek** zeigt an, dass neue und geänderte Fotos von selbst erscheinen. Sie zeigt auch, ob ein Ordner auf einem Netzlaufwerk liegt und ob LibrePhotos nur einmal pro Stunde nachsieht (siehe [unten](#too-few-folders)). Außerdem zeigt sie, wann es zuletzt von selbst in deine Ordner geschaut hat. Die Schaltfläche heißt dann **Jetzt nach neuen Fotos suchen**. Sie startet denselben Scan wie **Scannen**, falls du nicht warten willst. Die leere Zeitleiste und die leeren Seiten **Fotos**, **Videos**, **Screenshots**, **Dokumente** und **Kürzlich hinzugefügt** sagen, dass alles, was du in deinen Fotoordner kopierst, dort von selbst erscheint. Sie sagen auch, wie lange es dauern kann, wenn deine Ordner nur ab und zu angesehen werden. Ein Benutzer, der kein Administrator ist und hochladen darf, bekommt die Meldung, dass seine Uploads dort erscheinen. Eine Seite, die du offen hast, zeigt neue Fotos, ohne dass du neu laden musst.

**Während LibrePhotos geschlossen war**, kann es nichts bemerken. Deshalb vergleicht es deine Ordner nach jedem Start einmal mit deiner Bibliothek, wenn dein Computer nicht beschäftigt ist. Während es läuft, passiert das einmal am Tag. Dafür liest es nur Namen, Größen und Datumsangaben, nicht deine Fotos.

**Wenn du Fotos in einem Ordner löschst**, markiert LibrePhotos sie kurz danach als [fehlend](./missing-photos.md). Von selbst wird nichts aus deiner Bibliothek entfernt. Die Fotos bleiben mit ihren Alben und Personen, bis du sie entfernst. Ein Foto, das du in einen anderen Ordner deiner Bibliothek verschoben hast, findet LibrePhotos an seinem neuen Platz. Es gilt dann nicht als fehlend. Das gilt auch, solange es bis zu 2 Minuten lang noch kopiert wird. Dauert das Kopieren länger, kann es bis zum Ende als fehlend erscheinen. Solange eine Festplatte abgezogen ist oder eine andere Festplatte an ihrer Stelle steckt, wird nichts auf ihr als fehlend markiert. Sieht fast alles deiner Fotos auf einmal gelöscht aus, wird ebenfalls nichts markiert. **Jetzt nach neuen Fotos suchen** sagt dann, warum.

**Fotos, die nur in der Cloud liegen** (OneDrive, iCloud Drive, Dropbox), bleiben dort. LibrePhotos lädt sie nicht von selbst herunter. Sie erscheinen, sobald sie auf deinem Computer sind, etwa nach „Immer auf diesem Gerät behalten“. Die Schaltfläche **Jetzt nach neuen Fotos suchen** liest sie dagegen und lädt sie daher herunter.

### Wie schnell das geht {#by-themselves-places}

| Wo deine Fotos liegen | Was LibrePhotos macht |
| --- | --- |
| Eine Festplatte in deinem Computer oder ein USB-Laufwerk | Bemerkt sie sofort |
| Ein Netzlaufwerk (NAS, SMB, NFS) | Sieht alle 6 Stunden nach und nach einem Start |
| Docker auf einem Linux-Computer, Fotos auf einer eigenen Festplatte | Bemerkt sie sofort |
| Docker Desktop unter Windows oder auf einem Mac und einige andere besondere Einbindungen | Bemerkt sie sofort, wenn das System Bescheid gibt, und sieht außerdem jede Stunde nach |
| Eine Bibliothek mit verknüpften Ordnern (symbolische Links) | Bemerkt die Ordner, die nicht verknüpft sind, sofort, und sieht jede Stunde in alle |

Ein Netzlaufwerk meldet LibrePhotos keine Änderungen, die ein anderer Computer macht. Deshalb sieht LibrePhotos von selbst nach und lässt das Laufwerk dazwischen in Ruhe, damit es schlafen kann. Sind dir 6 Stunden zu lang? Klicke auf **Jetzt nach neuen Fotos suchen** oder lege einen [Zeitplan](#scan-on-a-schedule) fest.

Ein USB-Laufwerk kann jederzeit abgezogen werden. LibrePhotos gibt es frei, wenn Windows das verlangt. Schließt du es wieder an, sucht LibrePhotos dort nach neuen Fotos.

### Ein- oder ausschalten {#switch-it-on-or-off}

Ein Administrator findet den Schalter **Neue Fotos erscheinen von selbst** (**New photos appear by themselves**) unter **Kontomenü > Administration > Seiteneinstellungen**. Der Schalter gilt für alle Benutzer.

- Er ist im Programm für Windows und Mac eingeschaltet, auch nach einem Update.
- Er ist bei einer neuen Docker-Installation eingeschaltet.
- Er ist bei einer Docker-Installation ausgeschaltet, die du auf 1.8.0 aktualisierst. Schalte ihn ein, wann du möchtest.

### „Neue Fotos erscheinen nur einmal pro Stunde“ {#too-few-folders}

Diese Meldung steht unter dem Schalter, wenn ein Linux-System zu wenige beobachtete Ordner erlaubt. LibrePhotos braucht für jeden Ordner eine Beobachtung, auch für einen neuen Ordner, der lange nach dem Start entsteht, etwa einen, den ein Kameraimport anlegt. Bis dahin sieht es nur jede Stunde in deine Ordner. Auch Ordner, die du nie öffnest, zählen mit. Auf einem Synology-NAS hat jeder Fotoordner einen Ordner `@eaDir`, mit einem weiteren Ordner für jedes Foto. Deshalb braucht es vielleicht mehr Beobachtungen als du Fotos hast. Erhöhe das Limit auf dem Computer, auf dem LibrePhotos läuft (bei Docker auf dem Host, nicht im Container):

```bash
echo fs.inotify.max_user_watches=524288 | sudo tee /etc/sysctl.d/90-inotify.conf
sudo sysctl --system
```

LibrePhotos versucht es alle 5 Minuten erneut. Nach dem Erhöhen des Limits erscheinen neue Fotos deshalb nach wenigen Minuten von selbst.

## Nach Zeitplan scannen {#scan-on-a-schedule}

<Since version="1.4.0" />

Du brauchst das nur, wenn Fotos [nicht von selbst](#by-themselves) schnell genug erscheinen, zum Beispiel auf einem Netzlaufwerk. Der Zeitplan funktioniert, egal ob dieser Schalter an oder aus ist.

Öffne **Kontomenü > Administration > Seiteneinstellungen** und wähle unter **Bibliotheken automatisch scannen** einen Zeitplan:

- **Aus** (der Standard): Es wird nichts gescannt, außer ein Benutzer klickt auf der Seite Bibliothek auf **Scannen**.
- **Stündlich**: zu Beginn jeder Stunde.
- **Täglich**, zu der Uhrzeit, die du eingibst.
- **Benutzerdefiniert**: an den Tagen, die du wählst, zu der Uhrzeit, die du eingibst. Ist kein Tag gewählt, wird nichts gespeichert, und der bisherige Zeitplan bleibt.

Die Einstellung wird gespeichert, sobald du sie änderst, wie die anderen Seiteneinstellungen. Ein Neustart ist nicht nötig.

### Was ein Lauf macht {#what-a-run-does}

Jeder Lauf startet für jeden Benutzer mit einem Fotoordner denselben Scan, den die Schaltfläche **Scannen** auf der Seite Bibliothek startet. Das ist ein schrittweiser Scan seines Fotoordners, danach folgen die üblichen Gesichter-, Dinge- und Orts-Schritte. Ist die [Nextcloud-Integration](./library.md#nextcloud-integration) eingeschaltet, wird der Nextcloud-Ordner eines Benutzers ebenfalls gescannt, direkt nach seinem Fotoordner. Die Scans erscheinen in der Jobliste wie jeder andere Job **Fotos scannen**. Gestartet hat sie der Benutzer, dessen Bibliothek gescannt wird.

Ein Lauf stapelt nie einen Scan auf einen anderen. Ein Benutzer, dessen Scan noch wartet oder läuft, vom vorherigen Lauf oder von einem Klick auf **Scannen**, wird diesmal übersprungen. Der nächste Lauf nimmt ihn auf. So wird ein langer erster Scan einer großen Bibliothek nicht jede Stunde neu gestartet.

Ein Benutzer, dessen Fotoordner nicht existiert oder dessen Nextcloud-Adresse nicht erlaubt ist, gilt für diesen Lauf als fehlgeschlagen. Für ihn wird kein Job gestartet.

### Zeiten und Zeitzonen {#times-and-time-zones}

Die Uhrzeit, die du eingibst, gilt in der Zeitzone des Servers. Die Zeile nennt sie. Die Docker-Images laufen mit UTC. **Täglich** um `03:00` heißt also 03:00 UTC. Das ist im Sommer 05:00 in Berlin und 23:00 am Abend davor in New York. Die Statuszeile zeigt den nächsten Lauf in deiner eigenen Zeitzone. So kannst du prüfen, was du eingestellt hast.

Ein **benutzerdefinierter** Lauf, der in einer vollen Warteschlange nach Mitternacht warten musste, zählt weiterhin als Lauf für den Tag, an dem er fällig war.

### Die Statuszeile {#the-status-line}

Unter der Einstellung sagt eine Zeile, was der letzte Lauf gemacht hat und wann der nächste kommt. Zum Beispiel:

- _Last run Oct 14, 2026, 3:00 AM: 3 libraries scanned. Next run Oct 15, 2026, 3:00 AM._ (Letzter Lauf: 14. Okt. 2026, 3:00: 3 Bibliotheken gescannt. Nächster Lauf: 15. Okt. 2026, 3:00.)
- _Still scanning: anna._ (Noch am Scannen: anna.) Die Scans dieses Laufs warten noch oder laufen.
- _Skipped bob: a scan was still running._ (Bob übersprungen: Ein Scan lief noch.)
- _Could not scan carla; see Worker logs._ (Carla konnte nicht gescannt werden, siehe Worker-Protokolle.) Ihre Bibliothek konnte nicht gescannt werden, oder ihr Scan ist fehlgeschlagen. Der Job in **Worker-Protokolle** sagt, warum. Etwa, dass der Fotoordner nicht eingebunden zu sein scheint (siehe [Fehlende Fotos](./missing-photos.md#when-a-scan-asks-is-the-library-mounted)).

### Warum ein Scan jede Stunde günstig ist {#why-a-scan-every-hour-is-cheap}

Ein schrittweiser Scan liest nur Dateien, die neu sind oder sich seit dem letzten Lesen geändert haben. Eine Datei, in die LibrePhotos selbst Metadaten geschrieben hat, gilt nicht als geändert (siehe [Wie ein erneuter Scan deine Bearbeitungen behandelt](./exif-data.md#how-a-rescan-treats-your-edits)). Bei einer Bibliothek, in der sich nichts geändert hat, geht ein Lauf durch die Ordner, vergleicht bei jeder Datei das Änderungsdatum mit dem gespeicherten und ist fertig.

Der nächste Scan vergleicht sich nur mit einem Scan, der die ganze Bibliothek durchlaufen hat. Ein Scan, der abgebrochen wurde, fehlschlug oder nur einige Dateien erfasste (ein Upload, ein einzelner Ordner), zählt dafür nicht. Deshalb nimmt auch der nächste geplante Scan auf, was der andere nie erreicht hat.

Ein Scan, der keinen Fortschritt mehr macht, etwa weil ein Worker abgestürzt ist, wird nach einiger Zeit als fehlgeschlagen markiert ([`STUCK_JOB_HOURS`](../installation/environment-variables.md#stuck-jobs), standardmäßig 24 Stunden). Dann gilt er nicht mehr als laufend. Der Zeitplan nimmt diese Bibliothek dann wieder auf. Ein langer Scan, der noch Fortschritte macht, bleibt unangetastet.

## LibrePhotos über neue Dateien informieren {#tell-librephotos-about-new-files}

<Since version="1.4.0" />

Auf den meisten Computern erscheinen neue Dateien [von selbst](#by-themselves). Dafür brauchst du nichts davon. Wenn etwas außerhalb von LibrePhotos schon weiß, welche Dateien neu sind, etwa ein Synchronisationsprogramm, ein Skript für Kameraupload oder ein Ordnerbeobachter, kann es sie stattdessen melden. Sie erscheinen dann binnen Sekunden nach dem Aufruf:

```bash
curl -u myuser:mypassword -H 'Content-Type: application/json' \
  -d '{"paths": ["/data/2026/10/IMG_2041.jpg", "/data/2026/10/IMG_2041.CR3"]}' \
  "http://localhost:3000/api/scan-files/"
```

`POST /api/scan-files/` nimmt bis zu 1.000 Pfade entgegen, **so wie LibrePhotos sie sieht**. Im Container ist das der Scan-Ordner deines Benutzers, etwa `/data/...`, nicht der Ordner auf dem Host. Die Anmeldung läuft wie bei jedem anderen Endpunkt mit deinem Benutzerpasswort über Basic-Auth oder mit einem JWT-Zugriffstoken (siehe [API-Authentifizierung](./api-authentication.md)). Ein Skript, das tagelang läuft, ist mit Basic-Auth einfacher, weil ein Zugriffstoken nach 5 Minuten abläuft. Nutze HTTPS oder rufe es von demselben Rechner aus auf.

Der Aufruf startet einen Job **Fotos scannen** für diese Dateien und antwortet sofort:

```json
{"status": true, "job_id": "…", "job_ids": ["…"], "file_count": 2, "removed_count": 0, "ignored_paths": []}
```

- Eine Datei wird gelesen, wenn sie neu oder geändert ist, wie bei einem **Scannen**. Ihre Dinge, Orte und Gesichter folgen danach, wie nach jedem Scan.
- <Since version="1.5.0" /> Ein Pfad kann auch ein Ordner sein. Seine Dateien und die seiner Unterordner werden gescannt. So wird ein Ordner, der in einem Stück in die Bibliothek kopiert oder verschoben wurde, mit einem einzigen Pfad aufgenommen. Versteckte Ordner und Ordner, die einem Muster zum Überspringen in den Seiteneinstellungen entsprechen, bleiben außen vor, wie bei einem **Scannen**. Ein Ordner zählt in `file_count` als ein Pfad. Ein Unterordner, der nicht gelesen werden kann, steht in den Fehlern des Jobs und hält den Scan nicht auf.
- Gescannt werden nur vorhandene Dateien und Ordner innerhalb deines Fotoordners oder Upload-Ordners. Pfade, die nicht existieren, und alles außerhalb deiner Bibliothek stehen in `ignored_paths`. Bleibt in keiner der beiden Listen ein Pfad übrig, ist die Antwort ein 400 mit dem Code `no_files_to_scan`.
- Läuft gerade ein Scan von dir, lautet die Antwort 409 (`job_already_running`) mit der `job_id` dieses Jobs. Dann wird nichts eingereiht und nichts verändert. Sende die Pfade später erneut. Der nächste geplante Scan nimmt die Dateien ebenfalls auf.
- Ein solcher Scan zählt nie als Scan der ganzen Bibliothek, mit dem der nächste **Scannen** vergleicht. So kann er nicht dazu führen, dass ein späterer Scan eine Datei übersieht.

### LibrePhotos über gelöschte Dateien informieren {#tell-librephotos-about-deleted-files}

<Since version="1.5.0" />

Dateien, die gelöscht oder aus der Bibliothek verschoben wurden, kommen in eine zweite Liste, `removed_paths` (ebenfalls bis zu 1.000). Ihre Fotos werden sofort als fehlend markiert, so wie es der nächste Scan der ganzen Bibliothek täte (siehe [Fehlende Fotos](./missing-photos.md)). Bis dahin würde eine kaputte Datei angezeigt. Ein Aufruf darf auch nur entfernte Pfade nennen. Dann startet er keinen Scan, und `job_id` ist `null`.

```bash
curl -u myuser:mypassword -H 'Content-Type: application/json' \
  -d '{"paths": ["/data/2026/sorted/IMG_2041.jpg"], "removed_paths": ["/data/2026/10/IMG_2041.jpg"]}' \
  "http://localhost:3000/api/scan-files/"
```

- Ein entfernter Pfad muss innerhalb deiner Bibliothek liegen und darf nicht mehr existieren. Er nennt die Datei eines deiner Fotos an diesem Pfad. Gibt es dort keine, gilt jede Datei deiner Fotos darunter. Ein Ordner, der gelöscht oder weggeschoben wurde, ist also ein einziger Pfad. `removed_count` in der Antwort sagt, wie viele Dateien als fehlend markiert wurden. Pfade, die noch existieren, außerhalb deiner Bibliothek liegen oder zu keiner deiner Dateien gehören, stehen in `ignored_paths`.
- Eine Datei, deren exakte Kopie noch in deiner Bibliothek ist, wird nicht als fehlend markiert. Die Kopie übernimmt sie, wie bei einem Scan.
- Eine Datei, die innerhalb der Bibliothek verschoben wurde, steht mit ihrem alten Pfad in `removed_paths` und mit ihrem neuen in `paths`, wie oben. Das Foto behält seine Alben, Gesichter und Bearbeitungen. Der Scan findet dieselbe Datei an ihrem neuen Platz und gibt sie dem Foto zurück.
- Es gelten die Prüfungen der Fehlende-Dateien-Prüfung des Scans. Sieht dein Fotoordner so aus, als wäre er nicht eingebunden, oder würden mehr Fotos alle ihre Dateien verlieren, als die Grenze für fehlende Fotos in den Seiteneinstellungen erlaubt, ist die Antwort ein 409 mit dem Code `library_unavailable`. Die Meldung sagt, warum, und es wird nichts verändert. Sende die Pfade erneut, wenn die Bibliothek wieder da ist. <Since version="1.8.0" /> Das gilt auch für eine entfernte Datei, die nicht gelesen werden kann, oder für eine Datei auf einer Festplatte oder Freigabe in deiner Bibliothek, die nicht eingebunden zu sein scheint (siehe [Wenn eine Freigabe in der Bibliothek wegfällt](./missing-photos.md#when-a-share-in-your-library-drops)).
- `paths` und `removed_paths` sind absichtlich getrennte Listen. Ein Tippfehler in `paths` wird ignoriert. Er wird nie als „diese Datei ist weg“ gelesen.

### Ein Ordnerbeobachter {#a-folder-watcher}

Dieses Skript beobachtet die Bibliothek auf dem Host mit `inotifywait` (Paket `inotify-tools`, dazu `curl` und `jq`). Es sammelt die Änderungen und sendet sie, sobald 30 Sekunden lang nichts mehr geändert wurde. So wird eine Welle von Uploads zu einem einzigen Aufruf. Neue und geänderte Dateien und Ordner landen in `paths`. Gelöschte und weggeschobene Dateien landen in `removed_paths`. Ein Stapel bleibt erhalten, wenn die Antwort 409 ist. Er wird dann mit dem nächsten Stapel erneut gesendet.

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

Damit eine ruhige Bibliothek nicht alle 30 Sekunden aufgerufen wird, sendet das Skript nur, wenn es etwas zu melden hat.

#### Als Dienst laufen lassen {#run-it-as-a-service}

Speichere das Skript als `/usr/local/bin/librephotos-watcher` und mach es ausführbar (`chmod +x`). Lege deine Zugangsdaten in `/etc/librephotos-watcher.env`. Nur root darf sie lesen (`chmod 600`):

```
LP_USER=myuser
LP_PASSWORD=mypassword
```

Dann lässt du systemd das Skript beim Start des Computers starten und wieder neu starten, wann immer es stoppt. Dazu dient `/etc/systemd/system/librephotos-watcher.service`:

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

Starte es mit `sudo systemctl enable --now librephotos-watcher`. Was es meldet, liest du mit `journalctl -u librephotos-watcher`.

#### Grenzen {#limits}

<Since version="1.5.0" />

Ein Ordnerbeobachter erfährt nur von den Änderungen, die sein eigener Rechner sieht. Lass deshalb auch den [Zeitplan](#scan-on-a-schedule) eingeschaltet, zum Beispiel auf **Täglich**. So fängt er auf, was der Beobachter übersieht.

- **Netzfreigaben.** inotify meldet nur Änderungen, die über den Kernel des Rechners laufen, auf dem es läuft. Starte den Beobachter auf dem Rechner, der die Dateien schreibt, etwa dem NAS oder Dateiserver, und nicht auf einem Rechner, der die Freigabe nur einbindet. Bei einer NFS- oder SMB-Einbindung erzeugen Dateien, die ein anderer Rechner hinzufügt, ändert oder löscht, überhaupt keine Ereignisse. Verlass dich dort auf den Zeitplan.
- **Große Bibliotheken.** `inotifywait -r` setzt eine Beobachtung pro Ordner. Der Kernel begrenzt, wie viele Beobachtungen ein Benutzer setzen darf (`fs.inotify.max_user_watches`, auf älteren Kerneln nur 8.192). Erhöhe das Limit bei einer großen Bibliothek:

  ```bash
  echo fs.inotify.max_user_watches=524288 | sudo tee /etc/sysctl.d/90-inotify.conf
  sudo sysctl --system
  ```

  Ist das Limit zu niedrig, meldet `inotifywait` beim Start `upper limit on inotify watches reached` (im Journal des Dienstes). Die Ordner über dem Limit werden dann nicht beobachtet. Das Einrichten der Beobachtungen einer großen Bibliothek dauert außerdem eine Weile. Änderungen in dieser Zeit werden nicht gemeldet.
- **Container.** Starte den Beobachter auf dem Host und nicht in einem Container, in den die Bibliothek eingebunden ist. Mit Docker Desktop auf macOS oder Windows und bei einer Bibliothek auf einem Windows-Laufwerk unter WSL (`/mnt/c/...`) erzeugen Änderungen auf dem Host im Container oft keine Ereignisse.
- **Ausfallzeiten.** Solange der Beobachter nicht läuft, etwa während eines Neustarts, wird nichts gemeldet.

## Mit einem Cron-Job auf dem Host {#with-a-cron-job-on-the-host}

Du kannst einen Scan auch vom Host aus starten, zum Beispiel wenn du für jeden Benutzer einen anderen Zeitplan willst oder deine Jobs schon mit Cron verwaltest:

```
sudo docker exec --user root backend python3 manage.py scan
```

`backend` ist der Standard-Containername aus `container_name:` in `docker-compose.yml`. Setze deinen eigenen Namen ein, wenn du ihn geändert hast (siehe [Containernamen ändern](../installation/environment-variables.md#changing-the-container-names)).

Auch der einfache Befehl `scan` arbeitet schrittweise. Mit `scan -f` wird jede Datei vollständig neu verarbeitet, mit `scan -s /path/a.jpg /path/b.jpg` werden bestimmte Dateien gescannt. <Since version="1.5.0" /> `scan -s` nimmt auch Ordner entgegen und scannt die Dateien darin. Die vollständige Liste findest du unter [Verwaltungsbefehle](./library.md#management-commands).

:::note Nextcloud-Benutzer
`manage.py scan` scannt nur den lokalen Fotoordner. Um eine angeschlossene [Nextcloud-Bibliothek](./library.md#nextcloud-integration) von der Kommandozeile zu scannen, führe `manage.py scan -n` aus und lass es separat per Cron laufen.
:::

Ein Cron-Eintrag, der diesen Befehl regelmäßig aufruft:

```
# Every day at 3 AM
0 3 * * * sudo docker exec --user root backend python3 manage.py scan >/dev/null 2>&1
```

Anders als der Zeitplan in den Seiteneinstellungen scannt der Befehl alle Bibliotheken nacheinander, während du wartest. Er prüft nicht, ob schon ein Scan läuft. Deshalb sollte das Intervall länger sein als ein Scan dauert. Nutze das eine oder das andere, nicht beides.
