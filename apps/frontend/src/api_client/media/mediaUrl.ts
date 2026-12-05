/**
 * Files under `/media/` (thumbnails, originals, videos, face crops, download
 * archives): the one place in the web app that builds their URLs and fetches
 * them. They are not API calls: the backend serves them outside `/api` and
 * authorizes them by the session cookies, so a fetch sends credentials and
 * goes around the API client's token and 401 handling.
 *
 * The builders are the shared ones from @librephotos/api-client (mobile uses
 * the same paths) with this app's server address bound.
 */
import {
  bigThumbnailUrl,
  embeddedMediaUrl,
  faceUrl,
  photoUrl,
  squarePosterUrl,
  squareThumbnailUrl,
  videoUrl,
  zipUrl,
} from "@librephotos/api-client";
import { ApiError } from "../apiError";
import { serverAddress, shareAddress } from "../urls";

/** Media URLs relative to this app's server address (same origin, cookies ride along). */
export const mediaUrl = {
  /** The grid thumbnail (500px high). */
  squareThumbnail: (imageHash: string) => squareThumbnailUrl(serverAddress, imageHash),
  /** A video's still poster for the grid (#2026); only for a video whose `video_poster` is true. */
  squarePoster: (imageHash: string) => squarePosterUrl(serverAddress, imageHash),
  /** The lightbox picture and video poster. */
  bigThumbnail: (imageHash: string) => bigThumbnailUrl(serverAddress, imageHash),
  /** The original file. */
  photo: (imageHash: string) => photoUrl(serverAddress, imageHash),
  originalPhoto: (imageHash: string) => `${photoUrl(serverAddress, imageHash)}?original=1`,
  /** A video's stream (`.mp4` only tells the browser the type; the server ignores it). */
  video: (imageHash: string) => videoUrl(serverAddress, imageHash),
  /** A motion photo's embedded clip. */
  embedded: (imageHash: string) => embeddedMediaUrl(serverAddress, imageHash),
  /** A face crop, by the file name of its stored image. */
  face: (fileName: string) => faceUrl(serverAddress, fileName),
  /** A finished download archive, by the name the download job returned. */
  zip: (fileName: string) => zipUrl(serverAddress, fileName),
};

/** Absolute media URLs for a link that leaves the app (copied or shared): the origin plus the subpath. */
export const shareMediaUrl = {
  photo: (imageHash: string) => photoUrl(shareAddress, imageHash),
};

/**
 * Fetch a media file with the session cookies. A response outside 2xx rejects
 * with an ApiError carrying its status, like an API call; no toast is shown.
 */
export async function fetchMedia(url: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, { ...init, credentials: "include" });
  if (!response.ok) {
    throw new ApiError(`Fetching ${url} failed with HTTP ${response.status}`, response.status, null, url);
  }
  return response;
}

export type DriveProblem = "driveaway" | "anotherdrive";

const DRIVE_PROBLEMS: Partial<Record<string, DriveProblem>> = {
  drive_not_connected: "driveaway",
  another_drive: "anotherdrive",
};

export function driveProblem(code: string | null): DriveProblem | null {
  return (code !== null && DRIVE_PROBLEMS[code]) || null;
}

/** What a HEAD request for a media file answered: its status and the server's `X-Media-Error` reason. */
export type MediaProbe = { status: number; mediaError: string | null };

/**
 * Ask for a media file's status without downloading it (HEAD). Any status
 * resolves, since telling them apart is the point; only a request that never
 * got an answer rejects.
 */
export async function probeMedia(url: string, init: RequestInit = {}): Promise<MediaProbe> {
  const response = await fetch(url, { ...init, method: "HEAD", credentials: "include" });
  return { status: response.status, mediaError: response.headers.get("X-Media-Error") };
}
