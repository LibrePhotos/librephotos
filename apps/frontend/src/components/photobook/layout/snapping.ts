import type { Box, Size } from "./sizes";

export type Guide = Readonly<{ axis: "x" | "y"; at: number; from: number; to: number }>;
export type Edges = Readonly<{ left?: boolean; right?: boolean; top?: boolean; bottom?: boolean }>;

export type SnapOptions = Readonly<{
  others: readonly Box[];
  page: Size;
  margin: number;
  spreadWidth: number;
  tolerance: number;
  edges?: Edges;
}>;

export type Snapped = Readonly<{ box: Box; guides: readonly Guide[] }>;

type Target = Readonly<{ at: number; from: number; to: number }>;

function pageTargets(options: SnapOptions, axis: "x" | "y"): Target[] {
  const { page, margin, spreadWidth } = options;
  if (axis === "y")
    return [0, margin, page.h / 2, page.h - margin, page.h].map(at => ({ at, from: 0, to: spreadWidth }));
  const starts = spreadWidth > page.w ? [0, page.w] : [0];
  return starts.flatMap(start =>
    [start, start + margin, start + page.w / 2, start + page.w - margin, start + page.w].map(at => ({
      at,
      from: 0,
      to: page.h,
    }))
  );
}

function itemTargets(others: readonly Box[], axis: "x" | "y"): Target[] {
  return others.flatMap(other => {
    const [start, size, crossStart, crossSize] =
      axis === "x" ? [other.x, other.w, other.y, other.h] : [other.y, other.h, other.x, other.w];
    return [start, start + size / 2, start + size].map(at => ({ at, from: crossStart, to: crossStart + crossSize }));
  });
}

type Best = Readonly<{ delta: number; target: Target }> | null;

function nearest(points: readonly number[], targets: readonly Target[], tolerance: number): Best {
  let best: Best = null;
  for (const point of points) {
    for (const target of targets) {
      const delta = target.at - point;
      if (Math.abs(delta) <= tolerance && (best === null || Math.abs(delta) < Math.abs(best.delta))) {
        best = { delta, target };
      }
    }
  }
  return best;
}

function snapAxis(
  start: number,
  size: number,
  targets: readonly Target[],
  tolerance: number,
  moving: Readonly<{ start: boolean; end: boolean }> | null
): Readonly<{ start: number; size: number; best: Best }> {
  if (moving === null) {
    const best = nearest([start, start + size / 2, start + size], targets, tolerance);
    return { start: start + (best?.delta ?? 0), size, best };
  }
  const points = [...(moving.start ? [start] : []), ...(moving.end ? [start + size] : [])];
  const best = nearest(points, targets, tolerance);
  if (best === null) return { start, size, best };
  if (moving.start && best.target.at - best.delta === start)
    return { start: start + best.delta, size: size - best.delta, best };
  return { start, size: size + best.delta, best };
}

function guideFor(axis: "x" | "y", best: Best, box: Box): Guide[] {
  if (best === null) return [];
  const [crossStart, crossEnd] = axis === "x" ? [box.y, box.y + box.h] : [box.x, box.x + box.w];
  return [
    {
      axis,
      at: best.target.at,
      from: Math.min(best.target.from, crossStart),
      to: Math.max(best.target.to, crossEnd),
    },
  ];
}

export function snapBox(box: Box, options: SnapOptions): Snapped {
  const { edges, tolerance } = options;
  const resizing = edges !== undefined;
  const xMoving = resizing ? { start: edges.left === true, end: edges.right === true } : null;
  const yMoving = resizing ? { start: edges.top === true, end: edges.bottom === true } : null;
  const x =
    xMoving !== null && !xMoving.start && !xMoving.end
      ? { start: box.x, size: box.w, best: null }
      : snapAxis(box.x, box.w, [...pageTargets(options, "x"), ...itemTargets(options.others, "x")], tolerance, xMoving);
  const y =
    yMoving !== null && !yMoving.start && !yMoving.end
      ? { start: box.y, size: box.h, best: null }
      : snapAxis(box.y, box.h, [...pageTargets(options, "y"), ...itemTargets(options.others, "y")], tolerance, yMoving);
  const snapped = { x: x.start, y: y.start, w: x.size, h: y.size };
  return { box: snapped, guides: [...guideFor("x", x.best, snapped), ...guideFor("y", y.best, snapped)] };
}
