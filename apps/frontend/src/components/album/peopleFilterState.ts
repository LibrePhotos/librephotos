import { z } from "zod";
import type { PeopleListFilter } from "../../api_client/albums/hooks/useFetchPeopleAlbumsQuery";

export type PeopleFilterValue = Readonly<{ hidden: boolean; minPhotos?: number }>;

export const HiddenPeopleParam = z.boolean().optional().catch(undefined);

export const MinPhotosParam = z.number().int().min(2).optional().catch(undefined);

type PeopleFilterSearch = { hidden?: boolean; min?: number };

export function peopleFilterFromSearch(search: PeopleFilterSearch): PeopleFilterValue {
  return { hidden: search.hidden === true, minPhotos: search.min };
}

export function peopleFilterSearch(value: PeopleFilterValue): PeopleFilterSearch {
  return {
    hidden: value.hidden ? true : undefined,
    min: value.minPhotos !== undefined && value.minPhotos > 1 ? value.minPhotos : undefined,
  };
}

export function isPeopleFiltered(value: PeopleFilterValue): boolean {
  return value.hidden || value.minPhotos !== undefined;
}

export function peopleListFilter(value: PeopleFilterValue): PeopleListFilter {
  return { visibility: value.hidden ? "hidden" : "shown", minPhotos: value.minPhotos };
}

export function stillListed(selected: ReadonlySet<string>, people: readonly Readonly<{ id: string }>[]): string[] {
  return people.filter(person => selected.has(person.id)).map(person => person.id);
}
