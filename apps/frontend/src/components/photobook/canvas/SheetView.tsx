import type { PhotoBookPage, PhotoBookPhotoMap } from "@librephotos/api-client";
import { memo, type CSSProperties, type ReactNode } from "react";
import { spreadItems, spreadPages } from "../layout/spreads";
import classes from "./Canvas.module.css";
import { PhotoFace, TextFace } from "./ItemFace";
import { sheetHeightPx } from "./sheet";

type SheetViewProps = Readonly<{
  left: PhotoBookPage | null;
  right: PhotoBookPage | null;
  pageW: number;
  pageH: number;
  windowX: number;
  windowW: number;
  photos: PhotoBookPhotoMap;
  width: number;
}>;

export const SheetView = memo(function SheetView(props: SheetViewProps): ReactNode {
  const { left, right, pageW, pageH, windowX, windowW, photos, width } = props;
  const spread = { index: 0, left, right };
  const pxPerMm = width / windowW;
  const size: CSSProperties = { width, height: sheetHeightPx({ pageH, windowW }, width) };
  const place = (x: number, y: number, w: number, h: number): CSSProperties => ({
    left: (x - windowX) * pxPerMm,
    top: y * pxPerMm,
    width: w * pxPerMm,
    height: h * pxPerMm,
  });
  const pages = spreadPages(spread);
  const showsFold = windowW > pageW && pages.length === 2;
  const foldStyle: CSSProperties = { left: (pageW - windowX) * pxPerMm };
  return (
    <div className={classes.sheet} style={size}>
      {pages.map(({ page, side }) => {
        const paper: CSSProperties = {
          ...place(side === "left" ? 0 : pageW, 0, pageW, pageH),
          backgroundColor: page.background,
        };
        return <div key={page.id} className={classes.paper} style={paper} />;
      })}
      {spreadItems(spread, pageW).map(({ item, box }) => (
        <div key={item.id} className={classes.staticItem} style={place(box.x, box.y, box.w, box.h)}>
          {item.kind === "photo" ? (
            <PhotoFace
              item={item}
              photo={item.photo_id === null ? undefined : photos[item.photo_id]}
              pxPerMm={pxPerMm}
            />
          ) : (
            <TextFace item={item} pxPerMm={pxPerMm} />
          )}
        </div>
      ))}
      {showsFold && <div className={classes.fold} style={foldStyle} />}
    </div>
  );
});
