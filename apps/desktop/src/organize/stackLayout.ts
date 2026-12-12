import type { StackCandidate, StackLayout, StackPlan, VariantLink } from "@librephotos/local-db";
import { burstCover, compareFrames, detectBursts, type Frame } from "./burstRules";

const PRIORITY: Record<string, number> = { image: 1, video: 2, raw: 3 };

const dirname = (path: string) => path.replace(/[\\/][^\\/]*$/, "");
const basename = (path: string) => path.split(/[\\/]/).pop() ?? path;

export function groupingKey(path: string): string {
  const name = basename(path);
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return `${dirname(path)}\u0000${stem.toLowerCase()}`;
}

const byPriority = (a: StackCandidate, b: StackCandidate) => {
  const pa = PRIORITY[a.type ?? "image"] ?? 4;
  const pb = PRIORITY[b.type ?? "image"] ?? 4;
  if (pa !== pb) return pa - pb;
  return a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : 0;
};

export function fileVariants(rows: readonly StackCandidate[]): { mains: StackCandidate[]; variants: VariantLink[] } {
  const groups = new Map<string, StackCandidate[]>();
  for (const row of rows) {
    const key = groupingKey(row.uri);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  const mains: StackCandidate[] = [];
  const variants: VariantLink[] = [];
  for (const list of groups.values()) {
    const [main, ...rest] = [...list].sort(byPriority);
    if (!main) continue;
    mains.push(main);
    for (const v of rest) variants.push({ assetId: v.id, mainId: main.id });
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

export function planStackLayout(rows: readonly StackCandidate[]): StackLayout {
  const { mains, variants } = fileVariants(rows);
  const stacks: StackPlan[] = detectBursts(mains.map(frameOf)).map(burst => {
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
