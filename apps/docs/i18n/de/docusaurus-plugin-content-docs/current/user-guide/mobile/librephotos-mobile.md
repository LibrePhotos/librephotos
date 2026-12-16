---
title: "LibrePhotos Mobile"
description: "Probiere die Offline-first-Handy-App von LibrePhotos aus (noch nicht veröffentlicht, aus dem Quellcode ausführen): erste Anmeldung, Ansehen ohne Verbindung, Sicherung der Kamerarolle, Synchronisierungsstatus, Erinnerungen und das Teilen-Ziel."
sidebar_position: 3
---

**LibrePhotos Mobile** ist die offizielle App. Sie speichert eine lokale Kopie
deiner Bibliothek auf dem Gerät, sodass du deine Fotos, Alben und Personen
ganz ohne Verbindung ansehen kannst. Das Netzwerk wird nur gebraucht, um die App mit dem
Server auf den neuesten Stand zu bringen und neue Fotos von deinem Handy zu sichern.

Sie läuft auf Android und iOS.

:::caution Noch nicht veröffentlicht
LibrePhotos Mobile wurde noch nirgends veröffentlicht: Es gibt keinen Build im
Google Play Store, im App Store, bei F-Droid oder in TestFlight, und auch keine `.apk` davon auf
der Seite der Veröffentlichungen bei GitHub. Bis es so weit ist, kannst du sie nur aus
dem Quellcode ausführen, wie unten beschrieben. Wenn du heute eine App willst, die du aus einem
Store installieren kannst, siehe [UhuruPhotos](./index.md#uhuruphotos).
:::

## Die App ausprobieren {#trying-the-app}

Die App liegt in
[`apps/mobile/`](https://github.com/LibrePhotos/librephotos/tree/dev/apps/mobile)
im LibrePhotos-Repository. Um sie auszuführen, brauchst du einen Computer mit
[Node.js](https://nodejs.org/) 24 und einen Checkout des Repositorys:

```bash
git clone https://github.com/LibrePhotos/librephotos.git
cd librephotos
npm ci            # installs the app and the shared API client
cd apps/mobile
```

Wähle dann einen von zwei Wegen, sie auf dein Handy zu bringen:

- **Expo Go (am schnellsten).** Installiere die kostenlose App [Expo Go](https://expo.dev/go)
  auf deinem Handy, führe auf dem Computer `npx expo start --go` aus und scanne den QR-Code,
  den es ausgibt. Das Handy muss den Computer über das Netzwerk erreichen, und
  Expo Go lädt die App von dort, lass `expo start` also laufen, solange du
  die App benutzt. Das funktioniert auf Android und auf dem iPhone.
- **Entwicklungs-Build (näher an einer echten Installation).** Führe auf Android, mit
  Android Studio und einem Handy, das per USB angeschlossen ist (oder einem Emulator),
  `npx expo run:android` aus. Es baut die App und installiert sie auf dem Gerät als
  **LibrePhotos**. Die Sicherung im Hintergrund und das Teilen-Ziel verhalten sich in einem
  Entwicklungs-Build am besten. Auf iOS braucht ein Entwicklungs-Build einen Mac mit Xcode und ein
  kostenpflichtiges Apple-Developer-Konto.

Die [Entwicklerdokumentation](../../development/contribution/mobile/index.md) und die
[README der App](https://github.com/LibrePhotos/librephotos/tree/dev/apps/mobile#readme)
beschreiben die Einrichtung genauer. Probleme und Rückmeldungen sind im
[Issue-Tracker](https://github.com/LibrePhotos/librephotos/issues) mit dem Label
`mobile` willkommen.

## Erste Anmeldung {#first-login}

Wenn du die App zum ersten Mal öffnest, wirst du als Erstes nach der **Adresse deines Servers** gefragt.
Das ist eine selbst gehostete App, sie muss also wissen, wo dein
LibrePhotos läuft.

1. Gib im Feld **Server URL** (Adresse des Servers) dieselbe Adresse ein, mit der du LibrePhotos
   in einem Browser erreichst, zum Beispiel `photos.example.com` oder `192.168.1.10:3000`. Das
   Protokoll ist optional.
2. Warte, bis die Verbindungsprüfung gelingt.
3. Melde dich mit deinem LibrePhotos-**Benutzernamen und Passwort** an.

<Since version="1.9.0" /> Nach der ersten Anmeldung steht im Feld **Server URL** die
Adresse, die die App zuletzt benutzt hat, auch nach einer Abmeldung. Der Augen-Knopf
neben dem Passwort zeigt, was du eingetippt hast, und verbirgt es wieder.

<Since version="1.9.0" /> Bietet dein Server [Single Sign-on](../settings/single-sign-on.md#mobile-app) an,
erscheinen seine Schaltflächen unter **Sign in** (Anmelden), sobald die Adresse des Servers eingegeben ist.
Eine Schaltfläche öffnet deinen Identitätsanbieter in einem Browser in der App. Nachdem du dich dort
angemeldet hast, schließt sich der Browser und die App ist angemeldet. Lehnt der Anbieter oder der Server
ab, sagt die App warum, mit denselben Meldungen wie im Web. Wurde der Browser geschlossen, bevor die
Anmeldung fertig war, zeigt die App ihre eigene Adresse: Hat der Browser einen Fehler gezeigt, muss dein
Administrator diese Adresse erst erlauben.

<Since version="1.9.0" /> **Forgot password?** (Passwort vergessen?) unter **Sign in** bittet deinen Server, einen
Link zum Zurücksetzen an die eingegebene Adresse zu schicken. Ohne E-Mail kann die Person, die LibrePhotos betreibt,
ein neues Passwort setzen.

<Since version="1.9.0" /> Schlägt die Anmeldung fehl, sagt die App, ob Name oder Passwort falsch waren, ob unter
dieser Adresse kein LibrePhotos-Server antwortet oder ob der Server nicht erreichbar war. Das Anmeldeformular
lässt sich über der Tastatur scrollen.

<Since version="1.9.0" /> **Change password** (Passwort ändern) in der Karte **Account** (Konto) in den Einstellungen der App fragt zuerst nach deinem aktuellen Passwort, dann nach dem neuen, und meldet die App mit dem neuen Passwort neu an. Die App wartet mit allem anderen, bis sie das getan hat, höchstens eine Minute lang. Deine anderen Geräte und Browser werden abgemeldet. Schlägt die erneute Anmeldung fehl, sagt die App, dass sich das Passwort geändert hat, und bittet dich, dich anzumelden. Wenn du dich abmeldest, während die Änderung noch läuft, bist du endgültig abgemeldet: Die App meldet sich danach nicht selbst wieder an.

Deine Anmeldung wird sicher auf dem Gerät gespeichert. Nach der ersten Anmeldung
beginnt die App, im Hintergrund eine Kopie deiner Bibliothek herunterzuladen (siehe
[Offline-Modus](#offline-mode)).

<Since version="1.8.0" /> **Log out** (Abmelden) entfernt diese Kopie vom Handy, zusammen
mit Änderungen, die du offline gemacht hast und die noch nicht gesendet wurden, der Warteschlange der Sicherung und den zwischengespeicherten
Vorschaubildern. Es funktioniert auch offline: Die App sagt dann, dass der Server nicht
informiert werden konnte, und die Anmeldung bleibt auf dem Server gültig, bis sie abläuft. Wird die App
mitten in einer Abmeldung geschlossen, beendet sie die Abmeldung beim nächsten Start
und informiert dann den Server. Ist der Server nicht erreichbar, sagt das der Anmeldebildschirm.
Konnte etwas auf dem Handy nicht entfernt werden, sagt das der Anmeldebildschirm:
Entweder versucht die App es beim Start noch einmal, oder, wenn das Handy nicht einmal die
Abmeldung festhalten konnte, bittet sie dich, dich anzumelden und noch einmal abzumelden. Kann die App ihre Daten
auf dem Handy nicht öffnen (zum Beispiel wenn der Speicher voll ist), zeigt sie eine Meldung mit
**Retry** (Erneut versuchen), statt ewig zu laden.
Wenn du dich bei einem anderen Konto oder einem anderen Server anmeldest, beginnst du mit einer leeren Kopie,
und die Sicherung ist aus, bis du sie für dieses Konto einschaltest. Wenn der Server deine
Sitzung beendet (nach 7 Tagen oder wenn das Refresh-Token widerrufen wurde), bleibt die Kopie für
deine nächste Anmeldung, und ebenso die Änderungen, die du offline gemacht hast und die noch nicht gesendet wurden:
Sie werden gesendet, sobald du dich wieder bei demselben Konto anmeldest. Ein Server, der neu startet oder nicht erreichbar ist, meldet
dich nicht mehr ab.

## Offline-Modus {#offline-mode}

Nach der ersten Synchronisierung behält die App eine **lokale Spiegelkopie** deiner Bibliothek:
Fotos, Alben, Personen und geteilte Elemente, zusammen mit Vorschaubildern für das Raster. Das
heißt, du kannst die App im Flugmodus öffnen und trotzdem:

- die ganze Zeitleiste ansehen und durch das Vorschaubild jedes Fotos scrollen,
- Alben, Personen, Orte, Dinge und Tags öffnen,
- Fotos zu Favoriten machen, ausblenden, in den Papierkorb legen oder wiederherstellen, bewerten, mit einer Bildbeschreibung versehen und Fotos zu Alben hinzufügen oder daraus entfernen.

Änderungen, die du offline machst, werden sofort gespeichert und **in eine Warteschlange gestellt**. Sobald
die App das nächste Mal online ist, sendet sie sie automatisch an den Server. Eine Sternebewertung wird
in die Datei des Fotos oder in die XMP-Sidecar-Datei geschrieben, wenn
[Änderungen in Dateien schreiben](../exif-data.md#what-librephotos-writes) an ist, genau wie ein Favorit,
den du im Web setzt.

<Since version="1.8.0" /> Die App sendet Änderungen aus der Warteschlange in der Reihenfolge, in der du sie
gemacht hast, sodass die letzte Änderung, die du an einem Foto gemacht hast, die ist, die der Server behält. Sie
versucht es so lange, wie das Handy offline ist oder der Server ausfällt oder aktualisiert wird, und wartet so lange, wie der Server es
verlangt. Eine Änderung, die der Server ablehnt, wird mit einer Meldung verworfen, und das Foto zeigt wieder, was der Server hat. Eine
Änderung, bei der der Server acht Mal hintereinander scheitert, bleibt auf dem Handy:
**Sync status** (Synchronisierungsstatus) sagt dann, wie viele Änderungen nicht gesendet werden konnten, mit **Retry** und
**Discard** (Verwerfen). Mit Retry werden sie noch einmal versucht (das tut die App auch bei jedem
Start), und Discard verwirft sie und zeigt, was der Server hat. Bis dahin wartet eine
spätere Änderung am selben Foto, Album oder an derselben Person hinter ihnen. Deine anderen
Änderungen werden weiter gesendet. Eine Synchronisierung, die läuft, während du bearbeitest, macht die Bearbeitung auf dem Handy
nicht mehr rückgängig: Fotos, Bildbeschreibungen, Alben und die Namen von
Personen behalten deine Änderung, bis der Server sie hat. Wenn das Handy offline war,
sendet die App, was wartet, spätestens etwa 15 Sekunden nachdem die Verbindung wieder da ist,
solange sie geöffnet bleibt. Wenn du Fotos zu einem Album hinzufügst, werden nur die Fotos gesendet, sodass ein
neuer Titel, den jemand dem Album im Web gegeben hat, erhalten bleibt.

:::note[Sternebewertungen <Since version="1.3.0" />]
Bis zu dieser Korrektur wurde eine Sternebewertung, die in der App gesetzt wurde, auf dem Handy gezeigt, erreichte aber nie den Server.
Das Speichern von Bewertungen braucht einen Build der App, der die Korrektur enthält, und einen Server, der neuer ist als 1.2.1 (1.3.0 oder später). Ein älterer Server lehnt die
Bewertung ab, und die App zeigt einen Fehler. Bewertungen, die vor der Korrektur gesetzt wurden, gibt es nur auf
diesem Handy. Setze sie also noch einmal, sobald beides aktualisiert ist.
:::

Originale in voller Auflösung werden bei Bedarf geholt, wenn du ein Foto öffnest. Das
Ansehen eines Originals braucht also eine Verbindung, außer es ist ein Foto, das schon auf
deinem Gerät liegt.

<Since version="1.8.0" /> Zum Drehen eines Fotos braucht die App eine Verbindung. Geht die Antwort
auf eine Drehung verloren und du drehst das Foto noch einmal, oder wurde das Foto seit dem Öffnen auf
einem anderen Gerät gedreht, dreht die App es nicht ein zweites Mal: Sie sagt, dass das Foto schon
gedreht oder geändert wurde, und zeigt es so, wie es auf dem Server ist. Bis 1.7.0 drehte der zweite
Versuch das Foto um 180°.

<Since version="1.8.0" /> Die Vorschaubilder für das Raster bleiben innerhalb der Cachegröße, die in den
Einstellungen festgelegt ist, und wenn der Cache voll ist, entfernt die App die Vorschaubilder, die du am längsten
nicht angesehen hast. **Clear cache** (Cache leeren) in den Einstellungen löscht die
Vorschaubild-Dateien vom Handy, nicht nur die Liste der App darüber, und wartet auf
ein Vorschaubild, das in diesem Moment gespeichert wird. Ein Vorschaubild, bei dem die App mitten im Speichern oder Entfernen beendet wurde, wird bei der
nächsten Synchronisierung aufgeräumt, sodass keine Kachel im Raster leer bleibt, und ein Update der App behält den Cache.

## In der Fotoansicht {#viewer-extras}

<Since version="1.8.0" /> Während du eine Bildbeschreibung bearbeitest, bittet
**Suggest a caption** (Beschreibung vorschlagen) den Server, das Foto zu
beschreiben; der Vorschlag erscheint dann unter dem Textfeld und wird mit einem
Tippen übernommen. Die Schaltfläche gibt es nur bei deinen eigenen Fotos und
wenn Bildbeschreibungen auf deinem Server eingeschaltet sind, und sie braucht
eine Verbindung. Beschreibungen von Fotos, die andere mit dir teilen, lassen sich
nicht bearbeiten.

<Since version="1.8.0" /> Ein Foto von dir mit Text darin bekommt oben eine
Text-Schaltfläche. Sie markiert jeden Text auf dem Foto, auch beim Zoomen; ein
Tippen darauf kopiert ihn. **Show all** (Alles anzeigen) listet den ganzen Text
des Fotos auf, um einen Teil davon auszuwählen oder alles zu kopieren. Das ist
der Text, den die [Texterkennung](../text-recognition.md#selecting-text-in-the-photo-viewer)
auf dem Server gefunden hat, derselbe, den **Text im Foto auswählen** in der
Web-App zeigt.

<Since version="1.8.0" /> Ein Bewegungsfoto bekommt oben die Schaltfläche
**Play motion photo** (Bewegungsfoto abspielen), die sein Video einmal
abspielt. Hältst du den Finger auf das Foto, läuft das Video, solange du hältst.
Das Video kommt vom Server und braucht deshalb eine Verbindung.

<Since version="1.8.0" /> Für ein Foto, das du im Web bearbeitet hast, bietet
**More** (Mehr) statt **Save to device** (Auf dem Gerät speichern) die Einträge
**Save edited to device** (bearbeitete Version speichern) und **Save original
to device** (Original speichern). Solange die bearbeitete Version noch erstellt
wird, steht das in ihrer Zeile.

<Since version="1.9.0" /> Die obere Leiste zeigt das kurze Datum und darunter die
Uhrzeit. **Mehr** → **Diashow** wechselt alle 4 Sekunden zum nächsten Foto; ein
Tippen auf das Foto hält sie an. Die Menüs und der Infobereich sind dunkel wie die
Ansicht selbst.

<Since version="1.9.0" /> Ist der Infobereich offen, rückt das Foto nach oben,
sodass es darüber sichtbar bleibt, und das Datum steht nur im Infobereich.
**Bearbeiten** in der Aktionsleiste dreht ein Foto; Datum, Ort und Tags bearbeitest
du im Infobereich.

## Suche {#search}

<Since version="1.8.0" /> **Filters** (Filter) unter dem Suchfeld öffnet ein Blatt mit
denselben Filtern wie die Suche im Web: die Art (Fotos, Videos oder RAW), das
Aufnahmedatum (dieses Jahr, letztes Jahr, die letzten 12 Monate oder ein Tag
für Anfang und Ende), Personen, eine Mindestzahl an Sternen, Kamerahersteller,
Modell und Objektiv, die dein Server vorschlägt, und ob das Foto einen Ort hat.
Filter gelten sofort und erscheinen als Chips unter dem Suchfeld; tippe auf
das Kreuz eines Chips, um ihn zu entfernen. Mit Filtern darf das Suchfeld leer
bleiben.

Neben **Filters** zeigt eine Schaltfläche die aktuelle Reihenfolge, etwa
**Newest first** (neueste zuerst). Ein Tipp darauf öffnet **Sort by**
(sortieren nach): neueste oder älteste zuerst, oder größte oder kleinste
zuerst. Eine Suche nach Bedeutung und eine Suche nach ähnlichen Fotos bieten
zusätzlich **Best match** (beste Treffer), ihre Voreinstellung. Offline gelten
nur neueste und älteste zuerst, und die Schaltfläche zeigt die Reihenfolge der
Offline-Ergebnisse.

**Find similar photos** (ähnliche Fotos finden) im Blatt **More** (Mehr) des Betrachters öffnet die Suche
mit den Fotos, die dem angezeigten am ähnlichsten sind. Das braucht eine
Verbindung, und ein Foto, das nur auf deinem Handy liegt, bietet es nicht an.

Solange der Server deine Fotos noch einliest oder erkennt, sagt die Suche das
über den Ergebnissen und sucht noch einmal, sobald er fertig ist. Muss der
Server zuerst herunterladen, was er zum Erkennen braucht, bietet der Hinweis
an, diesen Download zu starten.

Online hältst du ein Ergebnis gedrückt, um es auszuwählen, und tippst dann
weitere Ergebnisse an, um sie gemeinsam zu bearbeiten, wie in der Zeitleiste.

Offline durchsucht die App ihre lokale Kopie nach Ort und Datum. Von den
Filtern gelten dort nur die Art (Fotos oder Videos) und das Aufnahmedatum; die
anderen sind ausgegraut mit „Needs a connection“ (braucht eine Verbindung), und eine Suche nur nach
Filtern wartet auf eine Verbindung.

<Since version="1.9.0" /> Bevor du etwas eintippst, zeigt die Suche deine
letzten Suchen, **Filters** und Abkürzungen zu **Favorites** (Favoriten),
**Videos**, **Recently added** (Zuletzt hinzugefügt) und **Places** (Orte),
darunter deine Personen, Tags, Orte und Dinge zum Antippen. Die Ergebnisse beginnen
direkt unter dem Suchfeld. Passt nichts, sagt das eine einzige Meldung, mit
**Clear filters** (Filter löschen), wenn Filter gesetzt sind, sonst mit ein paar
deiner Personen und Tags, die du stattdessen suchen kannst. Während die
Ergebnisse laden, stehen graue Kacheln an der Stelle der Fotos.

## Fotos auswählen und Ansichten der Mediathek {#selecting-and-views}

<Since version="1.8.0" /> Unter **Collections** → **More** (Sammlungen → Mehr) gibt es zwei weitere
Ansichten: **Without location** (Ohne Ort) listet deine Fotos ohne GPS-Position, und **Not in an
album** (Nicht in einem Album) listet deine Fotos, die in keinem deiner eigenen Alben sind. Ein
Album, das jemand mit dir teilt, zählt nicht, und Fotos, die andere Benutzer
mit dir teilen, stehen nicht in der Liste. Beide Ansichten kommen aus der Kopie
auf dem Handy und funktionieren daher auch offline. Kacheln im Raster zeigen
bei deinen Favoriten einen kleinen Stern.

<Since version="1.8.0" /> Halte ein Foto gedrückt, um mit der Auswahl zu
beginnen. In einer Ansicht aus **Collections** (Favoriten, Papierkorb, ohne Ort
und die anderen) wählt **Select all** (Alle auswählen) neben **Cancel** jedes Foto der
Ansicht aus. **More** in der Auswahlleiste hat jetzt außerdem:

- **Add a tag** (Tag hinzufügen): tippe einen Tag ein oder wähle einen deiner Tags; ein
  neuer Name legt den Tag an.
- **Mark as photo**, **Mark as screenshot**, **Mark as document** (als Foto,
  Screenshot oder Dokument markieren): korrigiert eine falsche automatische Kategorie, wie im Web.
  Neue Scans behalten deine Wahl.
- **Make public** und **Make private** (öffentlich oder privat machen): Die Fotos erscheinen in deiner
  öffentlichen Galerie oder verschwinden daraus.

Diese Aktionen gehen direkt an den Server. Sie brauchen also eine Verbindung
und sind offline ausgegraut. Im **Trash** (Papierkorb) und wenn keines der
ausgewählten Fotos dir gehört, gibt es sie nicht, und nur deine eigenen Fotos
ändern sich. Eine große Auswahl wird in Teilen von 5.000 Fotos gesendet; schlägt
ein Teil fehl, sagt eine Meldung, wie viele Fotos nicht geändert wurden. Das
Handy zeigt das Ergebnis nach der folgenden Synchronisierung. In den Fotoinfos steht
unter dem Datum, ob ein Foto von dir ein Foto, ein Screenshot oder ein Dokument
ist; tippe darauf, um es zu ändern.

<Since version="1.8.0" /> **More** in der Auswahlleiste ändert auch Datum und
Ort der ausgewählten Fotos, wie im Web:

- **Set date and time** (Datum und Uhrzeit festlegen) gibt allen das Datum und
  die Uhrzeit, die du wählst.
- **Shift date and time** (Datum und Uhrzeit verschieben) verschiebt sie um die
  eingegebenen Tage, Stunden und Minuten **Earlier** (früher) oder **Later**
  (später), etwa für eine Kamera mit falsch gestellter Uhr. Fotos ohne Datum
  bleiben, wie sie sind, und eine Meldung sagt, wie viele.
- **Set location** (Ort festlegen) sucht einen Ort nach Namen und gibt ihn
  allen, auch Fotos, die schon einen Ort hatten.

Wie die Aktionen oben brauchen sie eine Verbindung und ändern nur deine eigenen
Fotos.

<Since version="1.8.0" /> Die Ansicht **Trash** (Papierkorb) hat oben zwei Knöpfe:
**Restore all** (Alle wiederherstellen), das auch offline funktioniert (die Änderung wird wie
jedes Wiederherstellen vorgemerkt), und **Empty trash** (Papierkorb leeren), das eine
Verbindung braucht. Beide fragen vorher nach. **Empty trash** nennt dabei die
Zahl der Fotos in deinem Papierkorb auf dem Server; sie kann vom Handy abweichen,
wenn seit der letzten Synchronisierung Fotos im Web in den Papierkorb kamen. Das
Leeren löscht jedes Foto in deinem Papierkorb auf dem Server, mitsamt den
Dateien, und lässt sich nicht rückgängig machen. Solange Fotos, die du auf dem
Handy in den Papierkorb gelegt oder daraus wiederhergestellt hast, noch auf das
Senden warten, sagt **Empty trash** das und tut nichts, damit ein
wiederhergestelltes Foto nie gelöscht wird. Ließ sich eine solche Änderung gar
nicht senden, bietet die App **Open Sync status** (Sync-Status öffnen) an, wo du
sie erneut senden oder verwerfen kannst. Solange die Ansicht **Trash** offen
bleibt, verfolgt die App den Auftrag und sagt, wie er ausging: wie viele Fotos
gelöscht wurden und welche im Papierkorb bleiben, weil ihr Laufwerk nicht
angeschlossen ist oder ihre Dateien nicht erkannt werden. Verliert sie den
Auftrag aus den Augen, sagt sie das. Danach synchronisiert
sie, und die gelöschten Fotos verschwinden vom Handy. Verlässt du die Ansicht
vorher, verschwinden sie mit der nächsten Synchronisierung.

<Since version="1.9.0" /> Fotos behalten in jedem Raster ihre eigene Form, wie im
Web: Quer- und Hochformate stehen nebeneinander in Reihen, die die ganze Breite
des Bildschirms füllen, statt zu Quadraten beschnitten zu werden. Ziehe die
Zeitleiste mit zwei Fingern auf oder zu, um die Fotos größer oder kleiner zu
sehen; sie bleibt bei den Fotos, die du gerade angesehen hast. Bis ein Foto
geladen ist, zeigt seine Kachel eine unscharfe Vorschau davon, auch offline.

<Since version="1.9.0" /> Oben im Tab **Fotos** steht, wie viele Fotos die
Zeitleiste hat. Tage mit nur ein oder zwei Fotos teilen sich eine Reihe, jeder mit
seinem eigenen Datum. **Favoriten**, **Videos** und **Zuletzt hinzugefügt** sind
nach Tagen gruppiert (**Zuletzt hinzugefügt** nach dem Tag des Hinzufügens), und
**Videos** und **Zuletzt hinzugefügt** haben einen Knopf, der die ältesten zuerst
zeigt. Jede Ansicht zeigt unter ihrem Namen, wie viele Fotos sie hat. Videokacheln
zeigen ihre Länge in der oberen Ecke. Beim Auswählen stehen die Anzahl und **Alle
auswählen** oben und die Aktionen in einer Reihe unten.

<Since version="1.9.0" /> Fotos ohne Datum stehen am Ende des Tabs **Fotos** unter
**Without timestamp** (Ohne Zeitstempel), und die Anzahl oben zählt sie mit
(„219 Fotos · 18 Tage“). Beim Auswählen verschwindet die Tab-Leiste. Ein Foto, für
das der Server kein Vorschaubild hat, zeigt eine graue Kachel mit einem Symbol.

## Personen und Gesichter {#people-and-faces}

<Since version="1.9.0" /> Die Seite **People** (Personen) zeigt alle Personen, die die
App kennt, die mit den meisten Gesichtern zuerst. Die Sortier-Schaltfläche
ordnet sie nach Name oder nach Anzahl der Gesichter. Halte eine Person gedrückt,
um sie umzubenennen, mit einer anderen Person zusammenzuführen oder zu löschen;
Zusammenführen und Löschen brauchen eine Verbindung. Die Gesichter-Schaltfläche
neben der Sortier-Schaltfläche öffnet die Gesichtszuordnung und zeigt, wie viele
vorgeschlagene Gesichter auf eine Prüfung warten.

Die Seite einer Person zeigt unter der Anzahl der Fotos, die wie im Web Fotos
zählt, das Geburtsdatum und das Alter. Tippe auf die Zeile oder auf **Add birth date** (Geburtsdatum hinzufügen) im Menü der
Person, um es festzulegen; im Menü lässt es sich auch ändern oder entfernen.
**Review faces** (Gesichter prüfen) im selben Menü öffnet die Gesichter dieser Person im Tab
**Named** (Benannt).

Benennst du eine Person so wie eine andere deiner Personen, lehnt der Server die
Umbenennung ab. Die App sagt, dass der Name schon vergeben ist, und zeigt wieder
den alten Namen; führe die beiden Personen stattdessen zusammen.

<Since version="1.9.0" /> [Gruppen von Personen](../albums.md#groups-of-people)
sind dieselben wie im Web. Sobald du eine hast, zeigt die Seite **People** über
den Personen eine Zeile: **All** (Alle) und einen Eintrag für jede Gruppe, jeweils
mit der Anzahl ihrer Personen. Tippe auf einen, um nur dessen Personen zu zeigen.
Die Personen-Schaltfläche in der Kopfzeile öffnet **Manage groups** (Gruppen
verwalten): Dort legst du eine neue Gruppe an und benennst eine um oder löschst
sie, wenn du auf sie tippst. Löschen fragt vorher nach und behält die Personen
der Gruppe. Halte eine Person gedrückt oder öffne **⋯** auf ihrer Seite und
wähle **Groups…** (Gruppen), um die Gruppen anzuhaken, in denen sie ist: Jeder
Haken wird sofort gespeichert, und **New group** (Neue Gruppe) legt eine Gruppe
mit dieser Person an.

<Since version="1.9.0" /> **Share…** (Teilen) im Menü **⋯** einer Person
[teilt die Person](../sharing.md#sharing-a-person) mit anderen Benutzern deines
Servers, wie im Web. Tippe auf einen Benutzer, um die Person mit ihm zu teilen,
und noch einmal, um das Teilen zu beenden. **Where the photos were taken** (Wo
die Fotos aufgenommen wurden) und **Names of the other people on these photos**
(Namen der anderen Personen auf diesen Fotos) zeigen ihnen mehr. Warten Fotos,
die du nach dem Teilen benannt hast, auf deine Prüfung, sagt die Seite der
Person, wie viele; **Review** (Prüfen) zeigt sie, jedes angehakt, und **Share**
teilt die angehakten. Ein nicht angehaktes Foto bleibt für immer zurück.

<Since version="1.9.0" /> Personen, die andere mit dir geteilt haben, stehen
unter **Shared with you** (Mit dir geteilt) in der Zeile der Seite **People**,
mit dem Namen dessen, dem die Person gehört. Tippe auf eine, um die mit dir
geteilten Fotos zu sehen, die sie zeigen.

Gruppen und Teilen brauchen eine Verbindung: Offline erscheint die Zeile erst,
wenn die App die Gruppen einmal geladen hat, und Änderungen sagen *Needs a
connection* (Braucht eine Verbindung).

<Since version="1.9.0" /> Die Gesichtszuordnung heißt wie im Web **Faces**
(Gesichter). Du öffnest sie über **People** in **Collections**; der Link dort
sagt, wie viele Gesichter auf eine Prüfung warten. Jeder Tab zeigt, wie viele
Gesichter er hat. Über den Gesichtern benennt der Name der Gruppe, oder **Add a
name** (Namen hinzufügen) bei einer Gruppe ohne Namen, alle gezeigten
Gesichter; darunter stehen die Zahl der Gesichter und **Review one by one**, und
der Kreis rechts wählt alle Gesichter aus. Die Scan-Taste neben dem Titel
(**Find more photos**, Weitere Fotos finden) sucht die benannten Personen in all
deinen Fotos. Während die Gesichter laden, zeigen graue Platzhalter, wo sie
erscheinen.

**Faces** hat vier Tabs:

- **Suggested** (Vorgeschlagen): Gesichter, die der Server einer Person zuordnet. Wähle oben
  eine Person und bestätige oder verwirf jedes Gesicht.
- **Unknown** (Unbekannt): Gesichter ohne Person. Wähle welche aus und vergib einen Namen.
- **Named** (Benannt): die Gesichter jeder benannten Person. Schicke ein falsches
  Gesicht zurück zu den unbekannten Gesichtern, gib es jemand anderem oder
  lösche es.
- **Deleted** (Gelöscht): gelöschte Gesichter. Wähle sie aus und tippe auf
  **Restore** (Wiederherstellen), um sie ihrer Person zurückzugeben.

Tippe auf Gesichter, um mehrere auszuwählen. **Review one by one** (einzeln prüfen) zeigt ein
Gesicht nach dem anderen mit großen Schaltflächen, und du kannst das Gesicht
stattdessen wischen:

- **Suggested** (Vorgeschlagen), für eine benannte Person: **Confirm**
  (Bestätigen) oder **Not** *Name* (Nicht *Name*). Wische nach rechts zum
  Bestätigen, nach links für **Not** *Name*.
- **Suggested**, für eine unbenannte Gruppe von Gesichtern: Es gibt kein
  **Confirm**, nur **Name…** (Benennen) oder **Move to Unknown** (Zu Unbekannt
  verschieben). Wische nach links, um das Gesicht zu Unknown zu verschieben,
  nach rechts, um es zu überspringen.
- **Unknown** (Unbekannt): **Name…** oder **Skip** (Überspringen). Beide
  Richtungen überspringen.
- **Named** (Benannt): **Not** *Name* oder **Name…**. Wische nach links für
  **Not** *Name*, nach rechts zum Überspringen.
- **Deleted** (Gelöscht): **Restore** (Wiederherstellen). Wische nach rechts zum
  Wiederherstellen, nach links zum Überspringen.

**Undo** (Rückgängig) nimmt deine letzte Antwort zurück, die die Person eines
Gesichts geändert hat: **Confirm**, **Not** *Name*, **Move to Unknown** oder
einen neuen Namen.

Im Fotobetrachter kann der Abschnitt **People** (Personen) des Infoblatts ein Gesicht
auch einer anderen Person geben (**Change person**) oder vom Foto nehmen
(**Remove face**). Beides braucht eine Verbindung.

## Sicherung einrichten {#backup-setup}

Die App kann neue Fotos und Videos aus der Kamerarolle deines Handys auf deinen
LibrePhotos-Server sichern.

1. Öffne den Tab **Backup** (Sicherung).
2. Erteile den Zugriff auf die Fotobibliothek, wenn danach gefragt wird. Auf iOS kannst du den Zugriff auf alle
   Fotos oder auf eine begrenzte Auswahl erteilen: Die App sichert, was sie sehen darf.
3. Wähle, **welche Alben** gesichert werden sollen (zum Beispiel nur deine Kamerarolle).
4. Lege die Bedingungen mit **Wi-Fi only** (nur über WLAN) und/oder **Charging only** (nur beim Laden) fest.
5. Schalte **Back up my photos** (Meine Fotos sichern) ein.

<Since version="1.9.0" /> Ohne Zugriff auf die Fotos sagt der Bildschirm Backup **No photo access** (Kein
Zugriff auf Fotos) und bietet **Allow access** (Zugriff erlauben) an: Die App fragt das Handy noch einmal oder
öffnet dessen Einstellungen für die App, wenn das Handy nicht mehr fragt. Die App fragt nur nach Fotos und Videos.
**Back up now** (Jetzt sichern) erscheint, sobald die Sicherung an ist und die App Zugriff hat; die Warteschlange
nur, solange etwas wartet.

<Since version="1.8.0" /> Jedes Album hat drei Möglichkeiten: **Off** (Aus),
**Backed up** (Gesichert) und **Excluded** (Ausgeschlossen). Ein Tippen setzt die,
die du willst. Ein Foto in einem ausgeschlossenen Album wird nie gesichert, auch
wenn es in **All photos** (Alle Fotos) oder in einem anderen Album ist, das du
sicherst. Alben zu wählen schaltet die Sicherung nie ein. Schaltest du sie ein,
während **All photos** gesichert wird und kein Album ausgeschlossen ist, fragt die
App zuerst, ob du Alben ausschließen willst, damit private Alben nicht gesendet
werden, bevor du bei ihnen ankommst. Jedes Album auf dem Handy steht in der Liste,
sobald der erste Scan beginnt, sodass du eines ausschließen kannst, bevor der Scan
bei seinen Fotos angekommen ist. Ist die Sicherung schon an, wartet die App
fünf Sekunden, nachdem du für ein Album **Backed up** gewählt hast, bevor sie
startet, und jede weitere Wahl in dieser Zeit startet das Warten neu. Der nächste
Lauf im Hintergrund kann trotzdem früher starten, schließe Alben also aus, bevor du
ein Album sicherst, in dem sie liegen.

<Since version="1.8.0" /> Auf Android fragt die App zusammen mit dem Zugriff auf
die Fotos nach dem Zugriff auf den Ort, der in deinen Fotos gespeichert ist. Ohne
ihn entfernt Android den GPS-Ort aus jedem Foto, das die App liest, und gesicherte
Fotos erschienen auf dem Server ohne Ort.

<Since version="1.9.0" /> Android gibt der App den Ort immer zusammen mit den Fotos,
mit **Always allow all** (Immer alle zulassen) wie mit **Allow limited access**
(Eingeschränkten Zugriff zulassen). Hält das Handy den Ort trotzdem zurück, sichert
die App deine Fotos ohne ihn, und der Backup-Bildschirm zeigt **Backing up without
location** (Sicherung ohne Ort). Tippe darauf, um den Ort zu erlauben: Die App fragt
das Handy oder öffnet seine Einstellungen für die App. Fotos, die vorher gesendet
wurden, bleiben auf dem Server ohne Ort. Die App erkennt ein Foto an seinem Inhalt
und zählt sie als gesichert, darum sendet sie sie nicht noch einmal. Auf iOS sendet
die App immer die Originaldatei mit ihrem Ort; dort gibt es nichts zu erlauben.

Die Sicherung braucht zwei Dinge, die ein Admin auf dem Server einrichtet:

- **Uploads müssen erlaubt sein.** Der Schalter **Uploads erlauben** in der Administration
  muss an sein. Dieser Schalter ist die maßgebliche Einstellung. Die Umgebungsvariable `ALLOW_UPLOAD`
  liefert nur seinen anfänglichen Standardwert (siehe
  [Umgebungsvariablen](../../installation/environment-variables.md)).
- **Dein Konto braucht ein Scan-Verzeichnis**, das auf dem Server existiert. Hochgeladene
  Dateien werden in dessen Ordner `uploads/web/` gespeichert oder im Ordner `web/` innerhalb
  des Upload-Ordners, den ein Admin für dich festgelegt hat (siehe
  [Upload-Ordner](../managing-users.md#upload-folder)). Siehe
  [Den Fotoordner einer Person ändern](../first-steps.md#how-to-change-your-scan-directory).

Fehlt eines von beiden, lehnt der Server den Upload ab.

<Since version="1.8.0" /> Videos werden wie Fotos gesichert. Die App liest ein
Video erst direkt vor seinem Upload, wenn **Wi-Fi only** und **Charging only** es
erlauben, um zu sehen, ob der Server es schon hat. So bremst ein langes Video den
Scan deiner Kamerarolle nicht.

Der Tab Backup zeigt den Fortschritt und eine Warteschlange pro Element. Fotos, die schon auf dem Server sind
(nach Inhalt abgeglichen, sodass Duplikate nie noch einmal hochgeladen werden), werden übersprungen. Die Markierung eines gesicherten
Fotos wechselt von *ausstehend* auf *synchronisiert*, sobald der Server es bestätigt.
Die Sicherung läuft im Hintergrund weiter, innerhalb der Grenzen, die das Betriebssystem deines Handys
erlaubt. Die App im Vordergrund zu lassen ist der schnellste Weg, einen
großen Rückstand abzubauen.

<Since version="1.5.0" /> Nach einem Upload muss der Server noch die
Vorschaubilder des Fotos erstellen, bevor es in deiner Zeitleiste erscheint. Bis die nächste Synchronisierung der App es holt, zählt der Tab Backup es als *„processing on the server“* (wird auf dem Server verarbeitet),
seine Zeile in der Warteschlange sagt **Processing on server** (Wird auf dem Server verarbeitet), und seine Kachel im Raster zeigt eine Sanduhr
statt des Upload-Pfeils. Der Tab Backup sagt erst, dass alles gesichert ist,
wenn der Server fertig ist.

<Since version="1.8.0" /> Wenn die App startet, wenn du den Tab **Backup** öffnest
oder auf **Back up now** (Jetzt sichern) tippst, wenn das Handy eine Änderung an der Fotobibliothek meldet, während die App läuft (höchstens
einmal alle zehn Minuten. Eine Änderung innerhalb von zehn Minuten nach dem letzten Vergleich
wird verglichen, wenn sie um sind) und mindestens einmal am Tag, vergleicht der Scan der Sicherung
jedes Foto auf dem Handy mit dem, das er gesichert hat. So bemerkt er ein Foto, das du
auf dem Handy bearbeitet hast (die Bearbeitung behält das Datum des Fotos), auch eines, dessen Original
nur in iCloud liegt, ein Foto, das du in ein anderes Album verschoben hast (Android meldet der App kein
Verschieben), und ein Foto, das gelöscht wurde, während ein anderes zwischen zwei Scans hinzukam.
Dazwischen sucht ein Scan nur nach neuen Fotos, höchstens einmal pro Minute, solange das
Handy Änderungen meldet. Ein bearbeitetes Foto wird als neues Foto noch einmal
auf dem Server gesichert, die Version, die vorher gesichert wurde, bleibt dort. Ein Foto in einem Album, das du
von der Sicherung ausgeschlossen hast, wird nicht noch einmal gesichert. Bei einer großen Kamerarolle liest der
Vergleich die Bibliothek in kleinen Schritten und macht dort weiter, wo er aufgehört hat, wenn
die App geschlossen wird, auch bei Tausenden von Fotos, die dasselbe Datum haben oder keines.

<Since version="1.8.0" /> Ändert sich das Änderungsdatum eines Fotos, dessen Original
nur in iCloud liegt, lädt die App das Original einmal herunter, um zu sehen, ob sich das
Foto selbst geändert hat. Auf iOS kann auch eine Änderung nur an seinen Metadaten, zum Beispiel es als
Favorit zu markieren, das auslösen. Der Download wartet wie ein Upload auf **Wi-Fi only** und
**Charging only**. Ist das Foto dasselbe, wird es nicht ein zweites Mal
hochgeladen.

<Since version="1.8.0" /> Ein Foto, das die App gesichert hat und das du dann auf dem Server gelöscht hast,
bleibt gelöscht: Die App lädt es erst wieder hoch, nachdem du das Foto
selbst auf dem Handy bearbeitet oder es mit LibrePhotos geteilt hast. Bemerkt die App, dass der
Server eine neue Datenbank hat, zum Beispiel weil du ihn neu installiert hast, prüft sie von selbst
alle ihre Fotos noch einmal gegen den Server und sendet die, die der Server nicht hat. Nachdem du
den Server aus einem älteren Backup wiederhergestellt hast, tippe im Tab Backup auf **Check all
photos again** (Alle Fotos noch einmal prüfen): Die App prüft dann genauso. Beides sendet auch
Fotos, die du auf dem Server gelöscht hast.

<Since version="1.9.0" /> Das gilt auch für ein Foto, das schon auf dem Server war, bevor die App es
gesichert hat, zum Beispiel eines, das du von einem anderen Gerät hochgeladen hast: Sobald die App es
auf dem Server gesehen hat, bleibt es gelöscht, wenn du es dort löschst.

<Since version="1.8.0" /> Direkt vor jedem Upload prüft die App deine Albumauswahl noch einmal und fragt das Handy, ob das Foto in einem Album ist, das du ausgeschlossen hast.
Ein Foto, auf das das zutrifft oder das in keinem gewählten Album mehr ist, verlässt die Warteschlange,
ohne hochgeladen zu werden, auch wenn es eingereiht wurde, bevor du die Auswahl geändert hast.
Wähle sein Album wieder aus, dann wird es wieder eingereiht. Sagt das Handy nicht, in welchem
Album ein Foto ist, wartet das Foto, während die anderen weitergehen: Der Tab Backup zeigt,
wie viele warten, und die App fragt frühestens nach 15 Minuten noch einmal, mit ihrer
nächsten Synchronisierung oder wenn du auf **Back up now** tippst. Ein Album auszuschließen hält
ein Foto nicht auf, das schon gesendet wird. Und solange die App auf iOS nur die
Fotos sehen darf, die du für sie ausgewählt hast, kann sie nicht sehen, in welchen Alben ein Foto ist, sodass
nur Ausschlüsse zählen, von denen sie vorher erfahren hat.

<Since version="1.9.0" /> Schränkst du den Zugriff der App auf ausgewählte Fotos ein, warten die
eingereihten Fotos, die sie nicht mehr lesen kann, statt zu scheitern: Der Tab Backup sagt, wie viele
warten und warum. Die App versucht es frühestens nach 15 Minuten noch einmal, oder wenn du auf **Back up
now** tippst. Erlaube den Zugriff auf alle Fotos, damit sie gesichert werden.

<Since version="1.8.0" /> Verschwindet ein ausgeschlossenes Album vom Handy, zum
Beispiel weil du es gelöscht oder seine Fotos woandershin verschoben hast, werden
seine Fotos nicht mehr zurückgehalten: Sie werden gesichert, wenn sie in einem
Album sind, das du sicherst. Die App vergisst die Fotos des Albums erst nach einem
vollständigen Vergleich mit Zugriff auf alle Fotos und nur, wenn das Handy sagt,
dass das Album weg ist. Kommt dasselbe Album zurück, zum Beispiel ein Ordner auf
einer Speicherkarte, die du wieder einsteckst, ist es wieder ausgeschlossen.

<Since version="1.8.0" /> **Wi-Fi only** gilt für den ganzen Upload: Die App
prüft direkt vor dem Senden eines Fotos noch einmal und beendet den Upload, wenn das Handy
das WLAN verlässt (oder das Ladegerät, bei **Charging only**). Der Tab Backup sagt
*„Waiting for Wi-Fi“* (Warten auf WLAN), das Foto geht später ab dem letzten Teil weiter, den der Server
bestätigt hat, und ein so beendeter Upload zählt nicht als fehlgeschlagener Versuch. Ist das Handy wieder im
WLAN, während die App offen ist, starten die wartenden Uploads innerhalb einer Minute, ohne
die Fotobibliothek noch einmal zu scannen. Vorher warteten sie, bis die App das nächste Mal
geöffnet wurde. Zwei Grenzen: Die App bemerkt den Wechsel aus dem WLAN einen Moment nachdem er
geschehen ist, das Ende eines Fotos kann also noch über das Mobilfunknetz gehen. Und auf iOS kann ein Upload,
der weiterläuft, während die App im Hintergrund ist, erst beendet werden, wenn die
App wieder läuft.

<Since version="1.8.0" /> Ein Foto, das der Server fünf Mal abgelehnt hat (zum Beispiel
weil dein Konto kein Scan-Verzeichnis hat), wird nicht mehr bei jeder
Synchronisierung noch einmal gesendet. Es bleibt als fehlgeschlagen in der Warteschlange, bis du im Tab Backup auf **Retry failed** (Fehlgeschlagene erneut versuchen) tippst.

<Since version="1.8.0" /> Nur Antworten deines Servers zählen als fehlgeschlagener Versuch.
Ist der Server nicht erreichbar, oder antwortet statt ihm die Anmeldeseite eines Hotel- oder
Zug-WLANs, wartet das Foto und wird gesendet, sobald der Server wieder da ist.
Reißt die Verbindung für dasselbe Foto immer wieder ab, während der Server antwortet,
zählt jeder Versuch, damit das Foto in der Liste der fehlgeschlagenen landet, statt ewig zu warten.
Eine solche Seite meldet dich auch nicht ab: Das tut nur die Ablehnung deines eigenen Servers,
oder deine Anmeldung läuft ab, während der Server nicht erreichbar bleibt.
**Share** im Viewer sagt *Could not share this item*, statt die Seite an eine andere App zu geben.

<Since version="1.8.0" /> Die App sendet jedes Foto und Video in Teilen von höchstens
1 MB, damit Uploads durch einen Reverse Proxy mit der Standardgrenze von nginx
(`client_max_body_size 1m`) kommen, die auch der Proxy der LibrePhotos-Docker-Installation
behält. Wenn ein Upload abbricht (die App wird geschlossen, das Handy verlässt das WLAN,
die Verbindung reißt ab), macht der nächste Versuch beim letzten Teil weiter, den der Server
bestätigt hat, statt von vorn zu beginnen. Einen Upload, den der Server nach einem Tag verworfen hat,
beginnt die App von vorn, ebenso ein Foto, das sich auf dem Handy dazwischen geändert hat.
Auf iOS ist jeder Teil eine eigene Übertragung im Hintergrund: Hält iOS die App an, kann der
laufende Teil noch fertig werden, und der nächste Teil geht hinaus, wenn die App wieder läuft.
Lehnt der Proxy schon einen Teil als zu groß ab (HTTP 413), versucht die App dieses Foto nicht
weiter, und der Tab Backup sagt das. Erhöhe die Grenze des Proxys (`client_max_body_size` in nginx),
zum Beispiel auf `2m`, und tippe dann auf **Retry failed**.

## Konto und Bibliothek {#account-and-library}

<Since version="1.9.0" /> Tippe oben auf dem Bildschirm **Account** (Konto) auf deinen
Namen, um dein Profil zu bearbeiten: Vorname, Nachname, E-Mail-Adresse und **Public
sharing** (Öffentliches Teilen). Wenn du die E-Mail-Adresse änderst, fragt die App
zuerst nach deinem aktuellen Passwort. **Choose from a face** (Aus einem Gesicht
wählen) zeigt die Personen mit einem Gesicht, und **Upload** (Hochladen) macht das
gewählte Gesicht zu deinem Profilbild. Diese Änderungen brauchen eine Verbindung.

<Since version="1.9.0" /> In den **Settings** (Einstellungen) stehen auch die
Einstellungen, die die Web-App für dein Konto speichert: wie du deine besten Fotos
markierst (Favoriten oder Sterne), wie viele Dinge LibrePhotos in einem Foto
benennt, wie viele Fotos eine Suche zeigt, die nur so aussehen wie das Gesuchte,
ob die Leute, mit denen du teilst, die Namen der Personen auf deinen Fotos sehen,
und ob nach einem Update die Neuerungen der neuen Version erscheinen. Jede davon
wird auf dem Server gespeichert, sobald du sie wählst. Die Liste **Language**
(Sprache) zeigt nur die Sprachen, für die die App eine Übersetzung hat, also
vorerst Englisch. Hast du in einer früheren Version eine andere Sprache gewählt,
wechselt die App zurück zu Englisch.

<Since version="1.9.0" /> **Library** (Bibliothek) auf dem Konto-Bildschirm gibt es
für alle, nicht nur für Admins. Dort siehst du:

- die Zahlen, die auch die Seite Bibliothek der Web-App zeigt (Fotos und Tage,
  Personen und Gesichter, Ereignisse und Orte), dazu die Fotos, deren Dateien
  fehlen, mit einem Knopf **Remove** (Entfernen), der vor dem Löschen nachfragt;
- **Scan** und **Full rescan** (Alles neu einlesen), mit dem Fortschritt des Scans,
  den du gestartet hast;
- den **Processing status** (Verarbeitungsstand): was jede Stufe (Vorschaubilder,
  Dinge, Suche, Orte, Gesichter, Text, Bildbeschreibungen) noch zu tun hat, mit
  **Run now** (Jetzt ausführen), den Fehlern des letzten Laufs und **Try again**
  (Erneut versuchen) für Gesichtsbereiche ohne passendes Gesicht. Ist jede Stufe
  fertig, ist die Karte eine Zeile mit **Show details** (Details zeigen);
- die Aktionen der Bibliothek: Ereignisse erzeugen, Titel der Ereignisse neu
  erzeugen, weitere Fotos der benannten Personen finden und Gesichter neu suchen;
- deine Aufträge, mit **Cancel job** (Auftrag abbrechen) für einen laufenden
  Auftrag und **Remove entry** (Eintrag entfernen) für jeden Auftrag außer dem
  Scan, auf dem der nächste Scan aufbaut. Admins können auf die Aufträge aller
  umschalten. Wartende Aufträge stehen oben; jeder Auftrag zeigt, wann er
  gestartet ist, oder, solange er wartet, wann er eingereiht wurde, wie die
  Auftragsliste der Web-App.

Läuft ein Auftrag, zeigt ihn der Bildschirm oben mit seinem Fortschritt, wie der
Fortschrittsring um das Profilbild in der Web-App. Ein Auftrag, der noch nicht
gestartet ist, steht als **Waiting to start** (Wartet auf den Start) oben und in
der Verarbeitungsstufe, zu der er gehört. Solange ein Auftrag läuft oder wartet
oder das Handy offline ist, sind die Knöpfe, die einen Auftrag starten, aus, und
oben auf dem Bildschirm steht, warum. Ohne Fotoordner wartet das Einlesen darauf,
dass ein Admin einen festlegt. Erreicht eine Karte den Server nicht, obwohl das
Handy online ist, steht dort **Couldn't load this.** (Konnte nicht geladen werden)
mit **Retry** (Erneut versuchen); offline bittet sie dich, dich zu verbinden.

<Since version="1.9.0" /> Nachdem der Server aktualisiert wurde, zeigt die App einmal,
was in den Versionen seit deinem letzten Blick neu ist, wie die Web-App. **What's
new** (Neuigkeiten) auf dem Konto-Bildschirm zeigt sie jederzeit. Die Hinweise
beschreiben die ganze Version, daher sind manche Schritte für die Web-App gedacht.
Abschalten kannst du das mit **What's new after updates** in den Einstellungen.

<Since version="1.9.0" /> Der Kontobildschirm zeigt auch, wie voll die Platte des Servers ist, und neben
seiner Adresse die Version des Servers. Tippe auf eine Zahl unter **Library stats**, um diese Fotos zu
öffnen. **Photos** zählt Fotos und Videos ohne die ausgeblendeten und archivierten, wie das Web und die
Seite Library. In den Einstellungen öffnet **Backup** den Bildschirm Backup mit den Regeln für WLAN und
Laden; **Favorite from** (Favorit ab) erscheint nur, wenn du deine besten Fotos mit Sternen markierst; und
**Memories row in Photos** (Erinnerungsreihe in Fotos) steht neben dem Erinnerungs-Hinweis.

<Since version="1.9.0" /> Hell oder dunkel wählst du nur noch in den Einstellungen. Größen haben dieselben
Einheiten wie im Web (1 TB sind 1000 GB), so liest sich der Speicherbalken wie im Web. **About** (Über) auf dem
Account-Bildschirm zeigt die Version des Servers und verlinkt die Dokumentation und **Support us** (Unterstütze
uns). Die Einstellungen haben **Slideshow** (Sekunden pro Foto in einer Erinnerung), und **Advanced**
(Erweitert) enthält **Things per photo** (Dinge pro Foto), **Visual matches** (Visuelle Treffer) und wie streng
**Duplicates** (Duplikate) verglichen werden, wie im Web. **People** (Personen) auf dem Account-Bildschirm
zählt die Personen, die du benannt hast, und öffnet sie.

<Since version="1.9.0" /> Der Kontobildschirm wechselt zwischen hellem und
dunklem Aussehen (**System** folgt dem Telefon) und führt zum **Papierkorb**.

## Synchronisierungsstatus und Reparatur {#sync-status-and-repair}

Öffne **Sync details** (Sync-Details, am Ende der Einstellungen), um zu sehen, was die App tut:

- die Zeit und das Ergebnis der letzten Synchronisierung,
- wie viele Elemente hinzugefügt, aktualisiert oder entfernt wurden,
- ein laufendes Protokoll, das du **exportieren** kannst, um es an einen Fehlerbericht anzuhängen.

Weil die lokale Kopie wegwerfbar ist, kann sich die App aus einem schlechten
Zustand immer erholen, indem sie **von Grund auf neu synchronisiert**. Wenn die Zahlen je vom Server abweichen, plant die
App das automatisch ein, und du kannst es selbst auf dem Bildschirm Sync
status auslösen. Eine erneute Synchronisierung verliert nie Daten vom Server: Sie baut nur die lokale
Spiegelkopie neu auf.

<Since version="1.8.0" /> Die automatische erneute Synchronisierung nach einer Abweichung der Zahlen
entfernt auch die Fotos, Alben und Personen, die der Server nicht mehr hat, sodass die Abweichung
nicht bei jeder Synchronisierung wieder gemeldet wird. Eine Änderung, die du machst, während eine Synchronisierung läuft, wird
vor dem Rest dieser Synchronisierung gesendet, sie wartet also nicht auf eine lange erste Sicherung.
Wenn der Server eine Änderung an einem Album oder einer Person ablehnt, liest die App die
Alben oder Personen sofort noch einmal vom Server, sodass das Handy zeigt, was der
Server hat.

<Since version="1.8.0" /> Wenn Fotos nach einer erneuten Synchronisierung zurückkommen, zeigen sie
Änderungen an Favoriten, Ausblenden, Archiv, Papierkorb oder Bewertung, die noch auf das Senden warten.
Lehnt der Server eine Änderung ab, stellt die App den Wert des Servers wieder her, sobald keine
andere wartende Änderung diesen Wert betrifft.

<Since version="1.9.0" /> **Problems** (Probleme) nennt jede Stufe, die scheitert, nur einmal, mit der Anzahl
und einem kurzen Grund wie **No photo access**; tippe darauf, um den ganzen Fehler und **Copy details**
(Details kopieren) zu sehen. Fehlt der Zugriff auf die Fotos, öffnet **Allow access** die Einstellungen des
Handys für die App.

<Since version="1.9.0" /> Oben steht **Up to date** (Aktuell), **Syncing** (Synchronisiert) mit dem, was gerade
aktualisiert wird, oder was die Synchronisierung aufhält (**Paused · No photo access**). Die Zahl neben
**Problems** ist die Summe ihrer Zeilen. **Details** öffnet die Aufgaben, den Fortschritt je Stufe, was auf
diesem Handy liegt, das Protokoll und **Repair sync**. Der Account-Bildschirm zeigt **Sync** nur, solange etwas
fehlgeschlagen ist oder auf das Senden wartet.

## Alben, Ereignisse und Tags {#albums-events-and-tags}

<Since version="1.8.0" /> Die Listen **My Albums**, **Events**, **Things**,
**Places** und **Tags** haben jeweils einen Sortierknopf in der Kopfzeile. My
Albums merkt sich die Reihenfolge; die anderen Listen beginnen jedes Mal mit
ihrer üblichen Reihenfolge. In My Albums kennzeichnet ein Schloss ein gesperrtes
Album, ein Globus eines mit öffentlichem Link, zwei Personen eines, das du
geteilt hast, und eine Person eines, das jemand anderes mit dir geteilt hat.
Schloss und Globus kommen vom Server und erscheinen, solange die App online ist;
die beiden Markierungen für geteilt kommen aus der Kopie auf dem Handy und
erscheinen auch offline.

Das **⋯**-Menü eines Albums bietet für deine eigenen Alben auch **Lock album**
und **Unlock album** (Album sperren, entsperren): Ein gesperrtes Album behält
seine Fotos, wie sie sind. Solange die App online ist, bietet ein gesperrtes
Album kein **Remove** an und lässt sich in **Add to album** nicht auswählen. Bei einem Album, das jemand mit dir geteilt hat,
bietet das Menü nur **Leave album** (Album verlassen), das das Album nach einer
Rückfrage aus deinen Alben nimmt; der Eigentümer kann
es wieder mit dir teilen. **Remove** und **Set as cover** in der Auswahlleiste
und in den Infos eines Fotos gibt es nur in deinen eigenen Alben.

Das **⋯** eines Ereignisses setzt sein Titelbild aus seinen Fotos (oder zurück
auf das automatische) und löscht das Ereignis nach einer Rückfrage; seine Fotos
bleiben. Das **⋯** der Events-Liste startet **Regenerate events** (Ereignisse
neu erzeugen) auf dem Server; neue Ereignisse erscheinen nach der nächsten
Synchronisierung. Das **⋯** eines Tags benennt es um, führt ein anderes Tag
damit zusammen oder löscht es (seine Fotos bleiben); langes Drücken auf ein Tag
in der Tags-Liste öffnet dasselbe Menü. In Things, Places und Tags wählst du mit
langem Drücken auf ein Foto Fotos aus, wie in der Zeitleiste. All das braucht
eine Verbindung.

<Since version="1.9.0" /> Unter dem Namen eines Albums zeigt die App, wie
viele Fotos es hat, in welchen Monaten sie aufgenommen wurden und mit wem es
geteilt ist. Ein Ereignis zeigt sein Datum und die Zahl seiner Fotos, ein Tag,
Ding oder Ort seine Fotos und Tage. Bei deinen eigenen Alben steht neben **⋯**
eine Teilen-Taste. Die Kacheln zeigen die Länge eines Videos, **RAW** bei einem
Foto mit RAW-Datei und einen Stern bei Favoriten. Im Tab **Collections** zeigen
Tags ihre Titelbilder, und der Abschnitt **People** schreibt die Namen auf zwei
Zeilen. **Folders** (Ordner), und **Places** und **Things** (Dinge), solange du
keine hast, sind Zeilen der Liste **More** (Mehr); Zeilen ohne Fotos sind
blasser, und **Duplicates** und **Stacks** zeigen ihre Anzahl.

Das **+** oben in **Collections** legt ein neues, leeres Album an. **My Albums**
(Meine Alben) zählt nur deine eigenen Alben; Alben, die andere mit dir geteilt
haben, stehen in einer eigenen Zeile **Shared with you** (Mit dir geteilt). Tags
und Ereignisse werden als Tags und Ereignisse gezählt, und jede Ereigniskarte
zeigt ihr Datum. Quadratische Kacheln zeigen bei einem hohen Foto den oberen
Teil, wo meist die Gesichter sind.

### Sammlungen {#collections}

<Since version="1.9.0" /> [Sammlungen](../albums.md#grouping-albums-into-collections)
sind deine eigenen Gruppen von Alben, dieselben wie im Web. Sie sind nicht der
Tab **Collections** unten in der App. Sobald du eine hast, zeigt **My Albums**
über den Alben eine Zeile: **All** (Alle), einen Eintrag für jede Sammlung und
**Not in a collection** (In keiner Sammlung), jeweils mit der Zahl ihrer Alben.
Tippe auf einen, um nur seine Alben zu zeigen. Der Ordnerknopf in der Kopfzeile
öffnet **Manage collections** (Sammlungen verwalten). Dort legst du eine neue
Sammlung an, und wenn du auf eine tippst, benennst du sie um oder löschst sie.
Beim Löschen fragt die App nach, und die Alben der Sammlung bleiben. Bei einem
deiner Alben listet **⋯** → **Collections…** (Sammlungen…) deine Sammlungen und
hakt die ab, in denen das Album liegt: Tippe auf eine Sammlung, um das Album
hineinzulegen oder herauszunehmen. Die Änderung wird sofort gespeichert, und
**New collection** (Neue Sammlung) legt eine an und legt das Album hinein. Ein
Album, das jemand anderes mit dir geteilt hat, hat kein **Collections…**.
Sammlungen brauchen eine Verbindung: Offline erscheint die Zeile erst, wenn die
App sie einmal geladen hat, und eine Änderung zeigt *Needs a connection*.

### Kommentare und Likes {#comments-and-likes}

<Since version="1.9.0" /> Ein Foto, das du aus einem deiner Alben oder aus
einem mit dir geteilten Album öffnest, zeigt am Ende seiner Details
**Comments** (Kommentare), denselben Verlauf wie im Web (siehe
[Kommentare und Likes](../sharing.md#comments-and-likes)). Das Herz neben dem
Titel gibt dem Foto ein Like oder nimmt es zurück, mit der Zahl und den Namen
derer, die es mögen. Darunter stehen die Kommentare, mit wer sie wann
geschrieben hat, und ein Feld für einen eigenen; **Send** (Senden) schickt ihn
ab. Das **⋯** an einem Kommentar bietet **Edit** (Bearbeiten) bei deinen eigenen
Kommentaren und **Delete** (Löschen) bei deinen eigenen oder bei jedem Kommentar
in einem Album, das dir gehört. Vor dem Löschen fragt die App nach. Hat der
Eigentümer des Albums Kommentare ausgeschaltet, sagen die Details das und bieten
weder Feld noch Herz. Der Verlauf gehört zum Foto in diesem Album: Ein Foto, zu
dem du wischst und das nicht im Album liegt, zeigt keinen. Kommentare und Likes
brauchen eine Verbindung; offline sagt der Abschnitt das.

## Ortskarte und deine Orte {#places-map-and-your-places}

<Since version="1.9.0" /> Die Liste **Places** beginnt mit einer Karte **Map**.
Die Karte zeigt Kacheln von OpenStreetMap mit deinen Fotos darauf: Fotos nah
beieinander stehen zusammen unter einem Vorschaubild mit ihrer Anzahl. Ziehe,
um die Karte zu verschieben, und zoome mit zwei Fingern oder mit **+** und
**−**. Ein Tippen auf eine Gruppe zoomt hinein, bis sie zerfällt; ein Tippen
auf ein einzelnes Foto öffnet es, und eine Gruppe, die auch beim nächsten Zoom
zusammenbleibt, listet ihre Fotos unten auf der Karte. Die Fotos kommen aus der
Kopie deiner Bibliothek auf dem Telefon und erscheinen deshalb auch offline;
Kartenkacheln, die du noch nie angesehen hast, bleiben leer, bis das Telefon
wieder online ist.

Unter der Kartenkarte listet **Your places** die Orte, die du auf der
[Seite Orte](../places.md#your-places) gezeichnet hast, mit ihrer Fotoanzahl.
Tippe auf einen, um seine Fotos zu sehen (langes Drücken auf ein Foto wählt
Fotos aus); sein **⋯** benennt den Ort um oder löscht ihn (seine Fotos
bleiben), und die Kartentaste zeigt ihn auf der Karte. Um einen Ort
hinzuzufügen, drücke lange auf die Stelle auf der Karte, wähle mit **+** und
**−** einen Radius, gib ihm einen Namen und tippe auf **Save place**; das Feld
zeigt, wie viele deiner Fotos darin liegen. Deine Orte erscheinen auf der Karte
als blaue Kreise, und ein Tippen öffnet sie. Deine Orte, das Hinzufügen,
Umbenennen und Löschen brauchen eine Verbindung. Kreis und Symbol eines Ortes
bearbeitet das Telefon noch nicht: das geht im Web.

<Since version="1.9.0" /> Die Karte heißt **Places** (Orte). Hat keines deiner
Fotos einen Ort, sagt das der Titel.

## Erinnerungen und Rückblick {#memories-and-rewind}

<Since version="1.8.0" /> Über der Zeitleiste **Photos** zeigt **Memories** (Erinnerungen) dieselben
Erinnerungen wie die Web-App: eine Story-Karte für jedes frühere Jahr mit Fotos von
rund um heute („vor 2 Jahren“), oder, an einem Tag ohne solche, den Monat in früheren
Jahren („August 2019“). **See all** (Alle ansehen) listet sie auf, mit **Play all** (Alle abspielen),
um alle Jahre nacheinander abzuspielen. Ohne Verbindung, oder mit einem Server, der zu alt ist, um
Erinnerungen zu schicken, zeigt die App stattdessen die synchronisierten Fotos von diesem Tag in früheren
Jahren, und ein Tippen öffnet sie in der Ansicht.

<Since version="1.9.0" /> **Memories row in Photos** (Erinnerungsreihe in Fotos) in der Karte
**Memories** (Erinnerungen) der Einstellungen schaltet diese Reihe aus oder wieder ein. Es ist dieselbe Einstellung
wie **Erinnerungen über der Zeitleiste anzeigen** im Web: Schaltest du sie an einer
Stelle aus, ist sie an beiden aus. Die Reihe erscheint erst, wenn die App die
Einstellungen deines Kontos vom Server hat, damit sie nie auftaucht und wieder
verschwindet. Erreicht die App den Server nicht, zeigt sie die Reihe wie bisher,
mit den Erinnerungen, die sie auf dem Telefon hat. Ist die Reihe aus, öffnet die Erinnerung per Benachrichtigung
weiterhin die Liste der Erinnerungen. Zum Umschalten braucht es eine Verbindung.

Ein Tippen auf eine Karte spielt die Erinnerung im Vollbild ab, wie eine Story. Jedes Foto bleibt
so lange wie das Diashow-Intervall deines Kontos (5 Sekunden, wenn du es im Web nicht geändert hast),
und der Balken oben zeigt, wie weit es ist. Videos laufen stumm bis zum Ende; eines, das nicht abspielt,
erscheint als Standbild. Tippe rechts, um weiterzugehen, links, um zurückzugehen, halte irgendwo gedrückt,
um anzuhalten, und wische nach unten oder tippe auf ✕, um zu schließen.
Die Erinnerung hält auch an, solange die App im Hintergrund ist.

<Since version="1.8.0" /> Vom 20. Dezember bis 6. Januar hat der Kontobildschirm, wenn das Jahr mindestens 10 Fotos hat, **Your Rewind**
(Dein Rückblick): dein Jahr in Fotos als ein paar Folien (wie viele Fotos du gemacht hast, die Personen
und Orte, die du am meisten fotografiert hast, dein geschäftigster Monat). Tippe rechts, um weiterzugehen,
und links, um zurückzugehen. Die letzte Folie zeigt, was der günstigste Cloud-Tarif für deine Bibliothek
dieses Jahr gekostet hätte, und einen Knopf, der LibrePhotos auf GitHub öffnet, um einen Stern zu vergeben.
Solange der Server es erlaubt (die Website-Einstellung **Show Rewind around
Christmas**), öffnet die App ein Jahr mit mindestens 10 Fotos einmal von selbst, wenn du auf dem Tab Photos bist und
nichts darüber geöffnet ist. Ihn während der Saison in der App oder im Web zu öffnen, zählt auf beiden als gesehen. Der Rückblick braucht eine Verbindung.

<Since version="1.9.0" /> Außerhalb der Saison zeigt der Rückblick das letzte
Jahr mit mindestens 10 Fotos. Hat kein Jahr genug, sagt er das, und wenn der
Server nicht erreichbar ist, bietet er **Erneut versuchen** an.

<Since version="1.9.0" /> Eine Erinnerung läuft im Vollbild. **Share** (Teilen)
und **Open photo** (Foto öffnen) unten teilen das Foto auf dem Bildschirm oder
öffnen es in der Ansicht; halte das Foto gedrückt, um anzuhalten.

## Duplikate und Stapel {#duplicates-and-stacks}

<Since version="1.9.0" /> **Collections** hat eine Liste **Organizing**
(Organisieren) mit **Duplicates** (Duplikate) und **Stacks** (Stapel), wie im
Web (siehe [Duplikaterkennung](../duplicate-detection.md) und
[Stapel und Dateivarianten](../stacks-and-file-variants.md)). Beides braucht
eine Verbindung.

**Duplicates** zeigt jeweils eine Gruppe von Duplikaten als Karte: ihre Fotos
nebeneinander mit Auflösung, Dateigröße, Datum, Kamera und Pfad. Tippe auf das
Foto, das du behalten willst (die App wählt vorher das zuvor behaltene, den
Vorschlag des Servers oder das größte), dann auf **Keep selected, trash the
rest** (Auswahl behalten, Rest in den Papierkorb), **Not duplicates** (keine
Duplikate) oder **Skip** (Überspringen). Wische, um zwischen den Gruppen zu
wechseln. Nachdem du ein Foto behalten hast, holt **Undo** (Rückgängig) die
anderen aus dem Papierkorb zurück. Die Reiter **Resolved** (Erledigt) und
**Ignored** (Ignoriert) zeigen die Gruppen, die du schon geprüft hast; eine erledigte
Gruppe lässt sich rückgängig machen oder mit einem anderen Foto neu erledigen.
**Find duplicates** (Duplikate suchen) im **⋯**-Menü startet die Suche nach
Duplikaten auf dem Server.

<Since version="1.9.0" /> Die Reiter zeigen, wie viele Gruppen sie haben, und
der Reiter **Not duplicates** heißt **Ignored**. Gibt es nichts zu prüfen,
bietet die Seite **Find duplicates** an, und eine leere Seite **Stacks** bietet
**Find stacks** (Stapel suchen) an.

**Stacks** listet deine Serienaufnahmen, Belichtungsreihen und selbst
angelegten Stapel. Öffne einen, um seine Fotos zu sehen; tippe auf ein Foto, um
es zu öffnen, es zum Titelbild des Stapels zu machen oder es aus dem Stapel zu
nehmen. Ein Stapel mit nur noch einem Foto verschwindet. **Unstack** (Stapel
auflösen) im **⋯**-Menü entfernt den Stapel und behält seine Fotos; **Find
stacks** (Stapel suchen) sucht nach Serienaufnahmen.

Die Infos eines Fotos zeigen seine Stapel mit ihren anderen Fotos: Tippe auf
eines, um es zu öffnen, auf **Open stack** (Stapel öffnen), um den ganzen
Stapel zu sehen, und bei deinen eigenen Fotos auf **Make cover** (Zum Titelbild
machen) und **Remove from stack** (Aus dem Stapel nehmen). Wähle in einem
beliebigen Fotoraster (Zeitleiste, Ansichten in Collections, Alben, Personen,
Ordner und Suchergebnisse) Fotos aus und nutze unter **More** die Punkte
**Create stack** (Stapel anlegen), **Merge stacks** (führt die selbst
angelegten Stapel der Fotos zusammen) und **Break apart stacks** (nimmt die
Fotos aus ihren selbst angelegten Stapeln). Wie die anderen Änderungen auf dem
Server gibt es sie nicht im Papierkorb und nicht, wenn keines der ausgewählten
Fotos dir gehört. Die Auswahl endet, sobald die Änderung startet, und eine
Meldung sagt, wie sie ausging. Auflösen geht mit bis zu 100 ausgewählten Fotos
auf einmal. Fotos, die nur auf diesem Handy und noch nicht gesichert sind, und
Fotos anderer Leute bleiben außen vor, und die App sagt, wie viele. Bevor du ein Foto einer
Duplikat-Gruppe behältst, prüft die App die Gruppe noch einmal; hat sie sich
geändert, seit du sie gesehen hast, kommt nichts in den Papierkorb, und die
Karte zeigt die Gruppe, wie sie jetzt ist.

## Teilen {#sharing}

<Since version="1.9.0" /> **Share album** (Album teilen) im **⋯**-Menü eines
deiner Alben öffnet seine Freigabe. **Public link** (öffentlicher Link) schaltet
den Link des Albums ein oder aus (das Ausschalten fragt vorher nach, und der
alte Link funktioniert nie wieder); solange er an ist, geben **Copy link** und
**Share link** ihn weiter, letzteres über das Teilen-Menü des Handys, und
**Custom link** legt das Ende der Adresse fest, etwa `summer-2026`. Unter
**People** teilt **Add people** das Album mit einem anderen Benutzer des
Servers, der es dann ansehen kann; tippe auf ein Mitglied, um es auf **Can add
photos** (darf Fotos hinzufügen) oder zurück auf **Can view** (darf ansehen) zu
stellen oder es zu entfernen. Wer **Can add photos** verliert, dessen
hinzugefügte Fotos verlassen das Album, deshalb fragt die App vorher nach.
**What members see** legt fest, welche Angaben der Fotos Mitglieder sehen dürfen
und ob sie kommentieren und liken können.

Der Bildschirm **Sharing** (unter **More** im Tab Collections) zeigt, was du geteilt hast
und was andere mit dir geteilt haben. Unter **Shared by me** wählst du mit
langem Drücken auf ein Foto Fotos aus, dann **More › Stop sharing** (nicht mehr
teilen): Bei einer Person fragt die App zur Bestätigung, bei mehreren, mit wem,
oder mit allen. **Share** in der Auswahlleiste jedes Rasters bietet außerdem
**Stop sharing with…**.

**Public links** listet deine Alben mit öffentlichem Link (tippe auf eines, um
seine Freigabe zu ändern) und deine Foto-Links. <Since version="1.9.0" /> Das **⋮** eines Albums kopiert
oder teilt seinen Link oder beendet die Freigabe. Jeden Foto-Link kannst du
kopieren, teilen, mit einem Ablaufdatum versehen (in 7, 30 oder 90 Tagen oder
nie), durch einen neuen Link ersetzen oder widerrufen. Einen Link für ein
einzelnes eigenes Foto erstellst du, indem du es öffnest und **More › Photo link**
wählst. Ein abgelaufener Link sagt das unter seiner Adresse.

**Library sharing** teilt deine ganze Bibliothek schreibgeschützt mit einem
anderen Benutzer: **Share my library**, dann wählst du, was er sieht (Ort, Namen
von Personen, Kamerainformationen, Beschriftungen, Originaldateien). Tippe auf
eine Person, um das zu ändern oder **Stop sharing** zu wählen. Darunter stehen
die Bibliotheken, die andere mit dir teilen: Tippe auf eine, um sie
anzusehen, oder auf das Verlassen-Symbol, um sie zu verlassen.

<Since version="1.9.0" /> **Shared by me** zeigt jedes Album mit Titelbild, Anzahl der Fotos und den
Personen, mit denen es geteilt ist. **Public links** zeigt, wie viele Links du hast, und **Library
sharing**, mit wie vielen Personen du deine Bibliothek teilst.

Unter **Shared with me** kommen vor den Alben und Fotos die Personen, Orte und
Dinge der Fotos, die andere mit dir geteilt haben; tippe auf eines, um seine
Fotos zu sehen. Alles rund ums Teilen braucht eine Verbindung.

## Erinnerung an Erinnerungen {#memories-reminder}

Die App kann dich an deine **Erinnerungen** erinnern: Fotos von diesem Tag in
früheren Jahren. Schalte **Memories reminder** (Erinnerungs-Hinweis) in den Einstellungen ein und wähle eine Uhrzeit: An
jedem Tag, der Erinnerungen hat, bekommst du zu dieser Uhrzeit eine lokale Benachrichtigung, die sagt,
aus wie vielen früheren Jahren sie sind, und ein Tippen darauf öffnet die Erinnerungen. Tage
ohne Erinnerungen bekommen keine Benachrichtigung.

Die Hinweise werden zwei Wochen im Voraus auf dem Gerät geplant, aus den Fotos, die die
App synchronisiert hat, sie funktionieren also ohne Push-Dienst. Sie werden neu geplant,
wann immer du die App öffnest, nach jeder Synchronisierung und wenn du die Uhrzeit oder
die Sprache der App änderst. Wird die App zwei Wochen lang nicht geöffnet oder synchronisiert,
hören die Hinweise auf, bis sie wieder geöffnet oder synchronisiert wird.

## Teilen-Ziel {#share-target}

LibrePhotos Mobile meldet sich als **Teilen-Ziel** an. Verwende in einer anderen App
(Fotos, einem Browser, einer Nachrichten-App) das **Teilen**-Menü des Systems und wähle
LibrePhotos, um Bilder in deine Bibliothek zu schicken. Auf Android funktioniert das in einem
Entwicklungs-Build (nicht in Expo Go, das sich als eigene App anmeldet). Auf iOS wird die
Erweiterung zum Teilen noch fertiggestellt.

<Since version="1.8.0" /> Geteilte Fotos werden auch hochgeladen, wenn die Sicherung aus ist: Der
Schalter **Backup** gilt nur für die Kamerarolle. Sie warten trotzdem auf WLAN oder
das Ladegerät, wenn **Wi-Fi only** oder **Charging only** an ist. Dieselbe
Datei noch einmal zu teilen, nachdem sie hochgeladen wurde, prüft sie noch einmal: Eine geänderte Datei wird
hochgeladen, und eine unveränderte wird als schon auf dem Server angezeigt.

<Since version="1.9.0" /> **Share** (Teilen) in der Ansicht funktioniert auch für ein Foto, das du mit
LibrePhotos geteilt hast: Die App kopiert es zuerst, weil andere Apps nur Dateien annehmen.

<Since version="1.9.0" /> **Add to album** (Zu Album hinzufügen) im Teilen-Bildschirm wählt eines deiner
Alben oder benennt ein neues, wie das Ablegen von Dateien auf einem Album im Web. Die Fotos kommen hinein,
sobald jeder Upload des Teilens fertig ist, auch die, die schon auf dem Server waren. Ein neues Album wird
dann angelegt, mit den Fotos darin, und keines, wenn kein Upload gelang. Ein Foto, dessen Upload endgültig
fehlschlug oder das erneut versucht wird, nachdem die anderen ins Album kamen, bleibt nur in deiner
Bibliothek. Lösche die Auswahl mit dem Kreuz, um nur in die Bibliothek hochzuladen. Offline angelegte
Alben, die der Server noch nicht kennt, werden nicht angeboten.
