---
title: "Einstellungen"
description: "Kurze Erklärung, wo die Einstellungen sind"
sidebar_position: 19
---

Im Moment gibt es drei Arten von Einstellungen.

## Profil {#profile}

Öffne deine Profileinstellungen mit **Kontomenü > Profil**. Auf einem Handy tippst du auf dein Bild am rechten Ende der unteren Leiste und dann auf **Profil**.

Hier kannst du deinen Namen, dein Foto, deine E-Mail-Adresse, dein Passwort und deine Sprache ändern. Du kannst auch festlegen, ob dein Profil für alle erreichbar sein soll oder nicht.

- **Avatar**, **Vorname** und **Nachname** werden angezeigt, wenn du Bilder mit anderen Benutzern teilst oder wenn dein Profil öffentlich erreichbar ist.
- **E-Mail** ist die Adresse, an die der Link zum Zurücksetzen deines Passworts geschickt wird. Der Link **Passwort vergessen?** erscheint auf der Anmeldeseite erst, wenn ein Administrator ausgehende E-Mails eingerichtet hat (Administration → Seiteneinstellungen → E-Mail (SMTP)). Und das Zurücksetzen deines eigenen Passworts klappt nur, wenn dein Konto eine E-Mail-Adresse hat. Hat es keine, kann ein Administrator dein Passwort trotzdem für dich zurücksetzen, unter Administration → Benutzer.
- Mit **Passwort ändern** änderst du dein Passwort. <Since version="1.8.0" /> Ein neues Passwort oder eine neue **E-Mail** braucht dein **Aktuelles Passwort**. Die Seite fragt unter den Passwortfeldern danach. Falsche Eingaben sind begrenzt: pro Anmeldung (standardmäßig 10 pro Stunde) und pro Konto (30 pro Stunde). So kann jemand mit einer kopierten Anmeldung dich nicht daran hindern, dein Passwort in deinem eigenen Browser zu ändern. Ein Konto, das sich nur mit Single Sign-on anmeldet, hat dort kein Passwort einzugeben, und die Seite fragt nicht danach. Es kann innerhalb von 10 Minuten nach der Anmeldung ein Passwort festlegen oder seine E-Mail-Adresse ändern. Danach bietet die Seite **Erneut anmelden** an, was wieder mit Single Sign-on anmeldet. Wenn du das Passwort änderst, wirst du überall sonst sofort abgemeldet: Deine anderen Browser, Geräte und API-Skripte brauchen das neue Passwort. Der Browser, in dem du es geändert hast, bekommt eine neue Anmeldung und bleibt angemeldet. Speicherst du das Passwort, das du schon hast, ändert sich nichts.
- <Since version="1.8.0" /> Eine neue **E-Mail**, die du hier eingibst, wird nicht dafür verwendet, eine Anmeldung per Single Sign-on mit deinem Konto zu verbinden, bis ein Admin sie im Benutzer-Editor festlegt. Siehe [Welchen Adressen vertraut wird](./single-sign-on.md#which-addresses-are-trusted).
- **Sprache auswählen** legt die Sprache von LibrePhotos in diesem Browser fest.
- **Öffentliches Teilen** legt fest, ob man dich überall finden kann.

## Einstellungen {#settings}

Diese Einstellungen gehören dir. Sie ändern, was du siehst und wie LibrePhotos deine Fotos liest und speichert. Bei allen anderen ändert sich nichts.

<Since version="1.8.0" /> Bekommt das Speichern dieser Einstellungen innerhalb von 30 Sekunden keine Antwort, sagt LibrePhotos das und liest deine Einstellungen erneut. Deine Änderungen bleiben, sodass du sie noch einmal speichern kannst.

<Since version="1.8.0" /> Die Seite hat fünf Teile: **Sprache und Aussehen**, **Konto und Fotoordner**, **Fotos**, **Personen, Dinge und Suche** und **Teilen**. Jeder Teil beginnt mit dem, was die Leute am häufigsten ändern. Der Rest liegt im selben Teil hinter **Erweitert** und ist geschlossen, wenn du die Seite öffnest. Die meisten brauchen ihn nie. Nichts wurde entfernt, und was du gewählt hattest, bleibt, wie es ist.

**Erweitert** öffnet sich in der Karte seines Teils. So siehst du, zu welchem Teil eine Einstellung gehört. Jede Gruppe von Einstellungen darin hat eine eigene Überschrift, und **Erweitert ausblenden** an ihrem Ende schließt den Teil wieder.

Unter **Erweitert** listet die Seite auf, was du anders als im Standard eingestellt hast, zum Beispiel **Anders als der Standard: Zeitzone**. So siehst du es, ohne den Teil zu öffnen. Der Standard ist das, was ein neues Konto bekommt, und `GET /api/user-setting-defaults/` sendet ihn.

### Einen Abschnitt finden {#finding-a-section}

<Since version="1.4.0" /> Die Einstellungsseite und die Administration haben beide eine Liste **Auf dieser Seite**. Auf einem breiten Bildschirm steht sie rechts neben den Karten. Auf einem Handy oder in einem schmalen Fenster ist sie eine Reihe von Schaltflächen unter der oberen Leiste, die seitlich scrollt. Der Eintrag der Karte, die du gerade siehst, ist hervorgehoben. Wählst du einen Eintrag, scrollt die Seite zu seiner Karte.

Jede Karte hat außerdem einen eigenen Link. Fahre mit der Maus über den Titel einer Karte und klicke auf das **#** daneben, um den Link zu kopieren, zum Beispiel `https://photos.example.com/settings#settings-faces` oder `/admin#admin-services`. Öffnest du so einen Link, scrollt die Seite direkt zu dieser Karte und umrandet sie kurz. Das ist praktisch, wenn du jemandem eine Einstellung zeigen willst. <Since version="1.8.0" /> Ein Link zu einer Karte unter **Erweitert** öffnet zuerst diesen Teil. Links aus der Zeit vor 1.8.0 funktionieren weiterhin.

Du kannst auch suchen: Drücke <kbd>Ctrl</kbd>+<kbd>K</kbd> und tippe, was du ändern willst, zum Beispiel `time zone`, `captions` oder `duplicate`. Das Ergebnis öffnet die passende Karte.

### Sprache und Aussehen {#interface}

- **Sprache auswählen** legt die Sprache von LibrePhotos in diesem Browser fest. Sie wird auch für die Namen der [Dinge](../search.md) verwendet, die LibrePhotos in deinen Fotos findet.
- <Since version="1.8.0" /> **Hell oder dunkel** ist das Aussehen von LibrePhotos auf diesem Gerät: hell, dunkel oder wie das Gerät.
- **Zeit pro Foto in der Diashow** ist, wie lange jedes Foto in einer Diashow stehen bleibt. Standard: 5 Sekunden.
- <Since version="1.5.0" /> **Neuigkeiten nach Updates anzeigen**: Nachdem LibrePhotos aktualisiert wurde, zeigt eine kleine Karte **Neuigkeiten** einmal die Höhepunkte der neuen Version, in der Ecke der ersten Seite, die du öffnest. Schalte es aus, wenn du die Karte nie sehen willst. **Kontomenü > Neuigkeiten** zeigt dir die Höhepunkte in jedem Fall jederzeit. Standard: **An**. Siehe [Die Karte „Neuigkeiten“](../../installation/upgrading.md#whats-new).
- <Since version="1.8.0" /> **Erinnerungen über der Zeitleiste anzeigen** zeigt die Reihe mit [Erinnerungen](../memories.md) oben auf der Seite **Fotos**. Schalte es aus, wenn du die Zeitleiste ohne sie willst; die Seite **Erinnerungen** bleibt, wo sie ist. Standard: **An**.

### Konto und Fotoordner {#account-and-photo-folder}

**Profil öffnen** führt zu deinem Namen, deinem Bild, deiner E-Mail-Adresse und deinem Passwort ([Profil](#profile)).

**Fotoordner** ist der Ordner, dessen Fotos LibrePhotos zeigt, mit den Ordnern darin. Ein Admin sieht ihn hier und kann ihn ändern:

- **Anderen Ordner wählen** öffnet ein Fenster mit derselben Liste von Ordnern wie bei den ersten Fragen (siehe
  [Wo sind deine Fotos?](../first-steps.md#photo-folder)). Klicke auf den Ordner mit deinen Fotos und dann auf **Meine
  Fotos einlesen**. LibrePhotos beginnt, den neuen Ordner zu lesen. Die Fotos, die es schon aus dem alten Ordner zeigt,
  bleiben, auch während die Festplatte mit dem alten Ordner nicht angeschlossen ist.
- <Since version="1.8.0" /> **Diesen Ordner nicht mehr verwenden** fragt vorher nach. Danach sucht LibrePhotos dort nicht mehr nach neuen Fotos, auch nicht in einem Scan, der gerade läuft. Du kannst auch keine Fotos mehr aus dem Browser oder der Handy-App hinzufügen, bis du einen anderen Ordner wählst. Die Fotos, die LibrePhotos schon zeigt, bleiben, und nichts im Ordner wird gelöscht. Eine Bibliothek mit [weiteren Ordnern](../library.md#library-folders) behält ihren Hauptordner, bis diese entfernt sind, unter **Administration > Benutzer > Bearbeiten > Bibliotheksordner**.

![Das Fenster, das Anderen Ordner wählen öffnet: Wo sind deine Fotos? Die Fotos, die LibrePhotos schon zeigt, bleiben. Die Liste der Ordner mit den Laufwerken Daten (D:) und Fotos (E:) und den anderen Ordnern von Anna, der gewählte Ordner Fotos und die Schaltflächen Abbrechen und Meine Fotos einlesen.](/img/guide/choose-another-folder.webp)

Nur ein Admin kann Ordner wählen. Andere Benutzer lesen hier, ob ein Ordner für sie gewählt wurde. Siehe [Das Scan-Verzeichnis eines Benutzers ändern](../managing-users.md#changing-a-users-scan-directory).

### Fotos {#photos}

<Since version="1.4.0" /> **Wie du deine besten Fotos markierst** legt fest, wie du Fotos im Web bewertest. Standard: **Favoriten**.

- **Favoriten**: ein Schalter mit einem Stern. Wenn du ein Foto zum Favoriten machst, bekommt es so viele Sterne, wie unter **Sterne für einen Favoriten** eingestellt sind. Nimmst du es wieder heraus, setzt das die Bewertung auf 0. Das löscht auch eine Sternebewertung, die das Foto hatte, zum Beispiel eine 5-Sterne-Bewertung aus Lightroom oder digiKam. Ist **Änderungen in Dateien schreiben** an, wird die 0 auch in die Datei geschrieben.
- **Sterne**: Bewerte Fotos mit 1 bis 5 Sternen in der Fotoansicht (Tasten `0` bis `5`) und auf der Fotoseite, sieh ihre Sterne im Raster und lege sie für eine Auswahl mit **Bewertung festlegen** fest. Den Favoriten-Schalter gibt es in diesem Modus nicht, deshalb ändert sich eine Bewertung nur, wenn du sie festlegst. Siehe [Fotos mit Sternen bewerten](../viewing-photos.md#rating-photos-with-stars).

Bis 1.7.0 hieß das **Bewertungsart**.

Der Rest dieses Teils liegt unter **Erweitert**.

#### Dateien, Favoriten und Zeitzone {#metadata-options}

- **Änderungen in Dateien schreiben** kopiert einen Teil deiner Änderungen in deine Dateien, damit andere Apps sie sehen. Jede Option sagt, was sie schreibt. Standard: **Aus**.
  - **Aus**: Änderungen bleiben in LibrePhotos. Deine Dateien werden nie verändert.
  - **In Sidecar-Datei speichern**: Bewertungen, Datumsangaben, Drehungen, Bildbeschreibungen, Tags, Orte und Rechte werden in eine `.xmp`-Datei neben dem Foto geschrieben (eine vorhandene, sonst eine neue `IMG.jpg.xmp`, siehe [Welche Sidecar-Datei geschrieben wird](../exif-data.md#which-sidecar-is-written)). Das Foto selbst wird nicht verändert.
  - **In Mediendatei speichern**: Bewertungen, Datumsangaben, Drehungen, Bildbeschreibungen, Tags, Orte und Rechte werden in die Fotodatei selbst geschrieben. Das verändert deine Originale, mache also ein Backup. Drehungen werden nur in JPEG-, PNG-, TIFF- und WebP-Dateien geschrieben. Andere Formate wie HEIC, AVIF und RAW behalten ihre Drehung in LibrePhotos.

  Tags werden als Schlagwörter der Datei geschrieben. <Since version="1.5.0" /> Auch Copyright-Vermerke, Urheber und Lizenzen werden geschrieben ([Copyright und Lizenzen](../rights.md#in-your-files)). Titel werden nicht geschrieben. Namen von Personen werden nur mit **Namen von Personen in deine Fotodateien schreiben** geschrieben (siehe [Personen](#face-options)). Die Tags, die jede Änderung schreibt, stehen in [Exif-Daten](../exif-data.md#what-librephotos-writes), und [Das Zurückschreiben rückgängig machen](../exif-data.md#undoing-write-back) sagt, wie du sie zurücknimmst. Während du ein Datum, eine Bildbeschreibung, Tags oder einen Ort im [Infobereich des Fotos](../viewing-photos.md#photo-details-sidebar) bearbeitest, sagt eine Zeile unter dem Editor, ob diese Änderung die Datei erreicht. In Fotos, die aus [Nextcloud](../library.md#nextcloud-integration) importiert wurden, wird nie geschrieben: LibrePhotos arbeitet mit einer lokalen Kopie, die der nächste Scan ersetzt, wenn sich die Datei auf dem Server ändert, und nichts wird zurückgeladen. Die Änderungen an diesen Fotos bleiben in LibrePhotos. <Since version="1.4.0" /> Bis 1.3.0 hieß diese Einstellung **Synchronisiere Metadaten auf Festplatte** (englisch **Synchronize metadata to disk**). Sie schrieb keine Bildbeschreibungen, Tags oder Orte, und sie schrieb in die lokalen Kopien von Nextcloud-Fotos.
- <Since version="1.4.0" /> **Bisherige Änderungen in Dateien schreiben** unter der Wahl darüber schreibt mit **Jetzt schreiben** die Änderungen, die du vor dem Einschalten gemacht hast und die nur in LibrePhotos liegen. Es schreibt, was deine Fotos tragen: Bewertungen über 0, Datumsangaben und Orte, die du von Hand festgelegt hast, Drehungen, Bildbeschreibungen, die du geschrieben hast, Tags (als Schlagwörter) und, wenn **Namen von Personen in deine Fotodateien schreiben** an ist, die Namen von Personen. Ein Foto ohne all das bekommt keinen Schreibvorgang und keine neue Sidecar-Datei. Der Satz über der Schaltfläche nennt die Arten und die Zahl der Fotos. Das Fenster davor listet jede Art mit ihrer Anzahl auf. Bei Sidecar-Dateien ist es eine einfache Bestätigung. Bei Mediendateien fragt es in Rot, weil sich deine Originale ändern. Es läuft als Job **Metadaten in Dateien schreiben**: Die Zeile zeigt, wie weit er ist, und die Jobliste zeigt die Fotos, die nicht geschrieben werden konnten. Die Schaltfläche wartet, solange **Änderungen in Dateien schreiben** auf **Aus** steht oder eine Änderung hat, die du nicht gespeichert hast. Siehe [Die Änderungen einer ganzen Bibliothek schreiben](../exif-data.md#writing-the-edits-of-a-whole-library). <Since version="1.5.0" /> Es schreibt auch das Copyright, den Urheber und die Lizenz, die du in LibrePhotos festgelegt hast.
- **Sterne für einen Favoriten** ist die Zahl der Sterne, die ein Foto braucht, um ein Favorit zu sein. Dateien kennen nur Sterne und haben keinen eigenen Favoriten. Im Modus **Sterne** entscheidet sie trotzdem, welche Fotos die Seite Favoriten und der Favoritenfilter der Zeitleiste zeigen. Standard: `4`
- **Zeitzone** wird von den [Datumsregeln](./date-rules) verwendet, die „in user default timezone“ (in der Standard-Zeitzone des Benutzers) sagen (zum Beispiel die Aufnahmezeit von Videos, die Kameras in UTC speichern, und Dateizeiten). Sie entscheidet auch, welcher Tag für [Erinnerungen](../memories.md) heute ist. Sie ändert nicht, wie Datumsangaben angezeigt werden, und LibrePhotos schreibt sie nie in deine Dateien. Wenn du sie änderst, bekommen Fotos, die schon in deiner Bibliothek sind, kein neues Datum: Führe danach **Erneut scannen** aus oder <Since version="1.4.0" /> klicke auf der Seite Bibliothek unter **Datumsangaben** auf **Anwenden** ([Die Regeln anwenden](./date-rules.md#applying-the-rules)). Standard: `UTC`
- <Since version="1.5.0" /> **Rechte für deine Fotos**, eine eigene Karte, enthält den Urheber, den Copyright-Vermerk (`{year}` wird zu dem Jahr, in dem ein Foto aufgenommen wurde) und die Lizenz, die deine Fotos bekommen, wenn ihre Dateien keine nennen: neue Fotos, wenn sie gescannt werden, und die Fotos, die du schon hast, wenn du auf **Auf meine Fotos anwenden…** klickst. Dann wirst du gefragt, ob nur ergänzt werden soll, was fehlt, oder ob jedes Foto geändert werden soll. Siehe [Copyright und Lizenzen](../rights.md#default-rights-for-your-photos).

#### Wie LibrePhotos das Datum eines Fotos findet {#how-librephotos-finds-the-date-of-a-photo}

Ein Foto kann an mehreren Stellen sagen, wann es aufgenommen wurde. Diese Regeln entscheiden, welche Stelle zählt. Siehe [Datumsregeln](./date-rules).

#### Kurz hintereinander aufgenommene Fotos {#set-burst-detection-rules}

Das ist die geordnete Liste der Regeln, die die [Stapelerkennung](../stacks-and-file-variants.md) verwendet, wenn sie Serienaufnahmen sucht, also Fotos, die schnell hintereinander aufgenommen wurden.

Die Regeln gehören zu zwei Arten, die als Markierung **Zuverlässig** oder **Schätzen** angezeigt werden (bis 1.7.0: **Hart** und **Weich**):

- Regeln der Art **Zuverlässig** lesen, was die Kamera vermerkt hat, und sind standardmäßig eingeschaltet: **EXIF Burst Mode Tag** (EXIF-Markierung für Serienaufnahmen), **EXIF Sequence Number** (EXIF-Folgenummer) und **Filename Burst Pattern** (Muster für Serienaufnahmen im Dateinamen, für Namen wie `IMG_001_BURST001` oder `photo (1)`).
- Regeln der Art **Schätzen** sind Schätzungen. Sie sind vorhanden, aber standardmäßig ausgeschaltet: **Timestamp Proximity** (Zeitnähe: Fotos innerhalb von etwa zwei Sekunden von derselben Kamera) und **Visual Similarity** (visuelle Ähnlichkeit: Fotos, die direkt aufeinander folgen und sich ähnlich sehen).

Jede Regel kannst du ein- oder ausschalten, löschen oder zum Umordnen der Liste verschieben. **Regel hinzufügen** öffnet einen durchsuchbaren Katalog weiterer Regeln, darunter **Filename Burst Suffix Only** (nur Endung für Serienaufnahmen im Dateinamen), **Custom Filename Pattern** (eigenes Dateinamenmuster) und eine großzügigere **Timestamp Proximity (Loose)** (Zeitnähe, großzügig: etwa fünf Sekunden, jede Kamera). **Auf Standard zurücksetzen** stellt den Standardsatz wieder her. Die Parameter jeder Regel sind fest und werden nur zur Ansicht gezeigt. Einen Parameter-Editor gibt es hier nicht.

#### Doppelte Fotos {#duplicate-detection}

Das sind deine persönlichen Standardwerte für die Auswahl **Erkennungsoptionen** auf der Seite Duplikate. Sie füllen diese Auswahl vor, bevor du auf **Duplikate erkennen** klickst, und starten nichts von selbst. Siehe [Duplikaterkennung](../duplicate-detection.md) für den Ablauf der Prüfung.

- **Wie ähnlich sich zwei Fotos sein müssen** ist dort die **Visuelle Empfindlichkeit**: **Streng** (wenigste Treffer, am sichersten), **Normal** (der ausgewogene Standard) oder **Großzügig** (meiste Treffer, manche davon falsch). Standard: **Normal**
- **Jede Suche mit einer leeren Liste beginnen** ist dort **Ausstehende Duplikate entfernen**: Duplikate, über die du noch nicht entschieden hast, werden vor einer neuen Suche von der Liste genommen. Kein Foto wird gelöscht. Standard: **Aus**

#### Videos {#experimental-options}

**Jedes Video vor dem Abspielen umwandeln** wandelt jedes Video beim Abspielen in H.264 um, auch die, die dein Browser so hätte abspielen können. Du brauchst es selten: Ein Video, das dein Browser nicht abspielen kann, wird auch ohne diesen Schalter umgewandelt (siehe [Videos, die dein Browser nicht abspielen kann](../viewing-photos.md#videos-your-browser-cannot-play)). Umwandlungen sind auf 720 Zeilen begrenzt. Wenn du das einschaltest, siehst du also auch ein 4K-Video in 720p.

Wenn du ein Video zum ersten Mal abspielst, das gerade umgewandelt wird, wird es beim Abspielen umgewandelt. Eine Umwandlung, die live geschieht, hat keine bekannte Länge. Deshalb hat dieses erste Abspielen keine Dauer, und man kann nicht springen: Die Fortschrittsleiste und die Tastenkürzel zum Spulen tun nichts, und der Player sagt das. Wenn du fertig bist mit Ansehen, wird dieselbe Umwandlung im Hintergrund in eine Datei geschrieben. Das geschieht danach und nicht gleichzeitig, damit es das Video, das du siehst, nie verlangsamt. Jedes spätere Abspielen dieses Videos kommt dann aus dieser Datei: ein gewöhnliches Video mit einer Dauer, einer funktionierenden Fortschrittsleiste und funktionierenden Spultasten.

Umgewandelte Kopien liegen unter `protected_media/transcoded/` und kosten zwischen 10 und 20 MB pro Minute Video, je nachdem, wie viel Bewegung darin ist. Der Speicher ist begrenzt und räumt die Videos auf, die du am längsten nicht angesehen hast. Ein Administrator kann die Obergrenze ändern oder alles ausschalten, mit [`TRANSCODE_CACHE_MAX_GB`](../../installation/environment-variables.md#cached-video-conversions).

### Personen, Dinge und Suche {#people-things-and-search}

**Personen benennen** öffnet die [Seite zum Benennen von Personen](../face-recognition.md). Der Rest dieses Teils liegt unter **Erweitert**.

#### Dinge und Suche {#scan-confidence}

**Wie viele Dinge LibrePhotos in einem Foto benennt** legt fest, wie sicher LibrePhotos sein muss, bevor es ein Ding benennt, zum Beispiel einen Strand oder einen Hund. **Nur sichere** benennt weniger, **Mehr** und **Alle** benennen mehr, und mehr davon sind falsch. Es gilt für neue Fotos. Für alle anderen wählst du **Dinge für alle Fotos neu finden** auf der Seite Bibliothek. Standard: **Standard**. Bis 1.7.0 hieß das **Konfidenzniveau**.

##### Fotos, die nur so ähnlich aussehen wie deine Suche {#semantic-search}

**Fotos, die nur so ähnlich aussehen wie deine Suche** legt fest, wie viele Fotos eine Suche hinzufügt, weil sie dem Suchtext ähneln: bis zu 100, 50 oder 10. **Keine** sucht nur nach Text. Standard: bis zu 100. Mehr dazu in [Suche](../search.md#enabling-semantic-search). <Since version="1.7.0" /> Bis 1.6.0 war der Standard **Keine**.

#### Personen {#face-options}

LibrePhotos steckt Gesichter, die sich ähnlich sehen und noch keinen Namen haben, in eine Gruppe, damit du sie in einem Zug benennen kannst ([Gesichtsgruppen](../face-recognition.md)). Die meisten dieser Einstellungen bestimmen, wie das geschieht. Wie sicher ein vorgeschlagener Treffer sein muss, stellst du im Gesichter-Dashboard mit **Wie sicher ein Vorschlag sein muss** im **Filter** ein, nicht hier.

- <Since version="1.5.0" /> **Kleine Gesichter auslassen** überspringt die Gesichter, die der Gesichtsdetektor findet und die kleiner sind als ein Anteil der kürzeren Seite des Fotos, zum Beispiel Fremde weit im Hintergrund oder Gesichter in einer Menschenmenge. Die Optionen sind **Aus**, `2%`, `4%` und `8%`. Daneben markiert ein Beispielfoto mit einem gestrichelten roten Kasten die Gesichter, die eine Wahl überspringt, und die Zeile darunter sagt, was das in Pixeln heißt (4% sind unter 43 px bei einem Foto, das 1080 px hoch ist). Es gilt für Fotos, die ab jetzt gescannt werden: Gesichter, die schon gefunden wurden, bleiben (lösche sie im [Gesichter-Dashboard](../face-recognition.md#delete-faces)). Gesichtsbereiche, die in der Datei gespeichert sind, und Gesichter, die du [von Hand einzeichnest](../face-recognition.md#add-a-face-the-scan-missed), bleiben immer erhalten. Standard: **Aus**.
- **Gesichter für eine Gruppe** ist die kleinste Zahl von Gesichtern, die eine Gruppe bilden. Eine kleinere Zahl macht mehr Gruppen. Die Optionen sind **Automatisch**, `2`, `4`, `8` und `16`. Standard: **Automatisch**, das LibrePhotos für dich entscheiden lässt.
- **Wie streng die Gruppen sind**: Eine höhere Zahl gruppiert nur Gesichter, die sich deutlich ähnlich sehen, und lässt mehr Gesichter ohne Gruppe. Die Optionen sind `1`, `2`, `4`, `8` und `16`. Standard: `1`
- **Gruppen zusammenführen, die wie dieselbe Person aussehen** führt Gruppen zusammen, deren Gesichter so nah beieinander liegen. Ein höherer Wert führt mehr Gruppen derselben Person zusammen, und **Sehr hoch** kann auch ähnlich aussehende Menschen wie Geschwister zusammenführen. Die Optionen sind **Aus** (0), **Klein** (0.9), **Normal** (0.95), **Hoch** (1.0) und **Sehr hoch** (1.05), Abstände zwischen Gesichtscodierungen, auf die Länge 1 skaliert (zwei Fotos derselben Person liegen etwa 0.9 auseinander). Standard: **Normal**. <Since version="1.4.0" /> Bis 1.3.0 waren die Optionen 0.025 bis 0.2, zu klein, um überhaupt etwas zusammenzuführen. Eine gespeicherte Wahl behält ihren Namen, wenn du aktualisierst.
- **Namen von Personen in deine Fotodateien schreiben**: Wenn eingeschaltet, werden die Gesichter eines Fotos als XMP-MWG-RS-Bereichs-Tags in eine Sidecar-Datei oder in deine Bilddateien geschrieben, je nach Wahl unter **Änderungen in Dateien schreiben**. Das geschieht immer, wenn du ein Gesicht benennst, hinzufügst, löschst oder wiederherstellst (steht diese Einstellung auf **Aus**, ist der Schalter deaktiviert und nichts wird geschrieben). So bleiben Gesichtsdaten in Apps wie Lightroom, digiKam und XnView erhalten. Die Namen der Personen werden den Schlagwörtern des Fotos hinzugefügt. Siehe [Gesichtsbereiche](../exif-data.md#face-regions). Standard: **Aus**

Bis 1.7.0 hießen diese **Minimale Gesichtsgröße**, **Minimale Clustergröße**, **Minimale Samples**, **Cluster-Auswahl-Epsilon** und **Gesichtsmarkierungen in Bilddateien schreiben**.

#### Bildbeschreibungen {#caption-context}

Diese Schalter sagen dem Modell für Bildbeschreibungen, was LibrePhotos über ein Foto schon weiß, damit die Bildbeschreibung sagen kann, wer darauf ist und wo es aufgenommen wurde. Alle sind standardmäßig an.

- **Nutzen, was LibrePhotos über ein Foto weiß** schaltet das Wissen ein. Standard: **An**
- **Sagen, wer auf dem Foto ist** nimmt den Namen einer erkannten Person in die Aufforderung an das Modell auf, damit er in der Bildbeschreibung vorkommen kann. Nur verfügbar, solange der Schalter darüber an ist. Standard: **An**
- **Sagen, wo das Foto aufgenommen wurde** nimmt den ermittelten Ort des Fotos in die Aufforderung an das Modell auf. Nur verfügbar, solange der Schalter darüber an ist. Standard: **An**

Siehe [Bildbeschreibungen](../image-captioning.md) für das Modell selbst.

### Teilen {#sharing}

<Since version="1.9.0" /> Dieser Teil erscheint, [sobald Teilen möglich ist](../sharing.md#when-sharing-shows).

**Namen von Personen auf geteilten Fotos anzeigen**: Die Leute, mit denen du Fotos teilst, sehen immer das Datum, den Ort und die Dinge auf einem Foto. Mit dieser Einstellung sehen sie auch die Namen, die du Personen gegeben hast. Standard: **Aus**. Der Rest dieses Teils liegt unter **Erweitert**.

#### Was deine öffentlichen Links zeigen {#public-sharing-defaults}

Diese Schalter bestimmen, was öffentliche Links zeigen. Fotolinks verwenden sie immer, auch Links, die du schon erstellt hast. Schaltest du einen aus, verbirgt das also diese Angabe auf jedem öffentlichen Fotolink auf einmal. Albumlinks verwenden sie, solange die eigenen Linkeinstellungen des Albums sie nicht überschreiben. Alle sind standardmäßig aus.

- **Aufnahmezeitpunkte teilen**: zeigen, wann Fotos aufgenommen wurden.
- **Ortsinformationen teilen**: zeigen, wo Fotos aufgenommen wurden.
- **Kamerainformationen teilen**: Marke, Modell und Einstellungen der Kamera zeigen.
- **Bildbeschreibungen teilen**: Beschreibungen der Fotos zeigen.
- **Erkannte Gesichter teilen**: die auf Fotos erkannten Personen zeigen.

#### Öffentliche Galerie {#public-gallery-user}

<Since version="1.5.0" /> Solange der Admin die [öffentliche Galerie](../sharing.md#public-gallery) geöffnet hat, folgt eine Karte **Öffentliche Galerie**: **Meine öffentlichen Fotos in der öffentlichen Galerie zeigen** (standardmäßig aus) stellt deine öffentlichen Fotos auf die Startseite des Servers, neben die aller anderen. Daneben listet **Was Besucher von deinen Fotos sehen** auf, was die Galerie zeigt, nach den Schaltern darüber.

<Since version="1.5.0" /> Bis 1.4.0 wurden diese Schalter nicht gespeichert: Nach dem Speichern (**Änderungen speichern?** → **Aktualisieren**) waren sie beim nächsten Besuch wieder aus, und öffentliche Links teilten nichts davon, außer ein Albumlink schaltete es ein.

## Administration {#admin-area}

Das sind Einstellungen, die für die ganze Installation gelten. Außer den Bereichen unten enthält die Administration auch die Bereiche **Dienste** und **Serverprotokolle**, die in [Bibliotheksverwaltung](../library.md) beschrieben sind.

## Seiteneinstellungen {#site-settings}

<Since version="1.8.0" /> Eine Einstellung bleibt, wie du sie gespeichert hast. Bis 1.7.0 konnte eine Einstellung, die gerade zum ersten Mal geändert wurde, in dem Augenblick auf ihren Standard zurückspringen, in dem ein Hintergrund-Worker sie zum ersten Mal las. Ein Schalter, den du ein- oder ausgeschaltet hattest, konnte bis zu einer Minute lang ignoriert werden. Wenn eine Einstellung nicht so ist, wie du sie gesetzt hast, setze sie noch einmal.

- **Benutzerregistrierung erlauben** schaltet auf der Anmeldeseite eine Schaltfläche zum Registrieren ein.
- **Uploads erlauben** legt fest, ob Hochladen möglich sein soll oder nicht.
- <Since version="1.5.0" /> **Single Sign-on**: Eine Gruppe mit den Schaltern für die Anmeldung über einen OpenID-Connect-Identitätsanbieter: **Single-Sign-on-Button anzeigen**, **Button-Beschriftung** und **Registrierung über Single Sign-on erlauben**. Sie listet die Anbieter auf, die in der Django-Administration eingerichtet sind, und warnt, wenn SSO noch nicht funktionieren kann. Siehe [Single Sign-on](./single-sign-on.md#telling-librephotos-about-the-provider).
- <Since version="1.5.0" /> **Nach neuen Versionen suchen**: Standardmäßig an. Einmal am Tag fragt das Backend, welche LibrePhotos-Version die neueste ist. Was dabei gesendet wird, hängt von **Diesen Server zählen** unten ab. Eine Zeile unter dem Schalter sagt, was die letzte Prüfung gefunden hat: auf dem neuesten Stand, eine neuere Version (oder dass du sie übersprungen hast, mit **Wieder anzeigen**), dass die Prüfung fehlgeschlagen ist oder dass sie aus ist. Er ist ausgeschaltet und gesperrt, wenn die Umgebungsvariable `UPDATE_CHECK` des Servers `false` ist, und Entwicklungs-Builds haben nichts zum Vergleichen. Siehe [Nach neuen Versionen suchen](../../installation/environment-variables.md#update-check) und [Die Karte „Update verfügbar“](../../installation/upgrading.md#update-available).
- <Since version="1.8.0" /> **Diesen Server zählen**: Standardmäßig an. Die tägliche Prüfung fragt bei stats.librephotos.app nach und sendet eine zufällige Kennung für diesen Server, seine Version und die Installationsart, damit das Projekt weiß, wie viele Server LibrePhotos benutzen. Schalte ihn aus, damit sie ohne diese Werte bei github.com nachfragt. Er funktioniert nur, solange **Nach neuen Versionen suchen** an ist, und ist auf aus gesperrt, wenn `UPDATE_CHECK_COUNT` `false` ist. Siehe [Diesen Server zählen](../../installation/environment-variables.md#update-check-count).
- <Since version="1.5.0" /> **Benutzern nach einem Update die Neuerungen zeigen**: Standardmäßig an. Nach einem Update sieht jeder Benutzer einmal eine kleine Karte **Neuigkeiten** mit den Höhepunkten der neuen Version. Sie sind Teil der App: Nichts wird heruntergeladen. Schalte es aus, um die Karte für alle zu verbergen. Jeder Benutzer kann sie auch für sich selbst ausschalten, unter **Einstellungen** > **Sprache und Aussehen**. Siehe [Die Karte „Neuigkeiten“](../../installation/upgrading.md#whats-new).
- <Since version="1.6.0" /> **Admins um Unterstützung für LibrePhotos bitten**: Standardmäßig an. Einmal, wenn die Bibliothek eines Admins zum ersten Mal gescannt und verarbeitet wurde, zeigt ein Dankesfenster, was LibrePhotos getan hat und was derselbe Speicherplatz bei Google One oder iCloud+ kosten würde. Es enthält Links, um das Projekt auf GitHub mit einem Stern zu markieren, es zu sponsern oder über PayPal zu spenden. Schließt du es oder öffnest einen seiner Links, ist es für immer verborgen. Die letzte Folie des Jahresrückblicks bittet Admins auch darum. Andere Benutzer werden nie um Geld gebeten: Deren Jahresrückblick endet mit einem Link, um das Projekt mit einem Stern zu markieren. Schalte es aus, damit auch Admins nie gefragt werden.
  - <Since version="1.8.0" /> Das Fenster wartet, bis der Scan fertig ist, und zählt deine Fotos in diesem Moment. Es nennt nur, was eingeschaltet ist: Ohne Gesichtserkennung spricht es nicht von Personen. Bis 1.7.0 konnte es eine Zahl aus der Mitte des ersten Scans zeigen.
  - <Since version="1.8.0" /> Das Fenster kommt von Niaz, der LibrePhotos betreut: Es sagt, dass LibrePhotos keine Investoren und keine Werbung hat und von den Menschen bezahlt wird, die es benutzen. Die letzte Folie des Jahresrückblicks bittet Admins um ein monatliches Sponsoring, damit es unabhängig bleibt.
- <Since version="1.6.0" /> **Jahresrückblick zu Weihnachten zeigen**: Standardmäßig an. Zwischen dem 20. Dezember und dem 6. Januar sieht jeder Benutzer einmal seinen **Jahresrückblick**: sein Jahr in Fotos (wie viele er gemacht hat, der Tag und der Monat mit den meisten Fotos, die Personen und Orte, die er am häufigsten fotografiert hat), auf deinem Server aus seinen eigenen Fotos berechnet. Er öffnet sich nicht von selbst für ein Jahr mit weniger als 10 Fotos. In dieser Zeit öffnet ihn **Kontomenü > Dein Jahresrückblick** in jedem Fall. Schalte es aus, damit er sich nicht von selbst öffnet.
- **Ausschlussmuster**: Mit Kommas getrennte Liste von Mustern, die ignoriert werden (z. B. '@eaDir,#recycle' für Synology-Geräte)
- <Since version="1.4.0" /> **Grenze für fehlende Fotos**: Der größte Anteil der Fotos eines Benutzers, den ein Scan auf einmal als fehlend markieren darf. Standard: `50%`. Wenn mehr als dieser Anteil der Fotos, und mehr als 100 Fotos, alle ihre Dateien verlieren würden, ändert der Scan nichts, und sein Job schlägt fehl mit „... photos would be marked missing. Nothing was changed. Is the library mounted?“ (... Fotos würden als fehlend markiert. Es wurde nichts geändert. Ist die Bibliothek eingebunden?). Das schützt die Bibliothek, wenn eine Festplatte oder Freigabe nicht eingebunden ist (siehe [Fehlende Fotos](../missing-photos.md#when-a-scan-asks-is-the-library-mounted)). Wenn du wirklich den größten Teil einer Bibliothek entfernt hast, stelle sie auf **100%** (aus), scanne und stelle sie wieder zurück. <Since version="1.8.0" /> Ein Scan mit der Grenze auf **100%** vergisst auch eine Festplatte oder Freigabe in der Bibliothek, die nicht mehr eingebunden ist, sodass ihre Fotos als fehlend markiert werden (siehe [Wenn eine Freigabe in der Bibliothek wegfällt](../missing-photos.md#when-a-share-in-your-library-drops)).
- <Since version="1.8.0" /> **Neue Fotos erscheinen von selbst**: LibrePhotos bemerkt, wenn Fotos in den Bibliotheksordnern hinzugefügt, geändert oder verschoben werden, und startet den Scan selbst. An im Windows- und Mac-Programm und in neuen Docker-Installationen. Aus in einer Docker-Installation, die von einer älteren Version aktualisiert wurde. Siehe [Neue Fotos erscheinen von selbst](../auto-scan.md#by-themselves).
- <Since version="1.4.0" /> **Bibliotheken automatisch scannen**: Scannt die Bibliothek jedes Benutzers nach einem Zeitplan auf neue und geänderte Dateien: **Aus** (der Standard), **Stündlich**, **Täglich** zu einer Uhrzeit oder **Benutzerdefiniert** (bestimmte Tage zu einer Uhrzeit), in der Zeitzone des Servers. Ein Benutzer, dessen Scan noch läuft, wird übersprungen, damit sich Scans nie stauen. Eine Zeile unter der Einstellung sagt, was der letzte Lauf getan hat und wann der nächste ist. Siehe [Nach Zeitplan scannen](../auto-scan.md#scan-on-a-schedule). <Since version="1.8.0" /> Wenn zwei Admins (oder zwei Browser-Tabs) sie im selben Moment ändern, folgt der Zeitplan der Einstellung, die zuletzt gespeichert wurde. Bis 1.7.0 konnte die Einstellung **Täglich** sagen, während nichts geplant war.
- <Since version="1.4.0" /> **Fotos im Papierkorb löschen nach**: Tage, die ein Foto im Papierkorb eines Benutzers bleibt, bevor eine tägliche Aufgabe es endgültig löscht, zusammen mit seinen Originaldateien auf der Festplatte. Standard: `0`, was nie etwas von selbst löscht. Wenn du es einschaltest oder verkürzt, wirst du zuerst gefragt, und du siehst die Zahl der Fotos, die die nächste Bereinigung löschen würde. Siehe [Papierkorb](../trash.md#deleting-photos-from-the-trash-automatically).
- **Kartenanbieter**: Wähle, welcher Geocoding-Dienst GPS-Koordinaten in Ortsnamen umwandelt. Die Optionen sind Nominatim (kostenlos, kein Schlüssel nötig), Mapbox, MapTiler, OpenCage und TomTom.
- **API-Schlüssel für den Kartenanbieter**: Wird erst angezeigt, nachdem du einen kommerziellen Anbieter gewählt hast (Mapbox, MapTiler, OpenCage oder TomTom), bei dem er nötig ist. Bei Nominatim, das keinen Schlüssel braucht, wird er nicht angezeigt.
- **Kartenkacheln**: Woher der Kartenhintergrund geladen wird. Die Optionen sind PhotoPrism (der Standard), OpenStreetMap oder Keine, um Karten ganz zu verbergen. Wenn du eine Karte öffnest, erfährt der gewählte Anbieter den ungefähren Ort deiner Fotos. Das ist getrennt vom **Kartenanbieter** oben, der nur das Umkehr-Geocoding betrifft.
- **Modell für Bildbeschreibungen**: `LFM2.5-VL` (der Standard) oder **Keine**, um automatische Bildbeschreibungen auszuschalten. Siehe [Bildbeschreibungen](../image-captioning.md).
- **Modell für Texterkennung (OCR)**: **Keine** (der Standard) lässt die Texterkennung aus. `PP-OCRv6 Tiny`, `PP-OCRv6 Small` oder `PP-OCRv6 Medium` schalten sie ein, nach einer Bestätigung, weil dann der ganze lesbare Text jedes Fotos in der Datenbank gespeichert wird. <Since version="1.5.0" /> Der nächste Scan oder Upload beginnt dann, die ganze Bibliothek zu lesen. Siehe [Texterkennung (OCR)](../text-recognition.md).
- **Modell für Gesichtserkennung**: Wähle, welches [InsightFace](https://github.com/deepinsight/insightface)-Modell zum Erkennen und Wiedererkennen von Gesichtern verwendet wird. Die Optionen:
  - **buffalo_sc**: Leichtes Modell (Standard). Am schnellsten und am kleinsten, für die meisten Einrichtungen gut geeignet.
  - **buffalo_s** / **buffalo_m** / **buffalo_l**: Der Reihe nach größer und genauer, auf Kosten von mehr Speicher und Rechenleistung.
  - **antelopev2**: Modell mit hoher Genauigkeit für die beste Erkennungsqualität.

  Wenn du ein neues Modell speicherst, wird sofort ein Job **Modelle herunterladen** in die Warteschlange gestellt (wenn das Modellpaket noch nicht da ist). Nur Gesichter, die *nach* dem Wechsel codiert werden, verwenden das neue Modell. Vorhandene Gesichter behalten die Embeddings, mit denen sie erstellt wurden. **Weitere Fotos dieser Personen finden** codiert sie nicht neu. Es erstellt nur Embeddings für Gesichter, die noch keine haben, und gruppiert dann neu. Wähle deshalb ein Modell vor deinem ersten Gesichtsscan: Wechselst du später, vergleicht deine Bibliothek Embeddings, die zwei verschiedene Modelle erzeugt haben. Siehe [Gesichtserkennung](../face-recognition.md).

### Öffentliche Galerie {#public-gallery}

<Since version="1.5.0" /> Die Karte **Öffentliche Galerie** legt fest, wem die [öffentliche Galerie](../sharing.md#public-gallery) offensteht: eine Seite mit den öffentlichen Fotos jedes Benutzers, der mitmacht, unter der Adresse deines Servers.

- **Aus** (der Standard): Es gibt keine Galerie. Die Adresse des Servers öffnet die Anmeldeseite, und die Seiten und die API der Galerie antworten „nicht gefunden“.
- **Nur Mitglieder**: Jeder angemeldete Benutzer findet die Galerie unter **Teilen** und sieht sie genau so, wie ein Besucher sie sähe. Nutze das, um die Galerie auszuprobieren, bevor jemand von außen sie sieht.
- **Alle**: Die Adresse des Servers öffnet die Galerie für jeden, der nicht angemeldet ist, ohne Konto. **Anmelden** bleibt in ihrer oberen rechten Ecke.

Wenn du sie für mehr Leute öffnest, wirst du zuerst gefragt. Du siehst, wie viele Fotos von wie vielen Benutzern sie zeigt, und die Namen der Benutzer mit den meisten Fotos. Benutzer machen erst mit, nachdem sie in ihren [Einstellungen](#public-gallery-user) **Meine öffentlichen Fotos in der öffentlichen Galerie zeigen** eingeschaltet haben. Standardmäßig tut das niemand. Die öffentlichen Fotos dieser Benutzer bleiben so oder so öffentlich, auf ihren eigenen Links.

- **Suchmaschinen die öffentliche Galerie indexieren lassen**: Standardmäßig aus. Solange es aus ist, bitten die Seite und die Antworten der Galerie die Suchmaschinen, sie nicht aufzulisten (`noindex`): Die API-Antworten und, mit der [Installation mit einem einzigen Container](../../installation/unified-deployment.md) und mit [LibrePhotos für Windows](../../installation/windows-standalone.md), die Seite selbst tragen einen `X-Robots-Tag`-Header. Beim getrennten Frontend-Container der Standard-Docker-Compose-Einrichtung sagt die Seite es in einem `robots`-Meta-Tag, den ihr Skript hinzufügt und den Suchmaschinen lesen, die Skripte ausführen. Ein Reverse-Proxy davor kann zusätzlich `X-Robots-Tag: noindex` für `/` und `/public` hinzufügen.

Die Galerie ist pro Benutzer und, ohne Konto, pro Adresse durch `PUBLIC_GALLERY_THROTTLE_RATE` begrenzt (siehe [Limits für die Anmeldung](../../installation/environment-variables.md#sign-in-rate-limits)).

### Funktionen {#features}

<Since version="1.4.0" /> Unter der Karte Seiteneinstellungen hat die Karte **Funktionen** einen Schalter für jede optionale Funktion: Gesichtserkennung, Gesichter in Videos, Gesichtergruppierung, Bildbeschreibungen, Dinge, Ortsnamen, Videos und Animierte Vorschauen. Schalte aus, was du nicht brauchst, damit Scans schneller werden. Was eine Funktion schon erzeugt hat (Gesichter, Namen, Bildbeschreibungen, Dinge, Ortsnamen), bleibt. Ein Schalter speichert sofort. Ein Schalter, den die Umgebungsvariable `FEATURE_*` des Servers ausgeschaltet hat, ist deaktiviert und mit **Gesperrt** markiert. Bei einer Funktion, die mit einem Modell läuft, sagt eine Zeile unter dem Schalter, ob das Modell bereit ist, oder zeigt seinen Download. Siehe [Funktionsschalter](../feature-toggles.md#site-settings-switches).

### E-Mail (SMTP) {#email-smtp}

Unter der Karte Funktionen liegt eine Karte **E-Mail (SMTP)**, die ausgehende E-Mails einrichtet. Ausgehende E-Mails müssen hier eingerichtet sein, sonst tut der Ablauf **Passwort vergessen?** stillschweigend nichts (der Server protokolliert den Fehler, verrät aber nie, ob eine Adresse existiert).

- **Anbieter** wählt, wie E-Mails gesendet werden: **Deaktiviert**, **Eigener SMTP-Server**, **SendGrid**, **Mailgun**, **Postmark**, **Brevo**, **SMTP2GO** oder **Amazon SES**. Die gehosteten Anbieter verwenden eingebaute Servervorlagen, du gibst also nur eine **Absenderadresse**, einen **Benutzernamen** und einen API-Schlüssel an. **Eigener SMTP-Server** (und **Amazon SES**, für den Host) zeigt zusätzlich den **SMTP-Host**. **Eigener SMTP-Server** zeigt außerdem **Port**, **STARTTLS verwenden** und **Implizites SSL verwenden**.
- **Absenderadresse** ist die Adresse, von der E-Mails gesendet werden.
- **Benutzername** ist die Anmeldung beim Anbieter. Lass ihn bei SendGrid leer: Es verwendet den festen Benutzernamen `apikey`.
- **Passwort / API-Schlüssel** kann nur geschrieben werden: Es wird verschlüsselt, bevor es gespeichert wird, und von der API nie zurückgegeben. Lässt du das Feld leer, bleiben die vorhandenen Zugangsdaten unverändert. Mit **Gespeicherte Zugangsdaten entfernen** löschst du sie (es fragt vorher nach, denn die meisten Anbieter weigern sich, E-Mails zu senden, auch Links zum Zurücksetzen von Passwörtern, bis wieder Zugangsdaten eingegeben sind).
- <Since version="1.8.0" /> **Eigene E-Mail-Adresse hinzufügen**: Sobald die E-Mail-Einstellungen gespeichert sind und dein eigenes Konto keine Adresse hat, fragt eine Karte darunter danach, mit deinem aktuellen Passwort. Dann sende dir selbst eine Test-E-Mail. Ohne Adresse kann **Passwort vergessen?** dir keine E-Mail senden. Die Karte sagt auch, wie viele andere Konten keine Adresse haben. Du kannst für sie unter Benutzer eine hinzufügen.
- **Test-E-Mail senden** sendet eine Testnachricht an die E-Mail-Adresse deines eigenen Kontos, um die Einrichtung von Anfang bis Ende zu prüfen. Sie bleibt deaktiviert, bis die Einrichtung gültig ist.
- <Since version="1.8.0" /> **Speichern** sendet nur die Felder, die du geändert hast, und der Server schreibt nur diese. Wenn sich die Einstellungen auf dem Server ändern, während die Karte offen ist (ein anderer Admin hat gespeichert), zeigen die Felder, die du nicht angefasst hast, die neuen Werte, und deine bleiben, wie du sie getippt hast. So behalten zwei Admins, die verschiedene Felder ändern, beide ihre Änderung. Bis 1.7.0 sendete jedes Speichern die ganze Karte so, wie sie beim Laden war, und machte die Änderung des anderen Admins rückgängig.

## Verwaltungswerkzeuge {#admin-tools}

- **Alle Ereignisalben löschen** entfernt in einem Schritt jedes automatisch erzeugte Ereignisalbum. Deine Fotos sind davon nicht betroffen.
- **Serverstatistiken herunterladen** speichert einen Bericht `serverstats.json`. Siehe [Serverstatistiken](../library.md#server-stats), was er enthält.
- **Fotodetails aus alten Vorschaubildern entfernen** startet einen Job, der den Ort und andere Fotodetails aus Vorschaubildern entfernt, die LibrePhotos 1.2.1 oder älter erstellt hat. Deine Fotos werden nicht verändert. Während er läuft, zeigt die Zeile, wie weit er ist, und verweist auf den Job. Siehe [Nach dem Update von 1.2.1 oder älter](../../installation/upgrading.md#strip-thumbnail-metadata). <Since version="1.4.0" /> Bis 1.3.0 gab es dieses Werkzeug nicht in der Administration.
- **Ortsnamen erneut abrufen** fragt nach einer Bestätigung den aktuellen Kartenanbieter nach dem Ort jedes Fotos mit einem Standort, für jeden Benutzer, zum Beispiel nach dem Wechsel zu ExifTool. Ortsalben unter den alten Namen sind danach leer. Mit einem Online-Anbieter kann es Stunden dauern. Siehe [Den Anbieter wechseln](../places.md#switching-the-provider). <Since version="1.4.0" /> Bis 1.3.0 benannte ein Wechsel des Anbieters bereits benannte Fotos nie um.

## Benutzer {#users}

Der Admin kann hier den Fotoordner, den Upload-Ordner und das Passwort von Benutzern ändern oder neue Benutzer zum System hinzufügen. Wenn du einen Benutzer löschst, bleiben seine Fotos und Alben unter einem Platzhalterkonto erhalten, seine öffentlichen Links werden ausgeschaltet, und nichts wird von der Festplatte entfernt. Siehe [Benutzer verwalten](../managing-users.md#deleting-a-user).

### Worker-Protokolle {#worker-logs}

Zeigt, wie weit Jobs sind. Mehr dazu findest du [hier](../job-system)
