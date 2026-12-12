---
title: "Single Sign-on (OIDC)"
description: "Leute sich mit Keycloak, Authentik, Authelia, Zitadel, Google oder einem anderen OpenID-Connect-Anbieter anmelden lassen"
sidebar_position: 2
---

LibrePhotos kann die Anmeldung an einen externen Identitätsanbieter abgeben, der
**OpenID Connect** spricht: Keycloak, Authentik, Authelia, Zitadel, Okta, Google, Entra
ID und so weiter. Ein Identitätsanbieter ist ein Dienst, der bestätigt, wer jemand ist.
Nachdem der Anbieter das bestätigt hat, stellt LibrePhotos
seine eigene normale Sitzung aus, sodass sich alles danach genau so verhält wie bei einer
Anmeldung mit Passwort.

Die Anmeldung mit Benutzername und Passwort funktioniert daneben weiter. Wenn du SSO einschaltest, nimmt das
niemandem die bisherige Art der Anmeldung weg.

## Was du vor dem Start brauchst {#what-you-need-before-starting}

- **Die öffentliche URL deines Servers**, festgelegt als Umgebungsvariable `FRONTEND_BASE_URL`
  (zum Beispiel `https://photos.example.com`). Diese ist nicht optional.
  Der Reverse-Proxy vor dem Backend schreibt den `Host`-Header um, sodass
  LibrePhotos seine eigene öffentliche Adresse aus einer eingehenden
  Anfrage wirklich nicht herausfinden kann: Man muss sie ihm sagen. Ohne sie meldet der Anmelde-Button, dass SSO
  nicht vollständig eingerichtet ist.
- **Ein eingerichteter E-Mail-Anbieter** in den Seiteneinstellungen, *wenn* du willst, dass LibrePhotos
  bei der ersten Anmeldung Konten anlegt. Siehe die Seite zu den E-Mail-Einstellungen. Ohne
  eingerichtete E-Mail legt LibrePhotos über SSO keine Konten an, weil es keine
  Möglichkeit hat, auf die Aussage des Anbieters zu reagieren, dass eine Adresse bestätigt ist.

## LibrePhotos bei deinem Identitätsanbieter registrieren {#registering-librephotos-with-your-identity-provider}

Lege bei deinem Anbieter einen **vertraulichen Client** an (einen mit einem Client-Secret) und
gib ihm diese Weiterleitungs-URI (englisch *redirect URI*):

```
https://your-librephotos-url/api/accounts/oidc/<provider_id>/login/callback/
```

`<provider_id>` ist ein kurzer Name, den du im nächsten Schritt wählst: `keycloak`,
`authentik`, `google`, was du magst. Er muss genau übereinstimmen.

Notiere dir die Client-ID, das Client-Secret und die **Aussteller-URL** (englisch *issuer URL*) des Anbieters (die,
deren Dokument `/.well-known/openid-configuration` ihn beschreibt).

## LibrePhotos den Anbieter mitteilen {#telling-librephotos-about-the-provider}

Füge in der Django-Administration (`/api/django-admin/`) unter **Social applications** (Soziale Anwendungen) eine hinzu:

| Feld | Wert |
| --- | --- |
| Provider (Anbieter) | **OpenID Connect** |
| Provider ID (Anbieter-ID) | die `<provider_id>`, die du in der Weiterleitungs-URI verwendet hast |
| Name | was der Anmelde-Button sagen soll, wenn du mehr als einen Anbieter hinzufügst |
| Client id (Client-ID) | von deinem Anbieter |
| Secret key (Geheimer Schlüssel) | von deinem Anbieter |
| Settings (Einstellungen) | `{"server_url": "https://your-idp/realms/example"}` (die Aussteller-URL) |
| Sites (Seiten) | wähle deine Seite |

Öffne dann in der App **Administration > Seiteneinstellungen** und suche die Gruppe **Single
Sign-on**. Jede Änderung wird sofort gespeichert. <Since version="1.5.0" /> Bis 1.4.0
gab es diese Schalter nur auf der Constance-Seite der Django-Administration, unter den
Namen in Klammern.

- **Single-Sign-on-Button anzeigen** (`OIDC_ENABLED`): der Ein-Aus-Schalter. Solange
  er aus ist, ist der Anmelde-Button verborgen *und* die SSO-Endpunkte sind inaktiv, sodass
  das Ausschalten wirklich die SSO-Anmeldungen stoppt.
