import { Pressable, Text } from "react-native";
import { fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient, PhotoStackDetail } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithDb } from "@/test/test-utils";
import { useStackSelectionActions } from "./useStackSelectionActions";

const mockStacks: Record<string, PhotoStackDetail[]> = {};
jest.mock("@/features/viewer/usePhotoDetail", () => ({
  fetchIntoCache: async (_client: unknown, _db: unknown, hash: string) => ({ image_hash: hash, stacks: mockStacks[hash] ?? [] }),
}));

type Sent = { call: string; body: unknown };

const manual = (id: string): PhotoStackDetail => ({
  id,
  type: "manual",
  type_display: "Manual",
  photo_count: 2,
  is_primary: false,
  photos: [],
});

function server(sent: Sent[]): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api\//, "/api/");
    if (method !== "GET") sent.push({ call: `${method} ${path}`, body: JSON.parse(String(init?.body ?? "null")) });
    if (path === "/api/stacks/manual/") return jsonResponse({ status: "created", stack_id: "s9", photo_count: 2 }, 201);
    if (path === "/api/stacks/merge/") return jsonResponse({ status: "merged", stack_id: "s1", photo_count: 4, merged_count: 1 });
    if (path.endsWith("/remove/")) return jsonResponse({ status: "updated", removed_count: 1, total_count: 2 });
    return jsonResponse({}, 404);
  });
}

function Harness({ hashes, done }: { hashes: string[]; done: () => void }) {
  const actions = useStackSelectionActions();
  return (
    <>
      {actions.map((action) => (
        <Pressable key={action.key} testID={action.key} onPress={() => action.run({ photoIds: [], imageHashes: hashes }, done)}>
          <Text>{action.label}</Text>
        </Pressable>
      ))}
    </>
  );
}

describe("useStackSelectionActions", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    useToastStore.setState({ toasts: [] });
    for (const key of Object.keys(mockStacks)) delete mockStacks[key];
  });
  afterEach(() => t.close());

  const toasts = () => useToastStore.getState().toasts.map((toast) => toast.message);

  it("creates a stack of the selection, and asks for two photos first", async () => {
    const sent: Sent[] = [];
    const done = jest.fn();
    const one = await renderWithDb(<Harness hashes={["a"]} done={done} />, t.db, server(sent));
    expect(one.getByTestId("stack-create")).toHaveTextContent("Create stack");
    fireEvent.press(one.getByTestId("stack-create"));
    expect(toasts()).toContain("Pick at least two photos to stack.");
    one.unmount();

    const two = await renderWithDb(<Harness hashes={["a", "b"]} done={done} />, t.db, server(sent));
    fireEvent.press(two.getByTestId("stack-create"));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(sent).toEqual([{ call: "POST /api/stacks/manual/", body: { photo_hashes: ["a", "b"] } }]);
    expect(toasts()).toContain("Stacked 2 photos");
  });

  it("merges the manual stacks of the selection", async () => {
    mockStacks.a = [manual("s1")];
    mockStacks.b = [manual("s2")];
    const sent: Sent[] = [];
    const done = jest.fn();
    const screen = await renderWithDb(<Harness hashes={["a", "b"]} done={done} />, t.db, server(sent));
    fireEvent.press(screen.getByTestId("stack-merge"));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(sent).toEqual([{ call: "POST /api/stacks/merge/", body: { photo_hashes: ["a", "b"] } }]);
    expect(toasts()).toContain("Merged into one stack of 4 photos");
  });

  it("does not merge photos that share one stack or none", async () => {
    mockStacks.a = [manual("s1")];
    mockStacks.b = [manual("s1")];
    const sent: Sent[] = [];
    const done = jest.fn();
    const screen = await renderWithDb(<Harness hashes={["a", "b", "c"]} done={done} />, t.db, server(sent));
    fireEvent.press(screen.getByTestId("stack-merge"));
    await waitFor(() => expect(toasts()).toContain("These photos are already in one stack."));
    screen.unmount();

    const none = await renderWithDb(<Harness hashes={["c"]} done={done} />, t.db, server(sent));
    fireEvent.press(none.getByTestId("stack-break"));
    await waitFor(() => expect(toasts()).toContain("None of these photos is in a stack you made."));
    expect(sent).toEqual([]);
    expect(done).not.toHaveBeenCalled();
  });

  it("breaks the selection out of its manual stacks", async () => {
    mockStacks.a = [manual("s1")];
    mockStacks.b = [manual("s2")];
    const sent: Sent[] = [];
    const done = jest.fn();
    const screen = await renderWithDb(<Harness hashes={["a", "b"]} done={done} />, t.db, server(sent));
    fireEvent.press(screen.getByTestId("stack-break"));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(sent).toEqual([
      { call: "POST /api/stacks/s1/remove/", body: { photo_hashes: ["a"] } },
      { call: "POST /api/stacks/s2/remove/", body: { photo_hashes: ["b"] } },
    ]);
    expect(toasts()).toContain("Took 2 photos out of their stacks");
  });
});
