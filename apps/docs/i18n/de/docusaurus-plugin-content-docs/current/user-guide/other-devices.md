---
title: "Handy und andere Geräte"
description: "LibrePhotos auf deinem Handy öffnen, mit oder ohne Passwort auf deinem eigenen Computer"
sidebar_position: 1.5
---

Diese Seite ist für die Programme für [Windows](../installation/windows-standalone.md), [Mac](../installation/macos.md) und <Since version="1.9.0" /> [Linux](../installation/linux.md). Mit Docker ist LibrePhotos von Anfang an für andere Geräte offen: Öffne dort seine Adresse und melde dich an.

<Since version="1.8.0" /> Die Windows- und Mac-Apps öffnen sich nur auf dem Computer, auf dem sie laufen, bis du etwas anderes einstellst. Bis 1.7.0 brauchte man dafür einen Befehl, und ein Start beim Anmelden ignorierte ihn.

## Brauche ich ein Passwort? {#without-a-password}

<Since version="1.9.0" /> Unter Linux ja: Du wählst eins, wenn LibrePhotos nach deinem Namen fragt. Unter Windows und auf einem Mac nein, solange sich LibrePhotos nur auf deinem Computer öffnen lässt. Öffne LibrePhotos, und du siehst deine Fotos.

Jeder, der dein Konto auf diesem Computer benutzt, kann deine Fotos sehen. Andere Konten auf demselben Computer können das nicht: LibrePhotos lässt nur das Fenster herein, das es selbst geöffnet hat.

Wenn jemand anderes deinen Computer benutzt, gib ihm ein eigenes Konto in Windows oder auf deinem Mac. Ein Passwort von LibrePhotos ersetzt das nicht. Deine Fotos bleiben Dateien in deinen Ordnern, und jeder, der dein Konto benutzt, kann sie dort öffnen.

