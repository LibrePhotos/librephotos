import { useMemo } from "react";
import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { endpoints, faceKeys, useApiClient, type NameSuggestion, type PersonFace } from "@librephotos/api-client";
import {
  faceListParams,
  sharedNameFaceParams,
  faceTabCounts,
  groupListParams,
  groupsShown,
  SUGGESTION_METHOD,
  SUGGESTION_MIN_CONFIDENCE,
  SUGGESTION_VIEW,
  type FaceGroup,
  type FaceTab,
  type FaceTabCounts,
} from "./faceTabs";

export function useFaceGroups(tab: FaceTab, enabled: boolean) {
  const client = useApiClient();
  const params = groupListParams(tab);
  const query = useQuery({
    queryKey: [...faceKeys.incomplete(), "phone", tab],
    queryFn: () => endpoints.fetchIncompleteFaces(client, params ?? {}),
    enabled: enabled && params !== null,
  });
  const groups = useMemo<FaceGroup[]>(() => groupsShown(tab, query.data ?? []), [tab, query.data]);
  return { groups, isLoading: params !== null && query.isLoading, isError: query.isError };
}

type FaceListParams = ReturnType<typeof faceListParams>;

function useFaceListPages(key: readonly unknown[], params: FaceListParams, enabled: boolean) {
  const client = useApiClient();
  const query = useInfiniteQuery({
    queryKey: [...faceKeys.personFaces(), "phone", ...key],
    queryFn: ({ pageParam }) => endpoints.fetchFaces(client, { ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
    enabled,
  });
  const faces = useMemo<PersonFace[]>(() => {
    const byId = new Map<number, PersonFace>();
    for (const page of query.data?.pages ?? []) {
      for (const face of page.results) if (!byId.has(face.id)) byId.set(face.id, face);
    }
    return [...byId.values()];
  }, [query.data]);
  return {
    faces,
    isLoading: query.isLoading,
    isError: query.isError,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
  };
}

export function useFacePages(tab: FaceTab, person: number | null, enabled: boolean) {
  const params = faceListParams(tab, person ?? 0);
  return useFaceListPages([tab, params.person ?? 0], params, enabled && (tab === "unknown" || person !== null));
}

export function useSharedNameFaces(suggestedName: number | null, enabled: boolean) {
  const params = sharedNameFaceParams(suggestedName ?? 0);
  return useFaceListPages(["shared", suggestedName ?? 0], params, enabled && suggestedName !== null);
}

const NO_CARDS: readonly NameSuggestion[] = [];

export function useSharedNameCards(enabled: boolean): readonly NameSuggestion[] {
  const client = useApiClient();
  const query = useQuery({
    queryKey: faceKeys.nameSuggestionList({ method: SUGGESTION_METHOD, minConfidence: SUGGESTION_MIN_CONFIDENCE }),
    queryFn: () => endpoints.fetchNameSuggestions(client, SUGGESTION_VIEW),
    enabled,
  });
  return query.data ?? NO_CARDS;
}

export function useFacesReviewCount(enabled: boolean) {
  const client = useApiClient();
  const request = { method: SUGGESTION_METHOD, minConfidence: SUGGESTION_MIN_CONFIDENCE };
  const query = useQuery({
    queryKey: faceKeys.reviewCount(request),
    queryFn: () =>
      endpoints.fetchFacesReviewCount(client, {
        analysisMethod: request.method,
        minConfidence: request.minConfidence,
        sharedNames: true,
      }),
    enabled,
  });
  return query.data?.suggested ?? null;
}

const COUNTED_TABS = ["inferred", "labeled", "deleted"] as const;

export function useFaceTabCounts(enabled: boolean): FaceTabCounts {
  const client = useApiClient();
  const results = useQueries({
    queries: COUNTED_TABS.map((tab) => ({
      queryKey: [...faceKeys.incomplete(), "phone", tab],
      queryFn: () => endpoints.fetchIncompleteFaces(client, groupListParams(tab) ?? {}),
      enabled,
    })),
  });
  const [inferred, labeled, deleted] = results.map((result) => result.data);
  return useMemo(() => faceTabCounts({ inferred, labeled, deleted }), [inferred, labeled, deleted]);
}
