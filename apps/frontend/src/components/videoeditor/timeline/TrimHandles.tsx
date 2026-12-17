import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { trimEdge, type Edge } from "../document/operations";
import { sourceDurationOf } from "../editor/commands";
import { useEditor, useEditorLayout } from "../editor/EditorContext";
import { formatPosition } from "./format";
import type { Box } from "./geometry";
import classes from "./Timeline.module.css";

export type TrimHandlesProps = Readonly<{
  clipId: string;
  box: Box;
  top: number;
  height: number;
  onStart: (event: PointerEvent, edge: Edge) => void;
}>;

function Handle({ edge, box, top, height, clipId, onStart }: TrimHandlesProps & Readonly<{ edge: Edge }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  const layout = useEditorLayout();
  const clip = editor.document.clips.find(other => other.id === clipId);
  if (clip === undefined) return null;
  const value = clip.kind === "video" ? (edge === "start" ? clip.start : clip.end) : clip.duration;
  const x = edge === "start" ? box.left : box.left + box.width;
  const position: CSSProperties = { transform: `translate(${x}px, ${top}px)`, height };
  const onKeyDown = (event: KeyboardEvent) => {
    const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (direction === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const delta = direction * (event.shiftKey ? 1 : 1 / 30);
    editor.commands.change(document => trimEdge(document, clipId, edge, delta, sourceDurationOf(editor.media, clip)));
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={edge === "start" ? t("movieEditor.trimStart") : t("movieEditor.trimEnd")}
      aria-valuenow={Math.round(value * 100) / 100}
      aria-valuetext={formatPosition(value)}
      aria-valuemin={0}
      aria-valuemax={sourceDurationOf(editor.media, clip) ?? 30}
      className={classes.handle}
      data-edge={edge}
      data-layout={layout}
      style={position}
      onKeyDown={onKeyDown}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.stopPropagation();
        event.preventDefault();
        onStart(event, edge);
      }}
    >
      {layout === "phone" && (edge === "start" ? <IconChevronLeft size={16} /> : <IconChevronRight size={16} />)}
    </div>
  );
}

export function TrimHandles(props: TrimHandlesProps) {
  return (
    <>
      <Handle edge="start" {...props} />
      <Handle edge="end" {...props} />
    </>
  );
}
