import type { PhotoBookDocument, PhotoBookPhotoMap } from "@librephotos/api-client";
import { memo, type ReactNode } from "react";
import { pageSheet, spreadSheet } from "./sheet";
import { SheetView } from "./SheetView";

type PageViewProps = Readonly<{
  document: PhotoBookDocument;
  pageId: string;
  photos: PhotoBookPhotoMap;
  width: number;
}>;

export const PageView = memo(function PageView({ document, pageId, photos, width }: PageViewProps): ReactNode {
  const sheet = pageSheet(document, pageId);
  return sheet === null ? null : <SheetView {...sheet} photos={photos} width={width} />;
});

type SpreadViewProps = Readonly<{
  document: PhotoBookDocument;
  spreadIndex: number;
  photos: PhotoBookPhotoMap;
  width: number;
}>;

export const SpreadView = memo(function SpreadView({
  document,
  spreadIndex,
  photos,
  width,
}: SpreadViewProps): ReactNode {
  const sheet = spreadSheet(document, spreadIndex);
  return sheet === null ? null : <SheetView {...sheet} photos={photos} width={width} />;
});
