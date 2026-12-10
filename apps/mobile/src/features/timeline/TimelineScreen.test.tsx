import { fireEvent, waitFor } from "@testing-library/react-native";
import { NO_TIMELINE_FILTER } from "@librephotos/local-db";
import { useTimelineFilterStore } from "./timelineFilter";
import { DEFAULT_DENSITY_LEVEL, useDensityStore } from "./density";
import { TimelineScreen } from "./TimelineScreen";
import { useSettingsStore } from "@/stores/settings";
import { useAuthStore } from "@/stores/auth";
import { jsonResponse, makeMockClient, renderWithDb, settleDb } from "@/test/test-utils";
import { memoriesJson, memoryJson, pigPhoto } from "@/test/memories";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";

const D = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);

describe("TimelineScreen (SQLite live query)", () => {
  let t: TestDb;
  beforeEach(() => {
    useSettingsStore.setState({ serverUrl: "https://test.local" });
    t = createTestDb();
    useTimelineFilterStore.setState({ filter: NO_TIMELINE_FILTER, touched: false });
    useDensityStore.setState({ level: DEFAULT_DENSITY_LEVEL });
  });
  afterEach(() => t.close());

  it("renders day headers + tiles from the seeded mirror", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "a", imageHash: "hashA", timestamp: D(2024, 1, 3), bucketDay: "2024-01-03" }),
      remotePhoto({ id: "b", imageHash: "hashB", timestamp: D(2024, 1, 2), bucketDay: "2024-01-02", type: "video" }),
    ]);

    const { getByTestId } = await renderWithDb(<TimelineScreen />, t.db);

    // No title bar: the screen starts with the photos and the floating buttons.
    expect(getByTestId("timeline-screen")).toBeTruthy();
    expect(getByTestId("timeline-filter-button")).toBeTruthy();
    expect(getByTestId("account-button")).toBeTruthy();
    await waitFor(() => {
      expect(getByTestId("section-2024-01-03")).toBeTruthy();
      expect(getByTestId("tile-a")).toBeTruthy();
      expect(getByTestId("tile-b")).toBeTruthy();
      expect(getByTestId("video-badge-b")).toBeTruthy();
    });
  });

  it("shows the empty state when the mirror has no photos", async () => {
    const { getByTestId } = await renderWithDb(<TimelineScreen />, t.db);
    await waitFor(() => expect(getByTestId("timeline-empty")).toBeTruthy());
  });

  it("filters the timeline from the filter sheet, offline", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "a", imageHash: "hashA", timestamp: D(2024, 1, 3), bucketDay: "2024-01-03" }),
      remotePhoto({ id: "b", imageHash: "hashB", timestamp: D(2024, 1, 2), bucketDay: "2024-01-02", type: "video" }),
    ]);
    const { getByTestId, queryByTestId } = await renderWithDb(<TimelineScreen />, t.db);
    await waitFor(() => expect(getByTestId("tile-b")).toBeTruthy());

    fireEvent.press(getByTestId("timeline-filter-button"));

    await settleDb();
    fireEvent.press(getByTestId("timeline-filter-media-videos"));
    await settleDb();

    await waitFor(() => {
      expect(queryByTestId("tile-a")).toBeNull();
      expect(getByTestId("tile-b")).toBeTruthy();
    });

    fireEvent.press(getByTestId("timeline-filter-reset"));

    await settleDb();
    await waitFor(() => expect(getByTestId("tile-a")).toBeTruthy());
  });

  it("groups by month or year from the grid switch", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "a", imageHash: "hashA", timestamp: D(2024, 1, 3), bucketDay: "2024-01-03" }),
      remotePhoto({ id: "b", imageHash: "hashB", timestamp: D(2024, 1, 2), bucketDay: "2024-01-02" }),
      remotePhoto({ id: "c", imageHash: "hashC", timestamp: D(2023, 5, 2), bucketDay: "2023-05-02" }),
    ]);
    const { getByTestId, queryByTestId } = await renderWithDb(<TimelineScreen />, t.db);
    await waitFor(() => expect(getByTestId("section-2024-01-03")).toBeTruthy());

    fireEvent.press(getByTestId("timeline-filter-button"));

    await settleDb();
    fireEvent.press(getByTestId("timeline-density-2"));
    await settleDb();
    await waitFor(() => {
      expect(getByTestId("section-2024-01")).toBeTruthy();
      expect(queryByTestId("section-2024-01-03")).toBeNull();
    });

    fireEvent.press(getByTestId("timeline-density-3"));

    await settleDb();
    await waitFor(() => {
      expect(getByTestId("section-2024")).toBeTruthy();
      expect(getByTestId("section-2023")).toBeTruthy();
    });
    expect(useDensityStore.getState().level).toBe(3);
  });
});

