import type { DuplicateCandidate } from "@librephotos/local-db";

export const VISUAL_THRESHOLD = 10;

export type DuplicateKind = "exact_copy" | "visual_duplicate";

export type DuplicateGroup = {
  key: string;
  kind: DuplicateKind;
  members: DuplicateCandidate[];
  keepId: string;
  savings: number;
};

export type VisualGrouper = (hashes: (string | null)[], threshold: number) => Promise<number[][]>;

const FORMAT_RANK: Record<string, number> = {
  raw: 0,
  dng: 0,
  tiff: 1,
  tif: 1,
  png: 1,
  heic: 2,
  heif: 2,
  hif: 2,
  avif: 2,
  jxl: 2,
  jpg: 3,
  jpeg: 3,
  jpe: 3,
  jfif: 3,
  webp: 4,
  gif: 5,
  bmp: 5,
};

const extOf = (path: string) => /\.([^.\\/]+)$/.exec(path)?.[1]?.toLowerCase() ?? "";

export function formatRank(row: Pick<DuplicateCandidate, "type" | "uri">): number {
  if (row.type === "raw") return 0;
  return FORMAT_RANK[extOf(row.uri ?? "")] ?? 6;
}

const pixels = (row: DuplicateCandidate) => (row.width ?? 0) * (row.height ?? 0);

export function keepOrder(a: DuplicateCandidate, b: DuplicateCandidate): number {
  return (
    pixels(b) - pixels(a) ||
    formatRank(a) - formatRank(b) ||
    (b.size_bytes ?? 0) - (a.size_bytes ?? 0) ||
    (b.dated ? 1 : 0) - (a.dated ? 1 : 0) ||
    (a.modified_at ?? Number.MAX_SAFE_INTEGER) - (b.modified_at ?? Number.MAX_SAFE_INTEGER) ||
    (a.uri ?? "").length - (b.uri ?? "").length ||
    ((a.uri ?? "") < (b.uri ?? "") ? -1 : (a.uri ?? "") > (b.uri ?? "") ? 1 : 0)
  );
}

export function pickKeep(members: readonly DuplicateCandidate[]): DuplicateCandidate | undefined {
  return [...members].sort(keepOrder)[0];
}

export function groupKey(kind: DuplicateKind, members: readonly Pick<DuplicateCandidate, "id">[]): string {
  return `${kind}:${members
    .map(m => m.id)
    .sort()
    .join("|")}`;
}

function group(kind: DuplicateKind, members: DuplicateCandidate[]): DuplicateGroup | null {
  const keep = pickKeep(members);
  if (!keep || members.length < 2) return null;
  const ordered = [keep, ...members.filter(m => m.id !== keep.id).sort(keepOrder)];
  return {
    key: groupKey(kind, members),
    kind,
    members: ordered,
    keepId: keep.id,
    savings: ordered.slice(1).reduce((n, m) => n + (m.size_bytes ?? 0), 0),
  };
}

export function exactCopyGroups(rows: readonly DuplicateCandidate[]): DuplicateGroup[] {
  const byMd5 = new Map<string, DuplicateCandidate[]>();
  for (const row of rows) {
    if (!row.md5) continue;
    const list = byMd5.get(row.md5) ?? [];
    list.push(row);
    byMd5.set(row.md5, list);
  }
  return [...byMd5.values()].flatMap(list => group("exact_copy", list) ?? []);
}

export async function visualDuplicateGroups(rows: readonly DuplicateCandidate[], grouper: VisualGrouper): Promise<DuplicateGroup[]> {
  const seen = new Set<string>();
  const shown: DuplicateCandidate[] = [];
  for (const row of [...rows].sort(keepOrder)) {
    if (!row.phash) continue;
    if (row.md5) {
      if (seen.has(row.md5)) continue;
      seen.add(row.md5);
    }
    shown.push(row);
  }
  if (shown.length < 2) return [];
  const indices = await grouper(
    shown.map(r => r.phash),
    VISUAL_THRESHOLD,
  );
  return indices.flatMap(ix => group("visual_duplicate", ix.flatMap(i => shown[i] ?? [])) ?? []);
}

const newestFirst = (a: DuplicateGroup, b: DuplicateGroup) =>
  (b.members[0]?.created_at ?? 0) - (a.members[0]?.created_at ?? 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

export async function findDuplicates(rows: readonly DuplicateCandidate[], grouper: VisualGrouper): Promise<DuplicateGroup[]> {
  const exact = exactCopyGroups(rows);
  const visual = await visualDuplicateGroups(rows, grouper);
  return [...exact, ...visual].sort(newestFirst);
}

export function trashPlan(group: DuplicateGroup, keepId: string): DuplicateCandidate[] {
  if (!group.members.some(m => m.id === keepId)) return [];
  const keep = group.members.find(m => m.id === keepId);
  return group.members.filter(m => m.id !== keepId && m.uri !== null && m.uri !== keep?.uri);
}
