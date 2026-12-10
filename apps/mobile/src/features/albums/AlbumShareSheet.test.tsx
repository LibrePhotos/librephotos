import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { ApiClient } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithDb } from "@/test/test-utils";
import { AlbumShareSheet } from "./AlbumShareSheet";

jest.mock("@/sync/run", () => ({ runSync: () => Promise.resolve(null) }));

const OWNER = { id: 1, username: "alice", first_name: "Alice", last_name: "" };
const BEN = { id: 2, username: "ben", first_name: "Ben", last_name: "" };
const CARA = { id: 3, username: "cara", first_name: "Cara", last_name: "" };

type Sent = { method: string; path: string; body: unknown };

function album(overrides: Record<string, unknown> = {}) {
  return {
    id: 5,
    title: "Zoo",
    owner: OWNER,
    shared_to: [BEN],
    locked: false,
    date: "2026-01-01",
    location: null,
    grouped_photos: [],
    public: true,
    public_slug: "zoo-trip",
    members: [{ user: BEN, role: "contributor", photo_count: 3 }],
    my_role: "owner",
    members_share_location: true,
    comments_enabled: true,
    ...overrides,
  };
}

const CARD = {
  id: 5,
  title: "Zoo",
  cover_photo: null,
  photo_count: 4,
  owner: OWNER,
  shared_to: [BEN],
  created_on: "2026-01-01T00:00:00Z",
  favorited: false,
};

type SlugAnswer = { status: number; body?: Record<string, unknown> };

function server(sent: Sent[], options: { slug?: SlugAnswer; detail?: Record<string, unknown> } = {}): ApiClient {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api/, "");
    if (method !== "GET") sent.push({ method, path, body: JSON.parse(String(init?.body ?? "null")) });
    if (path.startsWith("/user/")) {
      return jsonResponse([OWNER, BEN, CARA].map((u) => ({ ...u, public_photo_count: 0, public_photo_samples: [] })));
    }
    if (path === "/albums/user/5/" && method === "GET") return jsonResponse(album(options.detail));
    if (path === "/albums/user/5/" && method === "PATCH") return jsonResponse({ id: 5 });
    if (path.startsWith("/useralbum/makepublic")) {
      return options.slug ? jsonResponse(options.slug.body ?? {}, options.slug.status) : jsonResponse({ status: true, album: CARD });
    }
    if (path.startsWith("/useralbum/share/")) return jsonResponse(CARD);
    return jsonResponse({}, 404);
  });
}

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

function pressDestructive(alert: AlertSpy) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());
}

