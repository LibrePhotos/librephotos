import { Modal, Pressable, View } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient } from "@librephotos/api-client";
import type { ReactElement } from "react";
import type { ReactTestInstance } from "react-test-renderer";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithDb, settleDb } from "@/test/test-utils";
import type { SelectableItem } from "./reducer";
import type { SelectionDirections } from "./useGridSelection";
import { useGridSelection } from "./useGridSelection";

const mockRunSync = jest.fn<Promise<null>, [unknown, { userId: number | null; reason: string }]>();
jest.mock("@/sync/run", () => ({
  runSync: (db: unknown, opts: { userId: number | null; reason: string }) => mockRunSync(db, opts),
}));
jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));

const a: SelectableItem = { key: "a", photoId: "id-a", imageHash: "hash-a", localUri: null, ownerId: 1 };
const b: SelectableItem = { key: "b", photoId: "id-b", imageHash: "hash-b", localUri: null, ownerId: 1 };
const c: SelectableItem = { key: "c", photoId: "id-c", imageHash: "hash-c", localUri: null, ownerId: 1 };

function Grid({ items, directions = {} }: { items: SelectableItem[]; directions?: SelectionDirections }) {
  const selection = useGridSelection(directions, undefined, undefined, items);
  return (
    <View>
      {items.map((item) => (
        <Pressable
          key={item.key}
          testID={`pick-${item.key}`}
          onPress={() => (selection.active ? selection.toggle(item) : selection.enter(item))}
        />
      ))}
      {selection.overlay}
    </View>
  );
}

type Sent = { url: string; method?: string; body: unknown };

function recordingClient(answer: (url: string) => unknown): { client: ApiClient; sent: Sent[] } {
  const sent: Sent[] = [];
  const client = makeMockClient(async (url, init) => {
    sent.push({ url, method: init?.method, body: JSON.parse(String(init?.body ?? "null")) });
    return jsonResponse(answer(url));
  });
  return { client, sent };
}

async function renderGrid(ui: ReactElement, db: TestDb["db"], client?: ApiClient) {
  const utils = await renderWithDb(ui, db, client);
  await act(async () => {});
  return utils;
}

function inModal(node: ReactTestInstance): boolean {
  for (let at: ReactTestInstance | null = node; at; at = at.parent) {
    if (at.type === Modal) return true;
  }
  return false;
}

function messages(): string[] {
  return useToastStore.getState().toasts.map((toast) => toast.message);
}

