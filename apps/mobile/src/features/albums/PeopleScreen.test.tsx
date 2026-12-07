import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor, within } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { upsertPersons } from "@librephotos/local-db";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { defined } from "@/test/defined";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb, settleDb } from "@/test/test-utils";
import { PeopleScreen } from "./PeopleScreen";
import { sortPeople } from "./peopleSort";

jest.mock("@/sync/run", () => ({ runSync: jest.fn(async () => null) }));
jest.mock("@/sync/triggers", () => ({ notifyOutboxWrite: () => undefined }));

type Sent = { url: string; method: string; body: unknown };

function server(sent: Sent[] = []) {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") sent.push({ url, method, body: JSON.parse(String(init?.body ?? "null")) });
    if (url.includes("/faces/review-count/")) return jsonResponse({ suggested: 3 });
    if (url.includes("/merge/")) return jsonResponse({ moved: 2, photo_count: 2, write_queued: false });
    if (url.endsWith("/persons/7/") && method === "DELETE") return new Response(null, { status: 204 });
    return jsonResponse({}, 404);
  });
}

const PEOPLE = [
  { id: 7, name: "ada", kind: "USER", faceCount: 2, coverPhotoHash: null, lastModified: 1 },
  { id: 8, name: "Grace", kind: "USER", faceCount: 5, coverPhotoHash: null, lastModified: 1 },
  { id: 9, name: "Bea", kind: "USER", faceCount: 9, coverPhotoHash: null, lastModified: 1 },
];

function confirmButton(alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>): AlertButton {
  const buttons = alert.mock.calls.at(-1)?.[2] ?? [];
  return defined(buttons.find((b) => b.style === "destructive"), "the confirm button");
}

describe("sortPeople", () => {
  const rows = PEOPLE.map((p) => ({ id: p.id, name: p.name, kind: p.kind, face_count: p.faceCount, cover_photo_hash: null }));
  it("sorts by name without regard to case, and by face count", () => {
    expect(sortPeople(rows, "name_asc").map((p) => p.id)).toEqual([7, 9, 8]);
    expect(sortPeople(rows, "name_desc").map((p) => p.id)).toEqual([8, 9, 7]);
    expect(sortPeople(rows, "faces_desc").map((p) => p.id)).toEqual([9, 8, 7]);
    expect(sortPeople(rows, "faces_asc").map((p) => p.id)).toEqual([7, 8, 9]);
  });
});

describe("PeopleScreen", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    globalThis.__mockNetworkConnected = true;
    useSettingsStore.setState({ serverUrl: "https://test.local" });
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    await upsertPersons(t.db, PEOPLE);
    jest.clearAllMocks();
  });
  afterEach(() => {
    t.close();
    jest.restoreAllMocks();
  });

  function order(list: ReturnType<typeof within>): string[] {
    return list
      .getAllByTestId(/^person-\d+$/)
      .map((node) => String(node.props.testID));
  }

  it("sorts the people from the sort menu", async () => {
    const { getByTestId } = await renderWithDb(<PeopleScreen />, t.db, server());
    await waitFor(() => expect(getByTestId("person-7")).toBeTruthy());
    expect(order(within(getByTestId("people-list")))).toEqual(["person-9", "person-8", "person-7"]);

    fireEvent.press(getByTestId("people-sort-button"));
    await settleDb();
    fireEvent.press(getByTestId("people-sort-name_asc"));
    await settleDb();

    await waitFor(() => expect(order(within(getByTestId("people-list")))).toEqual(["person-7", "person-9", "person-8"]));
  });

  it("links to the face review with the number of suggestions", async () => {
    const { getByTestId } = await renderWithDb(<PeopleScreen />, t.db, server());
    await waitFor(() => expect(getByTestId("people-review-count")).toHaveTextContent("3"));
    fireEvent.press(getByTestId("people-review-faces"));
    expect(mockRouter().push).toHaveBeenCalledWith("/profile/faces");
  });

  it("merges a long-pressed person into another after confirming", async () => {
    const sent: Sent[] = [];
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId, queryByTestId } = await renderWithDb(<PeopleScreen />, t.db, server(sent));
    await waitFor(() => expect(getByTestId("person-7")).toBeTruthy());

    fireEvent(getByTestId("person-7"), "longPress");
    await settleDb();
    fireEvent.press(getByTestId("people-action-merge"));
    await settleDb();
    await waitFor(() => expect(getByTestId("person-merge-8")).toBeTruthy());
    expect(queryByTestId("person-merge-7")).toBeNull();
    fireEvent.press(getByTestId("person-merge-8"));
    await settleDb();

    expect(alert.mock.calls.at(-1)?.[0]).toBe("Merge ada into Grace?");
    await act(async () => confirmButton(alert).onPress?.());

    await waitFor(() =>
      expect(sent).toEqual([{ url: "https://test.local/api/persons/8/merge/", method: "POST", body: { person: 7 } }])
    );
    await waitFor(async () => expect(await t.db.get(sql`SELECT id FROM person WHERE id = 7`)).toBeUndefined());
  });

  it("deletes a long-pressed person after confirming", async () => {
    const sent: Sent[] = [];
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<PeopleScreen />, t.db, server(sent));
    await waitFor(() => expect(getByTestId("person-7")).toBeTruthy());

    fireEvent(getByTestId("person-7"), "longPress");
    await settleDb();
    fireEvent.press(getByTestId("people-action-delete"));
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(alert.mock.calls[0]?.[0]).toBe("Delete ada?");
    await act(async () => confirmButton(alert).onPress?.());

    await waitFor(() => expect(sent).toEqual([{ url: "https://test.local/api/persons/7/", method: "DELETE", body: null }]));
  });

  it("keeps merge and delete off while offline, and rename on", async () => {
    globalThis.__mockNetworkConnected = false;
    const { getByTestId } = await renderWithDb(<PeopleScreen />, t.db, server());
    await waitFor(() => expect(getByTestId("person-7")).toBeTruthy());

    fireEvent(getByTestId("person-7"), "longPress");
    await settleDb();
    await waitFor(() =>
      expect(getByTestId("people-action-merge").props.accessibilityState).toHaveProperty("disabled", true)
    );
    expect(getByTestId("people-action-delete").props.accessibilityState).toHaveProperty("disabled", true);
    expect(getByTestId("people-action-rename").props.accessibilityState).toHaveProperty("disabled", false);
  });
});
