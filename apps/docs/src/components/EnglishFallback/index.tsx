import React, { type ReactNode } from "react";
import clsx from "clsx";
import Head from "@docusaurus/Head";
import Translate from "@docusaurus/Translate";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { useAlternatePageUtils } from "@docusaurus/theme-common/internal";
import Admonition from "@theme/Admonition";

export type FallbackKind = "untranslated" | "development" | "blog";

function Note({ kind }: { kind: FallbackKind }): ReactNode {
  if (kind === "development") {
    return (
      <Translate id="docs.englishOnly.development">
        This part is for developers and is only available in English.
      </Translate>
    );
  }
  if (kind === "blog") {
    return <Translate id="englishOnly.blog">The blog is only available in English.</Translate>;
  }
  return (
    <Translate id="docs.englishOnly.untranslated">
      This page is not translated yet. Here is the English version.
    </Translate>
  );
}

export default function EnglishFallback({
  kind,
  inContainer = false,
  children,
}: {
  kind: FallbackKind;
  inContainer?: boolean;
  children: ReactNode;
}): ReactNode {
  const { i18n } = useDocusaurusContext();
  const { createUrl } = useAlternatePageUtils();
  if (i18n.currentLocale === i18n.defaultLocale) {
    return children;
  }
  return (
    <>
      <Head>
        <meta name="robots" content="noindex" />
        <link rel="canonical" href={createUrl({ locale: i18n.defaultLocale, fullyQualified: true })} />
      </Head>
      <div className={clsx(inContainer && "container margin-top--md")}>
        <Admonition type="info">
          <Note kind={kind} />
        </Admonition>
      </div>
      <div lang={i18n.defaultLocale}>{children}</div>
    </>
  );
}
