import type { UserAlbumInfo } from "@librephotos/api-client";
import type { MergeUserAlbumsParams } from "../../api_client/albums/types";

export function mergeTargetChoices(albums: UserAlbumInfo[], selectedIds: string[]) {
  return albums
    .filter(album => selectedIds.includes(`${album.id}`))
    .map(album => ({ value: `${album.id}`, label: album.title, disabled: album.locked }));
}

export function mergeRequest(selectedIds: string[], targetId: string): MergeUserAlbumsParams {
  return { targetId, sourceIds: selectedIds.filter(id => id !== targetId) };
}
