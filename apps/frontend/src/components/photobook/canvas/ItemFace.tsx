import type { PhotoBookPhoto, PhotoBookPhotoItem, PhotoBookTextItem } from "@librephotos/api-client";
import { IconPhotoOff } from "@tabler/icons-react";
import { memo, useMemo, type CSSProperties, type ReactNode } from "react";
import { mediaUrl } from "../../../api_client/media/mediaUrl";
import { photoPlacement, pixelsOf, placementCss } from "../layout/placement";
import { cssFont } from "../text/fonts";
import { layoutText } from "../text/layout";
import classes from "./Canvas.module.css";
import { bookMeasure, useMeasureVersion } from "./measure";

export function pictureUrl(photo: PhotoBookPhoto): string {
  const version = photo.thumbnail_version > 0 ? `?v=${photo.thumbnail_version}` : "";
  return `${mediaUrl.bigThumbnail(photo.image_hash)}${version}`;
}

export const radiusPx = (item: Pick<PhotoBookPhotoItem, "radius" | "w" | "h" | "fit">, pxPerMm: number) =>
  item.fit === "fit" ? 0 : Math.min(item.radius, item.w / 2, item.h / 2) * pxPerMm;

type PhotoFaceProps = Readonly<{
  item: PhotoBookPhotoItem;
  photo: PhotoBookPhoto | undefined;
  pxPerMm: number;
  empty?: ReactNode;
}>;

export const PhotoFace = memo(function PhotoFace({ item, photo, pxPerMm, empty }: PhotoFaceProps): ReactNode {
  const frame = { w: item.w, h: item.h };
  const look = { fit: item.fit, focus_x: item.focus_x, focus_y: item.focus_y, zoom: item.zoom };
  const placement = photoPlacement(frame, pixelsOf(photo, frame), look);
  const rounded: CSSProperties = { borderRadius: radiusPx(item, pxPerMm) };
  if (item.photo_id === null) {
    return (
      <div className={classes.emptyFrame} style={rounded}>
        {empty}
      </div>
    );
  }
  if (photo === undefined || !photo.available) {
    return (
      <div className={classes.missingFrame} style={rounded}>
        <IconPhotoOff size={Math.max(10, Math.min(32, item.w * pxPerMm * 0.2))} stroke={1.5} />
      </div>
    );
  }
  return (
    <div className={classes.photoFrame} style={rounded}>
      <img
        className={classes.picture}
        src={pictureUrl(photo)}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        style={placementCss(placement, frame)}
      />
    </div>
  );
});

type TextFaceProps = Readonly<{ item: PhotoBookTextItem; pxPerMm: number; hidden?: boolean }>;

export const TextFace = memo(function TextFace({ item, pxPerMm, hidden = false }: TextFaceProps): ReactNode {
  const fonts = useMeasureVersion();
  const layout = useMemo(() => {
    const laid = layoutText(item, bookMeasure(fonts));
    return { ...laid, lines: laid.lines.map((line, row) => ({ ...line, row, key: `${row}:${line.text}` })) };
  }, [item, fonts]);
  const lineStyle = (x: number, row: number): CSSProperties => ({
    left: x * pxPerMm,
    top: row * layout.lineHeight * pxPerMm,
    lineHeight: `${layout.lineHeight * pxPerMm}px`,
    font: cssFont(item, layout.fontSize * pxPerMm),
    color: item.colour,
    direction: layout.direction,
  });
  return (
    <div className={classes.textBox} data-hidden={hidden || undefined}>
      {layout.lines.map(line => (
        <div key={line.key} className={classes.textLine} style={lineStyle(line.x, line.row)}>
          {line.text}
        </div>
      ))}
    </div>
  );
});
