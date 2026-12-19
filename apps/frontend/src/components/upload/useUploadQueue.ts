import { ApiError, type UploadCompleteResponse } from "@librephotos/api-client";
import { useRef } from "react";
import {
  invalidateUploadQueries,
  isUploadAlbumRefusal,
  sealUploadImports,
  uploadExists,
  useRefreshUploadAlbums,
  useUploadFinishedMutation,
  useUploadMutation,
} from "../../api_client/upload";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import i18n from "../../i18n";
import { fileExistingIntoAlbums, type ExistingInAlbum } from "./albumFiling";
import { calculateChunks, calculateMD5, UploadCancelledError } from "./chunkedUpload";
import { modifiedFields } from "./modifiedFields";
import {
  nextPending,
  type AlbumOutcome,
  type Finished,
  type QueueRun,
  type UploadAlbumTarget,
  type UploadItem,
} from "./uploadQueueState";
import { fenceFor, uploadQueueStore, useQueueState, type Fence, type QueueStore } from "./uploadQueueStore";

export type UploadQueue = {
  items: UploadItem[];
  run: QueueRun;
  /** The worker is running (`run` is not idle). */
  isUploading: boolean;
  /** Append files to the queue, filed into `album` when given, and start uploading if idle. */
  start: (files: File[], album?: UploadAlbumTarget) => void;
  /** Re-queue these items; one not failed or cancelled by now (a second click) is ignored. */
  retry: (ids: readonly string[]) => void;
  /**
   * Stop the running upload: waiting files and the file in flight end as "cancelled",
   * finished files stay. Files added afterwards upload normally.
   */
  cancel: () => void;
  /** Clear the list. Ignored while an upload is running. */
  reset: () => void;
};

/** What one file's run ends in: whether a new file landed, the album it was filed into, its import job. */
type Processed = { uploaded: boolean; filedInto?: number; jobId?: string; existing?: ExistingInAlbum };

/** How the server took a completed upload: its import job and photo, or a file it already had. */
type Completed = { albumOutcome?: AlbumOutcome; answer: UploadCompleteResponse };

/** The row of a completed upload; the server answers a file it already had with `detail` and no job. */
const finishedRow = ({ albumOutcome, answer }: Completed): Finished => {
  const photoId = answer.photo_id ?? undefined;
  if (!answer.job_id && answer.detail) return { status: "duplicate", albumOutcome, photoId };
  return { status: "done", albumOutcome, jobId: answer.job_id ?? undefined, photoId };
};

/** What one run of the worker collects for the end of the run. */
type Run = { uploadedAny: boolean; filled: Set<number>; jobIds: Set<string>; existing: ExistingInAlbum[] };

type User = { id: number; datetime_rules: string };

const sequentially = <T>(list: T[], fn: (item: T) => Promise<void>): Promise<void> =>
  list.reduce((chain, item) => chain.then(() => fn(item)), Promise.resolve());

let nextId = 0;
const newId = () => {
  nextId += 1;
  return `upload-${Date.now()}-${nextId}`;
};

const errorMessage = (err: unknown): string => {
  if (err instanceof ApiError && err.serverMessage) return err.serverMessage;
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err) return err;
  return "";
};

/** A file the library already has, to file into its album once the queue drains. */
const existingIn = (item: UploadItem, photoId: string | null | undefined): ExistingInAlbum | undefined =>
  item.album && photoId ? { itemId: item.id, albumId: item.album.id, photoId } : undefined;

const note = (current: Run, { uploaded, filedInto, jobId, existing }: Processed) => {
  current.uploadedAny = uploaded || current.uploadedAny;
  if (filedInto !== undefined) current.filled.add(filedInto);
  if (jobId) current.jobIds.add(jobId);
  if (existing) current.existing.push(existing);
};

/**
 * Upload state that outlives the button which started it: files are pushed
 * through one sequential worker (the server is easily overwhelmed by parallel
 * chunk streams) and each file keeps its own status for the progress card.
 * When the worker drains, the run's import jobs are sealed (#2737); the photo
 * queries are refreshed as the server makes the photos ready
 * (`useUploadProcessing`), or at once by a server that names no import job.
 * Every change goes through `reduceQueue` (`uploadQueueState.ts`).
 */
