import React, { type ReactNode } from "react";
import Translate, { translate } from "@docusaurus/Translate";
import { FindArt } from "./art";
import { BrowserIcon, PhoneIcon, PictureIcon } from "./icons";
import styles from "./styles.module.css";

type Device = { id: string; icon: ReactNode; title: string; body: string; optional?: boolean };

function devices(): Device[] {
  return [
    {
      id: "browser",
      icon: <BrowserIcon />,
      title: translate({ id: "download.diagram.browser", message: "Browser" }),
      body: translate({ id: "download.diagram.browser.body", message: "Here you search and look at your photos." }),
    },
    {
      id: "phone",
      icon: <PhoneIcon />,
      title: translate({ id: "download.diagram.phone", message: "Phone" }),
      body: translate({
        id: "download.diagram.phone.body",
        message: "In the phone's browser. The LibrePhotos app comes later.",
      }),
    },
    {
      id: "viewer",
      icon: <PictureIcon />,
      title: "LibrePhotos Viewer",
      body: translate({
        id: "download.diagram.viewer.body",
        message: "A program for looking at pictures. It also works alone.",
      }),
      optional: true,
    },
  ];
}

export default function Diagram(): ReactNode {
  return (
    <figure className={styles.diagram}>
      <div
        className={styles.diagramPicture}
        role="img"
        aria-label={translate({
          id: "download.diagram.alt",
          message:
            "LibrePhotos runs on one computer at home, next to your photos. The browser and the phone connect to it. LibrePhotos Viewer can connect to it too, but also works alone.",
        })}
      >
        <div className={styles.hub}>
          <FindArt />
          <strong>LibrePhotos</strong>
          <span>
            <Translate id="download.diagram.server.body">
              Runs on one computer at home, next to your photos, and makes them searchable.
            </Translate>
          </span>
        </div>
        <div className={styles.devices}>
          {devices().map((device) => (
            <div key={device.id} className={styles.device} data-optional={device.optional}>
              <span className={styles.deviceIcon}>{device.icon}</span>
              <span className={styles.answerText}>
                <strong>{device.title}</strong>
                <span>{device.body}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
      <figcaption className={styles.caption}>
        <Translate id="download.diagram.caption">
          One computer keeps and searches your photos. The others only show them. The Viewer is optional.
        </Translate>
      </figcaption>
    </figure>
  );
}
