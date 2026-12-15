---
title: "Hochladen"
description: "So lädst du Fotos in LibrePhotos hoch"
sidebar_position: 13
---

Tippe auf einem Handy oder Tablet oben rechts auf das Symbol zum Hochladen und wähle deine Fotos und Videos aus. Du kannst mehrere Dateien auswählen.

Zieh auf einem Computer Fotos und Videos auf eine beliebige Seite der App. <Since version="1.4.0" /> Bis 1.3.0 nahm nur die Schaltfläche zum Hochladen abgelegte Dateien an. Während du ziehst, zeigt das ganze Fenster, wohin die Dateien kommen: *Fotos und Videos zum Hochladen ablegen*. Ist schon ein Upload im Gang, heißt es *Zum laufenden Upload hinzufügen*. Dann reihen sich die neuen Dateien am Ende der Warteschlange ein. Auf der Profilseite setzt das Ablegen eines Bildes auf deinem Profilbild weiterhin dein Profilbild.

<Screenshot id="upload-drop" />

### Dein Handy sichern {#backing-up-your-phone}

<Since version="1.9.0" /> Klicke auf einem Computer oben rechts auf das Handy-Symbol (**Phone and family**, Handy und Familie). Die Seite zeigt einen Code für die Kamera deines Handys, die App, die ein Android-Handy von selbst sichert, und was du auf einem iPhone tust. Siehe [Handy und andere Geräte](./other-devices.md#back-up-your-phone). Bis 1.8.0 war auch auf einem Computer das Symbol zum Hochladen an dieser Stelle.

### In ein Album hochladen {#uploading-into-an-album}

<Since version="1.4.0" /> Du kannst direkt in eines deiner eigenen Alben hochladen. Neue Fotos landen dann im Album, ohne dass du sie danach noch hinzufügen musst:

- Öffne auf der Seite des Albums das **⋮** rechts im Seitenkopf und wähle **In dieses Album hochladen…**. Dann wählst du die Dateien aus.
- Oder ziehe Dateien auf die Seite des Albums. Die Einblendung sagt dann *Ablegen, um zu … hinzuzufügen* mit dem Namen des Albums.
- Ein leeres Album zeigt eine Ablagefläche mit einer Schaltfläche **Fotos hochladen**. Unter **Meine Alben** kannst du mit **Neues Album** ein leeres Album erstellen, in das du hochlädst (siehe [Alben](./albums.md#creating-user-albums)).

Die Dateien gehen wie gewohnt in deinen Upload-Ordner und in deine Bibliothek. Sobald jede Datei importiert ist, wird sie dem Album hinzugefügt. Die Upload-Karte nennt das Album (*Wird zu Porto 2025 hinzugefügt*). Ist alles fertig, sagt sie, wie viele Dateien hinzugefügt wurden, mit einem Link **Album öffnen**. Eine Datei, die schon in deiner Bibliothek ist, wird nicht erneut hochgeladen. Sie wird aber dem Album hinzugefügt. Ihre Zeile sagt *Bereits in deiner Bibliothek: zum Album hinzugefügt*.

Ein gesperrtes Album nimmt keine Uploads an. Sein Menüpunkt sagt dir, warum. Dateien, die du auf seiner Seite ablegst, gehen nur in deine Bibliothek. Wird ein Album gesperrt oder gelöscht, während sein Upload läuft, gehen die restlichen Dateien nur in deine Bibliothek. Ihre Zeilen sagen das. Nur deine eigenen Alben nehmen Uploads an, nicht Alben, die andere mit dir teilen.

### Welche Dateiarten werden unterstützt? {#what-kinds-of-files-are-supported}

Wir nehmen alle Dateien an, deren Dateityp ein Bild oder ein Video ist. Dazu kommen HEIC, HEIF, JPEG XL, AVIF und RAW-Dateien von Kameras (`.arw`, `.cr3`, `.dng`, `.nef`, ...). Manche Browser geben diese ohne Dateityp weiter. Ziehst du andere Dateien mit, etwa ein PDF, sagt die Einblendung *Nur Fotos und Videos können hochgeladen werden*. Dann werden nur die Fotos und Videos hochgeladen.

### Einen Upload verfolgen, abbrechen und verlassen {#following-cancelling-and-leaving-an-upload}

Während Dateien hochgeladen werden, zeigt eine Karte unten rechts ihre Liste mit dem Status. Uploads laufen eine Datei nach der anderen. Die Karte bleibt sichtbar, wenn du andere Seiten öffnest.

<Since version="1.4.0" />

- **Abbrechen** in der Karte stoppt den Upload. Die gerade gesendete Datei hält nach ihrem aktuellen Teil von 1 MB an. Jede Datei, die noch nicht hochgeladen war, wird als *Abgebrochen* markiert. Fertige Dateien bleiben in deiner Bibliothek. **Erneut versuchen** in der Karte lädt die abgebrochenen und fehlgeschlagenen Dateien erneut hoch, solange der Tab offen ist.
- Schließt du den Tab oder lädst du ihn neu, während ein Upload läuft, fragt der Browser zuerst mit seinem eigenen Fenster *Seite verlassen?*. Wechselst du innerhalb von LibrePhotos auf eine andere Seite, stoppt der Upload nicht.
- Abmelden, während ein Upload läuft, fragt ebenfalls zuerst nach. **Anhalten und abmelden** bricht den Upload ab. **Weiter hochladen** lässt ihn weiterlaufen.
- <Since version="1.8.0" /> Beides gilt auch dann, wenn du während eines Uploads eine Seite außerhalb der App geöffnet hast, zum Beispiel deine öffentlichen Fotos. Der Upload läuft weiter. Wenn du zurückkommst, zeigt die Karte ihn wieder an. Schließt du den Tab oder meldest du dich ab, wird trotzdem zuerst gefragt. Bis 1.7.0 war die Karte nach so einer Seite verschwunden, und niemand fragte.
- <Since version="1.8.0" /> Abmelden oder eine abgelaufene Sitzung bricht den Upload ab und leert die Karte, auch wenn du auf der Seite bleibst. Wer sich danach in diesem Tab anmeldet, beginnt mit einer leeren Karte.
- <Since version="1.8.0" /> Anmelden als jemand anderes oder Abmelden in einem anderen Tab desselben Browsers stoppt die Uploads dieses Tabs. Jeder offene Tab von LibrePhotos leert seine Karte und lädt neu. Er zeigt dann die Anmeldeseite oder das Konto, das jetzt angemeldet ist. Text, den du in diesen Tabs in ein Formular eingegeben und nicht gespeichert hast, ist verloren. Dateien, die noch nicht gesendet waren, landen nicht im anderen Konto. Bis 1.7.0 lud der Tab weiter hoch, und die Dateien landeten im zuletzt angemeldeten Konto. Erneutes Anmelden als derselbe Benutzer oder das Ändern deines Passworts lässt den Upload weiterlaufen und lädt nichts neu.
- Ein abgebrochener oder aufgegebener Upload lässt eine unvollständige Datei auf dem Server zurück. Eine tägliche Bereinigung auf dem Server löscht sie, wenn einen Tag lang keine neuen Daten kamen. `python manage.py delete_expired_uploads` macht dasselbe von Hand. <Since version="1.7.0" /> Bis 1.6.0 zählte der Tag ab Beginn des Uploads. Ein sehr langer Upload konnte deshalb gelöscht werden, während er noch lief.
- <Since version="1.8.0" /> Wird der Server angehalten, während er einen Upload speichert, kann im Upload-Ordner eine versteckte Datei `.upload-*.part` oder eine leere Datei mit dem Namen des Fotos zurückbleiben. Eine stündliche Bereinigung auf dem Server entfernt sie, sobald sie sechs Stunden alt sind, und nie, solange ein Upload in diesen Ordner noch gespeichert wird.

### Nach dem Upload: Verarbeitung auf dem Server {#after-the-upload-processing-on-the-server}

<Since version="1.5.0" /> Das Senden der Dateien ist nur die erste Hälfte. Danach erstellt der Server ihre Vorschaubilder, liest ihre Daten und sucht nach Dingen, Orten und Gesichtern. Die Karte zeigt auch das an. Sie sagt also nicht mehr *Upload abgeschlossen*, bevor deine Fotos in der Zeitleiste sind:

- **Deine Uploads werden verarbeitet** mit *12/40 bereit*: Der Balken wird zweifarbig. Grün zeigt die fertigen Fotos, blau die hochgeladenen, die noch verarbeitet werden. Die Zeile jeder Datei wechselt von *Wird hochgeladen* zu *Wird verarbeitet* und dann zu *Bereit*. Eine Zeile mit dem Status *Bereit* zeigt das Vorschaubild des Fotos. Die Zahl enthält auch Uploads aus der Handy-App, die gleichzeitig gemacht wurden. Der Server importiert sie zusammen. Die Zeitleiste füllt sich, sobald Fotos fertig sind. Du musst nicht neu laden.
- **Suche und Gesichter werden aktualisiert**: Jedes Foto ist in der Zeitleiste. Der Server macht sie jetzt nach Inhalt durchsuchbar und gruppiert ihre Gesichter.
- **38 Fotos bereit**, mit der Anzahl der hochgeladenen Dateien und der Anzahl derer, die schon in deiner Bibliothek waren.

Eine Datei, die der Server nicht lesen konnte (ein nicht unterstütztes RAW-Format, eine beschädigte Datei), sagt *Nicht importiert* in ihrer eigenen Zeile. Dazu kommen der Grund und ein Link zu **Meine Jobs**. Ein Foto, das in deiner Bibliothek ist, bei dem aber ein späterer Schritt fehlgeschlagen ist (zum Beispiel das Finden von Gesichtern), ist *Bereit*. Ein Hinweis nennt den Schritt. Macht der Server zwei Minuten lang keinen Fortschritt, etwa weil gerade ein Scan läuft, sagt die Karte das. Deine Dateien sind sicher. Sie werden verarbeitet, sobald der Server sie erreicht.

Du kannst die Karte schließen, während der Server arbeitet. Solange Uploads importiert werden, aus diesem Browser oder aus der Handy-App, zeigt der Ring um dein Profilbild das. Außerdem gibt es im Kontomenü den Abschnitt **Deine Uploads werden importiert** mit derselben Zahl. Das läuft neben anderen Jobs, deshalb bleibt **Scannen** verfügbar. Es kann nicht abgebrochen werden. Eine leere Zeitleiste sagt *Deine Uploads werden importiert*, statt dich zum Scannen aufzufordern. Bis 1.4.0 sagte die Karte *Upload abgeschlossen*, sobald die Dateien gesendet waren. Die Zeitleiste wurde neu geladen, bevor die Fotos Vorschaubilder hatten.

### Wie funktioniert das? {#how-does-it-work}

Der Upload läuft so ab:

- Es wird geprüft, ob die Datei schon auf dem Server ist. Dafür wird der Hash `md5 + user_id` verglichen.
- Ist sie schon da, wird sie nicht hochgeladen. Beim Hochladen in ein Album wird das Foto, das du schon hast, dem Album hinzugefügt.
- Ist sie nicht da, wird sie hochgeladen.
- Wir laden Dateien in Teilen von 1 MB hoch.
- Ist eine Datei fertig hochgeladen, trägt das Backend genau dieses eine Foto ein. Es zählt es in deinem Job **Uploads importieren** und reiht seine Verarbeitung ein. Das umfasst die Metadaten und Vorschaubilder, das Hinzufügen zu dem Album, in das hochgeladen wurde, die Bildbeschreibung, die Geodaten, die Albumdaten und das Erkennen der Gesichter. Ein Scan des Verzeichnisses wird nicht ausgelöst.
- <Since version="1.5.0" /> Wenn die letzte Datei gesendet ist, meldet die Web-App dem Server, dass der Upload beendet ist (`POST /api/upload/seal/`). Danach verfolgt sie den Import mit `GET /api/upload/status/` (siehe [die Upload-API](../development/contribution/backend/upload.md)).
- Ein Upload in ein Album sendet die ID des Albums mit der letzten Anfrage (`album_id` bei `/api/upload/complete/`). Der Server prüft, ob das Album dir gehört und nicht gesperrt ist, bevor er die Datei speichert. Sonst antwortet er mit 400 und dem Code `album_not_found` oder `album_locked`. Die Web-App schließt denselben Upload dann ohne das Album erneut ab.

### Wo werden die Dateien gespeichert? {#where-are-the-files-saved}

Wie hochgeladen wird, hängt davon ab, ob für den Benutzer ein Fotoordner eingerichtet ist:

#### Wenn der Fotoordner richtig eingerichtet ist: {#when-scan-directory-is-properly-configured}
- Dateien werden gespeichert unter: `{scan_directory}/uploads/web/{filename}`. Das gilt auch, wenn die Handy-App sichert.
- Das ist das normale und erwartete Verhalten.
- Die Dateien liegen im eingebundenen Ordner des Hosts und bleiben dauerhaft erhalten.
- Ein Administrator kann die Uploads eines Benutzers in einen anderen Ordner lenken. Dafür gibt es das Feld **Upload-Ordner** im Dialog zum Bearbeiten des Benutzers (siehe [Benutzer verwalten](./managing-users.md#upload-folder)). Die Dateien landen dann unter `{upload folder}/web/{filename}`.

#### Wenn kein Fotoordner eingerichtet ist: {#when-scan-directory-is-not-configured}
Uploads werden blockiert, und auf die Festplatte wird nichts geschrieben.

- Hat dein Konto keinen Fotoordner, ist das Symbol zum Hochladen auf deinem Handy deaktiviert. **Back up your phone** (Handy sichern) zeigt *„Scan-Verzeichnis nicht eingerichtet – wende dich an die Administration“*. Dateien, die du in die App ziehst, werden nicht hochgeladen. Die Einblendung sagt *Hochladen ist noch nicht eingerichtet*.
- Ist ein Fotoordner gesetzt, der Pfad existiert auf dem Server aber nicht, bleibt das Symbol aktiv. Der Upload wird jedoch abgelehnt, sobald der letzte Teil gesendet ist.
- In beiden Fällen antwortet die Schnittstelle mit HTTP 400 und sagt, was zu tun ist. Es wird keine Datei gespeichert. Liegt der Ordner auf einer Festplatte, die nicht angeschlossen ist, lautet die Meldung: *„The drive with your photos is not connected. Plug it in and try again.“* (Die Festplatte mit deinen Fotos ist nicht angeschlossen. Schließe sie an und versuche es erneut.) <Since version="1.8.0" />

### Voraussetzungen für den Upload {#prerequisites-for-upload}

Damit die Upload-Funktion richtig funktioniert, **musst** du Folgendes haben:

1. **Upload-Funktion eingeschaltet**: <Since version="1.9.0" /> In einer neuen Installation ist sie an. Ein Administrator kann **Uploads erlauben** in der Administration aus- und einschalten. Benutzer von Docker Compose können mit ausgeschalteten Uploads starten. Dazu ergänzen sie `allowUpload=false` in ihrer `.env` vor dem ersten Start. Compose gibt es als `ALLOW_UPLOAD` an das Backend weiter. Beachte: Die Variable in `.env` heißt `allowUpload`, nicht `ALLOW_UPLOAD`.
2. **Fotoordner eingerichtet**: Jeder Benutzer braucht einen Fotoordner, den ein Administrator einrichtet.

### So richtest du den Fotoordner ein {#how-to-configure-scan-directory}

1. **Nur Administratoren**: Nur Administratoren können Fotoordner für Benutzer festlegen.
2. **Administration öffnen**: Klicke oben rechts auf dein Profilbild → **Administration**.
3. **Ordner wählen**: Öffne unter **Benutzer** den Benutzer und wähle seinen **Fotoordner**.
4. **Pfad prüfen**: Der Ordner muss existieren und für den Container erreichbar sein.

### Upload-Funktion ein- und ausschalten {#activate--deactivate-the-upload-feature}

<Screenshot id="admin-site-settings" />

Du schaltest die Funktion ein oder aus, indem du als Administrator in den Administrationsbereich gehst und auf den Schalter **Uploads erlauben** klickst. Dieser Schalter ist die maßgebliche Einstellung. Die Umgebungsvariable `ALLOW_UPLOAD` (gesetzt über `allowUpload` in deiner `.env` bei der Docker-Compose-Installation) legt nur den Anfangswert fest. Sobald ein Wert in der Datenbank gespeichert wurde, etwa durch Umschalten oder durch den Einrichtungsassistenten beim ersten Start, gilt die gespeicherte Einstellung. Die Umgebungsvariable wird dann ignoriert.

### Hochgeladene Fotos scannen {#scanning-uploaded-photos}

Nach dem Upload kannst du die hochgeladenen Fotos auf zwei Wegen scannen:

1. **Automatisches Scannen**: Der Upload stößt die Verarbeitung für das hochgeladene Foto automatisch an.
2. **Manuelles Scannen**: Du kannst alle hochgeladenen Fotos von Hand scannen. Geh dafür auf die Seite Bibliothek und klicke auf die Scan-Schaltfläche. Dieser Scan betrifft deinen Fotoordner. Er erreicht daher keinen Upload-Ordner, den ein Administrator außerhalb davon eingerichtet hat.

### Fehlerbehebung {#troubleshooting}

#### Das Symbol zum Hochladen ist ausgegraut {#upload-button-is-greyed-out}
**Ursache**: Für dein Konto ist kein Fotoordner eingerichtet.
**Lösung**: Bitte einen Administrator, deinen Fotoordner einzurichten (siehe [So richtest du den Fotoordner ein](#how-to-configure-scan-directory)).

#### Hochladen schlägt mit „Scan directory does not exist“ fehl (Der Fotoordner existiert nicht) {#upload-fails-with-scan-directory-does-not-exist}
**Ursache**: Der eingerichtete Pfad des Fotoordners ist im Backend-Container nicht vorhanden.
**Lösung**: Prüfe, ob der Pfad zur Einbindung `${scanDirectory}:/data` in deiner Compose-Datei passt und ob der Ordner auf dem Host existiert.

#### Hochgeladene Dateien verschwinden nach einem Neustart des Containers {#uploaded-files-disappear-after-container-restart}
**Ursache**: Der Datenordner ist nicht mit einem Ordner des Hosts verbunden. Ein Fotoordner muss innerhalb des Datenordners des Backends liegen (standardmäßig `/data`). Alles außerhalb wird mit *"Scan directory must be inside the data root."* (Der Fotoordner muss im Datenordner liegen) abgelehnt. Der Upload selbst gelingt also. Ist `/data` aber nicht eingebunden, liegt alles, was dorthin geschrieben wird, nur im Dateisystem des Containers. Beim Neuerstellen des Containers ist es weg.
**Lösung**: Stelle sicher, dass deine Compose-Datei einen Ordner des Hosts nach `/data` einbindet (die Zeile `${scanDirectory}:/data` beim Dienst `backend`). Außerdem muss `scanDirectory` in deiner `.env` auf einen echten, dauerhaften Pfad des Hosts zeigen.

#### Hochladen schlägt mit Berechtigungsfehlern fehl {#upload-fails-with-permission-errors}
**Ursache**: Der Container darf nicht in den Fotoordner schreiben.
**Lösung**: Prüfe die Berechtigungen des Ordners. Stelle sicher, dass der Container in den eingebundenen Ordner schreiben kann.

#### Das Symbol zum Hochladen oder das Handy-Symbol ist nicht sichtbar {#upload-button-not-visible}
**Ursache**: Die Upload-Funktion ist ausgeschaltet. Auf einem Computer sehen Administratoren das Handy-Symbol trotzdem, und die Seite sagt *Uploads are turned off* (Uploads sind ausgeschaltet).
**Lösung**: Schalte **Uploads erlauben** in der Administration ein. Beachte: Die Umgebungsvariable `allowUpload` legt nur den *Standardwert* fest. Sobald die Einstellung in der Administration gespeichert wurde (oder bis 1.7.0 durch die Ersteinrichtung), liegt der Wert in der Datenbank. Eine Änderung der Umgebungsvariable hat dann keine Wirkung.
