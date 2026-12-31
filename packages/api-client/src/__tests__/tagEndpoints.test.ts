/**
 * The tag endpoints (issue #2347): the request each one sends and the parsed answer, against what
 * TagViewSet (api/views/tags.py) answered in a test run.
 */
import { describe, expect, it } from "vitest";
import * as endpoints from "../endpoints";
import { Tag, TagAlbumResponse, TagListResponse, TagRemoval } from "../schemas";
import { defined } from "./defined";
import { fakeServer } from "./harness";

const API = "https://demo.example.com/api";

const tagRow = {
  id: 7,
  name: "beach",
  photo_count: 2,
  cover_photos: [
    { image_hash: "a".repeat(32), video: false },
    { image_hash: "b".repeat(32), video: true },
  ],
};
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results, page: 1 });

describe("tag schemas", () => {
  it("a tag without photos still parses", () => {
    const parsed = TagListResponse.parse(page([{ id: 8, name: "empty", photo_count: 0, cover_photos: [] }]));
    expect(defined(parsed.results[0]).cover_photos).toEqual([]);
  });

  it("a tag id that arrives as a string is rejected rather than silently coerced", () => {
    // The lightbox editor feeds the id straight back into /tags/<id>/add/, so a string id has to
    // surface as a parse error instead of a bad request.
    expect(Tag.safeParse({ id: "9", name: "sunset", photo_count: 0 }).success).toBe(false);
  });

  it("the tag detail keeps the grouped photo shape", () => {
    const parsed = TagAlbumResponse.parse({
      results: {
        id: 7,
        name: "beach",
        grouped_photos: [
          {
            date: "2023-05-01",
            location: "Lisbon",
            items: [{ id: "123e4567-e89b-12d3-a456-426614174000", image_hash: "c".repeat(32), aspectRatio: 1.5 }],
          },
        ],
      },
    });
    expect(defined(parsed.results.grouped_photos[0]).items).toHaveLength(1);
  });
});

describe("nested tag schemas", () => {
  it("a list row carries its parent, how many tags are inside and the photos of the whole subtree", () => {
    const parsed = TagListResponse.parse(
      page([
        { ...tagRow, parent: 3, child_count: 2, total_photo_count: 9 },
        { ...tagRow, id: 3, parent: null },
      ])
    );
    expect(
      parsed.results.map(({ parent, child_count, total_photo_count }) => [parent, child_count, total_photo_count])
    ).toEqual([
      [3, 2, 9],
      [null, 0, undefined],
    ]);
  });

  it("the tag detail carries its path and the tags inside it", () => {
    const parsed = TagAlbumResponse.parse({
      results: {
        id: 7,
        name: "Italy",
        parent: 2,
        ancestors: [{ id: 2, name: "Travel" }],
        children: [{ ...tagRow, id: 8, name: "Rome", parent: 7, child_count: 0, total_photo_count: 2 }],
        photo_count: 1,
        total_photo_count: 3,
        grouped_photos: [],
      },
    });
    expect(parsed.results.ancestors).toEqual([{ id: 2, name: "Travel" }]);
    expect(parsed.results.children.map(child => child.name)).toEqual(["Rome"]);
    expect(parsed.results.total_photo_count).toBe(3);
  });

  it("an answer without the nesting fields reads as a top-level tag with nothing inside", () => {
    const parsed = TagAlbumResponse.parse({ results: { id: 7, name: "beach", grouped_photos: [] } });
    expect([parsed.results.parent, parsed.results.ancestors, parsed.results.children]).toEqual([null, [], []]);
    expect(Tag.parse({ id: 1, name: "beach", photo_count: 0 }).parent).toBeNull();
  });

  it("a removal answers which photos left which tag", () => {
    const parsed = TagRemoval.parse({
      id: 7,
      name: "Italy",
      photo_count: 0,
      parent: null,
      removed: [{ tag: 8, photos: ["p1"] }],
    });
    expect(parsed.removed).toEqual([{ tag: 8, photos: ["p1"] }]);
  });
});

describe("tag reads", () => {
  it("reads every page of a photo's tags", async () => {
    const { client, requests } = fakeServer(page([tagRow]));
    const tags = await endpoints.fetchPhotoTags(client, "h1");
    expect(defined(requests[0]).url).toBe(`${API}/tags/?photo=h1`);
    expect(defined(tags[0]).cover_photos).toHaveLength(2);
  });

  it("passes the media-type filter to a tag album", async () => {
    const album = { results: { id: 7, name: "beach", grouped_photos: [] } };
    const { client, requests } = fakeServer(album);
    await endpoints.fetchTagAlbum(client, 7, { video: true });
    await endpoints.fetchTagAlbum(client, "7");
    expect(requests.map(request => request.url)).toEqual([`${API}/tags/7/?video=true`, `${API}/tags/7/`]);
  });
});

