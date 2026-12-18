import { IconPlus } from "@tabler/icons-react";
import {
  useMemo,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type TouchEvent as ReactTouchEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { moveClip } from "../document/operations";
import { buildTimeline } from "../document/timeline";
import { useEditor } from "../editor/EditorContext";
import { clipsSelection, extendSelection, isClipSelected, singleClipId } from "../editor/selection";
import { useStore } from "../playback/useStore";
import { pictureUrlOf } from "../shared/mediaReader";
import { ClipItem } from "./ClipItem";
import { DissolveChips } from "./DissolveChips";
import { trackDrag } from "./drag";
import { seconds } from "./format";
import type { TimelineFrame } from "./frame";
import { clipBoxes, squareBoxes, visibleIndexes, type Box } from "./geometry";
import { shownIndexes, SQUARE_GAP } from "./reorder";
import classes from "./Timeline.module.css";
import { TrimHandles } from "./TrimHandles";
import type { Reorder } from "./useReorder";
import { useTrimDrag } from "./useTrimDrag";

type ClipLaneMetrics = Readonly<{ top: number; strip: number; sound: number; square: number }>;

export type ClipLaneProps = Readonly<{
  frame: TimelineFrame;
  metrics: ClipLaneMetrics;
  reorder: Reorder;
  onLongPress: (clientX: number) => void;
  onAdd: () => void;
}>;

const EDGE_PIXELS = 7;
const LONG_PRESS_MS = 450;
const TOUCH_SLOP = 8;

export function ClipLane({ frame, metrics, reorder, onLongPress, onAdd }: ClipLaneProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const { document, selection } = editor;
  const engineState = useStore(editor.engine.state);
  const trim = useTrimDrag();
  const press = useRef<number | null>(null);
  const clipCount = document.clips.length;
  const reorderState = reorder.state;
  const preview = useMemo(
    () => (reorderState === null ? null : moveClip(document, reorderState.id, reorderState.index)),
    [document, reorderState]
  );
  const boxes: readonly Box[] = useMemo(() => {
    if (preview === null || reorderState === null) return frame.boxes;
    if (reorderState.squares) return squareBoxes(clipCount, metrics.square, SQUARE_GAP, frame.origin);
    return clipBoxes(buildTimeline(preview), frame.pps, frame.origin);
  }, [preview, reorderState, frame.boxes, frame.pps, frame.origin, clipCount, metrics.square]);
  const shownClips = preview?.clips ?? document.clips;
  const [first, last] = visibleIndexes(boxes, frame.windowLeft, frame.windowRight);
  const single = singleClipId(selection);
  const singleIndex = single === null ? -1 : document.clips.findIndex(clip => clip.id === single);
  const singleBox = reorderState === null && singleIndex >= 0 ? frame.boxes[singleIndex] : undefined;
  const focusIndex = Math.max(0, singleIndex);
  const stripHeight = reorderState?.squares === true ? metrics.square : metrics.strip;
  const soundHeight = reorderState?.squares === true ? 0 : metrics.sound;
  const end = frame.boxes.at(-1);
  const endX = end === undefined ? frame.origin : end.left + end.width;

  const clipOf = (target: EventTarget) => {
    const element = target instanceof Element ? target.closest<HTMLElement>("[data-clip-index]") : null;
    const index = Number(element?.dataset.clipIndex ?? -1);
    const clip = document.clips[index];
    return clip === undefined || element === null ? null : { clip, index, element };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.pointerType === "touch") return;
    const hit = clipOf(event.target);
    if (hit === null) return;
    const rect = hit.element.getBoundingClientRect();
    const offset = event.clientX - rect.left;
    if (offset <= EDGE_PIXELS || rect.right - event.clientX <= EDGE_PIXELS) {
      event.preventDefault();
      trim.start(event, hit.clip.id, offset <= EDGE_PIXELS ? "start" : "end");
      return;
    }
    const point = { clientX: event.clientX, clientY: event.clientY };
    const stop = trackDrag(point, {
      threshold: 5,
      move: () => {
        stop();
        reorder.start(point, hit.clip.id, frame.boxes, false);
      },
      end: () => undefined,
    });
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (frame.layout !== "desktop" || event.buttons !== 0) return;
    const hit = clipOf(event.target);
    const rect = hit?.element.getBoundingClientRect();
    const near =
      rect !== undefined && (event.clientX - rect.left <= EDGE_PIXELS || rect.right - event.clientX <= EDGE_PIXELS);
    event.currentTarget.dataset.edge = near ? "true" : "";
  };

  const onTouchStart = (event: ReactTouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch === undefined) return;
    const hit = clipOf(event.target);
    if (hit === null) return;
    const point = { clientX: touch.clientX, clientY: touch.clientY };
    const cancel = () => {
      if (press.current !== null) window.clearTimeout(press.current);
      press.current = null;
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", cancel);
    };
    const onMove = (moved: TouchEvent) => {
      const next = moved.touches[0];
      if (moved.touches.length !== 1 || next === undefined) cancel();
      else if (Math.hypot(next.clientX - point.clientX, next.clientY - point.clientY) > TOUCH_SLOP) cancel();
    };
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", cancel);
    press.current = window.setTimeout(() => {
      cancel();
      navigator.vibrate?.(10);
      onLongPress(point.clientX);
      reorder.start(point, hit.clip.id, squareBoxes(clipCount, metrics.square, SQUARE_GAP, frame.origin), true);
    }, LONG_PRESS_MS);
  };

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const hit = clipOf(event.target);
    if (hit === null) return;
    event.stopPropagation();
    const mode = event.shiftKey ? "range" : event.metaKey || event.ctrlKey ? "toggle" : "replace";
    editor.commands.select(extendSelection(document, selection, hit.clip.id, mode));
    hit.element.focus({ preventScroll: true });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const hit = clipOf(event.target);
    if (hit === null) return;
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step !== 0 && !event.shiftKey) {
      const next = document.clips[hit.index + step];
      if (next === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      editor.commands.select(clipsSelection([next.id]));
      const element = frame.content.current?.querySelector<HTMLElement>(`[data-clip-id="${next.id}"]`);
      element?.focus();
    }
  };

  const items = [];
  const draggedIndex = reorderState === null ? -1 : shownClips.findIndex(clip => clip.id === reorderState.id);
  for (const index of shownIndexes(first, last, draggedIndex)) {
    const clip = shownClips[index];
    const box = boxes[index];
    if (clip === undefined || box === undefined) continue;
    const dragging = reorderState?.id === clip.id;
    items.push(
      <ClipItem
        key={clip.id}
        clip={clip}
        index={index}
        media={editor.media[clip.photo_id]}
        status={engineState.sources[clip.photo_id]}
        box={box}
        selected={isClipSelected(selection, clip.id)}
        focused={index === focusIndex}
        dragging={dragging}
        stripHeight={stripHeight}
        soundHeight={soundHeight}
        windowLeft={frame.windowLeft}
        windowRight={frame.windowRight}
      />
    );
  }

  const lanePosition: CSSProperties = { top: metrics.top, height: stripHeight + soundHeight + 2 };
  const draggedBox =
    reorderState === null ? undefined : { width: reorderState.squares ? metrics.square : reorderState.width };
  const homeBox = reorderState === null ? undefined : (reorderState.squares ? boxes : frame.boxes)[reorderState.from];
  const ghostStyle: CSSProperties = {
    width: draggedBox?.width ?? 0,
    height: stripHeight + soundHeight + 2,
    transform: `translateX(${homeBox?.left ?? 0}px)`,
  };
  const draggedClip = reorderState === null ? undefined : document.clips[reorderState.from];
  const draggedMedia = draggedClip === undefined ? undefined : editor.media[draggedClip.photo_id];
  const addStyle: CSSProperties = {
    transform: `translateX(${endX + 12}px)`,
    height: metrics.strip + metrics.sound + 2,
  };
  const labelBox =
    trim.label === null ? undefined : frame.boxes[document.clips.findIndex(clip => clip.id === trim.label?.clipId)];
  const labelStyle: CSSProperties | undefined =
    labelBox === undefined ? undefined : { transform: `translateX(${labelBox.left + labelBox.width / 2}px)` };

  return (
    <div
      className={classes.clipLane}
      style={lanePosition}
      role="listbox"
      aria-label={t("movieEditor.clips")}
      aria-multiselectable
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onTouchStart={frame.layout === "phone" ? onTouchStart : undefined}
      onClick={onClick}
      onKeyDown={onKeyDown}
    >
      {items}
      {reorderState === null && <DissolveChips boxes={boxes} first={first} last={last} top={metrics.strip - 10} />}
      {reorderState !== null && (
        <div
          ref={reorder.ghost}
          className={classes.ghost}
          style={ghostStyle}
          data-index={reorderState.index}
          aria-hidden
        >
          {draggedMedia !== undefined && (
            <img className={classes.ghostPicture} src={pictureUrlOf(draggedMedia)} alt="" draggable={false} />
          )}
        </div>
      )}
      {singleBox !== undefined && single !== null && (
        <TrimHandles
          clipId={single}
          box={singleBox}
          top={0}
          height={metrics.strip + metrics.sound + 2}
          onStart={(event, edge) => trim.start(event, single, edge)}
        />
      )}
      {labelStyle !== undefined && trim.label !== null && (
        <span className={classes.trimLabel} style={labelStyle}>
          {seconds(trim.label.length)}
        </span>
      )}
      {frame.layout === "desktop" && reorderState === null && (
        <button
          type="button"
          className={classes.addEnd}
          style={addStyle}
          aria-label={t("movieEditor.addClips")}
          title={t("movieEditor.addClips")}
          onPointerDown={event => event.stopPropagation()}
          onClick={event => {
            event.stopPropagation();
            onAdd();
          }}
        >
          <IconPlus size={20} />
        </button>
      )}
    </div>
  );
}
