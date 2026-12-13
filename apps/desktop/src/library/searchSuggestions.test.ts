import type { Person, PlaceAlbumInfo, ThingAlbumInfo } from "@librephotos/api-client/core";
import { describe, expect, it } from "vitest";
import {
  NO_LISTS,
  displayLabel,
  explorePeople,
  explorePlaces,
  exploreSections,
  exploreThings,
  flatSuggestions,
  localSuggestionGroups,
  matchesTerm,
  searchMatches,
  openedLabel,
  serverSuggestions,
  withSearchFor,
  type SuggestionAlbum,
  type SuggestionLists,
} from "./searchSuggestions";

const person = (id: number, name: string, faces: number): Person => ({ id, name, face_url: `/media/faces/${id}.jpg`, face_count: faces, face_photo_url: null });
const place = (id: number, title: string, count: number, level: number, cover = `c${id}`): PlaceAlbumInfo => ({
  id,
  title,
  photo_count: count,
  geolocation_level: level,
  cover_photos: [{ image_hash: cover, video: false }],
});
const thing = (id: number, title: string, count: number): ThingAlbumInfo => ({ id, title, photo_count: count, cover_photos: [], thing_type: null });
const album = (id: number, title: string): SuggestionAlbum => ({ id, title, cover_photo: null, photo_count: 4 });

const face = (path: string | null) => (path ? `face:${path}` : null);

describe("explore lists", () => {
  it("lists named people with the most faces first", () => {
    const people = [person(1, "Anna", 3), person(2, "Unknown - Other", 99), person(3, "Ben", 9), person(4, "Cleo", 0)];
    expect(explorePeople(people).map(p => p.name)).toEqual(["Ben", "Anna"]);
  });

  it("prefers specific places with distinct covers", () => {
    const places = [
      place(1, "Germany", 100, 1, "x"),
      ...[2, 3, 4, 5, 6, 7].map(i => place(i, `City ${i}`, 50 - i, 3)),
      place(8, "Berlin dup", 60, 4, "c2"),
    ];
    expect(explorePlaces(places).map(p => p.title)).toEqual(["Berlin dup", "City 3", "City 4", "City 5", "City 6", "City 7"]);
    expect(explorePlaces([place(1, "Germany", 10, 1), place(2, "Berlin", 5, 3)]).map(p => p.title)).toEqual(["Germany", "Berlin"]);
  });

  it("lists things with photos, most first, and capitalises labels", () => {
    expect(exploreThings([thing(1, "dog", 2), thing(2, "beach", 5), thing(3, "none", 0)]).map(t => t.title)).toEqual(["beach", "dog"]);
    expect(displayLabel("street art")).toBe("Street art");
  });

  it("names an opened album, place or thing for its chip", () => {
    expect(openedLabel({ kind: "album", id: 1, title: "Trip" })).toBe("Album: Trip");
    expect(openedLabel({ kind: "place", id: 2, title: "Berlin" })).toBe("Place: Berlin");
    expect(openedLabel({ kind: "thing", id: 3, title: "Dog" })).toBe("Thing: Dog");
  });

  it("counts the tiles it shows, not the whole lists", () => {
    const lists: SuggestionLists = {
      ...NO_LISTS,
      people: [person(1, "Anna", 3), person(2, "Unknown - Other", 99), person(3, "Cleo", 0)],
      places: [place(1, "Germany", 10, 1), place(2, "Nowhere", 0, 3)],
      things: [thing(1, "dog", 2), thing(2, "none", 0)],
    };
    const s = exploreSections(lists, face);
    expect(s.people.map(p => p.name)).toEqual(["Anna"]);
    expect(s.places.map(p => p.title)).toEqual(["Germany"]);
    expect(s.places[0]?.opened).toEqual({ kind: "place", id: 1, title: "Germany" });
    expect(s.things.map(t => t.title)).toEqual(["Dog"]);
  });
});

