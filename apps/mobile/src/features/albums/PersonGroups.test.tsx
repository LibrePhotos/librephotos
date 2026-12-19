import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor, within } from "@testing-library/react-native";
import type { ReactTestInstance } from "react-test-renderer";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { upsertPersons } from "@librephotos/local-db";
import type { ApiClient } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, mockRouter, renderWithDb, settleDb } from "@/test/test-utils";
import { PeopleScreen } from "./PeopleScreen";
import { PersonScreen } from "./PersonScreen";

jest.mock("@/sync/run", () => ({ runSync: async () => null }));
jest.mock("@/sync/triggers", () => ({ notifyOutboxWrite: () => undefined }));
jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));

type Sent = { call: string; body: unknown };

function page(results: unknown[]) {
  return jsonResponse({ count: results.length, next: null, previous: null, results });
}

function person(id: number, name: string, groupIds: number[]) {
  return { id, name, face_url: null, face_count: 1, face_photo_url: null, group_ids: groupIds };
}

const ALICE = { id: 2, username: "alice", first_name: "Alice", last_name: "" };

function server(sent: Sent[], options: { failPut?: boolean; shared?: unknown[] } = {}): ApiClient {
  const groups = [
    { id: 3, name: "Family", person_count: 2 },
    { id: 4, name: "Work", person_count: 0 },
  ];
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api\//, "/api/");
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
    if (method !== "GET") sent.push({ call: `${method} ${path}`, body });
    if (path === "/api/person-groups/" && method === "POST") {
      const name = typeof body === "object" && body !== null && "name" in body ? String(body.name) : "";
      return jsonResponse({ id: 5, name, person_count: 0 }, 201);
    }
    if (path.startsWith("/api/person-groups/") && method === "GET") return page(groups);
    if (path === "/api/person-groups/3/" && method === "PATCH") return jsonResponse({ id: 3, name: "Kin", person_count: 2 });
    if (path === "/api/person-groups/4/" && method === "DELETE") return new Response(null, { status: 204 });
    if (path === "/api/persons/7/groups/" && method === "PUT") {
      if (options.failPut) return jsonResponse({ detail: "boom" }, 500);
      const ids = typeof body === "object" && body !== null && "group_ids" in body ? body.group_ids : [];
      return jsonResponse({ group_ids: ids });
    }
    if (path === "/api/persons/7/") return jsonResponse(person(7, "Ada", [3]));
    if (path.startsWith("/api/persons/") && method === "GET" && !/\/persons\/\d+\//.test(path)) {
      return page([person(7, "Ada", [3]), person(8, "Grace", [3]), person(9, "Bea", [])]);
    }
    if (path.startsWith("/api/photos/shared/tome/people/")) return page(options.shared ?? []);
    if (path.includes("/faces/review-count/")) return jsonResponse({ suggested: 0 });
    return jsonResponse({}, 404);
  });
}

const PEOPLE = [
  { id: 7, name: "Ada", kind: "USER", faceCount: 2, coverPhotoHash: null, lastModified: 1 },
  { id: 8, name: "Grace", kind: "USER", faceCount: 5, coverPhotoHash: null, lastModified: 1 },
  { id: 9, name: "Bea", kind: "USER", faceCount: 9, coverPhotoHash: null, lastModified: 1 },
];

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

function confirmLastAlert(alert: AlertSpy) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());
}

const toasts = () => useToastStore.getState().toasts.map((x) => x.message);

const shownPeople = (list: ReactTestInstance) =>
  within(list)
    .getAllByTestId(/^person-\d+$/)
    .map((node) => String(node.props.testID));

let t: TestDb;
beforeEach(async () => {
  t = createTestDb();
  globalThis.__mockNetworkConnected = true;
  useSettingsStore.setState({ serverUrl: "https://test.local" });
  useAuthStore.setState({ userId: 1 });
  useToastStore.setState({ toasts: [] });
  await upsertPersons(t.db, PEOPLE);
  mockRouter().push.mockClear();
});
afterEach(() => {
  t.close();
  jest.restoreAllMocks();
});

