import React from "react";
import Link from "@docusaurus/Link";
import Since from "@site/src/components/Since";
import { chooserFor } from "@site/src/data/whichProgram";
import type { UseCase } from "@site/src/pages/use-cases/_shared/UseCasePage";

const USE_CASE: UseCase = {
  slug: "families",
  pageTitle: "LibrePhotos für Familien",
  description:
    "Wie LibrePhotos einen Haushalt unterstützt: ein Konto und eine Bibliothek für jede Person, Alben, Personen und ganze Bibliotheken teilen, Gesichter, Ereignisse und Erinnerungen, und was es noch nicht kann, etwa die Sicherung vom Handy.",
  title: "Die Fotos der Familie an einem Ort, auf einem Computer zu Hause.",
  lead: (
    <>
      Jeder bekommt ein eigenes Konto und eine eigene Bibliothek. Du entscheidest, was du mit wem teilst: ein Album, die
      Fotos einer Person oder alles. Gesichter, Orte, Ereignisse und Erinnerungen werden auf deinem eigenen Rechner
      ermittelt.
    </>
  ),
  hero: {
    kind: "app",
    id: "timeline",
    alt: "Zeitleiste einer Beispielbibliothek: die Reihe mit Erinnerungen, darunter die Fotos nach Tagen gruppiert, die neuesten zuerst, mit dem Ort jedes Tages",
  },
  problemsLead: (
    <>
      Worauf Familien stoßen und was LibrePhotos dagegen tut. Eins vorab: LibrePhotos hat noch keine eigene
      veröffentlichte Handy-App. Lies <a href="#not-yet">was es noch nicht kann</a>, bevor du dich entscheidest.
    </>
  ),
  problems: [
    {
      said: "Unsere Fotos sind auf vier Handys und zwei Laptops verteilt.",
      title: "Eine Bibliothek für jede Person, auf einem Server",
      body: (
        <p>
          Ein Admin legt für jede Person ein Konto an, jeweils mit einem eigenen Ordner, oder lässt LibrePhotos für jeden
          neuen Benutzer einen Ordner anlegen. Fotos kommen per Ziehen und Ablegen im Browser hinein oder über jedes
          Programm, das sie in diesen Ordner kopiert, und ein Scan nach Zeitplan nimmt sie auf.
        </p>
      ),
      links: [
        { label: "Mehrere Benutzer verwalten", to: "/docs/user-guide/managing-users" },
        { label: "Hochladen", to: "/docs/user-guide/upload" },
        { label: "Nach Zeitplan scannen", to: "/docs/user-guide/auto-scan#scan-on-a-schedule" },
      ],
    },
    {
      said: "Ich will die Fotos meines Partners von den Kindern in meiner Zeitleiste. Nicht seine Screenshots.",
      title: "Eine ganze Bibliothek teilen, oder eine Person",
      body: (
        <p>
          Teile deine Bibliothek mit deinem Partner, wähle, was er sieht, und er kann{" "}
          <strong>In meiner Zeitleiste anzeigen</strong> einschalten. Oder teile eine Person, etwa dein Kind: Die anderen
          sehen nur die Fotos, auf denen du dieses Gesicht benannt und für das Teilen freigegeben hast.
        </p>
      ),
      links: [
        { label: "Deine ganze Bibliothek teilen", to: "/docs/user-guide/sharing#sharing-your-whole-library" },
        { label: "Eine Person teilen", to: "/docs/user-guide/sharing#sharing-a-person" },
      ],
    },
    {
      said: "Wir haben beide auf dem Geburtstag fotografiert. Jetzt liegen die Fotos an zwei Orten.",
      title: "Alben, zu denen andere etwas hinzufügen können",
      body: (
        <p>
          Gib jemandem <strong>Kann Fotos hinzufügen</strong> bei einem Album, und er fügt Fotos aus seiner eigenen
          Bibliothek hinzu. Nichts wird kopiert, jedes Foto gehört weiter seinem Besitzer, und jeder im Album kann
          kommentieren und liken.
        </p>
      ),
      links: [
        {
          label: "Alben, zu denen andere etwas hinzufügen können",
          to: "/docs/user-guide/sharing#albums-others-can-add-to",
        },
        { label: "Kommentare und Likes", to: "/docs/user-guide/sharing#comments-and-likes" },
      ],
    },
    {
      said: "Oma will kein weiteres Konto. Sie will die Bilder.",
      title: "Links, Diashows und QR-Codes",
      body: (
        <p>
          Ein öffentlicher Link zu einem Album öffnet sich in jedem Browser, auf Wunsch mit Ablaufdatum, und ein
          Diashow-Link spielt es im Vollbild ab. <Since version="1.7.0" /> Jeder öffentliche Link bekommt außerdem einen
          QR-Code, den man vom Bildschirm scannen kann.
        </p>
      ),
      links: [
        { label: "Öffentliche Links", to: "/docs/user-guide/public-links#public-album-sharing-via-link" },
        { label: "Diashow-Link", to: "/docs/user-guide/public-links#slideshow-link" },
      ],
    },
    {
      said: "Wo ist das Foto von Opa am See? Das war vor Jahren.",
      title: "Personen und Orte finden",
      body: (
        <p>
          Gesichter werden für dich zu Personen gruppiert, die du benennst, und Fotos mit einer Position bekommen
          Ortsnamen. Suche nach dem Namen einer Person oder einer Stadt oder nach dem, was auf einem Foto zu sehen ist,
          etwa „Hund im Schnee“. Die Suche nach dem Inhalt funktioniert von Anfang an, ohne dass du etwas einschalten
          musst.
        </p>
      ),
      links: [
        { label: "Gesichtserkennung", to: "/docs/user-guide/face-recognition" },
        { label: "Suche", to: "/docs/user-guide/search" },
        { label: "Nach dem Bildinhalt suchen", to: "/docs/user-guide/search#semantic-search" },
      ],
    },
    {
      said: "Wir machen Tausende Fotos und sehen sie nie wieder an.",
      title: "Erinnerungen, Ereignisse und ein Jahresrückblick",
      body: (
        <p>
          Die Reihe mit Erinnerungen über der Zeitleiste zeigt, was du an diesem Tag in früheren Jahren aufgenommen
          hast. Ereignisse fassen einen Ausflug zu einem Album zusammen, das nach Zeit und Ort benannt ist. Um
          Weihnachten kann sich jeder im <strong>Jahresrückblick</strong> sein Jahr in Fotos ansehen.
        </p>
      ),
      links: [
        { label: "Erinnerungen", to: "/docs/user-guide/memories" },
        { label: "Ereignisse", to: "/docs/user-guide/albums#events" },
      ],
    },
    {
      said: "Bei uns liegt alles in Google Fotos.",
      title: "Einen Export von Google Takeout mitbringen",
      body: (
        <p>
          Lege den entpackten Export in deinen Ordner. Der Scan liest die JSON-Dateien, die Google hinzufügt. So kommen
          Datumsangaben, Orte und Beschreibungen mit, die nur Google Fotos kannte.
        </p>
      ),
      links: [{ label: "Einen Google-Takeout-Export importieren", to: "/docs/user-guide/google-takeout" }],
    },
    {
      said: "Manche Fotos gehen sonst niemanden etwas an.",
      title: "Privat, bis du teilst",
      body: (
        <p>
          Jedes Foto gehört einer Person, und andere sehen nur, was diese Person teilt. <strong>Ausgeblendet</strong>{" "}
          nimmt ein Foto aus jeder Ansicht, und <strong>Archiv</strong> nimmt es aus der Zeitleiste und aus den
          Erinnerungen.
        </p>
      ),
      links: [
        { label: "Ausgeblendet", to: "/docs/user-guide/viewing-photos#hidden" },
        { label: "Archiv", to: "/docs/user-guide/viewing-photos#archive" },
      ],
    },
  ],
  showcase: {
    eyebrow: "Auf dem Handy",
    title: "Die Web-App läuft im Browser des Handys",
    body: (
      <>
        <p>
          Bis die offizielle App veröffentlicht ist, kann jeder in der Familie LibrePhotos im Browser seines Handys oder
          Tablets öffnen. Die Ansicht passt sich dem Bildschirm an, mit den wichtigsten Seiten in einer Leiste unten.
        </p>
        <p>
          Für die Sicherung von einem Android-Handy kann die App UhuruPhotos eines anderen Entwicklers zu LibrePhotos
          hochladen. Sie ist in der offenen Beta bei Google Play.
        </p>
      </>
    ),
    shot: {
      kind: "app",
      id: "timeline",
      phone: true,
      alt: "Zeitleiste einer Beispielbibliothek: die Reihe mit Erinnerungen, darunter die Fotos nach Tagen gruppiert, die neuesten zuerst, mit dem Ort jedes Tages, auf einem Handy",
    },
    links: [{ label: "Handy-Apps", to: "/docs/user-guide/mobile" }],
  },
  dayLead: "Ein Samstag in einem Haushalt mit einem gemeinsamen Server.",
  day: [
    {
      when: "Morgen",
      title: "Die Fotos von gestern sind da",
      body: (
        <p>
          Die Fotos, die du gestern Abend vom Handy kopiert hast, sind in der Zeitleiste: Der stündliche Scan hat sie in
          deinem Ordner gefunden. Die Reihe mit Erinnerungen zeigt dasselbe Wochenende vor drei Jahren.
        </p>
      ),
    },
    {
      when: "Vor dem Mittagessen",
      title: "Die neuen Fotos für die Großeltern freigeben",
      body: (
        <p>
          Du bestätigst die Vorschläge für die Gesichter deiner Tochter. Auf ihrer Seite steht, dass drei neue Fotos
          darauf warten, mit den Großeltern geteilt zu werden. Bei einem nimmst du den Haken weg und gibst den Rest frei.
        </p>
      ),
    },
    {
      when: "Nachmittag",
      title: "Ein Album für den Geburtstag",
      body: (
        <p>
          Dein Partner fügt seine Fotos von der Feier zu dem Album hinzu, das du angelegt hast, und dein Bruder
          hinterlässt einen Kommentar zur Torte.
        </p>
      ),
    },
    {
      when: "Abend",
      title: "Diashow auf dem großen Bildschirm",
      body: (
        <p>
          Du öffnest das Album im Browser auf dem Wohnzimmerrechner und startest die Diashow. Oma bekommt den Link per
          Nachricht und schaut zu Hause zu.
        </p>
      ),
    },
  ],
  gapsLead: "Die Grenzen, die einer Familie am ehesten auffallen. Bitte lies sie, bevor du alle umziehen lässt.",
  gaps: [
    {
      title: "Keine eigene veröffentlichte Handy-App",
      body: (
        <>
          Die offizielle LibrePhotos-App für Android und iOS ist noch nicht veröffentlicht. Die automatische Sicherung
          vom Handy braucht UhuruPhotos (Android, von einem anderen Entwickler, Beta) oder ein Sync-Programm, das in
          deinen Ordner kopiert. Eine iPhone-App, die du heute installieren kannst, gibt es von LibrePhotos nicht.
        </>
      ),
    },
    {
      title: "Keine Bibliothek, die mehreren gehört",
      body: (
        <>
          Jedes Foto hat einen Besitzer. Eine geteilte Bibliothek, die mehrere Leute ändern, ist noch nicht möglich (
          <Link href="https://github.com/LibrePhotos/librephotos/issues/395">#395</Link>), und Personen, die jemand mit
          dir teilt, lassen sich nicht zu deiner eigenen Seite Personen hinzufügen (
          <Link href="https://github.com/LibrePhotos/librephotos/issues/632">#632</Link>). Die Namen, die du
          Gesichtern gegeben hast, kannst du teilen: Andere bekommen sie{" "}
          <Link to="/docs/user-guide/sharing#sharing-names">als Vorschläge für ihre eigenen Fotos</Link>.
        </>
      ),
    },
    {
      title: "Jemand muss den Server betreiben",
      body: "LibrePhotos läuft auf einem Computer bei dir zu Hause oder auf einem Server, den du mietest, und diese Person macht die Updates und die Backups.",
    },
    {
      title: "Kein Übertragen auf einen Fernseher",
      body: "Es gibt kein Chromecast, kein AirPlay und keine Fernseher-App. Eine Diashow läuft in einem Browser.",
    },
    {
      title: "Keine Speichergrenzen pro Person",
      body: "Jeder Benutzer kann die Festplatte füllen. Es gibt keine Kontingente.",
    },
    {
      title: "Keine Uploads von Gästen und keine Links mit Passwort",
      body: "Zum Hinzufügen von Fotos braucht man ein Konto, und öffentliche Links können kein Passwort verlangen.",
    },
  ],
  start: {
    lead: (
      <>
        <p>
          Installiere LibrePhotos auf einem Computer zu Hause: dem PC oder Mac der Familie, einem NAS oder einem kleinen
          Heimserver mit Docker. Mit einem NAS, das eingeschaltet bleibt, können alle jederzeit Fotos ansehen.
        </p>
        <p>Lege dann für jede Person ein Konto an und gib jeder einen Ordner.</p>
      </>
    ),
    actions: [
      { label: "LibrePhotos installieren", to: chooserFor("share"), filled: true },
      { label: "Mehrere Benutzer verwalten", to: "/docs/user-guide/managing-users" },
      { label: "In der Familie teilen", to: "/docs/user-guide/sharing#sharing-photos-in-a-family" },
    ],
    note: (
      <>
        Die <Link to="/docs/user-guide/sharing#sharing-photos-in-a-family">Anleitung zum Teilen in der Familie</Link>{" "}
        vergleicht fünf Wege, einen Haushalt einzurichten.
      </>
    ),
  },
  faq: [
    {
      q: "Können zwei von uns denselben Ordner scannen?",
      a: (
        <p>
          Nein. LibrePhotos lehnt ein Scan-Verzeichnis ab, das sich mit dem eines anderen Benutzers überschneidet. Nimm
          ein Familienkonto für einen gemeinsamen Ordner oder teile zwischen persönlichen Bibliotheken. Siehe{" "}
          <Link to="/docs/user-guide/faq#can-two-users-share-one-photo-folder">Fragen und Antworten</Link>.
        </p>
      ),
    },
    {
      q: "Läuft es auf einem iPhone?",
      a: (
        <p>
          Im Browser ja. LibrePhotos hat noch keine iPhone-App zum Installieren, und UhuruPhotos gibt es nur für Android.
          Fotos von einem iPhone können per Upload im Browser zu LibrePhotos kommen oder über ein Sync-Programm, das sie
          in deinen Ordner kopiert.
        </p>
      ),
    },
    {
      q: "Kann ich es auf dem Familien-PC mit Windows betreiben?",
      a: (
        <p>
          Ja. <Link to="/docs/installation/windows-standalone">LibrePhotos für Windows</Link> braucht kein Docker.{" "}
          <Since version="1.8.0" /> Die anderen öffnen die Fotos in ihrem Browser, auch auf dem Handy, zu Hause im selben
          WLAN: siehe <Link to="/docs/user-guide/other-devices">Handy und andere Geräte</Link>. Der PC muss eingeschaltet
          sein, solange sie schauen. Bis 1.7.0 brauchte es einen Befehl, um andere Geräte hineinzulassen.
        </p>
      ),
    },
    {
      q: "Sehen die Kinder meine privaten Fotos?",
      a: (
        <p>
          Nur, wenn du sie teilst. Jeder sieht seine eigene Bibliothek und das, was andere mit ihm geteilt haben. Melden
          sich dagegen alle mit einem gemeinsamen Konto an, sieht jeder alles.
        </p>
      ),
    },
    {
      q: "Was kostet es?",
      a: (
        <p>
          Nichts. LibrePhotos ist Open Source unter der MIT-Lizenz, ohne kostenpflichtige Version. Du bezahlst den Computer und die
          Festplatten, auf denen es läuft.
        </p>
      ),
    },
  ],
};

export default USE_CASE;
