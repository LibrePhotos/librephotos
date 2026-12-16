---
title: "Erste Schritte"
description: "Die drei Fragen, die LibrePhotos beim ersten Öffnen stellt, was passiert, während es deine Fotos liest, und wie neue Fotos hinzukommen"
sidebar_position: 1
---

Diese Seite ist für die erste Stunde mit LibrePhotos. Die meisten Menschen nutzen das Programm unter [Windows](../installation/windows-standalone.md), [Mac](../installation/macos.md) oder [Linux](../installation/linux.md), das sie von der [Download-Seite](/download) bekommen. Nutzt du LibrePhotos auf einem Server mit Docker? Die Fragen sind dieselben. Was anders ist, steht unter [Für Administratoren](#administrators).

## Was fragt LibrePhotos beim ersten Mal? {#first-time-setup-wizard}

<Since version="1.8.0" /> Drei Fragen. Mehr ist nicht nötig: Alles andere ist schon so eingestellt, dass es für die meisten Menschen passt.

![Die erste Frage: Was möchtest du mit deinen Fotos tun? Meine Fotos wiederfinden, Auch auf meinem Handy ansehen oder Mit meiner Familie teilen](/img/guide/first-start-question.webp)

Du kannst jederzeit aufhören. Wenn du LibrePhotos wieder öffnest, auch nach einem Neustart des Computers oder nach einem Update, geht es bei der Frage weiter, die du noch nicht beantwortet hast. Sobald du alle drei beantwortet hast, kommen die Fragen nicht wieder.

### Was möchtest du mit deinen Fotos tun? {#goal}

Wähle **Meine Fotos wiederfinden**, **Auch auf meinem Handy ansehen** oder **Mit meiner Familie teilen**. Die Antwort ändert nur, was dir die nächsten Seiten erklären, zum Beispiel wie du LibrePhotos auf deinem Handy öffnest. Egal, was du wählst: Du kannst alle drei Dinge später trotzdem tun.

### Wie heißt du? {#name}

Tippe deinen Namen so ein, wie du ihn schreiben würdest, zum Beispiel **Heinz Müller**, und klicke auf **Weiter**.

![Frage 2 von 3: Wie heißt du? LibrePhotos öffnet deine Fotos auf diesem Computer ohne Passwort. Ein Feld für deinen Namen, der Hinweis, dass jeder, der dein Konto auf diesem Computer benutzt, deine Fotos sehen kann, und der Link Windows jedes Mal fragen lassen, wer ich bin.](/img/guide/first-start-name.webp)

**Brauche ich ein Passwort?** Nicht in den Programmen für Windows und Mac, wenn du **Meine Fotos wiederfinden** gewählt hast. LibrePhotos öffnet sich dann nur auf diesem Computer und zeigt deine Fotos sofort. Jeder, der dein Konto auf diesem Computer benutzt, kann sie sehen. Gib deshalb anderen Personen ein eigenes Konto in Windows oder auf deinem Mac.

- Möchtest du trotzdem gefragt werden? Klicke auf **Windows jedes Mal fragen lassen, wer ich bin** oder auf **Meinen Mac jedes Mal fragen lassen, wer ich bin**. Dann verwendest du die PIN, Touch ID oder das Passwort deines Computers und brauchst kein Passwort für LibrePhotos.
- Für **Auch auf meinem Handy ansehen** und **Mit meiner Familie teilen** wählst du ein Passwort mit mindestens 3 Zeichen, weil andere Geräte LibrePhotos öffnen werden.
- Hast du **Meine Fotos wiederfinden** gewählt und willst später dein Handy nutzen? Dann füge ein Passwort hinzu: siehe [Handy und andere Geräte](./other-devices.md).

**Wie lautet mein Name zum Anmelden?** LibrePhotos bildet aus dem, was du eingetippt hast, einen kurzen Namen: den Vornamen in Kleinbuchstaben, wobei `ä`, `ö`, `ü` und `ß` als `ae`, `oe`, `ue` und `ss` geschrieben werden. Heinz Müller ergibt `heinz`. Ist der Name schon vergeben, ist es `heinz.mueller`, dann `heinz2`. Die letzte Seite zeigt ihn, ebenso **Profil** im Menü hinter der runden Schaltfläche mit deinen Initialen. Du kannst dich mit beiden Namen anmelden, siehe [Mit deinem Namen anmelden](./managing-users.md#sign-in-name).

**Warum bin ich der Administrator?** Das Konto, das du hier anlegst, kümmert sich um dieses LibrePhotos: Es kann jede Einstellung ändern, die Fotoordner wählen und Konten für andere anlegen. In den Programmen für Windows und Mac bist das du, weil sich LibrePhotos nur auf deinem Computer öffnen lässt. Die **Administration** im selben Menü hat diese Einstellungen. Du brauchst sie nicht, um deine Fotos anzusehen und zu durchsuchen.

### Wo sind deine Fotos? {#photo-folder}

Klicke auf den Ordner mit deinen Fotos. Die Ordner darin sind mit dabei. Deine Fotos bleiben, wo sie sind: LibrePhotos verschiebt oder kopiert sie nicht.

![Frage 3 von 3, Wo sind deine Fotos? Die Liste zeigt Bilder, die Laufwerke Daten (D:) und Fotos (E:), Desktop, Dokumente, Downloads und weitere Ordner von Anna, mit dem Hinweis: Sind deine Fotos auf einer externen Festplatte? Stecke sie ein. Sie erscheint hier.](/img/guide/choose-photo-folder.webp)

- Die Liste beginnt mit deinem Ordner **Bilder** und jedem angeschlossenen Laufwerk mit seinem Namen. Darunter stehen dein Desktop, deine Dokumente und deine Downloads sowie die anderen Ordner deines Benutzerordners. Klicke auf den Pfeil vor einem Ordner, um die Ordner darin zu sehen. Mit den Pfeiltasten bewegst du dich auch durch die Liste, und mit <kbd>Enter</kbd> wählst du den markierten Ordner aus.
- **Sind deine Fotos auf einer externen Festplatte?** Stecke sie ein. Sie erscheint in der Liste. Du kannst sie später wieder abziehen: LibrePhotos wartet auf sie und behält deine Fotos. Siehe [Windows](../installation/windows-standalone.md#photo-folder), [Mac](../installation/macos.md#photo-folder) und [Linux](../installation/linux.md#photo-folder).
- Auf dem Mac fragt dein Mac vielleicht, ob LibrePhotos den Ordner öffnen darf. Klicke dann auf **Erlauben**.
- Lässt sich ein Ordner nicht verwenden, sagt die Zeile unter dem Feld, warum: Er existiert nicht, sein Laufwerk ist nicht angeschlossen, LibrePhotos darf ihn nicht lesen, oder er gehört nicht zu den Ordnern, die LibrePhotos verwenden darf.

Klicke auf **Weiter**, und LibrePhotos beginnt, deine Fotos zu lesen. Bist du dir noch nicht sicher? **Ohne Ordner weiter** beendet die Fragen. Die erste Seite bietet dann **Meinen Fotoordner wählen** an. Du kannst auch später einen anderen Ordner wählen: unter **Einstellungen** bei **Konto und Fotoordner** ([Einstellungen](./settings/index.md#account-and-photo-folder)).

### Was zeigt die letzte Seite? {#done}

Wie du ein Foto findest, wie du LibrePhotos beim nächsten Mal öffnest und wie du dich anmeldest. Ohne Passwort steht dort, dass du auf diesem Computer keins brauchst. Je nach deiner ersten Antwort steht dort auch, wie du LibrePhotos auf deinem Handy öffnest oder wo du Konten für deine Familie anlegst. **Meine Fotos ansehen** öffnet deine Fotos.

![Die letzte Seite, Fertig: LibrePhotos liest deine Fotos. Ein Foto finden: Tippe ein, woran du dich erinnerst, zum Beispiel Hund am Strand. LibrePhotos wieder öffnen: Doppelklicke auf das LibrePhotos-Symbol auf deinem Desktop. Anmelden: Du brauchst auf diesem Computer kein Passwort. Eine Schaltfläche Meine Fotos ansehen.](/img/guide/setup-done.webp)

## Was sehe ich, während meine Fotos gelesen werden? {#while-your-photos-are-being-prepared}

<Since version="1.8.0" /> Deine Fotoseite zeigt von der ersten Sekunde an, was gerade passiert. Die Fotos erscheinen von selbst, während LibrePhotos sie liest. Du kannst das Fenster schließen: LibrePhotos liest trotzdem weiter.

![Die Fotoseite, während LibrePhotos die Fotos liest: Deine Fotos werden eingelesen. 21 von 38 Fotos sind gelesen. Die anderen erscheinen hier von selbst.](/img/guide/reading-your-photos.webp)

- **Deine Fotos werden vorbereitet**: LibrePhotos hat noch kein Foto gelesen. Beim ersten Mal lädt es außerdem herunter, was es braucht, um zu erkennen, was auf deinen Fotos zu sehen ist (etwa 650 MB, nur einmal). Die Seite zeigt, wie weit das ist.
- **Deine Fotos werden eingelesen**: Hier steht, wie viele Fotos von wie vielen gelesen sind. Die ersten erscheinen schon, während es weitergeht.
- **Das Laufwerk mit deinen Fotos ist nicht angeschlossen**: Stecke es ein und klicke auf **Erneut versuchen**. Ein Netzlaufwerk, das nicht antwortet, meldet dasselbe nach etwa 15 Sekunden.
- **Dein Fotoordner lässt sich nicht öffnen**: LibrePhotos darf ihn nicht lesen. Der Text darunter sagt dir, was du erlauben musst. Auf dem Mac findest du das zum Beispiel unter **Systemeinstellungen > Datenschutz & Sicherheit > Dateien und Ordner**.
- **Dein Fotoordner wurde nicht gefunden**: Diesen Ordner gibt es nicht, zum Beispiel weil er umbenannt wurde.
- **Deine Fotos konnten nicht gelesen werden**: Etwas ist schiefgelaufen. **Erneut versuchen** startet noch einmal.

![Die Fotoseite, wenn das Laufwerk nicht angeschlossen ist: Das Laufwerk mit deinen Fotos ist nicht angeschlossen. Stecke es ein oder wähle einen anderen Ordner. Eine Schaltfläche Erneut versuchen.](/img/guide/drive-not-connected.webp)

**Wann kann ich suchen?** Deine Fotos erscheinen zuerst. Die Suche nach dem, was auf ihnen zu sehen ist, etwa „Hund am Strand“, und nach Personen funktioniert, sobald LibrePhotos den Download hat, den es braucht. Der Text in Fotos wird zuletzt gelesen, nach und nach (siehe [Texterkennung](./text-recognition.md)). Bis dahin sagt die Suchseite, dass deine Fotos noch vorbereitet werden, und wie weit das ist. Ohne Internetverbindung sagt die Suchseite das und bietet **Erneut versuchen** an. Deine Fotos siehst du auf jeden Fall auf der Fotoseite.

Die anderen Seiten, etwa Videos, Alben und die Seite für Personen, sagen dasselbe, solange die ersten Fotos gelesen werden. Schau später wieder vorbei, wenn es fertig ist.

Bis 1.7.0 wartete das Lesen der Fotos auf den Download. Die Fotoseite zeigte währenddessen **Noch keine Fotos**, und neue Fotos erschienen erst nach dem Neuladen.

Fotografierst du RAW und JPEG, behält LibrePhotos die beiden Dateien einer Aufnahme als ein Foto zusammen, wenn sie im selben Ordner liegen und den gleichen Namen haben. Siehe [Stapel und Dateivarianten](./stacks-and-file-variants.md#rawjpeg-pairs).

## Was kann ich nach den Fragen tun? {#after-setup}

### Wie kommen neue Fotos hinein? {#how-to-start-a-scan}

<Since version="1.8.0" /> Kopiere sie in deinen Fotoordner. Nach etwa einer halben Minute erscheinen sie von selbst. Du musst nichts anklicken. Auf einem Netzlaufwerk kann es einige Stunden dauern, siehe [Wie schnell das geht](./auto-scan.md#by-themselves-places). Das ist in den Programmen für Windows und Mac eingeschaltet. Fotos, die du in deinem Ordner verschiebst, umbenennst oder löschst, werden ebenfalls von selbst bemerkt. Ein Foto, das du aus deinem Ordner löschst, wird als [fehlend](./missing-photos.md) markiert. Es bleibt in LibrePhotos mit seinen Alben und Personen, bis du es entfernst. Siehe [Neue Fotos von selbst](./auto-scan.md#by-themselves).

Willst du nicht warten? Öffne **Bibliothek** im Menü hinter der runden Schaltfläche mit deinen Initialen. Klicke in der Zeile **Bibliothek scannen** auf **Jetzt nach neuen Fotos suchen**. Hat ein Administrator das automatische Erscheinen neuer Fotos ausgeschaltet, heißt die Schaltfläche **Scannen**. Dann klickst du darauf, nachdem du Fotos hinzugefügt hast. Der Pfeil daneben öffnet **Erneut scannen**. Das liest jedes Foto noch einmal ein und dauert viel länger. Mehr dazu auf der Seite [Bibliothek](./library.md).

### Wie bleibe ich angemeldet? {#staying-signed-in}

<Since version="1.5.0" /> Das ist für dich, wenn du dich mit einem Passwort anmeldest. Auf der Anmeldeseite steht unter dem Passwortfeld das Kästchen **Angemeldet bleiben**.

- <Since version="1.9.0" /> Es ist angekreuzt: Dieser Browser hält dich 30 Tage lang angemeldet, auch nach einem Neustart. Die Seite zeigt an, für wie viele Tage.
- Nimm das Häkchen auf einem gemeinsam genutzten Computer weg. Dann wirst du abgemeldet, wenn du den Browser schließt, spätestens aber nach 7 Tagen.
- Die Fragen nach der Installation melden dich an, als wäre es angekreuzt.
- **Abmelden** im Menü hinter der runden Schaltfläche mit deinen Initialen beendet eine gemerkte Anmeldung in diesem Browser sofort.
- Eine gemerkte Anmeldung verlängert sich nicht, wenn du sie benutzt. Nach den 30 Tagen meldest du dich erneut an.
- Manche Browser stellen beim Start deine letzte Sitzung wieder her und halten dich angemeldet, auch ohne **Angemeldet bleiben**. Das ist eine Einstellung des Browsers.
- Single Sign-on (die Schaltflächen unter „oder“) funktioniert immer wie eine Anmeldung ohne **Angemeldet bleiben**.

### Wie ändere ich mein Bild? {#how-to-change-your-avatar}

Öffne **Profil** im Menü hinter der runden Schaltfläche mit deinen Initialen. Klicke neben deinem Bild auf **Foto ändern**. Wähle **Bild hochladen**, um eine Datei von deinem Computer auszusuchen, oder **Aus einem Gesicht wählen**, um vom Gesicht einer deiner Personen auszugehen. Du kannst das Bild noch verschieben und vergrößern. Klicke auf **Hochladen**, um es zu speichern.

<Since version="1.4.0" /> Bis 1.3.0 konnte ein Bild nur aus einer Datei auf deinem Computer stammen.

## Für Administratoren {#administrators}

### Der Fotoordner in Docker {#docker-photo-folder}

In Docker liegen deine Fotos unter `/data`, es sei denn, du hast die Standard-`docker-compose.yml` geändert. Das ist der Ordner, den du als `scanDirectory` in deiner `.env`-Datei einträgst.

<Since version="1.8.0" /> In Docker erscheinen neue Fotos bei einer Neuinstallation von selbst. Nach einem Update von 1.7.0 oder älter schalte unter **Administration > Seiteneinstellungen** den Punkt **Neue Fotos erscheinen von selbst** ein.

Auf einem Server wird die erste Person, die die Seite öffnet, zum Administrator. Beantworte die Fragen deshalb direkt nach der Installation.

### Fotoordner mehrerer Personen {#understanding-scan-directories}

- Nur ein Administrator kann den Fotoordner eines Benutzers wählen oder ändern, auch den eigenen. Andere Benutzer können ihren Ordner nicht selbst ändern.
- Jeder Benutzer braucht einen eigenen Ordner. Er darf nicht gleich dem Ordner eines anderen Benutzers sein, nicht innerhalb davon liegen und nicht darüber. Um dieselben Fotos mehreren Benutzern zu zeigen, [teile sie](./sharing.md) stattdessen.
- Bekommen auch andere Personen ein Konto, wähle einen Ordner, der nur dir gehört, zum Beispiel `/data/heinz` (lege ihn vorher auf dem Host an). Verwendet dein Konto `/data` selbst, kann niemand sonst einen Ordner darunter bekommen. Siehe [Benutzer verwalten](./managing-users.md).
- Jeder Benutzer kann sein eigenes Nextcloud-Konto verbinden, siehe [unten](#how-to-import-photos-from-an-external-nextcloud-instance).

### Den Fotoordner einer Person ändern {#how-to-change-your-scan-directory}

Öffne **Administration > Benutzer**, klicke neben dem Benutzer auf **Bearbeiten** und lege den Fotoordner fest. <Since version="1.8.0" /> Administratoren können ihren eigenen Ordner auch unter **Einstellungen > Konto und Fotoordner** ändern.

### Was die letzte Seite auf einem Server verlinkt {#server-defaults}

| Was | Standard | Wo du es änderst |
|---|---|---|
| Uploads im Browser | an <Since version="1.9.0" />, außer [`allowUpload`](../installation/environment-variables.md) sagt etwas anderes | **Seiteneinstellungen > Uploads erlauben** |
| Personen können sich selbst registrieren | aus | **Seiteneinstellungen** |
| Wie stark LibrePhotos arbeiten darf | **Ausgewogen**: die Hälfte der Kerne, höchstens vier Worker | **Seiteneinstellungen > Parallele Worker**, siehe [Begrenzung von CPU- und Speichernutzung](../installation/cpu-and-memory.md) |
| Zeitzone des ersten Kontos <Since version="1.9.0" /> | die deines Browsers | **Einstellungen > Fotos**, siehe [Zeitzone](./settings/index.md#metadata-options) |
| Fehlerberichte | bleiben auf deinem Computer oder Server, nichts wird gesendet | **Fehlerberichte senden**, siehe [Fehlerberichte](./error-reporting.md) |

Mit **Parallele Worker** auf **Sanft** gibt es nur einen Worker. Deshalb können die Fotos warten, bis der erste Download fertig ist. Die Seite zeigt dann den Download.

### Wie lange eine Anmeldung gilt {#sign-in-lifetimes}

Ein Administrator kann beide Laufzeiten von [Angemeldet bleiben](#staying-signed-in) ändern oder das Kästchen entfernen. Dafür gibt es `REFRESH_TOKEN_DAYS` und `REMEMBER_ME_DAYS` (siehe [Anmeldesitzungen](../installation/sign-in-and-security.md#sign-in-sessions)).

### Fotos von einem Nextcloud-Server {#how-to-import-photos-from-an-external-nextcloud-instance}

Der Nextcloud-Bereich auf der Seite **Bibliothek** ist ausgeblendet, bis ein Administrator unter **Administration > Seiteneinstellungen** den Punkt **Nextcloud-Integration aktivieren** einschaltet (siehe [Bibliotheksverwaltung](./library.md#enabling-the-integration)).

Trage die Serveradresse, den Benutzernamen und das App-Passwort ein. Sobald die Verbindung funktioniert, wird die Anzeige **Status** oben im Bereich grün und zeigt *Verbunden*. Klicke neben **Nextcloud-Scan-Verzeichnis** auf **Durchsuchen**, um einen Ordner in deinem Nextcloud-Konto auszuwählen. Klicke dann unten im Bereich auf die blaue Schaltfläche **Scannen** (die mit dem Nextcloud-Symbol). LibrePhotos kopiert die Fotos, Videos, RAW-Dateien und XMP-Sidecar-Dateien dieses Ordners auf seine eigene Festplatte und liest sie wie die Fotos in einem Ordner.

### Bis 1.7.0 {#before-1-8-0}

Die Fragen bestanden aus fünf Schritten: **Konto**, **Einstellungen**, **Fehler**, **Bibliothek** und **Workers**. Sie fragten nach einem Benutzernamen, einer E-Mail-Adresse und dem Namen. Sie endeten, wenn die Seite nach dem Anlegen des Kontos neu geladen wurde. Aktualisierst du, während sie offen sind, fragt LibrePhotos als Nächstes nach dem Ordner, oder die erste Seite bietet **Meinen Fotoordner wählen** an.
