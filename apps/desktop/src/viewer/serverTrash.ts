import { endpoints } from "@librephotos/api-client/core";
import { clientFor } from "../edits/serverSync";
import { serverCall } from "../server/errors";
import { accountMatches, loadServerPhoto, useAccountMatches, useServerPhoto, type ServerPhotoState } from "./serverPhoto";
import type { ServerEntry } from "./source";

export async function setServerTrashed(file: ServerEntry, trashed: boolean): Promise<boolean> {
  const { server, userId, imageHash } = file.server;
  const answer = await serverCall(() => endpoints.setPhotosDeleted(clientFor({ server, userId }), [imageHash], trashed));
  void loadServerPhoto(file);
  return answer.updated_hashes?.includes(imageHash) ?? false;
}

export type TrashFacts = { owner: { id: number }; in_trashcan: boolean };

export function canTrashOnServer(file: ServerEntry, photo: TrashFacts | null): boolean {
  if (photo === null || !accountMatches(file)) return false;
  return photo.owner.id === file.server.userId && !photo.in_trashcan;
}

export function trashFactsOf(state: ServerPhotoState): TrashFacts | null {
  return state.status === "ready" ? state.data.photo : null;
}

export function useServerTrashable(file: ServerEntry | null): boolean {
  const state = useServerPhoto(file);
  const matches = useAccountMatches(file);
  return matches && file !== null && canTrashOnServer(file, trashFactsOf(state));
}
