import { fireEvent } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { ExploreScreen } from "@/features/albums/ExploreScreen";
import { mockRouter, renderWithDb } from "@/test/test-utils";

const router = mockRouter();

describe("Organizing in Collections", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    globalThis.__mockNetworkConnected = true;
    router.push.mockClear();
  });
  afterEach(() => t.close());

  it("opens Duplicates and Stacks", async () => {
    const screen = await renderWithDb(<ExploreScreen />, t.db);
    expect(screen.getByTestId("collections-organize-duplicates")).toHaveTextContent("Duplicates");
    fireEvent.press(screen.getByTestId("collections-organize-duplicates"));
    expect(router.push).toHaveBeenLastCalledWith("/albums/duplicates");
    fireEvent.press(screen.getByTestId("collections-organize-stacks"));
    expect(router.push).toHaveBeenLastCalledWith("/albums/stacks");
  });
});