describe("TimelineScreen memories strip", () => {
  let t: TestDb;
  let memoriesRequests: number;
  beforeEach(async () => {
    useSettingsStore.setState({ serverUrl: "https://test.local" });
    useAuthStore.setState({ userId: 1 });
    globalThis.__mockNetworkConnected = true;
    memoriesRequests = 0;
    t = createTestDb();
    useTimelineFilterStore.setState({ filter: NO_TIMELINE_FILTER, touched: false });
    useDensityStore.setState({ level: DEFAULT_DENSITY_LEVEL });
    await seedRemotePhotos(t.db, [remotePhoto({ id: "a", imageHash: "hashA", timestamp: D(2024, 1, 3), bucketDay: "2024-01-03" })]);
  });
  afterEach(() => t.close());

  function client(profile: () => Promise<Response>) {
    return makeMockClient(async (url) => {
      if (url.includes("/memories")) {
        memoriesRequests += 1;
        return jsonResponse(memoriesJson([memoryJson({ id: "years_ago-2024", items: [pigPhoto("m1")] })]));
      }
      if (url.includes("/user/1/")) return profile();
      return jsonResponse({}, 404);
    });
  }

  it("keeps the strip hidden while the profile is loading", async () => {
    const { getByTestId, queryByTestId } = await renderWithDb(<TimelineScreen />, t.db, client(() => new Promise<Response>(() => {})));
    await waitFor(() => expect(getByTestId("tile-a")).toBeTruthy());
    await settleDb();
    expect(queryByTestId("memories-card")).toBeNull();
    expect(memoriesRequests).toBe(0);
  });

  it("keeps the strip hidden when the profile turned it off", async () => {
    let profileRequests = 0;
    const { getByTestId, queryByTestId } = await renderWithDb(
      <TimelineScreen />,
      t.db,
      client(async () => {
        profileRequests += 1;
        return jsonResponse({ ...SELF_USER, show_memories_in_timeline: false });
      })
    );
    await waitFor(() => expect(getByTestId("tile-a")).toBeTruthy());
    await waitFor(() => expect(profileRequests).toBe(1));
    await settleDb();
    expect(queryByTestId("memories-card")).toBeNull();
    expect(memoriesRequests).toBe(0);
  });

  it("shows the strip when the profile cannot be loaded, as on an offline start", async () => {
    const { getByTestId } = await renderWithDb(
      <TimelineScreen />,
      t.db,
      client(async () => {
        throw new TypeError("Network request failed");
      })
    );
    await waitFor(() => expect(getByTestId("memory-card-years_ago-2024")).toBeTruthy());
  });

  it("shows the strip once the profile says it is on", async () => {
    let release: ((response: Response) => void) | undefined;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const { getByTestId, queryByTestId } = await renderWithDb(<TimelineScreen />, t.db, client(() => pending));
    await waitFor(() => expect(getByTestId("tile-a")).toBeTruthy());
    await settleDb();
    expect(queryByTestId("memories-card")).toBeNull();
    release?.(jsonResponse({ ...SELF_USER, show_memories_in_timeline: true }));
    await waitFor(() => expect(getByTestId("memory-card-years_ago-2024")).toBeTruthy());
  });
});
