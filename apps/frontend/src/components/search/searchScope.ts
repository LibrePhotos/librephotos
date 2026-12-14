import type { SearchPageFilters } from "./searchFilter";

export type ScopeContext = Readonly<{
  favoriteRating: number | undefined;
  ownAlbum: (id: number) => boolean;
}>;

const COLLECTION_ROUTES: Readonly<Record<string, (id: number) => SearchPageFilters>> = {
  "/_protected/album/events/$id": event => ({ event }),
  "/_protected/album/persons/$id": person => ({ person: [person] }),
  "/_protected/album/places/$id": place => ({ place }),
  "/_protected/album/places/mine/$id": userPlace => ({ user_place: userPlace }),
  "/_protected/album/tags/$id": tag => ({ tag }),
  "/_protected/album/things/$id": thing => ({ thing }),
};

const LIST_ROUTES: Readonly<Record<string, SearchPageFilters>> = {
  "/_protected/noalbum": { no_album: true },
  "/_protected/nolocation": { has_location: false },
  "/_protected/notimestamp": { no_timestamp: true },
  "/_protected/videos": { media: "videos" },
  "/_protected/photos": { media: "photos" },
  "/_protected/screenshots": { media: "screenshots" },
  "/_protected/documents": { media: "documents" },
};

export function decodeFolderId(id: string): string {
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}

export function searchScope(routeId: string, param: string | undefined, context: ScopeContext): SearchPageFilters {
  if (routeId === "/_protected/favorites") return { rating_min: context.favoriteRating };
  if (param === undefined) return LIST_ROUTES[routeId] ?? {};
  if (routeId === "/_protected/album/folder/$id") return { folder: decodeFolderId(param) };
  const id = Number(param);
  if (!Number.isInteger(id) || id <= 0) return {};
  if (routeId === "/_protected/album/user/$id") return context.ownAlbum(id) ? { album: id } : {};
  return COLLECTION_ROUTES[routeId]?.(id) ?? {};
}
