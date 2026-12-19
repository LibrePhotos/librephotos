---
title: "Fotoansicht"
description: "Ein Foto oder Video in voller Größe ansehen: Werkzeugleiste, Zoomen, Drehen, Herunterladen, Diashow, 360°-Fotos und Videos abspielen."
---

Wenn du in LibrePhotos auf ein Foto klickst, öffnet es sich in der Fotoansicht (auch Lightbox genannt). Sie zeigt dein Foto im Vollbild, mit Navigationsschaltflächen und einer [Seitenleiste mit Details](photo-details.md). Alle Tasten findest du unter [Tastenkürzel](keyboard-shortcuts.md). Das Foto steht auf einem schlichten schwarzen Hintergrund, im hellen wie im dunklen Modus. Was hinter dem Foto steht, verändert also nicht seine Farben und seine Belichtung.

## Navigation {#navigation}

- **Pfeiltasten** oder **Wischen**, um zwischen den Fotos zu wechseln
- **Vorschauleiste** unten zeigt die Fotos in der Nähe, damit du schnell wechseln kannst
- **Schaltfläche Schließen** (X) oder die Taste **Escape**, um zur Übersicht zurückzukehren

<Since version="1.7.0" /> Berührungs- und Mausgesten in der Fotoansicht:

- **Wischen** zur Seite: Das nächste oder vorige Foto folgt deinem Finger und gleitet herein. Eine kurze, schnelle Wischbewegung reicht. Ein kurzes, langsames Ziehen gleitet zurück. Beim ersten oder letzten Foto bewegt sich das Foto nur ein kleines Stück.
- **Zusammenziehen oder Auseinanderziehen** mit zwei Fingern zoomt um den Punkt zwischen deinen Fingern.
- **Doppeltippen** oder **Doppelklick** zoomt um diesen Punkt auf das 2-Fache und wieder zurück.
- **Mausrad** oder Trackpad-Geste zoomt um den Mauszeiger.
- Wenn du hineingezoomt bist, **ziehe** das Foto, um dich darauf zu bewegen. Am Rand des Fotos hält es an.

## Auf ein Foto verlinken {#photo-link}

<Since version="1.4.0" /> Das geöffnete Foto steht in der Adresse der Seite, als `?photo=<id>` (zum Beispiel `/favorites?photo=<id>` oder `/album/user/12?photo=<id>`). Das bringt dir Folgendes:

- **Zurück** im Browser oder die Zurück-Geste auf dem Handy schließt das Foto. Die Übersicht bleibt, wo sie war, und zeigt das Foto, das du zuletzt angesehen hast. Zum nächsten oder vorigen Foto zu wechseln, fügt keinen Schritt zum Verlauf hinzu. Ein Zurück schließt die Fotoansicht also immer.
- <Since version="1.8.0" /> Wechselst du schnell die Fotos, etwa mit gedrückter Pfeiltaste, zieht die Adresse nach, sobald du aufhörst, etwa eine Drittelsekunde später.
- **Neu laden** öffnet dasselbe Foto wieder.
- **Ein Link zu diesem Foto in dieser Ansicht**: Kopiere die Adresse, während das Foto geöffnet ist. Wer sie öffnet, sieht dieselbe Seite mit diesem Foto. Von dort kann er durch die restliche Liste blättern. Ein Foto, das nicht in der Liste steht (auf einer Zeitleiste, die noch nicht geladen ist, oder durch einen Filter ausgeblendet), öffnet sich allein, ohne vorheriges und nächstes. Ein Foto, das die Person nicht sehen darf oder das nicht mehr existiert, lässt die Übersicht unverändert.

