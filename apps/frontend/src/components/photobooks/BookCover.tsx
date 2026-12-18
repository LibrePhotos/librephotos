import type { PhotoBookDocument, PhotoBookSummary } from "@librephotos/api-client";
import { PHOTO_BOOK_PAGE_MM } from "@librephotos/api-client";
import React, { useMemo } from "react";
import { PageView } from "../photobook/canvas/PageView";
import classes from "./PhotoBookCard.module.css";

export function coverDocument(book: Pick<PhotoBookSummary, "size" | "cover">): PhotoBookDocument {
  return { version: 1, size: book.size, margin: 0, gap: 0, pages: [book.cover] };
}

export function coverWidthPx(book: Pick<PhotoBookSummary, "size">, pxPerMm: number): number {
  return Math.round(PHOTO_BOOK_PAGE_MM[book.size][0] * pxPerMm);
}

type Props = Readonly<{ book: Pick<PhotoBookSummary, "size" | "cover" | "photos">; pxPerMm: number }>;

export function BookCover({ book, pxPerMm }: Props) {
  const document = useMemo(() => coverDocument(book), [book]);
  return (
    <div className={classes.book}>
      <PageView document={document} pageId={book.cover.id} photos={book.photos} width={coverWidthPx(book, pxPerMm)} />
      <span className={classes.spine} aria-hidden />
    </div>
  );
}
