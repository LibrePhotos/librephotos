import { translate } from "@docusaurus/Translate";
import { downloadUrl, VIEWER_STORE_URL } from "@site/src/data/downloads";
import type { Recommendation } from "@site/src/data/whichProgram";

export type ResultLink = { label: string; to: string };

export type Result = {
  eyebrow: string;
  title: string;
  body: string;
  action: ResultLink;
  isDownload: boolean;
  requirement?: string;
  next: string;
  notes: string[];
  links: ResultLink[];
};

const WINDOWS_GUIDE = "/docs/installation/windows-standalone";
const MAC_GUIDE = "/docs/installation/macos";
export const LINUX_GUIDE = "/docs/installation/linux";
export const DOCKER_GUIDE = "/docs/installation#docker";
export const PHONE_GUIDE = "/docs/user-guide/mobile";
export const VIEWER_PAGE = "/viewer";

function youNeed(): string {
  return translate({ id: "download.result.youNeed", message: "You need" });
}

function dockerLink(): ResultLink {
  return {
    label: translate({ id: "download.link.docker", message: "LibrePhotos with Docker" }),
    to: DOCKER_GUIDE,
  };
}

function phoneLink(): ResultLink {
  return {
    label: translate({ id: "download.link.phone", message: "Phone apps that work today" }),
    to: PHONE_GUIDE,
  };
}

function viewerLink(): ResultLink {
  return { label: translate({ id: "download.link.viewer", message: "More about the Viewer" }), to: VIEWER_PAGE };
}

function downloadForWindows(): string {
  return translate({ id: "download.action.windows", message: "Download for Windows" });
}

function downloadForMac(): string {
  return translate({ id: "download.action.mac", message: "Download for Mac" });
}

function findsBody(): string {
  return translate({
    id: "download.result.find.body",
    message:
      "It finds your photos by what is in them, such as a dog or the beach. Your photos stay on your computer.",
  });
}

function sharedBody(): string {
  return translate({
    id: "download.result.share.body",
    message:
      "It runs on your computer. Your phone and your family open the photos in their browser, at home in the same Wi-Fi.",
  });
}

function sharedNotes(): string[] {
  return [
    translate({
      id: "download.result.share.switchedOn",
      message: "Your computer has to be switched on while others look at the photos.",
    }),
    noPhoneApp(),
  ];
}

function noPhoneApp(): string {
  return translate({
    id: "download.result.share.noApp",
    message: "The LibrePhotos phone app is not released yet. Use the phone's browser.",
  });
}

function serverWindows(): Result {
  return {
    eyebrow: youNeed(),
    title: translate({ id: "download.result.serverWindows.title", message: "LibrePhotos for Windows" }),
    body: findsBody(),
    action: { label: downloadForWindows(), to: downloadUrl("serverWindows") },
    isDownload: true,
    requirement: translate({
      id: "download.result.serverWindows.requirement",
      message: "Free. For Windows 10 and 11, 64-bit.",
    }),
    next: translate({
      id: "download.result.serverWindows.next",
      message: "Open the downloaded file and follow the steps. LibrePhotos then opens in a window of its own.",
    }),
    notes: [
      translate({
        id: "download.result.serverWindows.warning",
        message: "Windows may say that it protected your PC. Click More info, then Run anyway.",
      }),
    ],
    links: [
      {
        label: translate({ id: "download.link.stepByStep", message: "Step by step" }),
        to: `${WINDOWS_GUIDE}#installing`,
      },
    ],
  };
}

function serverMac(): Result {
  return {
    eyebrow: youNeed(),
    title: translate({ id: "download.result.serverMac.title", message: "LibrePhotos Server for Mac" }),
    body: findsBody(),
    action: { label: downloadForMac(), to: downloadUrl("serverMac") },
    isDownload: true,
    requirement: translate({
      id: "download.result.serverMac.requirement",
      message: "Free. For Macs with an Apple chip and macOS 14 or newer.",
    }),
    next: translate({
      id: "download.result.serverMac.next",
      message:
        "Open the downloaded file, drag LibrePhotos Server onto Applications and start it there. LibrePhotos then opens in a window of its own.",
    }),
    notes: [],
    links: [
      { label: translate({ id: "download.link.stepByStep", message: "Step by step" }), to: `${MAC_GUIDE}#installing` },
    ],
  };
}

