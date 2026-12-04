import { endpoints, POLL_ARCHIVE_MS, pollUntil } from "@librephotos/api-client";
import type { BulkPhotoQuery, PhotoDownloadFile } from "@librephotos/api-client";
import { useMutation } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import { ApiError } from "../../apiError";
import { mediaUrl } from "../../media/mediaUrl";
import { saveMediaFile } from "../../media/saveMedia";
import { FilesNotFoundError, savePhotoFile } from "../../media/savePhotoFile";

// Downloads still waiting on their archive job or on the file; cancelPhotoDownloads() aborts them.
const activeDownloads = new Set<AbortController>();

/** Stops following every photo download that is still running. The archive job itself is not cancelled. */
export function cancelPhotoDownloads() {
  for (const controller of activeDownloads) {
    controller.abort();
  }
}

async function downloadFile(fileUuid: string, signal: AbortSignal) {
  // Served by the backend (UnifiedMediaAccessView), which appends the
  // requester's user id and ".zip" itself. It works behind the proxy (X-Accel)
  // and without it; the old nginx-only /api/downloads/ route 404ed on the
  // unified image, the Windows build and native dev.
  await saveMediaFile(mediaUrl.zip(fileUuid), "photos.zip", { signal });
}

type IndividualMutationArgs = {
  select_all?: false;
  image_hashes: string[];
  userId: number | null;
  includeStackedPhotos?: boolean;
};

type SelectAllMutationArgs = {
  select_all: true;
  query: BulkPhotoQuery;
  excluded_hashes?: string[];
  userId: number | null;
  includeStackedPhotos?: boolean;
};

type DownloadMutationArgs = IndividualMutationArgs | SelectAllMutationArgs;

const MANY_PHOTOS = 2;

async function downloadArchive(jobId: string, fileName: string, signal: AbortSignal) {
  const archive = await pollUntil(() => endpoints.fetchPhotoDownloadStatus(apiClient, jobId), {
    isDone: ({ status }) => status === "SUCCESS" || status === "FAILURE",
    intervalMs: POLL_ARCHIVE_MS,
    signal,
  });
  if (archive.status === "FAILURE") {
    if (archive.files_not_found) throw new FilesNotFoundError(`Archive job ${jobId} found no file`);
    throw new Error(`Archive job ${jobId} failed`);
  }
  await downloadFile(fileName, signal);
  await endpoints.deletePhotoDownload(apiClient, fileName);
  const included = archive.files_included ?? 0;
  const total = archive.files_total ?? 0;
  if (included < total) notification.downloadIncomplete(included, total);
  else notification.downloadCompleted();
}

async function downloadSingleFile(file: PhotoDownloadFile, signal: AbortSignal) {
  const { image_hash: imageHash, name, video } = file;
  await savePhotoFile({ url: mediaUrl.originalPhoto(imageHash), name, video }, { signal });
  if (!video) notification.downloadCompleted();
}

type Start = Awaited<ReturnType<typeof endpoints.startPhotoDownload>>;

async function followDownload(start: Start, signal: AbortSignal) {
  if (start.file) await downloadSingleFile(start.file, signal);
  else if (start.job_id && start.url) await downloadArchive(start.job_id, start.url, signal);
  else throw new Error("The download has neither a file nor an archive job");
}

const isRefusedFile = (error: unknown) => error instanceof FilesNotFoundError || error instanceof ApiError;

// Download photos. The mutation is pending until the archive is saved, so isPending covers the
// whole download. A cancelled download rejects without a failure toast.
export const useDownloadPhotosMutation = () =>
  useMutation({
    mutationFn: async (args: DownloadMutationArgs) => {
      const { userId, includeStackedPhotos = false } = args;
      notification.downloadStarting();

      if (!userId) {
        notification.downloadFailed();
        throw new Error("User ID is required for download");
      }

      const selection = args.select_all
        ? { imageHashes: [], selectAll: { query: args.query, excludedHashes: args.excluded_hashes } }
        : { imageHashes: args.image_hashes, selectAll: undefined };

      const controller = new AbortController();
      activeDownloads.add(controller);
      try {
        const startDownload = (allowSingleFile: boolean) =>
          endpoints.startPhotoDownload(apiClient, selection.imageHashes, {
            selectAll: selection.selectAll,
            includeStackedPhotos,
            allowSingleFile,
          });
        const start = await startDownload(true);
        try {
          await followDownload(start, controller.signal);
        } catch (error) {
          if (!start.file || controller.signal.aborted || !isRefusedFile(error)) throw error;
          await followDownload(await startDownload(false), controller.signal);
        }
        return { success: true };
      } catch (err) {
        if (!controller.signal.aborted) {
          if (err instanceof FilesNotFoundError) {
            notification.downloadNotFound(args.select_all ? MANY_PHOTOS : args.image_hashes.length);
          } else {
            notification.downloadFailed();
          }
        }
        throw err;
      } finally {
        activeDownloads.delete(controller);
      }
    },
  });
