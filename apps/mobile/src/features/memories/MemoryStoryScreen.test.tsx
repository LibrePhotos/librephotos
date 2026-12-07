import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { useVideoPlayer } from "expo-video";
import { FetchMemoriesResponse } from "@librephotos/api-client";
import { MemoryStory, MemoryStoryScreen } from "./MemoryStoryScreen";
import { storyItems } from "./useServerMemories";
import { jsonResponse, makeMockClient, mockRouter, renderWithProviders } from "@/test/test-utils";
import { memoriesJson, memoryJson, pigPhoto } from "@/test/memories";
import { defined } from "@/test/defined";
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

  it("keeps the items it opened with when the memories change underneath", async () => {
    const opened = storyItems(FetchMemoriesResponse.parse(MEMORIES).results, "years_ago-2024");
    const other = storyItems(FetchMemoriesResponse.parse(MEMORIES).results, "years_ago-2020");
    const onClose = jest.fn();
    const view = renderWithProviders(<MemoryStory items={opened} photoMs={60_000} onClose={onClose} />, client());
    await waitFor(() => expect(view.getByTestId("memory-story-photo-a1")).toBeTruthy());
    view.rerender(<MemoryStory items={other} photoMs={60_000} onClose={onClose} />);
    expect(view.getByTestId("memory-story-photo-a1")).toBeTruthy();
    expect(view.queryAllByTestId(/^story-segment-/)).toHaveLength(2);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes instead of showing nothing when there is no item to show", async () => {
    const onClose = jest.fn();
    renderWithProviders(<MemoryStory items={[]} photoMs={60_000} onClose={onClose} />, client());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

type VideoPlayerMock = ReturnType<typeof useVideoPlayer>;

function isPlayer(value: unknown): value is VideoPlayerMock {
  return typeof value === "object" && value !== null && "addListener" in value && "pause" in value;
}

function playersMade(): VideoPlayerMock[] {
  const players: VideoPlayerMock[] = [];
  for (const result of jest.mocked(useVideoPlayer).mock.results) {
    const value: unknown = result.value;
    if (isPlayer(value) && !players.includes(value)) players.push(value);
  }
  return players;
}

function nthPlayer(index: number): VideoPlayerMock {
  const players = playersMade();
  return defined(index < 0 ? players.at(index) : players[index], "a video player");
}

function fire(player: VideoPlayerMock, event: string, payload: object = {}) {
  for (const [name, listener] of [...jest.mocked(player.addListener).mock.calls]) {
    if (name === event) act(() => void Reflect.apply(listener, undefined, [payload]));
  }
}

describe("MemoryStory videos", () => {
  const VIDEOS = memoriesJson([
    memoryJson({ id: "years_ago-2024", items: [pigPhoto("v1", "video"), pigPhoto("p1"), pigPhoto("p2")] }),
  ]);
  const items = () => storyItems(FetchMemoriesResponse.parse(VIDEOS).results, "all");

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ userId: 1 });
  });

  it("follows the video's position and moves on when it ends", async () => {
    const view = renderWithProviders(<MemoryStory items={items()} photoMs={60_000} onClose={jest.fn()} />, client());
    await waitFor(() => expect(view.getByTestId("memory-story-video-v1")).toBeTruthy());
    const player = nthPlayer(0);
    fire(player, "sourceLoad", { duration: 4 });
    fire(player, "timeUpdate", { currentTime: 2 });
    expect(view.getByTestId("story-fill-0")).toHaveStyle({ width: "50%" });
    fire(player, "playToEnd");
    expect(view.getByTestId("memory-story-photo-p1")).toBeTruthy();
  });

  it("does not skip an item for the late end of a video no longer shown", async () => {
    const view = renderWithProviders(<MemoryStory items={items()} photoMs={60_000} onClose={jest.fn()} />, client());
    await waitFor(() => expect(view.getByTestId("memory-story-video-v1")).toBeTruthy());
    const first = nthPlayer(0);
    fireEvent.press(view.getByTestId("memory-story-stage"), RIGHT);
    expect(view.getByTestId("memory-story-photo-p1")).toBeTruthy();
    fire(first, "playToEnd");
    expect(view.getByTestId("memory-story-photo-p1")).toBeTruthy();
  });

  it("starts the first video over when going back on it", async () => {
    const view = renderWithProviders(<MemoryStory items={items()} photoMs={60_000} onClose={jest.fn()} />, client());
    await waitFor(() => expect(view.getByTestId("memory-story-video-v1")).toBeTruthy());
    const players = () => playersMade().length;
    expect(players()).toBe(1);
    fireEvent.press(view.getByTestId("memory-story-stage"), LEFT);
    expect(view.getByTestId("memory-story-video-v1")).toBeTruthy();
    expect(players()).toBe(2);
  });

  it("pauses the video while the app is in the background", async () => {
    const handlers: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      handlers.push(handler);
      return { remove: jest.fn() };
    });
    const view = renderWithProviders(<MemoryStory items={items()} photoMs={60_000} onClose={jest.fn()} />, client());
    await waitFor(() => expect(view.getByTestId("memory-story-video-v1")).toBeTruthy());
    const player = nthPlayer(-1);
    act(() => {
      for (const handler of handlers) handler("background");
    });
    expect(player.pause).toHaveBeenCalled();
    jest.mocked(player.play).mockClear();
    act(() => {
      for (const handler of handlers) handler("active");
    });
    expect(player.play).toHaveBeenCalled();
  });
});
