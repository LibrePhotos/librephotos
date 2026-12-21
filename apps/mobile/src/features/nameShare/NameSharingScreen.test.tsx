import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithDb, settleDb } from "@/test/test-utils";
import { NameSharingScreen } from "./NameSharingScreen";

const ME = { id: 1, username: "anna", first_name: "Anna", last_name: "" };
const BEN = { id: 2, username: "ben", first_name: "Ben", last_name: "" };
const CARA = { id: 3, username: "cara", first_name: "Cara", last_name: "" };

type Sent = { method: string; path: string; body: unknown };

function nameShare(id: number, owner: typeof ME, recipient: typeof ME, mine: boolean) {
  return { id, owner, recipient, everyone: mine ? true : null, groups: mine ? [] : null, created_at: "2026-12-21T08:00:00Z" };
}

function server(sent: Sent[]): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api/, "");
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
    if (method !== "GET") sent.push({ method, path, body });
    if (path.startsWith("/user/")) {
      return jsonResponse([ME, BEN, CARA].map((u) => ({ ...u, public_photo_count: 0, public_photo_samples: [] })));
    }
    if (path.startsWith("/person-groups/")) {
      return jsonResponse({ count: 1, next: null, previous: null, results: [{ id: 5, name: "Family", person_count: 2 }] });
    }
    if (path === "/name-shares/" && method === "GET") {
      return jsonResponse({ count: 2, next: null, previous: null, results: [nameShare(10, ME, BEN, true), nameShare(11, CARA, ME, false)] });
    }
    if (path === "/name-shares/" && method === "POST") return jsonResponse(nameShare(12, ME, CARA, true), 201);
    if (path.startsWith("/name-shares/") && method === "DELETE") return new Response(null, { status: 204 });
    return jsonResponse({}, 404);
  });
}

describe("Name sharing", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    globalThis.__mockNetworkConnected = true;
  });
  afterEach(() => {
    t.close();
    jest.restoreAllMocks();
  });

  it("shares names with the groups the user picks", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderWithDb(<NameSharingScreen />, t.db, server(sent));

    await waitFor(() => expect(getByTestId("name-recipient-2")).toHaveTextContent("Everyone", { exact: false }));
    fireEvent.press(getByTestId("name-share-add"));
    await waitFor(() => expect(getByTestId("user-pick-3")).toBeTruthy());
    fireEvent.press(getByTestId("user-pick-3"));
    await waitFor(() => expect(getByTestId("name-share-group-5")).toBeTruthy());
    fireEvent.press(getByTestId("name-share-group-5"));
    fireEvent.press(getByTestId("name-share-group-5"));
    expect(getByTestId("name-share-save")).toBeDisabled();
    fireEvent.press(getByTestId("name-share-group-5"));
    fireEvent.press(getByTestId("name-share-save"));
    await settleDb();

    await waitFor(() =>
      expect(sent).toEqual([{ method: "POST", path: "/name-shares/", body: { recipient_id: 3, everyone: false, group_ids: [5] } }])
    );
  });

  it("stops the names someone shares, after asking", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const sent: Sent[] = [];
    const { getByTestId } = await renderWithDb(<NameSharingScreen />, t.db, server(sent));

    await waitFor(() => expect(getByTestId("names-from-3")).toHaveTextContent("Names from Cara", { exact: false }));
    fireEvent.press(getByTestId("names-from-stop-3"));
    expect(sent).toEqual([]);
    const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
    act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());

    await waitFor(() => expect(sent).toEqual([{ method: "DELETE", path: "/name-shares/11/", body: null }]));
  });
});
