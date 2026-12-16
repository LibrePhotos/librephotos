import { describe, expect, it } from "vitest";
import { searchScope } from "./searchScope";

const context = { favoriteRating: 4, ownAlbum: (id: number) => id !== 99 };

describe("searchScope", () => {
  it.each([
    ["/_protected/album/user/$id", "5", { album: 5 }],
    ["/_protected/album/events/$id", "6", { event: 6 }],
    ["/_protected/album/persons/$id", "3", { person: [3] }],
    ["/_protected/album/places/$id", "7", { place: 7 }],
    ["/_protected/album/places/mine/$id", "8", { user_place: 8 }],
    ["/_protected/album/things/$id", "9", { thing: 9 }],
    ["/_protected/album/tags/$id", "2", { tag: 2 }],
    ["/_protected/album/folder/$id", "%2Fphotos%2F2024", { folder: "/photos/2024" }],
    ["/_protected/favorites", undefined, { rating_min: 4 }],
    ["/_protected/noalbum", undefined, { no_album: true }],
    ["/_protected/nolocation", undefined, { has_location: false }],
    ["/_protected/notimestamp", undefined, { no_timestamp: true }],
    ["/_protected/videos", undefined, { media: "videos" }],
  ])("limits a search from %s to its photos", (routeId, param, scope) => {
    expect(searchScope(routeId, param, context)).toEqual(scope);
  });

  it.each([
    ["/_protected/", undefined],
    ["/_protected/album/user/", undefined],
    ["/_protected/settings/$tab", "5"],
    ["/_protected/album/persons/$id", "abc"],
    ["/_protected/album/user/$id", "99"],
  ])("searches the whole library from %s %s", (routeId, param) => {
    expect(searchScope(routeId, param, context)).toEqual({});
  });
});
