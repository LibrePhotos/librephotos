export type Assignment = ReadonlyMap<number, string>;

export function assignSlots(previous: Assignment, wanted: readonly string[], slots: number): Map<number, string> {
  const keep = new Set(wanted.slice(0, slots));
  const next = new Map<number, string>();
  for (const [slot, key] of previous) {
    if (slot < slots && keep.has(key) && ![...next.values()].includes(key)) next.set(slot, key);
  }
  const placed = new Set(next.values());
  const free = Array.from({ length: slots }, (_, slot) => slot).filter(slot => !next.has(slot));
  for (const key of wanted.slice(0, slots)) {
    if (placed.has(key)) continue;
    const slot = free.shift();
    if (slot === undefined) break;
    next.set(slot, key);
    placed.add(key);
  }
  return next;
}