- **Button-Beschriftung** (`OIDC_BUTTON_LABEL`): der Text auf dem Anmelde-Button, z. B.
  „Mit Keycloak anmelden“, höchstens 64 Zeichen. Bei mehr als einem Anbieter
  zeigt jeder Button stattdessen den Namen seines Anbieters.
- **Registrierung über Single Sign-on erlauben** (`OIDC_ALLOW_SIGNUP`): ob eine
  erste SSO-Anmeldung ein neues LibrePhotos-Konto anlegen darf. Standardmäßig aus. Außerdem muss
  E-Mail eingerichtet sein.

Der Anbieter selbst wird nur in der Django-Administration hinzugefügt und geändert, wie oben. Die
Gruppe listet die Anbieter auf, die sie findet, und warnt unter den Schaltern, wenn SSO noch nicht
funktionieren kann: kein Anbieter mit dieser Seite verknüpft, keine öffentliche URL
(`FRONTEND_BASE_URL`) oder, bei der Registrierung, keine eingerichtete E-Mail.

## Wie Konten zugeordnet werden {#how-accounts-are-matched-up}

Bei einer ersten SSO-Anmeldung sucht LibrePhotos ein bestehendes Konto, dessen E-Mail-Adresse
mit der übereinstimmt, die der Anbieter meldet:

- **Ein einziges passendes Konto, und der Anbieter sagt, dass die Adresse bestätigt ist** →
  die beiden werden verknüpft, und von da an erkennt die stabile Benutzer-ID des Anbieters
  diese Person, solange der Adresse des Kontos vertraut wird (siehe unten).
- **Der Adresse des passenden Kontos wird nicht vertraut** → abgelehnt, und für die Adresse wird kein neues
  Konto angelegt. <Since version="1.8.0" /> Bis 1.7.0 wurde jedes
  Konto mit der Adresse verknüpft. Wer die Adresse einer anderen Person in sein eigenes Profil eingetragen hatte, bekam bei seiner ersten
  Anmeldung die SSO-Identität dieser Person.
- **Der Anbieter hat die Adresse nicht bestätigt** → abgelehnt. Sonst könnte jeder, der deine E-Mail-Adresse
  beim Anbieter registrieren kann, dein Konto für sich beanspruchen.
- **Zwei oder mehr Konten teilen die Adresse** → abgelehnt, egal ob die Registrierung
  über SSO an ist, weil es keine einzige richtige Antwort gibt. LibrePhotos legt auch kein
  weiteres Konto mit derselben Adresse an.
- **Das passende Konto ist deaktiviert** → abgelehnt, auch wenn es vorher
  verknüpft war, und für seine Adresse wird kein neues Konto angelegt. Schalte das Konto wieder ein,
  damit es sich anmelden kann. <Since version="1.7.0" /> Bis 1.6.0 wurde ein deaktiviertes Konto
  verknüpft und war angemeldet, sobald es wieder eingeschaltet wurde.
- **Der Anbieter sendet keine Adresse** → abgelehnt, denn es gibt nichts zum Abgleichen
  und keine bestätigte Adresse, mit der man ein Konto anlegen könnte.
- **Kein passendes Konto** → ein neues wird nur angelegt, wenn `OIDC_ALLOW_SIGNUP` an ist
  *und* E-Mail eingerichtet ist. Sonst lege das Konto zuerst an (oder setze seine E-Mail-Adresse
  passend) und lass den Benutzer sich noch einmal anmelden.

Konten, die über SSO angelegt werden, sind nie Administratoren. Gib dieses Recht
danach in der Administration, wenn du es willst.

<Since version="1.8.0" /> Ein Konto, das über SSO angelegt wurde, hat kein LibrePhotos-Passwort. Um in **Profil** eins festzulegen oder dort seine E-Mail-Adresse zu ändern,
muss sich der Benutzer in den letzten 10 Minuten angemeldet haben. Sonst bittet LibrePhotos
ihn, sich zuerst erneut anzumelden. Konten mit einem Passwort bestätigen so eine Änderung stattdessen mit
ihrem aktuellen Passwort.

