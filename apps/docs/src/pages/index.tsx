import React, { type ReactNode } from "react";
import clsx from "clsx";
import Link from "@docusaurus/Link";
import Translate, { translate } from "@docusaurus/Translate";
import useBaseUrl from "@docusaurus/useBaseUrl";
import Layout from "@theme/Layout";
import ThemedImage from "@theme/ThemedImage";
import { shotInfo } from "@site/src/components/Screenshot/manifest";
import { shotPath } from "@site/src/data/shots";
import GoalLinks from "@site/src/components/WhichProgram/GoalLinks";
import { DOCKER_GUIDE } from "@site/src/components/WhichProgram/results";
import { CHOOSER_PATH } from "@site/src/data/whichProgram";
import Tour from "@site/src/components/landing/Tour";
import WhatsNew from "@site/src/components/landing/WhatsNew";
import { Sponsor, SPONSORS_URL } from "@site/src/components/landing/Sponsor";
import landing from "@site/src/components/landing/landing.module.css";

import styles from "./index.module.css";


// Who took the sample photos in the screenshots, kept next to them.
const CREDITS_URL = "https://github.com/LibrePhotos/librephotos/blob/dev/apps/docs/static/img/shots/CREDITS.md";
const DEMO_URL = "https://demo.librephotos.app/";
const GOALS_LABEL = "goals";

/**
 * The timeline as the app shows it, in the theme the page is read in. Lazy on purpose: the server
 * renders both themes' images and hides one, and a lazy image that is hidden is never fetched.
 */
function HeroShot() {
  const shot = shotInfo("timeline");
  const light = useBaseUrl(shotPath(shot.id, "light"));
  const dark = useBaseUrl(shotPath(shot.id, "dark"));
  return (
    <div className={styles.heroArt}>
      <div className={styles.shotFrame}>
        <ThemedImage
          sources={{ light, dark }}
          alt={shot.alt}
          width={shot.width}
          height={shot.height}
          loading="lazy"
          decoding="async"
        />
      </div>
    </div>
  );
}

function Hero() {
  return (
    <header className={styles.hero}>
      <div className={clsx("container", styles.heroInner)}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>
            <Translate id="home.hero.eyebrow">Self-hosted · Open source · MIT licensed</Translate>
          </p>
          <h1 className={styles.title}>
            <Translate id="home.hero.title">The photo library that stays on your machine.</Translate>
          </h1>
          <p className={styles.lead}>
            <Translate id="home.hero.lead">
              LibrePhotos scans the folders you already have, finds the faces, places and events in them, and makes
              everything searchable. Nothing is sent to a third party. Not a photo, not a byte of metadata.
            </Translate>
          </p>
          <div className={styles.actions}>
            <Link className={clsx(styles.button, styles.buttonFilled)} to={CHOOSER_PATH}>
              <Translate id="home.hero.get">Get LibrePhotos</Translate>
            </Link>
            <a className={clsx(styles.button, styles.buttonDefault)} href={DEMO_URL}>
              <Translate id="home.hero.demo">Try the demo</Translate>
            </a>
          </div>
          <p id={GOALS_LABEL} className={styles.goalsLabel}>
            <Translate id="home.hero.goals">Or start with what you want to do:</Translate>
          </p>
          <GoalLinks labelledBy={GOALS_LABEL} />
          <p className={styles.heroNote}>
            <Translate
              id="home.hero.note"
              values={{
                docker: (
                  <Link to={DOCKER_GUIDE}>
                    <Translate id="home.hero.docker">Docker, Unraid and Kubernetes</Translate>
                  </Link>
                ),
                sponsoring: (
                  <Link href={SPONSORS_URL}>
                    <Translate id="home.hero.sponsoring">sponsoring</Translate>
                  </Link>
                ),
              }}
            >
              {"For Windows, Mac, and servers with {docker}. Independent and funded by the people who use it: {sponsoring} keeps it that way."}
            </Translate>
          </p>
        </div>
        <HeroShot />
      </div>
    </header>
  );
}