export function useUploadQueue(store: QueueStore = uploadQueueStore): UploadQueue {
  const { data: userSelfDetails } = useCurrentUserSelfDetailsQuery();
  const uploadMutation = useUploadMutation();
  // The card reports a failed file, and an album refusal is retried without the album.
  const uploadFinishedMutation = useUploadFinishedMutation({ reportsErrors: true });
  const refreshAlbums = useRefreshUploadAlbums();
  const { items, run } = useQueueState(store);
  const { dispatch } = store;

  const userRef = useRef(userSelfDetails);
  userRef.current = userSelfDetails;

  const uploadFile = async (item: UploadItem, user: User, md5: string, fence: Fence): Promise<Completed> => {
    const throwIfCancelled = () => {
      if (fence.cancelled()) throw new UploadCancelledError();
    };
    const { file } = item;
    let offset = 0;
    let uploadId = "";
    let sent = 0;
    await sequentially(calculateChunks(file), async chunk => {
      throwIfCancelled();
      const formData = new FormData();
      if (uploadId) formData.append("upload_id", uploadId);
      formData.append("file", chunk);
      formData.append("md5", "");
      formData.append("offset", offset.toString());
      formData.append("user", user.id.toString());
      const response = await uploadMutation.mutateAsync({
        form_data: formData,
        offset,
        chunk_size: chunk.size,
        owner: fence.ownerUser(),
      });
      offset = response.offset;
      uploadId = response.upload_id;
      sent += chunk.size;
      fence.send({ type: "progress", id: item.id, progress: file.size ? Math.round((sent / file.size) * 100) : 100 });
    });

    throwIfCancelled();
    return completeUpload(
      item,
      {
        upload_id: uploadId,
        md5,
        user: user.id.toString(),
        filename: file.name,
        ...modifiedFields(file, user.datetime_rules),
      },
      fence
    );
  };

  const complete = (fence: Fence, fields: Record<string, string>, albumId?: number) => {
    const formData = new FormData();
    Object.entries(fields).forEach(([key, value]) => formData.append(key, value));
    if (albumId !== undefined) formData.append("album_id", albumId.toString());
    return uploadFinishedMutation.mutateAsync({ formData, shouldInvalidate: false, owner: fence.ownerUser() });
  };

  /**
   * Completes the upload into its album. An album the server refuses (locked or deleted since)
   * leaves the staged file in place, so it is completed again into the library alone.
   */
  const completeUpload = async (item: UploadItem, fields: Record<string, string>, fence: Fence): Promise<Completed> => {
    if (!item.album) return { answer: await complete(fence, fields) };
    try {
      return { answer: await complete(fence, fields, item.album.id) };
    } catch (err) {
      if (!isUploadAlbumRefusal(err) || fence.cancelled()) throw err;
      return { answer: await complete(fence, fields), albumOutcome: "library_only" };
    }
  };

  const processOne = async (item: UploadItem, fence: Fence): Promise<Processed> => {
    try {
      const user = userRef.current;
      if (!user) throw new Error(i18n.t("upload.not_signed_in"));

      // The server cannot store an empty file (there is no chunk to send), and
      // waiting on one used to stall every file queued after it.
      if (item.file.size === 0) throw new Error(i18n.t("upload.empty_file"));

      fence.send({ type: "hashing", id: item.id });
      const md5 = await calculateMD5(item.file, fence.cancelled);
      if (fence.cancelled()) throw new UploadCancelledError();
      const known = await uploadExists(md5, user.id, { owner: fence.ownerUser() });
      if (known.exists) {
        fence.send({ type: "finished", id: item.id, result: { status: "duplicate" } });
        return { uploaded: false, existing: existingIn(item, known.photo_id) };
      }

      fence.send({ type: "uploading", id: item.id });
      const completed = await uploadFile(item, user, md5, fence);
      const row = finishedRow(completed);
      fence.send({ type: "finished", id: item.id, result: row });
      if (row.status === "duplicate") return { uploaded: false };
      return { uploaded: true, filedInto: completed.albumOutcome ? undefined : item.album?.id, jobId: row.jobId };
    } catch (err) {
      fence.send({
        type: "stopped",
        id: item.id,
        result: fence.cancelled() ? { status: "cancelled" } : { status: "error", error: errorMessage(err) },
      });
      return { uploaded: false };
    }
  };

  const fileExisting = async (existing: ExistingInAlbum[], fence: Fence): Promise<number[]> => {
    if (!fence.live()) return [];
    const outcomes = await fileExistingIntoAlbums(existing);
    fence.send({ type: "filed", outcomes });
    return outcomes.filter(o => o.outcome === "added_existing").map(o => o.albumId);
  };

  const finishRun = (current: Run) => {
    void sealUploadImports([...current.jobIds]);
    if (current.uploadedAny && current.jobIds.size === 0) invalidateUploadQueries();
    refreshAlbums([...current.filled]);
    void drain();
  };

  const drain = async (): Promise<void> => {
    if (store.get().run !== "idle" || !nextPending(store.get())) return;
    const fence = fenceFor(store);
    fence.send({ type: "runStarted" });
    const current: Run = { uploadedAny: false, filled: new Set(), jobIds: new Set(), existing: [] };
    const next = async (): Promise<void> => {
      const queued = fence.live() ? nextPending(store.get()) : undefined;
      if (!queued) return;
      note(current, await processOne(queued, fence));
      fence.send({ type: "fileEnded" });
      await next();
    };
    try {
      await next();
      (await fileExisting(current.existing, fence)).forEach(id => current.filled.add(id));
    } finally {
      fence.send({ type: "runEnded" });
      if (fence.live()) finishRun(current);
    }
  };

  const start = (files: File[], album?: UploadAlbumTarget) => {
    dispatch({
      type: "added",
      items: files.map(file => ({ id: newId(), file, status: "pending", progress: 0, album })),
    });
    void drain();
  };

  const retry = (ids: readonly string[]) => {
    dispatch({ type: "retried", ids });
    void drain();
  };

  const cancel = () => dispatch({ type: "cancel" });

  const reset = () => dispatch({ type: "reset" });

  return { items, run, isUploading: run !== "idle", start, retry, cancel, reset };
}
