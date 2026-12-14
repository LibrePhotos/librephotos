import { ApiError, endpoints, photoGridKeys } from "@librephotos/api-client";
import type { MediaType, SearchFilters, SearchSort } from "@librephotos/api-client";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { DEFAULT_MEDIA_TYPE, mediaTypeToBulkQuery } from "../../../components/photolist/mediaTypeFilter";
import { isSizeSort } from "../../../components/photolist/photoSort";
import { apiClient } from "../../api";
import { useCurrentUserSelfDetailsQuery } from "../../user/hooks/useCurrentUserSelfDetailsQuery";
import { usePhotoOrder } from "../../user/hooks/usePhotoOrder";

type SearchPhotosOptions = Readonly<{ sizeSortWithoutTerm?: boolean }>;

/**
 * A search: the words, the media button and the structured filters (#2259, #329). With filters the
 * words may be empty (the filter-only search page); without either nothing is asked.
 */
export const useSearchPhotosQuery = (
  searchTerm: string,
  mediaType?: MediaType,
  filters: SearchFilters = {},
  sort?: SearchSort,
  { sizeSortWithoutTerm = false }: SearchPhotosOptions = {}
) => {
  const { i18n } = useTranslation();
  const language = i18n.language;
  const { data: currentUser, isError: userFailed } = useCurrentUserSelfDetailsQuery();
  // The backend picks the response shape from this user setting, so the query
  // waits for the user (on a hard load of /search/<q> it is not loaded yet, and
  // a flat semantic result parsed as date groups failed with a toast) and is
  // keyed by it (switching the setting must not reuse the other shape). If the
  // user cannot be loaded, search anyway with the default shape rather than
  // never sending the query.
  const semantic = (currentUser?.semantic_search_topk ?? 0) > 0 || filters.similar_to !== undefined;
  const filtered = Object.values(filters).some(value => value !== undefined);
  const photoOrder = usePhotoOrder();
  const effectiveSort = sort ?? (semantic ? "relevance" : photoOrder.order);
  const keySort = endpoints.isDefaultSearchSort(effectiveSort, semantic) ? undefined : effectiveSort;
  const oneMediaType = (mediaType ?? DEFAULT_MEDIA_TYPE) !== DEFAULT_MEDIA_TYPE;
  const asked = searchTerm.length > 0 || filtered || oneMediaType || (sizeSortWithoutTerm && isSizeSort(effectiveSort));

  return useQuery({
    // Unfiltered searches keep their old key; a filtered one sits under it, so both refresh together.
    queryKey: filtered
      ? photoGridKeys.filteredSearch(
          searchTerm,
          mediaType ?? "all",
          semantic ? "semantic" : "grouped",
          filters,
          keySort,
          language
        )
      : photoGridKeys.search(searchTerm, mediaType ?? "all", semantic ? "semantic" : "grouped", keySort, language),
    queryFn: () =>
      endpoints.searchPhotos(
        apiClient,
        searchTerm,
        semantic,
        { ...mediaTypeToBulkQuery(mediaType), ...filters },
        keySort,
        language
      ),
    enabled: asked && (currentUser !== undefined || userFailed) && photoOrder.ready,
    // A 400 is a filter the server will not take (a person deleted elsewhere): asking again changes nothing.
    retry: (failures, error) => !(error instanceof ApiError && error.status === 400) && failures < 1,
  });
};
