import React, { type ReactNode } from "react";
import clsx from "clsx";
import Link from "@docusaurus/Link";
import Translate, { translate } from "@docusaurus/Translate";
import Layout from "@theme/Layout";
import { CHOOSER_PATH } from "@site/src/data/whichProgram";
import { ChevronIcon, GROUPS } from "./_shared/groups";
import styles from "./use-cases.module.css";

type NotFor = { title: string; body: string; detail: ReactNode };

const NOT_FOR: NotFor[] = [
  {
    title: translate({ id: "useCases.notFor.phones", message: "Phone-first households" }),
    body: translate({
      id: "useCases.notFor.phones.body",
      message:
        "If what you need most is automatic backup from every phone in the family, LibrePhotos does not have a released app of its own for that yet.",
    }),
    detail: (
      <Translate
        id="useCases.notFor.phones.detail"
        values={{
          mobile: (
            <Link to="/docs/user-guide/mobile">
              <Translate id="useCases.notFor.phones.detail.link">Mobile apps</Translate>
            </Link>
          ),
        }}
      >
        {"The official app is not published, and the third-party UhuruPhotos app for Android is in beta. See {mobile}."}
      </Translate>
    ),
  },
  {
    title: translate({ id: "useCases.notFor.organisations", message: "Schools, newsrooms and companies" }),
    body: translate({
      id: "useCases.notFor.organisations.body",
      message:
        "Organisations that need several editors on one collection, roles beyond admin and user, two-factor sign-in or storage quotas will miss them today.",
    }),
    detail: (
      <Translate
        id="useCases.notFor.organisations.detail"
        values={{
          issue: <Link href="https://github.com/LibrePhotos/librephotos/issues/395">#395</Link>,
          archivists: (
            <Link to="/use-cases/archivists">
              <Translate id="useCases.notFor.organisations.detail.link">archivists page</Translate>
            </Link>
          ),
        }}
      >
        {
          "Every photo has one owner ({issue}). A club archive run from one shared account can work; see the {archivists}."
        }
      </Translate>
    ),
  },
  {
    title: translate({ id: "useCases.notFor.e2e", message: "End-to-end encryption" }),
    body: translate({
      id: "useCases.notFor.e2e.body",
      message:
        "The server reads your photos to make thumbnails, find faces and search them, so whoever runs the server can see them.",
    }),
    detail: translate({
      id: "useCases.notFor.e2e.detail",
      message: "LibrePhotos has no end-to-end encryption. Run it on hardware you trust.",
    }),
  },
];

export default function UseCases(): ReactNode {
  return (
    <Layout
      title={translate({ id: "useCases.title", message: "Use cases" })}
      description={translate({
        id: "useCases.description",
        message:
          "Who LibrePhotos is for: photographers, archivists and family historians, families, and self-hosters. What it does for each group today, and who it is not for yet.",
      })}
    >
      <header className={styles.hero}>
        <div className={clsx("container", styles.heroInner, styles.heroInnerSingle)}>
          <div className={styles.heroCopyWide}>
            <p className={styles.eyebrow}>
              <Translate id="useCases.eyebrow">Use cases</Translate>
            </p>
            <h1 className={styles.title}>
              <Translate id="useCases.heading">Who LibrePhotos is for, and what it does for them today.</Translate>
            </h1>
            <p className={styles.lead}>
              <Translate id="useCases.lead">
                LibrePhotos is a self-hosted photo server for the library you already have. These pages look at it from
                four kinds of people who use it, with the problems they bring, the features that answer them, and the
                things it does not do yet.
              </Translate>
            </p>
          </div>
        </div>
      </header>
      <main>
        <section className={clsx(styles.section, styles.sectionTight)}>
          <div className="container">
            <div className={styles.groupGrid}>
              {GROUPS.map((g) => (
                <Link key={g.slug} to={`/use-cases/${g.slug}`} className={styles.groupCard}>
                  <span className={styles.groupIcon}>{g.icon}</span>
                  <h2 className={styles.h3}>{g.name}</h2>
                  <p>{g.summary}</p>
                  <ul className={styles.groupPoints}>
                    {g.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                  <span className={styles.groupCta}>
                    <Translate id="useCases.groupCta" values={{ group: g.audience }}>
                      {"LibrePhotos for {group}"}
                    </Translate>
                    <ChevronIcon className={styles.chevron} />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
        <section className={clsx(styles.section, styles.sectionChrome)}>
          <div className="container">
            <div className={styles.sectionHead}>
              <h2 className={styles.h2}>
                <Translate id="useCases.notFor.title">Who it is not for yet</Translate>
              </h2>
              <p className={styles.sectionLead}>
                <Translate id="useCases.notFor.lead">
                  Saying so now saves you a migration later. Each of these may change; the issue tracker and the release
                  notes say when.
                </Translate>
              </p>
            </div>
            <div className={styles.notForGrid}>
              {NOT_FOR.map((n) => (
                <div key={n.title} className={styles.notForCard}>
                  <h3 className={styles.h3}>{n.title}</h3>
                  <p>{n.body}</p>
                  <p>{n.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className={styles.section}>
          <div className={clsx("container", styles.start)}>
            <div>
              <h2 className={styles.h2}>
                <Translate id="useCases.unsure.title">Not sure yet?</Translate>
              </h2>
              <p className={styles.sectionLead}>
                <Translate id="useCases.unsure.lead">
                  The feature comparison puts LibrePhotos next to fifteen other photo apps, feature by feature, with
                  what each one does not have.
                </Translate>
              </p>
            </div>
            <div className={styles.actions}>
              <Link className={clsx(styles.button, styles.buttonFilled)} to="/docs/user-guide/features">
                <Translate id="useCases.unsure.compare">Compare features</Translate>
              </Link>
              <Link className={clsx(styles.button, styles.buttonDefault)} to={CHOOSER_PATH}>
                <Translate id="useCases.unsure.install">Install LibrePhotos</Translate>
              </Link>
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}
