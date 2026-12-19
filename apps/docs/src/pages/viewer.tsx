import React, { type ReactNode } from "react";
import clsx from "clsx";
import Link from "@docusaurus/Link";
import Translate, { translate } from "@docusaurus/Translate";
import useBaseUrl from "@docusaurus/useBaseUrl";
import Layout from "@theme/Layout";
import { AppleIcon, Icon, LinuxIcon, WindowsIcon } from "@site/src/components/WhichProgram/icons";
import Since from "@site/src/components/Since";
import { downloadUrl, VIEWER_STORE_URL } from "@site/src/data/downloads";
import releases from "@site/src/data/releases.json";
import { sinceState, type SinceIndex } from "@site/src/data/releases";
import home from "./index.module.css";
import styles from "./viewer.module.css";

const DESKTOP_SINCE = "1.7.0";
const LINUX_SINCE = "1.9.0";
const RELEASE_INDEX: SinceIndex = releases;
const DESKTOP_RELEASED = sinceState(DESKTOP_SINCE, RELEASE_INDEX).released;
const LINUX_RELEASED = sinceState(LINUX_SINCE, RELEASE_INDEX).released;

const SOURCE_URL = "https://github.com/LibrePhotos/librephotos/tree/dev/apps/desktop";

const INSTALLING_IT = translate({ id: "viewer.installingIt", message: "Installing it" });

const GUIDE = "/docs/user-guide/desktop";

type Shot = { src: string; alt: string };

const SHOTS = {
  timeline: {
    src: "/img/viewer/library-timeline.webp",
    alt: translate({
      id: "viewer.shot.timeline",
      message:
        "The LibrePhotos Viewer library in dark mode: a sidebar with Photos, Folders, LibrePhotos and Settings, a search field at the top, and a timeline of photos grouped by day, newest first",
    }),
  },
  raw: {
    src: "/img/viewer/raw-photo.webp",
    alt: translate({
      id: "viewer.shot.raw",
      message:
        "A Nikon NEF RAW photo of hairpin bends on a mountain pass, open in the viewer with the Info panel showing the caption, a five star rating, the NIKON D750 camera with 50 mm, f/1.8 and 1/640 s, the XMP sidecar the edits go to, and keywords",
    }),
  },
  info: {
    src: "/img/viewer/viewer-info-panel.webp",
    alt: translate({
      id: "viewer.shot.info",
      message:
        "A photo of a red fox in the viewer with the Info panel open: caption, rating, date taken, file details, folder, Next to the photo (XMP sidecar) with the sidecar file name red-fox.jpg.xmp, and the keywords fox, wildlife and animals",
    }),
  },
  search: {
    src: "/img/viewer/search.webp",
    alt: translate({
      id: "viewer.shot.search",
      message:
        "The library searched for the word nature: 11 matching photos on this computer, grouped by day, one of them marked RAW",
    }),
  },
  zoom: {
    src: "/img/viewer/zoom-detail.webp",
    alt: translate({
      id: "viewer.shot.zoom",
      message:
        "The red fox photo zoomed to 100 percent, showing single hairs of its fur, with the filmstrip of the folder's other photos along the bottom",
    }),
  },
} satisfies Record<string, Shot>;

function Screenshot({ shot, eager = false }: { shot: Shot; eager?: boolean }) {
  return (
    <div className={home.shotFrame}>
      <img
        src={useBaseUrl(shot.src)}
        alt={shot.alt}
        width={1600}
        height={900}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
      />
    </div>
  );
}

const STORE_CTA = translate({ id: "viewer.storeCta", message: "Get it from Microsoft Store" });
const HOW_IT_WORKS = translate({ id: "viewer.features.more", message: "How it works" });

function StoreIcon() {
  return (
    <Icon>
      <path d="M4 8h16l-1 12H5zM9 8V6a3 3 0 0 1 6 0v2" />
    </Icon>
  );
}

