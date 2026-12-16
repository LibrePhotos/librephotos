import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  albumKeys,
  endpoints,
  useApiClient,
  type AlbumCollection,
  type UserAlbumInfo,
} from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";

export const NOT_IN_A_COLLECTION = "none";

export type CollectionFilter = number | typeof NOT_IN_A_COLLECTION | undefined;

export type CollectionCounts = { byCollection: ReadonlyMap<number, number>; none: number; all: number };

export function collectionNameTaken(collections: readonly AlbumCollection[], name: string, except?: number): boolean {
  const wanted = name.trim().toLocaleLowerCase();
  return collections.some((c) => c.id !== except && c.name.trim().toLocaleLowerCase() === wanted);
}

export function effectiveCollectionFilter(
  filter: CollectionFilter,
  collections: readonly AlbumCollection[] | undefined
): CollectionFilter {
  if (collections === undefined) return undefined;
  if (typeof filter !== "number") return filter;
  return collections.some((c) => c.id === filter) ? filter : undefined;
}

export function collectionIdsByAlbum(albums: readonly UserAlbumInfo[] | undefined): ReadonlyMap<number, readonly number[]> {
  return new Map((albums ?? []).map((album) => [album.id, album.collection_ids]));
}

export function inCollection(collectionIds: readonly number[] | undefined, filter: CollectionFilter): boolean {
  if (filter === undefined) return true;
  const ids = collectionIds ?? [];
  if (filter === NOT_IN_A_COLLECTION) return ids.length === 0;
  return ids.includes(filter);
}

export function collectionCounts(
  albumIds: readonly number[],
  idsByAlbum: ReadonlyMap<number, readonly number[]>
): CollectionCounts {
  const byCollection = new Map<number, number>();
  let none = 0;
  for (const albumId of albumIds) {
    const ids = idsByAlbum.get(albumId) ?? [];
    if (ids.length === 0) none += 1;
    for (const id of ids) byCollection.set(id, (byCollection.get(id) ?? 0) + 1);
  }
  return { byCollection, none, all: albumIds.length };
}

export function toggledId(ids: readonly number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
}

export function useAlbumCollectionsQuery() {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.albumCollections(),
    queryFn: () => endpoints.fetchAlbumCollections(client),
  });
}

export function useAlbumCollectionMutations() {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const failed = () => pushToast({ level: "error", message: t("albumCollections.failed") });
  const refreshCollections = () => queryClient.invalidateQueries({ queryKey: albumKeys.albumCollections() });

  const create = useMutation({
    mutationFn: (name: string) => endpoints.createAlbumCollection(client, name),
    onSuccess: (created) => {
      pushToast({ level: "info", message: t("albumCollections.created", { name: created.name }) });
      return refreshCollections();
    },
    onError: failed,
  });

  const rename = useMutation({
    mutationFn: ({ id, newName }: { id: number; name: string; newName: string }) =>
      endpoints.renameAlbumCollection(client, id, newName),
    onSuccess: (_, { name, newName }) => {
      pushToast({ level: "info", message: t("albumCollections.renamed", { oldName: name, newName }) });
      return refreshCollections();
    },
    onError: failed,
  });

  const remove = useMutation({
    mutationFn: ({ id }: { id: number; name: string }) => endpoints.deleteAlbumCollection(client, id),
    onSuccess: (_, { name }) => {
      pushToast({ level: "info", message: t("albumCollections.deleted", { name }) });
      return Promise.all([refreshCollections(), queryClient.invalidateQueries({ queryKey: albumKeys.userAlbums() })]);
    },
    onError: failed,
  });

  return { create, rename, remove };
}

export function useSetAlbumCollections(albumId: number, onFailed: () => void) {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  return useMutation({
    scope: { id: `album-collections-${albumId}` },
    mutationFn: (collectionIds: number[]) => endpoints.setUserAlbumCollections(client, albumId, collectionIds),
    onSuccess: ({ collection_ids }) => {
      queryClient.setQueryData<UserAlbumInfo[]>(albumKeys.userAlbums(), (albums) =>
        albums?.map((album) => (album.id === albumId ? { ...album, collection_ids } : album))
      );
    },
    onError: () => {
      pushToast({ level: "error", message: t("albumCollections.saveFailed") });
      onFailed();
    },
  });
}