describe("Groups on the People page", () => {
  const renderPeople = async (client: ApiClient) => {
    const utils = await renderWithDb(<PeopleScreen />, t.db, client);
    await act(async () => {});
    return utils;
  };

  it("shows each group with its person count and filters the people by it", async () => {
    const { getByTestId, getByText } = await renderPeople(server([]));
    await waitFor(() => expect(getByTestId("people-group-chip-3")).toBeTruthy());
    expect(getByTestId("people-group-chip-all").props.accessibilityLabel).toBe("All, 3");
    expect(getByTestId("people-group-chip-3").props.accessibilityLabel).toBe("Family, 2");

    fireEvent.press(getByTestId("people-group-chip-3"));
    await waitFor(() => expect(shownPeople(getByTestId("people-list"))).toEqual(["person-8", "person-7"]));
    expect(getByTestId("people-group-chip-3").props.accessibilityState).toMatchObject({ selected: true });

    fireEvent.press(getByTestId("people-group-chip-4"));
    await waitFor(() => expect(getByText(/No one in this group yet/)).toBeTruthy());

    fireEvent.press(getByTestId("people-group-chip-all"));
    await waitFor(() =>
      expect(shownPeople(getByTestId("people-list"))).toEqual(["person-9", "person-8", "person-7"])
    );
  });

  it("creates a group from Manage groups, refusing a name already used", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderPeople(server(sent));
    fireEvent.press(getByTestId("people-groups-button"));
    await waitFor(() =>
      expect(getByTestId("manage-person-groups-new").props.accessibilityState).toMatchObject({ disabled: false })
    );
    fireEvent.press(getByTestId("manage-person-groups-new"));
    await waitFor(() => expect(getByTestId("person-group-new-prompt-input")).toBeTruthy());
    fireEvent.changeText(getByTestId("person-group-new-prompt-input"), "family");
    fireEvent.press(getByTestId("person-group-new-prompt-submit"));
    await waitFor(() => expect(toasts()).toContain("Group family already exists."));
    expect(sent).toEqual([]);

    await waitFor(() =>
      expect(getByTestId("manage-person-groups-new").props.accessibilityState).toMatchObject({ disabled: false })
    );
    fireEvent.press(getByTestId("manage-person-groups-new"));
    await waitFor(() => expect(getByTestId("person-group-new-prompt-input")).toBeTruthy());
    fireEvent.changeText(getByTestId("person-group-new-prompt-input"), "Climbing");
    fireEvent.press(getByTestId("person-group-new-prompt-submit"));
    await waitFor(() => expect(sent).toEqual([{ call: "POST /api/person-groups/", body: { name: "Climbing" } }]));
    await waitFor(() => expect(toasts()).toContain("Group Climbing created."));
  });

  it("renames a group", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderPeople(server(sent));
    fireEvent.press(getByTestId("people-groups-button"));
    await waitFor(() => expect(getByTestId("manage-person-groups-group-3")).toBeTruthy());
    fireEvent.press(getByTestId("manage-person-groups-group-3"));
    await waitFor(() => expect(getByTestId("person-group-row-rename")).toBeTruthy());
    fireEvent.press(getByTestId("person-group-row-rename"));
    await waitFor(() => expect(getByTestId("person-group-rename-prompt-input")).toBeTruthy());
    fireEvent.changeText(getByTestId("person-group-rename-prompt-input"), "Kin");
    fireEvent.press(getByTestId("person-group-rename-prompt-submit"));
    await waitFor(() => expect(sent).toEqual([{ call: "PATCH /api/person-groups/3/", body: { name: "Kin" } }]));
    await waitFor(() => expect(toasts()).toContain("Family was renamed to Kin."));
  });

  it("deletes a group after asking, keeping its people", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const sent: Sent[] = [];
    const { getByTestId } = await renderPeople(server(sent));
    fireEvent.press(getByTestId("people-groups-button"));
    await waitFor(() => expect(getByTestId("manage-person-groups-group-4")).toBeTruthy());
    fireEvent.press(getByTestId("manage-person-groups-group-4"));
    await waitFor(() => expect(getByTestId("person-group-row-delete")).toBeTruthy());
    fireEvent.press(getByTestId("person-group-row-delete"));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith("Delete the group Work?", "The people in Work stay in People.", expect.any(Array))
    );
    expect(sent).toEqual([]);
    confirmLastAlert(alert);
    await waitFor(() => expect(sent).toEqual([{ call: "DELETE /api/person-groups/4/", body: null }]));
    await waitFor(() => expect(toasts()).toContain("Group Work deleted."));
  });

  it("needs a connection to change groups", async () => {
    globalThis.__mockNetworkConnected = false;
    const { getByTestId } = await renderPeople(server([]));
    fireEvent.press(getByTestId("people-groups-button"));
    await waitFor(() => expect(getByTestId("manage-person-groups-offline")).toHaveTextContent("Needs a connection"));
    expect(getByTestId("manage-person-groups-new").props.accessibilityState).toMatchObject({ disabled: true });

    fireEvent.press(getByTestId("manage-person-groups-cancel"));
    await settleDb();
    fireEvent(getByTestId("person-7"), "longPress");
    await settleDb();
    expect(getByTestId("people-action-groups").props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("puts a long-pressed person in groups as you tick them", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderPeople(server(sent));
    await waitFor(() => expect(getByTestId("people-group-chip-3")).toBeTruthy());
    fireEvent(getByTestId("person-7"), "longPress");
    await waitFor(() =>
      expect(getByTestId("people-action-groups").props.accessibilityState).toMatchObject({ disabled: false })
    );
    fireEvent.press(getByTestId("people-action-groups"));
    await waitFor(() => expect(getByTestId("person-groups-group-4")).toBeTruthy());
    expect(getByTestId("person-groups-group-3").props.accessibilityState).toMatchObject({ selected: true });
    expect(getByTestId("person-groups-group-4").props.accessibilityState).toMatchObject({ selected: false });

    fireEvent.press(getByTestId("person-groups-group-4"));
    await waitFor(() => expect(sent).toHaveLength(1));
    fireEvent.press(getByTestId("person-groups-group-3"));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent).toEqual([
      { call: "PUT /api/persons/7/groups/", body: { group_ids: [3, 4] } },
      { call: "PUT /api/persons/7/groups/", body: { group_ids: [4] } },
    ]);
    expect(getByTestId("person-groups-group-3").props.accessibilityState).toMatchObject({ selected: false });
    expect(getByTestId("person-groups-group-4").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("makes a new group and puts the person in it", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderPeople(server(sent));
    await waitFor(() => expect(getByTestId("people-group-chip-3")).toBeTruthy());
    fireEvent(getByTestId("person-7"), "longPress");
    await waitFor(() =>
      expect(getByTestId("people-action-groups").props.accessibilityState).toMatchObject({ disabled: false })
    );
    fireEvent.press(getByTestId("people-action-groups"));
    await waitFor(() =>
      expect(getByTestId("person-groups-new").props.accessibilityState).toMatchObject({ disabled: false })
    );
    fireEvent.press(getByTestId("person-groups-new"));
    await waitFor(() => expect(getByTestId("person-groups-new-prompt-input")).toBeTruthy());
    fireEvent.changeText(getByTestId("person-groups-new-prompt-input"), "Climbing");
    fireEvent.press(getByTestId("person-groups-new-prompt-submit"));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent).toEqual([
      { call: "POST /api/person-groups/", body: { name: "Climbing" } },
      { call: "PUT /api/persons/7/groups/", body: { group_ids: [3, 5] } },
    ]);
  });

  it("puts the ticks back when saving fails", async () => {
    const { getByTestId } = await renderPeople(server([], { failPut: true }));
    await waitFor(() => expect(getByTestId("people-group-chip-3")).toBeTruthy());
    fireEvent(getByTestId("person-7"), "longPress");
    await waitFor(() =>
      expect(getByTestId("people-action-groups").props.accessibilityState).toMatchObject({ disabled: false })
    );
    fireEvent.press(getByTestId("people-action-groups"));
    await waitFor(() => expect(getByTestId("person-groups-group-4")).toBeTruthy());
    fireEvent.press(getByTestId("person-groups-group-4"));
    await waitFor(() => expect(toasts()).toContain("Could not save the person's groups"));
    expect(getByTestId("person-groups-group-4").props.accessibilityState).toMatchObject({ selected: false });
    expect(getByTestId("person-groups-group-3").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("shows the people shared with you under their own chip", async () => {
    const shared = [{ id: 40, name: "Mila", owner: ALICE, photo_count: 3, face_url: null }];
    const { getByTestId, getByText } = await renderPeople(server([], { shared }));
    await waitFor(() => expect(getByTestId("people-group-chip-shared")).toBeTruthy());
    expect(getByTestId("people-group-chip-shared").props.accessibilityLabel).toBe("Shared with you, 1");

    fireEvent.press(getByTestId("people-group-chip-shared"));
    await waitFor(() => expect(getByTestId("shared-person-40")).toBeTruthy());
    expect(getByText("Shared by Alice")).toBeTruthy();
    fireEvent.press(getByTestId("shared-person-40"));
    expect(mockRouter().push).toHaveBeenCalledWith("/albums/people/shared/40");
  });
});

describe("Groups on a person's page", () => {
  it("opens the person's groups from the menu", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderWithDb(<PersonScreen id={7} />, t.db, server(sent));
    fireEvent.press(getByTestId("person-menu-button"));
    await waitFor(() =>
      expect(getByTestId("person-action-groups").props.accessibilityState).toMatchObject({ disabled: false })
    );
    fireEvent.press(getByTestId("person-action-groups"));
    await waitFor(() => expect(getByTestId("person-groups-group-3")).toBeTruthy());
    expect(getByTestId("person-groups-group-3").props.accessibilityState).toMatchObject({ selected: true });
    fireEvent.press(getByTestId("person-groups-group-3"));
    await waitFor(() => expect(sent).toEqual([{ call: "PUT /api/persons/7/groups/", body: { group_ids: [] } }]));
  });

  it("needs a connection", async () => {
    globalThis.__mockNetworkConnected = false;
    const { getByTestId } = await renderWithDb(<PersonScreen id={7} />, t.db, server([]));
    fireEvent.press(getByTestId("person-menu-button"));
    await settleDb();
    expect(getByTestId("person-action-groups").props.accessibilityState).toMatchObject({ disabled: true });
  });
});