function serverLinux(): Result {
  return {
    eyebrow: youNeed(),
    title: translate({ id: "download.result.serverLinux.title", message: "LibrePhotos for Linux" }),
    body: findsBody(),
    action: {
      label: translate({ id: "download.action.linux", message: "Install on Linux" }),
      to: `${LINUX_GUIDE}#installing`,
    },
    isDownload: true,
    requirement: translate({
      id: "download.result.serverLinux.requirement",
      message: "Free. For Ubuntu 22.04, Debian 12, Fedora 36 and other systems of that age or newer.",
    }),
    next: translate({
      id: "download.result.serverLinux.next",
      message:
        "The guide has one command for the terminal. LibrePhotos then opens in your browser and is in your app menu.",
    }),
    notes: [],
    links: [dockerLink()],
  };
}

function shared(base: Result, otherDevices: string): Result {
  return {
    ...base,
    body: sharedBody(),
    next: translate({
      id: "download.result.share.next",
      message: "Install it, then let your other devices in. That step is still a bit technical; the guide shows it.",
    }),
    notes: [...base.notes, ...sharedNotes()],
    links: [
      ...base.links,
      {
        label: translate({ id: "download.link.otherDevices", message: "Let other devices in" }),
        to: otherDevices,
      },
      phoneLink(),
    ],
  };
}

function viewerLimits(): string {
  return translate({
    id: "download.result.viewer.body",
    message:
      "It opens your pictures and shows your folders by date. It is in English, German and French. It does not find a dog or the beach in them.",
  });
}

function viewerWindows(): Result {
  return {
    eyebrow: youNeed(),
    title: "LibrePhotos Viewer",
    body: viewerLimits(),
    action: {
      label: translate({ id: "download.action.store", message: "Get it from Microsoft Store" }),
      to: VIEWER_STORE_URL,
    },
    isDownload: true,
    requirement: translate({
      id: "download.result.viewerWindows.requirement",
      message: "Free. For Windows 10 and 11, 64-bit.",
    }),
    next: translate({
      id: "download.result.viewerWindows.next",
      message: "The Microsoft Store opens. Install the Viewer there, and Windows keeps it up to date.",
    }),
    notes: [],
    links: [viewerLink()],
  };
}

function viewerMac(): Result {
  return {
    eyebrow: youNeed(),
    title: "LibrePhotos Viewer",
    body: viewerLimits(),
    action: { label: downloadForMac(), to: downloadUrl("viewerMac") },
    isDownload: true,
    requirement: translate({
      id: "download.result.viewerMac.requirement",
      message: "Free. For every Mac with macOS 12 or newer.",
    }),
    next: translate({
      id: "download.result.viewerMac.next",
      message: "Open the downloaded file, drag LibrePhotos Viewer onto Applications and start it there.",
    }),
    notes: [],
    links: [viewerLink()],
  };
}

function viewerLinux(): Result {
  return {
    eyebrow: youNeed(),
    title: "LibrePhotos Viewer",
    body: viewerLimits(),
    action: {
      label: translate({ id: "download.action.viewerLinux", message: "Choose a package" }),
      to: `${VIEWER_PAGE}#download`,
    },
    isDownload: true,
    requirement: translate({
      id: "download.result.viewerLinux.requirement",
      message: "Free. For Linux on 64-bit Intel and AMD computers.",
    }),
    next: translate({
      id: "download.result.viewerLinux.next",
      message: "Take the .deb for Ubuntu and Debian, the .rpm for Fedora, or the AppImage for every other system.",
    }),
    notes: [],
    links: [viewerLink()],
  };
}

