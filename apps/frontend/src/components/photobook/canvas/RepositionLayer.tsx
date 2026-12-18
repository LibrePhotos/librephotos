import type { PhotoBookPhoto, PhotoBookPhotoItem } from "@librephotos/api-client";
import { Slider } from "@mantine/core";
import { IconZoomIn } from "@tabler/icons-react";
import { useEffect, useRef, type CSSProperties, type ReactNode, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { useBook } from "../editor/EditorContext";
import { repositionSelection } from "../editor/selection";
import {
  MAX_ZOOM,
  panFocus,
  photoPlacement,
  pixelsOf,
  placementCss,
  zoomAt,
  type FocusZoom,
} from "../layout/placement";
import type { Box } from "../layout/sizes";
import classes from "./Canvas.module.css";
import { useLiveDrag, type DragStore } from "./dragStore";
import { followPointer } from "./followPointer";
import { pictureUrl, radiusPx } from "./ItemFace";
import { isPinching } from "./pinch";

type RepositionLayerProps = Readonly<{
  item: PhotoBookPhotoItem;
  photo: PhotoBookPhoto | undefined;
  box: Box;
  windowX: number;
  pxPerMm: number;
  store: DragStore;
}>;

const lookOf = (item: PhotoBookPhotoItem): FocusZoom => ({
  focus_x: item.focus_x,
  focus_y: item.focus_y,
  zoom: item.zoom,
});

export function RepositionLayer({ item, photo, box, windowX, pxPerMm, store }: RepositionLayerProps): ReactNode {
  const { t } = useTranslation();
  const editor = useBook();
  const live = useLiveDrag(store, drag => (drag?.kind === "look" && drag.id === item.id ? drag.look : null));
  const look = live ?? lookOf(item);
  const frame = { w: item.w, h: item.h };
  const pixels = pixelsOf(photo, frame);
  const fullLook = { ...look, fit: "fill" as const };
  const placement = photoPlacement(frame, pixels, fullLook);
  const commit = useRef<(next: FocusZoom) => void>(() => undefined);
  useEffect(() => {
    commit.current = next => store.set({ kind: "look", id: item.id, look: next });
  });

  const frameStyle: CSSProperties = {
    left: (box.x - windowX) * pxPerMm,
    top: box.y * pxPerMm,
    width: box.w * pxPerMm,
    height: box.h * pxPerMm,
  };
  const roundStyle: CSSProperties = { borderRadius: radiusPx(item, pxPerMm) };
  const pictureStyle = placementCss(placement, frame);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    event.preventDefault();
    if (isPinching()) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startY = event.clientY;
    const startLook = look;
    const before = store.latest();
    let last = startLook;
    followPointer(event.nativeEvent, {
      move: move => {
        const dx = (move.clientX - startX) / pxPerMm;
        const dy = (move.clientY - startY) / pxPerMm;
        last = panFocus(frame, pixels, { ...startLook, fit: "fill" }, dx, dy);
        store.set({ kind: "look", id: item.id, look: last });
      },
      up: () => commit.current(last),
      stopped: () => store.set(before),
    });
  };

  const zoomTo = (factor: number, at: { x: number; y: number }) =>
    commit.current(zoomAt(frame, pixels, fullLook, look.zoom * factor, at));
  const wheelZoom = useRef(zoomTo);
  useEffect(() => {
    wheelZoom.current = zoomTo;
  });
  const frameElement = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = frameElement.current;
    if (element === null) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const rect = element.getBoundingClientRect();
      const at = { x: (event.clientX - rect.left) / pxPerMm, y: (event.clientY - rect.top) / pxPerMm };
      wheelZoom.current(Math.exp(-event.deltaY / 400), at);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [pxPerMm]);

  const done = () => editor.commands.select(repositionSelection(editor.selection, null));

  return (
    <div className={classes.reposition} style={frameStyle} data-reposition>
      {photo !== undefined && (
        <img
          className={classes.repositionGhost}
          src={pictureUrl(photo)}
          alt=""
          draggable={false}
          style={pictureStyle}
        />
      )}
      <div
        className={classes.repositionFrame}
        style={roundStyle}
        ref={frameElement}
        onPointerDown={onPointerDown}
        onDoubleClick={done}
        role="presentation"
      >
        {photo !== undefined && (
          <img className={classes.picture} src={pictureUrl(photo)} alt="" draggable={false} style={pictureStyle} />
        )}
      </div>
      <div
        className={classes.repositionZoom}
        onPointerDown={event => event.stopPropagation()}
        onKeyDown={event => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          done();
        }}
      >
        <IconZoomIn size={16} aria-hidden />
        <Slider
          className={classes.repositionSlider}
          size="sm"
          min={1}
          max={MAX_ZOOM}
          step={0.05}
          value={look.zoom}
          label={null}
          aria-label={t("photoBookEditor.canvas.photoZoom")}
          thumbLabel={t("photoBookEditor.canvas.photoZoom")}
          onChange={value => commit.current(zoomAt(frame, pixels, fullLook, value, { x: frame.w / 2, y: frame.h / 2 }))}
        />
      </div>
    </div>
  );
}
