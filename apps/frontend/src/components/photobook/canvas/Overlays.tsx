import { memo, type CSSProperties, type ReactNode } from "react";
import { BLEED_MM, insideBox, type Box } from "../layout/sizes";
import type { Guide } from "../layout/snapping";
import classes from "./Canvas.module.css";
import { useLiveDrag, type DragStore, type LiveDrag } from "./dragStore";
import { HANDLES, TEXT_HANDLES, unionBox } from "./geometry";
import type { Sheet } from "./sheet";
import type { DropTarget } from "./usePhotoDrop";

const SMALL_BOX_PX = 32;

type Frame = Readonly<{ windowX: number; pxPerMm: number }>;

const boxStyle = (box: Box, { windowX, pxPerMm }: Frame): CSSProperties => ({
  left: (box.x - windowX) * pxPerMm,
  top: box.y * pxPerMm,
  width: box.w * pxPerMm,
  height: box.h * pxPerMm,
});

type GuidesProps = Readonly<{ sheet: Sheet; margin: number; pxPerMm: number }>;

export const PageGuides = memo(function PageGuides({ sheet, margin, pxPerMm }: GuidesProps): ReactNode {
  const frame = { windowX: sheet.windowX, pxPerMm };
  const page = { w: sheet.pageW, h: sheet.pageH };
  const inner = insideBox(page, margin);
  const lefts = [sheet.left === null ? null : 0, sheet.right === null ? null : sheet.pageW].flatMap(left =>
    left === null ? [] : [left]
  );
  const bleed = {
    x: sheet.windowX - BLEED_MM,
    y: -BLEED_MM,
    w: sheet.windowW + 2 * BLEED_MM,
    h: sheet.pageH + 2 * BLEED_MM,
  };
  return (
    <>
      {lefts.map(left => (
        <div key={left} className={classes.marginGuide} style={boxStyle({ ...inner, x: inner.x + left }, frame)} />
      ))}
      <div className={classes.bleedGuide} style={boxStyle(bleed, frame)} />
    </>
  );
});

function guideStyle(guide: Guide, frame: Frame): CSSProperties {
  const from = Math.min(guide.from, guide.to);
  const length = Math.abs(guide.to - guide.from);
  return guide.axis === "x"
    ? { left: (guide.at - frame.windowX) * frame.pxPerMm, top: from * frame.pxPerMm, height: length * frame.pxPerMm }
    : { top: guide.at * frame.pxPerMm, left: (from - frame.windowX) * frame.pxPerMm, width: length * frame.pxPerMm };
}

const guidesOf = (drag: LiveDrag | null): readonly Guide[] | null =>
  drag?.kind === "move" || drag?.kind === "resize" ? drag.guides : null;

type SelectionProps = Readonly<{
  boxes: readonly Readonly<{ id: string; box: Box; kind: "photo" | "text" }>[];
  windowX: number;
  pxPerMm: number;
  store: DragStore;
  handles: boolean;
  large: boolean;
  swapping: boolean;
}>;

export function SelectionOverlay(props: SelectionProps): ReactNode {
  const { boxes, windowX, pxPerMm, store, handles, large, swapping } = props;
  const live = useLiveDrag(store, drag => drag);
  const frame = { windowX, pxPerMm };
  const shown = boxes.map(entry => {
    if (live?.kind === "move" && live.ids.includes(entry.id)) {
      return { ...entry, box: { ...entry.box, x: entry.box.x + live.dx, y: entry.box.y + live.dy } };
    }
    if (live?.kind === "resize" && live.id === entry.id) {
      return { ...entry, box: { ...live.box, h: entry.kind === "text" ? entry.box.h : live.box.h } };
    }
    return entry;
  });
  const single = shown.length === 1 ? shown[0] : undefined;
  const union = shown.length > 1 ? unionBox(shown.map(entry => entry.box)) : null;
  const guides = guidesOf(live) ?? [];
  return (
    <>
      {shown.map(entry => (
        <div
          key={entry.id}
          className={classes.selection}
          data-swapping={swapping || undefined}
          style={boxStyle(entry.box, frame)}
        />
      ))}
      {union !== null && <div className={classes.groupSelection} style={boxStyle(union, frame)} />}
      {handles &&
        single !== undefined &&
        live?.kind !== "move" &&
        (single.kind === "text" ? TEXT_HANDLES : HANDLES).map(handle => (
          <div
            key={handle}
            className={classes.handle}
            data-handle={handle}
            data-large={large || undefined}
            data-small={(!large && single.box.h * pxPerMm < SMALL_BOX_PX) || undefined}
            tabIndex={large ? -1 : undefined}
            style={boxStyle(single.box, frame)}
          />
        ))}
      {live?.kind === "marquee" && <div className={classes.marquee} style={boxStyle(live.box, frame)} />}
      {guides.map(guide => (
        <div
          key={`${guide.axis}${guide.at}${guide.from}`}
          className={classes.snapGuide}
          data-axis={guide.axis}
          style={guideStyle(guide, frame)}
        />
      ))}
    </>
  );
}

export function DropOutline({ target, windowX, pxPerMm }: Readonly<{ target: DropTarget } & Frame>): ReactNode {
  return target.boxes.map(box => (
    <div
      key={`${box.x}:${box.y}:${box.w}:${box.h}`}
      className={classes.dropOutline}
      data-kind={target.kind}
      style={boxStyle(box, { windowX, pxPerMm })}
    />
  ));
}
