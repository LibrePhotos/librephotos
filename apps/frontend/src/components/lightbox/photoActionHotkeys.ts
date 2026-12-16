import type { HotkeyItem } from "@mantine/hooks";
import { useShowsPhotoLabels } from "../../hooks/useShowsPhotoLabels";
import { COLOR_LABEL_CHOICES, COLOR_LABEL_KEYS, PICK_KEYS, PICKS } from "../../util/photoLabels";
import { RATINGS_HIGHEST_FIRST } from "../../util/rating";
import type { LightboxCommands } from "./lightboxCommands";

/**
 * The keys that act on the shown photo, as commands to the toolbar: F toggles
 * the favorite, 0-5 set the star rating (the toolbar acts on whichever matches
 * the user's rating style, #2202), H hides, A archives (#545), P shares, D trashes and E opens the editor. They do
 * nothing while the photo's details are missing and on a public page.
 */
export function photoActionHotkeys(commands: LightboxCommands, enabled: boolean, labels: boolean): HotkeyItem[] {
  const whenEnabled = (action: () => void) => () => {
    if (enabled) action();
  };
  const labelKeys: HotkeyItem[] = [
    ...COLOR_LABEL_CHOICES.flatMap((label): HotkeyItem[] => {
      const key = COLOR_LABEL_KEYS[label];
      return key ? [[key, whenEnabled(() => commands.emit("colorLabel", label))]] : [];
    }),
    ...PICKS.map((pick): HotkeyItem => [PICK_KEYS[pick], whenEnabled(() => commands.emit("pick", pick))]),
  ];
  return [
    ["f", whenEnabled(() => commands.emit("favorite"))],
    ["h", whenEnabled(() => commands.emit("hide"))],
    ["a", whenEnabled(() => commands.emit("archive"))],
    ["p", whenEnabled(() => commands.emit("public"))],
    ["d", whenEnabled(() => commands.emit("delete"))],
    ["e", whenEnabled(() => commands.emit("edit"))],
    ...RATINGS_HIGHEST_FIRST.map((rating): HotkeyItem => [
      String(rating),
      whenEnabled(() => commands.emit("rate", rating)),
    ]),
    ...(labels ? labelKeys : []),
  ];
}

export function usePhotoActionHotkeys(commands: LightboxCommands, enabled: boolean): HotkeyItem[] {
  return photoActionHotkeys(commands, enabled, useShowsPhotoLabels());
}
