import type { Timeline } from "./timeline";

export type SnapTarget = Readonly<{ time: number; kind: "clip" | "playhead" | "title" }>;
export type Snapped = Readonly<{ time: number; target: SnapTarget | null }>;

export type SnapExclude = Readonly<{ clipIndex?: number; titleId?: string }>;

export function snapTargets(timeline: Timeline, playhead: number | null, exclude: SnapExclude = {}): SnapTarget[] {
  const targets: SnapTarget[] = [{ time: 0, kind: "clip" }];
  timeline.begins.forEach((begin, index) => {
    if (index === exclude.clipIndex) return;
    targets.push({ time: begin, kind: "clip" }, { time: begin + (timeline.lengths[index] ?? 0), kind: "clip" });
  });
  if (playhead !== null) targets.push({ time: playhead, kind: "playhead" });
  for (const span of timeline.titles) {
    if (span.titleId === exclude.titleId) continue;
    targets.push({ time: span.start, kind: "title" }, { time: span.end, kind: "title" });
  }
  return targets;
}

export function snap(time: number, targets: readonly SnapTarget[], tolerance: number): Snapped {
  let best: SnapTarget | null = null;
  for (const target of targets) {
    const distance = Math.abs(target.time - time);
    if (distance > tolerance) continue;
    if (best === null || distance < Math.abs(best.time - time)) best = target;
  }
  return best === null ? { time, target: null } : { time: best.time, target: best };
}
