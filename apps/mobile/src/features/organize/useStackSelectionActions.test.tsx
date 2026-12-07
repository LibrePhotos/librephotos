import { Pressable, Text } from "react-native";
import { fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { putPhotoDetail } from "@librephotos/local-db";
import type { ApiClient, PhotoStackDetail } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithDb } from "@/test/test-utils";
import { useStackSelectionActions } from "./useStackSelectionActions";

const mockStacks: Record<string, PhotoStackDetail[]> = {};
const mockFetched: string[] = [];
jest.mock("@/features/viewer/usePhotoDetail", () => ({
  fetchIntoCache: async (_client: unknown, _db: unknown, hash: string) => {
    mockFetched.push(hash);
    return { image_hash: hash, stacks: mockStacks[hash] ?? [] };
  },
}));

type Sent = { call: string; body: unknown };

const manual = (id: string, members: string[] = []): PhotoStackDetail => ({
  id,
  type: "manual",
  type_display: "Manual",
  photo_count: members.length,
  is_primary: false,
  photos: members.map((hash) => ({ id: `id-${hash}`, image_hash: hash, is_primary: false, thumbnail_url: null, size: 1, width: 1, height: 1 })),
});

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

function server(sent: Sent[], merge: "merged" | "no_merge_needed" | "refused" = "merged"): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api\//, "/api/");
    if (method !== "GET") sent.push({ call: `${method} ${path}`, body: JSON.parse(String(init?.body ?? "null")) });
    if (path === "/api/stacks/manual/") return jsonResponse({ status: "created", stack_id: "s9", photo_count: 2 }, 201);
    if (path === "/api/stacks/merge/") {
      if (merge === "refused") {
        return jsonResponse({ errors: [{ field: "detail", message: "No manual stacks found containing selected photos", code: "invalid" }] }, 400);
      }
      return jsonResponse({ status: merge, stack_id: "s1", photo_count: 4, merged_count: 1 });
    }
    if (path.endsWith("/remove/")) return jsonResponse({ status: "updated", removed_count: 1, total_count: 2 });
    if (/^\/api\/stacks\/s\d\/$/.test(path)) {
      return jsonResponse({
        id: "s1",
        stack_type: "manual",
        stack_type_display: "Manual",
        photo_count: 1,
        sequence_start: null,
        sequence_end: null,
        created_at: "2024-05-01T10:00:00Z",
        updated_at: "2024-05-01T10:00:00Z",
        primary_photo_hash: "z",
        photos: [
          {
            id: "id-z",
            image_hash: "z",
            thumbnail_url: null,
            thumbnail_big_url: null,
            width: 1,
            height: 1,
            size: 1,
            exif_timestamp: null,
            camera: null,
            file_path: null,
            file_type: null,
            is_primary: true,
          },
        ],
      });
    }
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
  beforeEach(async () => {
    t = createTestDb();
    useToastStore.setState({ toasts: [] });
    useAuthStore.setState({ userId: 1 });
    for (const key of Object.keys(mockStacks)) delete mockStacks[key];
    mockFetched.length = 0;
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: ID(1), imageHash: "a" }),
      remotePhoto({ id: ID(2), imageHash: "b" }),
      remotePhoto({ id: ID(3), imageHash: "c" }),
      remotePhoto({ id: ID(4), imageHash: "z" }),
      remotePhoto({ id: ID(5), imageHash: "theirs", ownerId: 2 }),
    ]);
    await putPhotoDetail(t.db, ID(4), JSON.stringify({ image_hash: "z" }), Date.now());
  });
  afterEach(() => t.close());

  const toasts = () => useToastStore.getState().toasts.map((toast) => toast.message);

  it("keeps the selection when fewer than two photos are picked", async () => {
    const done = jest.fn();
    const one = await renderWithDb(<Harness hashes={["a"]} done={done} />, t.db, server([]));
    expect(one.getByTestId("stack-create")).toHaveTextContent("Create stack");
    fireEvent.press(one.getByTestId("stack-create"));
    expect(toasts()).toContain("Pick at least two photos to stack.");
    expect(done).not.toHaveBeenCalled();
  });

  it("creates a stack of my server photos and leaves out phone-only and other people's photos", async () => {
    const sent: Sent[] = [];
    const lonely = jest.fn();
    const one = await renderWithDb(<Harness hashes={["a", "local"]} done={lonely} />, t.db, server(sent));
    fireEvent.press(one.getByTestId("stack-create"));
    expect(lonely).toHaveBeenCalled();
    await waitFor(() => expect(toasts()).toContain("Pick at least two photos to stack."));
    expect(toasts()).toContain("Left out 1 photo that is only on this phone or is not yours");
    expect(sent).toEqual([]);
    one.unmount();

    const done = jest.fn();
    const two = await renderWithDb(<Harness hashes={["a", "local", "theirs", "b"]} done={done} />, t.db, server(sent));
    fireEvent.press(two.getByTestId("stack-create"));
    expect(done).toHaveBeenCalled();
    await waitFor(() => expect(toasts()).toContain("Stacked 2 photos"));
    expect(sent).toEqual([{ call: "POST /api/stacks/manual/", body: { photo_hashes: ["a", "b"] } }]);
    expect(toasts()).toContain("Left out 2 photos that are only on this phone or are not yours");
  });

  it("merges through the server, which finds the stacks, and refreshes every photo of the merged stack", async () => {
    const sent: Sent[] = [];
    const done = jest.fn();
    const screen = await renderWithDb(<Harness hashes={["a", "b"]} done={done} />, t.db, server(sent));
    fireEvent.press(screen.getByTestId("stack-merge"));
    expect(done).toHaveBeenCalled();
    await waitFor(() => expect(toasts()).toContain("Merged into one stack of 4 photos"));
    expect(sent).toEqual([{ call: "POST /api/stacks/merge/", body: { photo_hashes: ["a", "b"] } }]);
    await waitFor(() => expect(mockFetched).toContain("z"));
  });

  it("says when the photos already share one stack, or none", async () => {
    const done = jest.fn();
    const same = await renderWithDb(<Harness hashes={["a", "b"]} done={done} />, t.db, server([], "no_merge_needed"));
    fireEvent.press(same.getByTestId("stack-merge"));
    await waitFor(() => expect(toasts()).toContain("These photos are already in one stack."));
    same.unmount();

    const none = await renderWithDb(<Harness hashes={["c"]} done={done} />, t.db, server([], "refused"));
    fireEvent.press(none.getByTestId("stack-merge"));
    await waitFor(() => expect(toasts()).toContain("No manual stacks found containing selected photos"));
    fireEvent.press(none.getByTestId("stack-break"));
    await waitFor(() => expect(toasts()).toContain("None of these photos is in a stack you made."));
  });

  it("keeps the selection when too many photos are picked to break apart", async () => {
    const done = jest.fn();
    const many = Array.from({ length: 101 }, (_, index) => `h${index}`);
    const screen = await renderWithDb(<Harness hashes={many} done={done} />, t.db, server([]));
    fireEvent.press(screen.getByTestId("stack-break"));
    expect(toasts()).toContain("Pick at most 100 photos to break apart at once.");
    expect(done).not.toHaveBeenCalled();
  });

  it("breaks the selection out of its manual stacks and refreshes their other photos", async () => {
    mockStacks.a = [manual("s1", ["a", "z"])];
    mockStacks.b = [manual("s2", ["b", "c"])];
    const sent: Sent[] = [];
    const done = jest.fn();
    const screen = await renderWithDb(<Harness hashes={["a", "b"]} done={done} />, t.db, server(sent));
    fireEvent.press(screen.getByTestId("stack-break"));
    expect(done).toHaveBeenCalled();
    await waitFor(() => expect(toasts()).toContain("Took 2 photos out of their stacks"));
    expect(sent).toEqual([
      { call: "POST /api/stacks/s1/remove/", body: { photo_hashes: ["a"] } },
      { call: "POST /api/stacks/s2/remove/", body: { photo_hashes: ["b"] } },
    ]);
    expect(toasts()).toContain("Took 2 photos out of their stacks");
    await waitFor(() => expect(mockFetched).toContain("z"));
  });
});
