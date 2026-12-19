export const OUTBOX_CHUNK = 5000;

export function chunked<T>(values: readonly T[], size: number = OUTBOX_CHUNK): T[][] {
  if (values.length === 0) return [[]];
  const out: T[][] = [];
  for (let start = 0; start < values.length; start += size) out.push(values.slice(start, start + size));
  return out;
}

export function pairedChunks(
  photoIds: readonly string[],
  imageHashes: readonly string[],
  size: number = OUTBOX_CHUNK
): { photoIds: string[]; imageHashes: string[] }[] {
  const ids = chunked(photoIds, size);
  const hashes = chunked(imageHashes, size);
  const rows = Math.max(ids.length, hashes.length);
  const pick = (all: readonly string[], parts: string[][], i: number) => {
    const part = parts[i];
    if (part && part.length > 0) return part;
    const last = all.at(-1);
    return last === undefined ? [] : [last];
  };
  return Array.from({ length: rows }, (_, i) => ({
    photoIds: pick(photoIds, ids, i),
    imageHashes: pick(imageHashes, hashes, i),
  }));
}
