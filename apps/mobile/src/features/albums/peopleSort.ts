import type { PersonRow } from "@librephotos/local-db";

export const PEOPLE_SORTS = ["name_asc", "name_desc", "faces_desc", "faces_asc"] as const;
export type PeopleSort = (typeof PEOPLE_SORTS)[number];
export const DEFAULT_PEOPLE_SORT: PeopleSort = "faces_desc";

const byName = (a: PersonRow, b: PersonRow) => {
  if (a.name === null || b.name === null) return a.name === b.name ? 0 : a.name === null ? 1 : -1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
};

const byFaces = (a: PersonRow, b: PersonRow) => (a.face_count ?? 0) - (b.face_count ?? 0);

export function sortPeople(rows: readonly PersonRow[], sort: PeopleSort): PersonRow[] {
  const sorted = [...rows];
  switch (sort) {
    case "name_asc":
      return sorted.sort((a, b) => byName(a, b) || a.id - b.id);
    case "name_desc":
      return sorted.sort((a, b) => byName(b, a) || a.id - b.id);
    case "faces_desc":
      return sorted.sort((a, b) => byFaces(b, a) || byName(a, b) || a.id - b.id);
    case "faces_asc":
      return sorted.sort((a, b) => byFaces(a, b) || byName(a, b) || a.id - b.id);
  }
}
