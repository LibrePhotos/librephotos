import { fireEvent, waitFor, within } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { SearchScreen } from "./SearchScreen";
import { renderWithDb, makeMockClient, jsonResponse, mockRouter, settleDb } from "@/test/test-utils";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { getRecentSearches, pushRecentSearch, type AppDatabase } from "@librephotos/local-db";

function setOnline(v: boolean) {
  globalThis.__mockNetworkConnected = v;
}

const router = mockRouter();

const SERVER_RESULTS = {
  results: [
    {
      date: "2024-01-01",
      location: "Berlin",
      items: [{ id: "00000000-0000-4000-8000-000000000001", image_hash: "srv-hash", aspectRatio: 1 }],
    },
  ],
};

/** Mirror rows that all match the term "ber". */
async function seedBerlin(db: AppDatabase) {
  await db.run(sql`INSERT INTO person (id, name, face_count) VALUES (1, 'Bernard', 4)`);
  await db.run(sql`INSERT INTO user_album (id, title, photo_count) VALUES (11, 'Berlin trip', 4)`);
  await db.run(sql`INSERT INTO place_album (id, title, photo_count) VALUES (12, 'Berlin', 9)`);
  await db.run(sql`INSERT INTO thing_album (id, title, photo_count) VALUES (13, 'Bergamot', 2)`);
  await db.run(sql`INSERT INTO tag_album (id, title, photo_count) VALUES (14, 'Berry', 1)`);
}

