---
title: "Fehlende Fotos"
description: "Was ein fehlendes Foto ist, wann LibrePhotos eins markiert, was passiert, wenn dein externes Laufwerk abgezogen ist, und wie du fehlende Fotos zurückholst oder entfernst"
sidebar_position: 16
---

## Was ist ein fehlendes Foto? {#what-are-missing-photos}

Ein Foto, das LibrePhotos kennt, dessen Datei aber nicht mehr dort liegt, wo sie war. LibrePhotos hat noch das kleine Vorschaubild, das Datum, die Personen und die Alben. Deshalb erscheint das Foto noch in deinen Fotos. Nur die Datei selbst ist weg. Das passiert, wenn:

1. **du die Datei außerhalb von LibrePhotos gelöscht, verschoben oder umbenannt hast**, zum Beispiel im Explorer oder im Finder, oder
2. **das Laufwerk oder der Netzwerkordner mit deinen Fotos nicht mehr da ist**, zum Beispiel weil die Verbindung zu einem Netzlaufwerk abgerissen ist.

Ein externes Laufwerk, das du abziehst, führt in den Programmen für Windows und Mac nicht dazu, dass deine Fotos als fehlend gelten. Siehe [Mein externes Laufwerk ist abgezogen](#when-an-external-drive-is-unplugged).

## Warum behält LibrePhotos fehlende Fotos? {#why-does-librephotos-keep-missing-photos}

Weil die Datei oft wieder auftaucht: Ein Laufwerk wird wieder angesteckt, oder du legst das Foto dorthin zurück, wo es war. Bis du ein fehlendes Foto selbst entfernst, behält LibrePhotos alles, was du damit gemacht hast, etwa Bewertungen, Bildbeschreibungen, die Namen der Personen darauf und seine Alben. Taucht die Datei wieder auf, auch unter einem anderen Namen oder in einem anderen Ordner deiner Bibliothek, findet LibrePhotos sie an ihrem Inhalt und verbindet sie wieder.

## Wann wird ein Foto als fehlend markiert? {#when-photos-get-marked-as-missing}

### Bemerkt LibrePhotos gelöschte Fotos von selbst? {#future-improvements}

<Since version="1.8.0" /> Ja, solange [neue Fotos von selbst erscheinen](./auto-scan.md#by-themselves). Das ist in den Programmen für Windows und Mac eingeschaltet. Ein Foto, das du aus deinem Fotoordner löschst, wird kurze Zeit später als fehlend markiert. Von selbst wird nichts aus deiner Bibliothek entfernt.

- Ein Foto, das du in einen anderen Ordner deiner Bibliothek verschoben hast, wird an seinem neuen Platz gefunden und gilt nicht als fehlend. Während ein großes Kopieren noch läuft, kann ein Foto eine Weile als fehlend erscheinen, bis das Kopieren fertig ist.
- Solange ein Laufwerk abgezogen ist oder ein anderes Laufwerk seinen Platz eingenommen hat, wird dort nichts als fehlend markiert.
- Wenn die meisten deiner Fotos auf einmal gelöscht aussehen, wird ebenfalls nichts markiert. So sieht es aus, wenn ein Laufwerk nicht da ist, deshalb wartet LibrePhotos.

Bis 1.7.0 markierte nur ein Scan Fotos als fehlend.

### Markiert ein Scan sie? {#scan-marks-missing}

Ja. Jeder Scan deiner ganzen Bibliothek prüft deine Fotos, zum Beispiel **Jetzt nach neuen Fotos suchen** oder **Scannen** auf der Seite **Bibliothek**. Wenn du ein Foto öffnest, ansiehst oder herunterlädst, dessen Datei fehlt, wird es dadurch nicht markiert. Du bekommst dann nur einen Fehler für dieses eine Foto.

## Wie sehe ich, welche Fotos fehlen? {#how-to-identify-missing-photos}

### Die Markierung auf der Seite Bibliothek {#missing-photos-badge}

Öffne **Bibliothek** im Menü hinter der runden Schaltfläche mit deinen Initialen. Wenn Fotos fehlen, steht neben der Überschrift **Fotos** eine rote Markierung mit ihrer Anzahl, etwa **1 Fehlende Fotos**. Ohne fehlende Fotos gibt es keine Markierung. Zeige mit der Maus darauf, um zu lesen, wie LibrePhotos fehlende Fotos markiert.

![Die Überschrift Fotos auf der Seite Bibliothek mit einer roten Markierung, 1 Fehlende Fotos. Darunter der Text, der erscheint, wenn du mit der Maus darauf zeigst: LibrePhotos markiert ein Foto als fehlend, wenn seine Datei nicht mehr dort liegt, und findet eine verschobene Datei an ihrem neuen Platz. Jeder Scan prüft das. Während neue Fotos von selbst erscheinen, prüft LibrePhotos es auch von selbst.](/img/guide/missing-photos-badge.webp)

:::caution
Ein Klick auf die Markierung öffnet **Fehlende Fotos entfernen**. Das entfernt diese Fotos endgültig aus LibrePhotos. Zeige deshalb nur mit der Maus darauf und klicke nicht, außer du willst genau das.
:::

### In den Details des Fotos {#in-the-photo-details-view}

Ein fehlendes Foto sieht in deinen Fotos und Alben aus wie jedes andere. Nur seine Details zeigen den Unterschied: Der Dateiname lautet **Unbekannter Dateiname**, und der Ordner, in dem es war, wird nicht angezeigt.

## Mein externes Laufwerk ist abgezogen. Sind meine Fotos weg? {#when-an-external-drive-is-unplugged}

<Since version="1.8.0" /> Nein. In den Programmen für [Windows](../installation/windows-standalone.md) und [Mac](../installation/macos.md) können deine Fotos auf einem externen Laufwerk liegen, und du kannst es in der Schublade aufbewahren. Solange es abgezogen ist, werden seine Fotos nicht als fehlend markiert, und **Fehlende Fotos entfernen** behält sie. Das gilt auch für einen Ordner, den du früher benutzt hast. Wählst du einen anderen Ordner und behältst die Fotos des alten, kann das Laufwerk mit dem alten Ordner abgezogen bleiben. Die Fotos auf deinen anderen Laufwerken werden wie üblich geprüft.

Läuft ein Scan ohne das Laufwerk, endet er mit einem Hinweis wie „X:\ is not connected; nothing was marked missing there“ (sinngemäß: X:\ ist nicht angeschlossen, dort wurde nichts als fehlend markiert). Außerdem sagt die Seite **Ordner**, dass das Laufwerk nicht angeschlossen ist. Stecke es ein, wenn du die Fotos selbst sehen oder neue hinzufügen möchtest.

### Ein anderes Laufwerk hat den Buchstaben meines Fotolaufwerks {#another-drive}

Das passiert zum Beispiel, wenn du zuerst einen USB-Stick eingesteckt hast. LibrePhotos bemerkt das und markiert nichts als fehlend. Es sagt zum Beispiel: „E:\Photos looks like another drive, not the one with your photos; nothing was marked missing there. Plug in the drive with your photos and scan again.“ (sinngemäß: E:\Fotos sieht nach einem anderen Laufwerk aus, nicht nach dem mit deinen Fotos. Dort wurde nichts als fehlend markiert. Stecke das Laufwerk mit deinen Fotos ein und scanne erneut.) Es liest auch das andere Laufwerk nicht. Dessen Bilder kommen nicht zu deinen Fotos, und die Meldung sagt „nothing was scanned there“ (sinngemäß: dort wurde nichts gescannt).

LibrePhotos erkennt dein Laufwerk an der Nummer, die Windows oder macOS ihm beim Formatieren gegeben hat, und an seinem Namen. Beides merkt sich LibrePhotos, sobald ein Scan deine Fotos auf dem Laufwerk findet. Es bleibt auf deinem Computer in LibrePhotos gespeichert, und auf das Laufwerk wird nichts geschrieben. Steck deshalb nach einem Update das Laufwerk ein und mache einen Scan.

Manche Laufwerke haben keine Nummer, die LibrePhotos lesen kann, zum Beispiel ein USB-Stick im Format FAT unter macOS 15. Bei so einem Laufwerk, und bei einem, das sich LibrePhotos noch nicht gemerkt hat, sucht LibrePhotos ein paar deiner Fotos darauf. Findet es davon keins, gilt es als anderes Laufwerk. Hast du also auf so einem Laufwerk alle Fotos selbst gelöscht, werden sie erst nach einem Scan als fehlend markiert, bei dem ein Administrator die **Grenze für fehlende Fotos** für einen Scan auf 100 % stellt (siehe [Für Administratoren](#when-a-scan-asks-is-the-library-mounted)). Dasselbe hilft, wenn es trotzdem dein Laufwerk ist, zum Beispiel weil ein anderes Programm viele deiner Fotos verändert hat, bevor LibrePhotos das Laufwerk kannte.

### Ich habe meine Fotos auf ein neues Laufwerk kopiert {#new-drive}

Hat das neue Laufwerk den Buchstaben des alten, führe einen Scan aus. Das neue Laufwerk wird übernommen, sobald alle deine Fotos darauf gefunden werden. Fehlen einige, weil die Kopie zum Beispiel älter ist, wird nichts als fehlend markiert, und LibrePhotos wartet weiter auf das alte Laufwerk. Willst du das neue Laufwerk ohne sie nutzen, stelle die **Grenze für fehlende Fotos** auf 100 %, führe einen Scan aus und stelle die Grenze danach zurück. Die Fotos, die nicht auf dem neuen Laufwerk liegen, werden dann als fehlend markiert.

### Das Laufwerk ist endgültig weg {#drive-gone}

Und du willst auch seine Fotos loswerden:

1. Stecke deine anderen Laufwerke mit Fotos ein. Die nächsten Schritte entfernen auch die Fotos jedes Laufwerks, das nicht da ist.
2. Lag dein Fotoordner auf dem verlorenen Laufwerk, wähle zuerst einen anderen Ordner, unter **Einstellungen** bei **Konto und Fotoordner**. Die Fotos des alten Ordners bleiben erhalten. Für den Ordner eines anderen Benutzers: **Administration > Benutzer > Bearbeiten**, und behalte die Fotos, wenn du gefragt wirst. Ohne einen Ordner, der da ist, startet kein Scan.
3. Stelle unter **Administration > Seiteneinstellungen** die **Grenze für fehlende Fotos** auf 100 %.
4. Führe einen Scan aus und [entferne dann die fehlenden Fotos](#option-4-delete-missing-photos).
5. Stelle die Grenze wieder auf 50 %.

## Wie hole ich fehlende Fotos zurück? {#resolving-missing-photos}

### Lege die Dateien zurück {#option-1-restore-the-files}

Verschiebe oder kopiere die Dateien zurück in deinen Fotoordner, dorthin, wo sie waren, oder in einen anderen Ordner deiner Bibliothek. Während neue Fotos von selbst erscheinen, ist das alles. Sonst klicke auf der Seite **Bibliothek** auf **Jetzt nach neuen Fotos suchen** oder auf **Scannen**.

### Fotos, die ich in einen anderen Ordner verschoben habe {#scenario-files-moved-to-different-folder}

Liegt der neue Ordner innerhalb deines Fotoordners, findet LibrePhotos die Fotos dort mit ihren Bewertungen, Personen und Alben. Hast du sie aus deinem Fotoordner heraus verschoben, gelten sie als fehlend. Verschiebe sie zurück, oder sorge dafür, dass der neue Ort [zu deiner Bibliothek hinzugefügt](./library.md#library-folders) wird.

### Fotos, die ich aus Versehen gelöscht habe {#scenario-deleted-files-in-trash}

Hole sie aus dem Papierkorb von Windows oder aus dem Papierkorb deines Macs. Sie werden dann wie jede Datei gefunden, die du zurücklegst. Wolltest du sie loswerden, [entferne die fehlenden Fotos](#option-4-delete-missing-photos). Der Papierkorb von LibrePhotos selbst ist etwas anderes, siehe [Papierkorb](./trash.md).

### Wie LibrePhotos sie wiederfindet {#option-3-automatic-relinking}

Bei jedem Scan und bei jedem Blick, den LibrePhotos von selbst wirft, vergleicht es neue Dateien mit deinen fehlenden Fotos am Inhalt. Eine Datei mit demselben Inhalt verbindet sich mit dem fehlenden Foto, auch unter einem anderen Namen oder in einem anderen Ordner deiner Bibliothek. Alles, was du mit dem Foto gemacht hast, bleibt erhalten.

## Wie entferne ich fehlende Fotos endgültig? {#option-4-delete-missing-photos}

Nur wenn du sicher bist, dass die Dateien nicht zurückkommen:

1. Öffne **Bibliothek** im Menü hinter der runden Schaltfläche mit deinen Initialen.
2. Klicke auf die rote Markierung mit der Anzahl der fehlenden Fotos neben der Überschrift **Fotos**. Sie ist nur da, wenn du fehlende Fotos hast.
3. **Fehlende Fotos entfernen** sagt dir, wie viele Fotos gelöscht werden. Prüfe die Zahl und klicke dann auf **Bestätigen**.

Das entfernt die Fotos endgültig aus LibrePhotos, mit ihren Details, kleinen Vorschaubildern, Gesichtern, Albumzugehörigkeiten, Bewertungen und Bildbeschreibungen. Das lässt sich nicht rückgängig machen. Dasselbe steht im Suchfeld (<kbd>Ctrl</kbd>+<kbd>K</kbd>) als **Fehlende Fotos löschen**.

:::caution
Ist dein Laufwerk nur abgezogen? Dann sind seine Fotos nicht fehlend und bleiben erhalten. Fotos auf einem Netzlaufwerk, bei dem die Verbindung abgerissen ist, können allerdings fehlend aussehen. Prüfe deshalb, ob es wieder da ist, bevor du etwas entfernst.
:::

## Verwandte Seiten {#related-documentation}

- [Papierkorb](./trash.md): der Papierkorb von LibrePhotos.
- [Job-System](./job-system.md): lange Aufgaben wie „Fehlende Fotos löschen“ und wie du sie verfolgst.
- [Neue Fotos von selbst](./auto-scan.md): was LibrePhotos in deinen Ordnern bemerkt und wie das Scannen nach Zeitplan funktioniert.

## Für Administratoren {#administrators}

### Was ein Scan prüft {#what-a-scan-checks}

Die Prüfung auf fehlende Dateien läuft am Ende eines Scans, wenn es ein **vollständiger Scan** ist (ein erneutes Lesen der ganzen Bibliothek) oder wenn der Scan den Scan-Ordner des Benutzers ohne Dateiliste abdeckt. Sie wird bei Scans einzelner Dateien oder eines einzelnen Ordners übersprungen, etwa bei einem Upload, einem [erneuten Scan einiger Fotos](./library.md#rescan-some-photos) oder einem [Scan von Dateien, die ein Watcher gemeldet hat](./auto-scan.md#tell-librephotos-about-new-files), es sei denn, dieser Scan ist ein vollständiger Scan. Sie wird auch übersprungen, wenn der Scan einen Ordner auslassen musste, den er nicht lesen konnte. Sie prüft die eigenen Fotos des Benutzers und markiert jedes, dessen Datei auf der Festplatte nicht mehr zu finden ist.

<Since version="1.8.0" /> Wenn [neue Fotos von selbst erscheinen](./auto-scan.md#by-themselves), werden auch Fotos, deren Dateien gelöscht sind, von selbst markiert, Ordner für Ordner, mit denselben Prüfungen. Die Anzahl der fehlenden Fotos ändert sich nach einer solchen Prüfung oder nach einem Scan.

### Fotos aus mehreren Dateien {#several-files}

Ein Foto aus mehreren Dateien gilt nur dann als fehlend, wenn keine seiner eigenen Dateien mehr übrig ist. Eine Sidecar-Datei (`.xmp`) allein hält es nicht. <Since version="1.7.0" /> Ist die Hauptdatei eines RAW-und-JPEG-Paares oder eines Live Photo weg, die andere Datei aber noch da, übernimmt sie deren Platz, und das Foto gilt nicht als fehlend. Das passiert auch, wenn die Datei auf deinem Nextcloud-Server gelöscht wird. Die nächste Prüfung auf fehlende Dateien oder **Fehlende Fotos entfernen** erledigt es auch für ein Foto, das eine frühere Version als fehlend markiert hat. Eine Bearbeitung wird aus der Datei neu berechnet, die den Platz übernimmt. Ein Live Photo, dessen Video den Platz übernimmt, verliert seine Bearbeitung, weil Videos nicht bearbeitet werden können. Kommt die Hauptdatei zurück, macht der nächste Scan sie wieder zur Hauptdatei, und ein Live Photo erscheint wieder als Foto und nicht als Video. Bis 1.6.0 wurde so ein Foto beim zweiten **Fehlende Fotos entfernen** gelöscht, und ein Foto, von dem nur eine Sidecar-Datei übrig war, brauchte zwei Läufe.

### Wenn ein Scan fragt: „Is the library mounted?“ (Ist die Bibliothek eingebunden?) {#when-a-scan-asks-is-the-library-mounted}

<Since version="1.4.0" /> Ist die Festplatte, die Netzfreigabe oder der Docker-Bind-Mount, der die Fotos enthält, verschwunden, der Ordner aber noch da, sieht der Scan-Ordner leer aus, und jedes Foto würde als fehlend markiert. LibrePhotos verweigert das. Der Scan-Job schlägt fehl, und nichts wird geändert, wenn:

- der Scan-Ordner nicht existiert oder nicht gelesen werden kann,
- der Scan-Ordner leer ist, obwohl der Benutzer Fotos darin hat, oder
- die Prüfung auf fehlende Dateien ergibt, dass mehr als die **Grenze für fehlende Fotos** (in den [Seiteneinstellungen](./settings/admin-area.md#site-settings), standardmäßig 50 %) der Fotos des Benutzers, und mehr als 100 Fotos, alle ihre Dateien verlieren würden. Der Fehler des Jobs sagt, wie viele es sind, zum Beispiel „4,812 of 5,003 photos would be marked missing. Nothing was changed. Is the library mounted?“ (sinngemäß: 4.812 von 5.003 Fotos würden als fehlend markiert. Nichts wurde geändert. Ist die Bibliothek eingebunden?).

Binde die Bibliothek wieder ein und führe den Scan noch einmal aus. Wurden die meisten Fotos wirklich absichtlich gelöscht, erhöhe die **Grenze für fehlende Fotos** auf den Anteil, den der Fehler nennt, oder auf 100 % (dann ist die Prüfung aus), scanne und stelle sie danach zurück. <Since version="1.8.0" /> Der Fehler sagt, welcher Wert reicht, zum Beispiel „... set the missing photos limit in Site settings to 97% or more and scan again“ (sinngemäß: ... setze die Grenze für fehlende Fotos in den Seiteneinstellungen auf 97 % oder mehr und scanne erneut). Bei einem leeren Scan-Ordner hilft nur 100 %.

Fotos absichtlich zu löschen funktioniert wie bisher: Dateien, die aus einem Ordner gelöscht werden, der noch da ist, werden als fehlend markiert, bis zur **Grenze für fehlende Fotos**. Das gilt auch, wenn du alle Dateien eines Ordners oder der ganzen Bibliothek löschst, solange andere Dateien (etwa eine `notes.txt`) übrig bleiben.

### Wenn eine Freigabe in der Bibliothek wegfällt {#when-a-share-in-your-library-drops}

<Since version="1.8.0" />

Eine Bibliothek kann mehrere Festplatten oder Netzfreigaben enthalten, zum Beispiel einen eigenen Ordner und eine NAS-Freigabe, die darunter eingebunden ist (`/data/local` und `/data/nas`). Fällt eine davon weg, sehen die Dateien darauf gelöscht aus, obwohl sie noch auf der Freigabe liegen. LibrePhotos unterscheidet beides anhand der Einbindungen: Jede Prüfung auf fehlende Dateien merkt sich, welche Festplatten und Freigaben in der Bibliothek eingebunden sind und was sie sind (ihr Gerät und ihr Dateisystem-Typ, etwa `nfs4` oder `cifs`). Eine Freigabe, die es sich gemerkt hat, bleibt unberührt, wenn sie:

- jetzt nicht eingebunden ist,
- eingebunden ist, aber etwas anderes: Mit Docker zeigt eine Freigabe, die beim Start des Containers auf dem Host nicht eingebunden war, den eigenen Ordner des Hosts (oft mit einem Platzhalter wie `.mountpoint` oder `@eaDir` oder ein paar losen Dateien darin), auf einem anderen Gerät und Dateisystem. Oder der Server der Freigabe exportiert einen anderen Ordner.
- nicht gelesen werden kann oder leer gelesen wird, obwohl Fotos darin sind.

Eine Datei, die wegen eines anderen Fehlers als „keine solche Datei“ nicht gelesen werden kann (zum Beispiel eine Netzfreigabe, die nicht rechtzeitig geantwortet hat), wird ebenfalls nie als fehlend markiert.

Nichts auf einer solchen Freigabe wird als fehlend markiert. Der Rest der Bibliothek wird wie üblich geprüft, und der Job endet mit einer Warnung für jeden solchen Ordner. Zum Beispiel „/data/nas looks unmounted; nothing was marked missing there“ (sinngemäß: /data/nas sieht nicht eingebunden aus, dort wurde nichts als fehlend markiert), „/data/nas is mounted from 8:1 ext4 /dev/sda1 now, not from 0:52 nfs4 nas:/photos; nothing was marked missing there“ (sinngemäß: /data/nas ist jetzt von 8:1 ext4 /dev/sda1 eingebunden, nicht von 0:52 nfs4 nas:/photos; dort wurde nichts als fehlend markiert) oder „/data/nas: files that could not be read were not marked missing“ (sinngemäß: /data/nas: Dateien, die nicht gelesen werden konnten, wurden nicht als fehlend markiert). Die Warnung steht auf der Seite des Jobs (**Kontomenü > Meine Jobs**), und für Administratoren in der Tabelle **Worker-Protokolle** der Administration. Die Prüfung bemerkt auch eine Freigabe, die während des Laufs wegfällt: Sie fragt die Einbindungen noch einmal ab, nachdem sie die Dateien angesehen hat.

**Fehlende Fotos entfernen** führt dieselbe Prüfung vor jedem Durchgang durch und behält die Fotos auf einer solchen Freigabe, mit der Warnung „... looks unmounted; nothing was removed there“ (sinngemäß: ... sieht nicht eingebunden aus; dort wurde nichts entfernt). Es behält auch ein Foto, dessen Hauptdatei oder eine exakte Kopie davon wieder auf der Festplatte liegt. [Dem Server mitteilen, dass Dateien gelöscht wurden](./auto-scan.md#tell-librephotos-about-deleted-files) antwortet dagegen mit 409.

LibrePhotos lernt die Festplatten und Freigaben bei der ersten Prüfung auf fehlende Dateien nach dem Update auf 1.8.0. **Sorge dafür, dass jede Freigabe beim ersten Scan nach dem Update eingebunden ist.** Ist dann eine Freigabe nicht da, hinter einem Ordner, der nicht leer aussieht, wird sie so hingenommen, wie sie ist. Dann schützt nur noch die **Grenze für fehlende Fotos** ihre Fotos. Kommt eine Freigabe als anderes Gerät zurück (eine NFS-Freigabe, die neu eingebunden wurde, eine USB-Festplatte, die an einen anderen Port gesteckt wurde), lernt LibrePhotos sie neu, sobald ein Scan mehr als die Hälfte der Fotos findet, die es dort schon kannte. Eine Freigabe, die innerhalb einer anderen eingebunden ist, zählt dabei für sich selbst. Dateien, die seitdem dort erschienen sind, oder ein paar Dateien, die zufällig in einem leeren Einbindungsordner liegen, zählen nicht. Eine Freigabe, auf der noch keine Fotos lagen, bekommt ihre neue Identität sofort.

Was du tun solltest:

- Binde die Freigabe erneut ein und führe den Scan noch einmal aus. Die Fotos werden dort gefunden, wo sie waren, und nichts ist verloren.
- Sagt die Warnung, die Freigabe sei von einem anderen Ort eingebunden, und es ist dieselbe Freigabe, die erneut eingebunden wurde, führe einen normalen Scan mit eingebundener Freigabe aus. Sie wird erkannt, sobald mehr als die Hälfte der Fotos dort gefunden wird. Wurden die meisten dieser Fotos gelöscht, während die Freigabe nicht da war, kann sie so nicht erkannt werden. Sie bleibt dann ausgenommen, bis ein Scan mit der **Grenze für fehlende Fotos** auf 100 % läuft.
- Sagt die Warnung, die Freigabe sei von einem anderen Ort eingebunden, und es ist wirklich eine andere Festplatte (die Fotos wurden auf eine andere Festplatte an derselben Stelle verschoben), stelle die **Grenze für fehlende Fotos** auf 100 %, führe einen Scan aus und stelle die Grenze zurück. Dieser Scan akzeptiert die neue Festplatte.
- Ist die Freigabe endgültig weg und sollen ihre Fotos auch weg, stelle die **Grenze für fehlende Fotos** auf 100 %, führe einen Scan aus und stelle die Grenze zurück. Dieser Scan vergisst die Freigabe, ihre Fotos werden als fehlend markiert, und **Fehlende Fotos entfernen** löscht sie danach.

Bis 1.7.0 wurde der Scan-Ordner nur beim Start des Jobs geprüft. Fiel eine Freigabe während der Prüfung weg oder war eine Freigabe unterhalb des Scan-Ordners eingebunden, wurden ihre Fotos als fehlend markiert. **Fehlende Fotos entfernen** löschte sie dann.

### Docker und Netzwerkspeicher {#common-scenarios-and-solutions}

#### Das Laufwerk war beim Start von LibrePhotos nicht eingebunden {#scenario-external-drive-not-mounted}

Binde das Laufwerk auf dem Host ein und starte dann den LibrePhotos-Container neu. So sieht er das Laufwerk und nicht den leeren Ordner darunter. Die Fotos werden wiedergefunden, nichts ist verloren.

#### Die Docker-Einbindungspunkte haben sich geändert {#scenario-changed-docker-mount-points}

Passen die Fotopfade im Container nicht mehr, binde die Fotos entweder wieder an den alten Ort ein oder verschiebe die Fotos, damit sie zum neuen Einbindungspunkt passen. Starte LibrePhotos neu und führe einen Scan von der Seite **Bibliothek** aus.

#### Speicher prüfen {#option-2-fix-storage-configuration}

1. Prüfe, ob externe Laufwerke auf dem Host eingebunden sind.
2. Prüfe die Volume-Einbindungen in deiner Docker-Konfiguration.
3. Prüfe, ob der Netzwerkspeicher erreichbar ist.
4. Starte LibrePhotos nach einer Korrektur neu.
5. Führe einen Scan von der Seite **Bibliothek** aus, damit LibrePhotos die Dateien prüft und verbindet, die zurück sind.
