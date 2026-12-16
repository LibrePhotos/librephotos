import type { PhotoEdit } from "./photoEdits";

export type OverlayField = keyof PhotoEdit;
type Slot<F extends OverlayField> = { value: NonNullable<PhotoEdit[F]>; gen: number };
type Fields = { [F in OverlayField]?: Slot<F> };

export type Overlay = { fields: Fields; inflight: number; gen: number };

export const EMPTY_OVERLAY: Overlay = { fields: {}, inflight: 0, gen: 0 };

const FIELDS: readonly OverlayField[] = ["rating", "caption", "keywords", "takenAt"];

export function begin(overlay: Overlay, edit: PhotoEdit): { overlay: Overlay; gen: number } {
  const gen = overlay.gen + 1;
  const fields: Fields = { ...overlay.fields };
  if (edit.rating !== undefined) fields.rating = { value: edit.rating, gen };
  if (edit.caption !== undefined) fields.caption = { value: edit.caption, gen };
  if (edit.keywords !== undefined) fields.keywords = { value: edit.keywords, gen };
  if (edit.takenAt !== undefined) fields.takenAt = { value: edit.takenAt, gen };
  return { overlay: { fields, inflight: overlay.inflight + 1, gen }, gen };
}

export function failed(overlay: Overlay, edit: PhotoEdit, gen: number): Overlay {
  const fields: Fields = { ...overlay.fields };
  for (const field of FIELDS) {
    if (edit[field] !== undefined && fields[field]?.gen === gen) delete fields[field];
  }
  return { ...overlay, fields };
}

export function settled(overlay: Overlay): Overlay {
  return { ...overlay, inflight: Math.max(0, overlay.inflight - 1) };
}

export function isIdle(overlay: Overlay): boolean {
  return overlay.inflight === 0;
}

export function caughtUp(overlay: Overlay, genAtRefresh: number): boolean {
  return overlay.inflight === 0 && overlay.gen === genAtRefresh;
}

export function overlayEdit(overlay: Overlay): PhotoEdit {
  const f = overlay.fields;
  const edit: PhotoEdit = {};
  if (f.rating) edit.rating = f.rating.value;
  if (f.caption) edit.caption = f.caption.value;
  if (f.keywords) edit.keywords = f.keywords.value;
  if (f.takenAt) edit.takenAt = f.takenAt.value;
  return edit;
}
