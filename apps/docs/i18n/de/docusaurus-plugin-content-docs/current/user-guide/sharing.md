---
title: "Teilen"
description: "Fotos, Alben, Personen oder deine ganze Bibliothek mit anderen Benutzern deiner LibrePhotos-Installation teilen."
sidebar_position: 6
---

LibrePhotos bietet mehrere Wege, deine Fotos und Alben zu teilen: mit anderen Benutzern deiner Installation oder öffentlich mit jedem über einen Link. Diese Seite handelt von Menschen, die ein Konto auf deiner LibrePhotos-Installation haben. Für alle anderen siehe [Öffentliche Links](public-links.md).

## Die Seite Teilen {#the-sharing-page}

Die Seite **Teilen** (**Teilen** in der Seitenleiste oder der Reiter **Teilen** unten auf dem Bildschirm auf dem Handy) ist deine zentrale Stelle für alles, was du teilst. Sie gibt einen Überblick über:

- **Deine Bibliothek**: mit wem du deine ganze Bibliothek teilst und was jeder davon sieht ([Deine ganze Bibliothek teilen](#sharing-your-whole-library))
- **Mit dir geteilte Bibliotheken**: die Bibliotheken, die andere Benutzer mit dir teilen. Diese Zeile erscheint erst, wenn jemand etwas teilt.
- **Namen**: <Since version="1.10.0" /> wer deine Namen für Gesichter bekommt, und **Namen von** jemandem, der seine mit dir teilt ([Namen teilen](#sharing-names))
- **Öffentliche Fotos**: andere Benutzer deiner Installation, die ihr Profil öffentlich gemacht haben
- **Mit dir geteilt**: Fotos und Alben, die andere mit dir geteilt haben
- **Von dir geteilt**: Fotos und Alben, die du mit anderen geteilt hast
- **Öffentliche Links**: Alben und Fotos, die du über einen Link öffentlich geteilt hast. Eine Albumkarte zeigt den Titel des Albums und die Anzahl der Fotos. Eine Fotokarte zeigt **Freigabelink** und wann du den Link gemacht hast, oder **Öffentliches Foto** und den Tag, an dem das Foto aufgenommen wurde.

### Warum sehe ich Teilen nicht? {#when-sharing-shows}

<Since version="1.9.0" /> Mit der App für Windows oder den Mac öffnet sich LibrePhotos am Anfang nur auf deinem Computer. Niemand könnte sehen, was du teilst. **Teilen** und die Knöpfe dafür erscheinen, sobald eines davon stimmt:

- LibrePhotos ist [für andere Geräte offen](./other-devices.md).
- Es gibt [ein weiteres Konto](./managing-users.md).
- Etwas von dir ist öffentlich, zum Beispiel ein Link, den du früher gemacht hast.

Bis dahin steht bei einem offenen Foto **Foto herunterladen** dort, wo später **Freigabelink** steht. Auf einem Server, zum Beispiel mit Docker, ist Teilen immer da.

## Alben mit Benutzern teilen {#sharing-albums-with-users}

Du kannst jedes eigene Album mit anderen Benutzern deiner LibrePhotos-Installation teilen:

1. Öffne das Album, das du teilen willst.
2. Öffne das **⋮** (**Albumaktionen**) rechts in der Kopfzeile des Albums und wähle **Teilen**.
3. Suche Benutzer und wähle für jeden eine Rolle: **Kein Zugriff**, **Kann ansehen** oder **Kann Fotos hinzufügen**.

Denselben Dialog öffnest du auch über die Teilen-Aktion auf der Karte des Albums unter **Alben**. Oder du wählst beim Auswählen von Fotos in der Auswahlleiste das **Dreipunkt-Menü** (⋮) unter **Albumaktionen**.

Geteilte Alben erscheinen beim Empfänger im Bereich Teilen. Er öffnet **Teilen**, klickt auf die Kachel **Mit dir geteilt** und dann auf den Reiter **Alben**. Die Seite heißt dort *Von anderen geteilte Alben*.

<Since version="1.8.0" /> Zwei Änderungen am selben Album gleichzeitig bleiben beide erhalten. Schaltest du **Ort** unter **Was Mitglieder sehen** aus, während ein anderer Tab das Album umbenennt, teilt oder viele Fotos hinzufügt, bleibt der Standort aus. Ein Album, das du inzwischen löschst, bleibt gelöscht.

## Alben, zu denen andere etwas hinzufügen können {#albums-others-can-add-to}

<Since version="1.5.0" />

Ein Benutzer, dem du **Kann Fotos hinzufügen** gibst, wird Mitwirkender. Er fügt Fotos aus seiner eigenen Bibliothek zu deinem Album hinzu, zum Beispiel wenn ihr beide den Hund fotografiert. Seine Fotos bleiben seine. Das Album verknüpft sie nur. Nichts wird kopiert oder verschoben, und ein Foto aus dem Album zu nehmen, löscht es nie.

**Fotos hinzufügen.** Ein Mitwirkender wählt Fotos überall in seiner Bibliothek aus, öffnet das Menü **+** und wählt **Album**. Unter **Mit dir geteilt, du kannst hinzufügen** wählt er dein Album. Der nächste Schritt sagt, wer die Fotos sehen wird und was davon (siehe unten). **Hinzufügen zu** fügt sie hinzu. Ausgeblendete Fotos lassen sich nicht hinzufügen. Niemand fügt Fotos hinzu, solange das Album [gesperrt](./albums.md) ist.

**Was jede Person darf**

| | Besitzer | Kann Fotos hinzufügen | Kann ansehen |
|---|---|---|---|
| Album und seine Fotos sehen | ✓ | ✓ | ✓ |
| Eigene Fotos hinzufügen | ✓ | ✓ | |
| Fotos aus dem Album nehmen | jedes Foto | nur die Fotos, die sie selbst hinzugefügt haben | |
| Umbenennen, Cover festlegen, sperren, Album löschen | ✓ | | |
| Mit anderen teilen, Rollen ändern, öffentlicher Link | ✓ | | |

Auf der Seite des Albums klickt ein Mitwirkender auf **Auswählen**, wählt die Fotos aus, die er hinzugefügt hat, und klickt auf **Aus Album entfernen**. Ein Foto, das eine andere Person hinzugefügt hat, zeigt den Grund, warum es sich nicht entfernen lässt.

**Verlassen und Rollen.** Verlässt ein Mitwirkender das Album, oder setzt du ihn auf **Kann ansehen** oder **Kein Zugriff**, verschwinden die Fotos, die er hinzugefügt hat, sofort aus dem Album. Sie bleiben in seiner Bibliothek. Der Teilen-Dialog fragt vorher und sagt, wie viele Fotos das Album verlassen.

### Was Mitglieder von jedem Foto sehen {#what-members-see-of-each-photo}

Mitglieder sehen immer die Fotos und ihre Daten. Jedes dieser Details sehen sie nur dort, wo **beide** Seiten es erlauben:

- **Ort**, **Namen von Personen**, **Kamerainformationen**, **Bildbeschreibungen** und **Originaldateien**.
- Was Mitglieder sehen dürfen, legt der Besitzer des Albums unter **Was Mitglieder sehen** im Teilen-Dialog fest. Alles ist standardmäßig an. Deine eigenen Fotos sehen Mitglieder deshalb so, wie sie vorher aussahen.
- Ein Mitwirkender legt fest, was die anderen von den Fotos sehen, die er hinzufügt. Das macht er im Schritt vor dem Hinzufügen oder später unter **Was andere von meinen Fotos sehen** im **⋮** des Albums. Alles ist aus, bis er es einschaltet. Die Tabelle zeigt die Wahl des Albums, seine eigene und das Ergebnis.
- Namen von Personen auf Fotos des Besitzers brauchen außerdem [Namen von Personen auf geteilten Fotos anzeigen](#what-the-users-you-share-with-see).

Manche Dinge werden über ein Album nie geteilt. Dazu gehören Dateiname und Ordner, Bewertungen und Favoriten, ob ein Foto ausgeblendet oder im Papierkorb ist, die anderen Alben des Fotos und sein Bearbeitungsverlauf. Ein Foto, das sein Besitzer ausblendet oder in den Papierkorb verschiebt, verschwindet für alle anderen aus dem Album.

Ohne **Originaldateien** bekommt ein Mitglied, das ein Foto herunterlädt oder ein Video abspielt, eine Kopie in voller Größe ohne die Metadaten der Datei. Das Original bekommt es nicht. Das gilt wie bei einer [geteilten Bibliothek](#sharing-your-whole-library). Das Original enthält alles, was die Kamera aufgezeichnet hat, auch den Aufnahmeort.

Dieselben Auswahlen gelten unter **Mit dir geteilt**. Die Fotos des Albums erscheinen unter den Orten der Mitglieder nur, wenn **Ort** an ist. Unter ihren Dingen erscheinen sie nur, wenn **Bildbeschreibungen** an ist, und unter ihren Personen nur, wenn **Namen von Personen** an ist. Jedes Foto dort zeigt nur, was das Album erlaubt. Ein Foto, das der Besitzer auch einzeln mit dir geteilt hat, zeigt, was diese Freigabe zeigt.

Teilt der Besitzer des Fotos außerdem seine ganze Bibliothek mit dir, entscheiden die Einstellungen dieser Freigabe, was du von seinen Fotos siehst. Das gilt auch in Alben.

### Kommentare und Likes {#comments-and-likes}

<Since version="1.5.0" />

Alle in einem geteilten Album, der Besitzer eingeschlossen, können die Fotos kommentieren und liken. Öffne ein Foto von der Seite des Albums und öffne den Infobereich (**Infobereich einblenden** oder `i`). Unter **Kommentare** siehst du die Kommentare, das Herz und wer das Foto geliked hat. Dort gibt es auch ein Feld zum Schreiben. **Enter** sendet, **Shift+Enter** beginnt eine neue Zeile.

- Kommentare gehören zum Album, nicht zum Foto. Dasselbe Foto in einem anderen Album hat eigene Kommentare, die nur die Personen dieses Albums sehen.
- Ein Kommentar ist reiner Text, höchstens 1000 Zeichen lang. Links und Formatierungen werden so angezeigt, wie du sie eingegeben hast.
- Deine eigenen Kommentare bearbeitest und löschst du über ihr **⋮**. Der Besitzer des Albums kann jeden Kommentar löschen. Er kann Kommentare und Likes auch über **Mitglieder können kommentieren und liken** im Teilen-Dialog des Albums ausschalten. Dann bleiben vorhandene Kommentare sichtbar, aber niemand kann einen neuen schreiben.
- Verlässt ein Foto das Album oder verlässt ein Mitwirkender das Album und nimmt seine Fotos mit, werden die Kommentare und Likes dieser Fotos gelöscht. <Since version="1.8.0" /> Ein Kommentar oder Like, der gesendet wird, während das Foto das Album verlässt, wird abgelehnt („No such photo in this album“, Kein solches Foto in diesem Album). Zweimal gleichzeitig zu liken, etwa durch ein doppeltes Tippen, ergibt einen einzigen Like.
- Damit eine Person ein Album nicht überflutet, kann jeder Benutzer höchstens 30 Kommentare oder Likes pro Minute abgeben.

### Wo die Fotos eines Mitwirkenden erscheinen {#where-a-contributors-photos-show}

Nur im Album selbst. Sie sind nicht in der Zeitleiste des Albumbesitzers, in der Suche, bei den Orten oder in den Downloads. Sie sind auch nicht bei den Orten, Dingen und Personen von **Mit dir geteilt** und nie auf dem **öffentlichen Link** des Albums. Der zeigt nur die eigenen Fotos des Besitzers.

Ein Album enthält nur Fotos, die sein Besitzer oder ein aktueller Mitwirkender hinzugefügt hat. Seit 1.5.0 werden alte Verweise auf Fotos anderer Benutzer in einem Album beim Update entfernt.

## Eine Person teilen {#sharing-a-person}

<Since version="1.5.0" />

Du kannst eine deiner Personen teilen, zum Beispiel dein Kind mit den Großeltern, ohne ein Album oder deine ganze Bibliothek zu teilen. Öffne die Person unter **Personen**, öffne das **⋮** (**Personenaktionen**) und wähle **Teilen…**. Schalte jeden Benutzer ein, der die Fotos sehen soll. Er kann sie nur ansehen.

Die Gesichtserkennung kann sich irren. Eine falsche Zuordnung würde jemandem ein Foto geben, das mit der Person nichts zu tun hat. Deshalb sehen die Personen, mit denen du teilst, ein Foto nur, wenn **beide** der folgenden Bedingungen erfüllt sind:

- **Du hast dem Gesicht auf dem Foto die Person zugewiesen.** Ein Gesicht, das die Gesichtserkennung nur vorgeschlagen hat, oder eine Gruppe von Gesichtern wie *Unbenannte Person 12* zählt nie. Nur Personen, die du benannt hast, lassen sich teilen.
- **Du hast das Foto zum Teilen freigegeben.** Die Fotos, die du der Person zuordnest, bevor du sie zum ersten Mal teilst, sind sofort freigegeben. Denn das hast du so gewählt. Fotos, die du danach zuordnest, warten. Das gilt auch, wenn du einen Benutzer ausschaltest und wieder einschaltest. Die Seite der Person zeigt dann, wie viele warten. **Prüfen** zeigt sie, jedes mit einem Häkchen. Die angehakten werden geteilt, wenn du bestätigst. Ein Foto ohne Häkchen wird dauerhaft zurückgehalten.

Nimmst du die Zuordnung weg, blendest das Foto aus oder verschiebst es in den Papierkorb, verschwindet es sofort für sie. Schaltest du einen Benutzer in **Teilen…** aus, endet sein Zugriff auf alle Fotos der Person.

Sie sehen jedes Foto und sein Datum. Zwei Schalter in **Teilen…** fügen mehr hinzu. Beide sind standardmäßig aus: **Wo die Fotos aufgenommen wurden** und **Namen der anderen Personen auf diesen Fotos**. Kamerainformationen, Bildbeschreibungen und Originaldateien werden auf diesem Weg nie geteilt. Ein Download ist eine Kopie ohne die Metadaten der Datei.

<Since version="1.8.0" /> Speicherst du **Teilen…** für dieselbe Person in zwei Tabs im selben Moment, zählt die Liste, die zuletzt gespeichert wurde.

Die Personen, mit denen du teilst, finden die Person unter **Mit dir geteilt** im Reiter **Personen**. Dort steht auch, wessen Person es ist (*Mila, geteilt von Anna*).

## Fotos mit Benutzern teilen {#sharing-photos-with-users}

Du kannst einzelne Fotos oder eine Auswahl von Fotos mit anderen Benutzern teilen:

1. Wähle ein oder mehrere Fotos aus einer beliebigen Ansicht aus.
2. Klicke auf das Dreipunkt-Menü (⋮, **Fotoaktionen**) und wähle **Teilen**. Auf einem breiten Bildschirm macht der Teilen-Knopf in der Auswahlleiste dasselbe.
3. Suche Benutzer und schalte das Teilen für jeden ein oder aus.

Geteilte Fotos erscheinen beim Empfänger im Bereich Teilen, gruppiert nach der Person, die sie geteilt hat. Er öffnet **Teilen**, klickt auf die Kachel **Mit dir geteilt** und dann auf den Reiter **Fotos**. Die Seite heißt dort *Von anderen geteilte Fotos*.

<Since version="1.8.0" /> Teilst du dieselben Fotos mit jemandem und nimmst das Teilen fast gleichzeitig zurück, etwa mit zwei schnellen Klicks oder aus zwei Tabs, gewinnt die letzte Änderung. Das gilt auch auf seinem Handy. Das Teilen mit einem Benutzer, den es nicht mehr gibt, wird abgelehnt („No such user“, Kein solcher Benutzer).

## Deine ganze Bibliothek teilen {#sharing-your-whole-library}

<Since version="1.5.0" />

Du kannst deine ganze Bibliothek mit einem anderen Benutzer teilen, nur zum Ansehen. Er sieht deine Fotos und Videos, sobald du sie hinzufügst. Du musst Alben oder Fotos nicht einzeln teilen. Nichts wird verschoben und nichts kopiert. Die Fotos, ihre Personen, Alben und Bearbeitungen bleiben deine. Du kannst jederzeit aufhören.

### Eine Freigabe starten {#starting-a-share}

1. Öffne **Teilen**. Der Abschnitt **Deine Bibliothek** steht oben.
2. Klicke auf **Meine Bibliothek teilen**.
3. Wähle unter **Mit** den Benutzer.
4. Schalte unter **Was die Person sieht** ein, was er sehen soll. Jeder Schalter beginnt aus.
5. Klicke auf **Mit Ben teilen** (mit dem Namen der Person).

### Was sie sehen {#what-they-see}

| | Sie sehen es |
|---|---|
| Fotos und Videos und ihre Daten | Immer |
| **Ort**: GPS-Position, Ortsnamen, die Karte und die Orte | Nur wenn der Schalter an ist |
| **Personennamen**: die Gesichtsrahmen und Namen der Personen, die du benannt hast | Nur wenn der Schalter an ist. Nicht benannte Gesichter und Gruppen wie *Unbenannte Person 12* werden nie gezeigt |
| **Kamerainformationen**: Hersteller, Modell, Objektiv und Belichtung | Nur wenn der Schalter an ist |
| **Bildbeschreibungen und Texte**: deine Beschreibungen, erzeugte Bildbeschreibungen und Texte, die in Fotos gefunden wurden | Nur wenn der Schalter an ist. Eine erzeugte Bildbeschreibung kann die Person und den Ort nennen. Deshalb braucht sie auch **Ort** und **Personennamen** |
| **Originaldateien herunterladen** | Nur wenn der Schalter an ist. Ist er aus, ist ein Download eine Kopie in voller Größe ohne die Metadaten der Datei |
| <Since version="1.5.0" /> Das [Urheberrecht, der Urheber und die Lizenz](./rights.md) des Fotos | Immer, auch ohne Lizenz |
| Ausgeblendete Fotos, der Papierkorb, Alben, Tags, Favoriten und Bewertungen, Bearbeitungsverlauf, Dateinamen und Ordner | Nie |

:::caution
Eine Originaldatei enthält ihre GPS-Position, die Seriennummer der Kamera und die Schlagwörter in der Datei selbst. Das gilt, egal, was der Schalter **Ort** sagt. Schalte **Originaldateien herunterladen** nur für jemanden ein, dem du auch zeigen würdest, wo deine Fotos entstanden sind. Ist er aus, sind Downloads und Videos Kopien ohne diese Metadaten. Vorschaubilder enthalten sie nie.
:::

**Die Suche folgt denselben Regeln.** Ist **Ort** aus, findet seine Suche deine Fotos nicht über einen Ortsnamen. Ist **Personennamen** aus, findet sie deine Fotos nicht über den Namen einer Person. Dasselbe gilt für Bildbeschreibungen und Kameras. Die Suche nach dem, was auf einem Foto zu sehen ist, etwa *beach* oder *dog*, funktioniert, weil sie das Foto sehen.

<Since version="1.7.0" /> Ist die [semantische Suche](./search.md#semantic-search) eingeschaltet, findet seine Suche deine Fotos auch nach Bedeutung, egal welche Schalter an sind. *sunset at the beach* (Sonnenuntergang am Strand) findet ein Foto, das so aussieht, genauso wie seine eigenen Fotos. Der Treffer kommt aus dem Bild selbst und nicht aus Ort, Personen, Bildbeschreibungen oder Kamera. Deine Fotos und seine werden zusammen sortiert, der beste Treffer zuerst. Nur die Fotos, die die Freigabe zeigt, können treffen. Ausgeblendete oder gelöschte nie. Eine Suche mit einem [Suchfilter](./search.md#search-filters) lässt deine Fotos aus, wie bei Wörtern auch.

Er kann deine Fotos öffnen, durchsuchen und herunterladen. Er kann sie nicht bearbeiten, löschen, favorisieren, bewerten oder ausblenden. Er kann sie auch nicht zu seinen Alben hinzufügen oder die Personen ändern.

Die Schalter gelten auch für Fotos und Alben, die du einzeln mit diesem Benutzer teilst. Hast du einmal deine ganze Bibliothek mit jemandem geteilt, bestimmen die Schalter, was er von jedem deiner Fotos sieht.

### Eine Freigabe ändern oder beenden {#changing-or-stopping-a-share}

Jede Person, mit der du deine Bibliothek teilst, steht unter **Deine Bibliothek**. Dabei steht eine Zeile, die sagt, was sie sehen (zum Beispiel *Kein Ort*, *Personen*, *Nur Kopien*), und ob sie deine Fotos in ihrer Zeitleiste zeigen. Klicke auf **Was Ben sieht** (mit dem Namen der Person), um:

- einen Schalter ein- oder auszuschalten. Die Änderung wird sofort gespeichert.
- **Foto aus Sicht von Ben ansehen**: dein neuestes Foto, mit dem, was du siehst, neben dem, was er sieht.
- **Teilen beenden**. Er verliert den Zugriff sofort, auch auf Fotolinks, die er schon geöffnet hat. Fotos und Alben, die du einzeln mit ihm geteilt hast, bleiben geteilt.

<Since version="1.8.0" /> Beendest du das Teilen deiner Bibliothek mit der letzten Person, löscht ein Hintergrundauftrag die Kopien ohne Metadaten, die LibrePhotos für sie angelegt hat. Das gilt auch, wenn zwei Freigaben gleichzeitig enden, der Server direkt danach neu startet oder jemand noch gerade eine Kopie herunterlädt.

<Since version="1.8.0" /> Die Kopie folgt dem Foto. Wurde seine Datei ersetzt und gescannt, oder hast du eine andere seiner Dateien als Hauptdatei gewählt, bekommen die Personen eine Kopie dieses Bildes.

<Since version="1.8.0" /> Ersetzt du die Datei eines Fotos oder Videos auf dem Server, ist der nächste Download nach dem Scan, der sie liest, eine Kopie der neuen Datei.

<Since version="1.8.0" /> Nachdem du ein Foto gedreht hast und die Drehung in seine Datei geschrieben ist, bekommen die Leute eine gedrehte Kopie, auch wenn der Server die Kopie davor nicht löschen konnte (unter Windows, während jemand sie herunterlud). Kopien, die der Server nicht löschen konnte, entfernt die tägliche Bereinigung. Darf der Server nicht in seinen Medienordner schreiben, antwortet ein Download ohne Originaldateien mit "nicht gefunden" statt mit einem Serverfehler.

### Eine mit dir geteilte Bibliothek {#a-library-shared-with-you}

Wenn jemand seine Bibliothek mit dir teilt, zeigt **Teilen** sie unter **Mit dir geteilte Bibliotheken**. Klicke darauf, um die Bibliothek zu öffnen. Sie ist nur zum Ansehen und zeigt eine Zeitleiste ihrer Tage. Die Seite sagt, was der Besitzer teilt. Ein Tag zeigt keinen Ort, wenn der Besitzer Standorte nicht teilt.

Schalte **In meiner Zeitleiste anzeigen** ein, um seine Fotos zwischen deinen auf der Seite **Fotos**, in deiner Suche und in seinen Tagesgruppen zu sehen. Seine Fotos haben einen kleinen Avatar in der Ecke. Der Titel sagt, wessen Fotos enthalten sind. Der Schalter ist aus, wenn eine Freigabe beginnt. Nur du kannst ihn ein- oder ausschalten. Archivierte Fotos bleiben aus deiner Zeitleiste draußen, wie bei ihm, sind aber auf der Seite Bibliothek.

Der Infobereich seines Fotos sagt, wessen Foto es ist. Bei jedem Feld, das er nicht mit dir teilt, steht dort, dass er es nicht mit dir teilt. Die Bedienelemente des Fotos fehlen. Es ist nur zum Ansehen.

Um eine Bibliothek zu verlassen, öffne sie, klicke rechts neben ihrem Titel auf das **⋮** und wähle **Bibliothek von Anna verlassen** (mit dem Namen des Besitzers). LibrePhotos fragt vorher. Der Besitzer kann sie dir wieder teilen.

<Since version="1.8.0" /> Eine Seite, eine Suche oder die Details eines Fotos aus einer geteilten Bibliothek zeigen die Fotos so, wie die Freigabe war, als sie zu laden begann. Verlässt du die Bibliothek oder beendet der Besitzer das Teilen oder schaltet einen Schalter an, während etwas lädt, zeigt es weiter die Fotos, wie die Freigabe damals war. Es zeigt nie mehr, als sie erlaubte. Das Video eines Bewegungsfotos braucht weiterhin **Originaldateien herunterladen**.

## Namen teilen {#sharing-names}

<Since version="1.10.0" />

Auf einem Familienfest weiß oft nur eine Person, wer der entfernte Verwandte ist. Teile deine Namen, und LibrePhotos schlägt sie für dieselben Gesichter in den Fotos von jemand anderem vor. Die Person antwortet mit **Ja** oder **Nein**. Ohne ihr Ja bekommt nichts einen Namen.

1. Öffne **Teilen** und klicke in der Zeile **Namen** auf **Namen teilen**.
2. Wähle unter **Mit**, wer deine Namen bekommt.
3. Wähle unter **Wessen Namen** entweder **Alle** oder **Gruppen** und die [Personengruppen](./albums.md#groups-of-people), die du teilen willst. **Neue Gruppe** legt gleich dort eine an. Eine leere Gruppe lässt sich nicht wählen.
4. Klicke auf **Mit Ben teilen** (mit dem Namen der Person).

Hast du noch niemanden benannt, führt der Dialog stattdessen mit **Personen benennen** zu deinen Gesichtern.

Die Vorschläge erscheinen nach ein, zwei Minuten auf der Seite **Gesichter** der anderen Person. Ein Punkt an **Teilen** weist sie darauf hin, bis sie nachgesehen hat. **Prüfen** neben **Namen von Anna** öffnet die Gesichter, die auf eine Antwort warten, siehe [Namen von anderen](./face-suggestions.md#names-from-others). Namen, die du später vergibst, und Fotos, die sie hinzufügt, kommen ebenso schnell von selbst dazu. Bei einem neuen Namen erscheint der Punkt wieder. Das gilt nur in eine Richtung. Willst du auch die Namen der anderen Person, muss sie ihre mit dir teilen.

### Was die andere Person erfahren kann {#what-they-can-learn}

- **Dass du diese Person benannt hast, und wie.** Sieht jemand auf ihren Fotos aus wie eine Person, die du benannt hast, sieht sie deinen Namen dafür und dass er von dir kommt. *Omas Pflegerin* erscheint so, wie du es geschrieben hast. Soll jemand nicht dabei sein, teile nur Gruppen, in denen er nicht ist.
- **Sonst nichts.** Sie sieht weder deine Fotos noch deine Gesichter, nicht, wie viele Fotos du von jemandem hast, und keine Liste deiner Namen. Ein Name ohne passendes Gesicht auf ihren Fotos erscheint nie.

Personen, die du [ausgeblendet](./albums.md#hiding-people) hast, und Gruppen wie *Unbenannte Person 12* werden nie geteilt. Eine Person zählt, sobald du mindestens drei ihrer Gesichter benannt hast.

### Ändern oder beenden {#changing-or-stopping-names}

Klicke in der Zeile **Namen** neben einer Person auf **Ändern**, um andere Gruppen zu wählen, oder auf **Teilen beenden**, das noch einmal nachfragt. Beides gilt sofort. Auch wer die Namen bekommt, kann es beenden: mit **Beenden** neben **Namen von Anna**.

Vorschläge ohne Antwort verschwinden. **Namen mit einem Ja bleiben**: Das sind jetzt eigene Namen der anderen Person auf ihren eigenen Fotos, und du kannst sie nicht zurücknehmen.

## Was die Personen sehen, mit denen du teilst {#what-the-users-you-share-with-see}

<Since version="1.5.0" />

Teilst du ein Album oder ein Foto mit einem anderen Benutzer, sieht er jedes geteilte Foto mit seinem Datum, seinem Ort und seinen Dingen (was das Foto zeigt, etwa *beach* oder *tram*). Die geteilten Fotos findet er unter den Orten und Dingen im Bereich [Mit dir geteilt](#shared-with-me). Sie werden nur aus den Fotos gezählt, die du mit ihm geteilt hast. Deine anderen Fotos vom selben Ort erscheinen nie, auch nicht in einer Anzahl.

Die Personen auf einem Foto sind anders, denn ein Name ist persönlich. Die Benutzer, mit denen du teilst, sehen Personen nur, wenn du es erlaubst:

- Öffne **Einstellungen** und schalte unter **Teilen** **Namen von Personen auf geteilten Fotos anzeigen** ein. Standardmäßig ist es aus.
- Auch dann sehen sie nur die Personen, die du benannt hast. Nicht benannte Gesichter, Gruppen wie *Unbenannte Person 12* und die Vorschläge der Gesichtserkennung werden ihnen nie gezeigt.
- Die Einstellung gilt für alles, was du mit anderen Benutzern teilst, für Alben und einzelne Fotos.

Die Teilen-Dialoge sagen dasselbe in einem Satz unter der Liste der Benutzer.

Teilst du außerdem [deine ganze Bibliothek](#sharing-your-whole-library) mit jemandem, entscheidet für diese Person der Schalter **Personennamen** dieser Freigabe und nicht diese Einstellung.

Öffentliche Links nutzen diese Einstellung nicht. Was ein Besucher eines öffentlichen Albums oder Fotolinks sieht, legen die [Fotodetails](public-links.md#photo-details) des Links fest. **Erkannte Gesichter teilen** zeigt dort auch nur die Personen, die du benannt hast.

## Bearbeitete Fotos {#edited-photos}

<Since version="1.7.0" />

Wenn du ein Foto teilst, das du [bearbeitet](./editing-photos.md) hast, sehen und laden alle, mit denen du es teilst, das bearbeitete Bild herunter. Nie deine Originaldatei. Das betrifft Benutzer, mit denen du das Foto oder ein Album teilst, Mitglieder des Albums, Personen, mit denen du deine Bibliothek teilst, und Besucher eines öffentlichen Links. Das gilt auch dann, wenn **Originaldateien** oder **Originaldateien herunterladen** an ist, und solange das bearbeitete Bild in voller Größe noch erstellt wird. Siehe [Downloads und Teilen](./editing-photos.md#downloads-and-sharing).

## Deine geteilten Inhalte verwalten {#managing-your-shared-content}

### Von mir geteilt {#shared-by-me}

Öffne **Teilen** und klicke auf die Kachel **Von dir geteilt**. Die Seiten heißen *Von dir geteilte Fotos* und *Von dir geteilte Alben*. Dort siehst du:

- **Reiter Fotos**: alle Fotos, die du geteilt hast, gruppiert nach Empfänger
- **Reiter Alben**: alle Alben, die du geteilt hast, gruppiert nach Empfänger

### Mit mir geteilt {#shared-with-me}

Öffne **Teilen** und klicke auf die Kachel **Mit dir geteilt**. Die Seiten heißen *Von anderen geteilte Fotos* und *Von anderen geteilte Alben*. Dort siehst du:

- **Reiter Fotos**: Fotos, die andere mit dir geteilt haben, gruppiert nach Absender
- **Reiter Alben**: Alben, die andere mit dir geteilt haben, gruppiert nach Absender
- **Reiter Orte**: die Orte der Fotos, die mit dir geteilt wurden, direkt oder in einem Album. Ein Ort, von dem mehrere Personen Fotos geteilt haben, ist eine einzige Kachel. *Lisbon* enthält also die Lissabon-Fotos aller. Seine Zahl zählt nur die Fotos, die mit dir geteilt wurden.
- **Reiter Dinge**: die Dinge, die die geteilten Fotos zeigen, auf dieselbe Weise
- **Reiter Personen**: die Personen, die ihre Besitzer auf den mit dir geteilten Fotos benannt haben, jeweils mit dem Hinweis, wessen Person es ist (*Mom, geteilt von Alice*). Zwei *Mom* bleiben zwei Kacheln. Du siehst die Personen eines anderen nur, wenn er [es erlaubt](#what-the-users-you-share-with-see).

Klicke auf einen Ort, ein Ding oder eine Person, um die Fotos zu sehen, die dir darunter geteilt wurden. Sie sind nach Absender gruppiert. Ist darunter nichts mehr mit dir geteilt, sagt die Seite das.

Im Infobereich eines Fotos, das dir jemand direkt geteilt hat, siehst du seine Personen (wenn der Besitzer seine Namen teilt), seine Dinge und wer es geteilt hat. Du kannst sie nicht ändern. Das ist Sache des Besitzers.

### Ein mit dir geteiltes Album verlassen {#leaving-an-album-shared-with-you}

<Since version="1.4.0" /> Ein Album, das dir jemand geteilt hat, bleibt in deiner Liste, bis du es verlässt. Öffne das **⋮** auf dem Cover des Albums unter **Von anderen geteilte Alben** oder das **⋮** (**Albumaktionen**) rechts in der Kopfzeile der Albumseite und wähle **Album verlassen**. LibrePhotos fragt vorher. Nach deiner Bestätigung werden dir das Album und seine Fotos unter Teilen nicht mehr gezeigt. In der Handy-App verschwindet es bei der nächsten Synchronisierung.

Nur du verlässt es. Der Besitzer behält das Album, es bleibt mit allen anderen geteilt, und der Besitzer sieht dich unter **Von dir geteilte Alben** für dieses Album nicht mehr. Er kann es dir jederzeit wieder teilen. Ein Album, das du selbst besitzt, kannst du nicht verlassen. Lösche es oder beende das Teilen.

<Since version="1.5.0" /> Konntest du Fotos hinzufügen, verlassen die Fotos, die du hinzugefügt hast, das Album mit dir. Sie bleiben in deiner Bibliothek.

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
- Die Personen, die jemand mit dir geteilt hat, auf deine eigene Seite Personen übernehmen: Sie bleiben unter **Mit dir geteilt**. Du kannst aber ihre Namen für die Gesichter auf deinen eigenen Fotos bekommen: [Namen teilen](#sharing-names).

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Alben mit Benutzern teilen](#sharing-albums-with-users): Wenn dasselbe Album zweimal gleichzeitig geändert wurde, konnte die Änderung, die zuletzt fertig wurde, den **Ort** wieder einschalten oder ein gelöschtes Album leer zurückbringen.
- [Kommentare und Likes](#comments-and-likes): Ein Kommentar, der geschrieben wurde, während sein Foto aus dem Album genommen war, blieb erhalten und erschien wieder, wenn das Foto zurückkam. Ein Doppeltipp konnte mit einem Serverfehler antworten.
- [Eine Person teilen](#sharing-a-person): Wenn du **Teilen…** für dieselbe Person in zwei Tabs im selben Moment gespeichert hast, konnten beide Listen zusammengefügt werden, und jemand, den du gerade ausgeschaltet hattest, blieb darin.
- [Fotos mit Benutzern teilen](#sharing-photos-with-users): Wenn du dieselben Fotos fast gleichzeitig mit jemandem geteilt und das Teilen wieder zurückgenommen hast, konnte ein Foto, dessen Teilen du zurückgenommen hast, auf seinem Handy bleiben.
- [Eine Freigabe ändern oder beenden](#changing-or-stopping-a-share): Die Kopien ohne Metadaten, die LibrePhotos für die Personen macht, mit denen du teilst, konnten auf der Festplatte des Servers bleiben, nachdem du das Teilen beendet hast.
- [Eine Freigabe ändern oder beenden](#changing-or-stopping-a-share): Wenn ein Foto eine andere Hauptdatei bekam, bekamen die Personen weiter eine Kopie der ersten. Kopien, die vor dem Update angelegt wurden, werden einmal neu erstellt, wenn jemand sie anfordert. Das kann einen Moment dauern und klappt nur, solange die Originaldatei gelesen werden kann.
- [Eine Freigabe ändern oder beenden](#changing-or-stopping-a-share): Wenn du die Datei eines Fotos oder Videos auf dem Server ersetzt hast, bekamen die Personen weiter eine Kopie der alten Datei, bis du das Teilen mit allen beendet hast.
- [Eine mit dir geteilte Bibliothek](#a-library-shared-with-you): Wenn du eine geteilte Bibliothek verlassen hast, während noch etwas lud, konnte die Bibliothek weiterhin die Orte, Kartenpositionen und Bewertungen der Fotos zeigen.

**Bis 1.6.0**

- [Was sie sehen](#what-they-see): Die Suche der Personen, mit denen du teilst, fand deine Fotos nur über Wörter und erst nach ihren eigenen.

**Bis 1.4.0**

- [Alben mit Benutzern teilen](#sharing-albums-with-users): Jeder Benutzer hatte einen Ein-/Ausschalter statt einer Rolle, und alle, mit denen du ein Album geteilt hast, konnten es nur ansehen.
- [Mit mir geteilt](#shared-with-me): Es gab die Reiter Orte, Dinge und Personen nicht, und das Detailfenster eines mit dir geteilten Fotos zeigte nur Datum und Ort.

**Bis 1.3.0**

- [Die Seite Teilen](#the-sharing-page): Fotokarten unter **Öffentliche Links** hatten keine Beschriftung.
- [Ein mit dir geteiltes Album verlassen](#leaving-an-album-shared-with-you): Nur der Besitzer konnte ein Album von deiner Liste nehmen, indem er das Teilen beendete.
