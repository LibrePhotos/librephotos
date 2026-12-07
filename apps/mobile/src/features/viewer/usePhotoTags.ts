import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { endpoints, tagKeys, useApiClient, type ApiClient } from "@librephotos/api-client";
import { sendInChunks, type ChunkedOutcome } from "@/features/selection/sendInChunks";

/**
 * A photo's tags (the user's own labels, `/tags/?photo=`), and adding and
 * removing them. Online-only: the mirror has no tag→photo membership, so there
 * is nothing an offline edit could be applied to (doc 07, capability #50).
 */
export function usePhotoTags(photoId: string | null, enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: tagKeys.photo(photoId ?? ""),
    queryFn: () => {
      if (!photoId) throw new Error("no photo");
      return endpoints.fetchPhotoTags(client, photoId);
    },
    enabled: enabled && !!photoId,
  });
}

/** Every tag of the user, for suggestions while typing; fetched only while the editor is open. */
export function useAllTags(enabled: boolean) {
  const client = useApiClient();
  const query = useQuery({
    queryKey: tagKeys.list(),
    queryFn: () => endpoints.fetchTagAlbumsList(client),
    enabled,
  });
  return query.data ?? [];
}

export async function tagPhotos(
  client: ApiClient,
  name: string,
  known: readonly { id: number; name: string }[],
  photos: readonly string[]
): Promise<ChunkedOutcome> {
  const tag = known.find((k) => k.name === name) ?? (await endpoints.createTag(client, name));
  return await sendInChunks(photos, async (part) => {
    await endpoints.addPhotosToTag(client, tag.id, part);
    return part.length;
  });
}

export function useTagEdits(photoId: string | null) {
  const client = useApiClient();
  const queryClient = useQueryClient();

  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: tagKeys.all }), [queryClient]);

  /** Tag the photo with `name`, creating the tag when the user has none by that name. */
  const addTag = useCallback(
    async (name: string, known: { id: number; name: string }[]) => {
      if (!photoId) return;
      const outcome = await tagPhotos(client, name, known, [photoId]);
      await refresh();
      if (outcome.failed > 0) throw new Error("the tag was not added");
    },
    [client, photoId, refresh]
  );

  const removeTag = useCallback(
    async (tagId: number) => {
      if (!photoId) return;
      await endpoints.removePhotosFromTag(client, tagId, [photoId]);
      await refresh();
    },
    [client, photoId, refresh]
  );

  return { addTag, removeTag };
}
