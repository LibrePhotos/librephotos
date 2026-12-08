import { albumKeys, endpoints } from "@librephotos/api-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api";

const fetchUserAlbums = () => endpoints.fetchUserAlbumsList(apiClient);

export const useFetchUserAlbumsQuery = (skip: boolean = false) =>
  useQuery({
    queryKey: albumKeys.userAlbums(),
    queryFn: fetchUserAlbums,
    enabled: !skip,
  });

export const useRefreshUserAlbumCollections = (albumId: number | string) => {
  const queryClient = useQueryClient();
  return async () => {
    const albums = await queryClient.fetchQuery({
      queryKey: albumKeys.userAlbums(),
      queryFn: fetchUserAlbums,
      staleTime: 0,
    });
    return albums.find(album => album.id.toString() === albumId.toString())?.collection_ids;
  };
};
