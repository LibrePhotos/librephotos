---
title: "Teilen"
description: "Fotos und Alben mit anderen Benutzern oder öffentlich über Links teilen"
sidebar_position: 6
---

LibrePhotos bietet mehrere Wege, deine Fotos und Alben zu teilen: mit anderen Benutzern deiner Installation oder öffentlich mit jedem über einen Link.

## Die Seite Teilen {#the-sharing-page}

Die Seite **Teilen** (**Sharing** in der Seitenleiste oder der Reiter **Teilen** unten auf dem Bildschirm auf dem Handy) ist deine zentrale Stelle für alles, was du teilst. Sie gibt einen Überblick über:

- **Deine Bibliothek** (**Your library**): mit wem du deine ganze Bibliothek teilst und was jeder davon sieht ([Deine ganze Bibliothek teilen](#sharing-your-whole-library))
- **Mit dir geteilte Bibliotheken** (**Libraries shared with you**): die Bibliotheken, die andere Benutzer mit dir teilen. Diese Zeile erscheint erst, wenn jemand etwas teilt.
- **Öffentliche Fotos** (**Public photos**): andere Benutzer deiner Installation, die ihr Profil öffentlich gemacht haben
- **Mit dir geteilt** (**Shared with you**): Fotos und Alben, die andere mit dir geteilt haben
- **Von dir geteilt** (**You shared**): Fotos und Alben, die du mit anderen geteilt hast
- **Öffentliche Links** (**Public links**): Alben und Fotos, die du über einen Link öffentlich geteilt hast. Eine Albumkarte zeigt den Titel des Albums und die Anzahl der Fotos. Eine Fotokarte zeigt **Freigabelink** (**Share link**) und wann du den Link gemacht hast, oder **Öffentliches Foto** (**Public photo**) und den Tag, an dem das Foto aufgenommen wurde. <Since version="1.4.0" /> Bis 1.3.0 hatten Fotokarten keine Bildbeschreibung.

## Alben mit Benutzern teilen {#sharing-albums-with-users}

Du kannst jedes eigene Album mit anderen Benutzern deiner LibrePhotos-Installation teilen:

1. Öffne das Album, das du teilen willst.
2. Öffne das **⋮** (**Albumaktionen**) rechts in der Kopfzeile des Albums und wähle **Teilen**.
3. Suche Benutzer und wähle für jeden eine Rolle: **Kein Zugriff** (No access), **Kann ansehen** (Can view) oder **Kann Fotos hinzufügen** (Can add photos).

Denselben Dialog öffnest du auch über die Teilen-Aktion auf der Karte des Albums unter **Alben**. Oder du wählst beim Auswählen von Fotos in der Auswahlleiste das **Dreipunkt-Menü** (⋮) unter **Albumaktionen**.

Geteilte Alben erscheinen beim Empfänger im Bereich Teilen. Er öffnet **Teilen**, klickt auf die Kachel **Mit dir geteilt** und dann auf den Reiter **Alben**. Die Seite heißt dort *Von anderen geteilte Alben* (Albums others shared).

<Since version="1.8.0" /> Zwei Änderungen am selben Album gleichzeitig bleiben beide erhalten. Schaltest du **Standort** unter **Was Mitglieder sehen** aus, während ein anderer Tab das Album umbenennt, teilt oder viele Fotos hinzufügt, bleibt der Standort aus. Ein Album, das du inzwischen löschst, bleibt gelöscht. Bis 1.7.0 konnte die Änderung, die zuletzt fertig wurde, den Standort wieder einschalten oder das Album leer zurückbringen.

<Since version="1.5.0" /> Bis 1.4.0 hatte jeder Benutzer einen Ein-/Ausschalter statt einer Rolle. Jeder, mit dem du ein Album teiltest, konnte es nur ansehen.

## Alben, zu denen andere etwas hinzufügen können {#albums-others-can-add-to}

<Since version="1.5.0" />

Ein Benutzer, dem du **Kann Fotos hinzufügen** gibst, wird Mitwirkender. Er fügt Fotos aus seiner eigenen Bibliothek zu deinem Album hinzu, zum Beispiel wenn ihr beide den Hund fotografiert. Seine Fotos bleiben seine. Das Album verknüpft sie nur. Nichts wird kopiert oder verschoben, und ein Foto aus dem Album zu nehmen, löscht es nie.

**Fotos hinzufügen.** Ein Mitwirkender wählt Fotos überall in seiner Bibliothek aus, öffnet das Menü **+** und wählt **Album**. Unter **Mit dir geteilt, du kannst hinzufügen** (Shared with you, you can add) wählt er dein Album. Der nächste Schritt sagt, wer die Fotos sehen wird und was davon (siehe unten). **Hinzufügen zu** (Add to) fügt sie hinzu. Ausgeblendete Fotos lassen sich nicht hinzufügen. Niemand fügt Fotos hinzu, solange das Album [gesperrt](./albums.md) ist.

**Was jede Person darf**

| | Besitzer | Kann Fotos hinzufügen | Kann ansehen |
|---|---|---|---|
| Album und seine Fotos sehen | ✓ | ✓ | ✓ |
| Eigene Fotos hinzufügen | ✓ | ✓ | |
| Fotos aus dem Album nehmen | jedes Foto | nur die Fotos, die sie selbst hinzugefügt haben | |
| Umbenennen, Cover festlegen, sperren, Album löschen | ✓ | | |
| Mit anderen teilen, Rollen ändern, öffentlicher Link | ✓ | | |

Auf der Seite des Albums klickt ein Mitwirkender auf **Auswählen**, wählt die Fotos aus, die er hinzugefügt hat, und klickt auf **Aus Album entfernen** (Remove from album). Ein Foto, das eine andere Person hinzugefügt hat, zeigt den Grund, warum es sich nicht entfernen lässt.

**Verlassen und Rollen.** Verlässt ein Mitwirkender das Album, oder setzt du ihn auf **Kann ansehen** oder **Kein Zugriff**, verschwinden die Fotos, die er hinzugefügt hat, sofort aus dem Album. Sie bleiben in seiner Bibliothek. Der Teilen-Dialog fragt vorher und sagt, wie viele Fotos das Album verlassen.

### Was Mitglieder von jedem Foto sehen {#what-members-see-of-each-photo}

Mitglieder sehen immer die Fotos und ihre Daten. Jedes dieser Details sehen sie nur dort, wo **beide** Seiten es erlauben:

- **Standort** (Location), **Namen von Personen** (Names of people), **Kamerainformationen** (Camera information), **Bildbeschreibungen** (Captions) und **Originaldateien** (Original files).
- Was Mitglieder sehen dürfen, legt der Besitzer des Albums unter **Was Mitglieder sehen** im Teilen-Dialog fest. Alles ist standardmäßig an. Deine eigenen Fotos sehen Mitglieder deshalb so, wie sie vorher aussahen.
- Ein Mitwirkender legt fest, was die anderen von den Fotos sehen, die er hinzufügt. Das macht er im Schritt vor dem Hinzufügen oder später unter **Was andere von meinen Fotos sehen** im **⋮** des Albums. Alles ist aus, bis er es einschaltet. Die Tabelle zeigt die Wahl des Albums, seine eigene und das Ergebnis.
- Namen von Personen auf Fotos des Besitzers brauchen außerdem [Namen von Personen auf geteilten Fotos anzeigen](#what-the-users-you-share-with-see).

Manche Dinge werden über ein Album nie geteilt. Dazu gehören Dateiname und Ordner, Bewertungen und Favoriten, ob ein Foto ausgeblendet oder im Papierkorb ist, die anderen Alben des Fotos und sein Bearbeitungsverlauf. Ein Foto, das sein Besitzer ausblendet oder in den Papierkorb verschiebt, verschwindet für alle anderen aus dem Album.

Ohne **Originaldateien** bekommt ein Mitglied, das ein Foto herunterlädt oder ein Video abspielt, eine Kopie in voller Größe ohne die Metadaten der Datei. Das Original bekommt es nicht. Das gilt wie bei einer [geteilten Bibliothek](#sharing-your-whole-library). Das Original enthält alles, was die Kamera aufgezeichnet hat, auch den Aufnahmeort.

Dieselben Auswahlen gelten unter **Mit dir geteilt**. Die Fotos des Albums erscheinen unter den Orten der Mitglieder nur, wenn **Standort** an ist. Unter ihren Dingen erscheinen sie nur, wenn **Bildbeschreibungen** an ist, und unter ihren Personen nur, wenn **Namen von Personen** an ist. Jedes Foto dort zeigt nur, was das Album erlaubt. Ein Foto, das der Besitzer auch einzeln mit dir geteilt hat, zeigt, was diese Freigabe zeigt.

Teilt der Besitzer des Fotos außerdem seine ganze Bibliothek mit dir, entscheiden die Einstellungen dieser Freigabe, was du von seinen Fotos siehst. Das gilt auch in Alben.

### Kommentare und Likes {#comments-and-likes}

<Since version="1.5.0" />

Alle in einem geteilten Album, der Besitzer eingeschlossen, können die Fotos kommentieren und liken. Öffne ein Foto von der Seite des Albums und öffne das Detailfenster (**Infofenster anzeigen** (Show info panel), oder `i`). Unter **Kommentare** (Comments) siehst du die Kommentare, das Herz und wer das Foto geliked hat. Dort gibt es auch ein Feld zum Schreiben. **Enter** sendet, **Shift+Enter** beginnt eine neue Zeile.

- Kommentare gehören zum Album, nicht zum Foto. Dasselbe Foto in einem anderen Album hat eigene Kommentare, die nur die Personen dieses Albums sehen.
- Ein Kommentar ist reiner Text, höchstens 1000 Zeichen lang. Links und Formatierungen werden so angezeigt, wie du sie eingegeben hast.
- Deine eigenen Kommentare bearbeitest und löschst du über ihr **⋮**. Der Besitzer des Albums kann jeden Kommentar löschen. Er kann Kommentare und Likes auch über **Mitglieder können kommentieren und liken** (Members can comment and like) im Teilen-Dialog des Albums ausschalten. Dann bleiben vorhandene Kommentare sichtbar, aber niemand kann einen neuen schreiben.
- Verlässt ein Foto das Album oder verlässt ein Mitwirkender das Album und nimmt seine Fotos mit, werden die Kommentare und Likes dieser Fotos gelöscht. <Since version="1.8.0" /> Ein Kommentar oder Like, der gesendet wird, während das Foto das Album verlässt, wird abgelehnt („No such photo in this album“, Kein solches Foto in diesem Album). Zweimal gleichzeitig zu liken, etwa durch ein doppeltes Tippen, ergibt einen einzigen Like. Bis 1.7.0 blieb so ein Kommentar erhalten und erschien wieder, wenn das Foto zurückkam. Ein doppeltes Tippen konnte außerdem mit einem Serverfehler antworten.
- Damit eine Person ein Album nicht überflutet, kann jeder Benutzer höchstens 30 Kommentare oder Likes pro Minute abgeben.

### Wo die Fotos eines Mitwirkenden erscheinen {#where-a-contributors-photos-show}

Nur im Album selbst. Sie sind nicht in der Zeitleiste des Albumbesitzers, in der Suche, bei den Orten oder in den Downloads. Sie sind auch nicht bei den Orten, Dingen und Personen von **Mit dir geteilt** und nie auf dem **öffentlichen Link** des Albums. Der zeigt nur die eigenen Fotos des Besitzers.

Ein Album enthält nur Fotos, die sein Besitzer oder ein aktueller Mitwirkender hinzugefügt hat. Seit 1.5.0 werden alte Verweise auf Fotos anderer Benutzer in einem Album beim Update entfernt.

## Eine Person teilen {#sharing-a-person}

<Since version="1.5.0" />

Du kannst eine deiner Personen teilen, zum Beispiel dein Kind mit den Großeltern, ohne ein Album oder deine ganze Bibliothek zu teilen. Öffne die Person unter **Personen**, öffne das **⋮** (**Personenaktionen**) und wähle **Teilen…**. Schalte jeden Benutzer ein, der die Fotos sehen soll. Er kann sie nur ansehen.

Die Gesichtserkennung kann sich irren. Eine falsche Zuordnung würde jemandem ein Foto geben, das mit der Person nichts zu tun hat. Deshalb sehen die Personen, mit denen du teilst, ein Foto nur, wenn **beide** der folgenden Bedingungen erfüllt sind:

- **Du hast dem Gesicht auf dem Foto die Person zugewiesen.** Ein Gesicht, das die Gesichtserkennung nur vorgeschlagen hat, oder eine Gruppe von Gesichtern wie *Unnamed person 12* (unbenannte Person 12) zählt nie. Nur Personen, die du benannt hast, lassen sich teilen.
- **Du hast das Foto zum Teilen freigegeben.** Die Fotos, die du der Person zuordnest, bevor du sie zum ersten Mal teilst, sind sofort freigegeben. Denn das hast du so gewählt. Fotos, die du danach zuordnest, warten. Das gilt auch, wenn du einen Benutzer ausschaltest und wieder einschaltest. Die Seite der Person zeigt dann, wie viele warten. **Prüfen** (Review) zeigt sie, jedes mit einem Häkchen. Die angehakten werden geteilt, wenn du bestätigst. Ein Foto ohne Häkchen wird dauerhaft zurückgehalten.

Nimmst du die Zuordnung weg, blendest das Foto aus oder verschiebst es in den Papierkorb, verschwindet es sofort für sie. Schaltest du einen Benutzer in **Teilen…** aus, endet sein Zugriff auf alle Fotos der Person.

Sie sehen jedes Foto und sein Datum. Zwei Schalter in **Teilen…** fügen mehr hinzu. Beide sind standardmäßig aus: **Wo die Fotos aufgenommen wurden** (Where the photos were taken) und **Namen der anderen Personen auf diesen Fotos** (Names of the other people on these photos). Kamerainformationen, Bildbeschreibungen und Originaldateien werden auf diesem Weg nie geteilt. Ein Download ist eine Kopie ohne die Metadaten der Datei.

<Since version="1.8.0" /> Speicherst du **Teilen…** für dieselbe Person in zwei Tabs im selben Moment, zählt die Liste, die zuletzt gespeichert wurde. Bis 1.7.0 konnten beide Listen zusammengefügt werden. Dann blieb eine Person, die du gerade ausgeschaltet hattest, trotzdem in der Liste.

Die Personen, mit denen du teilst, finden die Person unter **Mit dir geteilt** im Reiter **Personen**. Dort steht auch, wessen Person es ist (*Mila, von Anna geteilt*).

## Fotos mit Benutzern teilen {#sharing-photos-with-users}

Du kannst einzelne Fotos oder eine Auswahl von Fotos mit anderen Benutzern teilen:

1. Wähle ein oder mehrere Fotos aus einer beliebigen Ansicht aus.
2. Klicke auf das Dreipunkt-Menü (⋮, **Fotoaktionen**) und wähle **„Teilen“**. Auf einem breiten Bildschirm macht der Teilen-Knopf in der Auswahlleiste dasselbe.
3. Suche Benutzer und schalte das Teilen für jeden ein oder aus.

Geteilte Fotos erscheinen beim Empfänger im Bereich Teilen, gruppiert nach der Person, die sie geteilt hat. Er öffnet **Teilen**, klickt auf die Kachel **Mit dir geteilt** und dann auf den Reiter **Fotos**. Die Seite heißt dort *Von anderen geteilte Fotos* (Photos others shared).

<Since version="1.8.0" /> Teilst du dieselben Fotos mit jemandem und nimmst das Teilen fast gleichzeitig zurück, etwa mit zwei schnellen Klicks oder aus zwei Tabs, gewinnt die letzte Änderung. Das gilt auch auf seinem Handy. Bis 1.7.0 konnte ein Foto, dessen Teilen du so zurückgenommen hast, auf seinem Handy bleiben. Das Teilen mit einem Benutzer, den es nicht mehr gibt, wird abgelehnt („No such user“, Kein solcher Benutzer).

## Deine ganze Bibliothek teilen {#sharing-your-whole-library}

<Since version="1.5.0" />

Du kannst deine ganze Bibliothek mit einem anderen Benutzer teilen, nur zum Ansehen. Er sieht deine Fotos und Videos, sobald du sie hinzufügst. Du musst Alben oder Fotos nicht einzeln teilen. Nichts wird verschoben und nichts kopiert. Die Fotos, ihre Personen, Alben und Bearbeitungen bleiben deine. Du kannst jederzeit aufhören.

### Eine Freigabe starten {#starting-a-share}

1. Öffne **Teilen**. Der Abschnitt **Deine Bibliothek** (Your library) steht oben.
2. Klicke auf **Meine Bibliothek teilen** (Share my library).
3. Wähle unter **Mit** (With) den Benutzer.
4. Schalte unter **Was sie sehen** (What they see) ein, was er sehen soll. Jeder Schalter beginnt aus.
5. Klicke auf **Mit Ben teilen** (Share with Ben) (mit dem Namen der Person).

### Was sie sehen {#what-they-see}

| | Sie sehen es |
|---|---|
| Fotos und Videos und ihre Daten | Immer |
| **Standort**: GPS-Position, Ortsnamen, die Karte und die Orte | Nur wenn der Schalter an ist |
| **Namen von Personen**: die Gesichtsrahmen und Namen der Personen, die du benannt hast | Nur wenn der Schalter an ist. Nicht benannte Gesichter und Gruppen wie *Unnamed person 12* werden nie gezeigt |
| **Kamerainformationen**: Hersteller, Modell, Objektiv und Belichtung | Nur wenn der Schalter an ist |
| **Bildbeschreibungen und Texte**: deine Beschreibungen, erzeugte Bildbeschreibungen und Texte, die in Fotos gefunden wurden | Nur wenn der Schalter an ist. Eine erzeugte Bildbeschreibung kann die Person und den Ort nennen. Deshalb braucht sie auch **Standort** und **Namen von Personen** |
| **Originaldateien herunterladen** (Download original files) | Nur wenn der Schalter an ist. Ist er aus, ist ein Download eine Kopie in voller Größe ohne die Metadaten der Datei |
| <Since version="1.5.0" /> Das [Urheberrecht, der Urheber und die Lizenz](./rights.md) des Fotos | Immer, auch ohne Lizenz |
| Ausgeblendete Fotos, der Papierkorb, Alben, Tags, Favoriten und Bewertungen, Bearbeitungsverlauf, Dateinamen und Ordner | Nie |

:::caution
Eine Originaldatei enthält ihre GPS-Position, die Seriennummer der Kamera und die Schlagwörter in der Datei selbst. Das gilt, egal, was der Schalter **Standort** sagt. Schalte **Originaldateien herunterladen** nur für jemanden ein, dem du auch zeigen würdest, wo deine Fotos entstanden sind. Ist er aus, sind Downloads und Videos Kopien ohne diese Metadaten. Vorschaubilder enthalten sie nie.
:::

**Die Suche folgt denselben Regeln.** Ist **Standort** aus, findet seine Suche deine Fotos nicht über einen Ortsnamen. Ist **Namen von Personen** aus, findet sie deine Fotos nicht über den Namen einer Person. Dasselbe gilt für Bildbeschreibungen und Kameras. Die Suche nach dem, was auf einem Foto zu sehen ist, etwa *beach* oder *dog*, funktioniert, weil sie das Foto sehen.

<Since version="1.7.0" /> Ist die [semantische Suche](./search.md#semantic-search) eingeschaltet, findet seine Suche deine Fotos auch nach Bedeutung, egal welche Schalter an sind. *sunset at the beach* (Sonnenuntergang am Strand) findet ein Foto, das so aussieht, genauso wie seine eigenen Fotos. Der Treffer kommt aus dem Bild selbst und nicht aus Ort, Personen, Bildbeschreibungen oder Kamera. Deine Fotos und seine werden zusammen sortiert, der beste Treffer zuerst. Nur die Fotos, die die Freigabe zeigt, können treffen. Ausgeblendete oder gelöschte nie. Eine Suche mit einem [Suchfilter](./search.md#search-filters) lässt deine Fotos aus, wie bei Wörtern auch. Bis 1.6.0 fand seine Suche deine Fotos nur über Wörter und erst nach seinen eigenen.

Er kann deine Fotos öffnen, durchsuchen und herunterladen. Er kann sie nicht bearbeiten, löschen, favorisieren, bewerten oder ausblenden. Er kann sie auch nicht zu seinen Alben hinzufügen oder die Personen ändern.

Die Schalter gelten auch für Fotos und Alben, die du einzeln mit diesem Benutzer teilst. Hast du einmal deine ganze Bibliothek mit jemandem geteilt, bestimmen die Schalter, was er von jedem deiner Fotos sieht.

### Eine Freigabe ändern oder beenden {#changing-or-stopping-a-share}

Jede Person, mit der du deine Bibliothek teilst, steht unter **Deine Bibliothek**. Dabei steht eine Zeile, die sagt, was sie sehen (zum Beispiel *No location* (kein Standort), *People* (Personen), *Copies only* (nur Kopien)), und ob sie deine Fotos in ihrer Zeitleiste zeigen. Klicke auf **Was Ben sieht** (What Ben sees) (mit dem Namen der Person), um:

- einen Schalter ein- oder auszuschalten. Die Änderung wird sofort gespeichert.
- **Ein Foto als Ben ansehen** (Preview a photo as Ben): dein neuestes Foto, mit dem, was du siehst, neben dem, was er sieht.
- **Teilen beenden** (Stop sharing). Er verliert den Zugriff sofort, auch auf Fotolinks, die er schon geöffnet hat. Fotos und Alben, die du einzeln mit ihm geteilt hast, bleiben geteilt.

<Since version="1.8.0" /> Beendest du das Teilen deiner Bibliothek mit der letzten Person, löscht ein Hintergrundauftrag die Kopien ohne Metadaten, die LibrePhotos für sie angelegt hat. Das gilt auch, wenn zwei Freigaben gleichzeitig enden, der Server direkt danach neu startet oder jemand noch gerade eine Kopie herunterlädt. Bis 1.7.0 konnten solche Kopien auf der Festplatte des Servers bleiben.

<Since version="1.8.0" /> Die Kopie folgt dem Foto. Wurde seine Datei ersetzt und gescannt, oder hast du eine andere seiner Dateien als Hauptdatei gewählt, bekommen die Personen eine Kopie dieses Bildes. Bis 1.7.0 bekamen sie weiter die erste Kopie. Kopien, die vor dem Update angelegt wurden, werden einmal neu erstellt, wenn jemand sie anfordert. Das kann einen Moment dauern. Das geht nur, solange die Originaldatei gelesen werden kann.

<Since version="1.8.0" /> Ersetzt du die Datei eines Fotos oder Videos auf dem Server, ist der nächste Download nach dem Scan, der sie liest, eine Kopie der neuen Datei. Bis 1.7.0 bekamen sie weiter eine Kopie der alten Datei, bis du das Teilen mit allen beendet hast.

### Eine mit dir geteilte Bibliothek {#a-library-shared-with-you}

Wenn jemand seine Bibliothek mit dir teilt, zeigt **Teilen** sie unter **Mit dir geteilte Bibliotheken**. Klicke darauf, um die Bibliothek zu öffnen. Sie ist nur zum Ansehen und zeigt eine Zeitleiste ihrer Tage. Die Seite sagt, was der Besitzer teilt. Ein Tag zeigt keinen Ort, wenn der Besitzer Standorte nicht teilt.

Schalte **In meiner Zeitleiste anzeigen** ein, um seine Fotos zwischen deinen auf der Seite **Fotos**, in deiner Suche und in seinen Tagesgruppen zu sehen. Seine Fotos haben einen kleinen Avatar in der Ecke. Der Titel sagt, wessen Fotos enthalten sind. Der Schalter ist aus, wenn eine Freigabe beginnt. Nur du kannst ihn ein- oder ausschalten. Archivierte Fotos bleiben aus deiner Zeitleiste draußen, wie bei ihm, sind aber auf der Seite Bibliothek.

Das Detailfenster seines Fotos sagt, wessen Foto es ist. Bei jedem Feld, das er nicht mit dir teilt, steht dort, dass er es nicht mit dir teilt. Die Bedienelemente des Fotos fehlen. Es ist nur zum Ansehen.

Um eine Bibliothek zu verlassen, öffne sie, klicke rechts neben ihrem Titel auf das **⋮** und wähle **Bibliothek von Anna verlassen** (Leave Anna's library) (mit dem Namen des Besitzers). LibrePhotos fragt vorher. Der Besitzer kann sie dir wieder teilen.

<Since version="1.8.0" /> Eine Seite, eine Suche oder die Details eines Fotos aus einer geteilten Bibliothek zeigen die Fotos so, wie die Freigabe war, als sie zu laden begann. Verlässt du die Bibliothek oder beendet der Besitzer das Teilen oder schaltet einen Schalter an, während etwas lädt, zeigt es weiter die Fotos, wie die Freigabe damals war. Es zeigt nie mehr, als sie erlaubte. Das Video eines Bewegungsfotos braucht weiterhin **Originaldateien herunterladen**. Bis 1.7.0 konnte etwas, das beim Verlassen noch lud, die Orte, Kartenpositionen und Bewertungen der Fotos zeigen.

## Was die Personen sehen, mit denen du teilst {#what-the-users-you-share-with-see}

<Since version="1.5.0" />

Teilst du ein Album oder ein Foto mit einem anderen Benutzer, sieht er jedes geteilte Foto mit seinem Datum, seinem Ort und seinen Dingen (was das Foto zeigt, etwa *beach* oder *tram*). Die geteilten Fotos findet er unter den Orten und Dingen im Bereich [Mit dir geteilt](#shared-with-me). Sie werden nur aus den Fotos gezählt, die du mit ihm geteilt hast. Deine anderen Fotos vom selben Ort erscheinen nie, auch nicht in einer Anzahl.

Die Personen auf einem Foto sind anders, denn ein Name ist persönlich. Die Benutzer, mit denen du teilst, sehen Personen nur, wenn du es erlaubst:

- Öffne **Einstellungen** und schalte unter **Teilen mit Benutzern** (Sharing with users) **Namen von Personen auf geteilten Fotos anzeigen** (Show the names of people on photos you share) ein. Standardmäßig ist es aus.
- Auch dann sehen sie nur die Personen, die du benannt hast. Nicht benannte Gesichter, Gruppen wie *Unnamed person 12* und die Vorschläge der Gesichtserkennung werden ihnen nie gezeigt.
- Die Einstellung gilt für alles, was du mit anderen Benutzern teilst, für Alben und einzelne Fotos.

Die Teilen-Dialoge sagen dasselbe in einem Satz unter der Liste der Benutzer.

Teilst du außerdem [deine ganze Bibliothek](#sharing-your-whole-library) mit jemandem, entscheidet für diese Person der Schalter **Namen von Personen** dieser Freigabe und nicht diese Einstellung.

Öffentliche Links nutzen diese Einstellung nicht. Was ein Besucher eines öffentlichen Albums oder Fotolinks sieht, legen die [Fotodetails](#photo-details) des Links fest. **Erkannte Gesichter teilen** (Share detected faces) zeigt dort auch nur die Personen, die du benannt hast.

## Bearbeitete Fotos {#edited-photos}

<Since version="1.7.0" />

Wenn du ein Foto teilst, das du [bearbeitet](./editing-photos.md) hast, sehen und laden alle, mit denen du es teilst, das bearbeitete Bild herunter. Nie deine Originaldatei. Das betrifft Benutzer, mit denen du das Foto oder ein Album teilst, Mitglieder des Albums, Personen, mit denen du deine Bibliothek teilst, und Besucher eines öffentlichen Links. Das gilt auch dann, wenn **Originaldateien** oder **Originaldateien herunterladen** an ist, und solange das bearbeitete Bild in voller Größe noch erstellt wird. Siehe [Downloads und Teilen](./editing-photos.md#downloads-and-sharing).

## Öffentliches Teilen von Alben über einen Link {#public-album-sharing-via-link}

Du kannst für jedes eigene Album einen öffentlichen Link erstellen. Dann kann es jeder öffnen, auch Personen ohne Konto in deiner LibrePhotos-Installation.

### Einen öffentlichen Link erstellen {#creating-a-public-link}

1. Öffne das Album, das du öffentlich teilen willst.
2. Öffne den Teilen-Dialog (Dreipunkt-Menü → **„Teilen“**).
3. Schalte **„Öffentliches Teilen“** (Public sharing) ein.
4. Ein eindeutiger Link-Teil (Slug) wird automatisch erzeugt.

Das öffentliche Album ist unter `https://your-instance/public/s/{slug}` erreichbar.

Auf deinem öffentlichen Profil zeigt `https://your-instance/public/<username>?album={slug}` dasselbe Album. Ein Link braucht immer den Slug. Die Nummer des Albums allein öffnet für einen Besucher nichts.

Der Dialog zeigt ihn als **Album-Link** (Album link). Daneben gibt es Knöpfe, um ihn zu kopieren und in einem neuen Tab zu öffnen.

### Wer deine Links öffnen kann {#who-can-open-your-links}

<Since version="1.8.0" /> Ein Link beginnt mit der Adresse, unter der du LibrePhotos geöffnet hast. Nicht jede Adresse funktioniert für andere Menschen. Der Dialog sagt das:

| Du hast LibrePhotos unter dieser Adresse geöffnet | Wer den Link öffnen kann | Was der Dialog sagt |
|---|---|---|
| `localhost`, `127.0.0.1` oder `::1`, zum Beispiel in der Windows-App | Nur dieser Computer | *Only this computer can open this link.* (Nur dieser Computer kann diesen Link öffnen.) |
| Eine Adresse in deinem Heimnetzwerk: `192.168.…`, `10.…`, `172.16.…` bis `172.31.…` oder ein Name wie `photos.local` | Alle im selben Heimnetzwerk | *This link only works in your home network.* (Dieser Link funktioniert nur in deinem Heimnetzwerk.) |
| Jede andere Adresse, zum Beispiel `https://photos.example.com` | Wer diese Adresse erreichen kann | Nichts |

Du kannst einen solchen Link trotzdem erstellen und kopieren. Um jemandem ein Foto zu geben, der den Link nicht öffnen kann, [lade das Foto herunter](./viewing-photos.md#downloading-photos) und schicke es, zum Beispiel per E-Mail. Der Dialog **Freigabelink** (Share link) eines geöffneten Fotos hat dafür den Knopf **Foto herunterladen** (Download photo). Bei einem [bearbeiteten](./editing-photos.md#downloads-and-sharing) Foto speichert er das bearbeitete Bild, nie das Original. Solange das bearbeitete Bild nicht fertig ist, ist der Knopf grau und sagt, warum.

Der Hinweis steht im Teilen-Dialog des Albums, im Dialog **Freigabelink** eines Fotos, über deinen Fotolinks unter [Öffentliche Links](#public-links) und im Bereich des QR-Codes. **Öffentlich machen** (Make public) sagt ihn ebenfalls, wenn es die Links kopiert.

Läuft LibrePhotos auf deinem eigenen Server mit einer Internetadresse, öffne es unter dieser Adresse, bevor du einen Link erstellst (siehe [Hinter einem Reverse Proxy](../installation/unified-deployment.md#behind-a-reverse-proxy)).

### Diashow-Link {#slideshow-link}

Unter dem Album-Link zeigt der Dialog auch einen **Diashow-Link** (Slideshow link). Das ist dieselbe Adresse mit `?slideshow=1` (`https://your-instance/public/s/{slug}?slideshow=1`), mit eigenen Knöpfen zum Kopieren und Öffnen. Wer ihn öffnet, sieht das Album als Diashow ab dem ersten Foto in der [Großansicht](./viewing-photos.md), statt im Fotoraster. Das ist praktisch für einen Bilderrahmen, einen Fernseher oder einen Bildschirm auf einer Feier.

- Der Diashow-Link ist der Album-Link mit einem anderen Start. Er zeigt dieselben Fotos und dieselben Fotodetails. Er läuft mit dem Album-Link ab und hört auf zu funktionieren, wenn du das öffentliche Teilen ausschaltest. Einen eigenen Link zum Widerrufen gibt es nicht.
- Besucher haben keine LibrePhotos-Einstellungen. Ein Foto bleibt deshalb 5 Sekunden auf dem Bildschirm. In der Großansicht können sie den Abstand ändern, mit dem Abspielknopf oder `s` pausieren und mit den Pfeiltasten weiterblättern.
- Die Diashow endet beim letzten Foto. Schließt man die Großansicht, erscheint das Fotoraster des Albums, und die Adresse wird wieder der einfache Album-Link.
- Verlangt das Gerät des Besuchers reduzierte Bewegung, werden die Fotos überblendet statt herangezoomt.

Nur ganze Alben lassen sich als Diashow teilen. Für eine handverlesene Auswahl von Fotos gibt es keinen Diashow-Link. Lege die Fotos in ein Album und teile dieses.

<Since version="1.4.0" /> Bis 1.3.0 öffnete ein öffentlicher Album-Link immer das Fotoraster.

### QR-Codes {#qr-codes}

<Since version="1.7.0" /> Jeder öffentliche Link hat neben seinem Kopierknopf einen Knopf **QR-Code anzeigen** (Show QR code). Das gilt für den **Album-Link** und den **Diashow-Link** im Teilen-Dialog des Albums, für den Dialog **Freigabelink** eines Fotos aus der Großansicht und für jeden Fotolink im Reiter **Fotos** deiner Seite **Öffentliche Links**. Er zeigt den ganzen Link als QR-Code. Halte die Kamera eines Handys darauf, um den Link auf dem Handy zu öffnen. Oder klicke auf **SVG herunterladen** (Download SVG), um den Code als Bild zu speichern. Das kannst du drucken oder auf eine Folie setzen. Der Code bleibt im dunklen Design schwarz auf weiß, weil Handykameras genau das lesen. Solange ein neuer Album-Link noch erstellt wird, ist der Knopf grau und sagt das. Bis 1.6.0 hatten Links keinen QR-Code.

### Einen öffentlichen Link widerrufen {#revoking-a-public-link}

Schalte **„Öffentliches Teilen“** wieder aus, und der Link funktioniert sofort nicht mehr. Der Slug wird im selben Moment verbrannt. Wenn du das öffentliche Teilen wieder einschaltest, entsteht deshalb eine ganz neue Adresse, und die alte wird nicht wiederbelebt. Wer den widerrufenen Link noch hat, auch jemand, mit dem du ihn aus Versehen geteilt hast, bekommt weiter eine Seite „nicht gefunden“.

Das heißt auch: Ein eigener Slug bleibt nach einem Widerruf nicht erhalten. Wenn du ihn zurückhaben willst, stelle ihn nach dem erneuten Einschalten des Links wieder ein.

<Since version="1.8.0" /> Ein widerrufener Link bleibt widerrufen, auch wenn im selben Moment eine andere Änderung desselben Links gespeichert wird, etwa neue Einstellungen für die Fotodetails oder ein neues Ablaufdatum. Bis 1.7.0 konnte so eine Änderung den widerrufenen Link wieder zurückbringen.

### Einstellungen für öffentliche Links anpassen {#configuring-public-link-settings}

Ist das öffentliche Teilen eingeschaltet, klicke im Teilen-Dialog auf **Einstellungen anzeigen** (Show settings), um den Bereich mit den Einstellungen zu öffnen. Dort kannst du einstellen:

#### Eigener Slug {#custom-slug}
Ändere den Link-Teil in etwas, das man sich merken kann: 3 bis 64 Zeichen, nur Kleinbuchstaben, Ziffern und Bindestriche. Große Buchstaben, die du tippst, werden automatisch in Kleinbuchstaben umgewandelt. Leerzeichen, Unterstriche und andere Satzzeichen werden abgelehnt. Slugs müssen auf der ganzen Installation eindeutig sein. Das Feld prüft beim Tippen, ob der Slug frei ist. Zum Beispiel: `summer-vacation-2025` wird zu `/public/s/summer-vacation-2025`.

#### Ablaufdatum {#expiration}
Das Ablaufdatum ist optional. Wähle in dem Feld ein beliebiges Datum und eine Uhrzeit (auf die Minute genau). Es nutzt die Datums- und Zeitauswahl deines Browsers. Ein Ablaufdatum, das eine ältere Version mit Sekunden gespeichert hat, wird ohne Sekunden angezeigt. Oder klicke darunter auf **7 Tage**, **30 Tage** oder **90 Tage** für eine schnelle Auswahl. <Since version="1.7.0" /> Bis 1.6.0 standen diese Voreinstellungen im Auswahlmenü des Feldes. Klicke auf **Nie** (oder leere das Feld), um das Ablaufdatum zu entfernen, damit der Link nie abläuft. Nach dem Ablauf funktioniert der Link nicht mehr. Ein Besucher sieht dieselbe Seite „Album nicht gefunden oder der Link ist abgelaufen“ wie bei einem widerrufenen Link, mit einem Knopf **Zur Startseite** (Go to Home).

#### Fotodetails {#photo-details}

Der Bereich **Fotodetails** (Photo details) legt genauer fest, welche Informationen Besucher sehen, wenn sie ein Foto in einem öffentlichen Album öffnen:

| Einstellung | Was sie steuert |
|---------|-----------------|
| **Aufnahmezeitpunkte teilen** (Share photo timestamps) | Ob Datum und Uhrzeit der Fotos sichtbar sind. Ohne diese Einstellung werden Fotos nicht nach Tagen gruppiert. Sie stehen in einer Reihenfolge, die nichts darüber sagt, wann sie aufgenommen wurden. |
| **Ortsinformationen teilen** (Share location information) | Ob GPS-Koordinaten und Ortsnamen angezeigt werden |
| **Kamerainformationen teilen** (Share camera information) | Ob Kameramodell, Objektiv, Brennweite, Blende, ISO und Belichtungszeit angezeigt werden |
| **Bildbeschreibungen teilen** (Share captions) | Ob Bildbeschreibungen sichtbar sind: deine und die Tags. Eine Bildbeschreibung, die das Modell erzeugt hat, kann die Person und den Ort nennen (siehe [Bildbeschreibungen](./settings/index.md#caption-context)). Deshalb wird sie nur gezeigt, wenn auch Ortsinformationen und erkannte Gesichter geteilt werden. |
| **Erkannte Gesichter teilen** (Share detected faces) | Ob die Namen der Personen angezeigt werden, die du benannt hast. Nicht benannte Gesichter und Gruppen werden nie gezeigt. |

<Since version="1.5.0" /> Die [Urheberrechte, der Urheber und die Lizenz](./rights.md#on-public-pages) eines Fotos folgen keiner dieser Einstellungen. Ein Foto mit Lizenz zeigt sie auf jeder öffentlichen Seite, damit Besucher wissen, was sie damit tun dürfen. Ein Foto ohne Lizenz zeigt Besuchern keine davon, auch nicht ein Urheberrecht oder einen Urheber, den seine Datei enthält.

Jede dieser Einstellungen lässt sich für jedes Album unabhängig schalten. Ist eine nicht gesetzt, gelten die **Standardwerte des Benutzers** aus deinen Einstellungen. Du legst sie unter **Einstellungen → Teilen → Erweitert → Was deine öffentlichen Links zeigen** (What your public links show) fest.

**Alle fünf sind standardmäßig aus.** Das ist sowohl der eingebaute Rückfall als auch der Anfangswert deiner Standardwerte. Es folgt einem Ansatz, der den Datenschutz zuerst stellt und nur auf deine Wahl hin öffnet. Bei einem neuen öffentlichen Link sehen Besucher deshalb keine dieser Details zu einzelnen Fotos, bis du die passenden Optionen einschaltest.

Diese Einstellungen betreffen, was die Seite zeigt, und die Dateien dahinter. Vorschaubilder werden ohne das EXIF und XMP des Fotos gespeichert (GPS-Position, Seriennummer der Kamera, Schlagwörter). Nur das Farbprofil bleibt. Vorschaubilder, die Version 1.2.1 und älter erstellt hat, können diese Daten noch enthalten. Eine Administration bereinigt sie einmal nach dem Update mit **Fotodetails aus alten Vorschaubildern entfernen** (Remove photo details from old thumbnails) unter **Administration > Verwaltungswerkzeuge** oder mit dem Befehl `strip_thumbnail_metadata`. Siehe [Nach dem Update von 1.2.1 oder älter](../installation/upgrading.md#strip-thumbnail-metadata).

Eine Originaldatei enthält alle ihre Metadaten auf einmal (Ort, Kamera, Datum, Schlagwörter, Personen). Ein Besucher bekommt die Originaldatei eines Fotos oder Videos deshalb nur, wenn **alle fünf** Einstellungen an sind. Sonst ist ein Download eine Kopie in voller Größe ohne Metadaten. Ein Foto wird als JPEG mit nur seinem Farbprofil geliefert. Ein Video behält seine Streams, aber ohne den aufgezeichneten Ort und andere Container-Metadaten. Das Video eines Bewegungsfotos ist nicht verfügbar. Der Text, in dem LibrePhotos sucht, Dateinamen und Ordner, Bewertungen, Favoriten und Stapel werden Besuchern unabhängig von den Einstellungen nie gezeigt.

Dieselben Regeln gelten überall, wo ein Besucher das Foto erreichen kann: auf der Seite des öffentlichen Albums, bei einem [öffentlich gemachten Foto](#making-individual-photos-public), auf deinem öffentlichen Profil und bei einem [Fotolink](#revocable-photo-links). Nutzer deiner Installation, die ein öffentliches Foto öffnen, das nicht mit ihnen geteilt ist, sehen es so, wie ein Besucher es sieht.

:::caution
Änderungen am Slug, am Ablaufdatum und an den Fotodetails werden **erst übernommen, wenn du unten im Einstellungsbereich auf „Link-Einstellungen speichern“** (Save link settings) klickst. Dieser Knopf bleibt deaktiviert, bis du etwas änderst. Der Schalter **Öffentliches Teilen** speichert nur den Zustand an oder aus.
:::

### Die Ansicht des öffentlichen Albums {#the-public-album-experience}

Besucher eines öffentlichen Album-Links sehen:

- ein Fotoraster mit den Fotos des Albums
- einen Knopf **Diashow abspielen** (Play slideshow) über dem Raster (auf dem Handy ein Abspielsymbol). Er startet dieselbe Diashow wie der [Diashow-Link](#slideshow-link)
- eine Großansicht zum Durchblättern einzelner Fotos. Das geöffnete Foto steht in der Adresse, deshalb kann ein Besucher [auf ein einzelnes Foto des Albums verlinken](./viewing-photos.md#photo-link)
- die Fotodetails (abhängig von den Fotodetails-Einstellungen des Albums)
- keine Anmeldung nötig

## Einzelne Fotos öffentlich machen {#making-individual-photos-public}

Außer ganze Alben zu teilen, kannst du einzelne Fotos öffentlich machen, ohne sie in ein Album zu legen:

1. Wähle ein oder mehrere Fotos aus einer beliebigen Ansicht aus.
2. Klicke auf das Dreipunkt-Menü (⋮, **Fotoaktionen**) und wähle **„Öffentlich machen“** („Make public“).

Wenn du Fotos einzeln auswählst, werden direkte Bildlinks (`https://your-instance/media/photos/<hash>.jpg`) in deine Zwischenablage kopiert. Dann kannst du sie sofort einfügen. Im Modus *Alle auswählen* werden die Fotos trotzdem öffentlich gemacht, aber es wird kein Link kopiert.

Das sind direkte URLs zur Bilddatei. Sie verhalten sich anders als öffentliche Album-Links. Es gibt keine Albumseite, keinen eigenen Slug und kein Ablaufdatum. Wer den Link hat, kann die Bilddatei direkt öffnen. Was sie zeigt, folgt deinen **Einstellungen → Teilen → Erweitert → Was deine öffentlichen Links zeigen**. Die Originaldatei nur, wenn alle fünf Details geteilt werden. Sonst eine Kopie ohne Metadaten (siehe [Fotodetails](#photo-details)). Brauchst du Steuerung pro Link, teile lieber ein öffentliches Album.

Öffentliche Fotos erscheinen im Reiter **Fotos** deiner Seite **Öffentliche Links**, auf deinem öffentlichen Profil unter `https://your-instance/public/<username>` und in deiner eigenen Ansicht [Meine öffentlichen Fotos](./viewing-photos.md#my-public-photos). Dein öffentliches Profil zeigt die Details, die deine Einstellungen für öffentliche Links erlauben. Ohne **Aufnahmezeitpunkte teilen** bilden seine Fotos eine Gruppe ohne Datum und keine Tage.

Um das rückgängig zu machen, wähle die Fotos erneut und wähle im selben Menü **„Nicht mehr öffentlich“** (Make private).

### Widerrufbare Fotolinks {#revocable-photo-links}

Der Knopf **Freigabelink** (Share link) in der Großansicht (das Teilen-Symbol, Tastenkürzel **P**; auf dem Handy in der Leiste unten) macht etwas anderes als die Sammelaktion *Öffentlich machen* oben. Er erstellt einen *Freigabelink* nur für dieses eine Foto und öffnet einen Dialog, der ihn zeigt. Ein Knopf kopiert ihn. Der Link sieht so aus: `https://your-instance/public/p/{slug}`. Der Slug besteht aus 12 zufälligen Zeichen und gehört zur Freigabe, nicht zum Foto. Einen Link zu erstellen macht das Foto **nicht** öffentlich. Es erscheint nicht auf deinem öffentlichen Profil oder unter *Öffentlich machen*. Die eigenen `/media/...`-Adressen des Fotos brauchen weiter eine Anmeldung.

Weil der Slug zufällig ist, lässt sich der Link zurückziehen:

- **Link ersetzen** (Replace link) erzeugt einen neuen Slug. Die alte Adresse und die Bild- und Video-Adressen dahinter funktionieren sofort nicht mehr.
- **Widerrufen** (Revoke) schaltet die Freigabe aus und verbrennt den Slug. Wer den Link noch hat, bekommt eine Seite „nicht gefunden“. Teilst du das Foto erneut, entsteht ein ganz neuer Link. Die alte Adresse wird nicht wiederbelebt.

<Since version="1.8.0" /> Ein Widerruf bleibt Widerruf, wenn im selben Moment ein neues Ablaufdatum oder eine andere Freigabe desselben Fotos gespeichert wird. Das gilt auch bei langsamer Verbindung, wenn du das Ablaufdatum kurz vorher geändert hast. Ändert du das Ablaufdatum eines Links, den du in einem anderen Tab widerrufen hast, wird das gemeldet, und der Link wird nicht wieder geöffnet. Dasselbe gilt für Album-Links. Bis 1.7.0 konnte so ein Speichern den widerrufenen Link wieder zurückbringen.

Deine aktiven Fotolinks stehen im Reiter **Fotos** deiner Seite **Öffentliche Links**. Jeder hat seinen eigenen Kopierknopf, QR-Code, Knöpfe zum Ändern des Ablaufdatums, zum Ersetzen und zum Widerrufen. Auf dem Handy liegen die Knöpfe unter dem Link. Wenn ein Ablaufdatum gesetzt ist, steht dort, wann der Link abläuft („Expires in 3 days“, Läuft in 3 Tagen ab), oder dass er schon abgelaufen ist („Expired 2 days ago“, Vor 2 Tagen abgelaufen) in Orange.

<Since version="1.7.0" /> Ein Fotolink kann wie ein Album-Link ablaufen. Der Dialog **Freigabelink** hat ein Feld **Ablaufdatum (optional)** (Expiration (optional)) mit derselben Datums- und Zeitauswahl und den Voreinstellungen **7 Tage**, **30 Tage**, **90 Tage** und **Nie**. Die Änderung wird gespeichert, sobald du sie machst. Unter den Voreinstellungen sagt der Dialog, wann der Link abläuft („Expires in 30 days“, Läuft in 30 Tagen ab), oder dass er **Nie abläuft** (Never expires). Die Voreinstellungen zählen ab jetzt, auf die Minute genau. Auf der Seite **Öffentliche Links** öffnet der Uhr-Knopf eines Links denselben Dialog.

- Bis zum Ablauf funktioniert der Link wie gewohnt. Ab diesem Moment funktionieren seine Seite, sein Bild und sein Video nicht mehr. Ein Besucher sieht „This link has expired“ (Dieser Link ist abgelaufen) statt des Fotos.
- Ein abgelaufener Link behält seine Adresse und bleibt in deiner Liste. Der Dialog sagt, dass er abgelaufen ist. Wählst du ein neues Datum (oder **Nie**), wird derselbe Link wieder geöffnet. Sein QR-Code öffnet weiter diese Adresse. Er zeigt also auch den Hinweis zum Ablauf, und der QR-Bereich sagt das.
- **Link ersetzen** behält das Ablaufdatum. **Widerrufen** entfernt es zusammen mit dem Slug. Teilst du das Foto erneut, beginnt ein neuer Link ohne Ablaufdatum.

Was ein Besucher mit dem Link sehen kann:

- Das Foto als große Vorschau (nicht die Originaldatei). Bei einem Video das Video selbst, damit es abgespielt werden kann. Die Originaldatei nur, wenn alle fünf Schalter für öffentliche Links an sind. Sonst eine Kopie ohne Metadaten.
- Die Fotodetails, die du unter **Einstellungen → Teilen → Erweitert → Was deine öffentlichen Links zeigen** erlaubst (Datum, Ort, Kamera, Bildbeschreibungen, Namen von Personen). Fotolinks haben keine eigenen Einstellungen pro Link.

Was sie nicht sehen können: die Originaldatei eines Fotos, Gesichtsvorschaubilder, andere Fotos oder alles, was den Hash des Dateiinhalts verrät. Solange das Foto ausgeblendet oder im Papierkorb ist, zeigt sein Link ebenfalls „nicht gefunden“.

Passwortgeschützte Links gibt es für Fotofreigaben nicht.

:::caution
Ein Foto nicht mehr öffentlich zu machen, stoppt, dass es über die öffentlichen Ansichten ausgeliefert wird. Es kann aber einen direkten Link nicht rückwirkend ungültig machen, den jemand schon geöffnet oder von dem er eine Kopie des Bildes gespeichert hat.
:::

## Deine geteilten Inhalte verwalten {#managing-your-shared-content}

### Von mir geteilt {#shared-by-me}

Öffne **Teilen** und klicke auf die Kachel **Von dir geteilt** (You shared). Die Seiten heißen *Von dir geteilte Fotos* (Photos you shared) und *Von dir geteilte Alben* (Albums you shared). Dort siehst du:

- **Reiter Fotos**: alle Fotos, die du geteilt hast, gruppiert nach Empfänger
- **Reiter Alben**: alle Alben, die du geteilt hast, gruppiert nach Empfänger

### Mit mir geteilt {#shared-with-me}

Öffne **Teilen** und klicke auf die Kachel **Mit dir geteilt** (Shared with you). Die Seiten heißen *Von anderen geteilte Fotos* (Photos others shared) und *Von anderen geteilte Alben* (Albums others shared). Dort siehst du:

- **Reiter Fotos**: Fotos, die andere mit dir geteilt haben, gruppiert nach Absender
- **Reiter Alben**: Alben, die andere mit dir geteilt haben, gruppiert nach Absender
- **Reiter Orte**: die Orte der Fotos, die mit dir geteilt wurden, direkt oder in einem Album. Ein Ort, von dem mehrere Personen Fotos geteilt haben, ist eine einzige Kachel. *Lisbon* enthält also die Lissabon-Fotos aller. Seine Zahl zählt nur die Fotos, die mit dir geteilt wurden.
- **Reiter Dinge**: die Dinge, die die geteilten Fotos zeigen, auf dieselbe Weise
- **Reiter Personen**: die Personen, die ihre Besitzer auf den mit dir geteilten Fotos benannt haben, jeweils mit dem Hinweis, wessen Person es ist (*Mom, von Alice geteilt*). Zwei *Mom* bleiben zwei Kacheln. Du siehst die Personen eines anderen nur, wenn er [es erlaubt](#what-the-users-you-share-with-see).

Klicke auf einen Ort, ein Ding oder eine Person, um die Fotos zu sehen, die dir darunter geteilt wurden. Sie sind nach Absender gruppiert. Ist darunter nichts mehr mit dir geteilt, sagt die Seite das.

Im Detailfenster eines Fotos, das dir jemand direkt geteilt hat, siehst du seine Personen (wenn der Besitzer seine Namen teilt), seine Dinge und wer es geteilt hat. Du kannst sie nicht ändern. Das ist Sache des Besitzers.

<Since version="1.5.0" /> Bis 1.4.0 gab es die Reiter Orte, Dinge und Personen nicht. Das Detailfenster eines mit dir geteilten Fotos zeigte nur Datum und Ort.

### Ein mit dir geteiltes Album verlassen {#leaving-an-album-shared-with-you}

Ein Album, das dir jemand geteilt hat, bleibt in deiner Liste, bis du es verlässt. Öffne das **⋮** auf dem Cover des Albums unter **Von anderen geteilte Alben** oder das **⋮** (**Albumaktionen**) rechts in der Kopfzeile der Albumseite und wähle **Album verlassen**. LibrePhotos fragt vorher. Nach deiner Bestätigung werden dir das Album und seine Fotos unter Teilen nicht mehr gezeigt. In der Handy-App verschwindet es bei der nächsten Synchronisierung.

Nur du verlässt es. Der Besitzer behält das Album, es bleibt mit allen anderen geteilt, und der Besitzer sieht dich unter **Von dir geteilte Alben** für dieses Album nicht mehr. Er kann es dir jederzeit wieder teilen. Ein Album, das du selbst besitzt, kannst du nicht verlassen. Lösche es oder beende das Teilen.

<Since version="1.5.0" /> Konntest du Fotos hinzufügen, verlassen die Fotos, die du hinzugefügt hast, das Album mit dir. Sie bleiben in deiner Bibliothek.

<Since version="1.4.0" /> Bis 1.3.0 konnte nur der Besitzer ein Album von deiner Liste nehmen, indem er das Teilen beendete.

### Öffentliche Links {#public-links}

Öffne **Teilen** und klicke auf die Kachel **Öffentliche Links** (Public links). Dort siehst du alles, was du öffentlich zugänglich gemacht hast. Die Seite hat zwei Reiter: **Alben** (Alben mit einem öffentlichen Link) und **Fotos** (einzelne Fotos, die du öffentlich gemacht hast).

Die Zeile **Öffentliche Links** auf der Seite Teilen zeigt deine neuesten öffentlichen Fotos und zählt alle.

<Since version="1.4.0" /> Bis 1.3.0 wurden öffentliche Fotos auf der Seite Teilen oder im Reiter Fotos kaum gezeigt oder gezählt. Der Reiter Fotos listete außerdem öffentliche Fotos anderer Benutzer auf.

## Öffentliche Profile {#public-user-profiles}

Benutzer können ihr Profil öffentlich machen. Dafür schalten sie in den Profileinstellungen **Öffentliches Teilen** (Public sharing) unter **Kontomenü > Profil** ein. Andere Benutzer der Installation finden sie dann im Abschnitt **Öffentliche Fotos** (Public photos) auf der Seite **Teilen**. Dort steht jeder Benutzer mit aktiviertem öffentlichem Teilen und der Anzahl seiner öffentlichen Fotos. Die öffentlichen Fotos eines Benutzers durchsuchst du unter `https://your-instance/public/<username>`.

<Since version="1.5.0" /> Diese Seite und die API dahinter funktionieren nur, solange das öffentliche Profil des Benutzers eingeschaltet ist. Der Benutzer sieht seine eigenen öffentlichen Fotos weiter unter **Öffentliche Links**. Bis 1.4.0 antwortete die API auch ohne Benutzernamen und zeigte die öffentlichen Fotos aller Benutzer zusammen, unabhängig von der Profileinstellung. Die öffentlichen Fotos aller zusammen sind jetzt die [öffentliche Galerie](#public-gallery). Sie ist aus, bis eine Administration sie einschaltet, und zeigt nur Benutzer, die mitmachen.

## Öffentliche Galerie {#public-gallery}

<Since version="1.5.0" />

Die öffentliche Galerie stellt die öffentlichen Fotos aller mitmachenden Benutzer auf einer Seite unter der Adresse deines Servers zusammen. Sie ist aus, bis eine Administration sie unter **Administration > Öffentliche Galerie** einschaltet ([Einstellungen](./settings/index.md#public-gallery)). **Nur Mitglieder** (Members only) zeigt sie jedem angemeldeten Benutzer unter **Teilen**. **Alle** (Everyone) öffnet sie unter der Adresse des Servers für Besucher ohne Konto. Solange sie aus ist, öffnet die Adresse des Servers wie bisher die Anmeldeseite.

Standardmäßig macht niemand mit. Um deine öffentlichen Fotos dort zu zeigen, schalte unter **Einstellungen > Öffentliche Galerie > Meine öffentlichen Fotos in der öffentlichen Galerie zeigen** ein. Nur du kannst das für dich ein- oder ausschalten, eine Administration nicht. Die Karte zeigt, was Besucher von deinen Fotos sehen. Schaltest du es aus, verschwinden sie wieder aus der Galerie. Sie bleiben trotzdem auf ihren eigenen Links und auf deinem [öffentlichen Profil](#public-user-profiles). Nur Fotos, die du öffentlich gemacht hast ([Öffentlich machen](#making-individual-photos-public)), werden gezeigt. Nie Fotos, die nur in einem öffentlichen Album liegen oder hinter einem Fotolink.

Die Galerie hat vier Reiter:

- **Zeitleiste** (Timeline): die Tage der Fotos aller, neueste zuerst. Jedes Foto zeigt, wessen es ist. Fotos von Personen, die kein Datum teilen (oder die kein Datum haben), stehen am Ende, in einer Gruppe ohne Datum und in keiner bestimmten Reihenfolge. So verrät die Reihenfolge nicht, wann sie aufgenommen wurden. Ein Tag nennt seine Stadt nur, wenn alle Fotos des Tages von Personen stammen, die ihre Orte teilen.
- **Orte** (Places): die Städte, in denen die Fotos entstanden sind, mit den Fotografen, die sie gemacht haben. Nur Städte, nie eine Straße oder ein Punkt auf der Karte, und nur bei Personen, die teilen, wo ihre Fotos entstanden sind. Eine Stadt öffnet ihre Fotos in der Zeitleiste.
- **Personen** (People): die Personen, die jeder Fotograf benannt hat, für Fotografen, die die Namen der Personen auf ihren Fotos teilen. Zwei *Mia* von zwei Fotografen bleiben zwei Kacheln, und jede zeigt, wessen Fotos es sind. Eine Person öffnet ihre Fotos in der Zeitleiste. Nicht benannte Gesichter werden nie gezeigt.
- **Fotografen** (Photographers): alle, die mitmachen. Jeder öffnet seine Fotos in der Zeitleiste.

Die Chips über den Reitern grenzen Zeitleiste, Orte und Personen auf einen Fotografen ein. Die Adresse behält den Reiter und die Filter. So zeigt ein Link allen dieselbe Ansicht.

Was ein Besucher von jedem Foto sieht, folgt den [Einstellungen für öffentliche Links](./settings/index.md#public-sharing-defaults) seines Besitzers, Besitzer für Besitzer, wie bei einem Fotolink. Das Foto selbst, der Name seines Besitzers, und Datum, Städte, benannte Personen, Kamerainformationen und Bildbeschreibungen nur dort, wo der Besitzer sie teilt. Die Listen der Galerie enthalten nie die Koordinaten oder Adresse eines Fotos, auch nicht bei Besitzern, die ihren Standort teilen. Dateinamen und Ordner, ausgeblendete, archivierte und private Fotos, Alben, Tags, Favoriten und Bewertungen werden nie gezeigt. Ein angemeldeter Benutzer sieht die Galerie genauso wie ein Besucher, auch seine eigenen Fotos.

Suchmaschinen sollen die Galerie nicht indexieren, außer die Administration erlaubt es.

## Fotos in einer Familie teilen {#sharing-photos-in-a-family}

LibrePhotos hat noch keine gemeinsame Bibliothek, in der mehrere Personen dieselben Fotos gemeinsam besitzen ([#395](https://github.com/LibrePhotos/librephotos/issues/395)). Jedes Foto gehört genau einem Benutzer, mit eigenen Gesichtern, Alben, Bewertungen und Bearbeitungen. Deshalb können zwei Benutzer nicht denselben Ordner scannen. LibrePhotos lehnt einen Scan-Ordner ab, der sich mit dem eines anderen Benutzers überschneidet (siehe [Mehrere Benutzer verwalten](./managing-users.md)). Ein Haushalt kann seine Fotos trotzdem schon heute teilen, mit einer dieser Einrichtungen.

### Einrichtung 1: ein Familienkonto {#setup-1-a-family-account}

Lege ein Konto für das gemeinsame Familienarchiv an und gib ihm den Familienordner als Scan-Ordner. Jeder bekommt außerdem ein persönliches Konto für seine eigenen Fotos.

- Das Familienkonto benennt die Personen, legt Alben an und teilt sie mit den Konten der Einzelnen.
- Jeder sieht die Familienfotos unter **Mit dir geteilt**, mit ihren Orten, Dingen und, wenn das Familienkonto [Namen teilt](#what-the-users-you-share-with-see), mit ihren Personen.
- Nur das Familienkonto kann die Familienfotos bearbeiten, Personen benennen oder Alben ändern. Dafür muss jemand sich damit anmelden.

### Einrichtung 2: jeder teilt seine eigenen Fotos {#setup-2-everyone-shares-their-own-photos}

Jeder scannt seinen eigenen Ordner und teilt Alben oder einzelne Fotos mit den anderen.

- Jeder behält seine eigenen Favoriten, Gesichter und privaten Fotos.
- Unter **Mit dir geteilt** sieht jeder die Orte und Dinge der anderen zusammengefasst und ihre Personen je Besitzer.
- Eine Reise, die beide Partner fotografiert haben, bleibt in zwei Bibliotheken. Einer legt ein Album an und gibt dem anderen **Kann Fotos hinzufügen**. So landen beide Hälften in [einem Album](#albums-others-can-add-to).

### Einrichtung 3: eure Bibliotheken gegenseitig teilen {#setup-3-share-your-libraries-with-each-other}

<Since version="1.5.0" />

Jeder scannt seinen eigenen Ordner und [teilt seine ganze Bibliothek](#sharing-your-whole-library) mit den anderen. Dabei wählt er, was sie sehen. Jeder schaltet **In meiner Zeitleiste anzeigen** für die Bibliotheken ein, die er zwischen seinen eigenen Fotos sehen will.

- Jeder behält seine eigenen Favoriten, Gesichter, Alben und ausgeblendeten Fotos.
- Neue Fotos erscheinen bei den anderen, ohne dass etwas erneut geteilt werden muss.
- Die anderen können ansehen, suchen und herunterladen, aber nicht bearbeiten. Für Fotos, die mehrere Personen ändern sollen, nimm Einrichtung 1.

### Einrichtung 4: ein gemeinsamer Login {#setup-4-one-shared-login}

Alle melden sich mit demselben Konto an. Das ist die einfachste Einrichtung. Aber niemand hat eigene Favoriten, Bewertungen oder private Fotos, und jeder sieht alles, auch das, was jemand für sich behalten wollte.

### Einrichtung 5: nur die Personen teilen, die wichtig sind {#setup-5-share-the-people-who-matter}

Jeder behält seine eigene Bibliothek und teilt die Personen, die den anderen wichtig sind. Zum Beispiel die Kinder mit beiden Großeltern ([Eine Person teilen](#sharing-a-person)). Neue Fotos von ihnen erreichen die anderen, sobald du sie freigibst.

### Was noch nicht möglich ist {#what-is-not-possible-yet}

- Fotos gemeinsam besitzen oder eine Bibliothek, die mehrere Benutzer scannen und ändern: [#395](https://github.com/LibrePhotos/librephotos/issues/395). [Deine ganze Bibliothek teilen](#sharing-your-whole-library) teilt sie nur zum Ansehen.
- Die Personen, die jemand mit dir geteilt hat, auf deine eigene Seite Personen übernehmen: [#632](https://github.com/LibrePhotos/librephotos/issues/632).
