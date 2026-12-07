import { fireEvent, waitFor } from "@testing-library/react-native";
import { MemoryStoryScreen } from "./MemoryStoryScreen";
import { jsonResponse, makeMockClient, mockRouter, renderWithProviders } from "@/test/test-utils";
import { memoriesJson, memoryJson, pigPhoto } from "@/test/memories";
import { useAuthStore } from "@/stores/auth";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";

const MEMORIES = memoriesJson([
  memoryJson({ id: "years_ago-2024", items: [pigPhoto("a1"), pigPhoto("a2", "video")] }),
  memoryJson({
    id: "years_ago-2020",
    years_ago: 6,
    year: 2020,
    date: "2020-08-24",
    location: "",
    items: [pigPhoto("b1")],
  }),
]);

function client(interval = 60) {
  return makeMockClient(async (url) => {
    if (url.includes("/memories")) return jsonResponse(MEMORIES);
    if (url.includes("/user/1/")) return jsonResponse({ ...SELF_USER, id: 1, slideshow_interval: interval });
    return jsonResponse({}, 404);
  });
}

const RIGHT = { nativeEvent: { locationX: 700 } };
const LEFT = { nativeEvent: { locationX: 10 } };

describe("MemoryStoryScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ userId: 1 });
    globalThis.__mockNetworkConnected = true;
  });
  afterEach(() => {
    globalThis.__mockSearchParams = undefined;
  });

  it("plays one memory: tap right goes on, tap left goes back, a video plays", async () => {
    globalThis.__mockSearchParams = { id: "years_ago-2024" };
    const { getByTestId, queryAllByTestId } = renderWithProviders(<MemoryStoryScreen />, client());

    await waitFor(() => expect(getByTestId("memory-story-photo-a1")).toBeTruthy());
    expect(getByTestId("memory-story-title").props.children).toBe("2 years ago");
    expect(queryAllByTestId(/^story-segment-/)).toHaveLength(2);

    fireEvent.press(getByTestId("memory-story-stage"), RIGHT);
    expect(getByTestId("memory-story-video-a2")).toBeTruthy();

    fireEvent.press(getByTestId("memory-story-stage"), LEFT);
    expect(getByTestId("memory-story-photo-a1")).toBeTruthy();
  });

  it("plays every memory in a row from Play all and closes after the last", async () => {
    globalThis.__mockSearchParams = { id: "all" };
    const { getByTestId } = renderWithProviders(<MemoryStoryScreen />, client());

    await waitFor(() => expect(getByTestId("memory-story-photo-a1")).toBeTruthy());
    fireEvent.press(getByTestId("memory-story-stage"), RIGHT);
    fireEvent.press(getByTestId("memory-story-stage"), RIGHT);
    expect(getByTestId("memory-story-photo-b1")).toBeTruthy();
    expect(getByTestId("memory-story-title").props.children).toBe("6 years ago");

    fireEvent.press(getByTestId("memory-story-stage"), RIGHT);
    await waitFor(() => expect(mockRouter().back).toHaveBeenCalled());
  });

  it("moves on by itself after the slideshow interval, and not while held", async () => {
    globalThis.__mockSearchParams = { id: "years_ago-2020" };
    const { getByTestId } = renderWithProviders(<MemoryStoryScreen />, client(1));
    await waitFor(() => expect(getByTestId("memory-story-photo-b1")).toBeTruthy());

    fireEvent(getByTestId("memory-story-stage"), "pressIn");
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(mockRouter().back).not.toHaveBeenCalled();

    fireEvent(getByTestId("memory-story-stage"), "pressOut");
    await waitFor(() => expect(mockRouter().back).toHaveBeenCalled(), { timeout: 3000 });
  });

  it("closes from the close button", async () => {
    globalThis.__mockSearchParams = { id: "years_ago-2024" };
    const { getByTestId } = renderWithProviders(<MemoryStoryScreen />, client());
    await waitFor(() => expect(getByTestId("memory-story-close")).toBeTruthy());
    fireEvent.press(getByTestId("memory-story-close"));
    expect(mockRouter().back).toHaveBeenCalled();
  });

  it("says so when the memory is gone", async () => {
    globalThis.__mockSearchParams = { id: "years_ago-1999" };
    const { getByTestId, getByText } = renderWithProviders(<MemoryStoryScreen />, client());
    await waitFor(() => expect(getByText("This memory is no longer there. Memories change every day.")).toBeTruthy());
    fireEvent.press(getByTestId("memory-story-empty-close"));
    expect(mockRouter().back).toHaveBeenCalled();
  });
});
