import React, { type ReactNode } from "react";
import clsx from "clsx";
import Translate, { translate } from "@docusaurus/Translate";
import Layout from "@theme/Layout";
import Chooser from "@site/src/components/WhichProgram/Chooser";
import Diagram from "@site/src/components/WhichProgram/Diagram";
import Overview from "@site/src/components/WhichProgram/Overview";
import home from "./index.module.css";
import styles from "./download.module.css";

export default function Download(): ReactNode {
  return (
    <Layout
      title={translate({ id: "download.title", message: "Download: which program do I need?" })}
      description={translate({
        id: "download.description",
        message:
          "LibrePhotos for Windows, Mac and Linux, LibrePhotos Viewer, the phone and Docker compared. Answer two or three short questions and get the right download for your computer.",
      })}
    >
      <main>
        <section className={styles.chooser}>
          <div className="container">
            <h1 className={styles.title}>
              <Translate id="download.heading">Which program do I need?</Translate>
            </h1>
            <p className={home.sectionLead}>
              <Translate id="download.lead">Two or three short questions, then you get the right download.</Translate>
            </p>
            <Chooser />
          </div>
        </section>
        <section id="together" className={clsx(home.section, home.sectionChrome)}>
          <div className="container">
            <h2 className={clsx(home.h2, styles.sectionTitle)}>
              <Translate id="download.together">How the programs belong together</Translate>
            </h2>
            <Diagram />
          </div>
        </section>
        <section id="overview" className={home.section}>
          <div className="container">
            <h2 className={clsx(home.h2, styles.sectionTitle)}>
              <Translate id="download.overview">All programs at a glance</Translate>
            </h2>
            <Overview />
          </div>
        </section>
      </main>
    </Layout>
  );
}
