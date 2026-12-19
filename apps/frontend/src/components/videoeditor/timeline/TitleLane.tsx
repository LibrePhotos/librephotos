import { IconLetterA } from "@tabler/icons-react";
import type { CSSProperties, PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { moveTitle, trimTitle } from "../document/operations";
import { snap, snapTargets } from "../document/snapping";
import { useEditor, useTimelineView } from "../editor/EditorContext";
import { trackDrag } from "./drag";
import type { TimelineFrame } from "./frame";
import classes from "./Timeline.module.css";

export type TitleLaneProps = Readonly<{ frame: TimelineFrame; top: number; height: number; stem: number }>;

const EDGE_PIXELS = 6;

export function TitleLane({ frame, top, height, stem }: TitleLaneProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const { snapping } = useTimelineView();
  const { document, timeline, selection } = editor;

  const startDrag = (event: PointerEvent<HTMLButtonElement>, titleId: string, start: number, end: number) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const edge =
      event.clientX - rect.left <= EDGE_PIXELS ? "start" : rect.right - event.clientX <= EDGE_PIXELS ? "end" : null;
    const base = document;
    const targets = snapTargets(timeline, editor.engine.time.get(), { titleId });
    const tolerance = 8 / frame.pps;
    editor.commands.select({ kind: "title", id: titleId });
    let begun = false;
    trackDrag(event, {
      threshold: 3,
      move: dx => {
        if (!begun) {
          editor.commands.begin();
          begun = true;
        }
        const delta = dx / frame.pps;
        if (edge === null) {
          const to = snapping ? snap(start + delta, targets, tolerance).time : start + delta;
          editor.commands.preview(() => moveTitle(base, titleId, Math.max(0, to)));
        } else {
          const at = edge === "start" ? start : end;
          const to = snapping ? snap(at + delta, targets, tolerance).time : at + delta;
          editor.commands.preview(() => trimTitle(base, titleId, edge, to - at));
        }
      },
      end: cancelled => {
        if (!begun) return;
        if (cancelled) editor.commands.cancel();
        else editor.commands.end();
      },
    });
  };

  const chips = [];
  for (const span of timeline.titles) {
    const title = document.titles.find(other => other.id === span.titleId);
    if (title === undefined) continue;
    const left = frame.origin + span.start * frame.pps;
    const width = Math.max(18, (span.end - span.start) * frame.pps);
    if (left > frame.windowRight || left + width < frame.windowLeft) continue;
    const selected = selection.kind === "title" && selection.id === title.id;
    const chipStyle: CSSProperties = { transform: `translate(${left}px, ${top}px)`, width, height };
    const stemStyle: CSSProperties = { transform: `translate(${left + 8}px, ${top + height}px)`, height: stem };
    chips.push(
      <span key={title.id}>
        <span className={classes.stem} style={stemStyle} aria-hidden />
        <button
          type="button"
          className={classes.titleChip}
          data-selected={selected || undefined}
          style={chipStyle}
          aria-label={t("movieEditor.titleLabel", { text: title.text })}
          onPointerDown={event => startDrag(event, title.id, span.start, span.end)}
          onClick={event => {
            event.stopPropagation();
            editor.commands.select({ kind: "title", id: title.id });
          }}
          onDoubleClick={() => editor.skimming.seek(span.start)}
        >
          <IconLetterA size={13} />
          <span className={classes.chipText}>{title.text}</span>
        </button>
      </span>
    );
  }
  return chips;
}
