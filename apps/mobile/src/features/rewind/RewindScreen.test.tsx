import { fireEvent, waitFor } from "@testing-library/react-native";
import { RewindScreen } from "./RewindScreen";
import { jsonResponse, makeMockClient, mockRouter, renderWithProviders } from "@/test/test-utils";
import { rewindJson } from "@/test/memories";
import { useAuthStore } from "@/stores/auth";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";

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
    return jsonResponse({}, 404);
  });
}

describe("RewindScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ userId: 1 });
    globalThis.__mockNetworkConnected = true;
    globalThis.__mockSearchParams = { year: "2026" };
  });
  afterEach(() => {
    globalThis.__mockSearchParams = undefined;
  });

  it("steps through the year's slides and closes after the last", async () => {
    const { getByTestId } = renderWithProviders(<RewindScreen />, client(2026, []));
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
    const { getByTestId } = renderWithProviders(<RewindScreen />, client(2025, patches));
    await waitFor(() => expect(getByTestId("rewind-slide-intro")).toBeTruthy());
    await waitFor(() => expect(patches).toEqual([{ rewind_seen_year: 2026 }]));
  });

  it("does not send it again for a year already seen", async () => {
    const patches: unknown[] = [];
    const { getByTestId } = renderWithProviders(<RewindScreen />, client(2026, patches));
    await waitFor(() => expect(getByTestId("rewind-slide-intro")).toBeTruthy());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(patches).toEqual([]);
  });
});
