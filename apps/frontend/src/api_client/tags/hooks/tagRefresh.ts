import { photoGridKeys, tagKeys } from "@librephotos/api-client";
import type { QueryClient } from "@tanstack/react-query";

export function refreshTagViews(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: tagKeys.all });
  void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("tagAlbum") });
  void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("search") });
}
