import React, { type ReactNode } from "react";
import Link from "@docusaurus/Link";
import useBaseUrl from "@docusaurus/useBaseUrl";
import Since from "@site/src/components/Since";
import { chooserFor } from "@site/src/data/whichProgram";
import type { UseCase } from "@site/src/pages/use-cases/_shared/UseCasePage";

function ViewerLink({ children }: { children: ReactNode }): ReactNode {
  return <a href={useBaseUrl("/viewer")}>{children}</a>;
}

const USE_CASE: UseCase = {
  slug: "photographers",
  pageTitle: "LibrePhotos für Fotografen",
  description:
    "Wie LibrePhotos Hobby- und Semiprofi-Fotografen dient: RAW+JPEG-Paare, Sternebewertungen, XMP-Sidecar-Dateien, die es mit digiKam, darktable und Lightroom teilt, die Suche nach Belichtung und was es noch nicht kann.",
  title: "Deine RAW-Dateien, Bewertungen und Sidecar-Dateien, auf einem Server, den du selbst betreibst.",
  lead: (
    <>
      LibrePhotos erfasst die Ordner, in denen deine Speicherkarten landen. Ein RAW+JPEG-Paar bleibt ein Foto. Die
      Bewertungen und Schlagwörter, die du in digiKam, darktable oder Lightroom vergeben hast, kommen aus den
      XMP-Sidecar-Dateien mit. Was du in LibrePhotos änderst, kann dorthin zurückgeschrieben werden.
    </>
  ),
  hero: {
    kind: "app",
    id: "lightbox",
    alt: "Ein Foto in der Fotoansicht mit seinem Infobereich: Bildbeschreibung, Personen, Datum, Datei, der Ort auf einer Karte, Tags, Rechte und die Alben, in denen es ist",
  },
  problemsLead: (
    <>
      Typische Probleme, so gesagt, wie Fotografen sie sagen, und was LibrePhotos dagegen tut. Jede Antwort verweist
      auf die Seite der Anleitung, die sie ausführlich erklärt.
    </>
  ),
  problems: [
    {
      said: "Ich fotografiere RAW+JPEG, und andere Apps zeigen mir jede Aufnahme doppelt.",
      title: "Ein Foto pro Aufnahme, mit seiner RAW-Datei",
      body: (
        <p>
          Haben eine RAW-Datei und eine JPEG denselben Namen im selben Ordner, zum Beispiel <code>IMG_001.CR2</code>{" "}
          und <code>IMG_001.jpg</code>, macht der Scan daraus ein Foto mit einer <strong>RAW</strong>-Markierung. Beide
          Dateien bleiben in deiner Bibliothek, und ein Download des Fotos enthält jede seiner Dateien. Der Suchfilter{" "}
          <strong>Hat eine RAW-Datei</strong> findet sie.
        </p>
      ),
      links: [
        { label: "RAW+JPEG-Paare", to: "/docs/user-guide/stacks-and-file-variants#rawjpeg-pairs" },
        { label: "Suchfilter", to: "/docs/user-guide/search#search-filters" },
      ],
    },
    {
      said: "Meine Bewertungen und Schlagwörter leben in digiKam. Ich mache sie nicht noch einmal.",
      title: "Sidecar-Dateien werden gelesen, in beiden Namensformen",
      body: (
        <p>
          Ein Scan liest <code>IMG_2.xmp</code> (Lightroom) und <code>IMG_2.jpg.xmp</code> (digiKam, darktable) und die
          Sidecar-Datei der RAW-Datei eines Fotos, zum Beispiel <code>IMG_2.CR2.xmp</code>. Bewertungen, Schlagwörter,
          Bildbeschreibungen, das Datum, die Position und benannte Gesichtsbereiche aus diesen Sidecar-Dateien kommen
          beim Foto an. Jedes Schlagwort wird zu einem Tag.
        </p>
      ),
      links: [
        { label: "Welche Sidecar-Dateien gelesen werden", to: "/docs/user-guide/exif-data#which-sidecars-are-read" },
        { label: "Was LibrePhotos liest", to: "/docs/user-guide/exif-data#what-librephotos-reads" },
      ],
    },
    {
      said: "Wenn ich im Browser etwas ändere, soll darktable es auch sehen.",
      title: "Änderungen in die Sidecar-Datei zurückgeschrieben, wenn du es willst",
      body: (
        <p>
          Stelle <strong>Änderungen in Dateien schreiben</strong> auf <strong>In Sidecar-Datei speichern</strong>. Dann
          wird eine Bewertung, ein Datum, eine Drehung, eine Bildbeschreibung, ein Ort, ein Tag oder ein Copyright, das
          du änderst, in die Sidecar-Datei geschrieben, die schon da ist. Die Tags der anderen App bleiben dabei
          erhalten. Mit <strong>Namen von Personen in deine Fotodateien schreiben</strong> kommen auch die benannten
          Gesichter dorthin. Das ist standardmäßig aus: Solange du es nicht einschaltest, schreibt LibrePhotos nie in
          deine Dateien.
        </p>
      ),
      links: [
        { label: "Was LibrePhotos schreibt", to: "/docs/user-guide/exif-data#what-librephotos-writes" },
        { label: "Welche Sidecar-Datei geschrieben wird", to: "/docs/user-guide/exif-data#which-sidecar-is-written" },
      ],
    },
    {
      said: "Ich sortiere mit Sternen aus, nicht mit einem einzelnen Herzen.",
      title: "Bewerte mit einem bis fünf Sternen",
      body: (
        <p>
          Stelle <strong>Wie du deine besten Fotos markierst</strong> auf <strong>Sterne</strong>. In der Fotoansicht
          legen die Tasten <code>1</code> bis <code>5</code> die Bewertung fest, und <code>0</code> löscht sie. Das
          Raster zeigt die Sterne jedes Fotos. Es ist dieselbe Bewertung von 0 bis 5, die aus den Metadaten der Datei
          gelesen und dorthin geschrieben wird.
        </p>
      ),
      links: [{ label: "Fotos mit Sternen bewerten", to: "/docs/user-guide/viewing-photos#rating-photos-with-stars" }],
    },
    {
      said: "Ich will jede Aufnahme, die ich mit dem 50 mm bei f/1.8 gemacht habe.",
      title: "Suche nach Kamera, Objektiv und Belichtung",
      body: (
        <p>
          Die Suchfilter grenzen die Ergebnisse nach Kamerahersteller, Kamera und Objektiv ein, nach ISO, Blende und
          Brennweite, nach Bewertung und nach dem Aufnahmedatum. <strong>Alle Metadaten</strong> in der Fotoansicht
          listet jedes Metadaten-Tag auf, das ExifTool in der Datei und ihren Sidecar-Dateien findet, auch die
          Herstellernotizen.
        </p>
      ),
      links: [
        { label: "Suchfilter", to: "/docs/user-guide/search#search-filters" },
        { label: "Alle Metadaten", to: "/docs/user-guide/exif-data#all-metadata" },
      ],
    },
    {
      said: "Serienaufnahmen und fast gleiche Kopien begraben die guten Bilder.",
      title: "Stapel und Duplikate",
      body: (
        <p>
          Serienaufnahmen werden an den Dateinamen, den Aufnahmezeiten und den Serienmarkierungen der Kamera erkannt und
          als ein Stapel gezeigt. Die Duplikaterkennung findet exakte Kopien und Fotos, die sich sehr ähnlich sehen,
          und lässt dich jede Gruppe prüfen, bevor etwas in den Papierkorb kommt.
        </p>
      ),
      links: [
        { label: "Stapel", to: "/docs/user-guide/stacks-and-file-variants#stacks" },
        { label: "Duplikaterkennung", to: "/docs/user-guide/duplicate-detection" },
      ],
    },
    {
      said: "Ich will nur einen Horizont geraderücken, nicht den RAW-Editor starten.",
      title: "Ein Foto-Editor, der das Original behält",
      since: "1.7.0",
      body: (
        <p>
          Der eingebaute Editor schneidet zu, begradigt und passt Licht und Farbe an, und er hat Filter. Eine RAW-Datei
          allein entwickelt der Server aus ihren RAW-Daten. Die Bearbeitung wird als Einstellungen neben dem Foto
          gespeichert. Deine Datei wird also nie verändert, und du kannst jederzeit zum Original zurückgehen.
        </p>
      ),
      links: [
        { label: "Fotos bearbeiten", to: "/docs/user-guide/editing-photos" },
        { label: "RAW-Dateien im Editor", to: "/docs/user-guide/editing-photos#raw-files" },
      ],
    },
    {
      said: "Wenn ich meine Arbeit zeige, sollen die Leute wissen, wie sie sie nutzen dürfen.",
      title: "Copyright, Urheber und Lizenz",
      body: (
        <p>
          Gib einem Foto, einer Auswahl oder allen deinen neuen Fotos einen Copyright-Vermerk, einen Urheber und eine
          Lizenz wie CC BY 4.0. Sie werden aus den Standardfeldern XMP, IPTC und EXIF gelesen, zurückgeschrieben, wenn
          das Zurückschreiben an ist, und auf öffentlichen Seiten gezeigt. Alben lassen sich über einen Link teilen,
          der abläuft. Und wenn ein Admin die öffentliche Galerie einschaltet, kannst du wählen, dort deine
          öffentlichen Fotos zu zeigen.
        </p>
      ),
      links: [
        { label: "Copyright und Lizenzen", to: "/docs/user-guide/rights" },
        { label: "Öffentliche Links", to: "/docs/user-guide/public-links#public-album-sharing-via-link" },
      ],
    },
  ],
  showcase: {
    eyebrow: "Desktop-App, Vorschau",
    title: "LibrePhotos Viewer auf deinem Computer",
    since: "1.7.0",
    body: (
      <>
        <p>
          Die Desktop-App öffnet JPEG-, HEIC-, AVIF-, JPEG-XL- und Kamera-RAW-Dateien aus dem Explorer oder dem Finder
          Du kannst sie dort bewerten, beschreiben und mit Schlagwörtern versehen. Diese Änderungen speichert sie
          standardmäßig in einer XMP-Sidecar-Datei neben dem Bild. So sehen digiKam, darktable und der
          LibrePhotos-Server sie ebenfalls. Die App funktioniert ohne Server, und wenn du dich anmeldest, kann sie deine
          Ordner dorthin sichern.
        </p>
        <p>
          Die App ist eine Vorschau für Windows und macOS. Die Downloads findest du auf der Seite von{" "}
          <ViewerLink>LibrePhotos Viewer</ViewerLink>.
        </p>
      </>
    ),
    shot: {
      kind: "file",
      src: "/img/use-cases/viewer-raw-photo.webp",
      alt: "LibrePhotos Viewer zeigt ein Nikon-NEF-RAW-Foto einer Bergstraße, mit seinem Infobereich: Bildbeschreibung, fünf Sterne, Kamera, Objektiv und Belichtung und ein Hinweis, dass die Änderungen in einer XMP-Sidecar-Datei neben dem Foto liegen",
      width: 1600,
      height: 900,
      caption: "Eine RAW-Datei in der Desktop-App, mit ihrer Bewertung und Bildbeschreibung in der Sidecar-Datei gespeichert.",
    },
    links: [
      { label: "Desktop-App", to: "/docs/user-guide/desktop" },
      { label: "Wo Änderungen gespeichert werden", to: "/docs/user-guide/desktop/editing#where-edits-are-saved" },
    ],
  },
  dayLead:
    "So kann ein Abend nach einem Shooting verlaufen. Jeder Schritt ist etwas, das die App heute kann, wenn nichts anderes markiert ist.",
  day: [
    {
      when: "Abend",
      title: "Die Karte kopieren",
      body: (
        <p>
          Du kopierst die Speicherkarte wie immer in einen Ordner mit Datum in deiner Fotobibliothek. Steht{" "}
          <strong>Bibliotheken automatisch scannen</strong> auf <strong>Stündlich</strong>, erscheinen die neuen
          Aufnahmen ohne Klick in der Zeitleiste, jedes RAW+JPEG-Paar als ein Foto.
        </p>
      ),
    },
    {
      when: "Aussortieren",
      title: "Mit der Tastatur bewerten",
      body: (
        <p>
          Du öffnest das erste Foto und gehst mit den Pfeiltasten durch die Aufnahmen. Dabei drückst du <code>1</code>{" "}
          bis <code>5</code>. Serienaufnahmen liegen in Stapeln, du siehst also ein Bild pro Serie.
        </p>
      ),
    },
    {
      when: "Zurück in darktable",
      title: "Die Bewertungen sind schon da",
      body: (
        <p>
          Ist <strong>In Sidecar-Datei speichern</strong> an, stehen deine Bewertungen in den Sidecar-Dateien. darktable
          zeigt also dieselben Sterne, wenn du den Ordner öffnest, um die guten Bilder zu entwickeln.
        </p>
      ),
    },
    {
      when: "Später",
      title: "Objektive vergleichen",
      body: (
        <p>
          Eine Suche mit dem Objektivfilter und einem Blendenbereich listet jede Aufnahme mit diesem Objektiv bei offener Blende, in den Ordnern vieler Jahre.
        </p>
      ),
    },
    {
      when: "Vor dem Schlafen",
      title: "Das Beste teilen",
      body: (
        <p>
          Du legst die Fünf-Sterne-Aufnahmen in ein Album, setzt die Lizenz CC BY-NC 4.0 darauf und schickst einen
          öffentlichen Link, der in 30 Tagen abläuft.
        </p>
      ),
    },
  ],
  gapsLead: "Besser, du hörst es hier, als dass du es nach dem ersten Scan merkst.",
  gaps: [
    {
      title: "Keine Farbmarkierungen und keine Markierungen für Behalten und Ablehnen",
      body: "Fotos haben eine Bewertung und können Favorit sein, sonst nichts. Farbmarkierungen aus anderen Programmen werden nicht gelesen.",
    },
    {
      title: "Schlagwort-Hierarchien werden eingeebnet",
      body: (
        <>
          Von einem hierarchischen Schlagwort wird nur die letzte Ebene zu einem Tag. Aus{" "}
          <code>Places|USA|San Francisco</code> wird also <code>San Francisco</code>. <code>HierarchicalSubject</code>{" "}
          wird nie geschrieben.
        </>
      ),
    },
    {
      title: "Zurückschreiben braucht Schreibzugriff",
      body: "Es ist standardmäßig aus, und in eine Bibliothek, die schreibgeschützt eingebunden ist, kann nicht geschrieben werden: Die Änderungen bleiben dann in LibrePhotos.",
    },
    {
      title: "Der Editor ist kein RAW-Entwickler",
      body: (
        <>
          <Since version="1.7.0" /> Keine Pinsel, Masken oder Retusche, keine Objektivkorrekturen oder Kameraprofile
          und kein Videoschnitt. Ein RAW+JPEG-Paar wird von seiner JPEG aus bearbeitet.
        </>
      ),
    },
    {
      title: "Kein GPX-Geotagging",
      body: "GPX-Trackdateien werden nicht importiert. Setze die Orte zuerst in einem anderen Programm. Der nächste Scan liest die neue Position.",
    },
    {
      title: "Keine Links mit Passwort",
      body: "Öffentliche Links können ablaufen, aber sie können kein Passwort verlangen.",
    },
  ],
  start: {
    lead: (
      <>
        <p>
          Installiere den Server auf dem Rechner, auf dem deine Fotos liegen, und zeige ihm deinen Fotoordner. Der
          erste Scan liest nur.
        </p>
        <p>
          Zur Desktop-App siehe die Seite von <ViewerLink>LibrePhotos Viewer</ViewerLink>.
        </p>
      </>
    ),
    actions: [
      { label: "LibrePhotos installieren", to: chooserFor("find"), filled: true },
      { label: "Erste Schritte", to: "/docs/user-guide/first-steps" },
      { label: "LibrePhotos Viewer", to: "/viewer", plainHref: true },
    ],
    note: (
      <>
        Stelle danach <strong>Änderungen in Dateien schreiben</strong> in den{" "}
        <Link to="/docs/user-guide/settings#metadata-options">Einstellungen</Link> ein, wenn du deine Änderungen in den
        Sidecar-Dateien haben willst.
      </>
    ),
  },
  faq: [
    {
      q: "Verändert LibrePhotos meine RAW-Dateien?",
      a: (
        <p>
          Nicht, wenn du es nicht verlangst. Steht <strong>Änderungen in Dateien schreiben</strong> auf{" "}
          <strong>Aus</strong>, dem Standard, schreibt es nie in deine Dateien, und ein Scan liest nur.{" "}
          <strong>In Sidecar-Datei speichern</strong> schreibt nur in die Sidecar-Datei. Der Foto-Editor schreibt auch
          nie in die Datei.
        </p>
      ),
    },
    {
      q: "In welche Sidecar-Datei schreibt es?",
      a: (
        <p>
          In die, die das Foto schon hat, direkt aktualisiert. Gibt es keine, legt es <code>IMG_2.jpg.xmp</code> an.
          Die Sidecar-Datei einer RAW-Datei neben einer JPEG wird gelesen, aber nicht beschrieben. Die Änderung geht in
          die Sidecar-Datei der JPEG. Siehe{" "}
          <Link to="/docs/user-guide/exif-data#which-sidecar-is-written">Welche Sidecar-Datei geschrieben wird</Link>.
        </p>
      ),
    },
    {
      q: "Liest es die Gesichtsnamen, die ich in digiKam vergeben habe?",
      a: (
        <p>
          Ja. Gesichtsbereiche im MWG-Format (<code>XMP-mwg-rs:RegionInfo</code>) mit einem Namen werden zu Gesichtern
          der Person mit diesem Namen. Außerdem läuft die eigene Gesichtserkennung von LibrePhotos.
        </p>
      ),
    },
    {
      q: "Und eine RAW-Datei, die in einem anderen Ordner liegt als ihre JPEG?",
      a: <p>Sie wird ein eigenes Foto. Paare entstehen nur aus Dateien mit demselben Namen im selben Ordner.</p>,
    },
    {
      q: "Enthält ein Download meine Änderungen?",
      a: (
        <p>
          Ein ZIP-Download enthält die XMP-Sidecar-Dateien neben ihren Dateien, auch die, die LibrePhotos geschrieben
          hat. Siehe <Link to="/docs/user-guide/exif-data#sidecars-in-a-download">Sidecar-Dateien in einem Download</Link>.
        </p>
      ),
    },
    {
      q: "Ersetzt es Lightroom oder darktable?",
      a: (
        <p>
          Nein. LibrePhotos ist eine Bibliothek, die du in einem Browser durchsuchst, durchsiehst und teilst. Entwickle
          weiter in dem Programm, das du nutzt. LibrePhotos liest, was dieses in die Sidecar-Dateien schreibt.
        </p>
      ),
    },
  ],
};

export default USE_CASE;
