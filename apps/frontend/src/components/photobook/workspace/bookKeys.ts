export type BookKeyAction =
  | Readonly<{ kind: "undo" | "redo" | "delete" | "duplicate" | "copy" | "paste" | "selectAll" }>
  | Readonly<{ kind: "escape" | "enter" | "addText" | "guides" | "zoomIn" | "zoomOut" | "fit" }>
  | Readonly<{ kind: "spread"; step: -1 | 1 }>
  | Readonly<{ kind: "nudge"; dx: number; dy: number }>
  | Readonly<{ kind: "grow"; dw: number; dh: number }>;

export type KeyPress = Readonly<Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">>;

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function commandKey(key: string, shift: boolean): BookKeyAction | null {
  switch (key) {
    case "z":
      return { kind: shift ? "redo" : "undo" };
    case "y":
      return { kind: "redo" };
    case "d":
      return { kind: "duplicate" };
    case "c":
      return { kind: "copy" };
    case "v":
      return { kind: "paste" };
    case "a":
      return { kind: "selectAll" };
    default:
      return null;
  }
}

function arrowKey(press: KeyPress, hasSelection: boolean): BookKeyAction | null {
  const arrow = ARROWS[press.key];
  if (arrow === undefined) return null;
  const [x, y] = arrow;
  if (press.altKey && press.shiftKey && hasSelection) return { kind: "grow", dw: x, dh: y };
  if (press.altKey || !hasSelection) return x === 0 ? null : { kind: "spread", step: x < 0 ? -1 : 1 };
  const size = press.shiftKey ? 10 : 1;
  return { kind: "nudge", dx: x * size, dy: y * size };
}

const PLAIN: Readonly<Record<string, BookKeyAction>> = {
  Delete: { kind: "delete" },
  Backspace: { kind: "delete" },
  Escape: { kind: "escape" },
  Enter: { kind: "enter" },
  PageUp: { kind: "spread", step: -1 },
  PageDown: { kind: "spread", step: 1 },
  t: { kind: "addText" },
  g: { kind: "guides" },
  "+": { kind: "zoomIn" },
  "=": { kind: "zoomIn" },
  "-": { kind: "zoomOut" },
  "0": { kind: "fit" },
};

export function bookKeyAction(press: KeyPress, hasSelection: boolean): BookKeyAction | null {
  const key = press.key.length === 1 ? press.key.toLowerCase() : press.key;
  if (press.ctrlKey || press.metaKey) return press.altKey ? null : commandKey(key, press.shiftKey);
  const arrow = arrowKey(press, hasSelection);
  if (arrow !== null || ARROWS[press.key] !== undefined) return arrow;
  if (press.altKey) return null;
  return PLAIN[key] ?? null;
}
