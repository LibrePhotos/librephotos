import type { Person, PlaceAlbumInfo, ThingAlbumInfo, UserAlbumInfo } from "@librephotos/api-client/core";
import type { LibraryAssetRow, LocalSearchSuggestions } from "@librephotos/local-db";
import { fuzzyMatch, type SearchPerson } from "./searchModel";

export type CollectionKind = "place" | "thing" | "album";
export type Collection = { kind: CollectionKind; id: number; title: string };

export type SuggestionAlbum = Pick<UserAlbumInfo, "id" | "title" | "cover_photo" | "photo_count">;

export type SuggestionLists = {
  people: Person[];
  places: PlaceAlbumInfo[];
  things: ThingAlbumInfo[];
  albums: SuggestionAlbum[];
  examples: string[];
};

export const NO_LISTS: SuggestionLists = { people: [], places: [], things: [], albums: [], examples: [] };

const UNKNOWN_PERSON = "Unknown - Other";
const EXPLORE_TILES = 6;
const EXPLORE_PEOPLE = 24;
const COUNTRY_LEVEL = 1;

export function explorePeople(people: readonly Person[]): Person[] {
  return people
    .filter(p => p.name !== UNKNOWN_PERSON && p.face_count > 0)
    .sort((a, b) => b.face_count - a.face_count)
    .slice(0, EXPLORE_PEOPLE);
}

export function explorePlaces(places: readonly PlaceAlbumInfo[]): PlaceAlbumInfo[] {
  const ranked = places
    .filter(p => p.photo_count > 0)
    .sort((a, b) => b.photo_count - a.photo_count || b.geolocation_level - a.geolocation_level);
  const local = ranked.filter(p => p.geolocation_level > COUNTRY_LEVEL);
  const covers = new Set<string>();
  const shown: PlaceAlbumInfo[] = [];
  for (const place of local.length >= EXPLORE_TILES ? local : ranked) {
    const cover = place.cover_photos[0]?.image_hash;
    if (cover !== undefined && covers.has(cover)) continue;
    if (cover !== undefined) covers.add(cover);
    shown.push(place);
    if (shown.length === EXPLORE_TILES) break;
  }
  return shown;
}

export function exploreThings(things: readonly ThingAlbumInfo[]): ThingAlbumInfo[] {
  return things
    .filter(t => t.photo_count > 0)
    .sort((a, b) => b.photo_count - a.photo_count)
    .slice(0, EXPLORE_TILES);
}

export const displayLabel = (label: string): string => label.charAt(0).toLocaleUpperCase() + label.slice(1);

export type Suggestion =
  | { id: string; kind: "search"; label: string; words: string }
  | { id: string; kind: "explore"; label: string }
  | { id: string; kind: "example"; label: string; words: string }
  | { id: string; kind: "person"; label: string; person: SearchPerson; count: number }
  | { id: string; kind: "collection"; label: string; collection: Collection; cover: string | null; count: number }
  | { id: string; kind: "folder"; label: string; words: string; detail: string; count: number }
  | { id: string; kind: "file"; label: string; row: LibraryAssetRow }
  | { id: string; kind: "keyword"; label: string; words: string; count: number }
  | { id: string; kind: "camera"; label: string; camera: string; count: number };

export type SuggestionGroup = { id: string; title: string; items: Suggestion[] };

const EXAMPLE_HINTS = new Set(["for people", "for places", "for things", "for time", "for file path or file name"]);

export function personOf(person: Person, face: (path: string | null) => string | null): SearchPerson {
  return { id: person.id, name: person.name, face: face(person.face_url) };
}

export function serverSuggestions(query: string, lists: SuggestionLists, face: (path: string | null) => string | null): SuggestionGroup[] {
  const q = query.trim();
  const groups: SuggestionGroup[] = [];
  const push = (id: string, title: string, items: Suggestion[]) => {
    if (items.length > 0) groups.push({ id, title, items });
  };
  push(
    "people",
    "People",
    lists.people
      .filter(p => p.name !== UNKNOWN_PERSON && fuzzyMatch(q, p.name))
      .slice(0, 9)
      .map(p => ({ id: `person-${p.id}`, kind: "person", label: p.name, person: personOf(p, face), count: p.face_count })),
  );
  push(
    "places",
    "Places",
    lists.places
      .filter(p => fuzzyMatch(q, p.title))
      .slice(0, 2)
      .map(p => ({
        id: `place-${p.id}`,
        kind: "collection",
        label: p.title,
        collection: { kind: "place", id: p.id, title: p.title },
        cover: p.cover_photos[0]?.image_hash ?? null,
        count: p.photo_count,
      })),
  );
  push(
    "things",
    "Things",
    lists.things
      .filter(t => fuzzyMatch(q, t.title))
      .slice(0, 2)
      .map(t => ({
        id: `thing-${t.id}`,
        kind: "collection",
        label: displayLabel(t.title),
        collection: { kind: "thing", id: t.id, title: displayLabel(t.title) },
        cover: t.cover_photos[0]?.image_hash ?? null,
        count: t.photo_count,
      })),
  );
  push(
    "albums",
    "Albums",
    lists.albums
      .filter(a => fuzzyMatch(q, a.title))
      .slice(0, 2)
      .map(a => ({
        id: `album-${a.id}`,
        kind: "collection",
        label: a.title,
        collection: { kind: "album", id: a.id, title: a.title },
        cover: a.cover_photo?.image_hash ?? null,
        count: a.photo_count,
      })),
  );
  push(
    "examples",
    "Try",
    lists.examples
      .filter(e => !EXAMPLE_HINTS.has(e) && fuzzyMatch(q, e))
      .slice(0, 2)
      .map(e => ({ id: `example-${e}`, kind: "example", label: e, words: e })),
  );
  return groups;
}

const lastSegment = (folder: string): string => folder.split("/").filter(Boolean).pop() ?? folder;

export function localSuggestionGroups(s: LocalSearchSuggestions): SuggestionGroup[] {
  const groups: SuggestionGroup[] = [];
  const push = (id: string, title: string, items: Suggestion[]) => {
    if (items.length > 0) groups.push({ id, title, items });
  };
  push(
    "folders",
    "Folders",
    s.folders.map(f => ({
      id: `folder-${f.value}`,
      kind: "folder",
      label: lastSegment(f.value),
      detail: f.value.split("/").join(" › "),
      words: f.value.split("/").join(" "),
      count: f.count,
    })),
  );
  push(
    "files",
    "Files",
    s.files.map(row => ({ id: `file-${row.id}`, kind: "file", label: row.name ?? row.id, row })),
  );
  push(
    "keywords",
    "Keywords",
    s.keywords.map(k => ({ id: `keyword-${k.value}`, kind: "keyword", label: k.value, words: k.value, count: k.count })),
  );
  push(
    "cameras",
    "Cameras",
    s.cameras.map(c => ({ id: `camera-${c.value}`, kind: "camera", label: c.value, camera: c.value, count: c.count })),
  );
  return groups;
}

export function withSearchFor(query: string, groups: readonly SuggestionGroup[], exploreOffered: boolean): SuggestionGroup[] {
  const q = query.trim();
  if (q === "") return exploreOffered ? [{ id: "explore", title: "", items: [{ id: "explore", kind: "explore", label: "Explore" }] }] : [];
  return [{ id: "search", title: "", items: [{ id: "search", kind: "search", label: `Search for “${q}”`, words: q }] }, ...groups];
}

export const flatSuggestions = (groups: readonly SuggestionGroup[]): Suggestion[] => groups.flatMap(g => g.items);
