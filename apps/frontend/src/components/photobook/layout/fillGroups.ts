export type Density = "airy" | "balanced" | "dense";

export type GroupPhoto = Readonly<{ id: string; aspect: number }>;
export type Group = Readonly<{ photos: readonly GroupPhoto[]; alone: boolean }>;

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
