import type { Person, PlaceAlbumInfo, ThingAlbumInfo, UserAlbumInfo } from "@librephotos/api-client/core";
import type { LibraryAssetRow, LocalPlaceFilter, LocalSearchSuggestions } from "@librephotos/local-db";
import { t } from "../i18n";
import { fuzzyMatch, lastFolder, type SearchPerson } from "./searchModel";

export type OpenedResultKind = "place" | "thing" | "album";
export type OpenedResult = { kind: OpenedResultKind; id: number; title: string };

const OPENED_KIND_LABEL = {
  album: "search.openedKind.album",
  place: "search.openedKind.place",
  thing: "search.openedKind.thing",
} as const satisfies Record<OpenedResultKind, string>;

export const openedLabel = (opened: OpenedResult): string => t(OPENED_KIND_LABEL[opened.kind], { title: opened.title });

export type SuggestionAlbum = Pick<UserAlbumInfo, "id" | "title" | "cover_photo" | "photo_count">;

export type SuggestionLists = {
  people: Person[];
  places: PlaceAlbumInfo[];
  things: ThingAlbumInfo[];
  albums: SuggestionAlbum[];
  examples: string[];
};

export const NO_LISTS: SuggestionLists = { people: [], places: [], things: [], albums: [], examples: [] };

const UNKNOWN_PERSON_MARKER = "Unknown - Other";
const EXPLORE_TILES = 6;
const EXPLORE_PEOPLE = 24;
const COUNTRY_LEVEL = 1;

