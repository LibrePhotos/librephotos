import type { StackCandidate, StackLayout, StackPlan, VariantLink } from "@librephotos/local-db";
import { burstCover, compareFrames, detectBursts, type Frame } from "./burstRules";

export const RAW_PAIR_EXTENSIONS = new Set([".avif", ".heic", ".heif", ".hif", ".jpeg", ".jpg", ".jxl", ".png", ".tif", ".tiff", ".webp"]);

const dirname = (path: string) => path.replace(/[\\/][^\\/]*$/, "");
const basename = (path: string) => path.split(/[\\/]/).pop() ?? path;
const extensionOf = (path: string) => {
  const name = basename(path);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "";
};

export function groupingKey(path: string): string {
  const name = basename(path);
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return `${dirname(path)}\u0000${stem}`;
}

const byPath = (a: StackCandidate, b: StackCandidate) => (a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : 0);

const isRendered = (row: StackCandidate) => row.type !== "raw" && row.type !== "video" && RAW_PAIR_EXTENSIONS.has(extensionOf(row.uri));

export function fileVariants(rows: readonly StackCandidate[]): { mains: StackCandidate[]; variants: VariantLink[] } {
  const rendered = new Map<string, StackCandidate>();
  for (const row of [...rows].filter(isRendered).sort(byPath)) {
    const key = groupingKey(row.uri);
    if (!rendered.has(key)) rendered.set(key, row);
  }
  const mains: StackCandidate[] = [];
  const variants: VariantLink[] = [];
  for (const row of rows) {
    const main = row.type === "raw" ? rendered.get(groupingKey(row.uri)) : undefined;
    if (main) variants.push({ assetId: row.id, mainId: main.id });
    else mains.push(row);
  }
  return { mains, variants };
}

export function frameOf(row: StackCandidate): Frame {
  return {
    id: row.id,
    path: row.uri,
    takenAt: row.taken_at,
    subsec: row.subsec,
    addedMs: row.added_at ?? row.created_at ?? 0,
    camera: row.camera_model,
    serial: row.serial_number,
    imageNumber: row.image_number,
    burstMode: row.burst_mode,
    continuousDrive: row.continuous_drive,
    sequenceNumber: row.sequence_number,
  };
}

function firstCopies(rows: readonly StackCandidate[]): StackCandidate[] {
  const seen = new Set<string>();
  return [...rows]
    .sort((a, b) => a.uri.length - b.uri.length || (a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : 0))
    .filter(r => {
      if (r.md5 === null) return true;
      const key = `${dirname(r.uri)}\u0000${r.md5}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function planStackLayout(rows: readonly StackCandidate[]): StackLayout {
  const { mains, variants } = fileVariants(rows);
  const bursts = detectBursts(firstCopies(mains).map(frameOf));
  const stacks: StackPlan[] = bursts.map(burst => {
    const ordered = [...burst].sort(compareFrames);
    const first = ordered[0];
    const cover = burstCover(ordered) ?? first;
    return {
      id: `burst:${first?.id ?? ""}`,
      kind: "burst",
      primaryId: cover?.id ?? "",
      members: ordered.map(f => f.id),
    };
  });
  stacks.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  variants.sort((a, b) => (a.assetId < b.assetId ? -1 : a.assetId > b.assetId ? 1 : 0));
  return { variants, stacks };
}

export function spliceStack<T extends { path: string }>(files: readonly T[], index: number, members: readonly T[]): { files: T[]; index: number } {
  const opened = files[index];
  if (!opened || members.length < 2) return { files: [...files], index };
  const inStack = new Set(members.map(m => m.path));
  const before = files.slice(0, index).filter(f => !inStack.has(f.path));
  const after = files.slice(index + 1).filter(f => !inStack.has(f.path));
  const at = members.findIndex(m => m.path === opened.path);
  return { files: [...before, ...members, ...after], index: before.length + Math.max(0, at) };
}
