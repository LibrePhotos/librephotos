import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { State } from "react-native-gesture-handler";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb, settleDb } from "@/test/test-utils";
import { PlacesMapScreen } from "./PlacesMapScreen";

const router = mockRouter();
const WIDTH = 390;
const HEIGHT = 600;
const CENTRE = { x: WIDTH / 2, y: HEIGHT / 2 };

type Sent = { url: string; method: string; body: unknown };

const HOME = {
  id: 7,
  name: "Home",
  icon: "home",
  center_lat: 52.52,
  center_lon: 13.405,
  radius_m: 150,
  use_in_titles: true,
  photo_count: 1,
  cover_photos: [],
};

function server(sent: Sent[] = []): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") sent.push({ url, method, body: JSON.parse(String(init?.body ?? "null")) });
    if (url.includes("/user-places/preview/")) return jsonResponse({ photo_count: 3, cover_photos: [], overlaps: [] });
    if (url.includes("/user-places/") && method === "POST") return jsonResponse({ ...HOME, id: 8, name: "Office" });
    if (url.includes("/user-places/")) return jsonResponse({ count: 1, next: null, previous: null, results: [HOME] });
    return jsonResponse({}, 404);
  });
}

async function gesture(testID: string, at: { x: number; y: number }) {
  await act(async () => {
    fireGestureHandler(getByGestureTestId(testID), [
      { state: State.BEGAN, x: at.x, y: at.y },
      { state: State.ACTIVE, x: at.x, y: at.y },
      { state: State.END, x: at.x, y: at.y },
    ]);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

describe("PlacesMapScreen", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    globalThis.__mockNetworkConnected = true;
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    router.push.mockClear();
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "berlin", imageHash: "hash-berlin", latitude: 52.52, longitude: 13.405 }),
      remotePhoto({ id: "theirs", latitude: 52.52, longitude: 13.405, ownerId: 2 }),
    ]);
  });
  afterEach(() => {
    t.close();
    globalThis.__mockNetworkConnected = true;
  });

  const renderMap = async (sent: Sent[] = []) => {
    const utils = await renderWithDb(<PlacesMapScreen />, t.db, server(sent));
    fireEvent(utils.getByTestId("places-map"), "layout", { nativeEvent: { layout: { width: WIDTH, height: HEIGHT } } });
    await settleDb();
    return utils;
  };

  it("draws OpenStreetMap tiles, the attribution and a marker for my photo", async () => {
    const { getByTestId, getAllByTestId, queryAllByTestId } = await renderMap();
    await waitFor(() => expect(queryAllByTestId(/^map-marker-/).length).toBeGreaterThan(0));
    expect(getAllByTestId(/^map-tile-/).length).toBeGreaterThan(0);
    expect(getAllByTestId(/^map-tile-/).length).toBeLessThanOrEqual(30);
    expect(getByTestId("tile-map-attribution")).toBeTruthy();
    expect(queryAllByTestId(/^map-marker-count-/)).toHaveLength(0);
  });

  it("opens the photo when its marker is tapped", async () => {
    const { queryAllByTestId } = await renderMap();
    await waitFor(() => expect(queryAllByTestId(/^map-marker-/).length).toBeGreaterThan(0));
    await gesture("tile-map-tap", CENTRE);
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
        pathname: "/photo/[id]",
        params: { id: "hash-berlin", sh: "hash-berlin", sr: "berlin", st: "image" },
      })
    );
  });

  it("zooms with the buttons", async () => {
    const { getByTestId, queryAllByTestId } = await renderMap();
    await waitFor(() => expect(queryAllByTestId(/^map-tile-15\//).length).toBeGreaterThan(0));
    fireEvent.press(getByTestId("tile-map-zoom-out"));
    await waitFor(() => expect(queryAllByTestId(/^map-tile-14\//).length).toBeGreaterThan(0));
  });

  it("adds a place from a long-press with a radius and a name", async () => {
    const sent: Sent[] = [];
    const { getByTestId, findByTestId, getByText } = await renderMap(sent);
    await waitFor(() => expect(getByTestId("map-circle-7")).toBeTruthy());
    await gesture("tile-map-long-press", CENTRE);
    await findByTestId("new-place-panel");
    fireEvent.press(getByTestId("new-place-radius-up"));
    expect(getByText("250 m")).toBeTruthy();
    fireEvent.changeText(getByTestId("new-place-name"), "home");
    expect(getByTestId("new-place-taken")).toBeTruthy();
    fireEvent.changeText(getByTestId("new-place-name"), "Office");
    await waitFor(() => expect(getByText("3 photos inside")).toBeTruthy());
    fireEvent.press(getByTestId("new-place-save"));
    await waitFor(() => expect(sent).toHaveLength(1));
    const [post] = sent;
    expect(post?.method).toBe("POST");
    expect(post?.body).toMatchObject({ name: "Office", radius_m: 250, icon: "pin", use_in_titles: true });
    await waitFor(() => expect(useToastStore.getState().toasts.at(-1)?.message).toBe("Added Office"));
  });

  it("opens one of my places when its circle is tapped", async () => {
    const utils = await renderWithDb(<PlacesMapScreen focus={{ lat: 52.6, lon: 13.5 }} />, t.db, server());
    fireEvent(utils.getByTestId("places-map"), "layout", { nativeEvent: { layout: { width: WIDTH, height: HEIGHT } } });
    await settleDb();
    await waitFor(() => expect(utils.getByTestId("map-circle-7")).toBeTruthy());
    await gesture("tile-map-tap", CENTRE);
    await settleDb();
    expect(router.push).not.toHaveBeenCalled();
    utils.unmount();
    const focused = await renderWithDb(<PlacesMapScreen focus={{ lat: 52.5205, lon: 13.4065 }} />, t.db, server());
    fireEvent(focused.getByTestId("places-map"), "layout", { nativeEvent: { layout: { width: WIDTH, height: HEIGHT } } });
    await settleDb();
    await waitFor(() => expect(focused.getByTestId("map-circle-7")).toBeTruthy());
    await gesture("tile-map-tap", CENTRE);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/albums/places/mine/7"));
  });

  it("keeps the markers from the phone's copy when offline", async () => {
    globalThis.__mockNetworkConnected = false;
    const { findByTestId, queryAllByTestId } = await renderMap();
    await findByTestId("places-map-offline");
    await waitFor(() => expect(queryAllByTestId(/^map-marker-/).length).toBeGreaterThan(0));
  });
});