describe("SearchScreen", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    setOnline(true);
    router.push.mockClear();
  });
  afterEach(async () => {
    t.close();
    setOnline(true);
  });

  it("shows server results when online", async () => {
    const client = makeMockClient(async (url) => {
      if (url.includes("/photos/searchlist/")) return jsonResponse(SERVER_RESULTS);
      return jsonResponse({}, 404);
    });
    const { getByTestId, queryByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

    fireEvent.changeText(getByTestId("search-input"), "berlin");

    await settleDb();
    await waitFor(() => expect(getByTestId("search-server-grid")).toBeTruthy());
    expect(queryByTestId("search-banner-online")).toBeNull();
    expect(getByTestId("search-photos-label")).toHaveTextContent(/Photos/);
  });

  it("says once that nothing matches, without empty section headers", async () => {
    const client = makeMockClient(async (url) => {
      if (url.includes("/photos/searchlist/")) return jsonResponse({ results: [] });
      return jsonResponse({}, 404);
    });
    await t.db.run(sql`INSERT INTO person (id, name, face_count) VALUES (1, 'Bernard', 4)`);
    await t.db.run(sql`INSERT INTO tag_album (id, title, photo_count) VALUES (14, 'Sunsets', 1)`);
    const { getByTestId, queryByTestId, getAllByText } = await renderWithDb(<SearchScreen />, t.db, client);

    fireEvent.changeText(getByTestId("search-input"), "beach");

    await settleDb();
    await waitFor(() => expect(getByTestId("search-server-grid-empty")).toHaveTextContent("No matches for “beach”"));
    expect(getAllByText(/No matches/)).toHaveLength(1);
    expect(queryByTestId("search-photos-label")).toBeNull();

    expect(getByTestId("search-suggestion-Bernard")).toBeTruthy();
    fireEvent.press(getByTestId("search-suggestion-Sunsets"));
    expect(getByTestId("search-input").props.value).toBe("Sunsets");
  });

  it("groups mirror matches by type next to the online photo results", async () => {
    await seedBerlin(t.db);
    const client = makeMockClient(async (url) => {
      if (url.includes("/photos/searchlist/")) return jsonResponse(SERVER_RESULTS);
      return jsonResponse({}, 404);
    });
    const { getByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

    fireEvent.changeText(getByTestId("search-input"), "ber");

    await settleDb();
    await waitFor(() => expect(getByTestId("search-groups")).toBeTruthy());

    expect(getByTestId("search-person-1")).toBeTruthy();
    expect(getByTestId("search-group-albums")).toBeTruthy();
    expect(getByTestId("search-group-places")).toBeTruthy();
    expect(getByTestId("search-group-things")).toBeTruthy();
    expect(getByTestId("search-group-tags")).toBeTruthy();

    fireEvent.press(getByTestId("search-album-place-12"));

    await settleDb();
    expect(router.push).toHaveBeenCalledWith("/albums/places/12");
  });

  it("falls back to offline results when disconnected, clearly labelled", async () => {
    setOnline(false);
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p1", imageHash: "loc-hash", searchLocation: "Berlin, DE" })]);
    await t.db.run(sql`INSERT INTO person (id, name, face_count) VALUES (1, 'Bernard', 4)`);
    const { getByTestId } = await renderWithDb(<SearchScreen />, t.db);

    fireEvent.changeText(getByTestId("search-input"), "ber");

    await settleDb();
    await waitFor(() => {
      expect(getByTestId("search-offline")).toBeTruthy();
      expect(getByTestId("search-offline-photo-loc-hash")).toBeTruthy();
      expect(getByTestId("search-person-1")).toBeTruthy();
    });
    expect(getByTestId("search-banner-offline")).toHaveTextContent(/Offline results/);
    expect(getByTestId("search-banner-offline")).toHaveTextContent(/Connect for full search/);
  });

  it("shows a localized no-results state offline", async () => {
    setOnline(false);
    const { getByTestId } = await renderWithDb(<SearchScreen />, t.db);

    fireEvent.changeText(getByTestId("search-input"), "zzzz");

    await settleDb();
    await waitFor(() => expect(getByTestId("search-offline-empty")).toHaveTextContent("No matches for “zzzz”"));
  });

  it("shows a localized error state with a retry affordance", async () => {
    const client = makeMockClient(async () => jsonResponse({ detail: "boom" }, 500));
    const { getByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

    fireEvent.changeText(getByTestId("search-input"), "berlin");

    await settleDb();
    await waitFor(() => expect(getByTestId("search-server-grid-error")).toBeTruthy());
    expect(getByTestId("search-server-grid-retry")).toBeTruthy();
  });

  it("shows seeded recent searches and clears them", async () => {
    await pushRecentSearch(t.db, "oslo");
    const { getByTestId } = await renderWithDb(<SearchScreen />, t.db);

    // Empty query → recent chips render from app_meta.
    await waitFor(() => expect(getByTestId("search-recent-oslo")).toBeTruthy());

    fireEvent.press(getByTestId("search-recent-clear"));

    await settleDb();
    // The clear write lands in app_meta (reactive re-render needs the live
    // listener, which the test subscribe stubs out — assert the DB instead).
    expect(await getRecentSearches(t.db)).toEqual([]);
  });

  it("prompts the user when there is nothing typed, no history and no people", async () => {
    const { getByTestId, getByText, queryByTestId } = await renderWithDb(<SearchScreen />, t.db);

    await waitFor(() => expect(getByTestId("search-intro")).toBeTruthy());
    expect(getByTestId("search-intro-empty")).toBeTruthy();
    expect(getByText("Search your library")).toBeTruthy();
    expect(queryByTestId("search-filter-bar")).toBeNull();
    expect(getByTestId("search-shortcut-favorites")).toBeTruthy();
  });

  it("offers the people to tap before anything is typed", async () => {
    await seedBerlin(t.db);
    const { getByTestId, queryByTestId } = await renderWithDb(<SearchScreen />, t.db);

    await waitFor(() => expect(getByTestId("explore-section-search-people")).toBeTruthy());
    for (const key of ["tags", "places", "things"]) {
      await waitFor(() => expect(getByTestId(`explore-section-search-${key}`)).toBeTruthy());
    }
    expect(queryByTestId("search-intro-empty")).toBeNull();
  });

  it("clears the field with the clear button", async () => {
    const { getByTestId, queryByTestId } = await renderWithDb(<SearchScreen />, t.db);
    const input = getByTestId("search-input");

    expect(queryByTestId("search-clear")).toBeNull();
    fireEvent.changeText(input, "oslo");
    await settleDb();
    expect(getByTestId("search-clear")).toBeTruthy();

    fireEvent.press(getByTestId("search-clear"));

    await settleDb();
    await waitFor(() => expect(getByTestId("search-intro")).toBeTruthy());
    expect(input.props.value).toBe("");
  });

  describe("?q= route param (viewer scene-tag and person links)", () => {
    afterEach(async () => {
      globalThis.__mockSearchParams = undefined;
    });

    it("opens with the linked term in the field and runs it", async () => {
      globalThis.__mockSearchParams = { q: "berlin" };
      const searched: string[] = [];
      const client = makeMockClient(async (url) => {
        if (url.includes("/photos/searchlist/")) {
          searched.push(decodeURIComponent(/[?&]search=([^&]*)/.exec(url)?.[1] ?? ""));
          return jsonResponse(SERVER_RESULTS);
        }
        return jsonResponse({}, 404);
      });
      const { getByTestId, queryByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

      expect(getByTestId("search-input").props.value).toBe("berlin");
      await waitFor(() => expect(getByTestId("search-server-grid")).toBeTruthy());
      expect(queryByTestId("search-banner-online")).toBeNull();
      expect(searched).toContain("berlin");
    });

    it("replaces the term when a later link carries a different q", async () => {
      setOnline(false);
      await seedRemotePhotos(t.db, [remotePhoto({ id: "p1", imageHash: "oslo-hash", searchLocation: "Oslo, NO" })]);
      globalThis.__mockSearchParams = { q: "zzzz" };
      const { getByTestId, rerender } = await renderWithDb(<SearchScreen />, t.db);
      await waitFor(() => expect(getByTestId("search-offline-empty")).toHaveTextContent("No matches for “zzzz”"));

      globalThis.__mockSearchParams = { q: "oslo" };
      rerender(<SearchScreen />);

      expect(getByTestId("search-input").props.value).toBe("oslo");
      await waitFor(() => expect(getByTestId("search-offline-photo-oslo-hash")).toBeTruthy());
    });

    it("keeps what the user typed while q stays the same", async () => {
      setOnline(false);
      globalThis.__mockSearchParams = { q: "berlin" };
      const { getByTestId, rerender } = await renderWithDb(<SearchScreen />, t.db);

      fireEvent.changeText(getByTestId("search-input"), "oslo");

      await settleDb();
      rerender(<SearchScreen />);
      expect(getByTestId("search-input").props.value).toBe("oslo");
    });
  });

  describe("filters, sort and similar photos", () => {
    const PHOTO_ID = "00000000-0000-4000-8000-0000000000aa";
    const SIMILAR = { results: [{ id: "00000000-0000-4000-8000-000000000002", image_hash: "like-hash", aspectRatio: 1 }], count: 7 };
    const READY = {
      scan: { state: "idle", current: 1, target: 1, last_finished_job: "2026-12-01T00:00:00Z" },
      folder_problem: null,
      recognition: { state: "ready", current: 1, target: 1 },
      download: null,
    };

    function recordingClient(preparation: unknown = READY) {
      const urls: string[] = [];
      const posts: string[] = [];
      const client = makeMockClient(async (url, init) => {
        urls.push(url);
        if (init?.method === "POST") {
          posts.push(url);
          return jsonResponse({ job_id: "j1" }, 202);
        }
        if (url.includes("/library/preparation/")) return jsonResponse(preparation);
        if (url.includes("similar_to=")) return jsonResponse(SIMILAR);
        if (url.includes("/photos/searchlist/")) return jsonResponse(SERVER_RESULTS);
        if (url.includes("/search/metadata-values/")) return jsonResponse({ results: [{ value: "X-T5", count: 3 }] });
        return jsonResponse({}, 404);
      });
      const searches = () => urls.filter((url) => url.includes("/photos/searchlist/"));
      return { client, searches, posts };
    }

    afterEach(async () => {
      globalThis.__mockSearchParams = undefined;
    });

    it("searches by a filter alone, shows it as a chip and removes it", async () => {
      const { client, searches } = recordingClient();
      const { getByTestId, queryByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

      fireEvent.press(getByTestId("search-filters-open"));
      fireEvent.press(getByTestId("search-filter-media-video"));
      fireEvent.press(getByTestId("search-filter-done"));

      await settleDb();
      await waitFor(() => expect(getByTestId("search-server-grid")).toBeTruthy());
      expect(searches().some((url) => url.includes("file_type=video"))).toBe(true);
      expect(getByTestId("search-banner-online")).toHaveTextContent("Filtered photos");
      expect(getByTestId("search-chip-media")).toHaveTextContent("Videos");
      expect(getByTestId("search-filters-open")).toHaveTextContent("Filters · 1");
      expect(getByTestId("search-photos-label")).toHaveTextContent(/Photos\s*1/);
      const chipRow = within(getByTestId("search-filter-chips"));
      expect(chipRow.getByTestId("search-chip-media")).toBeTruthy();
      expect(chipRow.queryByTestId("search-filters-open")).toBeNull();

      fireEvent.press(getByTestId("search-chip-media-remove"));

      await settleDb();
      expect(queryByTestId("search-chip-media")).toBeNull();
      await waitFor(() => expect(getByTestId("search-intro")).toBeTruthy());
    });

    it("filters by a camera the server suggests", async () => {
      const { client, searches } = recordingClient();
      const { getByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

      fireEvent.press(getByTestId("search-filters-open"));
      await waitFor(() => expect(getByTestId("search-filter-camera-X-T5")).toBeTruthy());
      fireEvent.press(getByTestId("search-filter-camera-X-T5"));
      fireEvent.press(getByTestId("search-filter-done"));

      await settleDb();
      await waitFor(() => expect(searches().some((url) => url.includes("camera=X-T5"))).toBe(true));
      expect(getByTestId("search-chip-camera")).toHaveTextContent("X-T5");
    });

    it("sorts the results oldest first", async () => {
      const { client, searches } = recordingClient();
      const { getByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

      fireEvent.changeText(getByTestId("search-input"), "berlin");
      await settleDb();
      await waitFor(() => expect(getByTestId("search-sort-open")).toHaveTextContent("Newest first"));

      fireEvent.press(getByTestId("search-sort-open"));
      fireEvent.press(getByTestId("search-sort-sheet-oldest"));

      await settleDb();
      await waitFor(() => expect(searches().some((url) => url.includes("sort=oldest"))).toBe(true));
      expect(getByTestId("search-sort-open")).toHaveTextContent("Oldest first");
    });

    it("opens a similar-photo search from a link and ranks it by best match", async () => {
      globalThis.__mockSearchParams = { similar_to: PHOTO_ID };
      const { client, searches } = recordingClient();
      const { getByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

      await waitFor(() => expect(getByTestId("tile-00000000-0000-4000-8000-000000000002")).toBeTruthy());
      expect(searches().some((url) => url.includes(`similar_to=${PHOTO_ID}`))).toBe(true);
      expect(getByTestId("search-banner-online")).toHaveTextContent("Photos like this one");
      expect(getByTestId("search-chip-similar")).toHaveTextContent("Similar photos");
      expect(getByTestId("search-sort-open")).toHaveTextContent("Best match");
      expect(getByTestId("search-photos-label")).toHaveTextContent(/Photos\s*7/);
    });

    it("says the search index is still being built and offers the download", async () => {
      const missing = { ...READY, recognition: { state: "models_missing", current: 0, target: 4 } };
      const { client, posts } = recordingClient(missing);
      const { getByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

      fireEvent.changeText(getByTestId("search-input"), "berlin");
      await settleDb();
      await waitFor(() => expect(getByTestId("search-preparation")).toHaveTextContent(/cannot recognize your photos yet/));

      fireEvent.press(getByTestId("search-preparation-action"));

      await waitFor(() => expect(posts.some((url) => url.includes("/library/preparation/"))).toBe(true));
    });

    it("selects search results with a long press", async () => {
      const { client } = recordingClient();
      const { getByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

      fireEvent.changeText(getByTestId("search-input"), "berlin");
      await settleDb();
      const tile = await waitFor(() => getByTestId("tile-00000000-0000-4000-8000-000000000001"));

      fireEvent(tile, "longPress");

      await waitFor(() => expect(getByTestId("selection-action-bar")).toBeTruthy());
      expect(getByTestId("selection-count")).toHaveTextContent("1 selected");
    });

    it("sends the chosen sort with a similar-photo search while semantic search is off", async () => {
      globalThis.__mockSearchParams = { similar_to: PHOTO_ID };
      const { client, searches } = recordingClient();
      const { getByTestId } = await renderWithDb(<SearchScreen />, t.db, client);
      await waitFor(() => expect(getByTestId("search-sort-open")).toHaveTextContent("Best match"));

      fireEvent.press(getByTestId("search-sort-open"));
      fireEvent.press(getByTestId("search-sort-sheet-newest"));

      await settleDb();
      await waitFor(() =>
        expect(searches().some((url) => url.includes(`similar_to=${PHOTO_ID}`) && url.includes("sort=newest"))).toBe(true)
      );
    });

    it("clears the similar_to link once read, and a later term drops it", async () => {
      setOnline(false);
      router.setParams.mockClear();
      globalThis.__mockSearchParams = { similar_to: PHOTO_ID };
      const { getByTestId, queryByTestId, rerender } = await renderWithDb(<SearchScreen />, t.db);

      expect(getByTestId("search-chip-similar")).toBeTruthy();
      await waitFor(() => expect(router.setParams).toHaveBeenCalledWith({ similar_to: undefined }));

      globalThis.__mockSearchParams = { q: "berlin" };
      rerender(<SearchScreen />);

      expect(getByTestId("search-input").props.value).toBe("berlin");
      expect(queryByTestId("search-chip-similar")).toBeNull();
    });

    it("runs Find similar on the same photo again after its chip was removed", async () => {
      const { client, searches } = recordingClient();
      globalThis.__mockSearchParams = { similar_to: PHOTO_ID };
      const { getByTestId, queryByTestId, rerender } = await renderWithDb(<SearchScreen />, t.db, client);
      await waitFor(() => expect(getByTestId("search-chip-similar")).toBeTruthy());

      globalThis.__mockSearchParams = {};
      rerender(<SearchScreen />);
      fireEvent.press(getByTestId("search-chip-similar-remove"));
      await settleDb();
      expect(queryByTestId("search-chip-similar")).toBeNull();

      globalThis.__mockSearchParams = { similar_to: PHOTO_ID };
      rerender(<SearchScreen />);

      expect(getByTestId("search-chip-similar")).toBeTruthy();
      await waitFor(() => expect(getByTestId("search-banner-online")).toHaveTextContent("Photos like this one"));
      expect(searches().some((url) => url.includes(`similar_to=${PHOTO_ID}`))).toBe(true);
    });

    it("ends the selection when the search changes", async () => {
      const { client, searches } = recordingClient();
      const { getByTestId, queryByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

      fireEvent.changeText(getByTestId("search-input"), "berlin");
      await settleDb();
      fireEvent(await waitFor(() => getByTestId("tile-00000000-0000-4000-8000-000000000001")), "longPress");
      await waitFor(() => expect(getByTestId("selection-action-bar")).toBeTruthy());

      fireEvent.changeText(getByTestId("search-input"), "oslo");
      await settleDb();
      await waitFor(() => expect(searches().some((url) => url.includes("search=oslo"))).toBe(true), { timeout: 3000 });

      await waitFor(() => expect(queryByTestId("selection-action-bar")).toBeNull(), { timeout: 3000 });
    });

    it("says the server refused the filters and offers to clear them", async () => {
      let asked = 0;
      const client = makeMockClient(async (url) => {
        if (url.includes("/photos/searchlist/")) {
          asked += 1;
          return jsonResponse({ detail: "Unknown camera." }, 400);
        }
        return jsonResponse({}, 404);
      });
      const { getByTestId } = await renderWithDb(<SearchScreen />, t.db, client);

      fireEvent.press(getByTestId("search-filters-open"));
      fireEvent.press(getByTestId("search-filter-media-video"));
      fireEvent.press(getByTestId("search-filter-done"));

      await settleDb();
      await waitFor(() => expect(getByTestId("search-server-grid-rejected")).toHaveTextContent(/did not accept these filters/));
      expect(asked).toBe(1);

      fireEvent.press(getByTestId("search-server-grid-clear-filters"));
      await settleDb();
      await waitFor(() => expect(getByTestId("search-intro")).toBeTruthy());
    });

    it("sorts offline matches oldest first in the database", async () => {
      setOnline(false);
      await seedRemotePhotos(t.db, [
        remotePhoto({ id: "p1", imageHash: "new-hash", timestamp: Date.UTC(2024, 0, 1), searchLocation: "Berlin, DE" }),
        remotePhoto({ id: "p2", imageHash: "old-hash", timestamp: Date.UTC(2010, 0, 1), searchLocation: "Berlin, DE" }),
      ]);
      const { getByTestId, getAllByTestId } = await renderWithDb(<SearchScreen />, t.db);

      fireEvent.changeText(getByTestId("search-input"), "berlin");
      await settleDb();
      await waitFor(() => expect(getByTestId("search-offline-photo-new-hash")).toBeTruthy());
      expect(getAllByTestId(/^search-offline-photo-/)[0]).toHaveProp("testID", "search-offline-photo-new-hash");

      fireEvent.press(getByTestId("search-sort-open"));
      expect(getByTestId("search-sort-sheet-largest")).toBeDisabled();
      fireEvent.press(getByTestId("search-sort-sheet-oldest"));

      await settleDb();
      await waitFor(() =>
        expect(getAllByTestId(/^search-offline-photo-/)[0]).toHaveProp("testID", "search-offline-photo-old-hash")
      );
      expect(getByTestId("search-sort-open")).toHaveTextContent("Oldest first");
    });

    it("applies the type filter to offline matches and needs a connection for filters alone", async () => {
      setOnline(false);
      await seedRemotePhotos(t.db, [
        remotePhoto({ id: "p1", imageHash: "img-hash", searchLocation: "Berlin, DE" }),
        remotePhoto({ id: "p2", imageHash: "vid-hash", type: "video", searchLocation: "Berlin, DE" }),
      ]);
      const { getByTestId, queryByTestId } = await renderWithDb(<SearchScreen />, t.db);

      fireEvent.press(getByTestId("search-filters-open"));
      expect(getByTestId("search-filter-media-raw")).toBeDisabled();
      fireEvent.press(getByTestId("search-filter-media-video"));
      fireEvent.press(getByTestId("search-filter-done"));

      await settleDb();
      expect(getByTestId("search-filters-offline")).toHaveTextContent(/needs a connection/);

      fireEvent.changeText(getByTestId("search-input"), "berlin");
      await settleDb();
      await waitFor(() => expect(getByTestId("search-offline-photo-vid-hash")).toBeTruthy());
      expect(queryByTestId("search-offline-photo-img-hash")).toBeNull();
      expect(queryByTestId("search-offline-filter-note")).toBeNull();
    });
  });

  it("tapping a recent search runs it", async () => {
    setOnline(false);
    await pushRecentSearch(t.db, "oslo");
    const { getByTestId } = await renderWithDb(<SearchScreen />, t.db);

    fireEvent.press(getByTestId("search-recent-oslo"));

    await settleDb();
    await waitFor(() => expect(getByTestId("search-offline")).toBeTruthy());
  });
});
