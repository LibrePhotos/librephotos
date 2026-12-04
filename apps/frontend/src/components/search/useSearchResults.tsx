import { ApiError, type SearchPhotosResult } from "@librephotos/api-client";
import { Box } from "@mantine/core";
import { IconAlertTriangle, IconFilter, IconHourglass, IconSearch } from "@tabler/icons-react";
import type { TFunction } from "i18next";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useSearchPhotosQuery } from "../../api_client/search/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { usePhotoOrder } from "../../api_client/user/hooks/usePhotoOrder";
import { PAGE_GUTTER_PX } from "../../uiConstants";
import { STORAGE_KEYS } from "../../util/storage";
import { useListFailure } from "../common/useListFailure";
import type { EmptyStateConfig, PhotoListView } from "../photolist/PhotoListView";
import { isSizeSort, PHOTO_SORTS, RANKED_PHOTO_SORTS } from "../photolist/photoSort";
import { PhotoSortMenu } from "../photolist/PhotoSortMenu";
import { useMediaTypeFilter } from "../photolist/useMediaTypeFilter";
import { usePhotoSort } from "../photolist/usePhotoSort";
import { PreparationNotice } from "../preparation/PreparationNotice";
import { useSearchPreparation, type PendingSearch } from "../preparation/useSearchPreparation";
import { hasSearchFilters, searchSelectAllQuery } from "./searchFilter";
import { SearchFilterButton, type FilterPanelState } from "./SearchFilterButton";
import { SearchFilterChips } from "./SearchFilterChips";
import { SearchMatchChips } from "./SearchMatchChips";
import { useFavoriteRating, useSearchFilters } from "./useSearchFilters";

const DEFAULTS: SearchPhotosResult = {
  photosFlat: [],
  photosGroupedByDate: [],
};

type EmptyStateInput = Readonly<{
  term: string;
  filtered: boolean;
  /** The server refused a filter (a 400): its message. */
  rejection: string | undefined;
  clearFilters: () => void;
  pending: PendingSearch | undefined;
}>;

/** What the page says when nothing is listed: a refused filter, no filters yet, or no match. */
function searchEmptyState(input: EmptyStateInput, t: TFunction): EmptyStateConfig {
  const { term, filtered, rejection, clearFilters, pending } = input;
  const clear = { actionLabel: t("searchfilter.empty.action"), onAction: clearFilters };
  if (rejection !== undefined) {
    return {
      icon: <IconAlertTriangle size={40} />,
      title: t("searchfilter.rejected.title"),
      description: t("searchfilter.rejected.description", { message: rejection }),
      ...clear,
    };
  }
  if (pending !== undefined && !filtered && term.length > 0) {
    return {
      icon: <IconHourglass size={40} />,
      title: pending.title,
      description: pending.description,
      ...pending.action,
    };
  }
  if (filtered) {
    return {
      icon: <IconFilter size={40} />,
      title: t("searchfilter.empty.title"),
      description: t("searchfilter.empty.description"),
      ...clear,
    };
  }
  if (term.length === 0) {
    return {
      icon: <IconFilter size={40} />,
      title: t("searchfilter.nofilters.title"),
      description: t("searchfilter.nofilters.description"),
    };
  }
  return {
    icon: <IconSearch size={40} />,
    title: t("emptystate.search.title"),
    description: t("emptystate.search.description", { query: term }),
  };
}

function searchTitle(term: string, byPhoto: boolean, t: TFunction): string {
  if (term) return t("search.resultsfor", { query: term });
  return byPhoto ? t("search.similartitle") : t("searchfilter.filteredtitle");
}

function rejectionOf(error: Error | null): string | undefined {
  if (!(error instanceof ApiError) || error.status !== 400) return undefined;
  // The sentence the page adds after it brings its own full stop.
  return (error.serverMessage ?? "").trim().replace(/\.$/, "");
}

type PhotoListViewProps = React.ComponentProps<typeof PhotoListView>;

