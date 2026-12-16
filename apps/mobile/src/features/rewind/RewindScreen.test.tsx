import { fireEvent, waitFor } from "@testing-library/react-native";
import { Linking } from "react-native";
import { RewindScreen } from "./RewindScreen";
import { jsonResponse, makeMockClient, mockRouter, renderWithProviders } from "@/test/test-utils";
import { rewindJson } from "@/test/memories";
import { useAuthStore } from "@/stores/auth";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";
import { markRewindOpen, rewindIsOpen } from "./rewindOpen";

const COUNT_STATS = {
  num_photos: 120,
  num_missing_photos: 0,
  num_faces: 0,
  num_people: 0,
  num_unknown_faces: 0,
  num_labeled_faces: 0,
  num_inferred_faces: 0,
  num_albumauto: 0,
  num_albumdate: 0,
  num_albumuser: 0,
};
const CHRISTMAS = new Date(2026, 11, 24);
const SUMMER = new Date(2027, 6, 1);
const RIGHT = { nativeEvent: { locationX: 700 } };
const LEFT = { nativeEvent: { locationX: 10 } };

function client(seen: number, patches: unknown[]) {
  return makeMockClient(async (url, init) => {
    if (url.includes("/rewind/") && url.includes("year=2026")) return jsonResponse(rewindJson());
    if (url.includes("/user/1/") && init?.method === "PATCH") {
      patches.push(JSON.parse(String(init.body)));
      return jsonResponse({ ...SELF_USER, id: 1, rewind_seen_year: 2026 });
    }
    if (url.includes("/user/1/")) return jsonResponse({ ...SELF_USER, id: 1, rewind_seen_year: seen });
    if (url.includes("/stats/")) return jsonResponse({ ...COUNT_STATS, library_bytes: 50 * 1000 ** 3 });
    return jsonResponse({}, 404);
  });
}

