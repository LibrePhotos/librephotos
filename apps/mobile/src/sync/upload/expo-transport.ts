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
 *
 * The bytes go through `expo-file-system` `uploadAsync` (streams from disk,
 * background URLSession on iOS). v1 sends the whole file as a single chunk
 * (offset 0, full Content-Range) — valid against the chunked endpoint; true
 * multi-chunk resume is a Phase 4 enhancement (see handoff).
 */
import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library/legacy";
import { ApiError, ForeignAnswerError, markNetworkFailure } from "@librephotos/api-client";
import { isRecord, parseJson } from "@/lib/guards";
import { limited } from "@/lib/requests";
import {
  parseCompleteResponse,
  type UploadCompleteInput,
  type UploadCompleteResult,
  type UploadFileInput,
  type UploadProgress,
  type UploadResult,
  type UploadTransport,
} from "./transport";

const COMPLETE_LIMIT_MS = 10 * 60_000;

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

/**
 * Fold the server's own explanation into the thrown message.
 *
 * A bare "HTTP 400" in the sync log is exactly why the stuck-upload bug took a
 * device export to diagnose: the server always said *why* ("md5 checksum does
 * not match", "No scan directory configured"), and the client threw that away.
 */
function jsonOrNothing(body: string): unknown {
  try {
    return parseJson(body);
  } catch {
    return undefined;
  }
}

function httpError(what: string, endpoint: string, status: number, body: string): ApiError {
  let detail = (body ?? "").trim();
  const parsed = jsonOrNothing(detail);
  if (isRecord(parsed) && typeof parsed.detail === "string" && parsed.detail) detail = parsed.detail;
  if (detail.length > 300) detail = `${detail.slice(0, 300)}…`;
  const message = detail ? `${what} failed: HTTP ${status} — ${detail}` : `${what} failed: HTTP ${status}`;
  return new ApiError(status, endpoint, message, parsed);
}

function unreachable(error: unknown): never {
  throw markNetworkFailure(error);
}

export function createExpoUploadTransport(deps: TransportDeps): UploadTransport {
  const base = () => deps.serverAddress().replace(/\/+$/, "");

  return {
    async exists(hash: string, runSignal?: AbortSignal): Promise<boolean> {
      const token = await deps.getAccessToken();
      return await limited(runSignal, async (signal) => {
        const endpoint = `/exists/${encodeURIComponent(hash)}/`;
        const res = await fetch(`${base()}/api${endpoint}`, {
          method: "GET",
          headers: { Accept: "application/json", ...authHeaders(token, false) },
          signal,
        }).catch(unreachable);
        const body = await res.text().catch(unreachable);
        if (!res.ok) throw httpError("exists check", endpoint, res.status, body);
        const json = jsonOrNothing(body);
        if (!isRecord(json) || typeof json.exists !== "boolean") {
          throw new ForeignAnswerError("exists check", "the answer is not the server's");
        }
        return json.exists;
      });
    },

    async uploadFile(
      input: UploadFileInput,
      onProgress?: (p: UploadProgress) => void
    ): Promise<UploadResult> {
      const token = await deps.getAccessToken();
      const uri = await resolveReadableUri(input.assetId, input.uri);
      // Checksum the bytes we are about to send, in the same stat call that
      // sizes them — the completion call must not checksum a stale hash from
      // the hash pass (see UploadResult.md5). When the caller already measured
      // these exact bytes (the iCloud path checksums the original as it lands),
      // take its answer and stat for the size only: re-reading a just-downloaded
      // original to learn what we were told is the second half of paying twice.
      const stat = await FileSystem.getInfoAsync(uri, { md5: input.md5 == null });
      if (!stat.exists) throw new Error("asset file not found on disk");
      const size = stat.size ?? 0;
      const md5 = input.md5 ?? stat.md5 ?? undefined;

      const task = FileSystem.createUploadTask(
        `${base()}/api/upload/`,
        uri,
        {
          httpMethod: "POST",
          sessionType: FileSystem.FileSystemSessionType.BACKGROUND,
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          fieldName: "file",
          mimeType: input.type === "video" ? "video/mp4" : "application/octet-stream",
          parameters: { offset: "0", user: String(input.userId) },
          headers: {
            // Whole file as a single chunk: 0..size-1 / size.
            "Content-Range": `bytes 0-${Math.max(0, size - 1)}/${size}`,
            ...authHeaders(token, true),
          },
        },
        (data) => {
          onProgress?.({ sent: data.totalBytesSent, total: data.totalBytesExpectedToSend });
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
      if (result.status >= 300) throw httpError("upload", "/upload/", result.status, result.body);
      const parsed = jsonOrNothing(result.body);
      const uploadId = isRecord(parsed) && typeof parsed.upload_id === "string" ? parsed.upload_id : "";
      if (!uploadId) throw new ForeignAnswerError("upload", "the answer names no upload_id");
      return { uploadId, md5 };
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