function WhatsNewSection() {
  return (
    <section id="new" className={styles.section}>
      <div className="container">
        <WhatsNew />
      </div>
    </section>
  );
}

function TourSection() {
  return (
    <section id="tour" className={clsx(styles.section, styles.sectionChrome)}>
      <div className="container">
        <div className={styles.sectionHead}>
          <h2 className={styles.h2}>
            <Translate id="home.tour.title">A look around</Translate>
          </h2>
          <p className={styles.sectionLead}>
            <Translate id="home.tour.lead">A sample library. The screenshots follow the theme you are reading in.</Translate>
          </p>
        </div>
        <Tour />
        <p className={landing.credits}>
          <Translate
            id="home.tour.credits"
            values={{
              credits: (
                <Link href={CREDITS_URL}>
                  <Translate id="home.tour.credits.link">credits</Translate>
                </Link>
              ),
            }}
          >
            {"Sample photos from Unsplash and others, see the {credits}."}
          </Translate>
        </p>
      </div>
    </section>
  );
}

type Path = { title: string; body: string; to: string; cta: string; icon: ReactNode };

/** Outline icons in the app's style (Tabler, stroke 1.75). */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const PATHS: Path[] = [
  {
    title: translate({ id: "home.start.install", message: "Install" }),
    body: translate({
      id: "home.start.install.body",
      message: "Two or three short questions, and you have the right program for your computer.",
    }),
    to: CHOOSER_PATH,
    cta: translate({ id: "home.start.install.cta", message: "Which program do I need?" }),
    icon: (
      <Icon>
        <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M7 11l5 5 5-5M12 4v12" />
      </Icon>
    ),
  },
  {
    title: translate({ id: "home.start.firstSteps", message: "First steps" }),
    body: translate({
      id: "home.start.firstSteps.body",
      message: "Point LibrePhotos at your photos, run the first scan, and set up accounts for the rest of the household.",
    }),
    to: "/docs/user-guide/first-steps",
    cta: translate({ id: "home.start.firstSteps.cta", message: "After the first login" }),
    icon: (
      <Icon>
        <path d="M15 8h.01M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" />
        <path d="m3 16 5-5c.928-.893 2.072-.893 3 0l5 5" />
        <path d="m14 14 1-1c.928-.893 2.072-.893 3 0l3 3" />
      </Icon>
    ),
  },
  {
    title: translate({ id: "home.start.contribute", message: "Contribute" }),
    body: translate({
      id: "home.start.contribute.body",
      message:
        "Get a development environment running, learn how the backend and frontend fit together, and send a pull request.",
    }),
    to: "/docs/development",
    cta: translate({ id: "home.start.contribute.cta", message: "Development setup" }),
    icon: (
      <Icon>
        <path d="m7 8-4 4 4 4M17 8l4 4-4 4M14 4l-4 16" />
      </Icon>
    ),
  },
];

