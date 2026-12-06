import React, { type ReactNode } from "react";
import { useLocation } from "@docusaurus/router";
import useBaseUrl from "@docusaurus/useBaseUrl";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme-original/Layout";
import type { Props } from "@theme/Layout";
import EnglishFallback from "@site/src/components/EnglishFallback";
import { isEnglishPage } from "@site/src/i18n/englishPages";

export default function LayoutWrapper(props: Props): ReactNode {
  const { pathname } = useLocation();
  const base = useBaseUrl("/");
  const { i18n } = useDocusaurusContext();
  const path = pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
  if (i18n.currentLocale === i18n.defaultLocale || !isEnglishPage(i18n.currentLocale, path)) {
    return <Layout {...props} />;
  }
  return (
    <Layout {...props}>
      <EnglishFallback kind={path.startsWith("blog") ? "blog" : "untranslated"} inContainer>
        {props.children}
      </EnglishFallback>
    </Layout>
  );
}
