import React, { type ReactNode } from "react";
import Link from "@docusaurus/Link";
import Translate, { translate } from "@docusaurus/Translate";
import { downloadUrl, VIEWER_STORE_URL } from "@site/src/data/downloads";
import { DOCKER_GUIDE, LINUX_GUIDE, PHONE_GUIDE, VIEWER_PAGE, type ResultLink } from "./results";
import styles from "./styles.module.css";

type Program = {
  id: string;
  name: string;
  purpose: string;
  finds: string;
  runsOn: string;
  language: string;
  links: ResultLink[];
};

function programs(): Program[] {
  const sameAsLibrePhotos = translate({ id: "download.overview.same", message: "The same as LibrePhotos" });
  return [
    {
      id: "librephotos",
      name: "LibrePhotos",
      purpose: translate({
        id: "download.overview.server.purpose",
        message: "Finds your photos again, and shows them in the browser.",
      }),
      finds: translate({
        id: "download.overview.server.finds",
        message: "What is in a picture, places, dates and file names. People too, once you have given them a name.",
      }),
      runsOn: translate({
        id: "download.overview.server.runsOn",
        message:
          "Windows 10 and 11 (64-bit), and Macs with an Apple chip and macOS 14 or newer. There it is called LibrePhotos Server. Linux from version 1.9.0 on.",
      }),
      language: translate({
        id: "download.overview.server.language",
        message: "English, German, French and many more",
      }),
      links: [
        {
          label: translate({ id: "download.action.windows", message: "Download for Windows" }),
          to: downloadUrl("serverWindows"),
        },
        {
          label: translate({ id: "download.overview.server.mac", message: "Download for Mac (Apple chip)" }),
          to: downloadUrl("serverMac"),
        },
        { label: translate({ id: "download.overview.server.linux", message: "Guide for Linux" }), to: LINUX_GUIDE },
      ],
    },
    {
      id: "viewer",
      name: "LibrePhotos Viewer",
      purpose: translate({
        id: "download.overview.viewer.purpose",
        message: "Opens pictures on this computer, without anything else.",
      }),
      finds: translate({
        id: "download.overview.viewer.finds",
        message: "File names, folders, dates, cameras and keywords. Not what is in a picture.",
      }),
      runsOn: translate({
        id: "download.overview.viewer.runsOn",
        message: "Windows 10 and 11 (64-bit), and every Mac with macOS 12 or newer, also with an Intel chip",
      }),
      language: translate({ id: "download.overview.viewer.language", message: "English, German and French" }),
      links: [
        {
          label: translate({ id: "download.action.store", message: "Get it from Microsoft Store" }),
          to: VIEWER_STORE_URL,
        },
        {
          label: translate({ id: "download.action.mac", message: "Download for Mac" }),
          to: downloadUrl("viewerMac"),
        },
        { label: translate({ id: "download.link.viewer", message: "More about the Viewer" }), to: VIEWER_PAGE },
      ],
    },
    {
      id: "phone",
      name: translate({ id: "download.overview.phone", message: "On the phone" }),
      purpose: translate({
        id: "download.overview.phone.purpose",
        message: "Shows the photos of your LibrePhotos computer. You need LibrePhotos first.",
      }),
      finds: sameAsLibrePhotos,
      runsOn: translate({
        id: "download.overview.phone.runsOn",
        message: "The browser of every phone. The LibrePhotos app is not released yet.",
      }),
      language: sameAsLibrePhotos,
      links: [
        { label: translate({ id: "download.link.phone", message: "Phone apps that work today" }), to: PHONE_GUIDE },
      ],
    },
    {
      id: "docker",
      name: translate({ id: "download.link.docker", message: "LibrePhotos with Docker" }),
      purpose: translate({
        id: "download.overview.docker.purpose",
        message: "LibrePhotos on a computer that is always on, for people who know Docker.",
      }),
      finds: sameAsLibrePhotos,
      runsOn: translate({
        id: "download.overview.docker.runsOn",
        message: "NAS, Linux, and everything else that runs Docker, also Macs with an Intel chip",
      }),
      language: sameAsLibrePhotos,
      links: [
        { label: translate({ id: "download.action.docker", message: "Open the Docker guide" }), to: DOCKER_GUIDE },
      ],
    },
  ];
}

export default function Overview(): ReactNode {
  return (
    <div className={styles.programs}>
      {programs().map((program) => (
        <article key={program.id} id={program.id} className={styles.program}>
          <h3 className={styles.programName}>{program.name}</h3>
          <p className={styles.programPurpose}>{program.purpose}</p>
          <dl className={styles.facts}>
            <div>
              <dt>
                <Translate id="download.overview.finds">Searches for</Translate>
              </dt>
              <dd>{program.finds}</dd>
            </div>
            <div>
              <dt>
                <Translate id="download.overview.runsOn">Runs on</Translate>
              </dt>
              <dd>{program.runsOn}</dd>
            </div>
            <div>
              <dt>
                <Translate id="download.overview.language">Language</Translate>
              </dt>
              <dd>{program.language}</dd>
            </div>
          </dl>
          <ul className={styles.programLinks}>
            {program.links.map((link) => (
              <li key={link.to}>
                <Link to={link.to}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
