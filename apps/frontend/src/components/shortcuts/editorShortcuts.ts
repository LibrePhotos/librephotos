import type { ParseKeys } from "i18next";

export const MOD = "mod";

export type EditorShortcut = Readonly<{ label: ParseKeys; keys: readonly (readonly string[])[] }>;

export const MOVIE_KEYS: readonly EditorShortcut[] = [
  { label: "shortcuts.editor.play", keys: [["Space"]] },
  { label: "shortcuts.editor.jkl", keys: [["J"], ["K"], ["L"]] },
  { label: "shortcuts.editor.frame", keys: [["←"], ["→"]] },
  {
    label: "shortcuts.movie.tenFrames",
    keys: [
      ["Shift", "←"],
      ["Shift", "→"],
    ],
  },
  { label: "shortcuts.movie.cut", keys: [["↑"], ["↓"]] },
  { label: "shortcuts.movie.startEnd", keys: [["Home"], ["End"]] },
  { label: "shortcuts.movie.split", keys: [["B"], [MOD, "B"]] },
  { label: "shortcuts.movie.trimToPlayhead", keys: [["I"], ["O"]] },
  { label: "shortcuts.movie.delete", keys: [["Delete"]] },
  { label: "shortcuts.movie.duplicate", keys: [[MOD, "D"]] },
  { label: "shortcuts.movie.title", keys: [[MOD, "T"]] },
  { label: "shortcuts.movie.snapping", keys: [["N"]] },
  { label: "shortcuts.movie.zoom", keys: [["+"], ["−"]] },
  { label: "shortcuts.movie.fit", keys: [["Shift", "Z"]] },
  { label: "shortcuts.editor.undo", keys: [[MOD, "Z"]] },
  { label: "shortcuts.editor.redo", keys: [[MOD, "Shift", "Z"]] },
  { label: "shortcuts.movie.deselect", keys: [["Esc"]] },
];

export const TRIM_KEYS: readonly EditorShortcut[] = [
  { label: "shortcuts.editor.play", keys: [["Space"]] },
  { label: "shortcuts.trim.pausePlay", keys: [["K"], ["L"]] },
  { label: "shortcuts.trim.inOut", keys: [["I"], ["O"]] },
  { label: "shortcuts.editor.frame", keys: [["←"], ["→"]] },
  {
    label: "shortcuts.trim.second",
    keys: [
      ["Shift", "←"],
      ["Shift", "→"],
    ],
  },
  { label: "shortcuts.editor.undo", keys: [[MOD, "Z"]] },
  { label: "shortcuts.editor.redo", keys: [[MOD, "Shift", "Z"]] },
  { label: "shortcuts.trim.save", keys: [[MOD, "S"]] },
  { label: "shortcuts.trim.close", keys: [["Esc"]] },
];
