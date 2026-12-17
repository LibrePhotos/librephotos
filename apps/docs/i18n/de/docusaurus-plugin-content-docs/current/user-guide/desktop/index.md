---
title: "Desktop-App"
description: "Die LibrePhotos Desktop-App (Vorschau): ein schneller Bildbetrachter für Windows, macOS und Linux, eine Bibliothek aus deinen eigenen Ordnern, lokale Suche und Sicherung auf deinem LibrePhotos-Server."
sidebar_position: 26
---

:::note Vorschau
<Since version="1.7.0" /> Die Desktop-App ist eine Vorschau. Was sie kann und wie sie aussieht, kann sich noch ändern. Den Windows-Installer und das macOS-Disk-Image gibt es mit jeder LibrePhotos-Version ab 1.7.0, <Since version="1.9.0" /> die Linux-Pakete ab 1.9.0.
:::

Die **LibrePhotos Desktop-App** (ihr Fenster heißt *LibrePhotos Viewer*) besteht aus zwei Teilen:

- einem **Bildbetrachter**. Er öffnet JPEG-, HEIC-, AVIF-, JPEG-XL-, PNG-, WebP-, TIFF- und Kamera-RAW-Dateien sofort, wenn du sie im Explorer, im Finder oder im Dateimanager von Linux doppelt anklickst. Du kannst die Bilder bewerten, beschriften und mit Schlagwörtern versehen.
- einer **Bibliothek** aus den Ordnern, die du auswählst. Sie hat eine Suche und kann die Ordner auf deinem LibrePhotos-Server sichern.

Einen Überblick mit Bildschirmfotos und die Downloads findest du auf der [Seite zu LibrePhotos Viewer](/viewer).

