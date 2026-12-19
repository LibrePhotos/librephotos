import { useMemo } from "react";
import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { endpoints, faceKeys, useApiClient, type PersonFace } from "@librephotos/api-client";
import {
  faceListParams,
  faceTabCounts,
  groupListParams,
  groupsShown,
  SUGGESTION_METHOD,
  SUGGESTION_MIN_CONFIDENCE,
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

export function useFacePages(tab: FaceTab, person: number | null, enabled: boolean) {
  const client = useApiClient();
  const params = faceListParams(tab, person ?? 0);
  const query = useInfiniteQuery({
    queryKey: [...faceKeys.personFaces(), "phone", tab, params.person ?? 0],
    queryFn: ({ pageParam }) => endpoints.fetchFaces(client, { ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
    enabled: enabled && (tab === "unknown" || person !== null),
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

export function useFacesReviewCount(enabled: boolean) {
  const client = useApiClient();
  const request = { method: SUGGESTION_METHOD, minConfidence: SUGGESTION_MIN_CONFIDENCE };
  const query = useQuery({
    queryKey: faceKeys.reviewCount(request),
    queryFn: () =>
      endpoints.fetchFacesReviewCount(client, { analysisMethod: request.method, minConfidence: request.minConfidence }),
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