function Hero() {
  return (
    <header className={home.hero}>
      <div className={clsx("container", home.heroInner)}>
        <div className={home.heroCopy}>
          <p className={home.eyebrow}>
            {LINUX_RELEASED ? (
              <Translate id="viewer.hero.eyebrow.linux">Windows, macOS and Linux · Free · Open source</Translate>
            ) : (
              <Translate id="viewer.hero.eyebrow">Windows and macOS · Free · Open source</Translate>
            )}
          </p>
          <h1 className={home.title}>
            <Translate id="viewer.hero.title">LibrePhotos Viewer, the photo viewer for your own folders.</Translate>
          </h1>
          <p className={home.lead}>
            <Translate id="viewer.hero.lead">
              Open camera RAW, HEIC, AVIF and JPEG XL pictures, rate and caption them in XMP sidecars other photo apps
              read, and browse your folders as a timeline you can search. No account, no import, no cloud.
            </Translate>
          </p>
          <div className={home.actions}>
            <Link className={clsx(home.button, home.buttonFilled)} href={VIEWER_STORE_URL}>
              {STORE_CTA}
            </Link>
            <a className={clsx(home.button, home.buttonDefault)} href="#download">
              <Translate id="viewer.hero.downloads">All downloads</Translate>
            </a>
          </div>
          <p className={home.heroNote}>
            <Translate
              id="viewer.hero.note"
              values={{
                since: <Since version={DESKTOP_SINCE} />,
                server: (
                  <Link to="/">
                    <Translate id="viewer.hero.note.server">LibrePhotos server</Translate>
                  </Link>
                ),
              }}
            >
              {"A preview of the LibrePhotos desktop app. {since} Works on its own, and with your {server} if you run one."}
            </Translate>
          </p>
        </div>
        <div className={home.heroArt}>
          <Screenshot shot={SHOTS.timeline} eager />
        </div>
      </div>
    </header>
  );
}

type Feature = { id: string; title: string; body: ReactNode; points: ReactNode[]; shot: Shot; more: string };

const FEATURES: Feature[] = [
  {
    id: "raw",
    title: translate({ id: "viewer.feature.raw.title", message: "Camera RAW, with its own decoder" }),
    body: translate({
      id: "viewer.feature.raw.body",
      message:
        "RAW files from Canon, Nikon, Sony, Fujifilm, Olympus, Panasonic, Pentax, Samsung, DNG and more open like any other picture, with no codec pack to install.",
    }),
    points: [
      translate({
        id: "viewer.feature.raw.point1",
        message:
          "The viewer shows the preview the camera stored in the file, and develops the sensor data itself when you zoom in.",
      }),
      translate({
        id: "viewer.feature.raw.point2",
        message:
          "The Info panel lists the camera, lens and exposure, and other values from the file such as the white balance.",
      }),
      translate({
        id: "viewer.feature.raw.point3",
        message:
          "JPEG XL has its own decoder too. HEIC, HEIF and AVIF open through the image codecs of Windows or macOS.",
      }),
    ],
    shot: SHOTS.raw,
    more: `${GUIDE}/viewer#opening-pictures`,
  },
  {
    id: "sidecars",
    title: translate({ id: "viewer.feature.sidecars.title", message: "Edits that other photo apps can read" }),
    body: translate({
      id: "viewer.feature.sidecars.body",
      message:
        "Mark favourites, rate with stars, and change the caption, keywords and date taken. By default the picture file itself is never changed.",
    }),
    points: [
      translate({
        id: "viewer.feature.sidecars.point1",
        message:
          "Edits go into an XMP sidecar next to the picture, the file LibrePhotos, digiKam and darktable read. A Lightroom sidecar that is already there is updated.",
      }),
      translate({
        id: "viewer.feature.sidecars.point2",
        message:
          "Everything else in an existing sidecar, such as other apps' settings, is kept.",
      }),
      translate({
        id: "viewer.feature.sidecars.point3",
        message:
          "You can also write into JPEG files without re-compressing them, or keep edits in the app only.",
      }),
    ],
    shot: SHOTS.info,
    more: `${GUIDE}/editing#where-edits-are-saved`,
  },
  {
    id: "timeline",
    title: translate({ id: "viewer.feature.timeline.title", message: "A timeline of your own folders, and search" }),
    body: translate({
      id: "viewer.feature.timeline.body",
      message:
        "Add the folders you already have. Nothing is copied or moved: the library shows their pictures and videos newest first, grouped by day, and follows along when you add, change, rename or delete files.",
    }),
    points: [
      translate({
        id: "viewer.feature.timeline.point1",
        message:
          "Search by file name, folder, date, camera, lens, format, caption or keyword, for example march 2023 canon.",
      }),
      translate({
        id: "viewer.feature.timeline.point2",
        message:
          "Every word has to match, so a few words narrow it down quickly.",
      }),
      translate({
        id: "viewer.feature.timeline.point3",
        message:
          "Click a picture to open it, and move through the same list with the arrow keys.",
      }),
    ],
    shot: SHOTS.search,
    more: `${GUIDE}/library`,
  },
  {
    id: "viewing",
    title: translate({ id: "viewer.feature.viewing.title", message: "Made for going through a folder" }),
    body: translate({
      id: "viewer.feature.viewing.body",
      message:
        "Double-click a picture in Explorer or Finder and the viewer opens it with the rest of its folder in a filmstrip along the bottom.",
    }),
    points: [
      translate({
        id: "viewer.feature.viewing.point1",
        message:
          "Zoom with the mouse wheel, fit with 0, and see every pixel at 100 % with 1. Pictures over 24 megapixels are drawn in tiles, so zooming stays smooth.",
      }),
      translate({
        id: "viewer.feature.viewing.point2",
        message:
          "Rotate JPEG and TIFF files by their orientation tag, without re-compressing them.",
      }),
      translate({
        id: "viewer.feature.viewing.point3",
        message:
          "Slideshow, full screen, copy to the clipboard, and Delete moves the file to the Recycle Bin or Trash.",
      }),
    ],
    shot: SHOTS.zoom,
    more: `${GUIDE}/viewer#moving-around`,
  },
];

