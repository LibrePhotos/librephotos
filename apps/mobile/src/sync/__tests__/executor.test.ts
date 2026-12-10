/**
 * @jest-environment node
 */
import { createInstance } from "i18next";
import { createApiClient, type TokenSupplier } from "@librephotos/api-client";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { setMetaNumber, upsertPersons, META_FAVORITE_MIN_RATING } from "@librephotos/local-db";
import { en } from "@/i18n/locales/en";
import { refusalMessage } from "@/lib/refusalMessage";
import { addPhotosToAlbum, deleteAlbum, ratePhoto, renamePerson } from "@/mutations/actions";
import { MAX_ATTEMPTS, MAX_BACKOFF_MS, pendingOutboxCount } from "@/mutations/outbox";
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

  it("drops the rating with a toast when the server refuses it", async () => {
    await ratePhoto(t.db, { imageHash: "hA", rating: 5 });
    const { executor } = serverReplying(400, {
      errors: [{ field: "rating", message: "Ensure this value is less than or equal to 5.", code: "max_value" }],
    });
    const toasts: ReplayToast[] = [];

    const res = await drainOutbox(t.db, executor, { now: () => 1000, onToast: (x) => toasts.push(x) });

    expect(res).toMatchObject({ replayed: 0, dropped: 1, remaining: 0 });
    expect(toasts.map((x) => x.kind)).toEqual(["rating"]);
  });
});

describe("outbox executor: renaming a person", () => {
  it("drops a rename to a name another person has, says so in words, and reads the people again", async () => {
    const t = createTestDb();
    await upsertPersons(t.db, [{ id: 1, name: "Ada", kind: "USER", faceCount: 1, coverPhotoHash: null, lastModified: 1 }]);
    await renamePerson(t.db, { personId: 1, name: "Grace" });
    const { executor, calls } = serverReplying(400, {
      errors: [{ field: "newPersonName", message: "Person 'Grace' already exists.", code: "unique" }],
    });
    const toasts: ReplayToast[] = [];

    const res = await drainOutbox(t.db, executor, { now: () => 1000, onToast: (x) => toasts.push(x) });

    expect(calls).toEqual([
      { url: "https://demo.example.com/api/persons/1/", method: "PATCH", body: { newPersonName: "Grace" } },
    ]);
    expect(res).toMatchObject({ replayed: 0, dropped: 1, remaining: 0, reread: ["person"] });
    expect(toasts.map((x) => [x.kind, x.code])).toEqual([["person_rename", "unique"]]);

    const i18n = createInstance();
    await i18n.init({ lng: "en", resources: { en: { translation: en } } });
    expect(refusalMessage(toasts[0], i18n.t)).toBe(en.mutations.personNameTaken);
    expect(refusalMessage({ ...toasts[0], kind: "album_rename" }, i18n.t)).toBe(toasts[0].message);
    t.close();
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

describe("an answer that did not come from LibrePhotos", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await setMetaNumber(t.db, META_FAVORITE_MIN_RATING, 4);
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p1", imageHash: "hA", rating: 0 })]);
  });
  afterEach(() => t.close());

  type Answer = () => Response;
  const page = (status: number): Answer => () =>
    new Response("<html>Sign in</html>", { status, headers: { "content-type": "text/html" } });
  const traefik: Answer = () => new Response("404 page not found", { status: 404, headers: { "content-type": "text/plain" } });
  const cut: Answer = () => new Response('{"status": tr', { status: 200, headers: { "content-type": "application/json" } });
  const own = (body: unknown, status = 200): Answer => () =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const imageTag = own({ image_tag: "1.8.0", git_hash: "abc" });
  const saved = own({ status: true, count: 1, updated_hashes: ["hA"], not_updated_hashes: [] });

  function server(edits: { answer: Answer }, probe: { answer: Answer }) {
    const sent: string[] = [];
    const client = createApiClient({
      baseUrl: "https://demo.example.com",
      tokens,
      fetch: async (input) => {
        const url = String(input);
        if (url.endsWith("/imagetag/")) return probe.answer();
        sent.push(url);
        return edits.answer();
      },
    });
    return { sent, executor: createApiOutboxExecutor(client) };
  }

  it.each([
    ["a proxy's 404 while the container restarts", traefik],
    ["a proxy's 403", page(403)],
    ["a captive portal's 200", page(200)],
    ["JSON that was cut short", cut],
  ])("keeps the edit through %s, however long it lasts", async (_name, outage) => {
    await ratePhoto(t.db, { imageHash: "hA", rating: 3 });
    const edits = { answer: outage };
    const probe = { answer: outage };
    const { executor } = server(edits, probe);
    const toasts: ReplayToast[] = [];

    let now = 1000;
    for (let i = 0; i < 3 * MAX_ATTEMPTS; i += 1, now += MAX_BACKOFF_MS) {
      const res = await drainOutbox(t.db, executor, { now: () => now, onToast: (x) => toasts.push(x) });
      expect(res).toMatchObject({ replayed: 0, dropped: 0, remaining: 1 });
    }
    edits.answer = saved;
    probe.answer = imageTag;

    expect(await drainOutbox(t.db, executor, { now: () => now })).toMatchObject({ replayed: 1, remaining: 0 });
    expect(toasts).toEqual([]);
  });

  it("does not take a captive portal's page for a deleted album", async () => {
    await deleteAlbum(t.db, { albumId: 7 });
    const { executor } = server({ answer: page(200) }, { answer: page(200) });

    expect(await drainOutbox(t.db, executor, { now: () => 1000 })).toMatchObject({ replayed: 0, remaining: 1 });
  });

  it("parks an edit whose route the running server does not have, and sends the ones behind it", async () => {
    await ratePhoto(t.db, { imageHash: "hA", rating: 3 });
    await addPhotosToAlbum(t.db, { albumId: 4, title: "Rome", photoIds: ["p1"], imageHashes: ["hA"] });
    const { executor, sent } = server({ answer: page(404) }, { answer: imageTag });

    let now = 1000;
    for (let i = 0; i <= MAX_ATTEMPTS; i += 1, now += MAX_BACKOFF_MS) {
      await drainOutbox(t.db, executor, { now: () => now });
    }

    expect(sent.filter((url) => url.includes("/photosedit/rating/"))).toHaveLength(MAX_ATTEMPTS);
    expect(sent.at(-1)).toContain("/albums/user/edit/4/");
  });
});
