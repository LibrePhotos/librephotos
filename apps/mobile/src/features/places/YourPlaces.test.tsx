import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient } from "@librephotos/api-client";
import { NamedAlbumsListScreen } from "@/features/albums/NamedAlbumsListScreen";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb } from "@/test/test-utils";
import { nextRadius } from "./NewPlacePanel";
import { YourPlaceScreen } from "./YourPlaceScreen";

jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));

const router = mockRouter();
const PHOTO_A = "00000000-0000-4000-8000-00000000000a";
const GROUPED = [{ date: "2024-01-01", location: null, items: [{ id: PHOTO_A, image_hash: "hash-a", aspectRatio: 1 }] }];
const HOME = {
  id: 7,
  name: "Home",
  icon: "home",
  center_lat: 52.52,
  center_lon: 13.405,
  radius_m: 150,
  use_in_titles: true,
  photo_count: 1,
  cover_photos: [{ image_hash: "hash-a", video: false }],
};

type Sent = { url: string; method: string; body: unknown };

function calls(sent: Sent[]): string[] {
  return sent.map((s) => `${s.method} ${s.url.replace(/^.*?\/api\//, "/api/")}`);
}

function server(sent: Sent[] = []): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    if (globalThis.__mockNetworkConnected === false) throw new TypeError("Network request failed");
    if (method !== "GET") sent.push({ url, method, body: JSON.parse(String(init?.body ?? "null")) });
    if (url.includes("/user-places/7/photos/")) return jsonResponse({ id: 7, name: "Home", grouped_photos: GROUPED });
    if (url.includes("/user-places/7/") && method === "PATCH") return jsonResponse({ ...HOME, name: "Flat" });
    if (url.includes("/user-places/7/") && method === "DELETE") return new Response(null, { status: 204 });
    if (url.includes("/user-places/")) return jsonResponse({ count: 1, next: null, previous: null, results: [HOME] });
    return jsonResponse({}, 404);
  });
}

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

function confirmLastAlert(alert: AlertSpy) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());
}

describe("Your places", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    globalThis.__mockNetworkConnected = true;
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    router.push.mockClear();
    router.back.mockClear();
    await t.db.run(sql`INSERT INTO place_album (id, title, photo_count, cover_hashes) VALUES (3, 'Berlin', 4, NULL)`);
  });
  afterEach(() => {
    t.close();
    globalThis.__mockNetworkConnected = true;
    jest.restoreAllMocks();
  });

  it("lists my places and the map above the places from my photos", async () => {
    const { findByTestId, getByTestId, getByText } = await renderWithDb(<NamedAlbumsListScreen kind="place" />, t.db, server());
    fireEvent.press(await findByTestId("your-place-7"));
    expect(router.push).toHaveBeenCalledWith("/albums/places/mine/7");
    fireEvent.press(getByTestId("places-map-card"));
    expect(router.push).toHaveBeenCalledWith("/albums/places/map");
    fireEvent.press(getByTestId("your-places-add"));
    expect(getByText("Berlin")).toBeTruthy();
  });

  it("says my places need a connection when offline", async () => {
    globalThis.__mockNetworkConnected = false;
    const { findByTestId } = await renderWithDb(<NamedAlbumsListScreen kind="place" />, t.db, server());
    expect(await findByTestId("your-places-offline")).toBeTruthy();
  });

  it("shows a place's photos and renames it", async () => {
    const sent: Sent[] = [];
    const { findByTestId, getByTestId, findByText } = await renderWithDb(<YourPlaceScreen id={7} />, t.db, server(sent));
    expect(await findByText("1 photo within 150 m")).toBeTruthy();
    expect(await findByTestId(`tile-${PHOTO_A}`)).toBeTruthy();
    fireEvent.press(getByTestId("your-place-menu"));
    fireEvent.press(getByTestId("your-place-rename"));
    const input = await findByTestId("your-place-rename-prompt-input");
    fireEvent.changeText(input, "Flat");
    fireEvent.press(getByTestId("your-place-rename-prompt-submit"));
    await waitFor(() => expect(calls(sent)).toEqual(["PATCH /api/user-places/7/"]));
    expect(sent[0]?.body).toEqual({ name: "Flat" });
  });

  it("deletes a place after confirming and goes back", async () => {
    const sent: Sent[] = [];
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { findByText, getByTestId } = await renderWithDb(<YourPlaceScreen id={7} />, t.db, server(sent));
    await findByText("1 photo within 150 m");
    fireEvent.press(getByTestId("your-place-menu"));
    fireEvent.press(getByTestId("your-place-delete"));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    confirmLastAlert(alert);
    await waitFor(() => expect(calls(sent)).toEqual(["DELETE /api/user-places/7/"]));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });

  it("clears the sheet swap timer when the screen goes away", async () => {
    const setSpy = jest.spyOn(globalThis, "setTimeout");
    const clearSpy = jest.spyOn(globalThis, "clearTimeout");
    const { findByText, getByTestId, unmount } = await renderWithDb(<YourPlaceScreen id={7} />, t.db, server());
    await findByText("1 photo within 150 m");
    fireEvent.press(getByTestId("your-place-menu"));
    setSpy.mockClear();
    fireEvent.press(getByTestId("your-place-rename"));
    const swap = setSpy.mock.results.find((_, index) => setSpy.mock.calls[index]?.[1] === 300);
    expect(swap).toBeDefined();
    unmount();
    expect(clearSpy).toHaveBeenCalledWith(swap?.value);
  });

  it("opens the place on the map", async () => {
    const { findByTestId } = await renderWithDb(<YourPlaceScreen id={7} />, t.db, server());
    fireEvent.press(await findByTestId("your-place-map"));
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/albums/places/map",
      params: { lat: "52.52", lon: "13.405" },
    });
  });

  it("steps the radius through the server's range", () => {
    expect(nextRadius(150, 1)).toBe(250);
    expect(nextRadius(150, -1)).toBe(100);
    expect(nextRadius(2000, 1)).toBe(2000);
    expect(nextRadius(25, -1)).toBe(25);
    expect(nextRadius(120, 1)).toBe(150);
  });
});
