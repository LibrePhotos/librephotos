import { UNKNOWN_PERSON_NAME } from "@librephotos/api-client";
import type { PlaceAlbumInfo, ThingAlbumInfo, UserAlbumInfo } from "@librephotos/api-client";
import { useMemo, useState } from "react";
import {
  shownPeople,
  useFetchPeopleAlbumsQuery,
  useFetchPlacesAlbumsQuery,
  useFetchThingsAlbumsQuery,
  useFetchUserAlbumsQuery,
} from "../api_client/albums/hooks";
import type { Person } from "../api_client/albums/hooks/useFetchPeopleAlbumsQuery";
import { useSearchExamplesQuery } from "../api_client/search/hooks/useSearchExamplesQuery";
import { fuzzyMatch } from "../util/util";

export enum SearchOptionType {
  EXAMPLE,
  PLACE_ALBUM,
  THING_ALBUM,
  USER_ALBUM,
  PEOPLE,
}

export type SearchOption = {
  value: string;
  type: SearchOptionType;
  // The search term, or the album's id (a number; a person's is a string): the
  // option's URL is built from it.
  data: string | number | null;
  thumbnail?: string;
  count?: number;
};

// Without captioned photos the backend sends these fragments, written to finish an
// old "Search ..." placeholder. As results they read as broken English and search
// for the phrase itself, so they are not offered.
const DEFAULT_SEARCH_HINTS = new Set([
  "for people",
  "for places",
  "for things",
  "for time",
  "for file path or file name",
]);

export function isSearchExample(item: string): boolean {
  return !DEFAULT_SEARCH_HINTS.has(item);
}

function toExampleOption(item: string): SearchOption {
  return { value: item, type: SearchOptionType.EXAMPLE, data: item };
}

export function toPlaceOption(item: PlaceAlbumInfo): SearchOption {
  const coverHash = item.cover_photos?.[0]?.image_hash;
  return {
    value: item.title,
    type: SearchOptionType.PLACE_ALBUM,
    data: item.id,
    thumbnail: coverHash,
    count: item.photo_count,
  };
}

export function toThingOption(item: ThingAlbumInfo): SearchOption {
  const coverHash = item.cover_photos?.[0]?.image_hash;
  return {
    value: item.title,
    type: SearchOptionType.THING_ALBUM,
    data: item.id,
    thumbnail: coverHash,
    count: item.photo_count,
  };
}

function toUserAlbumOption(item: UserAlbumInfo): SearchOption {
  return {
    value: item.title,
    type: SearchOptionType.USER_ALBUM,
    data: item.id,
    thumbnail: item.cover_photo?.image_hash,
    count: item.photo_count,
  };
}

function toPersonOption(item: Person): SearchOption {
  return {
    value: item.name,
    type: SearchOptionType.PEOPLE,
    data: item.id,
    thumbnail: item.face_url,
    count: item.face_count,
  };
}

const OPTION_ID_PREFIX: Record<SearchOptionType, string> = {
  [SearchOptionType.EXAMPLE]: "example",
  [SearchOptionType.PLACE_ALBUM]: "place",
  [SearchOptionType.THING_ALBUM]: "thing",
  [SearchOptionType.USER_ALBUM]: "album",
  [SearchOptionType.PEOPLE]: "person",
};

export const searchOptionId = (option: SearchOption): string =>
  `${OPTION_ID_PREFIX[option.type]}-${option.data ?? option.value}`;

export const searchTermPath = (term: string): string => `/search/${encodeURIComponent(term)}`;

export function searchOptionPath(option: SearchOption): string {
  switch (option.type) {
    case SearchOptionType.EXAMPLE:
      return searchTermPath(option.value);
    case SearchOptionType.USER_ALBUM:
      return `/album/user/${option.data}`;
    case SearchOptionType.PLACE_ALBUM:
      return `/album/places/${option.data}`;
    case SearchOptionType.THING_ALBUM:
      return `/album/things/${option.data}`;
    case SearchOptionType.PEOPLE:
      return `/album/persons/${option.data}`;
  }
}

const GROUP_ORDER = [
  SearchOptionType.PEOPLE,
  SearchOptionType.PLACE_ALBUM,
  SearchOptionType.THING_ALBUM,
  SearchOptionType.USER_ALBUM,
  SearchOptionType.EXAMPLE,
] as const;

export type SearchOptionGroup = Readonly<{ type: SearchOptionType; options: readonly SearchOption[] }>;

export function groupSearchOptions(options: readonly SearchOption[]): SearchOptionGroup[] {
  return GROUP_ORDER.map(type => ({ type, options: options.filter(option => option.type === type) })).filter(
    group => group.options.length > 0
  );
}

/**
 * The suggestions for what is typed into the palette, worked out from the query and whatever has
 * loaded: they follow every refetch, and a list that failed or is still loading only leaves its
 * own group out instead of all of them. `failed` says a list could not be loaded; `retry` asks for
 * those again.
 */
export function useSearch(text?: string) {
  // Skip queries on public pages to avoid 401 errors
  const isPublicPage = typeof window !== "undefined" && window.location.pathname.startsWith("/public");
  const examplesQuery = useSearchExamplesQuery(isPublicPage);
  const placesQuery = useFetchPlacesAlbumsQuery(isPublicPage);
  const thingsQuery = useFetchThingsAlbumsQuery(isPublicPage);
  const userAlbumsQuery = useFetchUserAlbumsQuery(isPublicPage);
  const peopleQuery = useFetchPeopleAlbumsQuery(isPublicPage);
  const [typed, setQuery] = useState("");
  const query = text ?? typed;
  const queries = [examplesQuery, placesQuery, thingsQuery, userAlbumsQuery, peopleQuery];
  const isLoading = queries.some(q => q.isLoading);
  const failed = queries.some(q => q.isError);

  const { data: searchExamples } = examplesQuery;
  const { data: placeAlbums } = placesQuery;
  const { data: thingAlbums } = thingsQuery;
  const { data: userAlbums } = userAlbumsQuery;
  const { data: people } = peopleQuery;
  const options = useMemo(
    (): SearchOption[] => [
      ...(searchExamples ?? [])
        .filter(item => isSearchExample(item) && fuzzyMatch(query, item))
        .slice(0, 2)
        .map(toExampleOption),
      ...(placeAlbums ?? [])
        .filter(item => fuzzyMatch(query, item.title))
        .slice(0, 2)
        .map(toPlaceOption),
      ...(thingAlbums ?? [])
        .filter(item => fuzzyMatch(query, item.title))
        .slice(0, 2)
        .map(toThingOption),
      ...(userAlbums ?? [])
        .filter(item => fuzzyMatch(query, item.title))
        .slice(0, 2)
        .map(toUserAlbumOption),
      ...shownPeople(people ?? [])
        .filter(item => item.name !== UNKNOWN_PERSON_NAME && fuzzyMatch(query, item.name))
        .slice(0, 9)
        .map(toPersonOption),
    ],
    [query, searchExamples, placeAlbums, thingAlbums, userAlbums, people]
  );

  return {
    options,
    filterOptions: setQuery,
    isLoading,
    failed,
    retry: () => queries.filter(q => q.isError).forEach(q => void q.refetch()),
  };
}
