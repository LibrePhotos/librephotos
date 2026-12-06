import { fetchImageTag } from "./endpoints";
import { ApiError, isNetworkFailure, type ApiClient } from "./transport";
import { ForeignAnswerError } from "./util/parse";

const OUTAGE_STATUSES: ReadonlySet<number> = new Set([408, 429, 502, 503, 504, 520, 521, 522, 523, 524, 530]);

export function isOutage(error: unknown): boolean {
  return error instanceof ApiError ? OUTAGE_STATUSES.has(error.status) : isNetworkFailure(error);
}

function isErrorEntry(entry: unknown): boolean {
  return typeof entry === "object" && entry !== null && "message" in entry && typeof entry.message === "string";
}

function isOwnErrorBody({ body, endpoint }: ApiError): boolean {
  if (typeof body !== "object" || body === null) return false;
  if ("errors" in body && Array.isArray(body.errors)) return body.errors.length > 0 && body.errors.every(isErrorEntry);
  return endpoint.startsWith("/upload/") && "detail" in body && typeof body.detail === "string";
}

export function isForeignAnswer(error: unknown): boolean {
  if (error instanceof ForeignAnswerError) return true;
  if (!(error instanceof ApiError) || isOutage(error) || error.status === 401) return false;
  return error.status >= 400 && error.status < 500 && !isOwnErrorBody(error);
}

export async function serverAnswers(client: ApiClient): Promise<boolean> {
  try {
    await fetchImageTag(client);
    return true;
  } catch (error) {
    return error instanceof ApiError && isOwnErrorBody(error);
  }
}

export type Failure = "refused" | "counted" | "outage";

export async function judgeFailure(error: unknown, asksServer: () => Promise<boolean>): Promise<Failure> {
  if (isOutage(error)) return "outage";
  if (isForeignAnswer(error)) return (await asksServer()) ? "counted" : "outage";
  const refused = error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 401;
  return refused ? "refused" : "counted";
}
