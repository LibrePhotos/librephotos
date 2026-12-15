import { describe, expect, it, vi } from "vitest";
import * as endpoints from "../endpoints";
import { createApiClient } from "../transport";
import type { TokenSupplier } from "../transport";
import { ResponseParseError } from "../util/parse";
import { defined } from "./defined";
import userAlbumCards from "./fixtures/userAlbumCards.json";

const FUTURE_JWT =
  "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ exp: 9999999999, user_id: 1 })).toString("base64url") + ".sig";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function tokens(): TokenSupplier {
  return {
    getAccessToken: () => FUTURE_JWT,
    getRefreshToken: () => "r",
    setAccessToken: () => {},
    clearTokens: () => {},
  };
}

/** Capture the (url, init) of the last data request and return a canned body. */
function harness(body: unknown, status = 200) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return Promise.resolve(jsonResponse(body, status));
  });
  const client = createApiClient({ baseUrl: "https://demo.example.com", tokens: tokens(), fetch: fetchMock });
  return { client, calls };
}

describe("album detail endpoints", () => {
  it("fetches thing album detail and unwraps results", async () => {
    const { client, calls } = harness({ results: { id: "5", title: "Dog", grouped_photos: [] } });
    const album = await endpoints.fetchThingAlbum(client, 5);
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/albums/thing/5/");
    expect(album.title).toBe("Dog");
  });

  it("fetches place album detail", async () => {
    const { client, calls } = harness({ results: { id: "3", title: "Berlin", grouped_photos: [] } });
    await endpoints.fetchPlaceAlbum(client, 3);
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/albums/place/3/");
  });

  it("fetches tag album detail via /tags/", async () => {
    const { client, calls } = harness({ results: { id: 7, name: "sunset", grouped_photos: [] } });
    await endpoints.fetchTagAlbum(client, 7);
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/tags/7/");
  });
});

describe("day endpoints", () => {
  const after = "00000000-0000-4000-8000-000000000007";

  // Without the slash the router answers each day page with a 301 first.
  it("fetches a day page with a trailing slash before the query", async () => {
    const { client, calls } = harness({ items: [], next: null });
    await endpoints.fetchDayPhotos(client, 20240402, after, { video: true }, 50);
    expect(defined(calls[0]).url).toBe(
      `https://demo.example.com/api/days/20240402/photos/?video=true&after=${after}&limit=50`
    );
  });

  it("leaves after and limit out for the first page at the server's page size", async () => {
    const { client, calls } = harness({ items: [], next: null });
    await endpoints.fetchDayPhotos(client, 1, null);
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/days/1/photos/");
  });

  it("fetches a day's layout with a trailing slash before the query", async () => {
    const { client, calls } = harness({ id: 20240402, numberOfItems: 0, aspectRatios: [], page_after: [] });
    await endpoints.fetchDayLayout(client, 20240402, { favorite: true });
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/days/20240402/layout/?favorite=true");
  });
});

describe("album media filters", () => {
  it("passes the media-type filter to thing and place albums", async () => {
    const { client, calls } = harness({ results: { id: "5", title: "Dog", grouped_photos: [] } });
    await endpoints.fetchThingAlbum(client, 5, { video: true });
    await endpoints.fetchPlaceAlbum(client, 5, { is_screenshot: true });
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/albums/thing/5/?video=true");
    expect(defined(calls[1]).url).toBe("https://demo.example.com/api/albums/place/5/?is_screenshot=true");
  });

  it("reads a user album through its public link", async () => {
    const owner = { id: 1, username: "ann", first_name: "", last_name: "" };
    const { client, calls } = harness({ id: "9", title: "T", owner, date: "2024", location: null, grouped_photos: [] });
    await endpoints.fetchUserAlbum(client, 9, { photo: true, public: true, username: "ann", slug: "trip" });
    await endpoints.fetchUserAlbum(client, 9);
    expect(defined(calls[0]).url).toBe(
      "https://demo.example.com/api/albums/user/9/?photo=true&public=true&username=ann&slug=trip"
    );
    expect(defined(calls[1]).url).toBe("https://demo.example.com/api/albums/user/9/");
  });
});

