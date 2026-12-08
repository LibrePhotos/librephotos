import { fireEvent, waitFor } from "@testing-library/react-native";
import { MemoriesCard } from "./MemoriesCard";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb, settleDb } from "@/test/test-utils";
import { memoriesJson, memoryJson, pigPhoto } from "@/test/memories";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";

/** Noon-local timestamp on today's month-day, `yearsAgo` years back. */
function onThisDayYearsAgo(yearsAgo: number): number {
  const now = new Date();
  return new Date(now.getFullYear() - yearsAgo, now.getMonth(), now.getDate(), 12).getTime();
}

describe("MemoriesCard", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("renders nothing when there are no memories", async () => {
    const { queryByTestId } = await renderWithDb(<MemoriesCard />, t.db);
    expect(queryByTestId("memories-card")).toBeNull();
  });

  it("renders a memory thumbnail and navigates on tap", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "m1", imageHash: "mem-hash", timestamp: onThisDayYearsAgo(2) })]);
    const { getByTestId } = await renderWithDb(<MemoriesCard />, t.db);

    await waitFor(() => expect(getByTestId("memories-card")).toBeTruthy());
    fireEvent.press(getByTestId("memory-mem-hash"));
    await settleDb();
    // jest.setup.js installs the router mock on globalThis.
    const router = mockRouter();
    // Seeded: the viewer paints this photo without asking the mirror first.
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/photo/[id]",
      params: { id: "mem-hash", sh: "mem-hash" },
    });
  });

  it("shows the server's memories as story cards and plays one on tap", async () => {
    globalThis.__mockNetworkConnected = true;
    const body = memoriesJson([
      memoryJson({ id: "years_ago-2024", items: [pigPhoto("a1")] }),
      memoryJson({ id: "month_years_ago-2019", type: "month_years_ago", years_ago: 7, year: 2019, date: "2019-08-01", location: "", items: [pigPhoto("b1")] }),
    ]);
    const client = makeMockClient(async (url) => (url.includes("/memories") ? jsonResponse(body) : jsonResponse({}, 404)));
    await seedRemotePhotos(t.db, [remotePhoto({ id: "m1", imageHash: "mem-hash", timestamp: onThisDayYearsAgo(2) })]);
    const { getByTestId, getByText, queryByTestId } = await renderWithDb(<MemoriesCard />, t.db, client);

    await waitFor(() => expect(getByTestId("memory-card-years_ago-2024")).toBeTruthy());
    expect(getByText("2 years ago")).toBeTruthy();
    expect(getByText("August 2019")).toBeTruthy();
    expect(queryByTestId("memory-mem-hash")).toBeNull();
    fireEvent.press(getByTestId("memory-card-month_years_ago-2019"));
    expect(mockRouter().push).toHaveBeenCalledWith({ pathname: "/memory/[id]", params: { id: "month_years_ago-2019" } });
  });

  it("falls back to this day on the phone while offline", async () => {
    globalThis.__mockNetworkConnected = false;
    const client = makeMockClient(async () => jsonResponse(memoriesJson([])));
    await seedRemotePhotos(t.db, [remotePhoto({ id: "m1", imageHash: "mem-hash", timestamp: onThisDayYearsAgo(2) })]);
    const { getByTestId } = await renderWithDb(<MemoriesCard />, t.db, client);
    await waitFor(() => expect(getByTestId("memory-mem-hash")).toBeTruthy());
    globalThis.__mockNetworkConnected = true;
  });
});
