import { ApiError } from "@librephotos/api-client/core";
import { t } from "../i18n";
import type { AlbumKind } from "./data";

export type AlbumError = { title: string; description: string; notFound: boolean };

const ALBUM_NOT_FOUND = { title: "emptystate.albumnotfound.title", description: "emptystate.albumnotfound.description" } as const;

const NOT_FOUND = {
  user: ALBUM_NOT_FOUND,
  event: ALBUM_NOT_FOUND,
  place: ALBUM_NOT_FOUND,
  thing: ALBUM_NOT_FOUND,
  person: { title: "emptystate.personnotfound.title", description: "emptystate.personnotfound.description" },
} as const satisfies Record<AlbumKind, { title: string; description: string }>;

export function albumErrorOf(error: unknown, kind: AlbumKind | null): AlbumError {
  if (kind !== null && error instanceof ApiError && error.status === 404) {
    const keys = NOT_FOUND[kind];
    return { title: t(keys.title), description: t(keys.description), notFound: true };
  }
  return { title: t("errorstate.title"), description: t("errorstate.description"), notFound: false };
}
