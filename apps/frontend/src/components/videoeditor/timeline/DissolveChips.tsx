import { IconArrowsLeftRight, IconPlus } from "@tabler/icons-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { setDissolve } from "../document/operations";
import { useEditor, useEditorLayout, type EditorLayout } from "../editor/EditorContext";
import { singleClipId, type Selection } from "../editor/selection";
import type { Box } from "./geometry";
import classes from "./Timeline.module.css";

export const DEFAULT_DISSOLVE = 0.5;
const NARROW_CLIP = 36;

export type DissolveChipsProps = Readonly<{
  boxes: readonly Box[];
  first: number;
  last: number;
  top: number;
}>;

export type ChipLook = "hidden" | "shown" | "onHover";

export function chipLook(
  cut: Readonly<{ has: boolean; selected: boolean; nearSelection: boolean; narrowest: number }>,
  layout: EditorLayout
): ChipLook {
  if (cut.selected) return "shown";
  if (cut.narrowest < NARROW_CLIP) return "hidden";
  if (cut.has || cut.nearSelection) return "shown";
  return layout === "desktop" ? "onHover" : "hidden";
}

export function DissolveChips({ boxes, first, last, top }: DissolveChipsProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const layout = useEditorLayout();
  const { clips } = editor.document;
  const single = singleClipId(editor.selection);
  const chips = [];
  for (let index = Math.max(0, first - 1); index < Math.min(last, clips.length - 1); index++) {
    const clip = clips[index];
    const box = boxes[index];
    const next = boxes[index + 1];
    if (clip === undefined || box === undefined || next === undefined) continue;
    const has = clip.dissolve > 0;
    const selected = editor.selection.kind === "cut" && editor.selection.clipId === clip.id;
    const nearSelection = single !== null && (single === clip.id || single === clips[index + 1]?.id);
    const look = chipLook({ has, selected, nearSelection, narrowest: Math.min(box.width, next.width) }, layout);
    if (look === "hidden") continue;
    const label = has ? t("movieEditor.dissolve") : t("movieEditor.addDissolve");
    const position: CSSProperties = { transform: `translate(${box.left + box.width}px, ${top}px)` };
    const selection: Selection = { kind: "cut", clipId: clip.id };
    chips.push(
      <button
        key={clip.id}
        type="button"
        className={classes.chip}
        data-on={has || undefined}
        data-selected={selected || undefined}
        data-hover-only={look === "onHover" || undefined}
        aria-label={label}
        title={label}
        style={position}
        onPointerDown={event => event.stopPropagation()}
        onTouchStart={event => event.stopPropagation()}
        onClick={event => {
          event.stopPropagation();
          if (has) editor.commands.select(selection);
          else editor.commands.change(document => setDissolve(document, clip.id, DEFAULT_DISSOLVE), selection);
        }}
      >
        {has ? <IconArrowsLeftRight size={14} /> : <IconPlus size={12} />}
      </button>
    );
  }
  return chips;
}
