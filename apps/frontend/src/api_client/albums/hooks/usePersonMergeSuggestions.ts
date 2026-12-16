import {
  albumKeys,
  ApiError,
  endpoints,
  faceKeys,
  photoGridKeys,
  photoKeys,
  Photoset,
  statsKeys,
  type PersonMergeSuggestion,
  type PersonMergeSuggestionsFilter,
} from "@librephotos/api-client";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";

export const MERGE_SUGGESTIONS_LIMIT = 50;

export const CONFIDENT_SIMILARITY = 0.9;

export type MergeSuggestionPair = Pick<PersonMergeSuggestion, "person" | "other">;

export type BulkMergeResult = { merged: number; skipped: number; failed: number };

export const mergeSuggestionKey = ({ person, other }: MergeSuggestionPair) => `${person.id}-${other.id}`;

function invalidateMergedPeople(queryClient: QueryClient) {
  return Promise.all(
    [
      photoGridKeys.dateAlbumLists(Photoset.PERSON),
      photoGridKeys.dateAlbumDays(Photoset.PERSON),
      albumKeys.peopleAlbums(),
      faceKeys.personFaces(),
      faceKeys.incomplete(),
      faceKeys.reviewCounts(),
      statsKeys.counts(),
      photoKeys.details(),
    ].map(queryKey => queryClient.invalidateQueries({ queryKey }))
  );
}

export const useFetchPersonMergeSuggestionsQuery = (people: PersonMergeSuggestionsFilter, enabled = true) =>
  useQuery({
    queryKey: albumKeys.personMergeSuggestions(people),
    queryFn: () => endpoints.fetchPersonMergeSuggestions(apiClient, { people, limit: MERGE_SUGGESTIONS_LIMIT }),
    enabled,
  });

export const useDismissPersonMergeSuggestionMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ person, other }: MergeSuggestionPair) =>
      endpoints.dismissPersonMergeSuggestion(apiClient, person.id, other.id),
    onSuccess: (_result, pair) => {
      const dismissed = mergeSuggestionKey(pair);
      queryClient.setQueriesData<PersonMergeSuggestion[]>({ queryKey: albumKeys.personMergeSuggestionLists() }, rows =>
        rows?.filter(row => mergeSuggestionKey(row) !== dismissed)
      );
    },
  });
};

export async function mergeSuggestedPairs(pairs: readonly MergeSuggestionPair[]): Promise<BulkMergeResult> {
  const gone = new Set<number>();
  let merged = 0;
  let skipped = 0;
  let failed = 0;
  for (const { person, other } of pairs) {
    if (gone.has(person.id) || gone.has(other.id) || person.id === other.id) {
      skipped += 1;
      continue;
    }
    try {
      await endpoints.mergePerson(apiClient, person.id, other.id);
      gone.add(other.id);
      merged += 1;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) skipped += 1;
      else failed += 1;
    }
  }
  return { merged, skipped, failed };
}

export const useMergeSuggestedPeopleMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pairs: readonly MergeSuggestionPair[]) => mergeSuggestedPairs(pairs),
    onSuccess: ({ merged, skipped, failed }) => notification.mergeSuggestedPeople(merged, skipped, failed),
    onSettled: () => invalidateMergedPeople(queryClient),
  });
};
