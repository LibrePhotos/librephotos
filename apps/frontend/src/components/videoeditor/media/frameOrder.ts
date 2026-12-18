export type TimeRange = Readonly<{ from: number; to: number }>;

const distance = (time: number, range: TimeRange) =>
  time < range.from ? range.from - time : time > range.to ? time - range.to : 0;

export function frameBatches(times: readonly number[], visible: TimeRange | undefined, batchSize: number): number[][] {
  const unique = [...new Set(times)];
  const ordered = visible
    ? unique.sort((a, b) => distance(a, visible) - distance(b, visible) || a - b)
    : unique.sort((a, b) => a - b);
  const batches: number[][] = [];
  for (let i = 0; i < ordered.length; i += batchSize) {
    batches.push(ordered.slice(i, i + batchSize).sort((a, b) => a - b));
  }
  return batches;
}

export function filmstripTimes(from: number, to: number, count: number): number[] {
  if (count <= 0 || !(to > from)) return [];
  const step = (to - from) / count;
  return Array.from({ length: count }, (_, i) => Math.round((from + step * (i + 0.5)) * 1000) / 1000);
}
