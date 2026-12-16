import { endpoints, photoGridKeys, tagKeys } from "@librephotos/api-client";
import type { SmartTag, SmartTagReview, SmartTagSettings } from "@librephotos/api-client";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api";

const SMART_TAG_SUGGESTION_COUNT = 30;

export const useSmartTagQuery = (tagId: string, enabled: boolean) =>
  useQuery({
    queryKey: tagKeys.smart(tagId),
    queryFn: () => endpoints.fetchSmartTag(apiClient, tagId),
    enabled: enabled && !!tagId,
  });

export const useSmartTagSuggestionsQuery = (tagId: string, enabled: boolean) =>
  useQuery({
    queryKey: tagKeys.suggestions(tagId),
    queryFn: () => endpoints.fetchSmartTagSuggestions(apiClient, tagId, SMART_TAG_SUGGESTION_COUNT),
    enabled: enabled && !!tagId,
    staleTime: Infinity,
    gcTime: 0,
  });

const refreshTag = (queryClient: QueryClient, tagId: string, smart: SmartTag) => {
  queryClient.setQueryData(tagKeys.smart(tagId), smart);
  const suggestions = tagKeys.suggestions(tagId);
  void queryClient.invalidateQueries({
    queryKey: tagKeys.all,
    predicate: query => query.queryKey.length !== suggestions.length || query.queryKey.at(-1) !== suggestions.at(-1),
  });
  void queryClient.invalidateQueries({ queryKey: photoGridKeys.tagAlbum(tagId) });
  void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("search") });
};

export const useReviewSmartTagMutation = (tagId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (review: SmartTagReview) => endpoints.reviewSmartTag(apiClient, tagId, review),
    onSuccess: smart => refreshTag(queryClient, tagId, smart),
  });
};

export const useUpdateSmartTagMutation = (tagId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: SmartTagSettings) => endpoints.updateSmartTag(apiClient, tagId, settings),
    onSuccess: smart => refreshTag(queryClient, tagId, smart),
  });
};