/**
 * The photo list of the search results, by words (/search/<words>) or by filters alone (/search/),
 * with the media button, the Filters button, the active filter chips (#2259, #329) and, for words,
 * the people, places and things whose names match them. Each search route spreads the result into
 * its PhotoListView: the list is the page, with its h1. `filterPanel` keeps the Filters panel open
 * across /search's swap from Explore to the results.
 */
export function useSearchResults(term: string, filterPanel?: FilterPanelState): PhotoListViewProps {
  const { t } = useTranslation();
  const { data: currentUser } = useCurrentUserSelfDetailsQuery();
  const mediaType = useMediaTypeFilter();
  const { filters, setFilters, clearFilters } = useSearchFilters();
  const favoriteRating = useFavoriteRating();
  const filtered = hasSearchFilters(filters);

  // isPending, not isFetching: a background refetch (after favouriting or
  // hiding a result) must not blank the grid and lose the scroll position.
  // Not isLoading either: that is false while the query still waits for the
  // user, and the page flashed "No matching photos" on every hard load. A
  // filter-only page without filters asks nothing, so it is not loading.
  const { order: photoOrder } = usePhotoOrder();
  const byPhoto = filters.similar_to !== undefined;
  const ranked = (Boolean(currentUser?.semantic_search_topk) && term.length > 0) || byPhoto;
  const photoSort = usePhotoSort(STORAGE_KEYS.photoSortSearch, ranked ? "relevance" : photoOrder);
  const sort = photoSort.sort === "relevance" && !ranked ? photoOrder : photoSort.sort;
  const searchResult = useSearchPhotosQuery(term, mediaType, filters, sort);
  const { data: { photosGroupedByDate, photosFlat, count } = DEFAULTS, isPending, error } = searchResult;
  const listFailure = useListFailure(searchResult);
  const rejection = rejectionOf(error);
  const flat = Boolean(currentUser?.semantic_search_topk) || isSizeSort(sort) || byPhoto;

  const { refetch } = searchResult;
  const pending = useSearchPreparation(refetch);
  const emptyStateConfig = useMemo(
    () => searchEmptyState({ term, filtered, rejection, clearFilters, pending }, t),
    [term, filtered, rejection, clearFilters, pending, t]
  );
  const photosetQuery = useMemo(() => searchSelectAllQuery(term, filters, mediaType), [term, filters, mediaType]);

  return {
    // No trailing "...": the header shows its own loading state.
    title: searchTitle(term, byPhoto, t),
    loading: isPending && (term.length > 0 || filtered),
    photoset: flat ? photosFlat : photosGroupedByDate,
    idx2hash: photosFlat,
    mediaType,
    selectable: true,
    sort,
    sortTotal: count,
    emptyStateConfig,
    // A refused filter is not a failed list: the empty state says which and offers to clear.
    error: rejection === undefined ? listFailure : undefined,
    photosetQuery,
    headerActions: (
      <>
        <PhotoSortMenu
          sort={sort}
          onChange={photoSort.setSort}
          onReset={photoSort.explicit ? photoSort.reset : undefined}
          options={ranked ? RANKED_PHOTO_SORTS : PHOTO_SORTS}
        />
        <SearchFilterButton
          filters={filters}
          onChange={setFilters}
          onClear={clearFilters}
          favoriteRating={favoriteRating}
          resultCount={count ?? photosFlat.length}
          {...filterPanel}
        />
      </>
    ),
    // On the page's content edge: PhotoListView puts the bar under the header as it is.
    filterBar: (
      <Box px={PAGE_GUTTER_PX}>
        <SearchFilterChips
          filters={filters}
          onChange={setFilters}
          onClear={clearFilters}
          favoriteRating={favoriteRating}
        />
        {term && <SearchMatchChips term={term} />}
        {pending !== undefined && (filtered || photosFlat.length > 0) ? <PreparationNotice {...pending} /> : null}
      </Box>
    ),
  };
}