<Since version="1.8.0" /> Die erneute Anmeldung läuft auf die übliche Weise über den Identitätsanbieter.
LibrePhotos schickt den Browser direkt zum Anbieter
(`SOCIALACCOUNT_LOGIN_ON_GET`) und bittet ihn nicht, seine Anmeldeseite noch einmal zu zeigen
(kein `prompt=login`). Solange der Anbieter in diesem Browser noch eine Sitzung hat,
meldet er den Benutzer also wieder an, ohne etwas zu fragen. Die 10-Minuten-Regel
schützt deshalb vor einem LibrePhotos-Token, das kopiert wurde und woanders benutzt wird, nicht aber vor jemandem, der sich an einen Browser setzt, der beim Anbieter noch angemeldet
ist. Um auch diese Lücke zu schließen, lass den Anbieter wieder nach dem
Passwort fragen oder halte seine Sitzungen kurz.

### Welchen Adressen vertraut wird {#which-addresses-are-trusted}

<Since version="1.8.0" />

Der E-Mail-Adresse eines Kontos wird für SSO vertraut, wenn:

- ein Admin sie festgelegt hat: im Benutzer-Editor (**Administration > Benutzer**), beim Anlegen
  des Kontos (auch für Staff-Konten, also Mitarbeiter) oder in der Django-Administration;
- es die eigene Adresse des ersten Admins ist, angegeben bei der Ersteinrichtung bis 1.7.0 oder mit
  `adminEmail` in Docker;
- das Konto durch eine SSO-Anmeldung angelegt wurde oder eine frühere SSO-Anmeldung desselben
  Kontos diese Adresse als bestätigt gemeldet hat.

Einer Adresse, die ein Benutzer in sein eigenes **Profil** eingibt, wird nicht vertraut, bis eines
davon geschieht, und jede Änderung der Adresse im Profil, auch nur der Groß- und Kleinschreibung,
nimmt das Vertrauen weg. Auch den Adressen aus Registrierungen (außer der des ersten Admins) wird nicht vertraut.
Die Ersteinrichtung fragt nicht mehr nach einer Adresse: Um den ersten Admin
mit SSO zu verbinden, lege die Adresse in der Django-Administration fest. Um für eine Adresse zu bürgen, die ein Benutzer eingegeben hat, ändert ein Admin sie im Benutzer-Editor:
Speichert ein Admin das Fenster mit der unveränderten Adresse, die der Benutzer eingegeben hat,
wird ihr dadurch nicht vertraut. Lösche sie also, speichere, gib sie wieder ein und speichere.

Adressen stimmen überein, wenn sie bis auf die Groß- und Kleinschreibung der Buchstaben A bis Z gleich sind.
Andere Buchstaben müssen gleich sein: `straße@` und `strasse@` sind verschiedene
Adressen, und ein `ı` ohne Punkt und ein `i` sind es auch.

Das Update auf 1.8.0 entscheidet, ob den Adressen, die Konten schon haben, vertraut wird,
je nach **Benutzerregistrierung erlauben** (Administration > Seiteneinstellungen) im
Moment des Updates:

- **Aus** (der Standard): Jeder bestehenden Adresse wird vertraut. Nur Admins konnten
  Konten anlegen, die Adressen sind also die, die sie angegeben haben, oder die, die die Benutzer
  in ihr eigenes Profil eingetragen haben, wie in einer Familieninstallation. Für SSO ändert sich nichts.
- **An**: Jeder hätte sich registrieren und eine beliebige Adresse eingeben können, deshalb
  vertraut LibrePhotos nur den Adressen von Admins (Staff und Superuser) und denen, die ein
  Identitätsanbieter für dieses Konto schon als bestätigt gemeldet hat. Jeder anderen
  bestehenden Adresse wird nicht vertraut, auch nicht bei Konten, die ein Admin angelegt hat, und ihre
  erste SSO-Anmeldung wird abgelehnt, bis ihr vertraut wird: Ein Admin legt sie im
  Benutzer-Editor noch einmal fest, wie oben beschrieben, oder, bei einem Konto, das schon mit einem
  Anbieter verknüpft ist, meldet eine SSO-Anmeldung die Adresse als bestätigt.

Konten, die schon mit einem Anbieter verknüpft sind, melden sich in beiden Fällen weiter an.

## LDAP-Konten verwenden {#using-ldap-accounts}

LibrePhotos verbindet sich nicht selbst mit einem LDAP-Verzeichnis. Richte stattdessen
deinen Identitätsanbieter auf das Verzeichnis und LibrePhotos auf den Anbieter aus: Die Leute
melden sich dann mit ihrem Benutzernamen und Passwort aus dem Verzeichnis beim Anbieter an, und
LibrePhotos bekommt das Ergebnis über OpenID Connect. Jeder gängige selbst gehostete
Anbieter kann das.