function viewerMacInsteadOfServer(): Result {
  return {
    ...viewerMac(),
    eyebrow: translate({ id: "download.result.intelFind.eyebrow", message: "What works on your Mac" }),
    title: translate({ id: "download.result.intelFind.title", message: "LibrePhotos Viewer, with a limit" }),
    body: translate({
      id: "download.result.intelFind.body",
      message:
        "The program that finds a dog or the beach does not run on Macs with an Intel chip. The Viewer does. It finds pictures by file name, folder, date and keyword, and it is in English, German and French.",
    }),
    notes: [
      translate({
        id: "download.result.intelFind.note",
        message:
          "To search by what is in a picture, you need LibrePhotos on a Windows PC or a Mac with an Apple chip. If you know Docker, it also runs on your Mac.",
      }),
    ],
    links: [dockerLink(), viewerLink()],
  };
}

function otherComputer(): Result {
  return {
    eyebrow: translate({ id: "download.result.intelShare.eyebrow", message: "Not on a Mac with an Intel chip" }),
    title: translate({ id: "download.result.intelShare.title", message: "LibrePhotos needs another computer" }),
    body: translate({
      id: "download.result.intelShare.body",
      message:
        "The program that shows your photos on other devices does not run there. It runs on a Windows PC, a Mac with an Apple chip or a NAS.",
    }),
    action: {
      label: translate({ id: "download.action.otherComputer", message: "Choose another computer" }),
      to: "#computer",
    },
    isDownload: false,
    next: translate({
      id: "download.result.intelShare.next",
      message: "Choose the computer LibrePhotos should run on, and you get the download for it.",
    }),
    notes: [
      translate({
        id: "download.result.intelShare.note",
        message: "If you know Docker, LibrePhotos also runs on your Mac.",
      }),
    ],
    links: [dockerLink()],
  };
}

function docker(): Result {
  return {
    eyebrow: youNeed(),
    title: translate({ id: "download.link.docker", message: "LibrePhotos with Docker" }),
    body: translate({
      id: "download.result.docker.body",
      message: "It runs on your NAS or server. You open it in the browser of any computer, tablet or phone at home.",
    }),
    action: {
      label: translate({ id: "download.action.docker", message: "Open the Docker guide" }),
      to: DOCKER_GUIDE,
    },
    isDownload: false,
    requirement: translate({
      id: "download.result.docker.requirement",
      message: "Free. For Linux, Unraid, Kubernetes and everything else that runs Docker.",
    }),
    next: translate({
      id: "download.result.docker.next",
      message: "Copy the command or the Compose file from the guide, enter your photo folder and start it.",
    }),
    notes: [],
    links: [],
  };
}

function dockerShared(): Result {
  return { ...docker(), notes: [noPhoneApp()], links: [phoneLink()] };
}

function dockerInsteadOfViewer(): Result {
  return {
    ...docker(),
    body: translate({
      id: "download.result.dockerLook.body",
      message:
        "The Viewer is a program for your own computer. With a NAS or a server, you look at your pictures in the browser, with LibrePhotos.",
    }),
    links: [viewerLink()],
  };
}

const RESULTS: Record<Recommendation, () => Result> = {
  serverWindows,
  serverWindowsShared: () => shared(serverWindows(), `${WINDOWS_GUIDE}#other-devices`),
  serverMac,
  serverMacShared: () => shared(serverMac(), `${MAC_GUIDE}#other-devices`),
  serverLinux,
  serverLinuxShared: () => shared(serverLinux(), `${LINUX_GUIDE}#other-devices`),
  viewerWindows,
  viewerMac,
  viewerLinux,
  viewerMacInsteadOfServer,
  otherComputer,
  docker,
  dockerShared,
  dockerInsteadOfViewer,
};

export function resultFor(recommendation: Recommendation): Result {
  return RESULTS[recommendation]();
}
