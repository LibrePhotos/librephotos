import { fireEvent, waitFor } from "@testing-library/react-native";
import { MemoriesScreen } from "./MemoriesScreen";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb } from "@/test/test-utils";
import { memoriesJson, memoryJson, pigPhoto } from "@/test/memories";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";

function onThisDayYearsAgo(yearsAgo: number): number {
  const now = new Date();
  return new Date(now.getFullYear() - yearsAgo, now.getMonth(), now.getDate(), 12).getTime();
}

describe("MemoriesScreen", () => {
  let t: TestDb;
  beforeEach(() => {
    jest.clearAllMocks();
    t = createTestDb();
    globalThis.__mockNetworkConnected = true;
  });
  afterEach(() => {
    t.close();
    globalThis.__mockNetworkConnected = true;
  });

  it("lists the server's memories and plays them all", async () => {
    const body = memoriesJson([memoryJson({ id: "years_ago-2024", items: [pigPhoto("a1")] })]);
    const client = makeMockClient(async (url) => (url.includes("/memories") ? jsonResponse(body) : jsonResponse({}, 404)));
    const { getByTestId } = await renderWithDb(<MemoriesScreen />, t.db, client);

    await waitFor(() => expect(getByTestId("memory-card-years_ago-2024")).toBeTruthy());
    fireEvent.press(getByTestId("memories-play-all"));
    expect(mockRouter().push).toHaveBeenCalledWith({ pathname: "/memory/[id]", params: { id: "all" } });
  });

  it("explains an empty day", async () => {
    const client = makeMockClient(async () => jsonResponse(memoriesJson([])));
    const { getByTestId, getByText } = await renderWithDb(<MemoriesScreen />, t.db, client);
    await waitFor(() => expect(getByTestId("memories-empty")).toBeTruthy());
    expect(getByText("No memories yet")).toBeTruthy();
  });

  it("shows this day from the phone when the server has no memories endpoint", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "m1", imageHash: "mem-hash", timestamp: onThisDayYearsAgo(3) })]);
    const client = makeMockClient(async () => jsonResponse({}, 404));
    const { getByTestId } = await renderWithDb(<MemoriesScreen />, t.db, client);
    await waitFor(() => expect(getByTestId("memories-grid")).toBeTruthy());
  });

  it("shows this day from the phone while offline", async () => {
    globalThis.__mockNetworkConnected = false;
    await seedRemotePhotos(t.db, [remotePhoto({ id: "m1", imageHash: "mem-hash", timestamp: onThisDayYearsAgo(3) })]);
    const client = makeMockClient(async () => jsonResponse(memoriesJson([])));
    const { getByTestId } = await renderWithDb(<MemoriesScreen />, t.db, client);
    await waitFor(() => expect(getByTestId("memories-grid")).toBeTruthy());
  });
});
