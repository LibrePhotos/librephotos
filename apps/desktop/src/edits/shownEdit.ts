import { EditRecipe } from "@librephotos/api-client/core";
import { isIdentity, toDense } from "@librephotos/photo-editor/engine/recipe";
import type { FileEntry, PictureEdit } from "../ipc";

export const ORIGINAL_RECIPE = '{"version":1}';

export type ShownEdits = ReadonlyMap<string, { modifiedMs: number; edit: PictureEdit | null }>;

const appWrites = new Map<string, Set<number>>();

export function linkAppWrite(path: string, beforeMs: number, afterMs: number): void {
  const linked = appWrites.get(path);
  if (linked?.has(beforeMs)) linked.add(afterMs);
  else appWrites.set(path, new Set([beforeMs, afterMs]));
}

function sameVersion(path: string, aMs: number, bMs: number): boolean {
  if (aMs === bMs) return true;
  const linked = appWrites.get(path);
  return linked !== undefined && linked.has(aMs) && linked.has(bMs);
}

const keepsPicture = (recipe: string): boolean =>
  recipe === ORIGINAL_RECIPE || (recipe.includes('"aspect"') && isIdentity(toDense(EditRecipe.parse(JSON.parse(recipe)))));

const sizeOf = (value: unknown): number | null => (typeof value === "number" ? value : null);

export function shownEdit(recipe: string, width: number | null, height: number | null): PictureEdit | null {
  return keepsPicture(recipe) ? null : { recipe, width, height };
}

export function shownEditOfRow(column: string | null): PictureEdit | null {
  if (column === null) return null;
  const parsed: unknown = JSON.parse(column);
  if (!Array.isArray(parsed)) return null;
  const [recipe, width, height]: unknown[] = parsed;
  return typeof recipe === "string" ? shownEdit(recipe, sizeOf(width), sizeOf(height)) : null;
}

export function withShownEdits(files: FileEntry[], shown: ShownEdits | null): FileEntry[] {
  if (shown === null) return files;
  return files.map(file => {
    if (file.server) return file;
    const held = shown.get(file.path);
    const edit = held && sameVersion(file.path, file.modifiedMs, held.modifiedMs) ? held.edit : null;
    return file.edit?.recipe === edit?.recipe ? file : { ...file, edit };
  });
}
