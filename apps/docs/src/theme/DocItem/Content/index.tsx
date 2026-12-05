import React, { type ReactNode } from "react";
import Head from "@docusaurus/Head";
import Translate from "@docusaurus/Translate";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { useDoc } from "@docusaurus/plugin-content-docs/client";
import Admonition from "@theme/Admonition";
import Content from "@theme-original/DocItem/Content";
import type { Props } from "@theme/DocItem/Content";
import { isEnglishOnlyDoc, isTranslatedSource } from "@site/src/i18n/docSource";

function EnglishOnlyNote({ developerDoc }: { developerDoc: boolean }): ReactNode {
  return (
    <Admonition type="info">
      {developerDoc ? (
        <Translate id="docs.englishOnly.development">
          This part is for developers and is only available in English.
        </Translate>
      ) : (
        <Translate id="docs.englishOnly.untranslated">
          This page is not translated yet. Here is the English version.
        </Translate>
      )}
    </Admonition>
  );
}

export default function ContentWrapper(props: Props): ReactNode {
  const { metadata } = useDoc();
  const { i18n } = useDocusaurusContext();
  if (i18n.currentLocale === i18n.defaultLocale || isTranslatedSource(metadata.source)) {
    return <Content {...props} />;
  }
  return (
    <>
      <Head>
        <meta name="robots" content="noindex" />
      </Head>
      <EnglishOnlyNote developerDoc={isEnglishOnlyDoc(metadata.id)} />
      <div lang={i18n.defaultLocale}>
        <Content {...props} />
      </div>
    </>
  );
}
