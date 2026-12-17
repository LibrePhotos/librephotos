---
title: "Einen Server verbinden und sichern"
description: "Melde die Desktop-App an deinem LibrePhotos-Server an, sichere deine Bibliotheksordner, lade einzelne Bilder hoch und sieh Personen und Alben im Betrachter."
sidebar_position: 4
---

Die Desktop-App funktioniert allein. Wenn du sie mit deinem LibrePhotos-Server verbindest, bekommt sie eine Sicherung, die Suche des Servers und das, was der Server über ein Bild weiß.

## Anmelden {#signing-in}

Öffne **LibrePhotos** in der Seitenleiste. Gib die **Server address** (Serveradresse) ein, zum Beispiel `photos.example.com`. Die App nimmt `https://` an, für `localhost` und Adressen in deinem Heimnetz `http://`. Gib dann deinen **Username** (Benutzernamen) und dein **Password** (Passwort) ein und klicke auf **Sign in** (Anmelden). Dein Passwort wird nur an deinen Server gesendet. Die App speichert die Anmeldung in der Windows-Anmeldeinformationsverwaltung (auf einem Mac im Schlüsselbund „Anmeldung“, unter Linux im Schlüsselbund deines Desktops), du bleibst also nach einem Neustart angemeldet. **Log out** (Abmelden) vergisst sie, siehe [Dein Konto](#your-account).

<Since version="1.9.0" /> Wenn auf deinem Server [Single Sign-on](../settings/single-sign-on.md#desktop-app) eingerichtet ist, zeigt die Seite unter den Passwortfeldern eine Schaltfläche für jeden Anbieter, wie die Anmeldeseite im Web. Gib zuerst die **Server address** ein. Die Schaltflächen erscheinen, sobald du das Feld verlässt und die App den Server gefunden hat. Eine Schaltfläche öffnet den Anbieter in deinem gewohnten Browser. Melde dich dort an. Der Browser-Tab sagt dir dann, dass du zur App zurückkehren kannst, die bis dahin angemeldet ist. **Cancel** (Abbrechen) hört auf zu warten. Nach fünf Minuten hört die App von selbst auf.

<Since version="1.9.0" /> Die App bleibt angemeldet, solange du sie benutzt: Wenn weniger als ein Drittel der Gültigkeit der Anmeldung übrig ist (standardmäßig 7 Tage, eingestellt mit `REFRESH_TOKEN_DAYS` auf dem Server), erneuert sie sie, spätestens eine Minute bevor die nächste Anfrage an den Server sie braucht. Eine App, die du mindestens alle zwei Tage öffnest, bleibt angemeldet. Eine, die du seltener öffnest, bittet dich um eine neue Anmeldung, sobald die Anmeldung abgelaufen ist. Eine Passwortänderung meldet sie weiterhin ab, wie jede andere Anmeldung. Wird eine Kopie der Anmeldung benutzt, nachdem die App sie erneuert hat, beendet der Server die Anmeldung, und die App bittet dich, dich neu anzumelden. Kann die Windows-Anmeldeinformationsverwaltung (auf dem Mac der Anmeldeschlüsselbund, unter Linux der Schlüsselbund) die Anmeldung nicht speichern, zum Beispiel weil kein Schlüsselbund läuft, sagt die Seite **LibrePhotos** das; die App bleibt angemeldet, bis du sie beendest, und fragt beim nächsten Start eventuell wieder nach der Anmeldung.

### Dein Konto {#your-account}

<Since version="1.9.0" /> Die runde Schaltfläche oben rechts in der Bibliothek zeigt dein Bild aus LibrePhotos oder deine Initialen. Sie öffnet das Kontomenü: deinen Namen, den Benutzer und Server, bei dem du angemeldet bist, **Backup** (Sicherung), **Manage account in the web app** (Konto in der Web-App verwalten), das dein Profil in LibrePhotos im Browser öffnet, und **Log out** (Abmelden). Die Seite **LibrePhotos** zeigt oben dasselbe.

**Log out** meldet die App beim Server ab, löscht die Anmeldung aus der Windows-Anmeldeinformationsverwaltung (auf einem Mac aus dem Schlüsselbund „Anmeldung“, unter Linux aus dem Schlüsselbund deines Desktops), stoppt die Uploads des Kontos und vergisst die Bilder des Servers, die die App aufbewahrt hat. Wenn gerade hochgeladen wird, fragt die App zuerst: **Keep uploading** (Weiter hochladen) oder **Stop and log out** (Stoppen und abmelden). Deine Bibliotheksordner und der Sicherungsstand deiner Dateien bleiben. Meldest du dich wieder an, geht die Sicherung dort weiter, wo sie aufgehört hat.

## Sicherung {#backup}

**Back up this library to** *dein Server* (diese Bibliothek sichern auf) auf der Seite **LibrePhotos** lädt jedes Bild und jedes Video deiner Bibliotheksordner hoch, das der Server noch nicht hat, und neue, sobald sie ankommen. Die App erkennt ein Bild an seinem Inhalt (eine MD5-Prüfsumme, dieselbe, die der Server nutzt). Bilder, die schon auf dem Server liegen, weil sie von deinem Handy hochgeladen oder aus einem Ordner des Servers gescannt wurden, werden also nicht noch einmal hochgeladen.

Die Seite zeigt, wie viele Dateien auf dem Server liegen, wie viele **Only on this computer** (nur auf diesem Computer) sind und welche Uploads gerade laufen. <Since version="1.9.0" /> Dateien, nach denen die App den Server nicht gefragt hat, weil die Sicherung aus ist, zählen als **Not checked yet** (noch nicht geprüft), damit die Zahlen zusammen die Dateien deiner Bibliothek ergeben; das Einschalten der Sicherung prüft sie. Der Infobereich fragt den Server einmal nach dem Bild auf dem Bildschirm und zeigt seine Antwort, auch während Uploads laufen; bis 1.8.0 konnte er bei **Checking** (wird geprüft) stehen bleiben und den Server alle paar Sekunden erneut fragen. **Pause uploads** (Uploads pausieren) hält das Hochladen an (die Prüfungen laufen weiter), und ein fehlgeschlagener Upload lässt sich wiederholen. Nach einem Neustart gehen die Uploads dort weiter, wo sie aufgehört haben. Uploads laufen, solange die App geöffnet ist.

<Since version="1.8.0" /> **Pause uploads** hält auch die Datei an, die in diesem Moment hochgeladen wird, mitten in der Datei. **Resume uploads** (Uploads fortsetzen) setzt sie dort fort, wo sie stehen geblieben ist. Wenn du dich an einem anderen Konto anmeldest, stoppen die Uploads des vorherigen. Eine Antwort, die der Server des vorherigen Kontos verspätet sendet, markiert eine Datei für das neue Konto nicht mehr als gesichert.

<Since version="1.8.0" /> Die App sendet jede Datei in Teilen von höchstens 1 MB, damit Uploads durch einen Reverse Proxy mit der Standardgrenze von nginx (`client_max_body_size 1m`) kommen, die auch der Proxy der LibrePhotos-Docker-Installation behält. Vorher sendete sie Teile von 8 MB, und ein solcher Proxy lehnte jede Datei über 1 MB ab. Lehnt der Proxy schon einen Teil als zu groß ab (HTTP 413), versucht die App diese Datei nicht weiter, und die Karte **Backup** sagt das: Erhöhe die Grenze des Proxys (`client_max_body_size` in nginx), zum Beispiel auf `2m`, und versuche die fehlgeschlagenen Dateien dann erneut. Einen Upload, den der Server nach einem Tag verworfen hat, auch einen, dessen letzter Teil schon angekommen war, beginnt die App von vorn, statt bei jedem Versuch zu scheitern.

<Since version="1.8.0" /> Bemerkt die App, dass der Server eine neue Datenbank hat, zum Beispiel weil du ihn neu installiert hast, prüft sie alle Bilder, die sie gesichert hat, von selbst noch einmal gegen den Server und lädt die hoch, die der Server nicht hat. Das bemerkt sie innerhalb von zehn Minuten, solange sie geöffnet ist, oder beim nächsten Start.

Um ein einzelnes Bild hochzuladen, auch eines außerhalb der Bibliothek, wähle **Upload to LibrePhotos** (zu LibrePhotos hochladen) im Menü **⋮** des Betrachters oder im Infobereich.

Auf dem Server muss das Hochladen erlaubt sein (**Uploads erlauben** in den Einstellungen der Administration), und dein Benutzer braucht einen Fotoordner.

## Was der Server im Betrachter ergänzt {#what-the-server-adds-to-the-viewer}

Bei einem Bild, das auf dem Server liegt, zeigt der [Infobereich](./viewer.md#the-info-panel) zusätzlich:

![Der Infobereich des Desktop-Betrachters bei einem Bild, das auf dem Server liegt: Unter den Schlagwörtern listet der Abschnitt „Albums“ das Server-Album auf, in dem das Bild ist, mit einem Knopf „Add to album“](/img/shots/desktop/server-sections.webp)

- **People** (Personen): die Namen der Personen, die der Server darauf erkannt hat.
- **Albums** (Alben): die Alben, in denen es ist, und **Add to album** (zu Album hinzufügen). Damit fügst du es einem deiner Alben hinzu oder legst ein neues an.
- **LibrePhotos**: der Ortsname und die Dinge, die der Server darin gefunden hat.

Deine Änderungen an Favorit, Bewertung, Bildbeschreibung, Schlagwörtern und Aufnahmedatum werden ebenfalls an den Server gesendet, siehe [Bilder auf deinem LibrePhotos-Server](./editing.md#pictures-on-your-librephotos-server).

Ohne Verbindung oder bei einem Bild, das der Server nicht hat, sind diese Teile ausgeblendet.

### Ähnliche Fotos, Stapel und mehr {#similar-photos-stacks-and-more}

<Since version="1.9.0" /> Bei einem Bild auf dem Server folgt der Infobereich der Web-App noch weiter:

- **People** (Personen): Zeigst du auf einen Namen, markiert ein Rahmen dieses Gesicht im Bild, auch wenn du hineingezoomt oder es gedreht hast.
- **Details**: Der Knopf **ⓘ** neben dem Aufnahmedatum öffnet **Why this date?** (Warum dieses Datum?). Er zeigt jede deiner Datumsregeln und was sie aus diesem Foto gelesen hat. Bei deinen eigenen Fotos ist die Art (**Photo**, **Screenshot** oder **Document**) ein Menü, mit dem du sie änderst; deine Wahl bleibt, auch wenn die Bibliothek neu durchsucht wird. **+1 format** listet die anderen Dateien desselben Fotos, etwa das RAW neben einem JPEG, und **Duplicates** (Duplikate) sagt, wenn der Server weitere Kopien der Datei hat.
- **Location** (Ort): Der Stift öffnet **Pick location** (Ort wählen). Suche nach einem Ort, füge Koordinaten ein (`48.137, 11.575` oder mit Dezimalkomma `48,137 11,575`) oder klicke in die Karte, die erscheint, wenn **Show a map from OpenStreetMap** in den [Einstellungen](./settings.md#maps) an ist, dann **Save** (Speichern). Der Server sucht den Ortsnamen. <Since version="1.9.0" /> Bei einer Datei auf diesem Computer ändert der Stift den Standort der Datei selbst, der auch auf dem Server gespeichert wird: siehe [Standort](./editing.md#location).
- **Stack** (Stapel): die Fotos, die mit ihm gruppiert sind, etwa eine Serie oder ein Paar aus RAW und JPEG. Ein Klick öffnet eines davon.
- **Similar photos** (Ähnliche Fotos): Fotos, die ähnlich aussehen. Ein Klick blättert im Betrachter durch sie.

Das Menü **⋮** bietet bei einem Bild auf dem Server mehr:

- **Download** (Herunterladen; bei Fotos, die nur auf dem Server liegen): speichert die Originaldatei, wo du sie hinlegen willst. Meldest du dich während des Herunterladens bei einem anderen Konto an, bricht es ab, und die gewählte Datei bleibt, wie sie war.
- **Share link** (Link teilen): erstellt einen Link, der das Foto ohne Anmeldung öffnet, mit **Copy link** (Link kopieren), einem Ablauf (7, 30 oder 90 Tage oder nie), **Replace link** (Link ersetzen) und **Revoke** (Widerrufen). Ein Link zu einem Server auf diesem Computer oder in deinem Heimnetz funktioniert nur dort, und der Dialog sagt das.
- **Find similar photos** (Ähnliche Fotos finden): öffnet die Fotos, die diesem ähneln.
- **Hide photo** (Foto ausblenden) und **Archive photo** (Foto archivieren; bei Fotos, die nur auf dem Server liegen; für eine Datei auf diesem Computer nimm [Hide und Archive der Bibliothek](./library.md#hidden-archived-trash), die auch den Server ändern), und **Unhide photo** und **Unarchive photo**, um es zurückzunehmen. Ein ausgeblendetes Foto wird nur gezeigt, wenn du in LibrePhotos ausgeblendete Fotos ansehen willst; ein archiviertes ist nicht mehr auf deiner Zeitleiste und in den Erinnerungen, aber noch in Alben und in der Suche.

**Share link**, **Find similar photos**, Ausblenden, Archivieren, die Art, der Ort und **Why this date?** gibt es nur für deine eigenen Fotos; Fotos, die jemand mit dir teilt, zeigen den Rest.

## Fotos, die nur auf dem Server liegen {#photos-only-on-the-server}

<Since version="1.9.0" /> Ein Suchergebnis unter **Only on LibrePhotos** (Nur auf LibrePhotos) öffnet sich im Betrachter. Die Pfeiltasten und der Filmstreifen gehen durch alle Ergebnisse, die auf diesem Computer zuerst; Zoom, Diashow und Vollbild funktionieren wie bei einer Datei. Wenn du über die Bildschirmgröße hinaus zoomst, lädt der Betrachter das Original vom Server, wenn er es so zeigen kann wie LibrePhotos (JPEG, PNG, WebP, AVIF und GIF); RAW-, HEIC-, TIFF- und JPEG-XL-Fotos sowie Fotos, die du in LibrePhotos gedreht hast, bleiben bei der großen Vorschau des Servers, wie im Browser. Ein Video spielt vom Server. Solange LibrePhotos ein Video umwandelt, das so nicht abspielbar ist, sagt der Betrachter das und bietet **Retry** (Erneut versuchen) an; der Server wandelt weiter um, und danach spielt das Video und lässt sich spulen.

Das Infofeld zeigt, was LibrePhotos zeigt: die Bildbeschreibung, die Personen, die Bewertung, das Aufnahmedatum, Dateiname und Größe, die Kamera, den Ort auf einer Karte, deine Tags, die Dinge, die LibrePhotos gefunden hat, die Alben und **On** *dein Server*. Bei deinen eigenen Fotos lassen sich Bildbeschreibung, Bewertung, Favorit (**F**), Aufnahmedatum und Tags bearbeiten, und **Add to album** (Zu Album hinzufügen) funktioniert; die Änderung geht direkt an den Server, und eine Änderung, die der Server ablehnt, wird mit einer Meldung zurückgenommen. Fotos, die jemand mit dir teilt, und Fotos eines Kontos, von dem du dich inzwischen abgemeldet hast, werden ohne Bearbeiten gezeigt.

**Move to trash** (In den Papierkorb) verschiebt eines deiner Fotos in den Papierkorb auf dem Server, nach derselben Rückfrage wie bei einer Datei, wenn du sie nicht abgeschaltet hast; **Undo** (Rückgängig) in der Meldung holt es zurück. Für Fotos, die jemand mit dir teilt oder die schon im Papierkorb liegen, wird es nicht angeboten. Drehen, **Copy** (Kopieren) und **Show in folder** (Im Ordner zeigen) brauchen eine Datei auf diesem Computer und werden nicht angeboten.
