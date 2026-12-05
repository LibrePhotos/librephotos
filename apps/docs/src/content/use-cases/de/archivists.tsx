import React from "react";
import Link from "@docusaurus/Link";
import { chooserFor } from "@site/src/data/whichProgram";
import type { UseCase } from "@site/src/pages/use-cases/_shared/UseCasePage";

const USE_CASE: UseCase = {
  slug: "archivists",
  pageTitle: "LibrePhotos für Archive und Familienforschung",
  description:
    "Wie LibrePhotos Familienarchive, Sammlungen zur Ortsgeschichte und Vereinsarchive unterstützt: Dateien, die dort bleiben, wo sie liegen, Datum, Bildbeschreibung, Rechte und Gesichter in Standard-XMP, Texterkennung und was es noch nicht kann.",
  title: "Ein Archiv, das in deinen Ordnern und in offenen Formaten bleibt.",
  lead: (
    <>
      Für ein Familienarchiv, eine Sammlung zur Ortsgeschichte oder die Fotos eines Vereins. LibrePhotos erfasst die
      Ordner, die du schon führst, macht sie nach Personen, Orten, Datumsangaben und dem Text darauf durchsuchbar und kann, was
      du über jedes Foto herausfindest, in Standard-XMP neben die Datei schreiben.
    </>
  ),
  hero: {
    kind: "app",
    id: "albums",
    alt: "Die Seite Alben: deine eigenen Alben, die Personen und Sammlungen von Dingen, Tags, Orten, Ereignissen und Ordnern",
  },
  problemsLead: (
    <>
      Die Fragen, die Sammlungen aufwerfen, und wie LibrePhotos jede beantwortet. Jede Antwort verweist auf die Seite
      der Anleitung, die sie ausführlich erklärt.
    </>
  ),
  problems: [
    {
      said: "Die Ordnerstruktur ist das Archiv. Kein Programm darf sie umbauen.",
      title: "Erfasst, wo es liegt, und Ordner für Ordner anzusehen",
      body: (
        <p>
          Ein Scan liest deine Ordner und verschiebt, benennt oder überschreibt nie eine Datei. Die Ansicht{" "}
          <strong>Ordner</strong> zeigt die Fotos in deinem eigenen Verzeichnisbaum. Dateien werden nur verschoben,
          wenn du <strong>In Ordner verschieben…</strong> wählst oder sie selbst nach ihrem Datum umbenennst. Ein Ordner
          auf einer nicht angeschlossenen Festplatte wird übersprungen, nicht geleert.
        </p>
      ),
      links: [
        { label: "Ansicht „Ordner“", to: "/docs/user-guide/viewing-photos#folders" },
        { label: "Bibliotheksordner", to: "/docs/user-guide/library#library-folders" },
        { label: "Fehlende Fotos", to: "/docs/user-guide/missing-photos" },
      ],
    },
    {
      said: "Die Hälfte der Scans hat kein Datum, und der Rest hat das Datum des Scanners.",
      title: "Fotos ohne Datum finden und mit einem Mal datieren",
      body: (
        <p>
          <strong>Ohne Zeitstempel</strong> listet jedes Foto auf, das kein Datum hat. Wähle einen Karton voll Scans aus,
          und <strong>Datum und Uhrzeit ändern…</strong> setzt für alle dasselbe Datum oder verschiebt eine Gruppe um
          denselben Betrag. Datumsregeln bestimmen, aus welchem Metadaten-Tag oder welchem Teil des Dateinamens ein Datum
          genommen wird.
        </p>
      ),
      links: [
        { label: "Ohne Zeitstempel", to: "/docs/user-guide/viewing-photos#without-timestamp" },
        {
          label: "Datum vieler Fotos ändern",
          to: "/docs/user-guide/viewing-photos#changing-the-date-of-many-photos",
        },
        { label: "Datumsregeln", to: "/docs/user-guide/settings/date-rules" },
      ],
    },
    {
      said: "Nur meine Großmutter wusste, wer all diese Leute sind.",
      title: "Gesichter gruppiert, einmal benannt, in der Datei behalten",
      body: (
        <p>
          Gesichter werden erkannt und nach Ähnlichkeit gruppiert. Du benennst eine Person einmal und bestätigst oder
          lehnst die Vorschläge ab, und du kannst einen Rahmen um ein Gesicht ziehen, das der Scan übersehen hat. Namen,
          die digiKam oder ein anderes Programm als Gesichtsbereiche geschrieben hat, werden gelesen. Mit{" "}
          <strong>Namen von Personen in deine Fotodateien schreiben</strong> werden deine Namen als Standard-MWG-Gesichtsbereiche
          zurückgeschrieben.
        </p>
      ),
      links: [
        { label: "Gesichtserkennung", to: "/docs/user-guide/face-recognition" },
        {
          label: "Ein Gesicht hinzufügen, das der Scan übersehen hat",
          to: "/docs/user-guide/face-recognition#add-a-face-the-scan-missed",
        },
        {
          label: "Gesichtsmarkierungen in deine Dateien schreiben",
          to: "/docs/user-guide/face-recognition#writing-face-tags-to-your-files",
        },
      ],
    },
    {
      said: "Postkarten, Briefe und Zeitungsausschnitte: Ich muss die Wörter darauf durchsuchen können.",
      title: "Texterkennung, wenn du sie einschaltest",
      body: (
        <p>
          Die Texterkennung (OCR) liest den Text, den sie auf deinen Fotos findet, mit einem Modell, das auf deinem
          Server läuft. Der Text wird durchsuchbar und lässt sich in der Fotoansicht auswählen und kopieren, und er hilft,
          Dokumente von Fotos zu unterscheiden. Bei einer neuen Installation ist sie aus: Ein Administrator wählt zuerst
          ein Modell, und nur der Besitzer eines Fotos sieht dessen Text.
        </p>
      ),
      links: [
        { label: "Einschalten", to: "/docs/user-guide/text-recognition#enabling" },
        { label: "Nach Text suchen", to: "/docs/user-guide/text-recognition#searching-for-text" },
      ],
    },
    {
      said: "Die Beschreibungen müssen mit den Dateien wandern.",
      title: "Bildbeschreibungen in der Datei und Vorschläge als Ausgangspunkt",
      body: (
        <p>
          Eine Bildbeschreibung, die du tippst, wird beim Foto gespeichert und, wenn das Zurückschreiben an ist, in die
          Beschreibungsfelder der Datei geschrieben. Ein Modell für Bildbeschreibungen auf deinem Server kann eine
          Beschreibung vorschlagen, die die erkannten Personen und den Ort nennt. Die erzeugte Beschreibung bleibt von
          deiner getrennt: Die Suche findet sie, aber sie wird erst zu deiner Bildbeschreibung, wenn du sie anklickst,
          und sie wird nie in die Datei geschrieben.
        </p>
      ),
      links: [
        { label: "Bildbeschreibungen", to: "/docs/user-guide/image-captioning" },
        { label: "Was LibrePhotos schreibt", to: "/docs/user-guide/exif-data#what-librephotos-writes" },
      ],
    },
    {
      said: "Wir wissen, wo die meisten davon aufgenommen wurden. 1962 gab es noch kein GPS.",
      title: "Orte von Hand festlegen",
      body: (
        <p>
          Wähle einen Ort auf der Karte oder füge Koordinaten ein, für ein Foto oder eine ganze Auswahl. Ortsnamen werden
          standardmäßig auf deinem eigenen Server nachgeschlagen, und ein Foto mit einer Position erscheint auf der Karte
          und unter Orte.
        </p>
      ),
      links: [
        { label: "Einen Standort von Hand festlegen", to: "/docs/user-guide/places#setting-a-location-manually" },
        { label: "Orte", to: "/docs/user-guide/places" },
      ],
    },
    {
      said: "Wir müssen sagen, wer die Rechte an jedem Bild hat.",
      title: "Urheber, Copyright und Lizenz",
      body: (
        <p>
          Jedes Foto hat einen Urheber, einen Copyright-Vermerk und eine Lizenz aus einer festen Liste, zu der die
          Creative-Commons-Lizenzen, CC0 und die Public Domain Mark gehören. Lege sie für ein Foto oder für viele fest,
          lies sie aus den Dateien und schreibe sie mit den anderen Änderungen zurück in XMP.
        </p>
      ),
      links: [{ label: "Copyright und Lizenzen", to: "/docs/user-guide/rights" }],
    },
    {
      said: "Verwandte und Forscher sollen die Sammlung sehen, nicht ändern.",
      title: "Teilen zum Ansehen, nicht zum Bearbeiten",
      body: (
        <p>
          Teile ein Album mit anderen Benutzern, die es nur ansehen können, teile deine ganze Bibliothek nur zum Lesen
          oder schicke einen öffentlichen Link mit Ablaufdatum. Was Besucher von jedem Foto sehen, etwa Datumsangaben, Orte und
          Namen, richtet sich nach deinen Einstellungen für das öffentliche Teilen.
        </p>
      ),
      links: [
        { label: "Teilen", to: "/docs/user-guide/sharing" },
        { label: "Deine ganze Bibliothek teilen", to: "/docs/user-guide/sharing#sharing-your-whole-library" },
      ],
    },
    {
      said: "Wenn dieses Programm eines Tages verschwindet, darf die Arbeit nicht mit verschwinden.",
      title: "Das Wissen bleibt in Standarddateien",
      body: (
        <p>
          Ist das Zurückschreiben an, stehen Datumsangaben, Bildbeschreibungen, Orte, Tags, Rechte und benannte Gesichter in XMP,
          das digiKam und andere Programme lesen. Ein ZIP-Download enthält die Sidecar-Dateien mit ihren Dateien.
          LibrePhotos steht unter der MIT-Lizenz und läuft auf Hardware, die du selbst kontrollierst.
        </p>
      ),
      links: [
        { label: "Sidecar-Dateien in einem Download", to: "/docs/user-guide/exif-data#sidecars-in-a-download" },
        { label: "Das Zurückschreiben rückgängig machen", to: "/docs/user-guide/exif-data#undoing-write-back" },
      ],
    },
  ],
  dayLead: "Ein Arbeitstag mit einem Karton voll Familienabzügen, vom Scanner bis zum Posteingang eines Cousins.",
  day: [
    {
      when: "Morgen",
      title: "Den Karton scannen",
      body: (
        <p>
          Du scannst einen Karton voll Abzüge in einen Ordner, der nach ihm benannt ist. Der nächste Scan deiner
          Bibliothek nimmt sie auf, ohne den Ordner anzufassen.
        </p>
      ),
    },
    {
      when: "Datumsangaben",
      title: "Dem Karton sein Jahrzehnt geben",
      body: (
        <p>
          Unter <strong>Ohne Zeitstempel</strong> wählst du die neuen Scans aus und gibst ihnen mit{" "}
          <strong>Festlegen</strong> das Datum, das auf der Rückseite der Albumseite steht.
        </p>
      ),
    },
    {
      when: "Personen",
      title: "Die Gesichter benennen",
      body: (
        <p>
          Auf der Seite Gesichter liegen die neuen Gesichter neben den Personen, die du letzte Woche benannt hast.
          Du bestätigst die Treffer und benennst das eine neue Gesicht, das deine Tante erkannt hat.
        </p>
      ),
    },
    {
      when: "Text",
      title: "Die Postkarte finden",
      body: (
        <p>
          Ist die Texterkennung an, findet eine Suche nach dem Namen einer Straße die Postkarte, auf deren Vorderseite
          er gedruckt ist.
        </p>
      ),
    },
    {
      when: "Nachmittag",
      title: "Es einmal aufschreiben",
      body: (
        <p>
          Du tippst eine Bildbeschreibung, legst den Ort und die Lizenz fest. Ist <strong>In Sidecar-Datei speichern</strong>{" "}
          an, wird jede Änderung auch in die XMP-Sidecar-Datei neben dem Scan geschrieben.
        </p>
      ),
    },
    {
      when: "Abend",
      title: "Der Familie zeigen",
      body: (
        <p>
          Du legst die besten Scans in ein Album und teilst es mit dem Konto deines Cousins. Er kann es ansehen, aber
          nichts ändern.
        </p>
      ),
    },
  ],
  gapsLead: "Dinge, die eine Sammlung brauchen kann und die LibrePhotos heute nicht bietet.",
  gaps: [
    {
      title: "Keine ungefähren Datumsangaben",
      body: "Ein Datum ist ein Tag mit einer Uhrzeit. Es gibt kein Feld für „um 1950“ oder für ein Jahr allein: Wähle ein Ersatzdatum und sage es in der Bildbeschreibung.",
    },
    {
      title: "Ein Besitzer pro Foto",
      body: (
        <>
          Mehrere Ehrenamtliche können nicht jeweils von ihrem eigenen Konto aus dieselbe Sammlung besitzen und
          bearbeiten (<Link href="https://github.com/LibrePhotos/librephotos/issues/395">#395</Link>). Nimm ein
          gemeinsames Archivkonto, wie bei{" "}
          <Link to="/docs/user-guide/sharing#setup-1-a-family-account">einem Familienkonto</Link>.
        </>
      ),
    },
    {
      title: "Flache Schlagwörter",
      body: "Schlagwort-Hierarchien behalten nur ihre letzte Ebene, und es gibt kein kontrolliertes Vokabular und keinen Thesaurus.",
    },
    {
      title: "Titel werden gelesen, nicht geschrieben",
      body: "Der Titel eines Fotos wird aus der Datei gelesen, aber nicht zurückgeschrieben, und es gibt keine eigenen Metadatenfelder.",
    },
    {
      title: "Erkannter Text wird als Klartext gespeichert",
      body: "Der Text aus der OCR liegt unverschlüsselt in der Datenbank, auch der Text von Briefen und Ausweisen. Überlege dir das, bevor du sie einschaltest.",
    },
    {
      title: "Keine Anmeldung mit zwei Faktoren",
      body: "Konten melden sich mit einem Passwort oder über deinen eigenen Single-Sign-on-Anbieter an. LibrePhotos hat keinen eigenen zweiten Faktor.",
    },
  ],
  start: {
    lead: (
      <>
        <p>
          Installiere LibrePhotos auf einem Rechner, der die Archivordner erreichen kann, zeige ihm diese Ordner und
          starte den ersten Scan. Er liest nur.
        </p>
        <p>
          Entscheide früh, ob LibrePhotos in deine Dateien schreiben darf und ob du Sidecar-Dateien oder die Dateien
          selbst nimmst.
        </p>
      </>
    ),
    actions: [
      { label: "LibrePhotos installieren", to: chooserFor("find"), filled: true },
      { label: "Erste Schritte", to: "/docs/user-guide/first-steps" },
      { label: "Exif-Daten", to: "/docs/user-guide/exif-data" },
    ],
    note: (
      <>
        Für einen Server ohne Internetzugang siehe <Link to="/docs/user-guide/offline-setup">Nutzung ohne Internet</Link>.
      </>
    ),
  },
  faq: [
    {
      q: "Verändert oder verschiebt LibrePhotos meine Dateien?",
      a: (
        <p>
          Nicht von allein. Ein Scan liest nur. Dateien werden nur beschrieben, wenn du{" "}
          <strong>Änderungen in Dateien schreiben</strong> einstellst, und nur verschoben oder umbenannt, wenn du es
          wählst. Ein gelöschtes Foto kommt in den Papierkorb. Dort bleibt es, bis sein Besitzer ihn leert, außer ein
          Admin stellt ein automatisches Löschen ein.
        </p>
      ),
    },
    {
      q: "Können mehrere Ehrenamtliche an derselben Sammlung arbeiten?",
      a: (
        <p>
          Nicht als gemeinsame Besitzer. Eine Sammlung kann einem gemeinsamen Konto gehören, bei dem sich die
          Ehrenamtlichen anmelden. Andere Benutzer können bei einem Album <strong>Kann Fotos hinzufügen</strong>{" "}
          bekommen, um Fotos aus ihren eigenen Bibliotheken hinzuzufügen. Siehe{" "}
          <Link to="/docs/user-guide/sharing#sharing-photos-in-a-family">Fotos in einer Familie teilen</Link>.
        </p>
      ),
    },
    {
      q: "Läuft es ganz ohne Internetverbindung?",
      a: (
        <p>
          Ja, sobald die Modelle da sind: Lade sie einmal herunter und kopiere sie hinüber, wie die Seite{" "}
          <Link to="/docs/user-guide/offline-setup">Nutzung ohne Internet</Link> es beschreibt. Ortsnamen kommen standardmäßig aus
          einer Datenbank auf deinem Server, und die Kartenkacheln lassen sich ausschalten.
        </p>
      ),
    },
    {
      q: "Was passiert, wenn die Archivfestplatte nicht angeschlossen ist?",
      a: (
        <p>
          Ein Bibliotheksordner, der nicht gelesen werden kann, zeigt <strong>Nicht gefunden</strong>, und Scans
          überspringen ihn, ohne seine Fotos als fehlend zu markieren. Würde ein Scan auf einmal einen großen Teil einer
          Bibliothek als fehlend markieren, hält er an und fragt, ob die Bibliothek eingebunden ist.
        </p>
      ),
    },
    {
      q: "Ist die erzeugte Bildbeschreibung gut genug zum Veröffentlichen?",
      a: (
        <p>
          Sieh sie als Entwurf. Sie stammt von einem kleinen Modell auf deinem Server und kann falsch sein. Sie wird erst
          zu deiner Bildbeschreibung, wenn du sie anklickst, und sie wird nie in deine Dateien geschrieben.
        </p>
      ),
    },
  ],
};

export default USE_CASE;
