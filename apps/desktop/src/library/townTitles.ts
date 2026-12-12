export type NamedTown = { town: string; region: string };

export function townTitles(towns: readonly NamedTown[]): string[] {
  const seen = new Map<string, number>();
  for (const t of towns) seen.set(t.town, (seen.get(t.town) ?? 0) + 1);
  return towns.map(t => ((seen.get(t.town) ?? 0) > 1 && t.region !== "" ? `${t.town}, ${t.region}` : t.town));
}
