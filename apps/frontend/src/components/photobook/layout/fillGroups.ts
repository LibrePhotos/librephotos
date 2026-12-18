export type Density = "airy" | "balanced" | "dense";

export type GroupPhoto = Readonly<{ id: string; aspect: number }>;
export type Group = Readonly<{ photos: readonly GroupPhoto[]; alone: boolean; last?: boolean }>;

const RANGES: Readonly<Record<Density, readonly [number, number]>> = {
  airy: [1, 2],
  balanced: [1, 4],
  dense: [2, 6],
};
const CHOICES: Readonly<Record<Density, readonly number[]>> = {
  airy: [1, 2, 2],
  balanced: [2, 3, 4, 2, 3],
  dense: [3, 4, 5, 6, 4],
};
const RHYTHM: Readonly<Record<Density, number>> = { airy: 3, balanced: 5, dense: 0 };

const isPortrait = (photo: GroupPhoto | undefined) => photo !== undefined && photo.aspect < 0.95;
const matchesPage = (photo: GroupPhoto | undefined, pageAspect: number) =>
  photo !== undefined && (pageAspect >= 1 ? photo.aspect >= 1 : photo.aspect < 1);

function countFor(
  density: Density,
  queue: readonly GroupPhoto[],
  pageIndex: number,
  pageAspect: number,
  random: () => number
): Readonly<{ count: number; alone: boolean }> {
  const rhythm = RHYTHM[density];
  if (rhythm > 0 && pageIndex % rhythm === rhythm - 1 && matchesPage(queue[0], pageAspect)) {
    return { count: 1, alone: true };
  }
  const [min, max] = RANGES[density];
  if (pageAspect >= 1 && isPortrait(queue[0]) && isPortrait(queue[1]) && min <= 2 && max >= 2 && random() < 0.7) {
    return { count: 2, alone: false };
  }
  const choices = CHOICES[density];
  const count = choices[Math.floor(random() * choices.length)] ?? min;
  return { count: Math.min(Math.max(count, min), max), alone: false };
}

function balanceEnd(groups: Group[], density: Density): Group[] {
  const last = groups.at(-1);
  const previous = groups.at(-2);
  if (density === "airy" || last === undefined || previous === undefined) return groups;
  if (last.photos.length > 1 || last.alone) return groups;
  const max = RANGES[density][1];
  const joined = [...previous.photos, ...last.photos];
  if (joined.length <= max && !previous.alone) return [...groups.slice(0, -2), { photos: joined, alone: false }];
  const half = Math.ceil(joined.length / 2);
  return [
    ...groups.slice(0, -2),
    { photos: joined.slice(0, half), alone: false },
    { photos: joined.slice(half), alone: false },
  ];
}

export function groupPhotos(
  photos: readonly GroupPhoto[],
  density: Density,
  pageAspect: number,
  random: () => number
): Group[] {
  const groups: Group[] = [];
  let rest = photos;
  while (rest.length > 0) {
    const { count, alone } = countFor(density, rest, groups.length, pageAspect, random);
    const take = Math.min(count, rest.length);
    groups.push({ photos: rest.slice(0, take), alone });
    rest = rest.slice(take);
  }
  return balanceEnd(groups, density);
}

function splitGroup(groups: readonly Group[], index: number): Group[] {
  const group = groups[index];
  if (group === undefined) return [...groups];
  const half = Math.ceil(group.photos.length / 2);
  return [
    ...groups.slice(0, index),
    { photos: group.photos.slice(0, half), alone: false },
    { photos: group.photos.slice(half), alone: false },
    ...groups.slice(index + 1),
  ];
}

function withLastSingle(groups: readonly Group[]): Group[] {
  const last = groups.at(-1);
  if (last === undefined || last.photos.length !== 1) return [...groups];
  return [...groups.slice(0, -1), { photos: last.photos, alone: false, last: true }];
}

export function evenGroups(groups: readonly Group[]): Group[] {
  if (groups.length % 2 === 1) return withLastSingle(groups);
  const last = groups.at(-1);
  if (last === undefined) return [];
  if (last.photos.length > 1) {
    const photos = last.photos.slice(0, -1);
    const single = last.photos.slice(-1);
    return withLastSingle([...groups.slice(0, -1), { photos, alone: false }, { photos: single, alone: false }]);
  }
  const splittable = groups.findLastIndex(group => group.photos.length > 1);
  if (splittable >= 0) return withLastSingle(splitGroup(groups, splittable));
  const previous = groups.at(-2);
  if (previous === undefined) return withLastSingle(groups);
  return [...groups.slice(0, -2), { photos: [...previous.photos, ...last.photos], alone: false }];
}
