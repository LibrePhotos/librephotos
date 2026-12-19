import { describe, expect, it } from "vitest";
import * as endpoints from "../endpoints";
import { PhotoBookCreate, PhotoBookUpdate } from "../schemas";
import { defined } from "./defined";
import { fakeServer } from "./harness";

const API = "https://demo.example.com/api";
const BOOK_ID = "4f1c2d3e-0000-4000-8000-000000000002";
const PHOTO_ID = "4f1c2d3e-0000-4000-8000-000000000001";

const cover = {
  id: "p1",
  background: "#ffffff",
  items: [
    {
      id: "i1",
      kind: "photo",
      x: -3,
      y: -3,
      w: 303,
      h: 216,
      photo_id: PHOTO_ID,
      fit: "fill",
      focus_x: 0.5,
      focus_y: 0.4,
      zoom: 1,
      radius: 0,
    },
  ],
};
const document = {
  version: 1,
  size: "a4-landscape",
  margin: 12,
  gap: 4,
  pages: [cover],
};
const photo = {
  image_hash: "abc",
  thumbnail_version: 0,
  width: 4000,
  height: 3000,
  taken_at: "2026-07-04T10:30:00Z",
  place: "Bergen, Vestland",
  caption: null,
  available: true,
  focus: { x: 0.4, y: 0.3 },
};
const summary = {
  id: BOOK_ID,
  title: "Norway",
  size: "a4-landscape",
  page_count: 1,
  photo_count: 1,
  cover,
  photos: { [PHOTO_ID]: photo },
  version: 2,
  updated_at: "2026-12-18T09:30:00Z",
};
const book = { ...summary, document };

describe("photo book endpoints", () => {
  it("lists the books", async () => {
    const { client, requests } = fakeServer([summary]);
    expect(await endpoints.fetchPhotoBooks(client)).toEqual([summary]);
    expect(defined(requests[0]).url).toBe(`${API}/photo-books/`);
  });

  it("creates a book", async () => {
    const { client, requests } = fakeServer(book, 201);
    expect(
      await endpoints.createPhotoBook(client, {
        title: "Norway",
        document: PhotoBookCreate.shape.document.parse(document),
      })
    ).toEqual(book);
    expect(defined(requests[0])).toEqual({
      url: `${API}/photo-books/`,
      method: "POST",
      body: { title: "Norway", document },
    });
  });

  it("saves with the version it last got", async () => {
    const { client, requests } = fakeServer(book);
    const update = PhotoBookUpdate.parse({
      title: "Norway",
      document,
      base_version: 1,
    });
    expect(await endpoints.savePhotoBook(client, BOOK_ID, update)).toEqual(book);
    expect(defined(requests[0])).toEqual({
      url: `${API}/photo-books/${BOOK_ID}/`,
      method: "PUT",
      body: update,
    });
  });

  it("duplicates without a title", async () => {
    const { client, requests } = fakeServer(book, 201);
    await endpoints.duplicatePhotoBook(client, BOOK_ID);
    expect(defined(requests[0])).toEqual({
      url: `${API}/photo-books/${BOOK_ID}/duplicate/`,
      method: "POST",
      body: {},
    });
  });

  it("deletes a book", async () => {
    const { client, requests } = fakeServer(null, 204);
    await endpoints.deletePhotoBook(client, BOOK_ID);
    expect(defined(requests[0])).toEqual({
      url: `${API}/photo-books/${BOOK_ID}/`,
      method: "DELETE",
      body: undefined,
    });
  });

  it("asks what it needs about photos it adds", async () => {
    const { client, requests } = fakeServer({ photos: { [PHOTO_ID]: photo } });
    expect(await endpoints.fetchPhotoBookPhotos(client, [PHOTO_ID])).toEqual({
      photos: { [PHOTO_ID]: photo },
    });
    expect(defined(requests[0]).body).toEqual({ photo_ids: [PHOTO_ID] });
  });

  it("fetches the print picture as a blob", async () => {
    const { client, requests } = fakeServer({});
    expect(await endpoints.fetchPhotoBookPicture(client, PHOTO_ID)).toBeInstanceOf(Blob);
    expect(defined(requests[0]).url).toBe(`${API}/photo-books/pictures/${PHOTO_ID}/`);
  });

  it("refuses a stale document shape before it is sent", () => {
    expect(
      PhotoBookUpdate.safeParse({
        title: "Norway",
        document: { ...document, spine: 3 },
        base_version: 1,
      }).success
    ).toBe(false);
  });
});
