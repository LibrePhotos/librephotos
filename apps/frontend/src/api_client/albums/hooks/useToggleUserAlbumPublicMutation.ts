import { albumKeys, endpoints, photoGridKeys, type PublicSharingOptions } from "@librephotos/api-client";
import { useMutation } from "@tanstack/react-query";
import { apiClient, queryClient } from "../../api";
import { linkWrites } from "../../linkWrites";
import { mutationErrorMeta, type MutationErrorOptions } from "../../mutationErrors";

type ToggleUserAlbumPublicParams = {
  albumId: string;
  public: boolean;
  slug?: string;
  expires_at?: string | null; // ISO
  sharing_options?: PublicSharingOptions;
};

async function isAlbumPublic(albumId: string): Promise<boolean> {
  const albums = await endpoints.fetchUserAlbumsList(apiClient);
  return albums.some(album => String(album.id) === albumId && album.public);
}

async function writeAlbumLink(params: ToggleUserAlbumPublicParams): Promise<void> {
  const { albumId, public: isPublic, slug, expires_at, sharing_options } = params;
  const line = `album:${albumId}`;
  const send = () =>
    endpoints.setUserAlbumPublic(apiClient, {
      albumId,
      isPublic,
      slug,
      expiresAt: expires_at,
      sharingOptions: sharing_options,
    });
  const changesLink = slug !== undefined || expires_at !== undefined || sharing_options !== undefined;
  if (!isPublic) await linkWrites.close(line, send);
  else if (changesLink) await linkWrites.change(line, () => isAlbumPublic(albumId), send);
  else await linkWrites.open(line, send);
}

export const useToggleUserAlbumPublicMutation = (options: MutationErrorOptions = {}) =>
  useMutation({
    meta: mutationErrorMeta(options),
    mutationFn: writeAlbumLink,
    onSuccess: (_, { albumId }) => {
      queryClient.invalidateQueries({ queryKey: albumKeys.userAlbums() });
      queryClient.invalidateQueries({ queryKey: photoGridKeys.userAlbum(albumId) });
    },
  });
