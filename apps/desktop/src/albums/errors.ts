import { ApiError } from "@librephotos/api-client/core";
import type { AlbumKind } from "./data";

export type AlbumError = { title: string; description: string; notFound: boolean };

const NOT_FOUND: Record<AlbumKind, { title: string; description: string }> = {
  user: { title: "Album not found", description: "It may have been deleted or rebuilt, or it is no longer shared with you." },
  event: { title: "Album not found", description: "It may have been deleted or rebuilt, or it is no longer shared with you." },
  place: { title: "Album not found", description: "It may have been deleted or rebuilt, or it is no longer shared with you." },
  thing: { title: "Album not found", description: "It may have been deleted or rebuilt, or it is no longer shared with you." },
  person: { title: "Person not found", description: "The person may have been deleted or merged into someone else." },
};

export function albumErrorOf(error: unknown, kind: AlbumKind | null): AlbumError {
  if (kind !== null && error instanceof ApiError && error.status === 404) return { ...NOT_FOUND[kind], notFound: true };
  return {
    title: "Could not load this",
    description: "The server did not answer or sent an error. Nothing was deleted: try again in a moment.",
    notFound: false,
  };
}
