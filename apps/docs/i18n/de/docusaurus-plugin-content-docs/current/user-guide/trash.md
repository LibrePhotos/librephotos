---
title: "Papierkorb"
description: "Ein Überblick, wie der Papierkorb funktioniert"
sidebar_position: 17
---

### Fotos löschen {#deleting-images}

1. Markiere die Datei als „gelöscht“. Wähle das Foto aus, das du löschen willst, öffne das Menü der Auswahlaktionen (⋮) und klicke auf **In den Papierkorb verschieben**. Auf einem breiten Bildschirm erledigt das auch die Papierkorb-Schaltfläche in der Auswahlleiste.
2. Öffne **Papierkorb** in der Seitenleiste. Auf dem Handy liegt er im Kontomenü. Tippe dafür rechts in der Leiste unten am Bildschirm auf dein Bild.
3. Wähle die Fotos aus, die du endgültig löschen willst. Klicke dafür rechts im Seitenkopf auf **Auswählen**, oder setze den Haken bei einem Foto. Die Auswahlleiste erscheint unter dem Seitenkopf.
4. Klicke in der Auswahlleiste auf das rote Papierkorb-Symbol (Tooltip *Endgültig löschen*, oder *N Fotos endgültig löschen*, wenn mehr als eines ausgewählt ist). Bestätige dann im Dialog **N Fotos endgültig löschen?**, indem du auf seine rote Schaltfläche klickst. Das lässt sich nicht rückgängig machen.

<Since version="1.8.0" /> Hast du mit **Alle auswählen** alles gewählt, werden nur die Fotos gelöscht, die im Papierkorb lagen, als die Seite sie aufgelistet hat. Ein Foto, das danach in den Papierkorb verschoben wurde, etwa in einem anderen Tab oder auf einem anderen Gerät, bleibt im Papierkorb. Das gilt auch für ein Foto, das wiederhergestellt und erneut in den Papierkorb verschoben wurde. Hat sich der Papierkorb geändert, bevor du bestätigst, wird nichts gelöscht. Der Dialog fragt dann noch einmal und nennt die Anzahl der Fotos aus deiner Auswahl, die jetzt noch im Papierkorb liegen. Seine rote Schaltfläche löscht genau diese. LibrePhotos vergleicht dabei die Fotos selbst, nicht nur ihre Anzahl. Das gilt also auch, wenn ein Foto wiederhergestellt wurde und ein anderes seinen Platz eingenommen hat, das ein anderes Gerät gerade in den Papierkorb verschob, während die Seite aufgelistet wurde. Bis 1.7.0 wurde ein Foto, das während des offenen Dialogs in den Papierkorb verschoben wurde, mit den anderen gelöscht.

Du kannst ein Foto auch wiederherstellen, statt es zu löschen. Wähle es im Papierkorb aus und klicke auf das blaue Rückgängig-Symbol (Tooltip *Foto wiederherstellen*). Dann hebst du den Status „gelöscht“ auf.