function StartHere() {
  return (
    <section className={styles.section}>
      <div className="container">
        <div className={styles.sectionHead}>
          <h2 className={styles.h2}>
            <Translate id="home.start.title">Start here</Translate>
          </h2>
          <p className={styles.sectionLead}>
            <Translate id="home.start.lead">Three doors into the documentation, depending on what you came for.</Translate>
          </p>
        </div>
        <div className={styles.pathGrid}>
          {PATHS.map((p) => (
            <Link key={p.title} to={p.to} className={styles.pathCard}>
              <span className={styles.pathIcon}>{p.icon}</span>
              <h3 className={styles.h3}>{p.title}</h3>
              <p>{p.body}</p>
              <span className={styles.pathCta}>
                {p.cta}
                <ChevronIcon />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function ChevronIcon() {
  return (
    <svg
      className={styles.chevron}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

const TOOLS: { name: string; role: string; href: string }[] = [
  {
    name: "libvips",
    role: translate({ id: "home.tools.libvips", message: "image conversion" }),
    href: "https://github.com/libvips/libvips",
  },
  { name: "FFmpeg", role: translate({ id: "home.tools.ffmpeg", message: "video" }), href: "https://github.com/FFmpeg/FFmpeg" },
  {
    name: "ExifTool",
    role: translate({ id: "home.tools.exiftool", message: "metadata" }),
    href: "https://github.com/exiftool/exiftool",
  },
  {
    name: "InsightFace",
    role: translate({ id: "home.tools.insightface", message: "face detection" }),
    href: "https://github.com/deepinsight/insightface",
  },
  {
    name: "OpenCLIP",
    role: translate({ id: "home.tools.openclip", message: "tags and semantic search" }),
    href: "https://github.com/mlfoundations/open_clip",
  },
  {
    name: "LFM2-VL",
    role: translate({ id: "home.tools.lfm2vl", message: "captions" }),
    href: "https://huggingface.co/LiquidAI/LFM2-VL-450M",
  },
  {
    name: "ONNX Runtime",
    role: translate({ id: "home.tools.onnxruntime", message: "runs the models" }),
    href: "https://onnxruntime.ai/",
  },
  {
    name: "Nominatim",
    role: translate({ id: "home.tools.nominatim", message: "reverse geocoding" }),
    href: "https://nominatim.openstreetmap.org/",
  },
];

const COMMUNITY: { title: string; body: string; href: string }[] = [
  {
    title: "GitHub",
    body: translate({ id: "home.community.github", message: "Source code, issues and pull requests." }),
    href: "https://github.com/LibrePhotos/librephotos",
  },
  {
    title: "Discord",
    body: translate({ id: "home.community.discord", message: "Ask questions and talk to other users." }),
    href: "https://discord.com/invite/xwRvtSDGWb",
  },
  {
    title: translate({ id: "home.community.releaseNotes", message: "Release notes" }),
    body: translate({ id: "home.community.releaseNotes.body", message: "What changed in each release." }),
    href: "/blog",
  },
  {
    title: "Weblate",
    body: translate({ id: "home.community.weblate", message: "Translate the interface into your language." }),
    href: "https://hosted.weblate.org/engage/librephotos/",
  },
];

function BuiltOnAndCommunity() {
  return (
    <section className={clsx(styles.section, styles.sectionTight)}>
      <div className="container">
        <div className={styles.builtOn}>
          <h2 className={clsx(styles.h2, styles.builtOnTitle)}>
            <Translate id="home.tools.title">Built on open tools</Translate>
          </h2>
          <ul className={styles.toolList}>
            {TOOLS.map((t) => (
              <li key={t.name}>
                <Link href={t.href} className={styles.tool}>
                  <span className={styles.toolName}>{t.name}</span>
                  <span className={styles.toolRole}>{t.role}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className={styles.builtOn}>
          <h2 className={clsx(styles.h2, styles.builtOnTitle)}>
            <Translate id="home.community.title">Join in</Translate>
          </h2>
          <ul className={styles.communityList}>
            {COMMUNITY.map((c) => (
              <li key={c.title}>
                <Link href={c.href} className={styles.communityLink}>
                  <span className={styles.communityTitle}>{c.title}</span>
                  <span className={styles.communityBody}>{c.body}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export default function Home(): ReactNode {
  return (
    <Layout
      title={translate({ id: "home.title", message: "Self-hosted photo management" })}
      description={translate({
        id: "home.description",
        message:
          "LibrePhotos is a self-hosted, open source photo management service. Faces, places, events and semantic search, with every photo and every byte of metadata staying on your own machine.",
      })}
    >
      <Hero />
      <main>
        <WhatsNewSection />
        <TourSection />
        <StartHere />
        <Sponsor />
        <BuiltOnAndCommunity />
      </main>
    </Layout>
  );
}