Bei einem [öffentlichen Album](./public-links.md#the-public-album-experience) funktioniert das auch für Besucher, solange das Foto im Album ist. Die [Fotoseite](photo-details.md#photo-page) unter `/photo/<id>` ist eine eigene Seite für ein einzelnes Foto, ohne die Liste darum herum.

## Werkzeugleiste {#toolbar}

Die Werkzeugleiste oben beginnt mit dem Zurück-Pfeil (**Schließen**). Er bringt dich zurück zur Übersicht. Danach folgen das Datum und der Ort des Fotos. Rechts stehen von links nach rechts:

- **360°-Ansicht** - <Since version="1.5.0" /> Schau dich in einer [360°-Fotokugel](#photo-spheres) um, statt das Foto flach zu sehen. Die Schaltfläche erscheint nur bei Fotokugeln.
- **Text im Foto auswählen** - Legt den erkannten Text über das Foto, damit du ihn markieren und kopieren kannst. Sie erscheint nur bei deinen eigenen Fotos, bei denen die [Texterkennung](./text-recognition.md) Text gefunden hat.
- **Freigabelink** (Teilen-Symbol) - Erstellt einen widerrufbaren Link zu diesem einen Foto und zeigt ihn mit einer Kopierschaltfläche an. Dazu kommen **Link ersetzen** und **Widerrufen**. Das Symbol ist grün, solange das Foto einen gültigen Link hat. Das macht das Foto nicht öffentlich. Siehe [Widerrufbare Fotolinks](./public-links.md#revocable-photo-links). <Since version="1.9.0" /> Solange LibrePhotos [sich nur auf deinem Computer öffnet](./sharing.md#when-sharing-shows), steht hier stattdessen **Foto herunterladen**.
- **Bearbeiten** - <Since version="1.7.0" /> Öffnet den [Fotoeditor](./editing-photos.md), um das Foto zuzuschneiden, gerade zu richten und anzupassen. Nur für deine eigenen Standbilder. Die Schaltfläche ist hervorgehoben, wenn du das Foto schon bearbeitet hast.
- **Trimmen** (Schere) - <Since version="1.10.0" /> Öffnet bei deinen eigenen Videos den [Trim-Editor](./editing-videos.md#trim-a-video), um Anfang und Ende abzuschneiden. Der Knopf ist bei einem getrimmten Video hervorgehoben.
- **Favorisieren** (Stern-Symbol, Tooltip *Zu Favoriten hinzufügen*) - Markiert das Foto als Favorit oder entfernt die Markierung. Im Sternemodus ist das eine Reihe von fünf Sternen (siehe [Fotos mit Sternen bewerten](viewing-photos.md#rating-photos-with-stars)).
- **Infobereich einblenden** / **Infobereich ausblenden** - Zeigt oder versteckt die Seitenleiste mit Fotodetails.
- **Foto löschen** (Papierkorb-Symbol) - Verschiebt das Foto in den Papierkorb. Liegt es schon im Papierkorb, heißt die Schaltfläche **Foto wiederherstellen**.
- **Weitere Aktionen** (⋮) - Ein Menü mit dem Rest:
  - **Herunterladen** - <Since version="1.8.0" /> Speichert die Datei des Fotos auf deinem Computer, unter ihrem eigenen Namen. Nur für deine eigenen Fotos. Siehe [Fotos herunterladen](#downloading-photos).
  - **Im Explorer anzeigen** (Windows) / **Im Finder anzeigen** (Mac) - <Since version="1.8.0" /> Öffnet den Ordner mit der Datei des Fotos, und die Datei ist ausgewählt. Siehe [Die Datei eines Fotos in seinem Ordner zeigen](photo-details.md#show-in-folder).
  - **Vergrößern** / **Verkleinern** - Vergrößert das Bild. Nur für Standbilder, nicht für Videos. Siehe [Im Original hineinzoomen](#zooming-into-the-original).
  - **Diashow** / **Diashow beenden** - Startet oder beendet eine automatische Diashow. Während sie läuft, zeigt die Werkzeugleiste ihre Bedienelemente. Dort wählst du in einem Auswahlmenü das Intervall (3, 5, 10, 15 oder 30 Sekunden). Fotos bleiben so lange stehen, Videos und Live Photos laufen bis zum Ende. Danach hört die Diashow nach dem letzten Foto auf. <Since version="1.8.0" /> Die Zeit eines Fotos beginnt, sobald es auf dem Bildschirm ist, spätestens nach 15 Sekunden. Eine lange Zeitleiste läuft weiter, während die nächsten Fotos laden. Ein Video, das der Browser nicht von selbst startet, wie es Browser bei einer Seite aus einem Link tun, wird so lange wie ein Foto gezeigt, es sei denn, du drückst auf Abspielen. Wenn du den Fotoeditor öffnest, endet die Diashow. <Since version="1.9.0" /> Die linke untere Ecke zeigt die Personen auf dem Foto, die ein [Geburtsdatum](./albums.md#birth-date-and-age) haben, mit ihrem Alter auf diesem Foto („Emma · 3 Jahre“). Nur du siehst es.
  - **Bilderrahmen-Anzeige** - <Since version="1.7.0" /> Einstellungen für einen Bildschirm, der die Diashow lange laufen lässt, etwa einen Bilderrahmen oder ein Tablet. Sie gelten nur, solange die Diashow läuft. Sie werden im Browser gespeichert, sodass jeder Bildschirm seine eigenen hat:
    - **Bildschirm wach halten** (standardmäßig an) - Hält den Bildschirm an, während die Diashow läuft, auch in den Schlafzeiten, damit er rechtzeitig aufwachen kann.
    - **Nach Zeitplan schlafen** (standardmäßig aus) - Zwischen **Schlafen ab** und **Aufwachen um** wird der Bildschirm schwarz und die Diashow pausiert. So werden nachts keine Fotos geladen und kein Video abgespielt. Ein Zeitraum, der über Mitternacht läuft, etwa 23:00 bis 07:00 Uhr, funktioniert. Sind beide Zeiten gleich, schläft der Bildschirm nicht. Eine orange Notiz unter den Zeiten sagt dir das. Während er schläft, zeigt eine Bewegung der Maus oder ein Berühren des Bildschirms einige Sekunden lang *Schläft bis 7:00 · Zum Aufwecken klicken oder tippen*. Danach ist der Bildschirm wieder schwarz. Um ihn früher zu wecken, tippe oder klicke auf den schwarzen Bildschirm oder drücke `s`. Das beendet die Diashow.
    - **Schutz vor Einbrennen** (standardmäßig aus) - Verschiebt das Foto und die Werkzeugleiste alle zwei Minuten um einige Pixel. So brennen sich feste Teile eines OLED- oder Plasmabildschirms nicht ein.
    - **QR-Code anzeigen** (standardmäßig aus) - <Since version="1.8.0" /> Zeigt unten rechts einen kleinen QR-Code, solange die Diashow läuft. Scannst du ihn mit dem Handy, öffnet sich das Foto auf dem Handy, und der Code wechselt mit jedem Foto. Auf einer öffentlichen oder geteilten Seite nutzt der Code den Link dieser Seite (den öffentlichen Album-Link, wo es einen gibt). Auf deinen eigenen Seiten öffnet er die Seite des Fotos. Wer ihn scannt, braucht die Berechtigung, den Link zu öffnen. Während der Bildschirm schläft, ist der Code ausgeblendet.
    - **Mauszeiger ausblenden** (standardmäßig aus) - Blendet den Mauszeiger nach drei Sekunden ohne Bewegung aus. Wenn du die Maus bewegst, erscheint er wieder. Das gibt es nur auf einem Gerät mit Maus oder Trackpad.
  - **In die Zwischenablage kopieren** - Kopiert das Foto als Bild in die Zwischenablage, damit du es in einen Chat, ein Dokument oder eine E-Mail einfügen kannst. Es kopiert die Version in Anzeigegröße, die die Fotoansicht zeigt. Für die Originaldatei nutze **Herunterladen**. Die Aktion gibt es für Standbilder, und nur, wenn LibrePhotos über HTTPS läuft. Browser erlauben den Zugriff auf die Zwischenablage nur auf sicheren Seiten.
  - **Vollbild** / **Vollbild beenden** - Schaltet das Vollbild ein oder aus, für eine ungestörte Ansicht.
  - **Ähnliche Fotos finden** - <Since version="1.7.0" /> Durchsucht deine Bibliothek nach Fotos, die diesem ähnlich sind (siehe [Ähnliche Fotos finden](./search.md#find-similar-photos)). Erscheint bei deinen eigenen Fotos.
  - **Neuer Film** - <Since version="1.10.0" /> Einen [Film](./editing-videos.md#make-a-movie) mit diesem Foto oder Video beginnen. Nur deine eigenen Fotos.
  - **Foto ausblenden** / **Foto einblenden** - Blendet das Foto überall außer auf der Seite Ausgeblendet aus, oder blendet es wieder ein.
  - **Foto archivieren** / **Archivierung aufheben** - Nimmt das Foto aus der Zeitleiste und aus den Erinnerungen, oder bringt es zurück (siehe [Archiv](viewing-photos.md#archive)).
  - **90° gegen den Uhrzeigersinn drehen** / **90° im Uhrzeigersinn drehen** - Dreht das Foto um 90° in eine der beiden Richtungen (siehe [Fotos drehen](#rotating-photos)).
  - **Datei erneut scannen** und **Gesichter erneut erkennen** unter **Dateien** (siehe [Bibliotheksverwaltung](./library.md) und [Gesichtserkennung](./face-recognition.md#detect-faces-again-in-some-photos-or-a-folder)).

Jeder Eintrag im Menü zeigt sein Tastenkürzel (siehe [Tastenkürzel](keyboard-shortcuts.md)). Auf dem Handy liegen **Freigabelink**, die Schaltfläche des Infobereichs und **Foto löschen** in einer Leiste unten am Bildschirm statt oben.

Die Freigabelink-Schaltfläche war ein Globus.

Die Schaltflächen für Freigabelink, Favorit, Löschen, Ausblenden, Archivieren und Drehen erscheinen nur, wenn du angemeldet bist. Auf einer öffentlichen oder geteilten Album-Seite zeigt die Werkzeugleiste im ⋮ nur Zoom, Diashow, Bilderrahmen-Anzeige, Kopieren und Vollbild. Dazu kommen die Schaltfläche des Infobereichs und der Zurück-Pfeil.

Um Fotos mit anderen Benutzern zu teilen, wähle sie in der Übersicht aus und klicke im ⋮ (**Fotoaktionen**) auf **Teilen**.

Um ein einzelnes Foto in die Zwischenablage zu legen, öffne es und drücke die Schaltfläche **In die Zwischenablage kopieren** oder `Ctrl` + `c` (`⌘` + `c` auf macOS). Das Rechtsklick-Menü des Browsers auf dem Bild bietet außerdem **Bild kopieren** an.

## Fotos herunterladen {#downloading-photos}

Mit einem Download gibst du ein Foto weiter: Du speicherst es und schickst es dann, zum Beispiel per E-Mail.

- **Ein offenes Foto**: Wähle im ⋮ **Herunterladen**. Du bekommst die Hauptdatei des Fotos unverändert. Das ist dieselbe Datei, die LibrePhotos zeigt, mit ihrem eigenen Namen. Bei einem Foto, das du [bearbeitet](./editing-photos.md#downloads-and-sharing) hast, hat das ⋮ stattdessen **Bearbeitete Fassung herunterladen** und **Original herunterladen**. Die [Fotoseite](photo-details.md#photo-page) hat dieselbe Schaltfläche **Herunterladen**. Das Original enthält alles, was die Kamera hineingeschrieben hat, auch den Ort, an dem das Foto aufgenommen wurde.
- **Aus einer Auswahl**: Wähle Fotos in der Übersicht aus und klicke dort im ⋮ auf **Herunterladen**. Der Dialog kann auch die anderen Fotos aus dem Stapel jedes ausgewählten Fotos einschließen.
  - Ein Foto mit einer Datei kommt als diese Datei.
  - Ein Foto mit mehreren Dateien (eine RAW-Datei neben ihrer JPEG, das Video eines Live Photos, eine XMP-Begleitdatei) kommt als ZIP-Datei mit allen.
  - Mehr als ein Foto kommt immer als ZIP-Datei.

<Since version="1.8.0" /> LibrePhotos sagt dir, wenn eine Datei fehlt, zum Beispiel weil die Festplatte mit deinen Fotos nicht angeschlossen ist. Fehlen einige Dateien, sagt es, wie viele Dateien die ZIP-Datei enthält: *Die ZIP-Datei hat 18 von 20 Dateien.* Wenn keine einzige gefunden wird, wird nichts heruntergeladen, und es fragt, ob die Festplatte angeschlossen ist. Die Jobliste nennt die Dateien.

## Im Original hineinzoomen {#zooming-into-the-original}

<Since version="1.5.0" /> Die Fotoansicht zeigt jedes Foto in Anzeigegröße, standardmäßig mit 1080 Pixeln Höhe. Wenn du hineinzoomst (**Vergrößern** im ⋮ der Fotoansicht, ein Doppelklick, `z` oder Zusammenziehen mit zwei Fingern), lädt sie die Originaldatei im Hintergrund. Sobald sie da ist, wechselt sie darauf, damit die Details scharf bleiben.

<Since version="1.8.0" /> Solange du hineingezoomt bist, zeigt eine Leiste unten am Foto die Vergrößerung, etwa **200%**, mit **Verkleinern** (−) und **Vergrößern** (+) links und rechts davon. Sie schalten in Stufen von 150, 200, 300 und 400 % um, und **Verkleinern** bei 150 % zeigt wieder das ganze Foto. Neben der Vergrößerung sagt dir die Leiste, was du gerade siehst:

- **Original wird geladen**, solange die Datei unterwegs ist, und ein Licht läuft am unteren Rand der Leiste entlang. Bis dahin bleibt die Version in Anzeigegröße auf dem Bildschirm.
- **Original · 6000 × 4000** mit einem Häkchen, sobald das Original angezeigt wird. Nach zwei Sekunden wird daraus nur noch **Original**. Die Fotoansicht behält das Original, bis du zu einem anderen Foto wechselst.
- **Vorschau**, wenn der Browser das Original nicht zeigen kann: bei RAW-, HEIC-, TIFF- und JPEG-XL-Dateien und bei Fotos, die du mit den Drehschaltflächen gedreht hast. Die Datei selbst wird dabei nicht gedreht. Die Schaltfläche **ⓘ** daneben nennt den Grund und hat **Original herunterladen**.
- **Das Original wurde nicht geladen** mit **Erneut versuchen**, wenn das Laden fehlgeschlagen ist.
- <Since version="1.8.0" /> **Das Original wurde nicht geladen** mit **ⓘ** und **Erneut versuchen**, wenn das Foto auf einer externen Festplatte liegt, die nicht angeschlossen ist: **ⓘ** sagt *Das Laufwerk mit diesem Foto ist nicht angeschlossen*. Schließe sie an und klicke auf **Erneut versuchen**.

<Since version="1.7.0" /> Bei einem Foto, das du [bearbeitet](./editing-photos.md) hast, lädt das Hineinzoomen das bearbeitete Bild in voller Größe, und die Leiste sagt das: **Das bearbeitete Foto wird geladen**, danach **Bearbeitet · 3000 × 2000**. Danach wird daraus nur noch **Bearbeitet**. Solange der Server es noch erstellt, steht dort **Vorschau**, und **ⓘ** sagt *Das bearbeitete Foto wird noch in voller Größe vorbereitet*, ohne **Original herunterladen**. Die Originaldatei findest du im ⋮ der Fotoansicht unter **Original herunterladen**.

Fotos, die nicht größer sind als die Version in Anzeigegröße, brauchen nichts weiter. Animierte GIFs zeigen immer das Original. Das Original wird nur geladen, wenn du angemeldet bist und es ohnehin herunterladen darfst. Das sind deine eigenen Fotos und Fotos, die dir geteilt wurden. Besucher eines [öffentlichen Albums](./public-links.md#the-public-album-experience) oder eines öffentlichen Fotolinks sehen weiter die Version in Anzeigegröße.

## 360°-Fotokugeln {#photo-spheres}

<Since version="1.5.0" /> Eine Fotokugel ist ein 360°-Panorama. Sie entsteht im Modus Photo Sphere oder Panorama 360 deines Handys, mit einer 360°-Kamera (Ricoh Theta, Insta360, GoPro Max) oder mit einem Zusammensetzungsprogramm. Sie wird als ein Bild gespeichert, das doppelt so breit wie hoch ist. LibrePhotos markiert eine Fotokugel in der Übersicht mit einer Markierung **360°** in der rechten unteren Ecke der Kachel. Die Fotoansicht zeigt sie flach wie jedes andere Foto, bis du die 360°-Ansicht anforderst:

- Drücke die Schaltfläche **360°-Ansicht** in der Werkzeugleiste oder `v`. Das Foto wird zu einer Kugel, in deren Mitte du stehst. Ziehe (oder wische), um dich umzusehen, und zoome mit zwei Fingern oder dem Scrollrad. Mit der Tastatur drehen die Pfeiltasten die Ansicht, und `+` und `-` zoomen. Solange die Ansicht an ist, springen die Pfeiltasten deshalb nicht zum nächsten Foto. Nutze dafür die Pfeile an den Seiten oder die Vorschauleiste, oder beende die Ansicht vorher.
- Die Leiste unten an der Kugel hat **Verkleinern**, **Vergrößern** und **Nach vorne ausrichten**. Letzteres dreht die Ansicht zurück in die Richtung, in die die Kamera beim Aufnehmen zeigte.
- Drücke erneut **360°-Ansicht**, `v` oder `Escape`, um das Foto wieder flach zu sehen. Das nächste Foto öffnet sich immer flach.

Die Ansicht lädt die Originaldatei, damit die Kugel beim Zoomen scharf bleibt. Bei einem großen Panorama kann das einen Moment dauern. Sie lädt erst, wenn du die Ansicht einschaltest. Beim Durchblättern kosten Fotokugeln also nicht mehr als andere Fotos. Wo das [Original nicht angeboten wird](#zooming-into-the-original), also bei Besuchern eines öffentlichen Albums, bei einer HEIC-Datei oder bei einem Foto, das du mit den Drehschaltflächen gedreht hast, nutzt die Ansicht die Version in Anzeigegröße. Die ist weicher. Die Ansicht dreht sich nicht von selbst. Ist in deinen Systemeinstellungen **Bewegung reduzieren** aktiv, bleibt sie beim Loslassen sofort stehen.

Die 360°-Ansicht braucht WebGL. In einem Browser ohne WebGL bleibt die Schaltfläche sichtbar, aber ausgegraut. Wenn du mit der Maus darauf zeigst oder sie anwählst, sagt sie das. Lässt sich ein Foto nicht als Kugel zeigen, kehrt die Fotoansicht zum flachen Foto zurück und sagt dir das.

**Welche Fotos Fotokugeln sind**: Der Scan liest die Panorama-Informationen, die das Format Photo Sphere von Google in die Datei schreibt (`GPano:ProjectionType` ist `equirectangular`, siehe [Was LibrePhotos liest](./exif-data.md#what-librephotos-reads)). Handys, 360°-Kameras und die meisten Zusammensetzungsprogramme schreiben das hinein. Ein Foto ohne diese Angabe gilt als Kugel, wenn es genau doppelt so breit wie hoch ist und mindestens 6000 Pixel breit ist. So sieht eine zusammengesetzte Kugel ohne diese Angabe aus. Schmalere Fotos bleiben flach, weil manche Handys Fotos aufnehmen, die doppelt so breit wie hoch sind. Flache Panoramen (`cylindrical`) und 360°-Videos zeigt die Fotoansicht nicht.

Fotokugeln, die du vor 1.5.0 hinzugefügt hast, werden erkannt, wenn sie erneut gescannt werden. Führe nach dem Update einmal **Erneut scannen** aus. Du findest sie auf der [Bibliotheksseite](./library.md#library-actions) im Menü neben **Scannen**.

## Fotos drehen {#rotating-photos}

**90° gegen den Uhrzeigersinn drehen** und **90° im Uhrzeigersinn drehen** im ⋮ der Fotoansicht (**Weitere Aktionen**) drehen ein Foto in 90°-Schritten. Das hilft bei Bildern, die falsch herum aufgenommen wurden, oder bei denen das EXIF-Ausrichtungsfeld fehlt oder falsch ist.

Die Drehung in LibrePhotos ist **nicht zerstörend**:

- Die Bilddatei auf der Festplatte wird **nicht verändert**. Stattdessen wird die Drehung als EXIF-Ausrichtung in der Datenbank gespeichert. Die Vorschaubilder werden neu erstellt, damit die neue Ausrichtung überall in der Oberfläche zu sehen ist.
- Jede Drehung baut auf der vorherigen auf. Zweimal im Uhrzeigersinn ergibt 180°. Viermal ergibt wieder das ursprüngliche Foto.
- Die Änderung gilt für das Foto für jeden Betrachter, nicht nur für deine eigene Sitzung.
- Drehen geht nur bei Standbildern. Videos kannst du in der Fotoansicht nicht drehen.
- <Since version="1.7.0" /> Bei einem Foto, das du [bearbeitet](./editing-photos.md) hast, dreht die Drehung auch die Bearbeitung mit Zuschnitt, und sie wird in den Verlauf der Bearbeitung eingetragen.
- <Since version="1.8.0" /> Ein Foto, das seit dem Öffnen auf einem anderen Gerät oder in einem anderen Tab gedreht wurde, wird nicht noch einmal von der älteren Ansicht aus gedreht: Die Fotoansicht meldet, dass das Drehen nicht geklappt hat, und zeigt das Foto, wie es jetzt ist. Dreht ein anderes Gerät das Foto, während der Server noch das Bild deiner Drehung erstellt, wartet die Fotoansicht auf dieses Bild und zeigt es dann.
- <Since version="1.8.0" /> Schnelle Klicks addieren sich. Wenn du zu einem anderen Foto und zurück wechselst, bleibt das Foto gedreht.

Deine Einstellung **Änderungen in Dateien schreiben** (Einstellungen → Fotos → Erweitert) legt fest, ob die Drehung auch die Datei auf der Festplatte erreicht. Es gibt drei Möglichkeiten, keinen einfachen Ein-Aus-Schalter:

- **Aus**, der Standard: Nur die Datenbank und die Vorschaubilder von LibrePhotos werden aktualisiert. Die Datei auf der Festplatte bleibt Byte für Byte gleich.
- **In Sidecar-Datei speichern**: Das Original bleibt unberührt. Die neue Ausrichtung wird als `XMP-tiff:Orientation` in die XMP-Begleitdatei des Fotos geschrieben, für jedes Bildformat. Apps, die die Ausrichtung aus einer Begleitdatei lesen, etwa digiKam, zeigen das Foto gleich gedreht (darktable ignoriert sie). Der Wert bezieht sich auf das Bild, wie es in der Datei gespeichert ist. Bei einem HEIC- oder AVIF-Foto beginnt er bei der eigenen Drehung der Datei (ihrem `irot` und `imir`), nicht bei der EXIF-Ausrichtung. Die beiden können sich widersprechen.
- **In Mediendatei speichern**: Bei JPEG-, PNG-, TIFF- und WebP-Dateien schreibt LibrePhotos die neue EXIF-Ausrichtung in das Original. Dann zeigt jeder Betrachter die Drehung. HEIC, AVIF, RAW und die anderen Formate werden nicht umgeschrieben. Ihre Betrachter ignorieren dieses Feld. Die Drehung bleibt deshalb in LibrePhotos.

## Im Video springen {#seeking-in-videos}

`Space` startet und pausiert ein Video. Hältst du `Shift` mit den Pfeiltasten, springst du zehn Sekunden zurück oder vor. Hältst du stattdessen `Ctrl`, springst du eine volle Minute. Das ist dieselbe Aufteilung, die VLC zwischen kurzen und langen Sprüngen macht. Die einfachen Pfeiltasten wechseln weiter zwischen den Fotos, auch während ein Video läuft. So verlierst du beim Durchblättern eines Clips nie deine Stelle im Album. Jeder Sprung wird auf dem Bildschirm bestätigt. Die Steuerleiste des Players bleibt verborgen, wenn du ihn mit der Tastatur bedienst. Ohne Bestätigung würdest du sonst nichts sehen.

Auf macOS nimmt Mission Control `Ctrl` mit den Pfeiltasten für den Wechsel zwischen Schreibtischen in Anspruch. Dann erreicht der Ein-Minuten-Sprung die Seite dort womöglich nicht. `Shift` ist davon nicht betroffen.

Im Video springen geht nicht, solange ein Video noch für die Wiedergabe umgewandelt wird. Das passiert beim ersten Abspielen eines Videos, das dein Browser so nicht abspielen kann. Es passiert auch bei jedem Video, wenn du in den Einstellungen **Jedes Video vor dem Abspielen umwandeln** eingeschaltet hast. Solange die Umwandlung läuft, erfährt der Browser nie die Länge des Videos oder wie man darin springt. Der Player sagt das deshalb, statt die Taste zu ignorieren.

## Videos, die dein Browser nicht abspielen kann {#videos-your-browser-cannot-play}

Nicht jeder Browser spielt jedes Video ab. H.265 (HEVC), in dem die meisten Handys aufnehmen, läuft in Safari, und in Chrome und Edge auf einem Rechner mit passender Hardware. In Firefox oder in Chrome ohne diese Hardware läuft es nicht. Ältere Kameraformate wie MPEG-2 oder Motion JPEG laufen nirgends.

LibrePhotos fragt deinen Browser bei jedem Video, ob er es abspielen kann. Wenn ja, bekommst du das Original in voller Auflösung. Wenn nein, wird das Video beim Abspielen für dich in H.264 umgewandelt, höchstens 720 Zeilen hoch. Die umgewandelte Kopie wird für das nächste Mal behalten. Wie umgewandelte Kopien gespeichert werden, steht unter [Videos in den Einstellungen](./settings/index.md#experimental-options). Ein Video, das dein Browser abspielen zu können meint, bei dem das Decodieren aber fehlschlägt, wird genauso und automatisch umgewandelt. Für all das brauchst du **Jedes Video vor dem Abspielen umwandeln** nicht.

Das gilt für dich und für jeden, dem du ein Video teilst und der sich anmeldet. Besucher eines öffentlichen Albums ohne Konto bekommen nie eine Umwandlung. Sie bekommen das Original oder eine Kopie ohne ihre Metadaten. Ausnahme: Alle [Fotodetails](./public-links.md#photo-details)-Einstellungen des Links sind aktiviert.

:::note
<Since version="1.3.0" /> Bei 1.2.1 und älteren Versionen brauchte ein Video, das dein Browser nicht abspielen konnte, die Einstellung **Jedes Video vor dem Abspielen umwandeln**.
:::

## HDR-Videos {#hdr-videos}

Die meisten Handys nehmen Video standardmäßig in HDR auf: iPhones in Dolby Vision, die meisten Android-Handys in HLG. Überall, wo LibrePhotos so ein Video umwandelt, also bei den Vorschaubildern der Galerie und bei der Wiedergabe, sobald es umgewandelt wird (siehe [Videos, die dein Browser nicht abspielen kann](#videos-your-browser-cannot-play)), rechnet es das Bild auf gewöhnliche SDR-Farben herunter. Es sieht dann aus wie es selbst, statt blass und grau.

In der Fotoübersicht trägt ein HDR-Video neben seiner Dauer die Markierung **HDR**. Ob ein Video HDR ist, wird einmal ermittelt, wenn der Scan es hinzufügt. Das passiert zusammen mit seinem Codec und dem Pixelformat. Videos, die schon vorher in deiner Bibliothek waren, prüft der Auftrag **Videos analysieren**. Er läuft nach deinem nächsten Scan von selbst. Er baut die Vorschaubilder der HDR-Videos neu auf. Dazu kommen Videos mit 10 Bit oder 4:2:2. So werden Vorschaubilder, die blass aussahen oder nicht abspielbar waren, dann korrigiert. Siehe [Auftragssystem](./job-system.md#probe-videos).

:::note
Die HDR-Markierung, die Prüfung beim Scan und **Videos analysieren** gibt es neu in 1.3.0. Die Versionen 1.2.0 und 1.2.1 bildeten HDR-Videos schon auf SDR ab. Sie konnten aber Himmel und Lichter zu einem flachen Weiß machen. Ältere Versionen wandelten sie blass und grau um.
:::

## Das Laufwerk mit deinen Fotos ist nicht angeschlossen {#drive-not-connected}

<Since version="1.8.0" /> Wenn du die Festplatte wieder anschließt, [findet LibrePhotos sie von selbst](./library.md#external-drive). LibrePhotos behält kleinere Kopien deiner Fotos auf deinem Computer. So kannst du sie durchsehen und durchsuchen, während deine externe Festplatte abgezogen ist. Die Originaldateien liegen nur auf der Festplatte. Ohne Festplatte kannst du kein Video abspielen, nicht ins Original zoomen, kein Foto bearbeiten und nicht alle seine Metadaten sehen. LibrePhotos sagt dann, dass die Festplatte nicht angeschlossen ist. Schließe sie an und klicke auf **Erneut versuchen** oder **Wiederholen**. Es wurde nichts gelöscht.

Ist an ihrer Stelle eine andere Festplatte angeschlossen, sagt LibrePhotos *Das sieht nach einer anderen Festplatte aus, nicht nach der mit deinen Fotos.* Schließe dann die Festplatte mit deinen Fotos an. Hast du deine Fotos auf eine neue Festplatte kopiert, [scanne deine Fotos](./library.md#scan-photos-file-system) einmal. Liegen alle auf der neuen Festplatte, nutzt LibrePhotos sie ab dann.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Auf ein Foto verlinken](#photo-link): Die Adresse änderte sich mit jedem Foto, auch wenn du schnell durch viele Fotos gegangen bist, und Safari hielt die Seite nach 100 Fotos in zehn Sekunden mit einem Fehler an.
- [Werkzeugleiste](#toolbar): In der Diashow konnte ein langsames Foto übersprungen werden, bevor du es gesehen hast. Die Diashow konnte mitten in einer Zeitleiste stoppen oder bei einem Video stehen bleiben.
- [Fotos herunterladen](#downloading-photos): Das offene Foto hatte keinen Befehl **Herunterladen**, außer du hattest es bearbeitet. Ein einzelnes ausgewähltes Foto kam auch als ZIP-Datei, und fehlende Dateien wurden ohne Hinweis weggelassen.
- [Im Original hineinzoomen](#zooming-into-the-original): Die Zoomstufe war ein Hinweis unten links am Foto, ohne die Zoom-Schaltflächen, und er nannte den Grund für eine Vorschau im Hinweis selbst.
- [Fotos drehen](#rotating-photos): Wenn ein anderes Gerät das Foto drehte, während der Server noch das Bild für deine Drehung erstellte, konnte die Fotoansicht eine falsche Drehung zeigen, bis die Seite neu geladen wurde.
- [Fotos drehen](#rotating-photos): Eine von zwei schnellen Drehungen konnte vom Bildschirm verschwinden. Ein Foto, zu dem du zurückkamst, wurde bis zum Neuladen der Seite so gezeigt wie vor der Drehung. Nur der Bildschirm stimmte nicht: Der Server hatte jede Drehung ausgeführt.

**Bis 1.6.0**

- [Navigation](#navigation): Das Foto rastete beim Wischen zurück und das nächste Foto blendete danach ein. Beim Zusammenziehen der Finger wurde um die Mitte des Fotos gezoomt, und das Mausrad zoomte nicht.

**Bis 1.5.x**

- [Werkzeugleiste](#toolbar): Zoom, Diashow, Kopieren, Vollbild, Ausblenden, Archivieren und die Drehungen hatten auf einem breiten Bildschirm eigene Schaltflächen in der Werkzeugleiste, und die Schaltfläche für den Freigabelink war ein Globus.

**Bis 1.4.0**

- [Im Original hineinzoomen](#zooming-into-the-original): Beim Zoomen wurde nur die Version in Anzeigegröße vergrößert.

**Bis 1.3.0**

- Hinter dem Foto war die Seite durch eine abgedunkelte, unscharfe Fläche zu sehen.
- [Auf ein Foto verlinken](#photo-link): Beim Öffnen eines Fotos blieb die Adresse gleich.
- [Fotos drehen](#rotating-photos): Eine Drehung erreichte nie die Begleitdatei. **In Mediendatei speichern** schrieb bei HEIC-, AVIF- und RAW-Originalen eine falsche EXIF-Ausrichtung hinein, oft die entgegengesetzte Drehung, und ersetzte dabei den eigenen Wert der Kamera. Die eigenen Vorschaubilder von LibrePhotos waren nicht betroffen. Wenn eine andere App so eine Datei falsch gedreht zeigt, stelle die Ausrichtung dort ein oder mit `exiftool -Orientation=...`.
