import type { PhotoBookDocument, PhotoBookSummary, PhotoBookTextItem } from "@librephotos/api-client";
import { PHOTO_BOOK_PAGE_MM } from "@librephotos/api-client";
import React, { useEffect, useMemo, useState } from "react";
import { refreshBookMeasure } from "../photobook/canvas/measure";
import { PageView } from "../photobook/canvas/PageView";
import { loadBookFonts } from "../photobook/text/fonts";
import classes from "./PhotoBookCard.module.css";

function coverDocument(book: Pick<PhotoBookSummary, "size" | "cover">): PhotoBookDocument {
  return { version: 1, size: book.size, margin: 0, gap: 0, pages: [book.cover] };
}

function coverWidthPx(book: Pick<PhotoBookSummary, "size">, pxPerMm: number): number {
  return Math.round(PHOTO_BOOK_PAGE_MM[book.size][0] * pxPerMm);
}

function picturesOf(book: Pick<PhotoBookSummary, "cover" | "photos">): number {
  return book.cover.items.filter(
    item => item.kind === "photo" && item.photo_id !== null && book.photos[item.photo_id]?.available === true
  ).length;
}

type Props = Readonly<{ book: Pick<PhotoBookSummary, "size" | "cover" | "photos">; pxPerMm: number }>;

export function BookCover({ book, pxPerMm }: Props) {
  const document = useMemo(() => coverDocument(book), [book]);
  const [settled, setSettled] = useState(0);
  const settle = () => setSettled(count => count + 1);
  const waiting = settled < picturesOf(book);
  useEffect(() => {
    const texts = book.cover.items.filter((item): item is PhotoBookTextItem => item.kind === "text");
    if (texts.length === 0) return;
    let live = true;
    void loadBookFonts(texts).then(() => {
      if (live) refreshBookMeasure();
    });
    return () => {
      live = false;
    };
  }, [book.cover]);
  return (
    <div className={classes.book} data-waiting={waiting || undefined} onLoad={settle} onError={settle}>
      <PageView document={document} pageId={book.cover.id} photos={book.photos} width={coverWidthPx(book, pxPerMm)} />
      <span className={classes.spine} aria-hidden />
    </div>
  );
}
