import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { albumKeys, endpoints, useApiClient } from "@librephotos/api-client";

export function useLockedAlbumIds(enabled = true): ReadonlySet<number> {
  const client = useApiClient();
  const { data } = useQuery({
    queryKey: albumKeys.userAlbums(),
    queryFn: () => endpoints.fetchUserAlbumsList(client),
    enabled,
  });
  return useMemo(() => new Set((data ?? []).filter((album) => album.locked).map((album) => album.id)), [data]);
}
