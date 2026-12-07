import { useQuery, useQueryClient } from "@tanstack/react-query";
import { endpoints, libraryShareKeys, photoGridKeys, useApiClient, type LibraryShare } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";

export function useLibraryShares(enabled = true) {
  const client = useApiClient();
  const selfId = useAuthStore((s) => s.userId);
  const query = useQuery({
    queryKey: libraryShareKeys.list(),
    queryFn: () => endpoints.fetchLibraryShares(client),
    enabled,
  });
  const shares: LibraryShare[] = query.data ?? [];
  return {
    query,
    given: shares.filter((share) => share.owner.id === selfId),
    received: shares.filter((share) => share.recipient.id === selfId),
  };
}

export function useInvalidateLibraryShares() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: libraryShareKeys.all });
    void queryClient.invalidateQueries({ queryKey: photoGridKeys.all });
  };
}
