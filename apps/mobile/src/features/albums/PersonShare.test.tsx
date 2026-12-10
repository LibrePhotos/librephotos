import { fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { upsertPersons } from "@librephotos/local-db";
import type { ApiClient } from "@librephotos/api-client";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithDb, settleDb } from "@/test/test-utils";
import { PersonScreen } from "./PersonScreen";
import { SharedPersonScreen } from "./SharedPersonScreen";

jest.mock("@/sync/run", () => ({ runSync: async () => null }));
jest.mock("@/sync/triggers", () => ({ notifyOutboxWrite: () => undefined }));
jest.mock("@/features/sharing/ShareSheet", () => ({ ShareSheet: () => null }));

type Sent = { call: string; body: unknown };

const ME = { id: 1, username: "me", first_name: "Me", last_name: "" };
const ALICE = { id: 2, username: "alice", first_name: "Alice", last_name: "" };
const BOB = { id: 3, username: "bob", first_name: "", last_name: "" };
const PHOTO_A = "00000000-0000-4000-8000-00000000000a";
const PHOTO_B = "00000000-0000-4000-8000-00000000000b";

function listUser(user: typeof ME) {
  return { ...user, public_photo_count: 0, public_photo_samples: [] };
}

function photo(id: string, hash: string) {
  return { id, image_hash: hash, aspectRatio: 1, date: "2026-05-01T10:00:00Z" };
}

type Sharing = {
  recipients: (typeof ME)[];
  share_location: boolean;
  share_other_people: boolean;
  shared_count: number;
  pending_count: number;
};

function server(sent: Sent[], initial: Partial<Sharing> = {}, options: { failPut?: boolean } = {}): ApiClient {
  let sharing: Sharing = {
    recipients: [],
    share_location: false,
    share_other_people: false,
    shared_count: 0,
    pending_count: 0,
    ...initial,
  };
  const users = [ME, ALICE, BOB];
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api\//, "/api/");
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
    if (method !== "GET") sent.push({ call: `${method} ${path}`, body });
    if (path === "/api/user/") return jsonResponse(users.map(listUser));
    if (path === "/api/persons/7/sharing/" && method === "PUT") {
      if (options.failPut) return jsonResponse({ detail: "boom" }, 500);
      if (typeof body === "object" && body !== null && "recipient_ids" in body && Array.isArray(body.recipient_ids)) {
        const ids: unknown[] = body.recipient_ids;
        sharing = {
          ...sharing,
          recipients: users.filter((user) => ids.includes(user.id)),
          share_location: "share_location" in body && body.share_location === true,
          share_other_people: "share_other_people" in body && body.share_other_people === true,
        };
      }
      return jsonResponse(sharing);
    }
    if (path === "/api/persons/7/sharing/") return jsonResponse(sharing);
    if (path === "/api/persons/7/sharing/pending/") {
      return jsonResponse({ count: 2, next: null, previous: null, results: [photo(PHOTO_A, "hash-a"), photo(PHOTO_B, "hash-b")] });
    }
    if (path === "/api/persons/7/sharing/review/") {
      sharing = { ...sharing, pending_count: 0 };
      return jsonResponse(sharing);
    }
    if (path === "/api/persons/7/") {
      return jsonResponse({ id: 7, name: "Ada", face_url: null, face_count: 3, face_photo_url: null, group_ids: [] });
    }
    if (path.startsWith("/api/photos/shared/tome/people/photos/")) return jsonResponse([photo(PHOTO_A, "hash-a")]);
    if (path.startsWith("/api/photos/shared/tome/people/")) {
      return jsonResponse([{ id: 40, name: "Mila", owner: ALICE, photo_count: 1, face_url: null }]);
    }
    return jsonResponse({}, 404);
  });
}

const toasts = () => useToastStore.getState().toasts.map((x) => x.message);

let t: TestDb;
beforeEach(async () => {
  t = createTestDb();
  globalThis.__mockNetworkConnected = true;
  useSettingsStore.setState({ serverUrl: "https://test.local" });
  useAuthStore.setState({ userId: 1 });
  useToastStore.setState({ toasts: [] });
  await upsertPersons(t.db, [{ id: 7, name: "Ada", kind: "USER", faceCount: 3, coverPhotoHash: null, lastModified: 1 }]);
});
afterEach(() => {
  t.close();
  jest.restoreAllMocks();
});

async function openShare(client: ApiClient) {
  const utils = await renderWithDb(<PersonScreen id={7} />, t.db, client);
  fireEvent.press(utils.getByTestId("person-menu-button"));
  await settleDb();
  fireEvent.press(utils.getByTestId("person-action-share"));
  await waitFor(() => expect(utils.getByTestId("share-person-user-2")).toBeTruthy());
  return utils;
}