describe("tag changes", () => {
  it("creates, renames and merges tags and answers the tag", async () => {
    const create = fakeServer({ id: 1, name: "beach", photo_count: 0 });
    expect(await endpoints.createTag(create.client, "beach")).toEqual({
      id: 1,
      name: "beach",
      photo_count: 0,
      parent: null,
    });
    const rename = fakeServer({ id: 1, name: "shore", photo_count: 1 });
    expect((await endpoints.renameTag(rename.client, 1, "shore")).name).toBe("shore");
    const merge = fakeServer({ id: 1, name: "shore", photo_count: 4 });
    expect((await endpoints.mergeTags(merge.client, 1, 2)).photo_count).toBe(4);
    const sent = [create, rename, merge].map(({ requests }) => defined(requests[0]));
    expect(sent.map(({ url, method, body }) => ({ url, method, body }))).toEqual([
      { url: `${API}/tags/`, method: "POST", body: { name: "beach" } },
      { url: `${API}/tags/1/`, method: "PATCH", body: { name: "shore" } },
      { url: `${API}/tags/1/merge/`, method: "POST", body: { tag: 2 } },
    ]);
  });

  it("creates a tag inside another and moves a tag", async () => {
    const { client, requests } = fakeServer({ id: 4, name: "Rome", photo_count: 0, parent: 7 });
    expect((await endpoints.createTag(client, "Rome", 7)).parent).toBe(7);
    await endpoints.createTag(client, "Rome", null);
    await endpoints.moveTag(client, 4, 9);
    await endpoints.moveTag(client, 4, null);
    expect(requests.map(({ url, method, body }) => ({ url, method, body }))).toEqual([
      { url: `${API}/tags/`, method: "POST", body: { name: "Rome", parent: 7 } },
      { url: `${API}/tags/`, method: "POST", body: { name: "Rome" } },
      { url: `${API}/tags/4/`, method: "PATCH", body: { parent: 9 } },
      { url: `${API}/tags/4/`, method: "PATCH", body: { parent: null } },
    ]);
  });

  it("removes photos from a tag and the tags inside it, picked or selected all", async () => {
    const { client, requests } = fakeServer({
      id: 7,
      name: "Italy",
      photo_count: 0,
      removed: [{ tag: 7, photos: ["p1"] }],
    });
    const answer = await endpoints.removePhotosFromTag(client, 7, ["p1"], { includeDescendants: true });
    await endpoints.removePhotosFromTag(client, 7, [], {
      selectAll: { query: { tag: 7 }, excludedHashes: ["x"] },
      includeDescendants: true,
    });
    expect(answer.removed).toEqual([{ tag: 7, photos: ["p1"] }]);
    expect(requests.map(({ url, body }) => ({ url, body }))).toEqual([
      { url: `${API}/tags/7/remove/`, body: { photos: ["p1"], include_descendants: true } },
      {
        url: `${API}/tags/7/remove/`,
        body: { select_all: true, query: { tag: 7 }, excluded_hashes: ["x"], include_descendants: true },
      },
    ]);
  });

  it("deletes a tag (204)", async () => {
    const { client, requests } = fakeServer(null);
    await endpoints.deleteTag(client, 1);
    expect(defined(requests[0])).toMatchObject({ url: `${API}/tags/1/`, method: "DELETE" });
  });

  it("adds and removes photos by id or hash, and adds a selected-all set", async () => {
    const { client, requests } = fakeServer({ id: 1, name: "beach", photo_count: 2 });
    await endpoints.addPhotosToTag(client, 1, ["p1", "h2"]);
    await endpoints.addPhotosToTag(client, 1, [], { query: { person: 3 }, excludedHashes: ["x"] });
    await endpoints.addPhotosToTag(client, 1, [], {});
    await endpoints.removePhotosFromTag(client, 1, ["h2"]);
    expect(requests.map(({ url, body }) => ({ url, body }))).toEqual([
      { url: `${API}/tags/1/add/`, body: { photos: ["p1", "h2"] } },
      { url: `${API}/tags/1/add/`, body: { select_all: true, query: { person: 3 }, excluded_hashes: ["x"] } },
      { url: `${API}/tags/1/add/`, body: { select_all: true, query: {}, excluded_hashes: [] } },
      { url: `${API}/tags/1/remove/`, body: { photos: ["h2"] } },
    ]);
  });
});
