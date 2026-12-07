/**
 * App wiring for outbox replay: builds a real {@link OutboxExecutor} over the
 * api-client mutation endpoints and exposes `replayOutbox` for the
 * `outbox_replay` job seam. Imports the app api-client singleton, so this module
 * is never pulled into the Node test project — the pure `drainOutbox` core in
 * ./replay is what the unit tests exercise.
 */
import { t } from "i18next";
import { endpoints, serverAnswers } from "@librephotos/api-client";
import type { AppDatabase } from "@librephotos/local-db";
import { apiClient } from "@/lib/apiClient";
import { runClient } from "@/lib/requests";
import { refusalMessage } from "@/lib/refusalMessage";
import { useToastStore } from "@/stores/toasts";
import { drainOutbox, type DrainOptions, type OutboxExecutor, type OutboxReplayResult } from "./replay";

export function createApiOutboxExecutor(client = apiClient): OutboxExecutor {
  return {
    favorite: async (p) => {
      await endpoints.setPhotosFavorite(client, p.imageHashes, p.favorite);
    },
    hide: async (p) => {
      await endpoints.setPhotosHidden(client, p.imageHashes, p.hidden);
    },
    trash: async (p) => {
      await endpoints.setPhotosDeleted(client, p.imageHashes, p.deleted);
    },
    archive: async (p) => {
      await endpoints.setPhotosArchived(client, p.imageHashes, p.archived);
    },
    rating: async (p) => {
      await endpoints.setPhotoRating(client, p.imageHash, p.rating);
    },
    caption: async (p) => {
      await endpoints.savePhotoCaption(client, p.imageHash, p.caption);
    },
    albumAdd: async (p) => {
      await endpoints.addPhotosToUserAlbumById(client, p.albumId, p.photoIds);
    },
    albumRemove: async (p) => {
      await endpoints.removePhotosFromUserAlbum(client, p.albumId, p.imageHashes);
    },
    albumCreate: async (p) => {
      const res = await endpoints.createUserAlbum(client, p.title, p.photoIds);
      return { id: res.id };
    },
    albumRename: async (p) => {
      await endpoints.renameUserAlbum(client, p.albumId, p.title);
    },
    albumDelete: async (p) => {
      await endpoints.deleteUserAlbum(client, p.albumId);
    },
    albumCover: async (p) => {
      await endpoints.setUserAlbumCover(client, p.albumId, p.photoId);
    },
    personRename: async (p) => {
      await endpoints.renamePerson(client, p.personId, p.name);
    },
    serverAnswers: () => serverAnswers(client),
  };
}

/**
 * The `outbox_replay` job's body — drain a bounded slice of the outbox through
 * the real endpoints. Bounded because the job contract is "finish well under a
 * second"; the handler re-enqueues while rows remain.
 */
export async function replayOutbox(
  db: AppDatabase,
  opts: Pick<DrainOptions, "signal" | "log" | "maxRows"> = {}
): Promise<OutboxReplayResult> {
  return drainOutbox(db, createApiOutboxExecutor(runClient(apiClient, opts.signal)), {
    ...opts,
    onToast: (toast) => useToastStore.getState().push({ level: toast.level, message: refusalMessage(toast, t) }),
  });
}
