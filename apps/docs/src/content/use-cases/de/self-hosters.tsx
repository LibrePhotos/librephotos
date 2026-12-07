import React from "react";
import Link from "@docusaurus/Link";
import type { UseCase } from "@site/src/pages/use-cases/_shared/UseCasePage";

const K8S_URL = "https://github.com/LibrePhotos/librephotos/tree/dev/deploy/k8s#kubernetes-installation";

const USE_CASE: UseCase = {
  slug: "self-hosters",
  pageTitle: "LibrePhotos für Selbst-Hoster",
  description:
    "Wie LibrePhotos Selbst-Hoster und Homelab-Nutzer unterstützt: maschinelles Lernen auf dem eigenen Gerät, Ortsnamen ohne Internet, Docker, Kubernetes, Unraid oder Windows, Single Sign-on, eine API, jede ausgehende Verbindung aufgelistet und was es noch nicht kann.",
  title: "Ein Fotoserver, der auf deiner Hardware läuft und für sich bleibt.",
  lead: (
    <>
      Gesichter, Dinge, Bildbeschreibungen und die Suche werden von Modellen auf deinem eigenen Server ermittelt. Auch
      Ortsnamen werden aus einer Datenbank auf dem Server nachgeschlagen. Die Verbindungen nach außen, die eine
      Standardinstallation aufbaut, stehen unten, jeweils mit dem Schalter, der sie ausschaltet.
    </>
  ),
  hero: {
    kind: "app",
    id: "admin-site-settings",
    alt: "Die Administration mit den Seiteneinstellungen: Schalter für die Benutzerregistrierung, Uploads, die Nextcloud-Integration, einen Ordner für jeden neuen Benutzer und die Suche nach neuen Versionen",
  },
  problemsLead: (
    <>
      Was Leute, die ihre Dienste selbst betreiben, fragen, bevor sie einen Fotoserver installieren, und was
      LibrePhotos dagegen tut. Jede Antwort verweist auf die Seite der Anleitung, die sie ausführlich erklärt.
    </>
  ),
  problems: [
    {
      said: "Keine Cloud. Meine Fotos und die Gesichter darauf bleiben auf meinem Gerät.",
      title: "Maschinelles Lernen auf deinem Server",
      body: (
        <p>
          Gesichtserkennung, Dinge, Bildbeschreibungen, die semantische Suche und die Texterkennung laufen mit ONNX
          Runtime in deiner Installation. Sind die Modelle einmal heruntergeladen, braucht keines davon das Internet.
          Neue Installationen schlagen Ortsnamen in der Offline-Datenbank von ExifTool nach, die Koordinaten verlassen
          den Server also auch nicht.
        </p>
      ),
      links: [
        { label: "Nutzung ohne Internet", to: "/docs/user-guide/offline-setup" },
        { label: "Ortsnamen offline", to: "/docs/user-guide/places#offline-place-names-with-exiftool" },
      ],
    },
    {
      said: "Sag mir genau, was es sendet und an wen.",
      title: "Ausgehende Verbindungen und wie du sie stoppst",
      body: (
        <ul>
          <li>
            Modell-Downloads von Hugging Face, oder keine, wenn du die Modelle von Hand hineinkopierst.
          </li>
          <li>
            Eine tägliche Prüfung auf stats.librephotos.app, ob es eine neue Version gibt. Sie sendet eine zufällige
            Server-Kennung, die Version und die Installationsart, damit das Projekt Server zählen kann. Mit{" "}
            <strong>Diesen Server zählen</strong> in den Seiteneinstellungen fragt sie stattdessen ohne diese Werte bei
            github.com nach. Die ganze Prüfung schaltest du dort aus oder mit <code>UPDATE_CHECK=false</code>.
          </li>
          <li>
            Kartenkacheln, standardmäßig vom Kachelserver von PhotoPrism. Wähle OpenStreetMap oder <strong>Keine</strong>,
            damit keine Karten geladen werden.
          </li>
          <li>Ortsnamen, nur wenn du statt ExifTool einen Online-Anbieter wie Nominatim wählst.</li>
          <li>Nextcloud, ausgehende E-Mail und Single Sign-on, nur zu den Servern, die du selbst eingerichtet hast.</li>
          <li>Fehlerberichte bleiben auf deinem Server, bis ein Admin beschließt, sie zu teilen.</li>
        </ul>
      ),
      links: [
        {
          label: "Nach neuen Versionen suchen",
          to: "/docs/installation/environment-variables#update-check",
        },
        { label: "Datenschutz bei Karten", to: "/docs/user-guide/places#privacy-considerations" },
        { label: "Fehlerberichte", to: "/docs/user-guide/error-reporting" },
      ],
    },
    {
      said: "Ich will es so betreiben, wie ich alles andere betreibe.",
      title: "Deine Installation, deine Datenbank",
      body: (
        <p>
          Ein Container mit SQLite darin, ein Docker-Compose-Aufbau mit einem eigenen Proxy, Kubernetes-Manifeste, eine
          Unraid-Vorlage oder ein Windows-Programm, das kein Docker braucht. Nimm das eingebaute SQLite oder dein
          eigenes PostgreSQL. Die Images gibt es für x86 und ARM64.
        </p>
      ),
      links: [
        { label: "Installation", to: "/docs/installation" },
        { label: "Installation mit einem einzigen Container", to: "/docs/installation/unified-deployment" },
        { label: "Unraid", to: "/docs/installation/unraid" },
      ],
    },
    {
      said: "Die Kiste ist klein. Ich brauche nicht jedes Modell.",
      title: "Schalte aus, was du nicht nutzt",
      body: (
        <p>
          Gesichtserkennung, Bildbeschreibungen, Dinge und Videovorschauen haben jeweils einen Schalter, in den
          Seiteneinstellungen oder als Umgebungsvariable. Sind Gesichtserkennung und Bildbeschreibungen aus, starten sie
          ihren Dienst nicht und laden ihr Modell nicht herunter. Die Texterkennung ist aus, bis du ein Modell wählst.
          Container lassen sich bei CPU und Arbeitsspeicher begrenzen.
        </p>
      ),
      links: [
        { label: "Minimales maschinelles Lernen", to: "/docs/user-guide/feature-toggles#minimal-machine-learning" },
        {
          label: "CPU und Arbeitsspeicher begrenzen",
          to: "/docs/installation/environment-variables#limiting-cpu-and-memory-usage",
        },
      ],
    },
    {
      said: "Ich habe eine GPU drin. Nutz sie.",
      title: "Modelle auf Intel, AMD oder NVIDIA",
      body: (
        <p>
          Sowohl der Standardaufbau als auch der einzelne Container können die Modelle auf einer Grafikkarte von Intel,
          AMD oder NVIDIA laufen lassen. Die Videoumwandlung bleibt auf der CPU.
        </p>
      ),
      links: [
        { label: "GPU-Beschleunigung", to: "/docs/installation/environment-variables#utilizing-gpu-acceleration" },
      ],
    },
    {
      said: "Alle haben schon ein Konto bei meinem Identitätsanbieter.",
      title: "Single Sign-on mit OpenID Connect",
      body: (
        <p>
          Keycloak, Authentik, Authelia, Zitadel und andere OpenID-Connect-Anbieter können die Anmeldung übernehmen,
          und LDAP-Konten kommen über einen solchen Anbieter herein. Die Anmeldung mit Passwort funktioniert daneben
          weiter.
        </p>
      ),
      links: [
        { label: "Single Sign-on", to: "/docs/user-guide/settings/single-sign-on" },
        { label: "LDAP-Konten", to: "/docs/user-guide/settings/single-sign-on#using-ldap-accounts" },
      ],
    },
    {
      said: "Ich skripte alles.",
      title: "API, Verwaltungsbefehle und Zeitpläne",
      body: (
        <p>
          Die REST-API akzeptiert JWT oder Basic Auth. Verwaltungsbefehle scannen Bibliotheken, legen Benutzer an,
          schreiben Metadaten und sichern eine SQLite-Datenbank. Scans können nach einem Zeitplan laufen, der in der App
          eingestellt ist, oder von einem Ordnerwächter oder einem Cronjob auf dem Host gestartet werden.
        </p>
      ),
      links: [
        { label: "API-Authentifizierung", to: "/docs/user-guide/api-authentication" },
        { label: "Verwaltungsbefehle", to: "/docs/user-guide/library#management-commands" },
        { label: "Neue Fotos von selbst", to: "/docs/user-guide/auto-scan" },
      ],
    },
    {
      said: "Meine Fotofreigabe ist mir heilig. Ich binde sie lieber schreibgeschützt ein.",
      title: "Schreibgeschützt geht, mit bekannten Grenzen",
      body: (
        <p>
          LibrePhotos erfasst eine schreibgeschützte Bibliothek. Das Zurückschreiben von Metadaten, Uploads und das Löschen von
          Dateien brauchen Schreibzugriff. Schlägt das Schreiben von Metadaten fehl, bleibt die Änderung in LibrePhotos, und LibrePhotos sagt dir das. Uploads und Löschungen scheitern heute mit weniger hilfreichen Fehlern.
        </p>
      ),
      links: [
        {
          label: "Warum das Scan-Verzeichnis nicht schreibgeschützt eingebunden ist",
          to: "/docs/user-guide/faq#why-is-the-scan-directory-not-mounted-read-only",
        },
      ],
    },
  ],
  dayLead: "Von einer leeren Compose-Datei bis zur ersten durchsuchbaren Bibliothek.",
  day: [
    {
      when: "Einrichtung",
      title: "Einen Container starten",
      body: (
        <p>
          Du fügst den Dienst für den einzelnen Container zu deiner Compose-Datei hinzu, bindest die Fotofreigabe als{" "}
          <code>/data</code> ein und startest ihn. Die Ersteinrichtung fragt, was du tun möchtest, nach deinem Namen und
          einem Passwort und nach dem Ordner mit deinen Fotos.
        </p>
      ),
    },
    {
      when: "Vor dem Scan",
      title: "Ausschalten, was du nicht brauchst",
      body: (
        <p>
          Du lässt die Bildbeschreibungen auf dieser kleinen Kiste aus, stellst <strong>Kartenkacheln</strong> auf
          OpenStreetMap und lässt die Ortsnamen bei ExifTool.
        </p>
      ),
    },
    {
      when: "Erster Scan",
      title: "Die Jobs beobachten",
      body: (
        <p>
          Der Scan, die Gesichtserkennung und die anderen Jobs zeigen ihren Fortschritt unter{" "}
          <strong>Meine Jobs</strong>, und die Administration listet die Dienste und ihren Zustand auf.
        </p>
      ),
    },
    {
      when: "Anmeldung",
      title: "Die Anmeldung an deinen Identitätsanbieter übergeben",
      body: <p>Du registrierst LibrePhotos bei deinem OpenID-Connect-Anbieter und schaltest Single Sign-on in den Seiteneinstellungen ein.</p>,
    },
    {
      when: "Nacht",
      title: "Sichern und planen",
      body: (
        <p>
          Ein täglicher Scan nimmt neue Dateien auf, und ein Cronjob führt den Befehl zur Datenbanksicherung aus, bevor
          deine übliche Sicherung des Hosts läuft.
        </p>
      ),
    },
  ],
  gapsLead: "Was ein Selbst-Hoster von einem Fotoserver erwarten könnte und LibrePhotos heute nicht tut.",
  gaps: [
    {
      title: "Keine Zwei-Faktor-Authentifizierung",
      body: "LibrePhotos selbst hat keinen zweiten Faktor. Setze ihn über deinen Single-Sign-on-Anbieter davor.",
    },
    {
      title: "Keine persönlichen API-Schlüssel",
      body: "API-Clients melden sich mit Benutzername und Passwort an und bekommen kurzlebige JWT-Tokens.",
    },
    {
      title: "Kein Objektspeicher",
      body: "Fotos werden von lokalen Pfaden gelesen. Es gibt kein S3-Backend.",
    },
    {
      title: "Braucht eine CPU mit AVX",
      body: "Ältere Prozessoren und virtuelle Maschinen, die das AVX-Flag verbergen, können die Modelle nicht ausführen.",
    },
    {
      title: "Ein Modell, das sich nicht ausschalten lässt",
      body: "OpenCLIP (etwa 600 MB) wird immer heruntergeladen, und sein Dienst läuft weiter, weil er die semantische Suche und ähnliche Fotos bedient.",
    },
    {
      title: "Keine Speicherkontingente",
      body: "Es gibt keine Grenze dafür, wie viel jeder Benutzer speichert.",
    },
  ],
  start: {
    lead: (
      <>
        <p>
          Die Installationsanleitung empfiehlt für die meisten Leute die Installation mit einem einzelnen Container. Sie
          braucht einen x86- oder ARM64-Rechner, und die Anleitung empfiehlt 4 GB Arbeitsspeicher.
        </p>
        <p>
          Unter Kubernetes nimmst du die <Link href={K8S_URL}>Manifeste in deploy/k8s</Link>.
        </p>
      </>
    ),
    actions: [
      { label: "Installation mit einem einzigen Container", to: "/docs/installation/unified-deployment", filled: true },
      { label: "Alle Installationswege", to: "/docs/installation" },
      { label: "Umgebungsvariablen", to: "/docs/installation/environment-variables" },
    ],
    note: (
      <>
        Willst du später aktualisieren? Lies zuerst <Link to="/docs/installation/upgrading">Aktualisieren</Link>.
      </>
    ),
  },
  faq: [
    {
      q: "Sendet LibrePhotos Telemetrie?",
      a: (
        <p>
          Eine Zählung, die du ausschalten kannst: Die tägliche Versionsprüfung sendet eine zufällige Server-Kennung, die
          Version und die Installationsart an stats.librephotos.app. Dort wird keine IP-Adresse gespeichert, und nur
          Summen werden veröffentlicht. Schalte <strong>Diesen Server zählen</strong> in den Seiteneinstellungen aus oder
          setze <code>UPDATE_CHECK_COUNT=false</code>; siehe{" "}
          <Link to="/docs/installation/environment-variables#update-check-count">Diesen Server zählen</Link>. ONNX
          Runtime, das die Modelle ausführt, sendet ab seiner Version 1.29
          Nutzungsdaten an Microsoft. LibrePhotos schaltet das ab 1.6.0 standardmäßig mit{" "}
          <code>ORT_DISABLE_TELEMETRY</code> aus. Siehe{" "}
          <Link to="/docs/installation/environment-variables#onnx-runtime-telemetry">Telemetrie von ONNX Runtime</Link>.
        </p>
      ),
    },
    {
      q: "Läuft es ganz ohne Internetzugang?",
      a: (
        <p>
          Ja. Lade die Modelle einmal herunter und lege sie von Hand ab, lass die Ortsnamen bei ExifTool, stelle{" "}
          <strong>Kartenkacheln</strong> auf <strong>Keine</strong> und schalte die Prüfung auf neue Versionen aus.{" "}
          Die Seite <Link to="/docs/user-guide/offline-setup">Nutzung ohne Internet</Link> listet die Schritte auf.
        </p>
      ),
    },
    {
      q: "SQLite oder PostgreSQL?",
      a: (
        <p>
          Beides funktioniert. Der einzelne Container kann SQLite in sich behalten, das passt zu einem Rechner.
          PostgreSQL passt zu einem vorhandenen Datenbankserver oder zum Aufbau mit mehreren Containern. Sichere SQLite
          mit dem Befehl <code>backup_database</code>, PostgreSQL mit <code>pg_dump</code>.
        </p>
      ),
    },
    {
      q: "Kann ich es unter Windows ohne Docker betreiben?",
      a: (
        <p>
          Ja, mit <Link to="/docs/installation/windows-standalone">LibrePhotos für Windows</Link>: ein
          Ordner mit dem Server, der Web-App und den Modellen, und SQLite als Datenbank. Es ist für die Bibliothek einer
          Person auf ihrem eigenen PC gedacht.
        </p>
      ),
    },
    {
      q: "Gibt es eine bezahlte Version?",
      a: <p>Nein. LibrePhotos steht unter der MIT-Lizenz, ohne kostenpflichtige Version und ohne Lizenzschlüssel.</p>,
    },
  ],
};

export default USE_CASE;
