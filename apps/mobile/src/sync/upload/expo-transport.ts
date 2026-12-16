/**
 * Real {@link UploadTransport} for the LibrePhotos chunked-upload endpoints
 * (apps/backend/api/views/upload.py). App-only: imported solely by sync/run.
 *
 * Auth: every call sends `Authorization: Bearer <token>`. The upload views used
 * to read the JWT from a `jwt` COOKIE only, which is a browser-ism — React
 * Native's `fetch` cannot reliably set a `Cookie` header (on iOS NSURLSession
 * owns the cookie store and drops or overrides it), so `complete()` arrived
 * unauthenticated and answered 403 while the native chunk upload — whose headers
 * *are* passed verbatim — answered 200. The backend now accepts the header on
 * both views; the cookie is still sent alongside so this client keeps working
 * against a server that has not been updated yet.
 */
import { File, FileMode, Paths, type FileHandle } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library/legacy";
import { ForeignAnswerError, markNetworkFailure } from "@librephotos/api-client";
import { isRecord, parseJson } from "@/lib/guards";
import { limited } from "@/lib/requests";
import { Md5 } from "@/sync/device/md5";
import {
  HttpError,
  parseCompleteResponse,
  type UploadCompleteInput,
  type UploadCompleteResult,
  type UploadFileInput,
  type UploadProgress,
  type UploadResult,
  type UploadResume,
  type UploadTransport,
} from "./transport";

export const COMPLETE_LIMIT_MS = 10 * 60_000;
export const UPLOAD_CHUNK_BYTES = 1_000_000;
const MAX_RESTARTS = 3;
const CHANGED = "the file changed while it was being uploaded";
const TOO_LARGE = "upload failed: HTTP 413, the server or its reverse proxy refused a 1 MB part as too large";

export type TransportDeps = {
  /** Bare server origin, no trailing slash, no `/api`. */
  serverAddress: () => string;
  getAccessToken: () => Promise<string | null>;
};

function authHeaders(token: string | null, withCookie: boolean): Record<string, string> {
  const h: Record<string, string> = {};
  if (token) {
    h.Authorization = `Bearer ${token}`;
    if (withCookie) h.Cookie = `jwt=${token}`;
  }
  return h;
}

/**
 * Network access IS allowed here, unlike in the hash pass: an upload cannot
 * happen without the bytes, and by the time we are here the user has turned
 * backup on and the Wi-Fi/charging gate has said yes. The iCloud path hands us
 * an already-resolved `file://` uri, so this is a no-op for it.
 */
async function resolveReadableUri(id: string, uri: string): Promise<string> {
  if (!uri.startsWith("ph://")) return uri;
  const info = await MediaLibrary.getAssetInfoAsync(id, { shouldDownloadFromNetwork: true });
  if (!info.localUri) throw new Error("could not resolve ph:// asset to a local uri");
  return info.localUri;
}

function httpError(what: string, endpoint: string, status: number, body: string): HttpError {
  const parsed = parseBody(body ?? "");
  const own = typeof parsed?.detail === "string" ? parsed.detail : "";
  let detail = own || (body ?? "").trim();
  if (detail.length > 300) detail = `${detail.slice(0, 300)}…`;
  const message = detail ? `${what} failed: HTTP ${status}: ${detail}` : `${what} failed: HTTP ${status}`;
  return new HttpError(message, status, own, endpoint, parsed ?? undefined);
}

function unreachable(error: unknown): never {
  throw markNetworkFailure(error);
}

function nextTick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

class SourceReader {
  private md5: Md5 | null;
  private position = 0;

  constructor(
    private readonly handle: FileHandle,
    measure: boolean
  ) {
    this.md5 = measure ? new Md5() : null;
  }

  async seek(target: number): Promise<void> {
    if (target < this.position) {
      this.handle.offset = 0;
      this.position = 0;
      if (this.md5) this.md5 = new Md5();
    }
    if (!this.md5) {
      this.handle.offset = target;
      this.position = target;
      return;
    }
    while (this.position < target) {
      this.read(Math.min(UPLOAD_CHUNK_BYTES, target - this.position));
      await nextTick();
    }
  }

