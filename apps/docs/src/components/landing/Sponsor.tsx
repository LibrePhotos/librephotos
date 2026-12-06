import React, { type ReactNode } from "react";
import Link from "@docusaurus/Link";
import Translate from "@docusaurus/Translate";
import useBaseUrl from "@docusaurus/useBaseUrl";
import landing from "@site/src/components/landing/landing.module.css";
import styles from "@site/src/pages/index.module.css";

export const SPONSORS_URL = "https://github.com/sponsors/derneuere";
const PAYPAL_URL = "https://www.paypal.com/donate/?hosted_button_id=5JWVM2UR4LM96";
const MAINTAINER_URL = "https://github.com/derneuere";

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

function Maintainer() {
  const photo = useBaseUrl("/img/maintainer/niaz.webp");
  return (
    <figure className={landing.maintainer}>
      <img src={photo} alt="Niaz Faridani-Rad" width={72} height={72} className={landing.maintainerPhoto} />
      <figcaption>
        <strong>Niaz Faridani-Rad</strong>
        <span>
          <Translate
            id="sponsor.maintainer"
            values={{ uhuru: <Link href="https://github.com/savvasdalkitsis/uhuruphotos-android">UhuruPhotos</Link> }}
          >
            {"Maintainer of LibrePhotos and {uhuru}"}
          </Translate>
          {" · "}
          <Link href={MAINTAINER_URL}>@derneuere</Link>
        </span>
      </figcaption>
    </figure>
  );
}

export function Sponsor() {
  return (
    <section id="sponsor" className={styles.section}>
      <div className="container">
        <div className={landing.sponsor}>
          <div>
            <p className={styles.eyebrow}>
              <Translate id="sponsor.eyebrow">Support the project</Translate>
            </p>
            <h2 className={styles.h2}>
              <Translate id="sponsor.title">Independent, and funded by the people who use it.</Translate>
            </h2>
            <Maintainer />
            <p className={styles.sectionLead}>
              <Translate id="sponsor.lead.who">
                Hi, I'm Niaz. Since 2025 I've written more than half of everything that went into LibrePhotos, and I
                cut every release since 1.0. There are no investors and no ads behind it, and nothing sells your data:
                LibrePhotos is paid for by the people who use it, and it answers only to them.
              </Translate>
            </p>
            <p className={styles.sectionLead}>
              <Translate id="sponsor.lead.why">
                Sponsoring pays for my time on releases, the hardware the models are tested on and the servers behind
                the demo and these docs. If LibrePhotos replaces a cloud subscription for you, putting a part of that
                toward it keeps it independent.
              </Translate>
            </p>
            <ul className={landing.sponsorFacts}>
              <li>
                <strong>MIT</strong>
                <Translate id="sponsor.fact.mit">licensed, forever</Translate>
              </li>
              <li>
                <strong>0</strong>
                <Translate id="sponsor.fact.trackers">trackers, and nothing is sent home without your yes</Translate>
              </li>
              <li>
                <strong>0</strong>
                <Translate id="sponsor.fact.investors">investors</Translate>
              </li>
            </ul>
          </div>
          <div className={landing.sponsorCards}>
            <Link href={SPONSORS_URL} className={landing.sponsorCard} data-tonal="">
              <span className={landing.sponsorIcon}>
                <Icon>
                  <path d="M19.5 12.572 12 20l-7.5-7.428A5 5 0 1 1 12 6.006a5 5 0 1 1 7.5 6.572" />
                </Icon>
              </span>
              <span>
                <strong>
                  <Translate id="sponsor.github">Sponsor me on GitHub</Translate>
                </strong>
                <span>
                  <Translate id="sponsor.github.body">Monthly, from a few euros. Your name goes in the release notes.</Translate>
                </span>
              </span>
            </Link>
            <Link href={PAYPAL_URL} className={landing.sponsorCard}>
              <span className={landing.sponsorIcon}>
                <Icon>
                  <path d="M3 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 10h18M7 15h.01M11 15h2" />
                </Icon>
              </span>
              <span>
                <strong>
                  <Translate id="sponsor.paypal">Donate with PayPal</Translate>
                </strong>
                <span>
                  <Translate id="sponsor.paypal.body">A one-time thank you, no GitHub account needed.</Translate>
                </span>
              </span>
            </Link>
            <Link to="/docs/development" className={landing.sponsorCard}>
              <span className={landing.sponsorIcon}>
                <Icon>
                  <path d="m7 8-4 4 4 4M17 8l4 4-4 4M14 4l-4 16" />
                </Icon>
              </span>
              <span>
                <strong>
                  <Translate id="sponsor.contribute">Contribute code or translations</Translate>
                </strong>
                <span>
                  <Translate id="sponsor.contribute.body">Every pull request and Weblate string helps just as much.</Translate>
                </span>
              </span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