Die App funktioniert ohne Server. Dann sucht sie nach Dateiname, Ordner, Datum, Kamera, Bildbeschreibung und Schlagwort, und mit eingeschalteter [intelligenter Suche](./library.md#smart-search) auch nach dem, was auf einem Bild zu sehen ist, etwa einem Hund oder einem Strand. Eine Person findest du nur mit einem LibrePhotos-Server (siehe [Suchen](./library.md#searching)). Die App spricht Deutsch, Englisch und Französisch, siehe [Sprache](./settings.md#language).

Alles, was du mit deinen eigenen Bildern machst, bleibt auf deinem Computer und in den eigenen Dateien der Bilder. So sehen es auch andere Foto-Apps (und der LibrePhotos-Server, wenn er dieselben Ordner scannt). Wenn du einen Server verbindest, zeigt die App auch, was der Server über ein Bild weiß, zum Beispiel die Personen darauf und seine Alben.

| Seite | Worum es geht |
| --- | --- |
| [Bilder ansehen](./viewer.md) | Bilder öffnen, durch einen Ordner blättern, zoomen, drehen, löschen, Diashow, der Infobereich, Tastenkürzel |
| [Fotos bearbeiten](./photo-editor.md) | Fotos zuschneiden und anpassen, ohne die Datei zu ändern, eine bearbeitete Kopie exportieren |
| [Details eines Bilds bearbeiten](./editing.md) | Favoriten, Sternebewertung, Bildbeschreibungen, Schlagwörter und Aufnahmedatum, und wo diese Änderungen gespeichert werden |
| [Bibliothek und Suche](./library.md) | Ordner hinzufügen, die Zeitleiste, deine Bilder durchsuchen |
| [Einen Server verbinden und sichern](./server.md) | Anmelden, Ordner sichern, ein einzelnes Bild hochladen, was der Server im Betrachter ergänzt |
| [Einstellungen](./settings.md) | Wo Änderungen gespeichert werden, Karten, Änderungen, die auf den Server warten |
| [Datenschutzerklärung](./privacy.md) | Was die App speichert, was sie sendet und an wen |

## Installieren {#installing-it}

<Since version="1.7.0" />

Unter Windows ist es am einfachsten, [LibrePhotos Viewer aus dem Microsoft Store](https://apps.microsoft.com/detail/9PPB50KW4X52) zu holen. Windows installiert und aktualisiert die App, und du brauchst dafür keine Administratorrechte (siehe [Die Microsoft-Store-Version](#the-microsoft-store-build)). So nutzt du stattdessen den Installer von GitHub:

1. Lade [**librephotos-desktop-windows-x64-setup.exe**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-windows-x64-setup.exe) aus der neuesten Version herunter (64-Bit-Windows 10 oder 11). Dieselbe Datei gibt es dort auch als `librephotos-desktop-<version>-windows-x64-setup.exe`, neben `SHA256SUMS-desktop`, mit dem du den Download prüfen kannst: In PowerShell muss `Get-FileHash .\librephotos-desktop-windows-x64-setup.exe` die dafür angegebene SHA-256-Prüfsumme ausgeben.
2. Starte die Datei. Windows zeigt vielleicht **Der Computer wurde durch Windows geschützt**, weil der Installer noch nicht signiert ist. Klicke auf **Weitere Informationen** und dann auf **Trotzdem ausführen**.
3. Wähle, für wen die App sein soll. **Install just for me** (nur für mich installieren) braucht keine Administratorrechte und installiert in `%LOCALAPPDATA%\Programs\LibrePhotos Viewer`. **Install for anyone using this computer** (für alle installieren, die diesen Computer benutzen) verlangt einen Administrator und installiert in `C:\Program Files\LibrePhotos Viewer`. In beiden Fällen kommt **LibrePhotos Viewer** ins Startmenü.

<Since version="1.8.0" /> Das Symbol des Viewers hat schwarze Linien auf Weiß. LibrePhotos selbst, das Programm, das deine Fotos im Browser zeigt, hat weiße Linien auf Schwarz. Bis 1.7.0 hatten beide dasselbe Symbol.

Wird die App ohne Bild gestartet, öffnet sie die Bibliothek. Wird sie mit einer Datei gestartet (oder mit einem Bild, das du doppelt anklickst, sobald die App dein Standard-Betrachter ist), öffnet sie dieses Bild.

Der Installer ändert nie, welche App deine Bilder öffnet. Das bestimmst du. So machst du LibrePhotos Viewer zum Betrachter, mit dem Windows Bilder öffnet:

- **Für alle auf diesem Computer installiert:** Klicke auf der letzten Seite des Installers auf **Choose LibrePhotos Viewer as your photo viewer** (LibrePhotos Viewer als Fotoanzeige wählen). Oder wähle später im Menü **⋮** des Betrachters **Set as default photo viewer** (als Standard-Fotoanzeige festlegen). Beides öffnet die Windows-Einstellungen **Standard-Apps** auf der Seite der App. Dort steht jedes Bild- und RAW-Format, das die App lesen kann, mit der App, die es zurzeit öffnet. Klicke auf ein Format und wähle **LibrePhotos Viewer**. Windows fragt einmal pro Format.
- **Nur für dich installiert:** Windows zeigt die Seite der App unter **Standard-Apps** vielleicht erst, wenn du dich ab- und wieder anmeldest. Bis dahin klickst du mit der rechten Maustaste auf ein Bild, wählst **Öffnen mit** → **Andere App auswählen** → **Eine App auf dem PC auswählen**, markierst `%LOCALAPPDATA%\Programs\LibrePhotos Viewer\librephotos-viewer.exe` und klickst auf **Immer**, einmal pro Format.

Zum Aktualisieren startest du den Installer der neueren Version. Deine Bibliothek, deine Einstellungen und deine Änderungen bleiben erhalten. Zum Entfernen der App nutzt du **Einstellungen** → **Apps** → **Installierte Apps** → **LibrePhotos Viewer** → **Deinstallieren**. Setze einen Haken bei **Delete the application data** (Anwendungsdaten löschen), um auch Bibliothek, Zwischenspeicher und Einstellungen zu entfernen (siehe unten). Deine Bilder und ihre Sidecar-Dateien werden nie entfernt.

Für die anderen Systeme siehe [Auf einem Mac](#on-a-mac) und [Unter Linux](#on-linux). Wie du die App selbst baust, steht unter [Entwicklung: Desktop-App](../../development/desktop.md).

### Die Microsoft-Store-Version {#the-microsoft-store-build}

<Since version="1.7.0" /> Hole sie dir im [Microsoft Store](https://apps.microsoft.com/detail/9PPB50KW4X52) oder suche in der Store-App nach **LibrePhotos Viewer**. Die Store-Version ist dieselbe App. Windows installiert, aktualisiert und entfernt sie, und du brauchst keine Administratorrechte.

- **Zum Standard-Betrachter machen:** Auch die Store-Version ändert nie, welche App deine Bilder öffnet. Wähle im Menü **⋮** des Betrachters **Set as default photo viewer** oder gehe zu **Einstellungen** → **Apps** → **Standard-Apps** → **LibrePhotos Viewer** und wähle sie für die Formate, die du möchtest. Sie steht auch unter **Öffnen mit**.
- **Vom Installer wechseln:** Lass die Installer-Version installiert, bis du die Store-Version einmal gestartet hast. Beim ersten Start kopiert die Store-Version deine Bibliothek, deinen Suchindex und deine Einstellungen aus der Installer-Version (einmal; die Zwischenspeicher werden neu aufgebaut), und du bleibst an deinem Server angemeldet. Danach deinstallierst du die Installer-Version. Lass **Delete the application data** ohne Haken, um ihre Kopie der Bibliothek zu behalten. Setze den Haken, um diese Kopie zu entfernen. Ab dann sind die beiden Kopien getrennt.
- **Beide installiert:** Das geht, aber **Öffnen mit** zeigt LibrePhotos Viewer dann zweimal, und nur eine der beiden läuft jeweils. Ein Bild, das du mit der anderen öffnest, erscheint in der, die schon läuft.
- **Entfernen** unter **Einstellungen** → **Apps** → **Installierte Apps** löscht auch die Bibliothek, die Zwischenspeicher und die Einstellungen der Store-Version. Deine Bilder und ihre Sidecar-Dateien bleiben.

### Auf einem Mac {#on-a-mac}

<Since version="1.7.0" />

1. Lade [**librephotos-desktop-macos-universal.dmg**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-macos-universal.dmg) aus der neuesten Version herunter (macOS 12 oder neuer, Apple Silicon und Intel). Dieselbe Datei gibt es dort auch als `librephotos-desktop-<version>-macos-universal.dmg`, neben `SHA256SUMS-desktop-macos`: Im Terminal muss `shasum -a 256 ~/Downloads/librephotos-desktop-macos-universal.dmg` die dafür angegebene SHA-256-Prüfsumme ausgeben.
2. Öffne die Datei und ziehe **LibrePhotos Viewer** auf **Programme**. Wirf danach das Disk-Image aus. <Since version="1.9.0" /> Das Fenster, das sich öffnet, zeigt die App, einen Pfeil und den Ordner „Programme“.
3. Starte LibrePhotos Viewer aus „Programme“ oder über das Launchpad. Die App ist mit der Apple-Developer-ID des Projekts signiert und von Apple notarisiert. macOS fragt deshalb nur beim ersten Mal, ob du eine App aus dem Internet öffnen möchtest. Klicke auf **Öffnen**.

Die Installation ändert nie, welche App deine Bilder öffnet. Um ein Bild mit dem Betrachter zu öffnen, klicke es im Finder mit der rechten Maustaste an und wähle **Öffnen mit** → **LibrePhotos Viewer**. Du kannst ein Bild auch auf das Dock-Symbol der App ziehen. Damit die App für ein Format zuständig wird, markiere ein Bild, wähle **Ablage** → **Informationen**, wähle unter **Öffnen mit** die Option **LibrePhotos Viewer** und klicke auf **Alle ändern …**. macOS fragt einmal pro Format. Ein Bild, das du öffnest, während die App läuft, erscheint im selben Fenster.

Wenn du zum ersten Mal ein Bild aus deinem Ordner „Schreibtisch“, „Dokumente“ oder „Downloads“ öffnest, oder von einer Speicherkarte oder einem Netzlaufwerk, fragt macOS, ob LibrePhotos Viewer darauf zugreifen darf. Erlaube es, sonst kann die App das Bild nicht zeigen.

Zum Aktualisieren installierst du das neuere Disk-Image genauso und ersetzt die App. Zum Entfernen ziehst du **LibrePhotos Viewer** aus „Programme“ in den Papierkorb. macOS behält die Daten der App. Um sie auch zu entfernen, lösche diese Ordner (im Finder: **Gehe zu** → **Gehe zum Ordner …**): `~/Library/Application Support/com.librephotos.viewer`, `~/Library/Caches/com.librephotos.viewer`, `~/Library/WebKit/com.librephotos.viewer`, `~/Library/HTTPStorages/com.librephotos.viewer`, `~/Library/Saved Application State/com.librephotos.viewer.savedState` und die Datei `~/Library/Preferences/com.librephotos.viewer.plist`. Deine Bilder und ihre Sidecar-Dateien liegen nie darin.

### Die Mac-App-Store-Version {#the-mac-app-store-build}

<Since version="1.7.0" /> Die App wird für den Mac App Store vorbereitet und steht dort noch nicht. Die App-Store-Version ist dieselbe App in der App Sandbox von Apple: Der App Store installiert und aktualisiert sie, und sie kann nur die Bilder und Ordner lesen, die du ihr gibst.

- **Ein Bild, das du im Finder öffnest,** erscheint zuerst allein, denn die Sandbox gibt der App nur diese eine Datei. Klicke auf **Show the whole folder** (den ganzen Ordner zeigen) und wähle den Ordner (er ist schon ausgewählt), um die anderen Bilder darin zu sehen. Die App merkt sich den Ordner danach. Bilder in deinem Ordner „Bilder“ zeigen ihren Ordner sofort.
- **Bibliotheksordner,** die du hinzufügst, merkt sich die App auf dieselbe Weise.
- <Since version="1.8.0" /> **Ein Ordner, den die App bei einem Start nicht öffnen kann**, zum Beispiel auf einem Laufwerk, das nicht angeschlossen ist, bleibt gemerkt und wird beim nächsten Start wieder geöffnet. Wenn du ein Laufwerk oder eine Netzfreigabe, die macOS unter `/Volumes` zeigt, getrennt lässt, vergisst die App ihre Ordner nicht. Jeder andere Ordner, der sich nicht öffnen lässt, auch einer auf einem Laufwerk, das an einer anderen Stelle eingebunden ist, wird nach mindestens 10 Starts und 30 Tagen vergessen. Du musst den Ordner dann nur noch einmal auswählen.
- **Ihre Daten sind getrennt** von denen der heruntergeladenen Version: Sie liegen in `~/Library/Containers/com.librephotos.viewer`, und die App startet mit einer leeren Bibliothek und ohne Anmeldung. Füge deine Ordner hinzu und melde dich noch einmal an. Deine Änderungen stehen in den Sidecar-Dateien der Bilder, deshalb sehen sie beide Versionen. Sind beide installiert, kann der Finder ein Bild mit jeder von ihnen öffnen. Behalte nur eine.
- **Entfernen:** Ziehe die App aus „Programme“ in den Papierkorb (oder halte sie im Launchpad gedrückt und klicke auf das Kreuz). Lösche `~/Library/Containers/com.librephotos.viewer`, um auch ihre Daten zu entfernen.

### Unter Linux {#on-linux}

<Since version="1.9.0" /> Die App läuft auf Computern mit 64-Bit-Prozessor von Intel oder AMD (x86_64). Wähle eine Datei aus der neuesten Version:

| Dein System | Datei |
| --- | --- |
| Ubuntu ab 22.04, Debian ab 12, Linux Mint ab 21 und Systeme, die darauf aufbauen | [**librephotos-desktop-linux-x64.deb**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-linux-x64.deb) |
| Fedora, openSUSE Tumbleweed | [**librephotos-desktop-linux-x64.rpm**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-linux-x64.rpm) |
| Jedes andere mit glibc ab 2.35, oder wenn du nichts installieren möchtest | [**librephotos-desktop-linux-x64.AppImage**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-linux-x64.AppImage) |

Dieselben Dateien gibt es dort auch als `librephotos-desktop-<version>-linux-x64.deb`, `.rpm` und `.AppImage`. Um einen Download zu prüfen, lege `SHA256SUMS-desktop-linux` aus derselben Version daneben und führe `sha256sum --check --ignore-missing SHA256SUMS-desktop-linux` aus.

**Installieren.** Öffne ein Terminal im Ordner des Downloads:

- Ubuntu, Debian, Mint: `sudo apt install ./librephotos-desktop-linux-x64.deb`
- Fedora: `sudo dnf install ./librephotos-desktop-linux-x64.rpm`
- openSUSE: `sudo zypper install --allow-unsigned-rpm ./librephotos-desktop-linux-x64.rpm`
- AppImage: Mache die Datei ausführbar (`chmod +x librephotos-desktop-linux-x64.AppImage`) und starte sie. Ins Menü deines Desktops bringt sie ein Werkzeug wie [Gear Lever](https://flathub.org/apps/it.mijorus.gearlever).

**LibrePhotos Viewer** steht dann im Menü deines Desktops, und dein Dateimanager bietet die App unter **Öffnen mit** an. `librephotos-viewer picture.jpg` öffnet ein Bild aus einem Terminal. Ein Bild, das du öffnest, während die App läuft, erscheint im selben Fenster.

**Zum Standard machen.** Die Installation ändert nie, welche App deine Bilder öffnet. Wähle im Menü **⋮** des Betrachters **Set as default photo viewer** (als Standard-Fotoanzeige festlegen), damit die App jedes Bild- und RAW-Format öffnet, das sie lesen kann. Für ein einzelnes Format wählst du sie im Dateimanager unter **Öffnen mit**. Das AppImage kann das nicht selbst. Nutze dafür deinen Dateimanager.

**HEIC und AVIF.** Die App öffnet sie mit der Bibliothek libheif. Ubuntu, Debian und Mint installieren sie zusammen mit der App, und das AppImage bringt sie mit. Fedora und openSUSE öffnen wegen Patenten zwar AVIF, aber kein HEIC, das Format von iPhone-Fotos. [Installiere dort die Codecs](#codecs) oder nimm das AppImage. Die App sagt dir, wenn ein Decoder fehlt.

**Videos** laufen mit den GStreamer-Plugins deines Systems. Ubuntu, Debian und Mint installieren sie zusammen mit der App. Fedora und openSUSE lassen Formate von Handyvideos wie HEVC weg, und das AppImage selbst spielt nur WebM ab. Für jedes andere Video nutzt die App das Programm [ffmpeg](https://ffmpeg.org) auf deinem Computer. Wenn es fehlt oder das Video nicht lesen kann, zeigt die App den Befehl, der das richtige für dein System installiert: Kopiere ihn, führe ihn in einem Terminal aus und geh zurück zur App. Dann läuft das Video; du musst nichts neu starten. Das geht auch mit den Videos auf deinem LibrePhotos-Server. Startet ein Video, das mit ffmpeg läuft, nicht innerhalb von 10 Sekunden, startet die App es noch einmal. Klappt auch das nicht, sagt sie, dass sie das Video nicht abspielen kann. Videos, die mit ffmpeg laufen, zeigt die App höchstens 1280 Pixel breit und mit höchstens 30 Bildern pro Sekunde, damit sie auch auf langsameren Computern flüssig laufen.

**Aktualisieren.** Installiere die neuere `.deb`- oder `.rpm`-Datei genauso. Deine Bibliothek, deine Einstellungen und deine Änderungen bleiben erhalten. Das AppImage weiß, wo es seine Updates findet: Gear Lever und [AppImageUpdate](https://github.com/AppImageCommunity/AppImageUpdate) laden nur herunter, was sich geändert hat.

**Entfernen.** `sudo apt remove librephotos-viewer`, `sudo dnf remove librephotos-viewer` oder `sudo zypper remove librephotos-viewer`; das AppImage löschst du einfach. Die Daten der App bleiben. Um sie auch zu entfernen, lösche die Ordner `~/.local/share/com.librephotos.viewer` und `~/.cache/com.librephotos.viewer`. Deine Bilder und ihre Sidecar-Dateien liegen nie darin.

**Bleibt das Fenster leer** oder flackert es, meist mit einer Grafikkarte von NVIDIA, starte die App mit `WEBKIT_DISABLE_DMABUF_RENDERER=1 librephotos-viewer`.

#### Codecs für Fedora und openSUSE {#codecs}

Das sind die Befehle, die die App bei Videos zeigt, und was HEIC-Fotos brauchen. Für HEIC startest du die App danach neu.

Bei Fedora schaltet der erste Befehl [RPM Fusion](https://rpmfusion.org/Configuration) ein. Das ffmpeg von Fedora selbst (`ffmpeg-free`) kann kein HEVC lesen, darum ersetzt der zweite es. Er bringt auch HEIC mit:

```bash
sudo dnf install https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm
sudo dnf install --allowerasing ffmpeg libheif-freeworld
```

Bei openSUSE holt `opi` sie aus dem Packman-Repository:

```bash
sudo zypper install opi
opi codecs
```

Für HEIC-Fotos installierst du danach noch ein Paket:

```bash
sudo zypper install libheif-ffmpeg
```

## Wo die App ihre Daten ablegt {#where-the-app-keeps-its-data}

| Was | Wo |
| --- | --- |
| Die Bibliothek, der Suchindex und die Einstellungen | `%LOCALAPPDATA%\com.librephotos.viewer\local.db`; für die [Microsoft-Store-Version](#the-microsoft-store-build) `%LOCALAPPDATA%\Packages\<LibrePhotos Viewer's package>\LocalCache\Local\com.librephotos.viewer\local.db` |
| Vorschaubilder und Zoom-Kacheln | `%LOCALAPPDATA%\com.librephotos.viewer\cache` und `tiles` |
| Deine Anmeldung am Server | die Serveradresse und der Benutzer in `settings.json` neben der Datenbank; das Anmelde-Token in der Windows-Anmeldeinformationsverwaltung, auf einem Mac im Schlüsselbund „Anmeldung“, unter Linux im Schlüsselbund deines Desktops (GNOME-Schlüsselbund, KWallet oder ein anderer Secret Service) |
| Bewertungen, Bildbeschreibungen, Schlagwörter und Datumsangaben, die du bearbeitest | standardmäßig neben jedem Bild in einer XMP-Sidecar-Datei, siehe [Wo Änderungen gespeichert werden](./editing.md#where-edits-are-saved) |

Auf einem Mac liegen die Bibliothek und die Einstellungen in `~/Library/Application Support/com.librephotos.viewer`, die Vorschaubilder und Kacheln in `~/Library/Caches/com.librephotos.viewer` (für die [Mac-App-Store-Version](#the-mac-app-store-build) liegen beide in `~/Library/Containers/com.librephotos.viewer/Data`), unter Linux in `~/.local/share/com.librephotos.viewer` und `~/.cache/com.librephotos.viewer` (oder unter `$XDG_DATA_HOME` und `$XDG_CACHE_HOME`). Wenn du den Ordner löschst, wird die App zurückgesetzt. Deine Bilder und ihre Sidecar-Dateien liegen nicht darin. Das Programm selbst liegt in einem anderen Ordner (`%LOCALAPPDATA%\Programs\LibrePhotos Viewer`, wenn es nur für dich installiert ist, `C:\Program Files\LibrePhotos Viewer`, wenn es für alle installiert ist). Ein Update oder eine Deinstallation berührt die Daten deshalb nie, außer du verlangst es.