describe("AlbumShareSheet", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    useSettingsStore.setState({ serverUrl: "https://demo.local" });
    globalThis.__mockNetworkConnected = true;
  });
  afterEach(() => {
    t.close();
    jest.restoreAllMocks();
  });

  const render = (client: ApiClient) =>
    renderWithDb(<AlbumShareSheet albumId={5} title="Zoo" visible onClose={() => undefined} />, t.db, client);

  it("shows the public link and the members with their roles", async () => {
    const { getByTestId, getByText } = await render(server([]));
    await waitFor(() => expect(getByTestId("album-public-link-url")).toHaveTextContent("https://demo.local/public/s/zoo-trip"));
    expect(getByTestId("album-member-2")).toBeTruthy();
    expect(getByText("Can add photos")).toBeTruthy();
  });

  it("saves a custom link and reports a taken one", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await render(server(sent, { slug: { status: 409 } }));
    await waitFor(() => expect(getByTestId("album-slug-input")).toBeTruthy());
    expect(getByTestId("album-share-sheet").props.keyboardShouldPersistTaps).toBe("handled");
    expect(getByTestId("album-slug-save")).toBeDisabled();
    fireEvent.changeText(getByTestId("album-slug-input"), "Summer_2026");
    fireEvent.press(getByTestId("album-slug-save"));
    await waitFor(() => expect(getByTestId("album-slug-error")).toHaveTextContent("This link is already taken."));
    expect(sent).toEqual([
      {
        method: "POST",
        path: "/useralbum/makepublic",
        body: { album_id: "5", val_public: true, slug: "Summer_2026", only_if_open: true },
      },
    ]);
  });

  it("keeps Save off until the link is edited, and off for an invalid one", async () => {
    const { getByTestId, queryByTestId } = await render(server([], { detail: { public_slug: "Zoo_Trip" } }));
    await waitFor(() => expect(getByTestId("album-slug-input")).toBeTruthy());
    expect(getByTestId("album-slug-save")).toBeDisabled();
    expect(queryByTestId("album-slug-hint")).toBeNull();
    fireEvent.changeText(getByTestId("album-slug-input"), "zoo trip");
    expect(getByTestId("album-slug-save")).toBeDisabled();
    expect(getByTestId("album-slug-hint")).toBeTruthy();
  });

  it("says so when the link was turned off elsewhere while saving", async () => {
    const closed = { status: 409, body: { errors: [{ code: "link_closed", message: "Closed." }] } };
    const { getByTestId } = await render(server([], { slug: closed }));
    await waitFor(() => expect(getByTestId("album-slug-input")).toBeTruthy());
    fireEvent.changeText(getByTestId("album-slug-input"), "summer");
    fireEvent.press(getByTestId("album-slug-save"));
    await waitFor(() =>
      expect(getByTestId("album-slug-error")).toHaveTextContent("Nothing changed: this link was turned off on another device.")
    );
  });

  it("marks an expired album link", async () => {
    const { getByTestId } = await render(server([], { detail: { public_expires_at: "2020-01-02T00:00:00Z" } }));
    await waitFor(() => expect(getByTestId("album-public-link")).toHaveTextContent(/Expired/));
  });

  it("shows no sharing controls to someone who does not own the album", async () => {
    const { getByTestId, queryByTestId } = await render(server([], { detail: { my_role: "contributor" } }));
    await waitFor(() => expect(getByTestId("album-share-not-owner")).toBeTruthy());
    expect(queryByTestId("album-public-switch")).toBeNull();
    expect(queryByTestId("album-add-member")).toBeNull();
  });

  it("turns the public link off after asking", async () => {
    const sent: Sent[] = [];
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await render(server(sent));
    await waitFor(() => expect(getByTestId("album-public-switch")).toBeTruthy());
    fireEvent(getByTestId("album-public-switch"), "valueChange", false);
    expect(sent).toEqual([]);
    pressDestructive(alert);
    await waitFor(() =>
      expect(sent).toEqual([{ method: "POST", path: "/useralbum/makepublic", body: { album_id: "5", val_public: false } }])
    );
  });

  it("asks before taking a contributor's photos out, then shares as viewer", async () => {
    const sent: Sent[] = [];
    const alert: AlertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await render(server(sent));
    await waitFor(() => expect(getByTestId("album-member-2")).toBeTruthy());
    fireEvent.press(getByTestId("album-member-2"));
    fireEvent.press(getByTestId("album-member-sheet-viewer"));
    expect(alert).toHaveBeenCalledWith("Change Ben's access?", "The 3 photos Ben added leave the album. They stay in their library.", expect.any(Array));
    pressDestructive(alert);
    await waitFor(() =>
      expect(sent).toEqual([
        { method: "POST", path: "/useralbum/share/", body: { album_id: "5", target_user_id: "2", shared: true, role: "viewer" } },
      ])
    );
  });

  it("removes a viewer without asking and adds a new person", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await render(
      server(sent, { detail: { members: [{ user: BEN, role: "viewer", photo_count: 0 }] } })
    );
    await waitFor(() => expect(getByTestId("album-member-2")).toBeTruthy());
    fireEvent.press(getByTestId("album-member-2"));
    fireEvent.press(getByTestId("album-member-sheet-remove"));
    fireEvent.press(getByTestId("album-add-member"));
    await waitFor(() => expect(getByTestId("user-pick-3")).toBeTruthy());
    fireEvent.press(getByTestId("user-pick-3"));
    await waitFor(() =>
      expect(sent).toEqual([
        { method: "POST", path: "/useralbum/share/", body: { album_id: "5", target_user_id: "2", shared: false } },
        { method: "POST", path: "/useralbum/share/", body: { album_id: "5", target_user_id: "3", shared: true } },
      ])
    );
  });

  it("changes what members see", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await render(server(sent));
    await waitFor(() => expect(getByTestId("album-ceiling-members_share_location")).toBeTruthy());
    fireEvent(getByTestId("album-ceiling-members_share_location"), "valueChange", false);
    await waitFor(() =>
      expect(sent).toEqual([{ method: "PATCH", path: "/albums/user/5/", body: { members_share_location: false } }])
    );
  });
});
