import type { ParseKeys } from "i18next";
import { useMemo } from "react";
import { useFetchPlacesAlbumsQuery, useFetchThingsAlbumsQuery } from "../../api_client/albums/hooks";
import {
  groupSearchOptions,
  searchOptionId,
  SearchOptionType,
  toPlaceOption,
  toThingOption,
  useSearch,
  type SearchOption,
} from "../../service/useSearch";
import { explorePlaces, exploreThings } from "./exploreLists";

export type Suggestion =
  | Readonly<{ id: string; kind: "search" | "retry" }>
  | Readonly<{ id: string; kind: "recent"; term: string }>
  | Readonly<{ id: string; kind: "option"; option: SearchOption }>;

export type SuggestionGroup = Readonly<{
  id: string;
  labelKey?: ParseKeys;
  clearable?: boolean;
  items: readonly Suggestion[];
}>;

const EXPLORE_EACH = 3;

const GROUP_LABELS = {
  [SearchOptionType.PEOPLE]: "sidemenu.people",
  [SearchOptionType.PLACE_ALBUM]: "sidemenu.places",
  [SearchOptionType.THING_ALBUM]: "sidemenu.things",
  [SearchOptionType.USER_ALBUM]: "sidemenu.albums",
  [SearchOptionType.EXAMPLE]: "search.examples",
} as const satisfies Record<SearchOptionType, ParseKeys>;

const optionItem = (option: SearchOption): Suggestion => ({ id: searchOptionId(option), kind: "option", option });

type SuggestionSources = Readonly<{
  text: string;
  options: readonly SearchOption[];
  explore: readonly SearchOption[];
  recent: readonly string[];
  failed: boolean;
}>;

export function suggestionGroups({ text, options, explore, recent, failed }: SuggestionSources): SuggestionGroup[] {
  const groups: SuggestionGroup[] =
    text.trim() === ""
      ? [
          {
            id: "recent",
            labelKey: "search.recent",
            clearable: true,
            items: recent.map(term => ({ id: `recent-${term}`, kind: "recent", term })),
          },
          { id: "explore", labelKey: "search.explore", items: explore.map(optionItem) },
        ]
      : [
          { id: "search", items: [{ id: "search", kind: "search" }] },
          ...groupSearchOptions(options).map(group => ({
            id: `group-${group.type}`,
            labelKey: GROUP_LABELS[group.type],
            items: group.options.map(optionItem),
          })),
        ];
  if (failed) groups.push({ id: "failed", items: [{ id: "retry", kind: "retry" }] });
  return groups.filter(group => group.items.length > 0);
}

export function useSearchSuggestions(text: string, recent: readonly string[]) {
  const { options, failed, retry } = useSearch(text);
  const { data: places } = useFetchPlacesAlbumsQuery();
  const { data: things } = useFetchThingsAlbumsQuery();
  const explore = useMemo(
    () => [
      ...explorePlaces(places ?? [])
        .slice(0, EXPLORE_EACH)
        .map(toPlaceOption),
      ...exploreThings(things ?? [])
        .slice(0, EXPLORE_EACH)
        .map(toThingOption),
    ],
    [places, things]
  );
  const groups = useMemo(
    () => suggestionGroups({ text, options, explore, recent, failed }),
    [text, options, explore, recent, failed]
  );
  return { groups, retry };
}
