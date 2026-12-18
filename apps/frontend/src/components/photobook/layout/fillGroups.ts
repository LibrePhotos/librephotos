export type Density = "airy" | "balanced" | "dense";

export type GroupPhoto = Readonly<{ id: string; aspect: number }>;
export type Group = Readonly<{ photos: readonly GroupPhoto[]; alone: boolean; last?: boolean }>;

export const DENSITY_RANGES: Readonly<Record<Density, readonly [number, number]>> = {
  airy: [1, 2],
  balanced: [2, 3],
  dense: [4, 6],
};
const CHOICES: Readonly<Record<Density, readonly number[]>> = {
  airy: [1, 2, 2],
  balanced: [2, 3, 3, 2, 3],
  dense: [4, 5, 6, 4, 5],
};
const RHYTHM: Readonly<Record<Density, number>> = { airy: 3, balanced: 0, dense: 0 };

type Range = Readonly<{ min: number; max: number }>;
type Proposal = Readonly<{ count: number; alone: boolean }>;

const isPortrait = (photo: GroupPhoto | undefined) => photo !== undefined && photo.aspect < 0.95;
const matchesPage = (photo: GroupPhoto | undefined, pageAspect: number) =>
  photo !== undefined && (pageAspect >= 1 ? photo.aspect >= 1 : photo.aspect < 1);

function propose(
  density: Density,
  queue: readonly GroupPhoto[],
  pageIndex: number,
  pageAspect: number,
  random: () => number
): Proposal {
  const rhythm = RHYTHM[density];
  if (rhythm > 0 && pageIndex % rhythm === rhythm - 1 && matchesPage(queue[0], pageAspect)) {
    return { count: 1, alone: true };
  }
  const [min, max] = DENSITY_RANGES[density];
  if (pageAspect >= 1 && isPortrait(queue[0]) && isPortrait(queue[1]) && min <= 2 && max >= 2 && random() < 0.7) {
    return { count: 2, alone: false };
  }
  const choices = CHOICES[density];
  return { count: choices[Math.floor(random() * choices.length)] ?? min, alone: false };
}

const fitsWithSingleEnd = (photos: number, pages: number, range: Range) =>
  pages >= 2 && photos - 1 >= (pages - 1) * range.min && photos - 1 <= (pages - 1) * range.max;
const fitsWithFreeEnd = (photos: number, pages: number, range: Range) =>
  pages >= 1 && photos >= (pages - 1) * range.min + 1 && photos <= pages * range.max;

function pageCount(photos: number, range: Range, target: number, limit: number): number {
  const order = Array.from(
    { length: 2 * limit + 1 },
    (_, step) => target + (step % 2 === 0 ? step / 2 : -(step + 1) / 2)
  );
  const candidates = order.filter(pages => pages >= 1 && pages <= limit);
  const odd = candidates.filter(pages => pages % 2 === 1);
  return (
    odd.find(pages => fitsWithSingleEnd(photos, pages, range)) ??
    odd.find(pages => fitsWithFreeEnd(photos, pages, range)) ??
    candidates.find(pages => fitsWithSingleEnd(photos, pages, range)) ??
    candidates.find(pages => fitsWithFreeEnd(photos, pages, range)) ??
    Math.min(limit, Math.max(1, target))
  );
}

function bounds(rest: number, pagesAfter: number, singleEnd: boolean, range: Range): Range {
  if (pagesAfter === 0) return { min: rest, max: rest };
  const middle = singleEnd ? pagesAfter - 1 : pagesAfter;
  const lowAfter = singleEnd ? 1 + middle * range.min : (pagesAfter - 1) * range.min + 1;
  const highAfter = singleEnd ? 1 + middle * range.max : pagesAfter * range.max;
  return { min: Math.max(range.min, rest - highAfter), max: Math.min(range.max, rest - lowAfter) };
}

export function groupPhotos(
  photos: readonly GroupPhoto[],
  density: Density,
  pageAspect: number,
  random: () => number,
  maxPages: number
): Group[] {
  if (photos.length === 0) return [];
  const [min, max] = DENSITY_RANGES[density];
  const range = { min, max };
  const average = CHOICES[density].reduce((sum, count) => sum + count, 0) / CHOICES[density].length;
  const used = photos.slice(0, maxPages * max);
  const pages = pageCount(used.length, range, Math.round(used.length / average), maxPages);
  const singleEnd = fitsWithSingleEnd(used.length, pages, range);
  const groups: Group[] = [];
  let rest = used;
  for (let index = 0; index < pages && rest.length > 0; index++) {
    const allowed = bounds(rest.length, pages - index - 1, singleEnd, range);
    const wish = propose(density, rest, index, pageAspect, random);
    const count = Math.max(1, Math.min(Math.max(wish.count, allowed.min), allowed.max, rest.length));
    groups.push({ photos: rest.slice(0, count), alone: wish.alone && count === 1 });
    rest = rest.slice(count);
  }
  const last = groups.at(-1);
  if (last === undefined || last.photos.length !== 1) return groups;
  return [...groups.slice(0, -1), { photos: last.photos, alone: false, last: true }];
}