Du kannst [deinen Computer fragen lassen, wer du bist](#ask-each-time), oder ein Passwort unter **Kontomenü > Profil** festlegen. Du brauchst ein Passwort, sobald andere Geräte LibrePhotos öffnen.

Zeigt LibrePhotos statt deiner Fotos **Deine Fotos öffnen**, zum Beispiel in einem anderen Browser, klicke auf **LibrePhotos öffnen**. Es öffnet sich ein neues Fenster mit deinen Fotos.

Ein Passwort kann nicht wieder entfernt werden, sobald du eins hast.

## Kann mein Computer stattdessen fragen, wer ich bin? {#ask-each-time}

Ja. LibrePhotos kann nach dem fragen, was du sowieso für deinen Computer benutzt: deiner PIN, deinem Gesicht, deinem Fingerabdruck oder dem Passwort in Windows, Touch ID oder dem Passwort auf einem Mac. Du brauchst kein Passwort für LibrePhotos.

Klicke auf **Windows jedes Mal fragen lassen, wer ich bin** (auf dem Mac **Meinen Mac jedes Mal fragen lassen, wer ich bin**), wenn LibrePhotos nach deinem Namen fragt. Du kannst es auch später unter **Kontomenü > Profil** einschalten. Dein Computer fragt dann sofort, damit du siehst, dass es funktioniert.

Danach fragt er

- wenn du LibrePhotos öffnest und es 15 Minuten lang geschlossen war oder dein Browser seitdem geschlossen wurde,
- wenn das Programm beendet wurde, zum Beispiel weil der Computer ausgeschaltet war,
- nach **Abmelden**,
- bevor du ein Passwort wählst, deine E-Mail-Adresse änderst, LibrePhotos für andere Geräte öffnest oder dies wieder ausschaltest.

Ein offenes Fenster bleibt offen. Schließe es oder sperre den Computer (**Windows-Taste + L**, auf dem Mac **Control + Command + Q**), wenn du weggehst.

Das hält Menschen fern, die sich an deinen Computer setzen, während du weg bist. Es hält keine Menschen fern, die deine PIN oder dein Passwort kennen. Und es schützt nur LibrePhotos: Deine Fotos bleiben Dateien in deinen Ordnern, und jeder, der dein Konto benutzt, kann sie dort öffnen.

Hat dein Konto in Windows kein Passwort, hat Windows nichts, wonach es fragen kann. LibrePhotos sagt dir das. Kannst du später nicht mehr bestätigen, dass du es bist, zum Beispiel weil du das Passwort deines Kontos in Windows entfernt hast, lege mit [dem Befehl](./managing-users.md#change-admin-password) ein Passwort für LibrePhotos fest und melde dich damit an.

Sobald du ein Passwort für LibrePhotos hast, zum Beispiel für dein Handy, meldest du dich damit an, und dein Computer fragt nicht mehr.

## Wie öffne ich LibrePhotos auf meinem Handy? {#open-for-others}

Auf dem Computer, auf dem LibrePhotos läuft:

1. <Since version="1.9.0" /> Klicke oben rechts auf das Handy-Symbol (**Phone and family**, Handy und Familie). Bis 1.8.0 öffnest du **Kontomenü > Administration** und klickst unter **Handy und andere Geräte** auf **Zeig mir, wie**. Das geht weiterhin.
2. Wähle ein Passwort, falls du noch keines hast. Du tippst es auch auf deinem Handy ein.
3. Klicke auf **Für andere Geräte öffnen**. Windows oder dein Mac fragt vielleicht nach dem Netzwerk. Klicke auf **Erlauben**.

![Die Seite Handy und andere Geräte: LibrePhotos öffnet sich bisher nur auf diesem Computer. Auch auf meinem Handy oder mit meiner Familie nutzen. Handys und Computer in deinem Heimnetzwerk können LibrePhotos dann öffnen. Dein Passwort schützt deine Fotos. Deine Fotos, Alben und Namen bleiben alle erhalten. Eine Schaltfläche: Für andere Geräte öffnen.](/img/guide/phone-and-other-devices.webp)

Deine Fotos, Alben und Namen bleiben alle erhalten. Handys und Computer in deinem Heimnetzwerk können LibrePhotos jetzt öffnen, und dein Passwort schützt deine Fotos.

Auf deinem Handy:

1. Verbinde es mit demselben WLAN wie der Computer.
2. Halte die Kamera auf den Code am Computer, oder tippe die Adresse darunter ab.
3. Melde dich mit deinem Namen und Passwort an.

Der Computer muss eingeschaltet sein, und LibrePhotos muss auf ihm laufen. Die Adresse kann sich ändern, zum Beispiel nach einem Neustart des Routers. Die Seite **Handy und andere Geräte** zeigt immer die aktuelle Adresse.

So bleibt es. LibrePhotos ist für andere Geräte wieder offen, sobald es läuft, auch wenn es mit Windows oder deinem Mac startet.

Gib jedem Familienmitglied [ein Konto](./managing-users.md) und [teile deine Fotos mit ihm](./sharing.md#sharing-photos-in-a-family).

## Wie sichere ich mein Handy? {#back-up-your-phone}

<Since version="1.9.0" /> Klicke oben rechts auf das Handy-Symbol (**Phone and family**, Handy und Familie). Sobald dein Handy LibrePhotos öffnen kann, zeigt die Seite beide Wege:

- **Android, automatisch**: Installiere [UhuruPhotos](./mobile/index.md#uhuruphotos), melde dich mit der Adresse auf der Seite an und schalte **Cloud backup & sync** (Sicherung und Abgleich) ein.
- **iPhone, von Hand**: Scanne den Code, melde dich an und tippe oben auf das Symbol zum Hochladen. Eine App, die ein iPhone automatisch sichert, gibt es noch nicht. Dieser Weg geht auch mit Android.

Die Fotos kommen in deinen [Upload-Ordner](./upload.md#where-are-the-files-saved). Alle mit einem Konto sehen das Symbol, nicht nur Administratoren. Nur ein Administrator kann LibrePhotos vorher für andere Geräte öffnen.

## Warum kann mein Handy LibrePhotos nicht öffnen? {#trouble}

- Prüfe, ob dein Handy dein normales WLAN nutzt, nicht mobile Daten und nicht ein WLAN für Gäste.
- **Windows, das Netzwerk**: Öffne **Einstellungen > Netzwerk und Internet**, dann **WLAN** oder **Ethernet** und dein Netzwerk. Wähle **Privates Netzwerk**. Bei **Öffentliches Netzwerk** lässt Windows niemanden herein.
- **Windows, die Firewall**: Hast du auf **Abbrechen** geklickt, als Windows gefragt hat, öffne **Windows-Sicherheit > Firewall- & Netzwerkschutz > Zugriff von App durch Firewall zulassen** und setze bei LibrePhotos ein Häkchen. Windows möchte vielleicht das Passwort eines Administrators des PCs.
- **Mac**: Öffne **Systemeinstellungen > Netzwerk > Firewall > Optionen** und erlaube **LibrePhotos Server**.
- <Since version="1.9.0" /> **Linux**: Hat dein Computer eine Firewall, [öffne darin den Port von LibrePhotos](../installation/linux.md#other-devices).
- **LibrePhotos sagt, dass andere Geräte sich nicht verbinden können**: Ein anderes Programm steht vielleicht im Weg. Starte den Computer neu und versuche es noch einmal. Dein Passwort ist bereits gespeichert.

Das ist für dein Heimnetzwerk gedacht. LibrePhotos antwortet über normales HTTP. Verwende es deshalb nicht in einem Café oder Hotel, und öffne den Port nicht für das Internet.

## Wie schließe ich es wieder für andere Geräte? {#only-this-computer}

Öffne **Handy und andere Geräte** auf dem Computer und klicke auf **Wieder nur dieser Computer**. Andere Geräte können LibrePhotos dann nicht mehr öffnen. Dein Passwort bleibt, und die Konten anderer Personen auch.

Tu das, bevor du den Computer in ein anderes Netzwerk mitnimmst, zum Beispiel in ein Hotel. Sonst ist LibrePhotos auch für die Geräte dort offen, und nur die Passwörter schützen deine Fotos.

## Ich habe mein Passwort vergessen {#forgotten-password}

Öffne auf dem Computer, auf dem LibrePhotos läuft, LibrePhotos. Klicke unter **Passwort vergessen?** auf **Einen neuen auf diesem Computer wählen**. Windows oder dein Mac fragt dann, ob du es bist:

- **Windows** fragt nach deiner PIN, deinem Gesicht oder deinem Fingerabdruck oder nach dem Passwort, das du für Windows nutzt.
- **Mac**: Nutze Touch ID oder tippe das Passwort deines Macs ein.
- <Since version="1.9.0" /> **Linux**: Dort kann LibrePhotos nicht fragen. Die Seite nennt stattdessen [den Befehl](../installation/linux.md#forgotten-password).

Danach öffnet sich ein neues Fenster. Tippe dort innerhalb einer Stunde ein neues Passwort ein. Alle anderen Geräte müssen sich danach neu anmelden.

Windows oder der Mac prüft das selbst. LibrePhotos erfährt nur Ja oder Nein. Die Ausnahme ist das Passwort von Windows: Dafür zeigt LibrePhotos das Fenster von Windows, gibt es an Windows weiter und vergisst es.

Wenn ein solches Fenster erscheint und du es nicht angefordert hast, klicke auf **Abbrechen**. Es sagt dir, dass LibrePhotos fragt, und warum. Ohne deine Bestätigung ändert sich nichts. Ein Fenster, auf das niemand antwortet, gilt nach fünf Minuten als abgebrochen. Ist es dann noch offen, schließe es, bevor du es noch einmal versuchst.

Hat dein Konto in Windows kein Passwort, gibt es nichts zu prüfen. LibrePhotos sagt dir das und ändert nichts. Nutze dann [den Befehl](./managing-users.md#change-admin-password), auch wenn du aus einem anderen Grund nicht bestätigen kannst, dass du es bist.

Das ist für die Person gedacht, die LibrePhotos eingerichtet hat. Diese Person kann für alle anderen in **Administration > Benutzer** ein neues Passwort festlegen. Auf einem Handy oder einem anderen Computer sagt die Anmeldeseite nur, wo man das tun muss.

Nennt die Anmeldeseite stattdessen einen Befehl, steht ein anderes Programm einem sicheren Fenster im Weg. Starte den Computer neu und versuche es noch einmal, oder nutze den Befehl.

Für Docker siehe [Wie ändere ich das Administratorpasswort?](./managing-users.md#change-admin-password).

## Für Administratoren: mit `--host` gestartet {#host}

`run --host 0.0.0.0` funktioniert weiterhin wie bisher und braucht keine Auswahl auf der Seite. Die Seite sagt dann, dass LibrePhotos mit einer eigenen Adresse gestartet wurde. Damit die Seite selbst entscheidet, starte LibrePhotos ohne `--host`. Anmelden ohne Passwort funktioniert mit `--host` nicht: Hast du noch kein Passwort, bittet dich die Anmeldeseite auf dem Computer, zuerst eins zu wählen.

Wie LibrePhotos andere fernhält, ist unter [Ohne Passwort](../development/contribution/backend/without-password.md) beschrieben.
