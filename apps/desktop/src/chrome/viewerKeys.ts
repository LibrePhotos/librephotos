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
        | "info"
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
      title: "Viewer",
      rows: [
        { label: "Previous and next", keys: [["←", "→"]] },
        { label: "First and last", keys: [["Home", "End"]] },
        { label: "Zoom in and out", keys: [["+", "-"]] },
        { label: "Fit to window", keys: [["0"]] },
        { label: "100 %", keys: [["1"]] },
        { label: "Fit or 100 %", keys: [["Z"]] },
        { label: "Fullscreen", keys: [["G"], ["F11"]] },
        { label: "Slideshow", keys: [["S"], ["F5"], ["Space"]] },
        { label: "Leave fullscreen or fit", keys: [["Esc"]] },
        { label: "Library", keys: [["L"]] },
      ],
    },
    {
      title: "Actions",
      rows: [
        { label: "Play or pause a video", keys: [["Space"]] },
        { label: "Add to favorites", keys: [["F"]] },
        { label: "Rating", keys: [[mod, "0–5"]] },
        { label: "Rotate 90° clockwise", keys: [["R"]] },
        { label: "Rotate 90° counter-clockwise", keys: [["Shift", "R"]] },
        { label: "Copy to clipboard", keys: [[mod, "C"]] },
        { label: "Delete photo", keys: [["D"], ["Del"]] },
        { label: "Show info panel", keys: [["I"]] },
        { label: "Open", keys: [[mod, "O"]] },
      ],
    },
    {
      title: "Slideshow",
      rows: [
        { label: "Pause or play", keys: [["Space"]] },
        { label: "Previous and next", keys: [["←", "→"]] },
        { label: "Stop slideshow", keys: [["S"], ["Esc"]] },
      ],
    },
    {
      title: "Library",
      rows: [
        { label: "Search", keys: [[mod, "F"]] },
        { label: "Clear the search", keys: [["Esc"]] },
      ],
    },
    {
      title: "Everywhere",
      rows: [{ label: "This list", keys: [["?"]] }],
    },
  ];
}
