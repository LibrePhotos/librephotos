import { describe, expect, it } from "vitest";
import type { LibraryFile } from "./api";
import { NO_SEARCH, isSearchActive, requestKey, searchReducer, searchesLocally, searchesServer, type SearchRequest } from "./searchState";
import type { ServerHit } from "./serverHit";

const file: LibraryFile = {
  id: "a.jpg",
  path: "a.jpg",
  name: "a.jpg",
  size: 1,
  modifiedMs: 0,
  kind: "image",
  width: 1,
  height: 1,
  takenMs: 0,
  dated: true,
  inLibrary: true,
  remote: "unknown",
  md5: null,
  rating: 0,
  favorite: false,
  durationMs: null,
  addedMs: null,
  hidden: false,
  archived: false,
  trashedMs: null,
};
const files = [file];
const hit: ServerHit = { imageHash: "h", date: null, video: false, videoMs: null, rating: 0, favorite: false, thumbhash: null };

const request = (over: Partial<SearchRequest> = {}): SearchRequest => ({
  words: "beach",
  filters: {},
  sort: "relevance",
  opened: null,
  account: "https://lp#1",
  ...over,
});

describe("search request", () => {
  it("is active with words, a filter or an opened result", () => {
    expect(isSearchActive(request({ words: "  " }))).toBe(false);
    expect(isSearchActive(request())).toBe(true);
    expect(isSearchActive(request({ words: "", filters: { camera: "x" } }))).toBe(true);
    expect(isSearchActive(request({ words: "", opened: { kind: "place", id: 1, title: "Berlin" } }))).toBe(true);
  });

  it("keys on words, filters, sort, opened result and account", () => {
    const base = requestKey(request());
    expect(requestKey(request({ words: " beach " }))).toBe(base);
    expect(requestKey(request({ account: "https://lp#2" }))).not.toBe(base);
    expect(requestKey(request({ sort: "newest" }))).not.toBe(base);
    expect(requestKey(request({ filters: { rating: 3 } }))).not.toBe(base);
    expect(requestKey(request({ opened: { kind: "thing", id: 2, title: "Dog" } }))).not.toBe(base);
  });

  it("asks the server when signed in, unless a folder keeps the search on this computer", () => {
    expect(searchesServer(request())).toBe(true);
    expect(searchesServer(request({ account: null }))).toBe(false);
    expect(searchesServer(request({ filters: { folder: "Pictures/Trip" } }))).toBe(false);
  });

  it("searches this computer unless the request needs the server", () => {
    expect(searchesLocally(request())).toBe(true);
    expect(searchesLocally(request({ filters: { people: [{ id: 1, name: "A", face: null }] } }))).toBe(false);
    expect(searchesLocally(request({ opened: { kind: "album", id: 1, title: "Trip" } }))).toBe(false);
  });
});

describe("search reducer", () => {
  const started = searchReducer(NO_SEARCH, { type: "start", gen: 1, account: "a", localOn: true, serverOn: true });
  const answered = searchReducer(searchReducer(started, { type: "local", gen: 1, files }), { type: "server", gen: 1, fromServer: [], serverOnly: [hit] });

  it("applies answers to the current request only", () => {
    expect(answered.local).toEqual(files);
    expect(answered.serverOnly).toEqual([hit]);
    expect(answered.localBusy || answered.serverBusy).toBe(false);
    const next = searchReducer(answered, { type: "start", gen: 2, account: "a", localOn: true, serverOn: true });
    expect(searchReducer(next, { type: "local", gen: 1, files: [] })).toBe(next);
    expect(searchReducer(next, { type: "server", gen: 1, fromServer: [], serverOnly: [] })).toBe(next);
    expect(searchReducer(next, { type: "serverFailed", gen: 1, error: "x", rejection: null })).toBe(next);
  });

  it("keeps the previous results while the same account searches again", () => {
    const next = searchReducer(answered, { type: "start", gen: 2, account: "a", localOn: true, serverOn: true });
    expect(next.local).toEqual(files);
    expect(next.serverOnly).toEqual([hit]);
    expect(next.localBusy && next.serverBusy).toBe(true);
  });

  it("drops the server results at once when the account changes or signs out", () => {
    expect(searchReducer(answered, { type: "start", gen: 2, account: "b", localOn: true, serverOn: true }).serverOnly).toEqual([]);
    const out = searchReducer(answered, { type: "start", gen: 2, account: null, localOn: true, serverOn: false });
    expect(out.serverOnly).toEqual([]);
    expect(out.serverBusy).toBe(false);
  });

  it("says why the server failed and clears its results", () => {
    const failed = searchReducer(started, { type: "serverFailed", gen: 1, error: "offline", rejection: null });
    expect(failed.serverError).toBe("offline");
    expect(failed.serverRejection).toBeNull();
    expect(failed.serverOnly).toEqual([]);
  });

  it("keeps the server's reason when it refuses a filter, until the next search", () => {
    const refused = searchReducer(started, { type: "serverFailed", gen: 1, error: "HTTP 400", rejection: "Must not be below taken_after" });
    expect(refused.serverRejection).toBe("Must not be below taken_after");
    const again = searchReducer(refused, { type: "start", gen: 2, account: "a", localOn: true, serverOn: true });
    expect(again.serverRejection).toBeNull();
  });

  it("shows no local results when the request is for the server only", () => {
    const s = searchReducer(answered, { type: "start", gen: 2, account: "a", localOn: false, serverOn: true });
    expect(s.local).toEqual([]);
    expect(s.localBusy).toBe(false);
    expect(searchReducer(s, { type: "reset", gen: 3, account: "a" })).toEqual({ ...NO_SEARCH, gen: 3, account: "a" });
  });

  it("stays busy after the word results until the pictures that look like the words are there", () => {
    const start = searchReducer(NO_SEARCH, { type: "start", gen: 1, account: null, localOn: true, serverOn: false });
    const words = searchReducer(start, { type: "local", gen: 1, files: [], more: true });
    expect(words).toMatchObject({ local: [], localBusy: true });
    expect(searchReducer(words, { type: "local", gen: 1, files })).toMatchObject({ local: files, localBusy: false });
  });
});