export function explorePeople(people: readonly Person[]): Person[] {
  return people
    .filter(p => p.name !== UNKNOWN_PERSON_MARKER && p.face_count > 0)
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
  | { id: string; kind: "opened"; label: string; opened: OpenedResult; cover: string | null; count: number }
  | { id: string; kind: "folder"; label: string; folder: string; detail: string; count: number }
  | { id: string; kind: "file"; label: string; row: LibraryAssetRow }
  | { id: string; kind: "keyword"; label: string; words: string; count: number }
  | { id: string; kind: "camera"; label: string; camera: string; count: number }
  | { id: string; kind: "place"; label: string; place: LocalPlaceFilter; count: number }
  | { id: string; kind: "thing"; label: string; thing: string; count: number };

export type SuggestionGroup = { id: string; title: string; items: Suggestion[] };

const EXAMPLE_HINT_MARKERS = ["for people", "for places", "for things", "for time", "for file path or file name"];
const EXAMPLE_HINTS: ReadonlySet<string> = new Set(EXAMPLE_HINT_MARKERS);

export function personOf(person: Person, face: (path: string | null) => string | null): SearchPerson {
  return { id: person.id, name: person.name, face: face(person.face_url) };
}

export type ExploreTile = { key: string; title: string; photos: number; cover: string | null; opened: OpenedResult };
export type ExploreSections = { people: SearchPerson[]; places: ExploreTile[]; things: ExploreTile[] };

export function exploreSections(lists: SuggestionLists, face: (path: string | null) => string | null): ExploreSections {
  return {
    people: explorePeople(lists.people).map(p => personOf(p, face)),
    places: explorePlaces(lists.places).map(p => ({
      key: `place-${p.id}`,
      title: p.title,
      photos: p.photo_count,
      cover: p.cover_photos[0]?.image_hash ?? null,
      opened: { kind: "place", id: p.id, title: p.title },
    })),
    things: exploreThings(lists.things).map(t => ({
      key: `thing-${t.id}`,
      title: displayLabel(t.title),
      photos: t.photo_count,
      cover: t.cover_photos[0]?.image_hash ?? null,
      opened: { kind: "thing", id: t.id, title: displayLabel(t.title) },
    })),
  };
}

export function serverSuggestions(query: string, lists: SuggestionLists, face: (path: string | null) => string | null): SuggestionGroup[] {
  const q = query.trim();
  const groups: SuggestionGroup[] = [];
  const addGroup = (id: string, title: string, items: Suggestion[]) => {
    if (items.length > 0) groups.push({ id, title, items });
  };
  addGroup(
    "people",
    t("sidemenu.people"),
    lists.people
      .filter(p => p.name !== UNKNOWN_PERSON_MARKER && fuzzyMatch(q, p.name))
      .slice(0, 9)
      .map(p => ({ id: `person-${p.id}`, kind: "person", label: p.name, person: personOf(p, face), count: p.face_count })),
  );
  addGroup(
    "places",
    t("sidemenu.places"),
    lists.places
      .filter(p => fuzzyMatch(q, p.title))
      .slice(0, 2)
      .map(p => ({
        id: `place-${p.id}`,
        kind: "opened",
        label: p.title,
        opened: { kind: "place", id: p.id, title: p.title },
        cover: p.cover_photos[0]?.image_hash ?? null,
        count: p.photo_count,
      })),
  );
  addGroup(
    "things",
    t("sidemenu.things"),
    lists.things
      .filter(t => fuzzyMatch(q, t.title))
      .slice(0, 2)
      .map(t => ({
        id: `thing-${t.id}`,
        kind: "opened",
        label: displayLabel(t.title),
        opened: { kind: "thing", id: t.id, title: displayLabel(t.title) },
        cover: t.cover_photos[0]?.image_hash ?? null,
        count: t.photo_count,
      })),
  );
  addGroup(
    "albums",
    t("sidemenu.albums"),
    lists.albums
      .filter(a => fuzzyMatch(q, a.title))
      .slice(0, 2)
      .map(a => ({
        id: `album-${a.id}`,
        kind: "opened",
        label: a.title,
        opened: { kind: "album", id: a.id, title: a.title },
        cover: a.cover_photo?.image_hash ?? null,
        count: a.photo_count,
      })),
  );
  addGroup(
    "examples",
    t("search.try"),
    lists.examples
      .filter(e => !EXAMPLE_HINTS.has(e) && fuzzyMatch(q, e))
      .slice(0, 2)
      .map(e => ({ id: `example-${e}`, kind: "example", label: e, words: e })),
  );
  return groups;
}

export function localSuggestionGroups(s: LocalSearchSuggestions): SuggestionGroup[] {
  const groups: SuggestionGroup[] = [];
  const addGroup = (id: string, title: string, items: Suggestion[]) => {
    if (items.length > 0) groups.push({ id, title, items });
  };
  addGroup(
    "folders",
    t("folders"),
    s.folders.map(f => ({
      id: `folder-${f.value}`,
      kind: "folder",
      label: lastFolder(f.value),
      detail: f.value.split("/").join(" › "),
      folder: f.value,
      count: f.count,
    })),
  );
  addGroup(
    "places",
    t("sidemenu.places"),
    s.places.map(p => ({
      id: `place-${JSON.stringify([p.country, p.region ?? null, p.town ?? null])}`,
      kind: "place",
      label: p.label,
      place: { country: p.country, region: p.region, town: p.town },
      count: p.count,
    })),
  );
  addGroup(
    "things",
    t("sidemenu.things"),
    s.things.map(x => ({ id: `thing-${x.value}`, kind: "thing", label: displayLabel(x.value), thing: x.value, count: x.count })),
  );
  addGroup(
    "files",
    t("fileactions.files"),
    s.files.map(row => ({ id: `file-${row.id}`, kind: "file", label: row.name ?? row.id, row })),
  );
  addGroup(
    "keywords",
    t("search.keywords"),
    s.keywords.map(k => ({ id: `keyword-${k.value}`, kind: "keyword", label: k.value, words: k.value, count: k.count })),
  );
  addGroup(
    "cameras",
    t("sidemenu.cameras"),
    s.cameras.map(c => ({ id: `camera-${c.value}`, kind: "camera", label: c.value, camera: c.value, count: c.count })),
  );
  return groups;
}

export function withSearchFor(query: string, groups: readonly SuggestionGroup[]): SuggestionGroup[] {
  const q = query.trim();
  if (q === "") return [{ id: "explore", title: "", items: [{ id: "explore", kind: "explore", label: t("search.explore") }] }];
  return [{ id: "search", title: "", items: [{ id: "search", kind: "search", label: t("search.searchFor", { query: q }), words: q }] }, ...groups];
}

export const flatSuggestions = (groups: readonly SuggestionGroup[]): Suggestion[] => groups.flatMap(g => g.items);

const MATCHES_PER_KIND = 4;

export function matchesTerm(name: string, term: string): boolean {
  const words = term.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const nameWords = name.toLocaleLowerCase().split(/[\s,/-]+/);
  return words.every(word => nameWords.some(nameWord => nameWord.startsWith(word)));
}

export type SearchMatches = { people: SearchPerson[]; places: OpenedResult[]; things: OpenedResult[] };

export function searchMatches(term: string, lists: SuggestionLists, face: (path: string | null) => string | null): SearchMatches {
  return {
    people: lists.people
      .filter(p => p.name !== UNKNOWN_PERSON_MARKER && matchesTerm(p.name, term))
      .slice(0, MATCHES_PER_KIND)
      .map(p => personOf(p, face)),
    places: lists.places
      .filter(p => matchesTerm(p.title, term))
      .slice(0, MATCHES_PER_KIND)
      .map(p => ({ kind: "place", id: p.id, title: p.title })),
    things: lists.things
      .filter(t => matchesTerm(t.title, term))
      .slice(0, MATCHES_PER_KIND)
      .map(t => ({ kind: "thing", id: t.id, title: displayLabel(t.title) })),
  };
}