describe("photo list media filters", () => {
  it("passes the media-type filter to Recently added", async () => {
    const { client, calls } = harness({ date: null, results: [] });
    await endpoints.fetchRecentlyAddedPhotos(client);
    await endpoints.fetchRecentlyAddedPhotos(client, { is_document: true });
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/photos/recentlyadded/");
    expect(defined(calls[1]).url).toBe("https://demo.example.com/api/photos/recentlyadded/?is_document=true");
  });

  it("passes the media-type filter to No timestamp after the page", async () => {
    const { client, calls } = harness({ count: 0, next: null, previous: null, results: [] });
    await endpoints.fetchPhotosWithoutTimestamp(client, 2, { video: true });
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/photos/notimestamp/?page=2&video=true");
  });

  it("passes the media-type filter to No location after the page", async () => {
    const { client, calls } = harness({ count: 0, next: null, previous: null, results: [] });
    await endpoints.fetchPhotosWithoutLocation(client, 2, { is_screenshot: true });
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/photos/nolocation/?page=2&is_screenshot=true");
  });

  it("passes the media-type filter to Not in an album after the page", async () => {
    const { client, calls } = harness({ count: 0, next: null, previous: null, results: [] });
    await endpoints.fetchPhotosNotInAlbum(client, 1);
    await endpoints.fetchPhotosNotInAlbum(client, 3, { is_screenshot: true });
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/photos/no-album/?page=1");
    expect(defined(calls[1]).url).toBe("https://demo.example.com/api/photos/no-album/?page=3&is_screenshot=true");
  });

  it("asks for the first page of my public photos with a page size", async () => {
    const { client, calls } = harness({ count: 9, next: null, previous: null, results: [] });
    const page = await endpoints.fetchMyPublicPhotos(client, 6);
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/photos/public/?page_size=6");
    expect(page.count).toBe(9);
  });

  it("asks a day list for documents only", async () => {
    const { client, calls } = harness({ results: [] });
    await endpoints.fetchDays(client, { in_trashcan: true, is_document: true });
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/days/?in_trashcan=true&is_document=true");
  });
});

describe("sharing endpoints", () => {
  it("sends share photos payload", async () => {
    const { client, calls } = harness({ status: true, count: 1 });
    await endpoints.setPhotosShared(client, ["h1", "h2"], 42, true);
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/photosedit/share/");
    expect(JSON.parse(String(defined(defined(calls[0]).init).body))).toEqual({
      image_hashes: ["h1", "h2"],
      target_user_id: 42,
      val_shared: true,
    });
  });

  it("sends album share payload with string ids", async () => {
    const { client, calls } = harness(userAlbumCards[0]);
    await endpoints.setUserAlbumShared(client, 9, 3, false);
    expect(JSON.parse(String(defined(defined(calls[0]).init).body))).toEqual({
      album_id: "9",
      target_user_id: "3",
      shared: false,
    });
  });

  it("unwraps shared-with-me photos", async () => {
    const { client } = harness({
      results: [{ id: "00000000-0000-4000-8000-000000000001", image_hash: "h", aspectRatio: 1 }],
    });
    const photos = await endpoints.fetchSharedPhotosWithMe(client);
    expect(photos).toHaveLength(1);
  });

  it("reads the shared photo lists in pages of 1000", async () => {
    const { client, calls } = harness({ results: [] });
    await endpoints.fetchSharedPhotosByMe(client);
    await endpoints.fetchSharedPhotosWithMe(client);
    expect(calls.map(call => call.url)).toEqual([
      "https://demo.example.com/api/photos/shared/fromme/?page_size=1000",
      "https://demo.example.com/api/photos/shared/tome/?page_size=1000",
    ]);
  });

  it("reads the places and things of the photos shared with me (#2721)", async () => {
    const group = { title: "Lisbon", photo_count: 2, cover_photos: [{ image_hash: "h", video: false }] };
    const { client, calls } = harness({ results: [group] });
    expect(await endpoints.fetchSharedGroupsWithMe(client, "places")).toEqual([group]);
    await endpoints.fetchSharedGroupsWithMe(client, "things");
    expect(calls.map(call => call.url)).toEqual([
      "https://demo.example.com/api/photos/shared/tome/places/",
      "https://demo.example.com/api/photos/shared/tome/things/",
    ]);
  });

  it("reads the photos of one shared place by its title", async () => {
    const { client, calls } = harness({ results: [] });
    await endpoints.fetchSharedGroupPhotos(client, "places", "São Paulo & co");
    expect(defined(calls[0]).url).toBe(
      "https://demo.example.com/api/photos/shared/tome/places/photos/?title=S%C3%A3o+Paulo+%26+co&page_size=1000"
    );
  });

  it("reads the people of the photos shared with me and their photos (#2722)", async () => {
    const person = {
      id: "7",
      name: "Mom",
      owner: { id: 2, username: "alice", first_name: "Alice", last_name: "Lang" },
      photo_count: 3,
      face_url: null,
    };
    const people = harness({ results: [person] });
    const [parsed] = await endpoints.fetchSharedPeopleWithMe(people.client);
    expect(defined(parsed).id).toBe(7);
    expect(defined(people.calls[0]).url).toBe("https://demo.example.com/api/photos/shared/tome/people/");

    const photos = harness({ results: [] });
    await endpoints.fetchSharedPersonPhotos(photos.client, 7);
    expect(defined(photos.calls[0]).url).toBe(
      "https://demo.example.com/api/photos/shared/tome/people/photos/?person=7&page_size=1000"
    );
  });
});

