import { fireEvent, waitFor } from "@testing-library/react-native";
import { RewindEntry } from "./RewindEntry";
import { RewindAutoOpen } from "./RewindAutoOpen";
import { jsonResponse, makeMockClient, mockRouter, renderWithProviders } from "@/test/test-utils";
import { rewindJson } from "@/test/memories";
import { useAuthStore } from "@/stores/auth";
import { markRewindOpen } from "./rewindOpen";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";
import SITE_SETTINGS from "../../../../../packages/api-client/src/__tests__/fixtures/siteSettings.json";

const CHRISTMAS = new Date(2026, 11, 24);
const SUMMER = new Date(2026, 6, 1);

function client({ seen = 2025, enabled = true, photos = 120 } = {}) {
  return makeMockClient(async (url) => {
    if (url.includes("/rewind/")) return jsonResponse(rewindJson({ photo_count: photos, video_count: 0 }));
    if (url.includes("/user/1/")) return jsonResponse({ ...SELF_USER, id: 1, rewind_seen_year: seen });
    if (url.includes("/sitesettings")) return jsonResponse({ ...SITE_SETTINGS, rewind_enabled: enabled });
    return jsonResponse({}, 404);
  });
}

afterEach(() => {
  globalThis.__mockPathname = undefined;
});

describe("RewindEntry", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ userId: 1 });
    globalThis.__mockNetworkConnected = true;
    globalThis.__mockPathname = "/photos";
    markRewindOpen(false);
  });

  it("opens this season's Rewind from the account screen", async () => {
    const { getByTestId, getByText } = renderWithProviders(<RewindEntry today={CHRISTMAS} />, client());
    await waitFor(() => expect(getByText("Your 2026 Rewind")).toBeTruthy());
    fireEvent.press(getByTestId("account-rewind-link"));
    expect(mockRouter().push).toHaveBeenCalledWith({ pathname: "/rewind", params: { year: "2026" } });
  });

  it("is not offered for a year with too few photos", async () => {
    const { queryByTestId } = renderWithProviders(<RewindEntry today={CHRISTMAS} />, client({ photos: 3 }));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(queryByTestId("account-rewind-link")).toBeNull();
  });

  it("is not there outside the season", () => {
    const { queryByTestId } = renderWithProviders(<RewindEntry today={SUMMER} />, client());
    expect(queryByTestId("account-rewind-link")).toBeNull();
  });
});

describe("RewindAutoOpen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ userId: 1 });
    globalThis.__mockNetworkConnected = true;
    globalThis.__mockPathname = "/photos";
    markRewindOpen(false);
  });

  it("opens an unseen Rewind once in the season", async () => {
    renderWithProviders(<RewindAutoOpen today={CHRISTMAS} />, client());
    await waitFor(() => expect(mockRouter().push).toHaveBeenCalledWith({ pathname: "/rewind", params: { year: "2026" } }), {
      timeout: 5000,
    });
    expect(mockRouter().push).toHaveBeenCalledTimes(1);
  });

  it("stays shut for a Rewind already seen, a thin year, or when the server turned it off", async () => {
    renderWithProviders(<RewindAutoOpen today={CHRISTMAS} />, client({ seen: 2026 }));
    renderWithProviders(<RewindAutoOpen today={CHRISTMAS} />, client({ photos: 3 }));
    renderWithProviders(<RewindAutoOpen today={CHRISTMAS} />, client({ enabled: false }));
    renderWithProviders(<RewindAutoOpen today={SUMMER} />, client());
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(mockRouter().push).not.toHaveBeenCalled();
  });

  it("waits while something is on top of the Photos tab", async () => {
    globalThis.__mockPathname = "/photo/abc";
    renderWithProviders(<RewindAutoOpen today={CHRISTMAS} />, client());
    renderWithProviders(<RewindAutoOpen today={CHRISTMAS} enabled={false} />, client());
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(mockRouter().push).not.toHaveBeenCalled();
  });

  it("does not open a second Rewind over one opened from the account screen", async () => {
    const entry = renderWithProviders(<RewindEntry today={CHRISTMAS} />, client());
    await waitFor(() => expect(entry.getByTestId("account-rewind-link")).toBeTruthy());
    fireEvent.press(entry.getByTestId("account-rewind-link"));
    renderWithProviders(<RewindAutoOpen today={CHRISTMAS} />, client());
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(mockRouter().push).toHaveBeenCalledTimes(1);
  });
});
