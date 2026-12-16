import { albumKeys, endpoints } from "@librephotos/api-client";
import type { PersonVisibility, Person as RawPerson } from "@librephotos/api-client";
import { useQuery } from "@tanstack/react-query";
import { orderBy } from "../../../util/helpers";
import { apiClient } from "../../api";

/** A person as the people pages show them: the id as a string, no nulls. */
export type Person = {
  id: string;
  name: string;
  video: boolean;
  face_count: number;
  face_photo_url: string;
  face_url: string;
  /** The ids of the user's groups the person is in (#1126). */
  group_ids: number[];
  /** `YYYY-MM-DD`, or null when not set (#2750). */
  birth_date: string | null;
  hidden: boolean;
};

export type PersonList = Person[];

function toPerson(item: RawPerson): Person {
  return {
    id: item.id.toString(),
    name: item.name,
    video: !!item.video,
    face_count: item.face_count,
    face_photo_url: item.face_photo_url ?? "",
    face_url: item.face_url ?? "",
    group_ids: item.group_ids ?? [],
    birth_date: item.birth_date ?? null,
    hidden: item.hidden ?? false,
  };
}

async function fetchPeople(visibility: PersonVisibility, minPhotos?: number): Promise<PersonList> {
  const rows = await endpoints.fetchPeopleAlbums(apiClient, { pageSize: 1000, visibility, minPhotos });
  return orderBy(rows.map(toPerson), [
    [person => person.name, "asc"],
    [person => person.face_count, "desc"],
  ]);
}

export const useFetchPeopleAlbumsQuery = (skip: boolean = false) =>
  useQuery({
    queryKey: albumKeys.peopleAlbums(),
    queryFn: () => fetchPeople("all"),
    enabled: !skip,
  });

export type PeopleListFilter = { visibility: PersonVisibility; minPhotos?: number };

export const usePeopleListQuery = (filter: PeopleListFilter) =>
  useQuery({
    queryKey: albumKeys.peopleList(filter),
    queryFn: () => fetchPeople(filter.visibility, filter.minPhotos),
  });

export function shownPeople<T extends Pick<Person, "hidden">>(people: readonly T[]): T[] {
  return people.filter(person => !person.hidden);
}
