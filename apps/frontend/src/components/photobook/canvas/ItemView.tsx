import type { PhotoBookItem, PhotoBookPhoto } from "@librephotos/api-client";
import { IconAlertTriangle, IconPlus } from "@tabler/icons-react";
import { memo, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { effectiveDpi } from "../layout/placement";
import type { Box } from "../layout/sizes";
import { captionDate } from "../text/caption";
import classes from "./Canvas.module.css";
import { dragOf, useLiveDrag, type DragStore } from "./dragStore";
import { PhotoFace, TextFace } from "./ItemFace";

const LOW_DPI = 150;

type ItemViewProps = Readonly<{
  item: PhotoBookItem;
  x: number;
  y: number;
  photo: PhotoBookPhoto | undefined;
  pxPerMm: number;
  windowX: number;
  selected: boolean;
  editing: boolean;
  store: DragStore;
}>;

function useItemLabel(item: PhotoBookItem, photo: PhotoBookPhoto | undefined): string {
  const { t } = useTranslation();
  if (item.kind === "text") return t("photoBookEditor.canvas.textItem", { text: item.text.slice(0, 80) });
  if (item.photo_id === null) return t("photoBookEditor.canvas.emptyFrame");
  const date = photo === undefined ? "" : captionDate(photo.taken_at);
  return date === "" ? t("photoBookEditor.canvas.photo") : t("photoBookEditor.canvas.photoOn", { date });
}

export const ItemView = memo(function ItemView(props: ItemViewProps): ReactNode {
  const { item, x, y, photo, pxPerMm, windowX, selected, editing, store } = props;
  const box: Box = { x, y, w: item.w, h: item.h };
  const { t } = useTranslation();
  const label = useItemLabel(item, photo);
  const live = useLiveDrag(store, drag => dragOf(drag, item.id));
  const marked = useLiveDrag(store, drag => drag?.kind === "marquee" && drag.hits.includes(item.id));
  const shown = live?.kind === "resize" ? live.box : box;
  const shownItem: PhotoBookItem =
    live?.kind === "resize"
      ? { ...item, w: live.box.w, h: item.kind === "text" ? item.h : live.box.h }
      : live?.kind === "look" && item.kind === "photo"
        ? { ...item, ...live.look }
        : item;
  const position: CSSProperties = {
    left: (shown.x - windowX) * pxPerMm,
    top: shown.y * pxPerMm,
    width: shown.w * pxPerMm,
    height: (item.kind === "text" && live?.kind === "resize" ? item.h : shown.h) * pxPerMm,
    transform: live?.kind === "move" ? `translate(${live.dx * pxPerMm}px, ${live.dy * pxPerMm}px)` : undefined,
  };
  const dpi = shownItem.kind === "photo" && photo?.available === true ? effectiveDpi(shownItem, photo) : null;
  return (
    <div
      className={classes.item}
      style={position}
      data-item={item.id}
      data-selected={selected || undefined}
      data-moving={live?.kind === "move" || undefined}
      data-marked={marked || undefined}
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={selected}
    >
      {shownItem.kind === "photo" ? (
        <PhotoFace
          item={shownItem}
          photo={photo}
          pxPerMm={pxPerMm}
          empty={
            <span className={classes.emptyPlus} data-empty-plus aria-label={t("photoBookEditor.canvas.addPhoto")}>
              <IconPlus size={Math.max(14, Math.min(28, shown.w * pxPerMm * 0.15))} />
            </span>
          }
        />
      ) : (
        <TextFace item={shownItem} pxPerMm={pxPerMm} hidden={editing} />
      )}
      {dpi !== null && dpi < LOW_DPI && (
        <span className={classes.lowDpi} title={t("photoBookEditor.canvas.lowResolution", { dpi })}>
          <IconAlertTriangle size={14} />
        </span>
      )}
    </div>
  );
});
