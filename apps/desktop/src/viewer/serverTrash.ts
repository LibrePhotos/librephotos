import { endpoints } from "@librephotos/api-client/core";
import { clientFor } from "../edits/serverSync";
import { serverCall } from "../server/errors";
import { loadServerPhoto } from "./serverPhoto";
import type { ServerEntry } from "./source";

export async function setServerTrashed(file: ServerEntry, trashed: boolean): Promise<void> {
  const { server, userId, imageHash } = file.server;
  await serverCall(() => endpoints.setPhotosDeleted(clientFor({ server, userId }), [imageHash], trashed));
  void loadServerPhoto(file);
}
