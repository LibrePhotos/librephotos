import { ApiError, endpoints, type ApiClient } from "@librephotos/api-client";
import type { SaveOutcome } from "./autosave";
import type { SaveMovie } from "./movieAutosave";

function storedVersion(body: unknown): number | null {
  if (typeof body !== "object" || body === null || !("errors" in body)) return null;
  const errors: unknown = body.errors;
  const entry: unknown = Array.isArray(errors) ? errors.at(0) : null;
  if (typeof entry !== "object" || entry === null || !("version" in entry)) return null;
  const version = Number(entry.version);
  return Number.isInteger(version) && version >= 0 ? version : null;
}

export function outcomeOfError(error: unknown): SaveOutcome {
  if (error instanceof ApiError) {
    if (error.status === 409) return { kind: "conflict", stored: storedVersion(error.body) };
    return { kind: "failed", code: error.serverCode ?? `http_${error.status}` };
  }
  return { kind: "failed", code: "network" };
}

export async function saveWith(request: () => Promise<Readonly<{ version: number }>>): Promise<SaveOutcome> {
  try {
    const saved = await request();
    return { kind: "saved", version: saved.version };
  } catch (error) {
    return outcomeOfError(error);
  }
}

export function movieSaver(client: ApiClient, movieId: string): SaveMovie {
  return (draft, baseVersion) =>
    saveWith(() =>
      endpoints.saveMovie(client, movieId, { title: draft.title, document: draft.document, base_version: baseVersion })
    );
}
