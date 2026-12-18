import type { MovieClip } from "@librephotos/api-client";
import type { Selection } from "../editor/selection";

export type PanelTool =
  | "speed"
  | "volume"
  | "frame"
  | "dissolve"
  | "duration"
  | "titleEdit"
  | "titleStyle"
  | "titleDuration"
  | "musicVolume"
  | "fadeOut"
  | "cutDuration"
  | "ratio";

export type ActionTool =
  "add" | "text" | "music" | "split" | "duplicate" | "delete" | "replace" | "remove" | "removeDissolve";

export type PhoneTool = Readonly<{ id: PanelTool; panel: true }> | Readonly<{ id: ActionTool; panel: false }>;

const panel = (id: PanelTool): PhoneTool => ({ id, panel: true });
const action = (id: ActionTool): PhoneTool => ({ id, panel: false });

export function toolsFor(selection: Selection, clip: MovieClip | undefined, missing = false): PhoneTool[] {
  switch (selection.kind) {
    case "none":
      return [action("add"), action("text"), action("music"), panel("ratio")];
    case "cut":
      return [panel("cutDuration"), action("removeDissolve")];
    case "clips":
      if (missing) return [action("delete")];
      if (clip === undefined) return [action("split"), action("duplicate"), action("delete")];
      return clip.kind === "video"
        ? [
            action("split"),
            panel("speed"),
            panel("volume"),
            panel("frame"),
            panel("dissolve"),
            action("duplicate"),
            action("delete"),
          ]
        : [
            action("split"),
            panel("duration"),
            panel("frame"),
            panel("dissolve"),
            action("duplicate"),
            action("delete"),
          ];
    case "title":
      return [panel("titleEdit"), panel("titleStyle"), panel("titleDuration"), action("delete")];
    case "music":
      return [panel("musicVolume"), panel("fadeOut"), action("replace"), action("remove")];
  }
}

export function panelFits(
  tool: PanelTool,
  selection: Selection,
  clip: MovieClip | undefined,
  missing = false
): boolean {
  return tool === "ratio" || toolsFor(selection, clip, missing).some(other => other.id === tool);
}

export function cutNumbers(
  clips: readonly Pick<MovieClip, "id">[],
  clipId: string
): Readonly<{ first: number; second: number }> | null {
  const index = clips.findIndex(clip => clip.id === clipId);
  if (index < 0 || index >= clips.length - 1) return null;
  return { first: index + 1, second: index + 2 };
}
