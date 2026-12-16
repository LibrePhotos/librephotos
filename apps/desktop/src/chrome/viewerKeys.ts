import { t } from "../i18n";

export type ViewerCommand =
  | {
      type:
        | "prev"
        | "next"
        | "first"
        | "last"
        | "zoomIn"
        | "zoomOut"
        | "fit"
        | "actualSize"
        | "toggleZoom"
        | "fullscreen"
        | "exitFullscreen"
        | "slideshow"
        | "pauseSlideshow"
        | "stopSlideshow"
        | "playPauseVideo"
        | "copy"
        | "open"
        | "favorite"
        | "edit"
        | "info"
        | "liveText"
        | "library"
        | "shortcuts";
    }
  | { type: "rate"; stars: number }
  | { type: "delete"; skipConfirm: boolean }
  | { type: "rotate"; clockwise: boolean };

export type KeyPress = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  repeat: boolean;
  onVideo: boolean;
};

export type KeyContext = { slideshow: boolean; video: boolean; fullscreen: boolean; dialogOpen: boolean };

const MODIFIERS = ["Shift", "Control", "Alt", "Meta"];

function slideshowCommand(press: KeyPress): ViewerCommand | null {
  const { key } = press;
  if (MODIFIERS.includes(key)) return null;
  switch (key) {
    case " ":
      return { type: "pauseSlideshow" };
    case "ArrowLeft":
    case "PageUp":
      return { type: "prev" };
    case "ArrowRight":
    case "PageDown":
      return { type: "next" };
    case "F11":
      return { type: "fullscreen" };
  }
  if (!press.ctrlKey && !press.metaKey && key.toLowerCase() === "g") return { type: "fullscreen" };
  return { type: "stopSlideshow" };
}

function namedKeyCommand(press: KeyPress, context: KeyContext): ViewerCommand | null {
  switch (press.key) {
    case "ArrowLeft":
    case "PageUp":
      return { type: "prev" };
    case "ArrowRight":
    case "PageDown":
      return { type: "next" };
    case "Home":
      return { type: "first" };
    case "End":
      return { type: "last" };
    case "+":
    case "=":
      return { type: "zoomIn" };
    case "-":
    case "_":
      return { type: "zoomOut" };
    case "0":
      return { type: "fit" };
    case "1":
      return { type: "actualSize" };
    case "Delete":
      return { type: "delete", skipConfirm: press.shiftKey };
    case "F11":
      return { type: "fullscreen" };
    case "F5":
      return { type: "slideshow" };
    case " ":
      if (press.onVideo) return null;
      return context.video ? { type: "playPauseVideo" } : { type: "slideshow" };
    case "Escape":
      return context.fullscreen ? { type: "exitFullscreen" } : { type: "fit" };
  }
  return null;
}

function letterCommand(press: KeyPress): ViewerCommand | null {
  const ctrl = press.ctrlKey || press.metaKey;
  const letter = press.key.toLowerCase();
  if (ctrl) {
    if (letter === "c") return { type: "copy" };
    if (letter === "o") return { type: "open" };
    return null;
  }
  switch (letter) {
    case "r":
      return { type: "rotate", clockwise: !press.shiftKey };
    case "f":
      return { type: "favorite" };
    case "e":
      return { type: "edit" };
    case "i":
      return { type: "info" };
    case "l":
      return { type: "library" };
    case "g":
      return { type: "fullscreen" };
    case "s":
      return { type: "slideshow" };
    case "d":
      return { type: "delete", skipConfirm: press.shiftKey };
    case "t":
      return { type: "liveText" };
    case "z":
      return { type: "toggleZoom" };
  }
  return null;
}

const REPEATABLE: readonly ViewerCommand["type"][] = ["prev", "next", "zoomIn", "zoomOut"];

export function viewerCommand(press: KeyPress, context: KeyContext): ViewerCommand | null {
  if (context.dialogOpen) return null;
  const command = commandFor(press, context);
  if (!command || (press.repeat && !REPEATABLE.includes(command.type))) return null;
  return command;
}

function commandFor(press: KeyPress, context: KeyContext): ViewerCommand | null {
  if (press.key === "?") return { type: "shortcuts" };
  if (context.slideshow) return slideshowCommand(press);
  const ctrl = press.ctrlKey || press.metaKey;
  if (ctrl && /^[0-5]$/.test(press.key)) return { type: "rate", stars: Number(press.key) };
  if (press.metaKey && press.key === "Backspace") return { type: "delete", skipConfirm: press.shiftKey };
  if (press.altKey) return null;
  if (!ctrl) {
    const named = namedKeyCommand(press, context);
    if (named) return named;
  }
  return letterCommand(press);
}

export type ShortcutRow = { label: string; keys: string[][] };
export type ShortcutSection = { title: string; rows: ShortcutRow[] };

export function shortcutSections(mod: string): ShortcutSection[] {
  return [
    {
      title: t("keys.viewer"),
      rows: [
        { label: t("keys.prevNext"), keys: [["←", "→"]] },
        { label: t("keys.firstLast"), keys: [[t("keys.home"), t("keys.end")]] },
        { label: t("keys.zoomInOut"), keys: [["+", "-"]] },
        { label: t("keys.fit"), keys: [["0"]] },
        { label: t("keys.actualSize"), keys: [["1"]] },
        { label: t("keys.fitOrActual"), keys: [["Z"]] },
        { label: t("lightbox.controls.fullscreen"), keys: [["G"], ["F11"]] },
        { label: t("lightbox.controls.slideshow"), keys: [["S"], ["F5"], [t("keys.space")]] },
        { label: t("keys.leaveFullscreen"), keys: [["Esc"]] },
        { label: t("topmenu.library"), keys: [["L"]] },
      ],
    },
    {
      title: t("keys.actions"),
      rows: [
        { label: t("keys.playPause"), keys: [[t("keys.space")]] },
        { label: t("photopage.actions.favorite"), keys: [["F"]] },
        { label: t("photopage.tiles.rating"), keys: [[mod, "0–5"]] },
        { label: t("lightbox.toolbar.rotateCW"), keys: [["R"]] },
        { label: t("lightbox.toolbar.rotateCCW"), keys: [[t("keys.shift"), "R"]] },
        { label: t("lightbox.controls.copy"), keys: [[mod, "C"]] },
        { label: t("editor.open"), keys: [["E"]] },
        { label: t("lightbox.controls.livetext"), keys: [["T"]] },
        { label: t("keys.deletePhoto"), keys: [["D"], [t("keys.del")]] },
        { label: t("keys.showInfo"), keys: [["I"]] },
        { label: t("keys.open"), keys: [[mod, "O"]] },
      ],
    },
    {
      title: t("lightbox.controls.slideshow"),
      rows: [
        { label: t("keys.pausePlay"), keys: [[t("keys.space")]] },
        { label: t("keys.prevNext"), keys: [["←", "→"]] },
        { label: t("lightbox.controls.stopslideshow"), keys: [["S"], ["Esc"]] },
      ],
    },
    {
      title: t("topmenu.library"),
      rows: [
        { label: t("search.search"), keys: [[mod, "F"]] },
        { label: t("keys.clearSearch"), keys: [["Esc"]] },
      ],
    },
    {
      title: t("shortcuts.everywhere"),
      rows: [{ label: t("shortcuts.thislist"), keys: [["?"]] }],
    },
  ];
}
