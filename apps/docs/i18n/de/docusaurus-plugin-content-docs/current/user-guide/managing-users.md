---
title: "Mehrere Benutzer verwalten"
description: "In diesem Dokument erkläre ich, wie du Benutzer verwaltest"
sidebar_position: 21
---

### Benutzer verwalten {#manage-user}

Klicke auf deinen Avatar → Administration, um zu deiner Benutzerverwaltung zu gelangen.

Die Benutzerverwaltung steht unten auf der Seite, über den Worker-Protokollen.

Du kannst die Benutzer deiner Installation anlegen, löschen und verwalten. Du kannst das Scan-Verzeichnis, das Passwort, den Namen und die E-Mail-Adresse eines Benutzers ändern.

<Since version="1.8.0" /> Wenn du die Windows- oder Mac-App [ohne Passwort](./other-devices.md#without-a-password) benutzt, bittet LibrePhotos dich, zuerst eines für dich selbst zu wählen, bevor du einen zweiten Benutzer anlegen kannst.

<Since version="1.8.0" /> Wenn du hier das Passwort eines Benutzers festlegst, wird er überall auf einmal abgemeldet und meldet sich mit dem neuen Passwort wieder an. Dein eigenes Passwort und deine eigene E-Mail-Adresse änderst du in deinem Profil, mit deinem aktuellen Passwort, nicht hier. Dasselbe geschieht, wenn ein Benutzer sein eigenes Passwort in seinem Profil ändert (seine anderen Sitzungen enden, und der Browser, den er benutzt hat, bekommt eine neue Anmeldung), wenn jemand einen Link zum Zurücksetzen des Passworts benutzt und wenn sich das Passwort auf irgendeine andere Weise ändert, auch mit `manage.py changepassword`. Das Passwort festzulegen, das ein Benutzer schon hat, ändert nichts. Ein Containerstart, der `createadmin --update` mit demselben `ADMIN_PASSWORD` ausführt, meldet also niemanden ab. Eine E-Mail-Adresse, die du hier festlegst, gilt für Single Sign-on als vertrauenswürdig, siehe [Welchen Adressen vertraut wird](./settings/single-sign-on.md#which-addresses-are-trusted). Wenn der Benutzer gelöscht wurde, während du ihn bearbeitet hast, antwortet das Speichern, dass es den Benutzer nicht mehr gibt, statt das Konto zurückzubringen.

<Since version="1.8.0" /> In der Django-Administration (`/api/django-admin/`) kann man keine Benutzer hinzufügen. Der Passwort-Hash eines Benutzers und **Email trusted** (E-Mail vertrauenswürdig) werden nur zum Lesen gezeigt. Staff-Konten (Mitarbeiter), die keine Superuser sind, können einen Superuser weder öffnen noch ändern noch löschen. Nur ein Superuser kann **Superuser status** (Superuser-Status), **Staff status** (Staff-Status), Gruppen und Rechte eines Benutzers ändern, und nur ein Superuser kann Gruppen hinzufügen, ändern oder löschen. Wenn du dort einen Benutzer speicherst, werden nur die Felder geschrieben, die du geändert hast, und eine E-Mail-Adresse, die du dort änderst, gilt für Single Sign-on als vertrauenswürdig. Fehlgeschlagene Anmeldungen bei der Django-Administration zählen wie fehlgeschlagene Anmeldungen bei LibrePhotos. Die Seite **Change password** (Passwort ändern) der Django-Administration begrenzt falsche alte Passwörter wie das Profil und meldet dich überall sonst ab, sobald sich das Passwort geändert hat.

<Since version="1.8.0" /> Fotos, Personen, Meine Alben (**Album users**) und Ereignisse (**Album autos**) sind in der Django-Administration nur zum Lesen da, wie es Jobs schon waren: Du kannst sie auflisten, filtern, öffnen und löschen, und **Deduplicate faces** (Gesichter deduplizieren) läuft weiter auf ausgewählten Fotos, aber du kannst dort keine hinzufügen oder ändern. Bis 1.7.0 speicherten ihre Formulare die ganze Zeile so, wie sie beim Öffnen der Seite war, sodass das Speichern ohne Meldung rückgängig machte, was ein Scan, ein Worker oder eine andere Person in der Zwischenzeit geändert hatte. Ändere sie in LibrePhotos selbst. Wenn du eines in der Django-Administration löschst, wird die Zeile entfernt und synchronisierte Apps erfahren davon, wie bisher. Die Datei eines Fotos auf der Festplatte wird dabei nicht gelöscht.

<Since version="1.5.0" /> Der Kreispfeil neben dem Scan-Verzeichnis eines Benutzers scannt die Bibliothek dieses Benutzers sofort, derselbe Scan wie die Schaltfläche **Scannen** auf seiner Seite Bibliothek: Der Job gehört ihm und steht in seiner Jobliste. Während er läuft, zeigt der Pfeil seinen Fortschritt. Wenn du also das Scan-Verzeichnis eines Benutzers korrigiert hast, kannst du es scannen, ohne dich als er anzumelden. Auf deiner eigenen Seite Bibliothek führt **Fotoordner in der Administration ändern** unter **Bibliothek scannen** zu dieser Tabelle. <Since version="1.8.0" /> Bis 1.7.0 hieß dieser Link **Scan-Verzeichnisse in der Administration ändern**.

**Bitte beachte:**
In LibrePhotos ist das Dateisystem die maßgebliche Quelle für die Ordnung der Fotos. Das heißt, die Ordnerstruktur bestimmt, wie Fotos in der Anwendung gruppiert werden und wie man darauf zugreift.

Um Benutzer und ihre Fotosammlungen zu trennen, lege für jeden Benutzer einen Unterordner in dem Ordner an, den du in deiner `.env`-Datei als `scanDirectory` festgelegt hast, dem Ordner, den LibrePhotos als `/data` einbindet. In LibrePhotos erscheinen sie als `/data/user1`, `/data/user2` usw., und das ist der Pfad, den du jedem Benutzer als Scan-Verzeichnis zuweist. Lege die Ordner an, bevor du sie zuweist: LibrePhotos akzeptiert nur Verzeichnisse, die unter `/data` schon existieren. So ist sichergestellt, dass Benutzer nur die Fotos in ihren eigenen Verzeichnissen sehen und mit ihnen arbeiten.

<Since version="1.5.0" /> Du kannst so einen Ordner im Dialog zum Bearbeiten des Benutzers anlegen: Wähle den Ordner, in dem er liegen soll, klicke über der Ordnerliste auf **Neuer Ordner**, tippe seinen Namen und drücke Enter. Der neue Ordner ist sofort als Scan-Verzeichnis gewählt. Nur Admins können Ordner anlegen, nur innerhalb von `/data`, und ein Name darf weder `/` noch `\` enthalten, weder `.` noch `..` sein, noch ein Name sein, den Windows ablehnt (zum Beispiel `CON` oder `a:b`). Wenn LibrePhotos nicht in den Ordner schreiben darf, sagt der Dialog das. Lege den Ordner dann auf dem Host an.

### Benutzernamen {#usernames}

Groß- und Kleinschreibung spielt in einem Benutzernamen keine Rolle: `Anna` und `anna` sind derselbe Name. Die Leute melden sich mit ihrem Namen in beliebiger Schreibweise an, im Web, in den Handy- und Desktop-Apps, mit Basic Auth und in der Django-Administration.

<Since version="1.8.0" /> Neue Namen werden in Kleinbuchstaben gespeichert, egal wie das Konto angelegt wird: Ersteinrichtung, Selbstregistrierung, **Benutzer erstellen** in der Administration, `createadmin`, `createuser` und die erste Anmeldung über Single Sign-on. Ein Name, den ein anderes Konto in anderer Schreibweise hat, wird als schon vergeben abgelehnt, auch wenn du einen Benutzer umbenennst. Eine Anmeldung über Single Sign-on, deren Name vergeben ist, bekommt ein Konto mit einem anderen Namen und wird nie wegen ihres Namens mit dem bestehenden Konto verbunden. Das Umbenennen von `Anna` in `anna` funktioniert. Konten, deren Namen Großbuchstaben haben, behalten sie, bis du sie umbenennst. Andere Änderungen an so einem Benutzer zu speichern, ändert den Namen nicht.

#### Mit deinem Namen anmelden {#sign-in-name}

<Since version="1.8.0" /> Die Ersteinrichtung fragt nur nach einem Namen und macht daraus den Benutzernamen, siehe [Wie heißt du?](./first-steps.md#name). Auf der Anmeldeseite kannst du beides eintippen: `heinz` oder `Heinz Müller`, in beliebiger Schreibweise. Das funktioniert für jedes Konto mit einem Vor- oder Nachnamen, auch in den Apps und mit Basic Auth. Ein Benutzername kommt immer zuerst. Wenn zwei Konten denselben Namen haben, zum Beispiel Vater und Sohn, entscheidet das Passwort. Sind auch ihre Passwörter gleich, oder haben mehr als zwei Konten den Namen, meldet der Name niemanden an, und jeder von ihnen benutzt den Benutzernamen. Der vollständige Name zählt, nicht Teile davon. Ein Admin sieht jeden Benutzernamen in der Administration unter **Benutzer**.

#### Namen, die sich nur in der Groß- und Kleinschreibung unterscheiden {#names-that-differ-only-in-case}

Bis 1.7.0 wurde nur der genaue Name verglichen, sodass zwei Konten Namen haben konnten, die sich nur in der Groß- und Kleinschreibung unterscheiden, und das mit Großbuchstaben konnte sich im Web nicht mehr anmelden. Wenn dein Server zwei solche Konten hat, können sich nach dem Upgrade beide wieder anmelden:

- Der genaue Name wird zuerst nachgeschlagen, jeder von ihnen kommt also in sein eigenes Konto, wenn er seinen Namen so tippt, wie er in der Administration gezeigt wird.
- Passt das Passwort nicht zu diesem Konto, wird es bei den anderen Konten desselben Namens versucht, zuerst bei dem mit Kleinbuchstaben und dann bei dem ältesten. So kommen beide mit jeder Schreibweise hinein, solange ihre Passwörter verschieden sind.

Nichts wird zusammengeführt oder umbenannt. Benenne eines der beiden um, um die Verwirrung zu beenden.

<Since version="1.8.0" /> Eine öffentliche Seite (`/public/Anna`) öffnet sich mit dem Namen in beliebiger Schreibweise, sodass ein Link, der mit Großbuchstaben oder in Kleinbuchstaben kopiert wurde, dieselben Fotos zeigt. Haben zwei Konten solche Namen, zeigt `/public/Anna` die Fotos des Kontos, das genau `Anna` heißt, und `/public/anna` die von `anna`. Ein Name ohne genaue Übereinstimmung öffnet das Konto mit Kleinbuchstaben, dann das älteste. Deaktivierte Konten werden übersprungen, und es werden nur öffentliche Fotos gezeigt. Bis 1.7.0 änderte die Web-App den Namen in Kleinbuchstaben, bevor sie die Seite abrief, sodass die öffentliche Seite eines Kontos mit Großbuchstaben im Namen leer war.

<Since version="1.8.0" /> `manage.py createuser <name> <email> --update` setzt das Passwort des Kontos, das genau so heißt, wie du es getippt hast, und erst dann das eines anderen Kontos dieses Namens in anderer Schreibweise. Bis 1.7.0 schlug es den Namen in Kleinbuchstaben nach, es konnte also das Passwort eines anderen Kontos ändern als des Kontos, das du genannt hast.

<Since version="1.8.0" /> `manage.py createadmin <name> <email> --update` macht dasselbe für einen Superuser und wählt weiterhin einen Superuser vor einem Konto, das keiner ist. Bis 1.7.0 schlug es den Namen in Kleinbuchstaben nach, es konnte also bei zwei Superusern das Passwort eines anderen Kontos ändern als des Kontos, das du genannt hast.

<Since version="1.8.0" /> Ein Album-Link auf einer öffentlichen Seite (`/public/Anna?album=...`) öffnet das Album mit dem Namen in beliebiger Schreibweise. Haben zwei Konten solche Namen, öffnet sich das Album nur auf der Seite des Kontos, dem es gehört. Die Überschrift **Meine öffentlichen Fotos** und die Aktionen für deine eigenen Fotos verlangen weiterhin, dass die Adresse deinen Benutzernamen genau schreibt, da ein anderes Konto denselben Namen in anderer Schreibweise haben kann. Bis 1.7.0 verglich auch der Album-Teil den Namen genau, sodass ein Link in anderer Schreibweise die öffentlichen Fotos statt des Albums zeigte.

### Das Scan-Verzeichnis eines Benutzers ändern {#changing-a-users-scan-directory}

<Since version="1.8.0" /> Die Ordnerliste im Dialog zum Bearbeiten öffnet sich bis zum aktuellen Ordner des Benutzers und bietet weiter jeden anderen Ordner an, den du wählen darfst, auch wenn der aktuelle weg ist, zum Beispiel weil seine Festplatte nicht angeschlossen ist. Der Dialog kann gespeichert werden, während der Ordner weg ist, solange du ihn nicht änderst. Bis 1.7.0 zeigte die Liste nur den aktuellen Ordner und die Ordner darin. Ein anderer Ordner musste getippt werden.

<Since version="1.5.0" /> Wenn du einen Benutzer auf einen anderen Ordner verweist, bleiben seine Fotos aus dem alten Ordner seine: Nichts geht an einen anderen Benutzer. Der Dialog zum Bearbeiten zählt die Fotos des Benutzers außerhalb des neuen Ordners und fragt, was damit geschehen soll, bevor du speicherst:

- **In der Bibliothek von _Benutzer_ behalten** (der Standard): Nichts ändert sich, wie bisher.
- **In den Papierkorb von _Benutzer_ verschieben**: Nach dem Speichern verschiebt ein Job (Fotos außerhalb der Bibliothek in den Papierkorb verschieben, in der Jobliste zu sehen) sie in den Papierkorb des Benutzers. Die Dateien auf der Festplatte werden nicht angefasst, und der Benutzer kann die Fotos aus dem Papierkorb wiederherstellen, bis er geleert wird. Die Schaltfläche Speichern wird rot und sagt, wie viele Fotos sie verschiebt.

Fotos im Upload-Ordner des Benutzers, in seinen weiteren [Bibliotheksordnern](#several-library-folders-per-user) und Kopien aus seiner Nextcloud zählen als innerhalb. Wenn das Scan-Verzeichnis eines anderen Benutzers dieselben Dateien enthält, fügt der nächste Scan dieses Benutzers sie seiner eigenen Bibliothek hinzu.

Scan-Verzeichnisse verschiedener Benutzer dürfen sich nicht überschneiden. Jedes Foto gehört genau einem Benutzer, deshalb lehnt LibrePhotos ein Scan-Verzeichnis ab, das dasselbe wie das Scan-Verzeichnis eines anderen Benutzers ist, darin liegt oder darüber liegt, und nennt den Benutzer, mit dem es sich überschneidet. Insbesondere: Sobald ein Benutzer `/data` selbst scannt, kann kein anderer Benutzer einen Ordner unter `/data` bekommen. Gib also jedem Benutzer einen eigenen Ordner, auch dem Admin. Installationen, die schon überlappende Scan-Verzeichnisse haben, funktionieren weiter, und diese Benutzer können weiter bearbeitet werden. Nur das Ändern eines Scan-Verzeichnisses auf eines, das sich überschneidet, wird abgelehnt. Zwei Benutzer, deren Scan-Verzeichnisse sich überschneiden, bekommen von einer Datei, die beide scannen, jeder sein eigenes Foto, mit eigenen Vorschaubildern und Gesichtsausschnitten. <Since version="1.4.0" /> Bis 1.3.0 teilte sich das Foto des zweiten Benutzers einen internen Schlüssel mit dem Foto des ersten Benutzers, sodass einem von beiden ein eigenes Foto verweigert werden oder er die Drehung des anderen sehen konnte. LibrePhotos 1.4.0 repariert diese Fotos einmal beim Start und kopiert ihre Vorschaubilder und Gesichtsausschnitte. Der erste Start dauert deshalb etwas länger, und der Ordner mit den Vorschaubildern wächst um diese Kopien.

Wenn dein Admin-Konto schon `/data` scannt und du weitere Benutzer hinzufügen willst, verschiebe die Fotos des Admins in einen Unterordner wie `/data/admin`, lege ihn als Scan-Verzeichnis des Admins fest und führe einen Scan aus. Die verschobenen Fotos werden über ihren Inhalt ihren bestehenden Einträgen zugeordnet, Bewertungen, Gesichter und Alben bleiben also erhalten. Siehe [Fehlende Fotos](./missing-photos.md), wie diese erneute Zuordnung funktioniert.

<Since version="1.8.0" /> **Diesen Ordner nicht mehr verwenden** unter der Ordnerliste im Dialog zum Bearbeiten nimmt dem Benutzer den Ordner weg, sobald du speicherst. Die Fotos, die LibrePhotos schon zeigt, bleiben in seiner Bibliothek, und nichts im Ordner wird gelöscht. Aber LibrePhotos sucht dort nicht mehr nach neuen Fotos, und der Benutzer kann nichts hochladen. Ein Scan, der in diesem Moment läuft, importiert nichts mehr. Ein Benutzer mit [weiteren Bibliotheksordnern](#several-library-folders-per-user) muss diese zuerst aufgeben. Ein Admin findet dieselbe Schaltfläche für seinen eigenen Ordner unter **Einstellungen → Konto und Fotoordner**. Bis 1.7.0 konnte ein Ordner nur durch einen anderen ersetzt werden.

### Mehrere Bibliotheksordner pro Benutzer {#several-library-folders-per-user}

<Since version="1.5.0" /> Die Bibliothek eines Benutzers kann mehr als einen Ordner umfassen, zum Beispiel einen eigenen Ordner und einen gemeinsamen Familienordner oder eine zweite Festplatte. Das Scan-Verzeichnis bleibt der Hauptordner des Benutzers (Uploads landen darunter, außer es ist ein Upload-Ordner festgelegt). Weitere Ordner fügst du im Dialog zum Bearbeiten des Benutzers hinzu, unter **Bibliotheksordner**:

1. Öffne den Benutzer in der Administration und klicke unter **Bibliotheksordner** auf **Ordner hinzufügen**.
2. Wähle einen Ordner im Baum (oder tippe seinen Pfad) und klicke auf **Ordner hinzufügen**. Er muss unter `/data` schon existieren.
3. Führe einen Scan aus: Von da an liest jeder Scan alle Ordner der Bibliothek.

Dieselbe Liste steht auf der Seite **Bibliothek** dieses Benutzers. Als Admin kannst du dort deine eigenen Ordner hinzufügen und entfernen. Das Hinzufügen oder Entfernen eines Ordners im Dialog gilt sofort, ohne **Speichern**.

Die Regeln für Scan-Verzeichnisse gelten für jeden Bibliotheksordner: Ein Ordner darf nicht derselbe wie ein Ordner der Bibliothek eines anderen Benutzers sein (Scan-Verzeichnis, Upload-Ordner oder ein weiterer Ordner), nicht darin und nicht darüber liegen, und der Fehler nennt den Benutzer, mit dem es sich überschneidet. Auch innerhalb einer Bibliothek dürfen sich Ordner nicht überschneiden: Ein Ordner innerhalb des Scan-Verzeichnisses ist schon Teil der Bibliothek. Ein Scan-Verzeichnis, das einen der weiteren Ordner des Benutzers enthalten würde, wird abgelehnt, bis du diesen Ordner entfernst.

<Since version="1.8.0" /> Die Regeln gelten auch, wenn zwei Admins gleichzeitig Ordner ändern: Die Prüfung und die Änderung laufen nacheinander, sodass die zweite Änderung abgelehnt wird, wenn sie mit der ersten kollidiert. Bis 1.7.0 konnten zwei Änderungen im selben Moment beide durchgehen und zwei Benutzer mit überlappenden Ordnern zurücklassen.

**Entfernen…** im Menü eines Ordners nimmt ihn aus der Bibliothek. Seine Dateien bleiben auf der Festplatte, und seine Fotos bleiben die des Benutzers, außerhalb der Bibliothek. Hake **Außerdem seine _N_ Fotos in den Papierkorb von _Benutzer_ verschieben** an, um sie gleich danach in den Papierkorb zu verschieben, wie wenn sich das Scan-Verzeichnis ändert. Der Hauptordner wird hier nicht entfernt: Wähle im Dialog zum Bearbeiten einen anderen Fotoordner oder **Diesen Ordner nicht mehr verwenden**, sobald die weiteren Ordner entfernt sind.

<Since version="1.8.0" /> Während seine Fotos in den Papierkorb verschoben werden, wird jedes noch einmal geprüft: Wenn du in der Zwischenzeit den Ordner wieder hinzufügst, das Scan-Verzeichnis zurücksetzt oder Fotos in die Bibliothek verschiebst, bleiben diese Fotos. Auch ein Foto, das in diesem Moment in einen anderen Ordner verschoben wird, bleibt unberührt. Das Ergebnis des Jobs in der Jobliste sagt, wie viele Fotos in den Papierkorb gingen (`trashed_count`) und wie viele noch außerhalb der Bibliothek sind (`still_outside_count`). Bis 1.7.0 kam jedes Foto in den Papierkorb, das außerhalb war, als der Job startete.

<Since version="1.8.0" /> Ein Scan, der läuft, wenn du das Scan-Verzeichnis, den Upload-Ordner oder die Bibliotheksordner eines Benutzers änderst, importiert nichts aus einem Ordner, der nicht mehr in der Bibliothek ist. Der Eintrag des Scans in der Jobliste sagt dann, wie viele Dateien er aus diesem Grund nicht importiert hat. Bis 1.7.0 importierte er die Dateien, die er im alten Ordner schon gefunden hatte.

Ein Ordner, der nicht gelesen werden kann (eine abgezogene Festplatte), wird als **Nicht gefunden** gezeigt und von Scans übersprungen. Seine Fotos werden nicht als fehlend markiert.

Jeder Benutzer kann auch Unterordner aus seiner eigenen Bibliothek ausschließen, auf der Seite **Bibliothek**. Siehe [Unterordner ausschließen](./library.md#leaving-subfolders-out).

Damit mehrere Benutzer dieselben Fotos sehen, behalte die Fotos in der Bibliothek eines Benutzers und teile sie von dort aus: Alben und einzelne Fotos können mit anderen Benutzern der Installation geteilt werden, siehe [Teilen](./sharing.md). [Fotos in einer Familie teilen](./sharing.md#sharing-photos-in-a-family) vergleicht die Einrichtungen, die ein Haushalt verwenden kann.

Die Anwendung speichert Metadaten (z. B. Tags, Alben, Gesichtserkennungsdaten) zwar pro Benutzer in ihrer Datenbank, schränkt aber den Zugriff auf die Fotos selbst nicht von sich aus ein. Zugriffsrechte müssen über das Dateisystem und die Pfade verwaltet werden.

Die Trennung hält die Fotos auch nicht „privat“, denn der Admin des Host-Systems kann alle Bilder sehen.

## Einen Benutzer löschen {#deleting-a-user}

Das rote Papierkorb-Symbol in der Zeile eines Benutzers löscht dieses Konto. Admin-Konten können nicht gelöscht werden, deshalb ist das Symbol bei ihnen ausgegraut.

Das Löschen eines Benutzers entfernt das Konto, sodass er sich nicht mehr anmelden kann, aber es entfernt nicht die Bibliothek des Benutzers. Seine Fotos, Alben, Tags und Stapel bleiben in der Datenbank und werden einem deaktivierten Platzhalterkonto namens `deleted` übergeben, das sich nicht anmelden kann und in der Administration nicht aufgelistet wird. Nichts wird von der Festplatte entfernt: Die Originaldateien und ihre Vorschaubilder bleiben, wo sie sind. Wenn die Fotos auch verschwinden sollen, müssen sie aus der Bibliothek dieses Benutzers gelöscht werden, solange das Konto noch existiert (siehe [Papierkorb](./trash.md)).

Seit 1.3.0 schaltet das Löschen eines Benutzers auch alles von ihm aus, was Leute ohne Konto öffnen konnten: öffentliche Albumlinks, Fotolinks und öffentliche Fotos. Diese Links funktionieren für niemanden mehr, der sie öffnet. Niemand kann sich als `deleted` anmelden, also könnte sie später auch niemand mehr ausschalten. Links, die bei Benutzern eingeschaltet blieben, die mit einer älteren Version gelöscht wurden, werden ausgeschaltet, wenn du auf 1.3.0 aktualisierst. <Since version="1.8.0" /> Das schließt einen Link ein, den der Benutzer einschaltet, während das Löschen noch läuft.

<Since version="1.8.0" /> Einen Benutzer mit vielen Fotos zu löschen dauert eine Weile. Legt der Benutzer währenddessen einen Stapel an, benennt ein Gesicht oder zeichnet eines ein, zum Beispiel auf einem anderen Gerät, wartet diese Anfrage auf das Löschen und meldet ihn dann ab, statt mit einem Serverfehler zu scheitern. Der Stapel oder der Name geht entweder mit dem Rest der Bibliothek an `deleted` oder wird nicht gespeichert. Ein Gruppieren seiner Gesichter, das nach dem Löschen endet, hört als abgebrochen auf, nicht als fehlgeschlagen.

Alben und Fotos, die der Benutzer mit anderen Benutzern der Installation geteilt hat, bleiben geteilt. Diese Benutzer sehen sie weiter, jetzt im Besitz von `deleted`. Fotos, die andere Benutzer mit dem gelöschten Benutzer geteilt haben, werden aus den Alben des gelöschten Benutzers genommen, damit die Leute, mit denen diese Alben geteilt sind, sie später nicht öffnen können. Die Fotos bleiben in den Bibliotheken ihrer Besitzer.

Ein Benutzer, der nach einem anderen gelöscht wird, kann ein Album oder einen Tag mit demselben Namen haben wie eines, das `deleted` schon hat. Zwei Alben werden nie zu einem vermischt, sodass niemand die Fotos eines Benutzers über die Freigaben des anderen sieht:

- Ein Album, das der Benutzer gemacht hat, bekommt seinen Benutzernamen an den Titel gehängt, zum Beispiel `Holiday (bob)`, und behält seine Fotos und die Benutzer, mit denen es geteilt ist.
- Ein erzeugtes Album (ein Ereignis, ein Kalendertag, ein Ort oder ein Ding) wird verworfen. Seine Fotos bleiben erhalten.
- Ein Tag wird mit dem Tag desselben Namens zusammengeführt. Tags werden mit niemandem geteilt.

<Since version="1.8.0" /> Du kannst beliebig viele Benutzer nacheinander löschen. In 1.7.0 konnte nur der erste Benutzer gelöscht werden, dessen Fotos auf Gesichter gescannt worden waren: Jeder spätere antwortete mit einem Fehler und blieb, auch wenn der erste mit einer älteren Version gelöscht worden war. Nichts ging verloren, und das erneute Löschen des Benutzers funktioniert nach dem Update. Die Gesichter aller gelöschten Benutzer bleiben bei ihren Fotos.

Zwei gelöschte Benutzer können Fotos derselben Datei gehabt haben, zum Beispiel wenn der Ordner eines gelöschten Benutzers einem neuen Benutzer gegeben wurde, der später auch gelöscht wird. Beide Fotos bleiben, jedes mit seiner eigenen Bildbeschreibung, seinen Personen und Freigaben, und alle, mit denen ein Foto geteilt ist, sehen und laden weiter dieselbe Datei.

## Upload-Ordner {#upload-folder}

Fotos, die über die Weboberfläche hochgeladen oder von der Handy-App gesichert werden, werden in einen Ordner `uploads` im Scan-Verzeichnis des Benutzers geschrieben: `/data/user1/uploads/web/`. Der Dialog zum Bearbeiten des Benutzers in der Administration zeigt den Ordner, in dem Uploads unter dem Scan-Verzeichnis landen.

Seit 1.3.0 kannst du die Uploads eines Benutzers woandershin legen: Wähle im Feld **Upload-Ordner** desselben Dialogs einen Ordner. Er wird wie ein Scan-Verzeichnis geprüft: Er muss unter `/data` schon existieren, und er darf nicht innerhalb, oberhalb oder derselbe sein wie das Scan-Verzeichnis oder der Upload-Ordner eines anderen Benutzers. Ein Ordner innerhalb des eigenen Scan-Verzeichnisses des Benutzers ist in Ordnung. Hochgeladene Fotos werden in die Bibliothek des Hochladenden gescannt, ein Upload-Ordner zählt also als Teil der Dateien dieses Benutzers: Dieselbe Regel lehnt auch ein Scan-Verzeichnis ab, das innerhalb, oberhalb oder dasselbe wie der Upload-Ordner eines anderen Benutzers ist, und der Fehler nennt den Benutzer und ob es sich mit seiner Bibliothek oder seinem Upload-Ordner überschneidet. Wie bei Scan-Verzeichnissen bleibt ein Wert, der sich schon überschneidet, erhalten, wenn du den Benutzer speicherst, ohne ihn zu ändern. Uploads gehen dann nach `<upload folder>/web/`. Leere das Feld, um zur Vorgabe zurückzukehren.

Hochgeladene Fotos gehören immer dem Benutzer, der sie hochgeladen hat. Liegt der Upload-Ordner außerhalb des Scan-Verzeichnisses des Benutzers, erscheinen die Fotos trotzdem in seiner Bibliothek, aber ein Scan des Scan-Verzeichnisses schaut nicht in diesen Ordner, und die Ordneransicht listet ihn nicht auf.

<Since version="1.8.0" /> Darf LibrePhotos nicht in den Upload-Ordner schreiben, weil er schreibgeschützt ist oder einem anderen Systembenutzer gehört, endet ein Upload mit einer Meldung, die das sagt: Ein Administrator sieht den Ordner und was zu tun ist, andere Benutzer werden gebeten, ihrem Administrator Bescheid zu geben. Eine volle Festplatte endet mit einer Meldung, die das sagt: Ein Administrator sieht den Ordner, andere Benutzer werden gebeten, Platz zu schaffen oder ihrem Administrator Bescheid zu geben. Wiederhole den Upload, sobald der Ordner repariert ist. Ein Upload, der nicht abgeschlossen wurde, wird nach einem Tag vom Server entfernt. Bis 1.7.0 antworteten beide mit einem Serverfehler.


## Jedem Benutzer automatisch einen eigenen Ordner geben {#giving-each-user-their-own-folder-automatically}

Administration → Seiteneinstellungen hat einen Schalter **Für jeden neuen Benutzer einen Ordner anlegen**, standardmäßig aus. Ist er an, legt das Anlegen eines Benutzers (über die Administration, über die Selbstregistrierung oder über Single Sign-on) auch `/data/<username>` an und weist ihn als Scan-Verzeichnis dieses Benutzers zu. Du musst also nicht mehr für jedes Konto den Ordner auf dem Host anlegen und von Hand zuweisen.

Es funktioniert nur, wenn dein eigenes Scan-Verzeichnis ein Unterordner wie `/data/admin` ist, nicht `/data` selbst. Scan-Verzeichnisse verschiedener Benutzer dürfen sich nicht überschneiden (siehe oben), solange also irgendein Benutzer `/data` scannt, wird jeder Ordner `/data/<username>` abgelehnt.

Was es bewusst nicht tut:

- Es überschreibt nie ein Scan-Verzeichnis, das du im Formular zum Anlegen getippt hast. Ein ausdrücklicher Pfad gewinnt.
- Es lässt das Anlegen eines Kontos nie scheitern. Ist `/data` schreibgeschützt, nennt der Benutzername keinen einfachen Ordner (wie `.` oder `..`) oder würde der Ordner sich mit einem Verzeichnis überschneiden, das ein anderer Benutzer schon scannt, wird das Konto trotzdem angelegt, nur ohne Scan-Verzeichnis, und der Grund wird ins Backend-Protokoll geschrieben. In diesem Fall wird nichts auf der Festplatte angelegt. Weise danach von Hand ein Verzeichnis zu.
- Es gibt einem selbst registrierten Konto oder einem Single-Sign-on-Konto keinen Ordner, der schon existiert. Sonst könnte jeder, der sich registrieren kann, zum Beispiel `/data/family` übernehmen, nur indem er `family` als Benutzernamen wählt. Ein solches Konto wird stattdessen ohne Scan-Verzeichnis angelegt. Wenn **du** in der Administration einen Benutzer anlegst und `/data/<username>` schon existiert, wird dieser Ordner zugewiesen, weil du sehen kannst, was darin liegt.
- Es berührt bestehende Benutzer nicht. Nur Konten, die angelegt werden, solange der Schalter an ist, bekommen einen Ordner.

## Benutzerregistrierung {#user-registration}

Klicke auf deinen Avatar → Administration, um zur Einstellung der Benutzerregistrierung zu kommen.

Du kannst auch die Benutzerregistrierung einschalten, bei der Benutzer selbst ein Konto anlegen können. Sie können den Pfad nicht ändern, das heißt, der Admin hat weiter die volle Kontrolle.

Solange [Für jeden neuen Benutzer einen Ordner anlegen](#giving-each-user-their-own-folder-automatically) nicht an ist, wird ein selbst registriertes Konto ohne Scan-Verzeichnis angelegt. Der neue Benutzer sieht also eine leere Bibliothek und wird, wenn er scannen oder hochladen will, gebeten, sich an seinen Administrator zu wenden. Nachdem sich jemand registriert hat, öffne die Administration, bearbeite sein Konto in der Benutzerverwaltung unten auf der Seite und lege sein Scan-Verzeichnis fest, wie oben beschrieben.

## Das Admin-Passwort ändern, wenn du dich nicht anmelden kannst {#change-admin-password}

<Since version="1.8.0" /> Klicke in den Windows- und Mac-Apps auf der Anmeldeseite des Computers, auf dem LibrePhotos läuft, auf **Einen neuen auf diesem Computer wählen**, siehe [Ich habe mein Passwort vergessen](./other-devices.md#forgotten-password). Windows oder dein Mac fragt, ob du es bist.

Wenn das dort nicht klappt, benutze einen Befehl. LibrePhotos kann weiterlaufen. `[username]` ist der Name, mit dem du dich anmeldest. Wenn du nie ein Passwort hattest, lass den Namen weg.

- **Windows**: Drücke die **Windows-Taste + R**, tippe `cmd` und drücke Enter. Gehe in [den Ordner von LibrePhotos](../installation/windows-administrators.md#running-a-command) und führe aus:

  ```bat
  start /wait librephotos.exe manage changepassword [username]
  ```

- **Mac**: Öffne das **Terminal** und führe aus:

  ```bash
  "/Applications/LibrePhotos Server.app/Contents/MacOS/LibrePhotos Server" manage changepassword [username]
  ```

Der Befehl fragt zweimal nach dem neuen Passwort. Du siehst es beim Tippen nicht. Melde dich dann mit deinem Namen und dem neuen Passwort an. Ohne Namen nimmt der Befehl das einzige Konto und listet die Namen auf, wenn es mehrere gibt.

Bei jeder anderen Installation kann die Person, die LibrePhotos betreibt, für jedes Konto mit dem Befehl `manage.py changepassword` ein neues Passwort festlegen. <Since version="1.8.0" /> Die Anmeldeseite sagt das, wenn keine E-Mail eingerichtet ist. In Docker:

```bash
docker exec -it [backend container name] python manage.py changepassword [username]
```

Bei einer Installation aus dem Quellcode führe `python manage.py changepassword [username]` in `apps/backend` aus, mit denselben Umgebungsvariablen wie LibrePhotos selbst. Der Befehl fragt zweimal nach dem neuen Passwort, und jeder, der mit dem alten angemeldet war, muss sich neu anmelden.

Mit Docker gibt es noch zwei Wege:

- 1. Wenn deine `.env` die Zugangsdaten des Admins setzt, wird das Passwort bei jedem Start des Backend-Containers zurückgesetzt. Die Schlüssel sind `userName`, `userPass` und `adminEmail` (an das Backend als `ADMIN_USERNAME`, `ADMIN_PASSWORD` und `ADMIN_EMAIL` übergeben), und sowohl der Benutzername als auch das Passwort dürfen nicht leer sein. Sie stehen nicht in der mitgelieferten Vorlage `librephotos.env`, füge sie also selbst hinzu. Das vollständige Verhalten steht in [Variablen für das Admin-Konto](../installation/environment-variables.md#admin-account-variables).
- 2. Wenn auf deiner Installation ausgehende E-Mail eingerichtet ist, zeigt die Anmeldeseite einen Link **Passwort vergessen?**, der einen Link zum Zurücksetzen an die Adresse deines Kontos schickt. Das funktioniert nur, wenn E-Mail eingerichtet ist (Administration → Seiteneinstellungen → E-Mail) und das Konto eine E-Mail-Adresse hat. Richte also beides ein, *bevor* du ausgesperrt wirst. Hinter dem mitgelieferten Proxy setze außerdem `frontendBaseUrl` in deiner `.env` (an das Backend als `FRONTEND_BASE_URL` übergeben), damit der Link in der E-Mail auf deine öffentliche Adresse zeigt und nicht auf die interne.
