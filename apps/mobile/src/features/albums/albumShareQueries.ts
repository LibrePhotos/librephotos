import { useQuery, useQueryClient } from "@tanstack/react-query";
import { albumKeys, endpoints, photoGridKeys, useApiClient } from "@librephotos/api-client";

export const albumShareKey = (albumId: number) => [...photoGridKeys.userAlbum(String(albumId)), "share"] as const;

export function useAlbumShareQuery(albumId: number, enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: albumShareKey(albumId),
    queryFn: () => endpoints.fetchUserAlbum(client, albumId),
    enabled,
  });
}

export function useInvalidateAlbumSharing(albumId: number) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: albumShareKey(albumId) });
    void queryClient.invalidateQueries({ queryKey: albumKeys.userAlbums() });
    void queryClient.invalidateQueries({ queryKey: albumKeys.sharedByMe() });
  };
}