describe("Sharing a person", () => {
  it("lists the other users and shares the person with the ones you tap", async () => {
    const sent: Sent[] = [];
    const { getByTestId, queryByTestId } = await openShare(server(sent));
    expect(queryByTestId("share-person-user-1")).toBeNull();
    expect(getByTestId("share-person-user-3")).toHaveTextContent("bob");
    expect(getByTestId("share-person-user-2").props.accessibilityState).toMatchObject({ selected: false });

    fireEvent.press(getByTestId("share-person-user-2"));
    await waitFor(() => expect(sent).toHaveLength(1));
    fireEvent.press(getByTestId("share-person-location"));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent).toEqual([
      {
        call: "PUT /api/persons/7/sharing/",
        body: { recipient_ids: [2], share_location: false, share_other_people: false },
      },
      {
        call: "PUT /api/persons/7/sharing/",
        body: { recipient_ids: [2], share_location: true, share_other_people: false },
      },
    ]);
    expect(getByTestId("share-person-user-2").props.accessibilityState).toMatchObject({ selected: true });
    expect(getByTestId("share-person-location").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("stops sharing with a user when you tap them again", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await openShare(server(sent, { recipients: [ALICE, BOB] }));
    await waitFor(() =>
      expect(getByTestId("share-person-user-2").props.accessibilityState).toMatchObject({ selected: true })
    );
    fireEvent.press(getByTestId("share-person-user-2"));
    await waitFor(() =>
      expect(sent).toEqual([
        {
          call: "PUT /api/persons/7/sharing/",
          body: { recipient_ids: [3], share_location: false, share_other_people: false },
        },
      ])
    );
    expect(getByTestId("share-person-user-2").props.accessibilityState).toMatchObject({ selected: false });
  });

  it("shows what the server has when saving fails", async () => {
    const { getByTestId } = await openShare(server([], {}, { failPut: true }));
    fireEvent.press(getByTestId("share-person-user-2"));
    await waitFor(() => expect(toasts()).toContain("Could not save who sees this person"));
    expect(getByTestId("share-person-user-2").props.accessibilityState).toMatchObject({ selected: false });
  });

  it("needs a connection", async () => {
    globalThis.__mockNetworkConnected = false;
    const { getByTestId } = await renderWithDb(<PersonScreen id={7} />, t.db, server([]));
    fireEvent.press(getByTestId("person-menu-button"));
    await settleDb();
    expect(getByTestId("person-action-share").props.accessibilityState).toMatchObject({ disabled: true });
  });
});

describe("Reviewing new photos of a shared person", () => {
  it("shares the ticked photos and keeps back the unticked ones", async () => {
    const sent: Sent[] = [];
    const client = server(sent, { recipients: [ALICE], pending_count: 2 });
    const { getByTestId, queryByTestId } = await renderWithDb(<PersonScreen id={7} />, t.db, client);
    await waitFor(() =>
      expect(getByTestId("person-share-review-banner")).toHaveTextContent(
        /^2 new photos of Ada wait for your review before they are shared\./
      )
    );
    fireEvent.press(getByTestId("person-share-review-open"));
    await waitFor(() => expect(getByTestId(`person-share-review-photo-${PHOTO_B}`)).toBeTruthy());
    fireEvent.press(getByTestId(`person-share-review-photo-${PHOTO_B}`));
    expect(getByTestId(`person-share-review-photo-${PHOTO_B}`).props.accessibilityState).toMatchObject({ checked: false });
    expect(getByTestId("person-share-review-submit")).toHaveTextContent("Share 1");
    fireEvent.press(getByTestId("person-share-review-submit"));

    await waitFor(() =>
      expect(sent).toEqual([
        { call: "POST /api/persons/7/sharing/review/", body: { approve: [PHOTO_A], decline: [PHOTO_B] } },
      ])
    );
    await waitFor(() => expect(queryByTestId("person-share-review-banner")).toBeNull());
    expect(toasts()).toContain("Shared 1 photo");
  });

  it("shows no review while nobody has the person", async () => {
    const { getByTestId, queryByTestId } = await renderWithDb(
      <PersonScreen id={7} />,
      t.db,
      server([], { recipients: [], pending_count: 2 })
    );
    await waitFor(() => expect(getByTestId("person-identity")).toBeTruthy());
    await settleDb();
    expect(queryByTestId("person-share-review-banner")).toBeNull();
  });
});

describe("A person shared with you", () => {
  it("shows whose person it is and its photos", async () => {
    const { getByTestId } = await renderWithDb(<SharedPersonScreen id={40} />, t.db, server([]));
    await waitFor(() => expect(getByTestId("shared-person-title")).toHaveTextContent("Mila, shared by Alice"));
    await waitFor(() => expect(getByTestId(`tile-${PHOTO_A}`)).toBeTruthy());
  });
});
