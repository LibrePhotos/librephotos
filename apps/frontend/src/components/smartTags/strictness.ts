export const STRICTNESS = [
  { key: "strict", threshold: 0.97 },
  { key: "balanced", threshold: 0.95 },
  { key: "loose", threshold: 0.9 },
] as const;

export type StrictnessKey = (typeof STRICTNESS)[number]["key"];

export function strictnessOf(threshold: number): StrictnessKey {
  const closest = STRICTNESS.reduce((best, entry) =>
    Math.abs(entry.threshold - threshold) < Math.abs(best.threshold - threshold) ? entry : best
  );
  return closest.key;
}