  read(length: number): Uint8Array {
    const bytes = this.handle.readBytes(length);
    if (bytes.length !== length) throw new Error(CHANGED);
    this.md5?.update(bytes);
    this.position += bytes.length;
    return bytes;
  }

  digest(): string | undefined {
    return this.md5?.digest();
  }

  close(): void {
    this.handle.close();
  }
}

function partFilesFor(assetId: string): { part: File; staged: File } {
  const name = `upload-${assetId.replace(/[^A-Za-z0-9_-]/g, "_")}.part`;
  return { part: new File(Paths.cache, name), staged: new File(Paths.cache, "uploads", name) };
}

function removeParts(files: { part: File; staged: File }): void {
  for (const file of [files.part, files.staged]) if (file.exists) file.delete();
}

function parseBody(body: string): Record<string, unknown> | null {
  try {
    const parsed = parseJson(body);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function parseChunkAnswer(body: string): UploadResume {
  const parsed = parseBody(body);
  if (!parsed) throw new ForeignAnswerError("upload", "the answer is not JSON");
  if (typeof parsed.upload_id !== "string" || !parsed.upload_id) throw new ForeignAnswerError("upload", "the answer names no upload_id");
  if (typeof parsed.offset !== "number") throw new ForeignAnswerError("upload", "the answer names no offset");
  return { uploadId: parsed.upload_id, offset: parsed.offset };
}

function recover(status: number, body: string, uploadId: string): UploadResume | null {
  const parsed = parseBody(body);
  if (status === 400 && typeof parsed?.offset === "number") return { uploadId, offset: parsed.offset };
  const finished = status === 400 && typeof parsed?.detail === "string" && parsed.detail.includes("complete");
  if (status === 404 || status === 410 || finished) return { uploadId: "", offset: 0 };
  return null;
}

type PartRequest = {
  url: string;
  part: File;
  length: number;
  input: UploadFileInput;
  token: string | null;
  uploadId: string;
  offset: number;
  size: number;
};

async function sendPart(
  req: PartRequest,
  onProgress?: (p: UploadProgress) => void
): Promise<{ status: number; body: string }> {
  const { input, offset, size, length } = req;
  const parameters: Record<string, string> = { offset: String(offset), user: String(input.userId) };
  if (req.uploadId) parameters.upload_id = req.uploadId;
  const task = FileSystem.createUploadTask(
    req.url,
    req.part.uri,
    {
      httpMethod: "POST",
      sessionType: FileSystem.FileSystemSessionType.BACKGROUND,
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: "file",
      mimeType: input.type === "video" ? "video/mp4" : "application/octet-stream",
      parameters,
      headers: {
        "Content-Range": `bytes ${offset}-${offset + length - 1}/${size}`,
        ...authHeaders(req.token, true),
      },
    },
    (data) => {
      onProgress?.({ sent: offset + Math.min(data.totalBytesSent, length), total: size });
    }
  );
  const cancel = () => {
    void task.cancelAsync().catch(() => undefined);
  };
  if (input.signal?.aborted) throw new Error("upload stopped");
  input.signal?.addEventListener("abort", cancel, { once: true });
  let result: Awaited<ReturnType<typeof task.uploadAsync>>;
  try {
    result = await task.uploadAsync().catch(unreachable);
  } finally {
    input.signal?.removeEventListener("abort", cancel);
  }
  if (input.signal?.aborted) throw new Error("upload stopped");
  if (!result) unreachable(new Error("upload failed: no response"));
  return { status: result.status, body: result.body };
}

export function createExpoUploadTransport(deps: TransportDeps): UploadTransport {
  const base = () => deps.serverAddress().replace(/\/+$/, "");

  return {
    async exists(hash: string, runSignal?: AbortSignal): Promise<boolean> {
      const token = await deps.getAccessToken();
      return await limited(runSignal, async (signal) => {
        const res = await fetch(`${base()}/api/exists/${encodeURIComponent(hash)}/`, {
          method: "GET",
          headers: { Accept: "application/json", ...authHeaders(token, false) },
          signal,
        }).catch(unreachable);
        const body = await res.text().catch(unreachable);
        if (!res.ok) throw httpError("exists check", `/exists/${hash}/`, res.status, body);
        const json = parseBody(body);
        if (typeof json?.exists !== "boolean") throw new ForeignAnswerError("exists check", "the answer is not the server's");
        return json.exists;
      });
    },

    async uploadFile(
      input: UploadFileInput,
      onProgress?: (p: UploadProgress) => void
    ): Promise<UploadResult> {
      const token = await deps.getAccessToken();
      const uri = await resolveReadableUri(input.assetId, input.uri);
      const source = new File(uri);
      if (!source.exists) throw new Error("asset file not found on disk");
      const size = source.size;
      const modified = source.modificationTime;
      if (size === 0) throw new Error("the file is empty");
      const parts = partFilesFor(input.assetId);
      const { part } = parts;
      removeParts(parts);
      const reader = new SourceReader(source.open(FileMode.ReadOnly), input.md5 == null);
      try {
        let uploadId = input.resume?.uploadId ?? "";
        let offset = uploadId ? Math.min(Math.max(input.resume?.offset ?? 0, 0), size) : 0;
        let restarts = 0;
        await reader.seek(offset);
        while (offset < size) {
          if (input.signal?.aborted) throw new Error("upload stopped");
          const bytes = reader.read(Math.min(UPLOAD_CHUNK_BYTES, size - offset));
          if (!part.exists) part.create();
          part.write(bytes);
          const sent = await sendPart({ url: `${base()}/api/upload/`, part, length: bytes.length, input, token, uploadId, offset, size }, onProgress);
          if (sent.status === 413) throw new HttpError(TOO_LARGE, 413);
          if (sent.status >= 300) {
            const next = uploadId && restarts < MAX_RESTARTS ? recover(sent.status, sent.body, uploadId) : null;
            if (!next) throw httpError("upload", "/upload/", sent.status, sent.body);
            restarts += 1;
            uploadId = next.uploadId;
            offset = Math.min(next.offset, size);
            await reader.seek(offset);
            continue;
          }
          const answer = parseChunkAnswer(sent.body);
          if (answer.offset <= offset) throw new Error(`the server kept ${answer.offset} of ${offset + bytes.length} bytes`);
          uploadId = answer.uploadId;
          offset = Math.min(answer.offset, size);
          await reader.seek(offset);
          await input.onChunk?.({ uploadId, offset });
        }
        await reader.seek(size);
        const after = new File(uri);
        if (after.size !== size || after.modificationTime !== modified) throw new Error(CHANGED);
        return { uploadId, md5: input.md5 ?? reader.digest() };
      } finally {
        reader.close();
        removeParts(parts);
      }
    },

    async complete(input: UploadCompleteInput): Promise<UploadCompleteResult> {
      const token = await deps.getAccessToken();
      const form = new FormData();
      form.append("upload_id", input.uploadId);
      form.append("md5", input.md5);
      form.append("user", String(input.userId));
      form.append("filename", input.filename);
      if (input.deviceCreatedAt != null) form.append("device_created_at", String(input.deviceCreatedAt));
      if (input.deviceModifiedAt != null) form.append("device_modified_at", String(input.deviceModifiedAt));
      const send = async (signal: AbortSignal) => {
        const res = await fetch(`${base()}/api/upload/complete/`, {
          method: "POST",
          headers: { ...authHeaders(token, true) },
          body: form,
          signal,
        }).catch(unreachable);
        const body = await res.text().catch(unreachable);
        if (!res.ok) throw httpError("complete", "/upload/complete/", res.status, body);
        return parseCompleteResponse(body);
      };
      return await limited(input.signal, send, COMPLETE_LIMIT_MS);
    },
  };
}
