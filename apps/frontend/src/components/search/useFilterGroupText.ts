import { useTranslation } from "react-i18next";
import { useFetchPeopleAlbumsQuery, useFetchPlacesAlbumsQuery } from "../../api_client/albums/hooks";
import { formatCalendarDay } from "../../util/dateUtils";
import { KIND_LABELS } from "./kindLabels";
import type { SearchPageFilters } from "./searchFilter";
import type { FilterGroup } from "./searchFilterGroups";

const firstAndMore = ([first, ...rest]: readonly string[]): string =>
  rest.length > 0 ? `${first} +${rest.length}` : (first ?? "");

export function useFilterGroupText(
  group: FilterGroup,
  filters: SearchPageFilters,
  favoriteRating: number | undefined
): string {
  const { t } = useTranslation();
  const { person, place, camera, lens, taken_after: after, taken_before: before, has_location: located } = filters;
  const { data: people } = useFetchPeopleAlbumsQuery(group !== "people" || person === undefined);
  const { data: places } = useFetchPlacesAlbumsQuery(group !== "place" || place === undefined);

  switch (group) {
    case "people": {
      const name = (id: number) =>
        people?.find(row => Number(row.id) === id)?.name ?? t("searchfilter.chip.unknownperson");
      return firstAndMore((person ?? []).map(name));
    }
    case "camera":
      return camera ?? "";
    case "lens":
      return lens ?? "";
    case "taken":
      if (filters.no_timestamp) return t("searchfilter.taken.without");
      if (after && before) {
        return after === before
          ? formatCalendarDay(after)
          : `${formatCalendarDay(after)} – ${formatCalendarDay(before)}`;
      }
      if (after) return t("searchfilter.taken.from", { day: formatCalendarDay(after) });
      return before ? t("searchfilter.taken.until", { day: formatCalendarDay(before) }) : "";
    case "place":
      if (place !== undefined)
        return places?.find(row => row.id === place)?.title ?? t("searchfilter.section.location");
      return t(located ? "searchfilter.location.with" : "searchfilter.location.without");
    case "kind": {
      const { media } = filters;
      const favorites = favoriteRating !== undefined && filters.rating_min !== undefined;
      return firstAndMore([
        ...(media !== undefined && media !== "all" ? [t(KIND_LABELS[media])] : []),
        ...(favorites ? [t(KIND_LABELS.favorites)] : []),
        ...(filters.no_album ? [t(KIND_LABELS.no_album)] : []),
      ]);
    }
  }
}
