import type { PhotoBookDocument } from "@librephotos/api-client";
import type { Box, Point } from "../layout/sizes";
import { spreadItems, type Side, type SpreadItem } from "../layout/spreads";
import type { Sheet } from "./sheet";

export type StageModel = Readonly<{
  sheet: Sheet;
  items: readonly SpreadItem[];
  pxPerMm: number;
  margin: number;
}>;

export function stageModel(document: PhotoBookDocument, sheet: Sheet, pxPerMm: number): StageModel {
  const items = spreadItems({ index: 0, left: sheet.left, right: sheet.right }, sheet.pageW);
  return { sheet, items, pxPerMm, margin: document.margin };
}

export function pointIn(model: StageModel, element: Element, clientX: number, clientY: number): Point {
  const rect = element.getBoundingClientRect();
  return {
    x: (clientX - rect.left) / model.pxPerMm + model.sheet.windowX,
    y: (clientY - rect.top) / model.pxPerMm,
  };
}

export function pageAt(model: StageModel, point: Point): Readonly<{ pageId: string; side: Side; left: number }> | null {
  const side: Side = point.x < model.sheet.pageW ? "left" : "right";
  const page = side === "left" ? model.sheet.left : model.sheet.right;
  if (page === null || point.y < 0 || point.y > model.sheet.pageH) return null;
  return { pageId: page.id, side, left: side === "left" ? 0 : model.sheet.pageW };
}

export const boxesExcept = (model: StageModel, ids: readonly string[]): Box[] =>
  model.items.filter(entry => !ids.includes(entry.item.id)).map(entry => entry.box);

export const entryOf = (model: StageModel, id: string) => model.items.find(entry => entry.item.id === id) ?? null;
