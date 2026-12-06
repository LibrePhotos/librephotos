import React, { type ReactNode } from "react";
import Link from "@docusaurus/Link";
import Translate from "@docusaurus/Translate";
import releases from "@site/src/data/releases.json";
import styles from "./landing.module.css";

const POST_LANGUAGE = "en";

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
  const latest = releases.releases.find((r) => r.highlights.length > 0);
  if (!latest) {
    return null;
  }
  return (
    <div className={styles.whatsNew}>
      <p className={styles.whatsNewLabel}>
        <Translate id="whatsNew.label" values={{ release: latest.release }}>
          {"New in {release}"}
        </Translate>
      </p>
      <h2 className={styles.whatsNewTitle} lang={POST_LANGUAGE}>
        {headline(latest.title, latest.release)}
      </h2>
      <p className={styles.whatsNewLead} lang={POST_LANGUAGE}>
        {latest.summary}
      </p>
      <ul className={styles.whatsNewList}>
        {latest.highlights.map((h) => (
          <li key={h.id}>
            <Link to={h.learn_more} className={styles.whatsNewCard}>
              {h.audience === "admin" && (
                <span className={styles.whatsNewAudience}>
                  <Translate id="whatsNew.admins">For admins</Translate>
                </span>
              )}
              <strong lang={POST_LANGUAGE}>{h.title}</strong>
              <span lang={POST_LANGUAGE}>{h.body}</span>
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