describe("suggestions", () => {
  const lists: SuggestionLists = {
    ...NO_LISTS,
    people: [person(1, "Anna Berg", 3), person(2, "Unknown - Other", 9)],
    places: [place(5, "Berlin", 20, 3)],
    things: [thing(6, "beach", 7)],
    albums: [album(9, "Berlin trip")],
    examples: ["for people", "berlin wall"],
  };

  it("groups the server's people, places, things, albums and examples like the web", () => {
    const groups = serverSuggestions("ber", lists, face);
    expect(groups.map(g => g.title)).toEqual(["People", "Places", "Albums", "Try"]);
    const items = flatSuggestions(groups);
    expect(items[0]).toMatchObject({ kind: "person", person: { id: 1, name: "Anna Berg", face: "face:/media/faces/1.jpg" } });
    expect(items[1]).toMatchObject({ kind: "opened", opened: { kind: "place", id: 5 }, cover: "c5" });
    expect(items[2]).toMatchObject({ kind: "opened", opened: { kind: "album", id: 9, title: "Berlin trip" } });
    expect(items[3]).toMatchObject({ kind: "example", words: "berlin wall" });
    expect(flatSuggestions(serverSuggestions("bea", lists, face)).map(i => i.label)).toContain("Beach");
  });

  it("puts Search for first, and offers Explore on an empty box, also without a server for its places", () => {
    expect(withSearchFor(" dog ", [])[0]?.items[0]).toMatchObject({ kind: "search", label: "Search for “dog”", words: "dog" });
    expect(withSearchFor("", [])[0]?.items[0]).toMatchObject({ kind: "explore" });
  });

  it("turns local matches into folders, places, things, files, keywords and cameras", () => {
    const groups = localSuggestionGroups({
      folders: [{ value: "Pictures/Summer 2019/Day 1", count: 4 }],
      files: [],
      keywords: [{ value: "Holiday", count: 2 }],
      cameras: [{ value: "X-T5", count: 1 }],
      places: [{ country: "Switzerland", region: "Valais", town: "Zermatt", label: "Zermatt", count: 3 }],
      things: [{ value: "beach", count: 2 }],
    });
    expect(groups.map(g => g.title)).toEqual(["Folders", "Places", "Things", "Keywords", "Cameras"]);
    expect(groups[0]?.items[0]).toMatchObject({ kind: "folder", label: "Day 1", folder: "Pictures/Summer 2019/Day 1", detail: "Pictures › Summer 2019 › Day 1" });
    expect(groups[1]?.items[0]).toMatchObject({ kind: "place", label: "Zermatt", place: { country: "Switzerland", region: "Valais", town: "Zermatt" }, count: 3 });
    expect(groups[2]?.items[0]).toMatchObject({ kind: "thing", label: "Beach", thing: "beach", count: 2 });
    expect(groups[4]?.items[0]).toMatchObject({ kind: "camera", camera: "X-T5" });
  });
});

describe("match chips", () => {
  it("matches each word to the start of a word of the name", () => {
    expect(matchesTerm("Sandy Beach", "bea")).toBe(true);
    expect(matchesTerm("Sandy Beach", "each")).toBe(false);
    expect(matchesTerm("Berlin, Germany", "germ ber")).toBe(true);
    expect(matchesTerm("x", "  ")).toBe(false);
  });

  it("offers at most four people, places and things, never the unknown person", () => {
    const lists: SuggestionLists = {
      ...NO_LISTS,
      people: [person(1, "Unknown - Other", 9), ...[2, 3, 4, 5, 6].map(id => person(id, `Bea ${id}`, 1))],
      places: [place(9, "Beach Road", 3, 3), place(10, "Berlin", 3, 3)],
      things: [thing(8, "beach", 3)],
    };
    const found = searchMatches("bea", lists, face);
    expect(found.people.map(p => p.id)).toEqual([2, 3, 4, 5]);
    expect(found.people[0]?.face).toBe("face:/media/faces/2.jpg");
    expect(found.places).toEqual([{ kind: "place", id: 9, title: "Beach Road" }]);
    expect(found.things).toEqual([{ kind: "thing", id: 8, title: "Beach" }]);
    expect(searchMatches("zzz", lists, face)).toEqual({ people: [], places: [], things: [] });
  });
});
