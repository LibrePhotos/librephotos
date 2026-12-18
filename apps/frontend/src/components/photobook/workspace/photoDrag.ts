import type { DragEvent } from "react";

export const BOOK_PHOTO_DRAG_TYPE = "application/x-librephotos-book-photo";

export function writePhotoDrag(event: DragEvent, photoId: string): void {
  event.dataTransfer.setData(BOOK_PHOTO_DRAG_TYPE, photoId);
  event.dataTransfer.effectAllowed = "copy";
}

export function carriesPhotoDrag(event: DragEvent): boolean {
  return event.dataTransfer.types.includes(BOOK_PHOTO_DRAG_TYPE);
}

export function readPhotoDrag(event: DragEvent): string | null {
  const photoId = event.dataTransfer.getData(BOOK_PHOTO_DRAG_TYPE);
  return photoId === "" ? null : photoId;
}