- **Authelia**: Richte das
  [LDAP-Authentifizierungs-Backend](https://www.authelia.com/configuration/first-factor/ldap/) ein
  (es funktioniert mit LLDAP, OpenLDAP und Active Directory) und füge dann LibrePhotos als
  [OpenID-Connect-Client](https://www.authelia.com/integration/openid-connect/introduction/) hinzu.
- **Authentik**: Füge eine
  [LDAP-Quelle](https://docs.goauthentik.io/users-sources/sources/protocols/ldap/) hinzu,
  die dein Verzeichnis synchronisiert, und dann einen
  [OAuth2/OpenID-Provider](https://docs.goauthentik.io/add-secure-apps/providers/oauth2/)
  mit einer Anwendung für LibrePhotos.
- **Keycloak**: Füge in deinem Realm
  [User Federation mit einem LDAP-Provider](https://www.keycloak.org/docs/latest/server_admin/index.html#_ldap) hinzu,
  dann einen vertraulichen
  [OpenID-Connect-Client](https://www.keycloak.org/docs/latest/server_admin/index.html#_oidc_clients).
  Schalte **Trust Email** (E-Mail vertrauen) beim LDAP-Provider ein, sonst meldet Keycloak die Adressen aus dem Verzeichnis
  als unbestätigt, und LibrePhotos lehnt sie ab.

Was das für Konten heißt: LibrePhotos ordnet Leute nach der E-Mail-Adresse zu, die
das Verzeichnis hat, und nur, wenn der Anbieter sagt, dass sie bestätigt ist (siehe
[Wie Konten zugeordnet werden](#how-accounts-are-matched-up)). Gib entweder jedem
LibrePhotos-Konto dieselbe E-Mail-Adresse wie im Verzeichnis oder schalte die Registrierung über
SSO ein, damit eine erste Anmeldung das Konto anlegt.

## Handy-App {#mobile-app}

<Since version="1.9.0" /> Die [Handy-App](../mobile/librephotos-mobile.md#first-login) zeigt dieselben
Schaltflächen auf ihrem Anmeldebildschirm. Sie öffnet den Anbieter in einem Browser in der App. Nach der
Anmeldung schickt der Server der App einen einmaligen Code, den die App gegen ihre Sitzung eintauscht. Bis
1.7.0 meldete sich die App nur mit Benutzername und Passwort an.

Der Code geht nur an eine App-Adresse, die in `MOBILE_SSO_REDIRECTS` steht (siehe
[Umgebungsvariablen](../../installation/environment-variables.md#mobile-sso-redirects)). Der Standard,
`librephotos://`, deckt einen Build der App ab. In Expo Go nennt die Adresse der App den Computer, der sie
ausliefert, zum Beispiel `exp://192.168.1.20:8081/--/login`. Die App zeigt sie, wenn eine Anmeldung nicht
fertig wurde. Trage sie ohne den Pfad ein:

```
MOBILE_SSO_REDIRECTS=librephotos://,exp://192.168.1.20:8081
```

Der Code gilt einmal, zwei Minuten lang, und nur zusammen mit einem Geheimnis, das in der App bleibt, die
die Anmeldung begonnen hat. Eine Kopie des Codes nützt also niemand anderem. Jeder Adresse auf der Liste
werden Anmeldungen anvertraut: Trage nur Adressen von Computern ein, die du betreibst. Jede App auf einem
Handy kann das Schema `librephotos://` beanspruchen, eine eigens dafür gebaute App auf dem Handy eines
Benutzers könnte also eine Sitzung dieses Benutzers bekommen. Lass die Variable leer, um Single Sign-on in
der App auszuschalten.

Ein Benutzer, der sich bisher nur über den Anbieter angemeldet hat, hat kein LibrePhotos-Passwort. Er kann
eins mit **Passwort vergessen?** auf der Anmeldeseite festlegen (dafür muss E-Mail eingerichtet sein).

## Desktop-App {#desktop-app}

<Since version="1.9.0" /> Die [Desktop-App](../desktop/server.md#signing-in) zeigt dieselben
Schaltflächen, sobald sie deinen Server gefunden hat. Sie öffnet den Anbieter in deinem gewohnten Browser,
nie in einem eigenen Fenster. Nach der Anmeldung schickt der Server den einmaligen Code an eine Adresse auf
dem Computer selbst, `http://127.0.0.1:<port>/sso`, an der die App wartet, bis die Anmeldung endet. Die App
tauscht den Code gegen ihre Sitzung ein wie die Handy-App.

Diese Adresse, `http://127.0.0.1:<port>/sso` und keine andere, ist ohne Eintrag in
`MOBILE_SSO_REDIRECTS` erlaubt: Sie erreicht nur ein Programm auf dem Computer, auf dem der Browser läuft,
und der Code gilt nur zusammen mit dem Geheimnis, das in der App bleibt, die die Anmeldung begonnen hat.
`DESKTOP_SSO_LOOPBACK=false` schaltet Single Sign-on in der Desktop-App aus; ein leeres
`MOBILE_SSO_REDIRECTS` schaltet es nur in der Handy-App aus. Siehe
[Umgebungsvariablen](../../installation/environment-variables.md).

## Wenn etwas schiefgeht {#when-something-goes-wrong}

Ein fehlgeschlagener Versuch führt mit einer Erklärung zur Anmeldeseite zurück. Die üblichen Ursachen:

| Meldung | Was zu ändern ist |
| --- | --- |
| Dieses Konto ist LibrePhotos nicht bekannt. Bitte einen Administrator, es zu erstellen oder Registrierungen über SSO zu erlauben. | Lege das Konto an oder schalte `OIDC_ALLOW_SIGNUP` ein |
| Dein Identitätsanbieter hat diese E-Mail-Adresse nicht bestätigt, daher kann sie nicht zur Anmeldung verwendet werden. | Bestätige die Adresse bei deinem Identitätsanbieter |
| Mehr als ein LibrePhotos-Konto verwendet diese E-Mail-Adresse. Bitte einen Administrator, das zu beheben. | Gib jedem LibrePhotos-Konto seine eigene E-Mail-Adresse (oder lösche sie bei denen, die sich nicht über SSO anmelden sollen) |
| Das LibrePhotos-Konto mit dieser E-Mail-Adresse wurde für Single Sign-On nicht bestätigt. Bitte einen Administrator, die Adresse im Benutzer-Editor festzulegen. | Lege die Adresse als Admin im Benutzer-Editor fest (siehe [Welchen Adressen vertraut wird](#which-addresses-are-trusted)) |
| Die Anmeldung wurde bei deinem Identitätsanbieter abgebrochen. | Nichts zu beheben: Der Benutzer hat auf Abbrechen gedrückt oder den Zugriff abgelehnt. Versuche es erneut |
| Dein Identitätsanbieter konnte die Anmeldung nicht abschließen. Details findest du in den Serverprotokollen. | Suche im Serverprotokoll die Zeile, die mit `SSO login via` beginnt. Sie nennt den Grund (zum Beispiel eine abgelaufene Anmeldung oder dass der Anbieter das Client-Secret ablehnt) |
| Dieses LibrePhotos-Konto ist ausgeschaltet. Bitte einen Administrator, es wieder einzuschalten. | Das passende Konto ist deaktiviert: Schalte es wieder ein |
| Single Sign-On ist nicht vollständig eingerichtet: Der Administrator muss die öffentliche URL dieses Servers festlegen (FRONTEND_BASE_URL). | Lege `FRONTEND_BASE_URL` fest |
| Anbieterseitig „invalid redirect URI“ (ungültige Weiterleitungs-URI) | Die Weiterleitungs-URI bei deinem Anbieter muss genau der Callback-URL oben entsprechen, auch mit dem Schrägstrich am Ende |

<Since version="1.8.0" /> Wenn LibrePhotos den Identitätsanbieter gar nicht
erreicht (er ist ausgefallen, oder seine Adresse lässt sich vom LibrePhotos-Server
aus nicht auflösen), sagt die Anmeldeseite „LibrePhotos could not reach your
identity provider. Try again later, or sign in with your password.“ (LibrePhotos
konnte deinen Identitätsanbieter nicht erreichen. Versuche es später erneut oder
melde dich mit deinem Passwort an.) Das Serverprotokoll zeigt eine Warnung, die mit
`SSO provider` beginnt. Prüfe, ob der Server die Adresse des Anbieters erreicht.
Bis 1.7.0 zeigte der Browser stattdessen einen Serverfehler.
Antwortet der Anbieter auf seine Discovery-Adresse dagegen mit einem Fehler,
zum Beispiel mit 404 wegen eines falschen Realms in der Server-URL, zeigt die
Anmeldeseite den allgemeinen Anbieterfehler, und das Serverprotokoll hat eine
Warnung mit der Antwort. Prüfe die Server-URL.
