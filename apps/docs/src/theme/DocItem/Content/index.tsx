import React, { type ReactNode } from "react";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { useDoc } from "@docusaurus/plugin-content-docs/client";
import Content from "@theme-original/DocItem/Content";
import type { Props } from "@theme/DocItem/Content";
import EnglishFallback from "@site/src/components/EnglishFallback";
import { isEnglishOnlyDoc, isTranslatedSource } from "@site/src/i18n/docSource";

export default function ContentWrapper(props: Props): ReactNode {
  const { metadata } = useDoc();
  const { i18n } = useDocusaurusContext();
  if (i18n.currentLocale === i18n.defaultLocale || isTranslatedSource(metadata.source)) {
    return <Content {...props} />;
  }
  return (
    <EnglishFallback kind={isEnglishOnlyDoc(metadata.id) ? "development" : "untranslated"}>
      <Content {...props} />
    </EnglishFallback>
  );
}