describe("RewindScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ userId: 1 });
    globalThis.__mockNetworkConnected = true;
    globalThis.__mockSearchParams = { year: "2026" };
    markRewindOpen(false);
  });
  afterEach(() => {
    globalThis.__mockSearchParams = undefined;
  });

  it("steps through the year's slides and closes after the last", async () => {
    const { getByTestId } = renderWithProviders(<RewindScreen today={CHRISTMAS} />, client(2026, []));
    await waitFor(() => expect(getByTestId("rewind-slide-intro")).toBeTruthy());

    const stage = () => getByTestId("rewind-stage");
    fireEvent.press(stage(), RIGHT);
    expect(getByTestId("rewind-slide-count")).toBeTruthy();
    fireEvent.press(stage(), LEFT);
    expect(getByTestId("rewind-slide-intro")).toBeTruthy();
    for (const slide of ["count", "people", "places", "months", "end"]) {
      fireEvent.press(stage(), RIGHT);
      expect(getByTestId(`rewind-slide-${slide}`)).toBeTruthy();
    }
    fireEvent.press(stage(), RIGHT);
    expect(mockRouter().back).toHaveBeenCalled();
  });

  it("remembers that this year's Rewind was seen", async () => {
    const patches: unknown[] = [];
    const { getByTestId } = renderWithProviders(<RewindScreen today={CHRISTMAS} />, client(2025, patches));
    await waitFor(() => expect(getByTestId("rewind-slide-intro")).toBeTruthy());
    await waitFor(() => expect(patches).toEqual([{ rewind_seen_year: 2026 }]));
  });

  it("does not send it again for a year already seen", async () => {
    const patches: unknown[] = [];
    const { getByTestId } = renderWithProviders(<RewindScreen today={CHRISTMAS} />, client(2026, patches));
    await waitFor(() => expect(getByTestId("rewind-slide-intro")).toBeTruthy());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(patches).toEqual([]);
  });

  it("does not mark a year seen outside its season", async () => {
    const patches: unknown[] = [];
    const { getByTestId } = renderWithProviders(<RewindScreen today={SUMMER} />, client(2025, patches));
    await waitFor(() => expect(getByTestId("rewind-slide-intro")).toBeTruthy());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(patches).toEqual([]);
  });

  it("ends with the cloud saving and a star on GitHub, dark on the white slide", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    const { getByTestId, getByText } = renderWithProviders(<RewindScreen today={CHRISTMAS} />, client(2026, []));
    await waitFor(() => expect(getByTestId("rewind-slide-intro")).toBeTruthy());
    expect(getByTestId("story-fill-0")).toHaveStyle({ backgroundColor: "#ffffff" });
    for (let i = 0; i < 5; i += 1) fireEvent.press(getByTestId("rewind-stage"), RIGHT);
    expect(getByTestId("rewind-slide-end")).toBeTruthy();
    expect(getByTestId("story-fill-0")).toHaveStyle({ backgroundColor: "#212529" });
    await waitFor(() => expect(getByTestId("rewind-saving")).toBeTruthy());
    expect(getByText("$11.88")).toBeTruthy();
    fireEvent.press(getByTestId("rewind-star"));
    expect(openURL).toHaveBeenCalledWith("https://github.com/LibrePhotos/librephotos");
    expect(mockRouter().back).not.toHaveBeenCalled();
  });

  it("opened outside the season, looks back to the latest year with enough photos", async () => {
    globalThis.__mockSearchParams = {};
    const asked: string[] = [];
    const lookBack = makeMockClient(async (url) => {
      if (url.includes("/rewind/")) {
        asked.push(url);
        const empty = !url.includes("year=2021");
        return jsonResponse(empty ? { ...rewindJson(), photo_count: 0, video_count: 0 } : rewindJson());
      }
      if (url.includes("/user/1/")) return jsonResponse({ ...SELF_USER, id: 1, rewind_seen_year: 2026 });
      if (url.includes("/stats/")) return jsonResponse({ ...COUNT_STATS, library_bytes: 0 });
      return jsonResponse({}, 404);
    });
    const { getByTestId } = renderWithProviders(<RewindScreen today={new Date(2026, 11, 11)} />, lookBack);
    await waitFor(() => expect(getByTestId("rewind-slide-intro")).toBeTruthy());
    expect(asked.some((url) => url.includes("year=2026"))).toBe(true);
    expect(asked.some((url) => url.includes("year=2021"))).toBe(true);
  });

  it("offers Retry and Close when the year cannot be loaded", async () => {
    let calls = 0;
    const failing = makeMockClient(async (url) => {
      if (url.includes("/rewind/")) {
        calls += 1;
        return jsonResponse({}, 500);
      }
      if (url.includes("/user/1/")) return jsonResponse({ ...SELF_USER, id: 1, rewind_seen_year: 2026 });
      return jsonResponse({}, 404);
    });
    const { getByTestId, getByText } = renderWithProviders(<RewindScreen today={CHRISTMAS} />, failing);
    await waitFor(() => expect(getByTestId("rewind-retry")).toBeTruthy());
    expect(getByText("Something went wrong")).toBeTruthy();
    fireEvent.press(getByTestId("rewind-retry"));
    await waitFor(() => expect(calls).toBe(2));
    fireEvent.press(getByTestId("rewind-empty-close"));
    expect(mockRouter().back).toHaveBeenCalled();
  });

  it("can be closed while the year is still loading", async () => {
    const pending = makeMockClient(async (url) => {
      if (url.includes("/rewind/")) return new Promise<Response>(() => undefined);
      if (url.includes("/user/1/")) return jsonResponse({ ...SELF_USER, id: 1, rewind_seen_year: 2026 });
      return jsonResponse({}, 404);
    });
    const { getByTestId } = renderWithProviders(<RewindScreen today={CHRISTMAS} />, pending);
    await waitFor(() => expect(getByTestId("rewind-loading")).toBeTruthy());
    fireEvent.press(getByTestId("rewind-loading-close"));
    expect(mockRouter().back).toHaveBeenCalled();
  });

  it("counts as open while it is shown", async () => {
    const view = renderWithProviders(<RewindScreen today={CHRISTMAS} />, client(2026, []));
    await waitFor(() => expect(view.getByTestId("rewind-slide-intro")).toBeTruthy());
    expect(rewindIsOpen()).toBe(true);
    view.unmount();
    expect(rewindIsOpen()).toBe(false);
  });
});
