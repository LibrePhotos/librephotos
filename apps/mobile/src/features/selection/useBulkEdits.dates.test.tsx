import { Pressable, View } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient } from "@librephotos/api-client";
import type { ReactElement } from "react";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithDb, settleDb } from "@/test/test-utils";
import type { SelectableItem } from "./reducer";
import { useGridSelection } from "./useGridSelection";

const mockRunSync = jest.fn<Promise<null>, [unknown, { userId: number | null; reason: string }]>();
jest.mock("@/sync/run", () => ({
  runSync: (db: unknown, opts: { userId: number | null; reason: string }) => mockRunSync(db, opts),
}));
jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));

const a: SelectableItem = { key: "a", photoId: "id-a", imageHash: "hash-a", localUri: null, ownerId: 1 };
const b: SelectableItem = { key: "b", photoId: "id-b", imageHash: "hash-b", localUri: null, ownerId: 1 };

function Grid({ items }: { items: SelectableItem[] }) {
  const selection = useGridSelection({}, undefined, undefined, items);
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

type Sent = { url: string; body: unknown };

function recordingClient(answer: (url: string) => unknown): { client: ApiClient; sent: Sent[] } {
  const sent: Sent[] = [];
  const client = makeMockClient(async (url, init) => {
    if (init?.method === "POST") sent.push({ url, body: JSON.parse(String(init.body ?? "null")) });
    return jsonResponse(answer(url));
  });
  return { client, sent };
}

async function pickBothAndOpen(ui: ReactElement, db: TestDb["db"], client: ApiClient, action: string) {
  const utils = await renderWithDb(ui, db, client);
  await act(async () => {});
  fireEvent.press(utils.getByTestId("pick-a"));
  await settleDb();
  fireEvent.press(utils.getByTestId("pick-b"));
  await settleDb();
  fireEvent.press(utils.getByTestId("action-more"));
  await settleDb();
  fireEvent.press(utils.getByTestId(action));
  await settleDb();
  return utils;
}

function messages(): string[] {
  return useToastStore.getState().toasts.map((toast) => toast.message);
}

describe("selection: bulk date and location", () => {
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

  it("shifts the selection's dates by the amount entered and pulls the change", async () => {
    const { client, sent } = recordingClient(() => ({ count: 1, skipped_without_date: 1, skipped_other_zone: 0 }));
    const utils = await pickBothAndOpen(<Grid items={[a, b]} />, t.db, client, "action-shift-date");

    fireEvent.press(utils.getByTestId("selection-shift-earlier"));
    fireEvent.changeText(utils.getByTestId("selection-shift-days"), "1");
    fireEvent.changeText(utils.getByTestId("selection-shift-hours"), "2");
    await settleDb();
    fireEvent.press(utils.getByTestId("selection-shift-save"));
    await settleDb();

    await waitFor(() => expect(messages()).toContain("Changed the date of 1 item"));
    expect(messages()).toContain("1 item without a date was left as it was");
    expect(sent).toEqual([
      {
        url: "https://test.local/api/photosedit/datetime/",
        body: { image_hashes: ["hash-a", "hash-b"], mode: "shift", seconds: -(86400 + 7200) },
      },
    ]);
    expect(mockRunSync).toHaveBeenCalledWith(t.db, { userId: 1, reason: "manual" });
    expect(utils.queryByTestId("selection-action-bar")).toBeNull();
  });

  it("does not shift by nothing", async () => {
    const { client, sent } = recordingClient(() => ({}));
    const utils = await pickBothAndOpen(<Grid items={[a, b]} />, t.db, client, "action-shift-date");
    expect(utils.getByTestId("selection-shift-save")).toBeDisabled();
    fireEvent.press(utils.getByTestId("selection-shift-cancel"));
    await settleDb();
    expect(sent).toEqual([]);
    expect(utils.getByTestId("selection-action-bar")).toBeTruthy();
  });

  it("refuses a shift of more than 100 years with a message of its own", async () => {
    const { client, sent } = recordingClient(() => ({}));
    const utils = await pickBothAndOpen(<Grid items={[a, b]} />, t.db, client, "action-shift-date");
    fireEvent.changeText(utils.getByTestId("selection-shift-days"), "36601");
    await settleDb();
    expect(utils.getByTestId("selection-shift-problem")).toHaveTextContent("A shift can be at most 100 years");
    expect(utils.getByTestId("selection-shift-save")).toBeDisabled();
    expect(sent).toEqual([]);
  });

  it("gives the selection one date and time", async () => {
    const { client, sent } = recordingClient(() => ({ count: 2, skipped_without_date: 0, skipped_other_zone: 0 }));
    const utils = await pickBothAndOpen(<Grid items={[a, b]} />, t.db, client, "action-set-date");

    fireEvent.press(utils.getByTestId("viewer-timestamp-picker-save"));
    await settleDb();

    await waitFor(() => expect(messages()).toContain("Changed the date of 2 items"));
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://test.local/api/photosedit/datetime/");
    expect(sent[0].body).toMatchObject({ image_hashes: ["hash-a", "hash-b"], mode: "set" });
    const body = sent[0].body;
    const datetime = typeof body === "object" && body !== null && "datetime" in body ? body.datetime : null;
    expect(datetime).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  });

  it("sets the location of the selection to a place found by name", async () => {
    const { client, sent } = recordingClient((url) => {
      if (url.includes("/geocode/search")) return [{ display_name: "Lisbon, Portugal", lat: 38.72, lon: -9.14 }];
      return { count: 2, skipped_with_location: 0, geocoded: true };
    });
    const utils = await pickBothAndOpen(<Grid items={[a, b]} />, t.db, client, "action-set-location");
    expect(utils.queryByTestId("viewer-location-remove")).toBeNull();

    fireEvent.changeText(utils.getByTestId("viewer-location-search"), "Lisbon");
    await waitFor(() => expect(utils.getByTestId("viewer-location-result-0")).toBeTruthy());
    fireEvent.press(utils.getByTestId("viewer-location-result-0"));
    await settleDb();

    await waitFor(() => expect(messages()).toContain("Set the location of 2 items"));
    expect(sent).toEqual([
      {
        url: "https://test.local/api/photosedit/location/",
        body: { image_hashes: ["hash-a", "hash-b"], lat: 38.72, lon: -9.14, overwrite: true },
      },
    ]);
  });
});