describe("public link endpoints", () => {
  it("sends makepublic payload", async () => {
    const { client, calls } = harness({ status: true });
    await endpoints.setPhotosPublic(client, ["h1"], true);
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/photosedit/makepublic/");
    expect(JSON.parse(String(defined(defined(calls[0]).init).body))).toEqual({
      image_hashes: ["h1"],
      val_public: true,
    });
  });
});

describe("photo rating endpoint", () => {
  // PATCH /photos/edit/{hash}/ ignores `rating` and still answers 200.
  it("posts the rating to /photosedit/rating/ for one hash", async () => {
    const { client, calls } = harness({ status: true, count: 1, updated_hashes: ["h1"], not_updated_hashes: [] });
    const res = await endpoints.setPhotoRating(client, "h1", 3);
    const call = defined(calls[0]);
    expect(call.url).toBe("https://demo.example.com/api/photosedit/rating/");
    expect(defined(call.init).method).toBe("POST");
    expect(JSON.parse(String(defined(call.init).body))).toEqual({ image_hashes: ["h1"], rating: 3 });
    expect(res.updated_hashes).toEqual(["h1"]);
  });

  it("sends 0 to clear the rating", async () => {
    const { client, calls } = harness({ status: true, count: 1 });
    await endpoints.setPhotoRating(client, "h1", 0);
    expect(JSON.parse(String(defined(defined(calls[0]).init).body))).toEqual({ image_hashes: ["h1"], rating: 0 });
  });
  it("posts one rating for several hashes", async () => {
    const { client, calls } = harness({ status: true, count: 2 });
    await endpoints.setPhotosRating(client, ["h1", "h2"], 4);
    expect(JSON.parse(String(defined(defined(calls[0]).init).body))).toEqual({ image_hashes: ["h1", "h2"], rating: 4 });
  });

  it("puts ratings back as they were, for the photos that still have their new one", async () => {
    const { client, calls } = harness({ status: true, count: 1, updated_hashes: ["h1"], not_updated_hashes: ["h2"] });
    const res = await endpoints.restorePhotoRatings(client, { h1: -1, h2: 3 }, { h1: 4, h2: 5 });
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/photosedit/restore-ratings/");
    expect(JSON.parse(String(defined(defined(calls[0]).init).body))).toEqual({
      ratings: { h1: -1, h2: 3 },
      new_ratings: { h1: 4, h2: 5 },
    });
    expect(res.not_updated_hashes).toEqual(["h2"]);
  });
});

describe("faces endpoints", () => {
  it("builds the faces list query with defaults", async () => {
    const { client, calls } = harness({ count: 0, next: null, previous: null, results: [] });
    await endpoints.fetchFaces(client, { person: 4, inferred: true });
    expect(defined(calls[0]).url).toContain("/api/faces/?");
    expect(defined(calls[0]).url).toContain("person=4");
    expect(defined(calls[0]).url).toContain("inferred=true");
    expect(defined(calls[0]).url).toContain("order_by=confidence");
  });

  it("labels faces with a person name", async () => {
    const { client, calls } = harness({ status: true, results: [], updated: [], not_updated: [] });
    await endpoints.labelFaces(client, [1, 2], "Alice");
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/labelfaces");
    expect(JSON.parse(String(defined(defined(calls[0]).init).body))).toEqual({
      face_ids: [1, 2],
      person_name: "Alice",
    });
  });

  it("deletes faces", async () => {
    const { client, calls } = harness({ status: true, results: [], deleted: [], not_deleted: [] });
    await endpoints.deleteFaces(client, [5]);
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/deletefaces");
    expect(JSON.parse(String(defined(defined(calls[0]).init).body))).toEqual({ face_ids: [5] });
  });

  it("fetches the incomplete-faces bare array", async () => {
    const { client, calls } = harness([{ id: 1, name: "Bob", kind: "USER", face_count: 3 }]);
    const rows = await endpoints.fetchIncompleteFaces(client, { inferred: false });
    expect(defined(calls[0]).url).toContain("/api/faces/incomplete/?");
    expect(rows).toHaveLength(1);
  });
});

