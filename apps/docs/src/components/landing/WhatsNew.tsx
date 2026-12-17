import React, { type ReactNode } from "react";
import Link from "@docusaurus/Link";
import Translate from "@docusaurus/Translate";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import releases from "@site/src/data/releases.json";
import type { TranslatedItem } from "@site/src/data/releases";
import styles from "./landing.module.css";

type Release = (typeof releases.releases)[number];
type ReleaseText = { title: string; summary: string; highlights: readonly TranslatedItem[] };

function inLanguage(release: Release, locale: string) {
  const translations: Partial<Record<string, ReleaseText>> = release.translations;
  const text = translations[locale];
  const byId = new Map(text?.highlights.map((item) => [item.id, item]));
  if (!text || !release.highlights.every((item) => byId.has(item.id))) {
    return { lang: "en", title: release.title, summary: release.summary, highlights: release.highlights };
  }
  return {
    lang: locale,
    title: text.title,
    summary: text.summary,
    highlights: release.highlights.map((item) => ({ ...item, ...byId.get(item.id) })),
  };
}

/** The release title without its "1.3.0: " prefix, which the label above it already says. */
function headline(title: string, release: string): string {
  return title.startsWith(`${release}: `) ? title.slice(release.length + 2) : title;
}

/**
 * "New in <release>": the highlights of the newest release post that has any, from
 * src/data/releases.json (generated from the blog front matter by scripts/build-releases.mjs). A
 * fix release such as 1.5.1 lists none, and then the release before it is shown rather than an
 * empty section.
 */
export default function WhatsNew(): ReactNode {
  const { i18n } = useDocusaurusContext();
  const latest = releases.releases.find((r) => r.highlights.length > 0);
  if (!latest) {
    return null;
  }
  const text = inLanguage(latest, i18n.currentLocale);
  return (
    <div className={styles.whatsNew}>
      <p className={styles.whatsNewLabel}>
        <Translate id="whatsNew.label" values={{ release: latest.release }}>
          {"New in {release}"}
        </Translate>
      </p>
      <h2 className={styles.whatsNewTitle} lang={text.lang}>
        {headline(text.title, latest.release)}
      </h2>
      <p className={styles.whatsNewLead} lang={text.lang}>
        {text.summary}
      </p>
      <ul className={styles.whatsNewList}>
        {text.highlights.map((h) => (
          <li key={h.id}>
            <Link to={h.learn_more} className={styles.whatsNewCard}>
              {h.audience === "admin" && (
                <span className={styles.whatsNewAudience}>
                  <Translate id="whatsNew.admins">For admins</Translate>
                </span>
              )}
              <strong lang={text.lang}>{h.title}</strong>
              <span lang={text.lang}>{h.body}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className={styles.whatsNewLinks}>
        <Link to={latest.permalink}>
          <Translate id="whatsNew.readNotes" values={{ release: latest.release }}>
            {"Read the {release} release notes →"}
          </Translate>
        </Link>
        <Link to="/blog">
          <Translate id="whatsNew.allReleases">All releases</Translate>
        </Link>
      </p>
    </div>
  );
}
