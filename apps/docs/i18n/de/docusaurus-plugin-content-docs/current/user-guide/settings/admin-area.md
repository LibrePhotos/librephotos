---
title: "Administration"
description: "Die Einstellungen für den ganzen Server: Seiteneinstellungen, Funktionen, E-Mail, Verwaltungswerkzeuge und Benutzer."
---

Diese Einstellungen gelten für den ganzen Server, und nur Admins sehen sie: Öffne **Kontomenü > Administration**. Deine eigenen Einstellungen stehen unter [Einstellungen](index.md). Außer den Bereichen unten enthält die Administration auch die Bereiche **Dienste** und **Serverprotokolle**, die in [Bibliotheksverwaltung](../library.md) beschrieben sind.

## Seiteneinstellungen {#site-settings}

- **Benutzerregistrierung erlauben** schaltet auf der Anmeldeseite eine Schaltfläche zum Registrieren ein.
- **Uploads erlauben** legt fest, ob Hochladen möglich sein soll oder nicht.
- <Since version="1.5.0" /> **Single Sign-on**: Eine Gruppe mit den Schaltern für die Anmeldung über einen OpenID-Connect-Identitätsanbieter: **Single-Sign-on-Button anzeigen**, **Button-Beschriftung** und **Registrierung über Single Sign-on erlauben**. Sie listet die Anbieter auf, die in der Django-Administration eingerichtet sind, und warnt, wenn SSO noch nicht funktionieren kann. Siehe [Single Sign-on](./single-sign-on.md#telling-librephotos-about-the-provider).
- <Since version="1.5.0" /> **Nach neuen Versionen suchen**: Standardmäßig an. Einmal am Tag fragt das Backend, welche LibrePhotos-Version die neueste ist. Was dabei gesendet wird, hängt von **Diesen Server zählen** unten ab. Eine Zeile unter dem Schalter sagt, was die letzte Prüfung gefunden hat: auf dem neuesten Stand, eine neuere Version (oder dass du sie übersprungen hast, mit **Wieder anzeigen**), dass die Prüfung fehlgeschlagen ist oder dass sie aus ist. Er ist ausgeschaltet und gesperrt, wenn die Umgebungsvariable `UPDATE_CHECK` des Servers `false` ist, und Entwicklungs-Builds haben nichts zum Vergleichen. Siehe [Nach neuen Versionen suchen](../../installation/environment-variables.md#update-check) und [Die Karte „Update verfügbar“](../../installation/upgrading.md#update-available).
- <Since version="1.8.0" /> **Diesen Server zählen**: Standardmäßig an. Die tägliche Prüfung fragt bei stats.librephotos.app nach und sendet eine zufällige Kennung für diesen Server, seine Version und die Installationsart, damit das Projekt weiß, wie viele Server LibrePhotos benutzen. Schalte ihn aus, damit sie ohne diese Werte bei github.com nachfragt. Er funktioniert nur, solange **Nach neuen Versionen suchen** an ist, und ist auf aus gesperrt, wenn `UPDATE_CHECK_COUNT` `false` ist. Siehe [Diesen Server zählen](../../installation/environment-variables.md#update-check-count).
- <Since version="1.5.0" /> **Benutzern nach einem Update die Neuerungen zeigen**: Standardmäßig an. Nach einem Update sieht jeder Benutzer einmal eine kleine Karte **Neuigkeiten** mit den Höhepunkten der neuen Version. Sie sind Teil der App: Nichts wird heruntergeladen. Schalte es aus, um die Karte für alle zu verbergen. Jeder Benutzer kann sie auch für sich selbst ausschalten, unter **Einstellungen** > **Sprache und Aussehen**. Siehe [Die Karte „Neuigkeiten“](../../installation/upgrading.md#whats-new).
- <Since version="1.6.0" /> **Admins um Unterstützung für LibrePhotos bitten**: Standardmäßig an. Einmal, wenn die Bibliothek eines Admins zum ersten Mal gescannt und verarbeitet wurde, zeigt ein Dankesfenster, was LibrePhotos getan hat und was derselbe Speicherplatz bei Google One oder iCloud+ kosten würde. Es enthält Links, um das Projekt auf GitHub mit einem Stern zu markieren, es zu sponsern oder über PayPal zu spenden. Schließt du es oder öffnest einen seiner Links, ist es für immer verborgen. Die letzte Folie des Jahresrückblicks bittet Admins auch darum. Andere Benutzer werden nie um Geld gebeten: Deren Jahresrückblick endet mit einem Link, um das Projekt mit einem Stern zu markieren. Schalte es aus, damit auch Admins nie gefragt werden.
  - <Since version="1.8.0" /> Das Fenster wartet, bis der Scan fertig ist, und zählt deine Fotos in diesem Moment. Es nennt nur, was eingeschaltet ist: Ohne Gesichtserkennung spricht es nicht von Personen.
  - <Since version="1.8.0" /> Das Fenster kommt von Niaz, der LibrePhotos betreut: Es sagt, dass LibrePhotos keine Investoren und keine Werbung hat und von den Menschen bezahlt wird, die es benutzen. Die letzte Folie des Jahresrückblicks bittet Admins um ein monatliches Sponsoring, damit es unabhängig bleibt.
- <Since version="1.6.0" /> **Jahresrückblick zu Weihnachten zeigen**: Standardmäßig an. Zwischen dem 20. Dezember und dem 6. Januar sieht jeder Benutzer einmal seinen **Jahresrückblick**: sein Jahr in Fotos (wie viele er gemacht hat, der Tag und der Monat mit den meisten Fotos, die Personen und Orte, die er am häufigsten fotografiert hat), auf deinem Server aus seinen eigenen Fotos berechnet. Er öffnet sich nicht von selbst für ein Jahr mit weniger als 10 Fotos. In dieser Zeit öffnet ihn **Kontomenü > Dein Jahresrückblick** in jedem Fall. Schalte es aus, damit er sich nicht von selbst öffnet.
- **Ausschlussmuster**: Mit Kommas getrennte Liste von Mustern, die ignoriert werden (z. B. '@eaDir,#recycle' für Synology-Geräte)
- <Since version="1.4.0" /> **Grenze für fehlende Fotos**: Der größte Anteil der Fotos eines Benutzers, den ein Scan auf einmal als fehlend markieren darf. Standard: `50%`. Wenn mehr als dieser Anteil der Fotos, und mehr als 100 Fotos, alle ihre Dateien verlieren würden, ändert der Scan nichts, und sein Job schlägt fehl mit „... photos would be marked missing. Nothing was changed. Is the library mounted?“ (... Fotos würden als fehlend markiert. Es wurde nichts geändert. Ist die Bibliothek eingebunden?). Das schützt die Bibliothek, wenn eine Festplatte oder Freigabe nicht eingebunden ist (siehe [Fehlende Fotos](../missing-photos.md#when-a-scan-asks-is-the-library-mounted)). Wenn du wirklich den größten Teil einer Bibliothek entfernt hast, stelle sie auf **100%** (aus), scanne und stelle sie wieder zurück. <Since version="1.8.0" /> Ein Scan mit der Grenze auf **100%** vergisst auch eine Festplatte oder Freigabe in der Bibliothek, die nicht mehr eingebunden ist, sodass ihre Fotos als fehlend markiert werden (siehe [Wenn eine Freigabe in der Bibliothek wegfällt](../missing-photos.md#when-a-share-in-your-library-drops)).
- <Since version="1.8.0" /> **Neue Fotos erscheinen von selbst**: LibrePhotos bemerkt, wenn Fotos in den Bibliotheksordnern hinzugefügt, geändert oder verschoben werden, und startet den Scan selbst. An im Windows- und Mac-Programm und in neuen Docker-Installationen. Aus in einer Docker-Installation, die von einer älteren Version aktualisiert wurde. Siehe [Neue Fotos erscheinen von selbst](../auto-scan.md#by-themselves).
- <Since version="1.4.0" /> **Bibliotheken automatisch scannen**: Scannt die Bibliothek jedes Benutzers nach einem Zeitplan auf neue und geänderte Dateien: **Aus** (der Standard), **Stündlich**, **Täglich** zu einer Uhrzeit oder **Benutzerdefiniert** (bestimmte Tage zu einer Uhrzeit), in der Zeitzone des Servers. Ein Benutzer, dessen Scan noch läuft, wird übersprungen, damit sich Scans nie stauen. Eine Zeile unter der Einstellung sagt, was der letzte Lauf getan hat und wann der nächste ist. Siehe [Nach Zeitplan scannen](../auto-scan.md#scan-on-a-schedule). <Since version="1.8.0" /> Wenn zwei Admins (oder zwei Browser-Tabs) sie im selben Moment ändern, folgt der Zeitplan der Einstellung, die zuletzt gespeichert wurde.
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

<Since version="1.5.0" /> Die Karte **Öffentliche Galerie** legt fest, wem die [öffentliche Galerie](../public-links.md#public-gallery) offensteht: eine Seite mit den öffentlichen Fotos jedes Benutzers, der mitmacht, unter der Adresse deines Servers.

- **Aus** (der Standard): Es gibt keine Galerie. Die Adresse des Servers öffnet die Anmeldeseite, und die Seiten und die API der Galerie antworten „nicht gefunden“.
- **Nur Mitglieder**: Jeder angemeldete Benutzer findet die Galerie unter **Teilen** und sieht sie genau so, wie ein Besucher sie sähe. Nutze das, um die Galerie auszuprobieren, bevor jemand von außen sie sieht.
- **Alle**: Die Adresse des Servers öffnet die Galerie für jeden, der nicht angemeldet ist, ohne Konto. **Anmelden** bleibt in ihrer oberen rechten Ecke.

Wenn du sie für mehr Leute öffnest, wirst du zuerst gefragt. Du siehst, wie viele Fotos von wie vielen Benutzern sie zeigt, und die Namen der Benutzer mit den meisten Fotos. Benutzer machen erst mit, nachdem sie in ihren [Einstellungen](index.md#public-gallery-user) **Meine öffentlichen Fotos in der öffentlichen Galerie zeigen** eingeschaltet haben. Standardmäßig tut das niemand. Die öffentlichen Fotos dieser Benutzer bleiben so oder so öffentlich, auf ihren eigenen Links.

- **Suchmaschinen die öffentliche Galerie indexieren lassen**: Standardmäßig aus. Solange es aus ist, bitten die Seite und die Antworten der Galerie die Suchmaschinen, sie nicht aufzulisten (`noindex`): Die API-Antworten und, mit der [Installation mit einem einzigen Container](../../installation/unified-deployment.md) und mit [LibrePhotos für Windows](../../installation/windows-standalone.md), die Seite selbst tragen einen `X-Robots-Tag`-Header. Beim getrennten Frontend-Container der Standard-Docker-Compose-Einrichtung sagt die Seite es in einem `robots`-Meta-Tag, den ihr Skript hinzufügt und den Suchmaschinen lesen, die Skripte ausführen. Ein Reverse-Proxy davor kann zusätzlich `X-Robots-Tag: noindex` für `/` und `/public` hinzufügen.

Die Galerie ist pro Benutzer und, ohne Konto, pro Adresse durch `PUBLIC_GALLERY_THROTTLE_RATE` begrenzt (siehe [Limits für die Anmeldung](../../installation/sign-in-and-security.md#sign-in-rate-limits)).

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
- <Since version="1.8.0" /> **Speichern** sendet nur die Felder, die du geändert hast, und der Server schreibt nur diese. Wenn sich die Einstellungen auf dem Server ändern, während die Karte offen ist (ein anderer Admin hat gespeichert), zeigen die Felder, die du nicht angefasst hast, die neuen Werte, und deine bleiben, wie du sie getippt hast. So behalten zwei Admins, die verschiedene Felder ändern, beide ihre Änderung.

## Verwaltungswerkzeuge {#admin-tools}

- **Alle Ereignisalben löschen** entfernt in einem Schritt jedes automatisch erzeugte Ereignisalbum. Deine Fotos sind davon nicht betroffen.
- **Serverstatistiken herunterladen** speichert einen Bericht `serverstats.json`. Siehe [Serverstatistiken](../library.md#server-stats), was er enthält.
- **Fotodetails aus alten Vorschaubildern entfernen** startet einen Job, der den Ort und andere Fotodetails aus Vorschaubildern entfernt, die LibrePhotos 1.2.1 oder älter erstellt hat. Deine Fotos werden nicht verändert. Während er läuft, zeigt die Zeile, wie weit er ist, und verweist auf den Job. Siehe [Nach dem Update von 1.2.1 oder älter](../../installation/upgrading.md#strip-thumbnail-metadata).
- **Ortsnamen erneut abrufen** fragt nach einer Bestätigung den aktuellen Kartenanbieter nach dem Ort jedes Fotos mit einem Standort, für jeden Benutzer, zum Beispiel nach dem Wechsel zu ExifTool. Ortsalben unter den alten Namen sind danach leer. Mit einem Online-Anbieter kann es Stunden dauern. Siehe [Den Anbieter wechseln](../places.md#switching-the-provider).

## Benutzer {#users}

Der Admin kann hier den Fotoordner, den Upload-Ordner und das Passwort von Benutzern ändern oder neue Benutzer zum System hinzufügen. Wenn du einen Benutzer löschst, bleiben seine Fotos und Alben unter einem Platzhalterkonto erhalten, seine öffentlichen Links werden ausgeschaltet, und nichts wird von der Festplatte entfernt. Siehe [Benutzer verwalten](../managing-users.md#deleting-a-user).

### Worker-Protokolle {#worker-logs}

Zeigt, wie weit Jobs sind. Mehr dazu findest du [hier](../job-system)

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.7.0**

- [Seiteneinstellungen](#site-settings): Eine Einstellung, die gerade zum ersten Mal geändert wurde, konnte in dem Augenblick auf ihren Standard zurückspringen, in dem ein Hintergrund-Worker sie zum ersten Mal las. Ein Schalter, den du ein- oder ausgeschaltet hattest, konnte bis zu einer Minute lang ignoriert werden. Wenn eine Einstellung nicht so ist, wie du sie gesetzt hast, setze sie noch einmal.
- [Seiteneinstellungen](#site-settings): Das Dankesfenster konnte eine Zahl aus der Mitte des ersten Scans zeigen.
- [Seiteneinstellungen](#site-settings): **Bibliotheken automatisch scannen** konnte **Täglich** sagen, während nichts geplant war.
- [E-Mail (SMTP)](#email-smtp): Jedes Speichern sendete die ganze E-Mail-Karte so, wie sie beim Laden war, und machte die Änderung eines anderen Admins rückgängig.

**Bis 1.3.0**

- [Verwaltungswerkzeuge](#admin-tools): **Fotodetails aus alten Vorschaubildern entfernen** gab es nicht in der Administration.
- [Verwaltungswerkzeuge](#admin-tools): Ein Wechsel des Kartenanbieters hat bereits benannte Fotos nie umbenannt.
