import { useCallback, useState } from "react";
import { trimEdge, type Edge } from "../document/operations";
import { snap, snapTargets } from "../document/snapping";
import { buildTimeline, clipEnd } from "../document/timeline";
import { sourceDurationOf } from "../editor/commands";
import { useEditor, useTimelineView } from "../editor/EditorContext";
import { clipsSelection } from "../editor/selection";
import { trackDrag } from "./drag";

export type TrimLabel = Readonly<{ clipId: string; edge: Edge; length: number }>;

const SNAP_PIXELS = 8;

export function useTrimDrag() {
  const editor = useEditor();
  const { pps, snapping } = useTimelineView();
  const [label, setLabel] = useState<TrimLabel | null>(null);
  const start = useCallback(
    (point: Readonly<{ clientX: number; clientY: number }>, clipId: string, edge: Edge) => {
      const document = editor.document;
      const index = document.clips.findIndex(clip => clip.id === clipId);
      const clip = document.clips[index];
      if (clip === undefined) return;
      const timeline = buildTimeline(document);
      const begin = timeline.begins[index] ?? 0;
      const edgeTime = edge === "start" ? begin : clipEnd(timeline, index);
      const targets = snapTargets(timeline, editor.engine.time.get(), { clipIndex: index }).filter(
        target => edge === "end" || target.time <= begin
      );
      const duration = sourceDurationOf(editor.media, clip);
      editor.commands.begin();
      editor.commands.select(clipsSelection([clipId]));
      const show = (next: typeof document) => {
        const nextTimeline = buildTimeline(next);
        const nextIndex = next.clips.findIndex(other => other.id === clipId);
        const nextBegin = nextTimeline.begins[nextIndex] ?? 0;
        const nextLength = nextTimeline.lengths[nextIndex] ?? 0;
        setLabel({ clipId, edge, length: nextLength });
        editor.skimming.show(
          edge === "start" ? nextBegin : Math.max(nextBegin, nextBegin + nextLength - 1 / 30),
          clipId
        );
      };
      show(document);
      trackDrag(point, {
        move: dx => {
          let delta = dx / pps;
          if (snapping) delta = snap(edgeTime + delta, targets, SNAP_PIXELS / pps).time - edgeTime;
          const next = trimEdge(document, clipId, edge, delta, duration);
          editor.commands.preview(() => next);
          show(next);
        },
        end: cancelled => {
          if (cancelled) editor.commands.cancel();
          else editor.commands.end();
          editor.skimming.stop();
          setLabel(null);
        },
      });
    },
    [editor, pps, snapping]
  );
  return { label, start };
}