function Features() {
  return (
    <section id="features" className={home.section}>
      <div className="container">
        <div className={home.sectionHead}>
          <h2 className={home.h2}>
            <Translate id="viewer.features.title">What it does</Translate>
          </h2>
          <p className={home.sectionLead}>
            <Translate id="viewer.features.lead">
              A viewer for the pictures a camera makes, a library of the folders they are in, and edits that stay in
              standard files instead of one app's database.
            </Translate>
          </p>
        </div>
        <div className={styles.features}>
          {FEATURES.map((f) => (
            <article key={f.id} id={f.id} className={styles.feature}>
              <div className={styles.featureCopy}>
                <h3 className={styles.featureTitle}>{f.title}</h3>
                <p className={styles.featureBody}>{f.body}</p>
                <ul className={styles.featurePoints}>
                  {f.points.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
                <Link to={f.more} className={styles.more}>
                  {HOW_IT_WORKS}
                </Link>
              </div>
              <div className={styles.featureShot}>
                <Screenshot shot={f.shot} />
              </div>
            </article>
          ))}
        </div>
        <p className={styles.shotNote}>
          <Translate id="viewer.features.shotNote">The screenshots show a demo library of sample photos.</Translate>
        </p>
      </div>
    </section>
  );
}

function Server() {
  return (
    <section id="server" className={clsx(home.section, home.sectionChrome)}>
      <div className={clsx("container", styles.split)}>
        <div>
          <p className={home.eyebrow}>
            <Translate id="viewer.server.eyebrow">Optional</Translate>
          </p>
          <h2 className={home.h2}>
            <Translate id="viewer.server.title">Works with your LibrePhotos server</Translate>
          </h2>
          <p className={home.sectionLead}>
            <Translate id="viewer.server.lead" values={{ librephotos: <Link to="/">LibrePhotos</Link> }}>
              {"The app works without a server. If you run {librephotos} at home, sign in and the viewer does more."}
            </Translate>
          </p>
        </div>
        <ul className={styles.cardList}>
          <li className={styles.card}>
            <strong>
              <Translate id="viewer.server.backup">Back up your library folders</Translate>
            </strong>
            <span>
              <Translate id="viewer.server.backup.body">
                Every picture and video the server does not have yet is uploaded, and new ones as they arrive. Pictures are recognised by their content, so the ones already on the server are skipped.
              </Translate>
            </span>
          </li>
          <li className={styles.card}>
            <strong>
              <Translate id="viewer.server.found">See what the server found</Translate>
            </strong>
            <span>
              <Translate id="viewer.server.found.body">
                For a picture on the server, the Info panel shows the people in it, its albums, the place name and the things the server found.
              </Translate>
            </span>
          </li>
          <li className={styles.card}>
            <strong>
              <Translate id="viewer.server.search">Search both</Translate>
            </strong>
            <span>
              <Translate id="viewer.server.search.body">
                The server's search runs next to the local one and finds people, things, places and captions. Choose All, This computer or LibrePhotos.
              </Translate>
            </span>
          </li>
          <li className={styles.card}>
            <strong>
              <Translate id="viewer.server.edits">Edits reach the server</Translate>
            </strong>
            <span>
              <Translate id="viewer.server.edits.body">
                Ratings, captions, keywords and dates you change are sent to the server too. Offline changes wait and are sent when it answers again.
              </Translate>
            </span>
          </li>
        </ul>
        <p className={styles.splitFoot}>
          <Link to={`${GUIDE}/server`}>
            <Translate id="viewer.server.more">Connecting a server and backup</Translate>
          </Link>
        </p>
      </div>
    </section>
  );
}

function Privacy() {
  return (
    <section id="privacy" className={home.section}>
      <div className={clsx("container", styles.split)}>
        <div>
          <h2 className={home.h2}>
            <Translate id="viewer.privacy.title">Your pictures stay on your computer</Translate>
          </h2>
          <p className={home.sectionLead}>
            <Translate id="viewer.privacy.lead">
              There is nothing to sign up for. The app reads your pictures where they are and only goes online for the
              two things you turn on yourself.
            </Translate>
          </p>
        </div>
        <ul className={styles.factList}>
          <li>
            <Translate id="viewer.privacy.fact1">No telemetry, no analytics, no advertising and no account with us.</Translate>
          </li>
          <li>
            <Translate id="viewer.privacy.fact2">Your pictures, your library and your edits stay on your computer.</Translate>
          </li>
          <li>
            <Translate id="viewer.privacy.fact3">
              It only connects to a LibrePhotos server you sign in to, and to OpenStreetMap when you turn on the map in
              Settings.
            </Translate>
          </li>
          <li>
            <Translate id="viewer.privacy.fact4">The LibrePhotos project receives no data from the app.</Translate>
          </li>
        </ul>
        <p className={styles.splitFoot}>
          <Link to={`${GUIDE}/privacy`}>
            <Translate id="viewer.privacy.more">Read the privacy policy</Translate>
          </Link>
        </p>
      </div>
    </section>
  );
}

type FormatGroup = { name: string; items: string; note: ReactNode };

const FORMATS: FormatGroup[] = [
  {
    name: translate({ id: "viewer.formats.photos", message: "Photos" }),
    items: "JPEG, PNG, GIF, WebP, BMP, TIFF",
    note: translate({ id: "viewer.formats.photos.note", message: "Opened directly." }),
  },
  {
    name: translate({ id: "viewer.formats.raw", message: "Camera RAW" }),
    items: translate({ id: "viewer.formats.raw.items", message: "CR2, CR3, NEF, ARW, RAF, ORF, RW2, PEF, SRW, DNG and more" }),
    note: translate({ id: "viewer.formats.raw.note", message: "Decoded by the app's own RAW decoder." }),
  },
  {
    name: "JPEG XL",
    items: "JXL",
    note: translate({ id: "viewer.formats.jxl.note", message: "Decoded by the app's own decoder." }),
  },
  {
    name: translate({ id: "viewer.formats.heic", message: "HEIC, HEIF and AVIF" }),
    items: "HEIC, HEIF, AVIF",
    note: translate({
      id: "viewer.formats.heic.note",
      message:
        "Through the system's codecs. On Windows, HEIC needs the HEIF Image Extensions and HEVC Video Extensions, and AVIF the AV1 Video Extension, from the Microsoft Store. On a Mac, AVIF needs macOS 13 or later.",
    }),
  },
  {
    name: translate({ id: "viewer.formats.videos", message: "Videos" }),
    items: "MP4, MOV",
    note: translate({ id: "viewer.formats.videos.note", message: "Played in the viewer." }),
  },
];

function Formats() {
  return (
    <section id="formats" className={clsx(home.section, home.sectionChrome)}>
      <div className="container">
        <div className={home.sectionHead}>
          <h2 className={home.h2}>
            <Translate id="viewer.formats.title">Supported formats</Translate>
          </h2>
          <p className={home.sectionLead}>
            <Translate
              id="viewer.formats.lead"
              values={{
                guide: (
                  <Link to={`${GUIDE}/viewer#opening-pictures`}>
                    <Translate id="viewer.formats.lead.link">Viewing pictures</Translate>
                  </Link>
                ),
              }}
            >
              {"The full list, with every camera brand, is in {guide}."}
            </Translate>
          </p>
        </div>
        <dl className={styles.formats}>
          {FORMATS.map((f) => (
            <div key={f.name} className={styles.format}>
              <dt>{f.name}</dt>
              <dd className={styles.formatItems}>{f.items}</dd>
              <dd className={styles.formatNote}>{f.note}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

type Download = {
  id: string;
  icon: ReactNode;
  title: string;
  body: string;
  href: string;
  cta: string;
  since?: string;
  available: boolean;
  tonal?: boolean;
};

const DOWNLOADS: Download[] = [
  {
    id: "store",
    icon: <StoreIcon />,
    title: "Microsoft Store",
    body: translate({
      id: "viewer.download.store.body",
      message: "Windows 10 and 11. Windows installs and updates it, and it needs no administrator rights.",
    }),
    href: VIEWER_STORE_URL,
    cta: STORE_CTA,
    available: true,
    tonal: true,
  },
  {
    id: "windows",
    icon: <WindowsIcon />,
    title: translate({ id: "viewer.download.windows", message: "Windows installer" }),
    body: translate({
      id: "viewer.download.windows.body",
      message:
        "64-bit Windows 10 or 11, from GitHub. The installer is not signed yet, so Windows may ask you to confirm with More info and Run anyway.",
    }),
    href: downloadUrl("viewerWindows"),
    cta: translate({ id: "viewer.download.windows.cta", message: "Download the installer" }),
    available: DESKTOP_RELEASED,
  },
  {
    id: "mac",
    icon: <AppleIcon />,
    title: translate({ id: "viewer.download.mac", message: "Mac disk image" }),
    body: translate({
      id: "viewer.download.mac.body",
      message:
        "macOS 12 or later, Apple silicon and Intel, from GitHub. The app is signed, and Apple has checked it (notarized), so macOS only asks once whether you want to open an app from the internet.",
    }),
    href: downloadUrl("viewerMac"),
    cta: translate({ id: "viewer.download.mac.cta", message: "Download for Mac" }),
    available: DESKTOP_RELEASED,
  },
  {
    id: "linux",
    icon: <LinuxIcon />,
    title: translate({ id: "viewer.download.packages", message: "Linux packages" }),
    body: translate({
      id: "viewer.download.packages.body",
      message:
        "A .deb for Ubuntu, Debian and Linux Mint, an .rpm for Fedora and openSUSE, and an AppImage for other systems, from GitHub. For Intel and AMD processors.",
    }),
    href: `${GUIDE}#on-linux`,
    cta: translate({ id: "viewer.download.packages.cta", message: "Choose your package" }),
    since: LINUX_SINCE,
    available: LINUX_RELEASED,
  },
];

function Downloads() {
  return (
    <section id="download" className={home.section}>
      <div className="container">
        <div className={home.sectionHead}>
          <h2 className={home.h2}>
            <Translate id="viewer.download.title">Download</Translate>
          </h2>
          <p className={home.sectionLead}>
            <Translate
              id="viewer.download.lead"
              values={{
                since: DESKTOP_SINCE,
                installing: <Link to={`${GUIDE}#installing-it`}>{INSTALLING_IT}</Link>,
              }}
            >
              {
                "Free and open source under the MIT license. The installer and disk image are attached to every LibrePhotos release from {since} on. {installing} has the steps and the checksums."
              }
            </Translate>
          </p>
          <p className={home.sectionLead}>
            <Translate id="viewer.download.englishOnly">
              The app is in English, German and French. Without a LibrePhotos server it does not search by what is in a picture, such
              as a dog, a beach or a person.
            </Translate>
          </p>
        </div>
        <ul className={styles.downloads}>
          {DOWNLOADS.map((d) => (
            <li key={d.id} className={styles.download} data-tonal={d.tonal ? "" : undefined}>
              <span className={styles.downloadIcon}>{d.icon}</span>
              <h3 className={home.h3}>{d.title}</h3>
              <p>{d.body}</p>
              {d.available ? (
                <Link href={d.href} className={styles.downloadCta}>
                  {d.cta}
                </Link>
              ) : (
                <span className={styles.downloadPending}>
                  <Since version={d.since ?? DESKTOP_SINCE} />
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className={styles.shotNote}>
          <Translate
            id="viewer.download.source"
            values={{
              development: (
                <Link to="/docs/development/desktop">
                  <Translate id="viewer.download.source.development">Development: Desktop app</Translate>
                </Link>
              ),
              source: (
                <Link href={SOURCE_URL}>
                  <Translate id="viewer.download.source.code">source code</Translate>
                </Link>
              ),
            }}
          >
            {"To build the app yourself, see {development} and the {source}."}
          </Translate>
        </p>
      </div>
    </section>
  );
}

type Question = { q: string; a: ReactNode };

const FAQ: Question[] = [
  {
    q: translate({ id: "viewer.faq.server", message: "Do I need a LibrePhotos server?" }),
    a: translate({
      id: "viewer.faq.server.answer",
      message:
        "Not for viewing, editing details, or searching by file name, folder, date, camera, caption and keyword. You need one to search by what is in a picture or who is in it, and for backup.",
    }),
  },
  {
    q: translate({ id: "viewer.faq.copy", message: "Does it copy or move my pictures?" }),
    a: translate({
      id: "viewer.faq.copy.answer",
      message:
        "No. The library reads your folders where they are, and removing a folder from the library leaves the files alone. By default your edits go into a small sidecar file next to each picture, and the picture itself is not changed.",
    }),
  },
  {
    q: translate({ id: "viewer.faq.pixels", message: "Can it edit the pixels, such as crop or exposure?" }),
    a: translate({
      id: "viewer.faq.pixels.answer",
      message:
        "No. It changes a picture's details: favourite, rating, caption, keywords and date taken. The only change to the picture itself is rotation: JPEG and TIFF files by their orientation tag, PNG and BMP files saved again without loss. Videos cannot be edited yet.",
    }),
  },
  {
    q: translate({ id: "viewer.faq.default", message: "Will it become my default photo viewer?" }),
    a: (
      <Translate
        id="viewer.faq.default.answer"
        values={{
          setDefault: (
            <strong>
              <Translate id="viewer.faq.default.setDefault">Set as default photo viewer</Translate>
            </strong>
          ),
          getInfo: (
            <strong>
              <Translate id="viewer.faq.default.getInfo">Get Info</Translate>
            </strong>
          ),
          installing: <Link to={`${GUIDE}#installing-it`}>{INSTALLING_IT}</Link>,
        }}
      >
        {
          "Only if you choose it. Installing never changes which app opens your pictures. On Windows, choose {setDefault} in the viewer's menu; on a Mac, use {getInfo} in Finder. {installing} has the steps."
        }
      </Translate>
    ),
  },
  {
    q: translate({ id: "viewer.faq.heic", message: "Why does a HEIC or AVIF picture not open on Windows?" }),
    a: translate({
      id: "viewer.faq.heic.answer",
      message:
        "The app shows these through the Windows image codecs. HEIC needs the HEIF Image Extensions and the HEVC Video Extensions, and AVIF the AV1 Video Extension, all from the Microsoft Store. Many PCs come with them.",
    }),
  },
  {
    q: translate({ id: "viewer.faq.finished", message: "Is it finished?" }),
    a: translate({
      id: "viewer.faq.finished.answer",
      message:
        "It is a preview: what it does and how it looks can still change. Your edits are in standard XMP sidecars, so other apps can read them whatever happens to this one.",
    }),
  },
  {
    q: translate({ id: "viewer.faq.cost", message: "What does it cost?" }),
    a: translate({
      id: "viewer.faq.cost.answer",
      message:
        "Nothing. It is free, open source software under the MIT license, with no subscription and no ads. LibrePhotos is independent and funded by the people who use it; sponsoring the project keeps it that way.",
    }),
  },
];

function Faq() {
  return (
    <section id="faq" className={clsx(home.section, home.sectionChrome)}>
      <div className="container">
        <div className={home.sectionHead}>
          <h2 className={home.h2}>
            <Translate id="viewer.faq.title">Questions</Translate>
          </h2>
          <p className={home.sectionLead}>
            <Translate
              id="viewer.faq.lead"
              values={{
                guide: (
                  <Link to={GUIDE}>
                    <Translate id="viewer.faq.lead.link">desktop app guide</Translate>
                  </Link>
                ),
              }}
            >
              {"More answers are in the {guide}."}
            </Translate>
          </p>
        </div>
        <div className={styles.faq}>
          {FAQ.map((item) => (
            <details key={item.q} className={styles.faqItem}>
              <summary>{item.q}</summary>
              <div className={styles.faqAnswer}>{item.a}</div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Viewer(): ReactNode {
  return (
    <Layout
      title={translate({ id: "viewer.title", message: "LibrePhotos Viewer for Windows and Mac" })}
      description={translate({
        id: "viewer.description",
        message:
          "LibrePhotos Viewer is a free, open source picture viewer and library for Windows and macOS. Camera RAW with its own decoder, HEIC and AVIF, XMP sidecars that digiKam and darktable read, a timeline of your own folders and search. No account, no import, no cloud.",
      })}
    >
      <Hero />
      <main>
        <Features />
        <Server />
        <Privacy />
        <Formats />
        <Downloads />
        <Faq />
      </main>
    </Layout>
  );
}