describe("selection: select all and server-side bulk edits", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    useSettingsStore.setState({ serverUrl: "https://test.local" });
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    mockRunSync.mockReset();
    mockRunSync.mockResolvedValue(null);
  });
  afterEach(() => t.close());

  it("selects every photo of the view, then hides Select all", async () => {
    const { getByTestId, queryByTestId } = await renderGrid(<Grid items={[a, b, c]} />, t.db);
    fireEvent.press(getByTestId("pick-a"));
    await settleDb();
    expect(getByTestId("selection-count")).toHaveTextContent("1 selected");
    fireEvent.press(getByTestId("selection-select-all"));
    await settleDb();
    expect(getByTestId("selection-count")).toHaveTextContent("3 selected");
    expect(queryByTestId("selection-select-all")).toBeNull();
  });

  it("marks the selection as screenshots on the server and pulls the change", async () => {
    const { client, sent } = recordingClient(() => ({ status: true, count: 2 }));
    const { getByTestId, queryByTestId } = await renderGrid(<Grid items={[a, b]} />, t.db, client);
    fireEvent.press(getByTestId("pick-a"));
    await settleDb();
    fireEvent.press(getByTestId("selection-select-all"));
    await settleDb();
    fireEvent.press(getByTestId("action-more"));
    await settleDb();
    fireEvent.press(getByTestId("action-mark-screenshot"));
    await settleDb();

    await waitFor(() => expect(messages()).toContain("Changed the category of 2 items"));
    expect(sent).toEqual([
      {
        url: "https://test.local/api/photosedit/category/",
        method: "POST",
        body: { image_hashes: ["hash-a", "hash-b"], category: "screenshot" },
      },
    ]);
    expect(mockRunSync).toHaveBeenCalledWith(t.db, { userId: 1, reason: "manual" });
    expect(queryByTestId("selection-action-bar")).toBeNull();
  });

  it.each([
    ["action-make-public", true, "Made 1 item public"],
    ["action-make-private", false, "Made 1 item private"],
  ])("%s sets the public flag", async (testID, isPublic, toast) => {
    const { client, sent } = recordingClient(() => ({ status: true, count: 1 }));
    const { getByTestId } = await renderGrid(<Grid items={[a]} />, t.db, client);
    fireEvent.press(getByTestId("pick-a"));
    await settleDb();
    fireEvent.press(getByTestId("action-more"));
    await settleDb();
    fireEvent.press(getByTestId(testID));
    await settleDb();

    await waitFor(() => expect(messages()).toContain(toast));
    expect(sent).toEqual([
      {
        url: "https://test.local/api/photosedit/makepublic/",
        method: "POST",
        body: { image_hashes: ["hash-a"], val_public: isPublic },
      },
    ]);
  });

  it("reports a refused edit and keeps the mirror untouched", async () => {
    const client = makeMockClient(async () => jsonResponse({ detail: "boom" }, 500));
    const { getByTestId } = await renderGrid(<Grid items={[a]} />, t.db, client);
    fireEvent.press(getByTestId("pick-a"));
    await settleDb();
    fireEvent.press(getByTestId("action-more"));
    await settleDb();
    fireEvent.press(getByTestId("action-mark-document"));
    await settleDb();

    await waitFor(() => expect(messages()).toContain("Could not save the change. Check your connection and try again."));
    expect(mockRunSync).not.toHaveBeenCalled();
  });

  it("tags the selection with a new tag from the tag sheet", async () => {
    const { client, sent } = recordingClient((url) => {
      if (url.includes("/tags/") && url.endsWith("/add/")) return { id: 9, name: "Beach", photo_count: 2 };
      if (url.endsWith("/api/tags/")) return { id: 9, name: "Beach", photo_count: 2 };
      return { count: 0, next: null, previous: null, results: [] };
    });
    const { getByTestId, queryByTestId } = await renderGrid(<Grid items={[a, b]} />, t.db, client);
    fireEvent.press(getByTestId("pick-a"));
    await settleDb();
    fireEvent.press(getByTestId("pick-b"));
    await settleDb();
    fireEvent.press(getByTestId("action-more"));
    await settleDb();
    fireEvent.press(getByTestId("action-add-tag"));
    await settleDb();

    expect(inModal(getByTestId("bulk-tag-sheet"))).toBe(true);
    expect(getByTestId("selection-action-bar")).toBeTruthy();
    fireEvent.changeText(getByTestId("bulk-tag-input"), "Beach");
    fireEvent.press(getByTestId("bulk-tag-add"));
    await settleDb();

    await waitFor(() => expect(messages()).toContain("Tagged 2 items with Beach"));
    const posts = sent.filter((r) => r.method === "POST");
    expect(posts).toEqual([
      { url: "https://test.local/api/tags/", method: "POST", body: { name: "Beach" } },
      { url: "https://test.local/api/tags/9/add/", method: "POST", body: { photos: ["hash-a", "hash-b"] } },
    ]);
    expect(queryByTestId("bulk-tag-sheet")).toBeNull();
    expect(queryByTestId("selection-action-bar")).toBeNull();
  });

  it("keeps the selection when the tag sheet is closed without tagging", async () => {
    const { client } = recordingClient(() => ({ count: 0, next: null, previous: null, results: [] }));
    const { getByTestId, queryByTestId } = await renderGrid(<Grid items={[a]} />, t.db, client);
    fireEvent.press(getByTestId("pick-a"));
    await settleDb();
    fireEvent.press(getByTestId("action-more"));
    await settleDb();
    fireEvent.press(getByTestId("action-add-tag"));
    await settleDb();
    fireEvent.press(getByTestId("bulk-tag-sheet-close"));
    await settleDb();
    expect(queryByTestId("bulk-tag-sheet")).toBeNull();
    expect(getByTestId("selection-action-bar")).toBeTruthy();
  });

  it("disables the server-side edits offline", async () => {
    globalThis.__mockNetworkConnected = false;
    try {
      const { getByTestId } = await renderGrid(<Grid items={[a]} />, t.db);
      fireEvent.press(getByTestId("pick-a"));
      await settleDb();
      fireEvent.press(getByTestId("action-more"));
      await settleDb();
      for (const id of ["action-add-tag", "action-mark-photo", "action-make-public", "action-stack-create"]) {
        expect(getByTestId(id).props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
      }
    } finally {
      globalThis.__mockNetworkConnected = true;
    }
  });

  it.each([
    ["in the Trash", [a], { deleted: false }],
    ["for photos someone else owns", [{ ...a, ownerId: 2 }], {}],
    ["for photos whose owner is unknown, as in a shared library", [{ ...a, ownerId: undefined }], {}],
  ])("offers no server-side edits %s", async (_, items: SelectableItem[], directions: SelectionDirections) => {
    const { getByTestId, queryByTestId } = await renderGrid(<Grid items={items} directions={directions} />, t.db);
    fireEvent.press(getByTestId("pick-a"));
    await settleDb();
    fireEvent.press(getByTestId("action-more"));
    await settleDb();
    expect(getByTestId("action-favorite")).toBeTruthy();
    for (const id of ["action-add-tag", "action-mark-photo", "action-make-public", "action-stack-create", "action-stack-merge", "action-stack-break"]) {
      expect(queryByTestId(id)).toBeNull();
    }
  });

  it("stacks the selection from the More sheet and leaves selection mode", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "00000000-0000-4000-8000-00000000000a", imageHash: "hash-a" }),
      remotePhoto({ id: "00000000-0000-4000-8000-00000000000b", imageHash: "hash-b" }),
    ]);
    const { client, sent } = recordingClient((url) =>
      url.includes("/stacks/manual/") ? { status: "created", stack_id: "s1", photo_count: 2 } : {}
    );
    const { getByTestId, queryByTestId } = await renderGrid(<Grid items={[a, b]} />, t.db, client);
    fireEvent.press(getByTestId("pick-a"));
    fireEvent.press(getByTestId("pick-b"));
    await settleDb();
    fireEvent.press(getByTestId("action-more"));
    await settleDb();
    fireEvent.press(getByTestId("action-stack-create"));
    await waitFor(() => expect(messages()).toContain("Stacked 2 photos"));
    expect(sent.filter((s) => s.method === "POST").map((s) => [s.url.replace(/^.*?\/api\//, "/api/"), s.body])).toEqual([
      ["/api/stacks/manual/", { photo_hashes: ["hash-a", "hash-b"] }],
    ]);
    expect(queryByTestId("selection-action-bar")).toBeNull();
  });
});
