/**
 * @jest-environment node
 */
import { createApiClient, type TokenSupplier } from "@librephotos/api-client";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { setMetaNumber, META_FAVORITE_MIN_RATING } from "@librephotos/local-db";
import { addPhotosToAlbum, ratePhoto } from "@/mutations/actions";
import { pendingOutboxCount } from "@/mutations/outbox";
import { createApiOutboxExecutor } from "../outbox/executor";
import { drainOutbox, type ReplayToast } from "../outbox/replay";

// The executor module wires the app singletons; this test hands it its own
// client, so neither the secure-store-backed client nor the toast store loads.
jest.mock("@/lib/apiClient", () => ({ apiClient: {} }));
jest.mock("@/stores/toasts", () => ({ useToastStore: { getState: () => ({ push: () => {} }) } }));

const tokens: TokenSupplier = {
  getAccessToken: () => "test-access",
  getRefreshToken: () => "test-refresh",
  setAccessToken: () => {},
  clearTokens: () => {},
};

type Call = { url: string; method?: string; body: unknown };

function serverReplying(status: number, body: unknown) {
  const calls: Call[] = [];
  const fetchMock = ((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method, body: JSON.parse(String(init?.body)) });
    return Promise.resolve(
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
    );
  }) as typeof fetch;
  const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });
  return { executor: createApiOutboxExecutor(client), calls };
}

describe("outbox executor: rating", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await setMetaNumber(t.db, META_FAVORITE_MIN_RATING, 4);
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p1", imageHash: "hA", rating: 0 })]);
  });
  afterEach(() => t.close());

  // PATCH /photos/edit/{hash}/ answered 200 and dropped `rating`, so the phone
  // kept a rating the server never stored.
  it("replays a rating through POST /photosedit/rating/", async () => {
    await ratePhoto(t.db, { imageHash: "hA", rating: 3 });
    const { executor, calls } = serverReplying(200, {
      status: true,
      count: 1,
      updated_hashes: ["hA"],
      not_updated_hashes: [],
    });

    const res = await drainOutbox(t.db, executor, { now: () => 1000 });

    expect(calls).toEqual([
      {
        url: "https://demo.example.com/api/photosedit/rating/",
        method: "POST",
        body: { image_hashes: ["hA"], rating: 3 },
      },
    ]);
    expect(res).toMatchObject({ replayed: 1, dropped: 0, remaining: 0 });
    expect(await pendingOutboxCount(t.db)).toBe(0);
  });

  it("drops the rating with a toast when the server has no rating endpoint", async () => {
    await ratePhoto(t.db, { imageHash: "hA", rating: 5 });
    const { executor } = serverReplying(404, { detail: "Not found." });
    const toasts: ReplayToast[] = [];

    const res = await drainOutbox(t.db, executor, { now: () => 1000, onToast: (x) => toasts.push(x) });

    expect(res).toMatchObject({ replayed: 0, dropped: 1, remaining: 0 });
    expect(toasts.map((x) => x.kind)).toEqual(["rating"]);
  });
});

describe("outbox executor: adding photos to an album", () => {
  it("sends only the photos, so a title changed on the web meanwhile stays", async () => {
    const t = createTestDb();
    await addPhotosToAlbum(t.db, { albumId: 4, title: "Old title", photoIds: ["p1"], imageHashes: ["h1"] });
    const { executor, calls } = serverReplying(200, { id: 4, title: "New title", photos: ["p1"], created_on: null, favorited: false });

    await drainOutbox(t.db, executor, { now: () => 1000 });

    expect(calls).toEqual([
      { url: "https://demo.example.com/api/albums/user/edit/4/", method: "PATCH", body: { photos: ["p1"] } },
    ]);
    t.close();
  });
});
