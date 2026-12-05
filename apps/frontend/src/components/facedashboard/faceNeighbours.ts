import type { FaceCell, GridCell, GridRows } from "./hooks/useVirtualizedGrid";
import { isLoadedFace, isPersonCell } from "./hooks/useVirtualizedGrid";

type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

const ARROWS: ReadonlySet<string> = new Set<ArrowKey>(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);
export const isArrowKey = (key: string): key is ArrowKey => ARROWS.has(key);

type Spot = Readonly<{ x: number; face: FaceCell }>;
type Line = readonly Spot[];

const FACES_PER_TILE_LINE = 2;

function linesOf(row: readonly GridCell[]): Line[] {
  const lines: Spot[][] = [];
  let column = -1;
  let indexInTile = 0;
  row.forEach((cell, index) => {
    if (isPersonCell(cell)) {
      column += 1;
      indexInTile = 0;
      return;
    }
    const inTile = column >= 0;
    const line = inTile ? Math.floor(indexInTile / FACES_PER_TILE_LINE) : 0;
    const x = inTile ? column * FACES_PER_TILE_LINE + (indexInTile % FACES_PER_TILE_LINE) : index;
    indexInTile += 1;
    if (isLoadedFace(cell)) (lines[line] ??= []).push({ x, face: cell });
  });
  return lines.filter(line => line !== undefined);
}

function lineBeside(rows: GridRows, rowIndex: number, lineIndex: number, step: 1 | -1): Line | undefined {
  const own = linesOf(rows[rowIndex] ?? [])[lineIndex + step];
  if (own) return own;
  for (let index = rowIndex + step; index >= 0 && index < rows.length; index += step) {
    const line = linesOf(rows[index] ?? []).at(step === 1 ? 0 : -1);
    if (line) return line;
  }
  return undefined;
}

const rowOfFace = (rows: GridRows, faceId: number): number =>
  rows.findIndex(row => row.some(cell => isLoadedFace(cell) && cell.id === faceId));

export function neighbourFace(rows: GridRows, faceId: number, key: ArrowKey): FaceCell | undefined {
  const rowIndex = rowOfFace(rows, faceId);
  if (rowIndex === -1) return undefined;
  const lines = linesOf(rows[rowIndex] ?? []);
  const lineIndex = lines.findIndex(line => line.some(spot => spot.face.id === faceId));
  const line = lines[lineIndex] ?? [];
  const place = line.findIndex(spot => spot.face.id === faceId);
  const x = line[place]?.x ?? 0;
  switch (key) {
    case "ArrowRight":
      return (line[place + 1] ?? lineBeside(rows, rowIndex, lineIndex, 1)?.[0])?.face;
    case "ArrowLeft":
      return (line[place - 1] ?? lineBeside(rows, rowIndex, lineIndex, -1)?.at(-1))?.face;
    case "ArrowDown":
    case "ArrowUp": {
      const beside = lineBeside(rows, rowIndex, lineIndex, key === "ArrowDown" ? 1 : -1) ?? [];
      return [...beside].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0]?.face;
    }
  }
}

export function faceAfter(
  groups: readonly Readonly<{ faces: readonly FaceCell[] }>[],
  answered: ReadonlySet<number>,
  from: number
): FaceCell | undefined {
  const faces = groups.flatMap(group => group.faces);
  const isAnswered = (face: FaceCell) => !face.isTemp && answered.has(face.id);
  const start = faces.findIndex(face => !face.isTemp && face.id === from);
  if (start === -1) return undefined;
  const next =
    faces.slice(start + 1).find(face => !isAnswered(face)) ?? faces.slice(0, start).findLast(face => !isAnswered(face));
  return next?.isTemp ? undefined : next;
}
