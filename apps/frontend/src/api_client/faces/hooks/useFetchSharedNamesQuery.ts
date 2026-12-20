import { faceKeys } from "@librephotos/api-client";
import type { NameSuggestionListRequest } from "@librephotos/api-client";
import { useQuery } from "@tanstack/react-query";
import { fetchSharedNames, withPlaceholders } from "../faceListCache";

export const useFetchSharedNamesQuery = (request: NameSuggestionListRequest, enabled = true) =>
  useQuery({
    queryKey: faceKeys.nameSuggestionList(request),
    queryFn: async () => withPlaceholders(await fetchSharedNames(request)),
    enabled,
  });
