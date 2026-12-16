import type { ColorLabel, Pick } from "@librephotos/api-client";
import type { ParseKeys } from "i18next";

export type LabelColor = Exclude<ColorLabel, "none">;

export const COLOR_LABEL_CHOICES: readonly LabelColor[] = ["red", "yellow", "green", "blue", "purple"];

export const LABEL_COLOR_VALUE: Readonly<Record<LabelColor, string>> = {
  red: "var(--app-label-red)",
  yellow: "var(--app-label-yellow)",
  green: "var(--app-label-green)",
  blue: "var(--app-label-blue)",
  purple: "var(--app-label-purple)",
};

export const LABEL_COLOR_NAME: Readonly<Record<ColorLabel, ParseKeys>> = {
  none: "labels.none",
  red: "labels.red",
  yellow: "labels.yellow",
  green: "labels.green",
  blue: "labels.blue",
  purple: "labels.purple",
};

export const COLOR_LABEL_KEYS: Readonly<Partial<Record<LabelColor, string>>> = {
  red: "6",
  yellow: "7",
  green: "8",
  blue: "9",
};

export const PICK_KEYS: Readonly<Record<Pick, string>> = {
  picked: "shift+p",
  rejected: "x",
  none: "u",
};

export function keyLabel(hotkey: string): string {
  return hotkey
    .split("+")
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join("+");
}

export const PICK_NAME: Readonly<Record<Pick, ParseKeys>> = {
  picked: "labels.pick",
  rejected: "labels.reject",
  none: "labels.unflag",
};

export const PICKS: readonly Pick[] = ["picked", "rejected", "none"];

export function labelColorValue(label: ColorLabel): string | undefined {
  return label === "none" ? undefined : LABEL_COLOR_VALUE[label];
}

export function showsPhotoLabels(user: Readonly<{ shows_photo_labels?: boolean }> | undefined): boolean {
  return user?.shows_photo_labels === true;
}