describe("admin/jobs endpoints", () => {
  it("triggers a library scan", async () => {
    const { client, calls } = harness({ status: true, job_id: "job-1" });
    const res = await endpoints.scanPhotos(client);
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/scanphotos/");
    expect(res.job_id).toBe("job-1");
  });

  it("follows the job already running instead of failing on a 409", async () => {
    const running = {
      errors: [
        {
          field: "detail",
          message: "Scan Photos is already running.",
          code: "job_already_running",
          job_id: "running-1",
        },
      ],
    };
    for (const trigger of [
      endpoints.scanPhotos,
      endpoints.fullScanPhotos,
      endpoints.trainFaces,
      endpoints.deleteMissingPhotos,
    ]) {
      const { client } = harness(running, 409);
      await expect(trigger(client)).resolves.toEqual({ status: true, job_id: "running-1", already_running: true });
    }
  });

  it("still rejects a job that could not be started", async () => {
    const { client } = harness({ errors: [{ field: "detail", message: "x", code: "job_start_failed" }] }, 500);
    await expect(endpoints.scanPhotos(client)).rejects.toMatchObject({ status: 500, serverCode: "job_start_failed" });
  });

  it("reads worker availability", async () => {
    const { client, calls } = harness({ status: true, queue_can_accept_job: true });
    const res = await endpoints.fetchWorkerAvailability(client);
    expect(defined(calls[0]).url).toBe("https://demo.example.com/api/rqavailable/");
    expect(res.queue_can_accept_job).toBe(true);
  });
});

describe("response parsing", () => {
  it("rejects a drifted response with a ResponseParseError naming the endpoint and the issue", async () => {
    const { client } = harness({ results: [{ id: "not-a-number", title: "Dog" }] });
    const error = await endpoints.fetchThingAlbumsList(client).catch((e: unknown) => e);
    if (!(error instanceof ResponseParseError)) throw new Error(`expected a ResponseParseError, got ${String(error)}`);
    const { context, issues, message } = error;
    expect(context).toBe("thing albums");
    expect(issues).toContain("results.0.id");
    expect(message).toBe(`Failed to parse thing albums: ${issues}`);
  });
});

describe("library share endpoints (#2731)", () => {
  const share = {
    id: 3,
    owner: { id: 1, username: "anna", first_name: "Anna", last_name: "Berger" },
    recipient: { id: 2, username: "ben", first_name: "Ben", last_name: "Okafor" },
    show_in_timeline: false,
    share_location: false,
    share_faces: true,
    share_camera_info: false,
    share_captions: false,
    share_originals: false,
    created_at: "2026-10-22T10:00:00Z",
    photo_count: 12,
  };

  it("lists, creates, changes and ends a share", async () => {
    const list = harness({ results: [share], next: null });
    const [parsed] = await endpoints.fetchLibraryShares(list.client);
    expect(defined(parsed).recipient.username).toBe("ben");
    expect(defined(list.calls[0]).url).toBe("https://demo.example.com/api/library-shares/");

    const created = harness(share, 201);
    await endpoints.createLibraryShare(created.client, 2, { share_faces: true });
    const createCall = defined(created.calls[0]);
    expect(createCall.url).toBe("https://demo.example.com/api/library-shares/");
    expect(defined(createCall.init).method).toBe("POST");
    expect(JSON.parse(String(defined(createCall.init).body))).toEqual({ recipient_id: 2, share_faces: true });

    const updated = harness(share);
    await endpoints.updateLibraryShare(updated.client, 3, { show_in_timeline: true });
    const updateCall = defined(updated.calls[0]);
    expect(updateCall.url).toBe("https://demo.example.com/api/library-shares/3/");
    expect(defined(updateCall.init).method).toBe("PATCH");

    const removed = harness({});
    await endpoints.deleteLibraryShare(removed.client, 3);
    expect(defined(defined(removed.calls[0]).init).method).toBe("DELETE");
  });

  it("asks for a shared library's days and for the libraries in the timeline", async () => {
    const own = harness({ results: [] });
    await endpoints.fetchDays(own.client, { library: 7 });
    expect(defined(own.calls[0]).url).toBe("https://demo.example.com/api/days/?library=7");
    const timeline = harness({ results: [] });
    await endpoints.fetchDays(timeline.client, { archived: false, libraries: true });
    expect(defined(timeline.calls[0]).url).toBe("https://demo.example.com/api/days/?archived=false&libraries=true");
  });

  it("asks for oldest first only when it is not the newest-first default (#2712)", async () => {
    const newest = harness({ results: [] });
    await endpoints.fetchDays(newest.client, { order: "newest" });
    expect(defined(newest.calls[0]).url).toBe("https://demo.example.com/api/days/");
    const oldest = harness({ items: [], next: null });
    await endpoints.fetchDayPhotos(oldest.client, 4, null, { order: "oldest" });
    expect(defined(oldest.calls[0]).url).toBe("https://demo.example.com/api/days/4/photos/?order=oldest");
  });
});