<Since version="1.5.0" /> Solange ein Foto im Papierkorb liegt, sind seine Gesichter nicht auf der [Seite Gesichter](./face-recognition.md#train-faces). Das Training der Gesichter nutzt sie auch nicht. Stellst du das Foto wieder her, kommen sie zurück.

Die Bilder lassen sich nur von der Festplatte löschen, wenn LibrePhotos Schreibzugriff hat. Hat LibrePhotos nur Lesezugriff, werden die Dateien nicht gelöscht.

<Since version="1.7.0" /> Ein Foto wird mit allen seinen Dateien gelöscht oder gar nicht. Kann eine seiner Dateien nicht gelöscht werden, bleibt das Foto mit allen seinen Dateien im Papierkorb. Ein Foto, das du wiederherstellst, während **Papierkorb leeren** läuft, bleibt wiederhergestellt, mit allen Dateien.

<Since version="1.8.0" /> Wird das Titelbild eines Stapels gelöscht, macht LibrePhotos ein anderes Foto des Stapels zum Titelbild. Es muss ein Foto sein, das nicht im Papierkorb liegt. So bleibt der Rest des Stapels in der Zeitleiste. Sind alle anderen Fotos des Stapels auch im Papierkorb, wird eines davon das Titelbild. Der Stapel kommt dann in die Zeitleiste zurück, sobald du dieses Foto wiederherstellst. Wird LibrePhotos mitten im Löschen eines Fotos angehalten (durch einen Neustart oder einen Absturz), stellt es die Dateien des Fotos innerhalb von etwa 20 Minuten nach dem nächsten Start wieder her. Das gilt, wenn das Foto noch im Papierkorb liegt. Ist es schon weg, beendet LibrePhotos das Löschen. Hat inzwischen eine andere Datei den Namen belegt, kommt die Datei des Fotos daneben als `<name> (restored).<ext>` zurück. Stellst du ein Foto aus einem Stapel wieder her, dessen Titelbild noch im Papierkorb liegt, wird das wiederhergestellte Foto das Titelbild.

Wenn du ein Foto endgültig löschst, bleiben seine exakten Kopien in anderen Ordnern erhalten. LibrePhotos löscht nur die eigenen Dateien des Fotos, nicht die byte-identischen Kopien, die es an anderer Stelle gefunden hat. Eine solche Kopie wird beim nächsten Scan als eigenes Foto wieder aufgenommen. Lösche die Kopien selbst, wenn du sie nicht behalten willst.

:::info
<Since version="1.4.0" /> Das gilt für das Datum, an dem ein Foto in den Papierkorb kam, die Schaltfläche **Papierkorb leeren** und die automatische Löschung, die unten beschrieben ist.

:::

### Wann ein Foto in den Papierkorb verschoben wurde {#when-a-photo-was-moved-to-the-trash}

LibrePhotos speichert den Zeitpunkt, zu dem ein Foto in den Papierkorb kommt. Das gilt, ob du es selbst verschoben hast oder ob es beim Lösen eines [Duplikats](./duplicate-detection.md) dorthin kam. Wenn du das Foto wiederherstellst, wird dieses Datum gelöscht. Wird es erneut in den Papierkorb verschoben, beginnt die Zählung von vorn. Fotos, die schon im Papierkorb lagen, als du aktualisiert hast, gelten als dort seit dem Tag, an dem sie zuletzt geändert wurden.

Öffnest du ein Foto im Papierkorb, zeigt sein Infobereich **Am (Datum) in den Papierkorb verschoben** mit diesem Datum. Das steht im Infobereich der Fotoansicht unter dem Datum des Fotos. Auf der Fotoseite steht es im roten Kasten „Dieses Foto liegt im Papierkorb.“ über den Aktionen. Hat ein Administrator die [automatische Löschung](#deleting-photos-from-the-trash-automatically) eingeschaltet, erscheint eine zweite Zeile **Wird in N Tagen endgültig gelöscht, am** mit dem Datum, an dem die Bereinigung es entfernt. Ab drei Tagen davor wird sie rot. Ist dieses Datum vorbei, steht dort **Wird bei der nächsten täglichen Bereinigung endgültig gelöscht**.

Der Untertitel der Seite Papierkorb sagt, welche Regel gilt: **Fotos im Papierkorb werden nach N Tagen endgültig gelöscht.** Oder **Fotos bleiben im Papierkorb, bis du ihn leerst.** Das steht dort, wenn die automatische Löschung ausgeschaltet ist.

### Den Papierkorb leeren {#emptying-the-trash}

Die rote Schaltfläche **Papierkorb leeren** im Seitenkopf der Seite Papierkorb (auf dem Handy ein rotes Symbol) löscht auf einmal jedes Foto in **deinem** Papierkorb endgültig. Die Fotos anderer Benutzer werden nie angerührt.

<Since version="1.8.0" /> Die Zahl umfasst auch ein Foto, dessen Dateieintrag fehlt, obwohl die Seite Papierkorb dieses Foto nicht zeigen kann. Bis 1.7.0 fehlte so ein Foto in der Zahl, und **Papierkorb leeren** erschien nicht, wenn es das einzige Foto im Papierkorb war.

<Since version="1.8.0" /> Die Zahl folgt deinen Änderungen sofort: Nachdem du eine Gruppe von Duplikaten aufgelöst oder **Rückgängig machen & Fotos wiederherstellen** benutzt hast, und nachdem **Endgültig löschen** festgestellt hat, dass sich der Papierkorb geändert hat, zeigt sie die neue Zahl, ohne dass du die Seite neu laden musst.

1. Klicke auf **Papierkorb leeren**. Der Dialog **Papierkorb leeren?** sagt, wie viele Fotos und Videos im Papierkorb liegen. Die Zahl bezieht sich immer auf den ganzen Papierkorb. Blendet der Filter Fotos/Videos einige davon aus, nennt der Dialog zusätzlich, wie viele davon in der Zahl mitgezählt sind.
2. Klicke im Dialog auf die rote Schaltfläche **Papierkorb leeren**, um zu beginnen. Oder klicke auf **Abbrechen**.

Wie **Endgültig löschen** löscht es die Originaldateien von der Festplatte. Das lässt sich nicht rückgängig machen. Es läuft als Hintergrundjob. Ein großer Papierkorb läuft deshalb nicht mehr in eine Zeitüberschreitung, wie sie beim Auswählen aller Fotos und Löschen passieren kann. Während es läuft, steht auf der Schaltfläche **Papierkorb wird geleert**. Der Job erscheint in der [Jobliste](./job-system.md#empty-trash) mit dem Stand seines Fortschritts. Wenn er fertig ist, sagt eine Meldung, wie viele Fotos gelöscht wurden. Ein Foto, das sich nicht löschen lässt (etwa in einer schreibgeschützten Bibliothek), wird übersprungen und bleibt im Papierkorb. Der Job endet dann als fehlgeschlagen, und die Meldung sagt, wie viele Fotos übrig sind.

### Wenn die Festplatte mit den Fotos nicht angeschlossen ist {#when-the-drive-with-the-photos-is-not-connected}

<Since version="1.8.0" /> Im Programm für [Windows](../installation/windows-standalone.md) und [Mac](../installation/macos.md) wird ein Foto nur zusammen mit seiner Datei endgültig gelöscht. Ist die Festplatte mit der Datei nicht angeschlossen, oder liegt dort eine andere Festplatte mit demselben Laufwerksbuchstaben oder Namen, behalten **Papierkorb leeren** und **Endgültig löschen** das Foto im Papierkorb. Eine Meldung sagt, wie viele Fotos bleiben. Zum Beispiel *„3 photos stay in the trash. The drive with their files is not connected. Plug it in and try again.“* (3 Fotos bleiben im Papierkorb. Die Festplatte mit ihren Dateien ist nicht angeschlossen. Schließe sie an und versuche es erneut.) Fotos auf deinen anderen Festplatten werden wie üblich gelöscht. Ziehst du die Festplatte ab, während der Papierkorb geleert wird, bleiben die übrigen Fotos ebenfalls im Papierkorb. Bis 1.7.0 verließen diese Fotos den Papierkorb, obwohl ihre Dateien auf der Festplatte blieben. Der nächste Scan nahm sie dann wieder auf.

Bei einer Festplatte, die sich LibrePhotos nicht gemerkt hat, liest es die Datei außerdem, bevor es sie löscht, und vergleicht sie mit dem Foto, das es kennt. So wird ein Bild einer anderen Person mit gleichem Namen nicht gelöscht, etwa `IMG_0001.JPG` auf einer anderen Kamerakarte. Die Meldung lautet dann *„3 photos stay in the trash. LibrePhotos does not recognise their files. Plug in the drive with your photos, scan your photos and try again.“* (3 Fotos bleiben im Papierkorb. LibrePhotos erkennt ihre Dateien nicht. Schließe die Festplatte mit deinen Fotos an, scanne deine Fotos und versuche es erneut.) Du siehst sie auch, wenn ein anderes Programm die Datei verändert hat. Nach einem Scan kennt LibrePhotos die geänderte Datei, und du kannst sie löschen.

Ist die Festplatte endgültig weg? Dann folge den [Schritten für eine verlorene Festplatte](./missing-photos.md#when-an-external-drive-is-unplugged). Danach kannst du den Papierkorb leeren.

### Fotos automatisch aus dem Papierkorb löschen {#deleting-photos-from-the-trash-automatically}

Ein Administrator kann LibrePhotos den Papierkorb selbst leeren lassen. Unter **Administration > Seiteneinstellungen** trägst du bei **Fotos im Papierkorb löschen nach** eine Anzahl Tage ein. Eine tägliche Aufgabe löscht dann für alle Benutzer jedes Foto endgültig, das länger als diese Zeit im Papierkorb lag.

:::danger Die automatische Löschung entfernt deine Originaldateien

Die automatische Bereinigung löscht Fotos genauso wie **Endgültig löschen**. Die Originaldateien werden von der Festplatte gelöscht, zusammen mit ihren Vorschaubildern, Gesichtern und allem anderen, was LibrePhotos über sie weiß. Das lässt sich nicht rückgängig machen. Schalte sie nur ein, wenn deine Bibliothek ein Backup hat oder wenn du sicher bist, dass alles, was im Papierkorb landet, weg darf.

<Since version="1.8.0" /> Wird der Server mitten in dieser Bereinigung angehalten, beendet er sie innerhalb von etwa zehn Minuten nach dem nächsten Start. Dann werden die Vorschaubilder, Gesichtsbilder, bearbeiteten Fassungen und umgewandelten Videos der gelöschten Fotos entfernt. Bis 1.7.0 blieben sie auf der Festplatte. Was vor dem Update so zurückblieb, bleibt weiterhin.

:::

Die Einstellung steht standardmäßig auf `0` Tage. Dann bleiben Fotos im Papierkorb, bis ihr Besitzer sie löscht. Ein Update von LibrePhotos schaltet sie nie ein. Solange sie eingeschaltet ist, steht unter dem Feld ein rotes Kästchen, das sagt, dass Originaldateien gelöscht werden. Wenn du sie einschaltest oder die Anzahl der Tage verringerst, fragt LibrePhotos zuerst. Der Dialog **Alte Fotos automatisch aus dem Papierkorb löschen?** sagt, wie viele Fotos der nächste tägliche Lauf löschen würde, und aus wie vielen Papierkörben von Benutzern. Erhöhst du die Anzahl der Tage oder setzt du sie auf `0` zurück, wird ohne Nachfrage gespeichert.

Ein Foto, das die Bereinigung nicht löschen kann, wird übersprungen und am nächsten Tag erneut versucht. Apps und Skripte können die Einstellung als `trash_retention_days` aus `GET /api/sitesettings` lesen. Administratoren können sie mit `POST /api/sitesettings` ändern.

<Since version="1.8.0" /> Ein Foto, das du während der Bereinigung wiederherstellst und erneut in den Papierkorb verschiebst, wird nicht gelöscht. Seine Zeit im Papierkorb beginnt von vorn.

### Fehlende Bilder löschen {#deleting-missing-images}

Fehlende Bilder können entstehen, wenn du Dateien außerhalb des Fotoordners von LibrePhotos verschoben hast. Oder wenn du sie mit einem Programm eines Drittanbieters gelöscht hast, etwa dem Dateimanager. Dann existieren die Metadaten, das Vorschaubild und die Gesichter noch. Die eigentliche Datei kennt LibrePhotos aber nicht mehr.

Dafür gibt es zwei Wege:

1. Verschiebe die Dateien zurück in den Fotoordner von LibrePhotos und starte einen erneuten Scan.
2. Lösche die Metadaten der fehlenden Bilder. Auf der Seite **Bibliothek** erscheint neben der Überschrift *Fotos* eine rote Markierung **Fehlende Fotos** (mit der Anzahl), sobald fehlende Dateien erkannt wurden. Klicke darauf und bestätige im Dialog **Fehlende Fotos entfernen**. Das löscht diese Fotos endgültig aus der Datenbank. Dazu kommen ihre Metadaten, Gesichter, Bewertungen, Bildbeschreibungen und Albumzuordnungen. Das lässt sich nicht rückgängig machen.

<Since version="1.8.0" /> Ein Foto, dessen Datei ein laufender Scan wiederfindet, bevor das Foto gelöscht wird, bleibt erhalten.

Mehr dazu, wie fehlende Dateien erkannt und behoben werden, steht unter [Fehlende Fotos](./missing-photos.md).
