import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { FaceTaggingScreen } from "./FaceTaggingScreen";
import { faceImageUrl } from "./faceImage";
import { renderWithDb, makeMockClient, jsonResponse, settleDb } from "@/test/test-utils";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { useToastStore } from "@/stores/toasts";
import { defined } from "@/test/defined";

function facesResponse(results: unknown[]) {
  return { count: results.length, next: null, previous: null, results };
}

const ALICE = { id: 3, name: "Alice", kind: "USER", face_count: 1 };
const BOB = { id: 4, name: "Bob", kind: "USER", face_count: 1 };
const OTHER = { id: 0, name: "Unknown - Other", kind: "Unknown - Other", face_count: 1 };

const PREVIOUS = [{ id: 10, person: null, cluster_person: 3, classification_person: null }];

type Sent = { url: string; body: unknown };

function server(sent: Sent[] = [], counts: Record<string, number> = {}) {
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    if (method === "POST") {
      const body: unknown = JSON.parse(String(init?.body));
      sent.push({ url: url.replace(/^https:\/\/test\.local(\/api)?/, ""), body });
    }
    if (url.endsWith("/labelfaces")) {
      return jsonResponse({ status: true, results: [{ id: 10, person: 3 }], updated: [], not_updated: [], previous: PREVIOUS });
    }
    if (url.endsWith("/deletefaces")) return jsonResponse({ status: true, deleted_ids: [30], results: [], deleted: [], not_deleted: [] });
    if (url.endsWith("/restore-faces/")) return jsonResponse({ restored_ids: [50], write_error: null });
    if (url.endsWith("/restore-face-labels/")) return jsonResponse({ restored_ids: [10], write_error: null });
    if (url.includes("/faces/review-count/")) return jsonResponse({ suggested: 7 });
    if (url.includes("/faces/incomplete/")) {
      if (url.includes("deleted=true")) return jsonResponse([ALICE]);
      if (url.includes("inferred=true")) return jsonResponse([ALICE, OTHER]);
      return jsonResponse([ALICE, BOB, OTHER]);
    }
    if (url.includes("/faces/?")) {
      const key = url.includes("deleted=true")
        ? "deleted"
        : url.includes("person=0")
          ? "unknown"
          : url.includes("inferred=true")
            ? "suggested"
            : url.includes("person=4")
              ? "bob"
              : "alice";
      counts[key] = (counts[key] ?? 0) + 1;
      const ids: Record<string, number> = { deleted: 50, unknown: 20, suggested: 10, bob: 40, alice: 30 };
      return jsonResponse(facesResponse([{ id: ids[key], face_url: `/media/faces/${ids[key]}.jpg`, person: null }]));
    }
    return jsonResponse({}, 404);
  });
}

function previousOf(id: number) {
  return [{ id, person: null, cluster_person: 3, classification_person: null }];
}

function reviewServer(aliceFaces: number[]) {
  let gate: Promise<void> | null = null;
  let open = () => {};
  const labelled: unknown[] = [];
  const restored: unknown[] = [];
  const live: { groups: (typeof ALICE)[]; groupFetches: number } = { groups: [ALICE, BOB], groupFetches: 0 };
  const client = makeMockClient(async (url, init) => {
    if (url.endsWith("/labelfaces")) {
      const body: unknown = JSON.parse(String(init?.body));
      labelled.push(body);
      const id = aliceFaces[labelled.length - 1] ?? 0;
      const wait = gate;
      gate = null;
      if (wait) await wait;
      return jsonResponse({ status: true, results: [{ id, person: 3 }], updated: [], not_updated: [], previous: previousOf(id) });
    }
    if (url.endsWith("/restore-face-labels/")) {
      restored.push(JSON.parse(String(init?.body)));
      return jsonResponse({ restored_ids: [], write_error: null });
    }
    if (url.includes("/faces/review-count/")) return jsonResponse({ suggested: 1 });
    if (url.includes("/faces/incomplete/")) {
      live.groupFetches += 1;
      return jsonResponse(live.groups);
    }
    if (url.includes("/faces/?")) {
      const ids = url.includes("person=4") ? [41] : aliceFaces;
      return jsonResponse(facesResponse(ids.map((id) => ({ id, face_url: `/media/faces/${id}.jpg`, person: null }))));
    }
    return jsonResponse({}, 404);
  });
  const holdNext = () => {
    gate = new Promise<void>((resolve) => {
      open = resolve;
    });
  };
  const release = () => open();
  return { live, labelled, restored, holdNext, release, client };
}

async function startReview(getByTestId: Awaited<ReturnType<typeof renderWithDb>>["getByTestId"]) {
  await waitFor(() => expect(getByTestId("faces-review-start")).toBeTruthy());
  await waitFor(() => expect(getByTestId("face-accept-10")).toBeTruthy());
  fireEvent.press(getByTestId("faces-review-start"));
  await settleDb();
  expect(getByTestId("face-review-question")).toHaveTextContent("Is this Alice?");
}

function confirmButton(alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>): AlertButton {
  const buttons = alert.mock.calls.at(-1)?.[2] ?? [];
  return defined(buttons.find((b) => b.style === "destructive"), "the confirm button");
}

describe("faceImageUrl", () => {
  it("prepends the server origin to a relative path", () => {
    expect(faceImageUrl("https://s.local", { face_url: "/media/faces/1.jpg", image: null })).toBe(
      "https://s.local/media/faces/1.jpg"
    );
  });
  it("passes absolute URLs through and handles missing paths", () => {
    expect(faceImageUrl("https://s.local", { face_url: "https://cdn/x.jpg", image: null })).toBe("https://cdn/x.jpg");
    expect(faceImageUrl("https://s.local", { face_url: null, image: null })).toBeNull();
  });
});

describe("FaceTaggingScreen", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    useToastStore.setState({ toasts: [] });
    globalThis.__mockNetworkConnected = true;
  });
  afterEach(() => {
    t.close();
    jest.restoreAllMocks();
  });

  it("accepts a suggested face with its person's name", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, server(sent));

    await waitFor(() => expect(getByTestId("face-accept-10")).toBeTruthy());
    fireEvent.press(getByTestId("face-accept-10"));
    await settleDb();

    await waitFor(() => expect(sent).toEqual([{ url: "/labelfaces", body: { face_ids: [10], person_name: "Alice" } }]));
  });

  it("reloads the suggested faces after accepting one", async () => {
    const counts: Record<string, number> = {};
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, server([], counts));

    await waitFor(() => expect(getByTestId("face-accept-10")).toBeTruthy());
    expect(counts.suggested).toBe(1);
    fireEvent.press(getByTestId("face-accept-10"));
    await settleDb();

    await waitFor(() => expect(counts.suggested).toBe(2));
  });

  it("shows how many suggestions wait for review", async () => {
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, server());
    await waitFor(() => expect(getByTestId("faces-review-count")).toHaveTextContent("7"));
  });

  it("assigns a new name to selected unknown faces", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, server(sent));

    fireEvent.press(getByTestId("faces-tab-unknown"));
    await settleDb();
    await waitFor(() => expect(getByTestId("face-20")).toBeTruthy());

    fireEvent.press(getByTestId("face-20"));
    await settleDb();
    fireEvent.press(getByTestId("faces-assign"));
    await settleDb();
    fireEvent.changeText(getByTestId("assign-name-input"), "Bob");
    await settleDb();
    fireEvent.press(getByTestId("assign-name-create"));
    await settleDb();

    await waitFor(() => expect(sent).toEqual([{ url: "/labelfaces", body: { face_ids: [20], person_name: "Bob" } }]));
  });

  it("opens the Named tab on one person's faces and sends a face away from them", async () => {
    const sent: Sent[] = [];
    const { getByTestId, queryByTestId } = await renderWithDb(
      <FaceTaggingScreen initialTab="labeled" initialPerson={4} />,
      t.db,
      server(sent)
    );

    await waitFor(() => expect(getByTestId("face-40")).toBeTruthy());
    expect(getByTestId("faces-person-3")).toBeTruthy();
    expect(queryByTestId("faces-person-0")).toBeNull();

    fireEvent.press(getByTestId("face-40"));
    await settleDb();
    expect(getByTestId("faces-reject")).toHaveTextContent("Not Bob");
    fireEvent.press(getByTestId("faces-reject"));
    await settleDb();

    await waitFor(() =>
      expect(sent).toEqual([{ url: "/labelfaces", body: { face_ids: [40], person_name: "Unknown - Other" } }])
    );
  });

  it("deletes selected faces after confirming", async () => {
    const sent: Sent[] = [];
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen initialTab="labeled" />, t.db, server(sent));

    await waitFor(() => expect(getByTestId("face-30")).toBeTruthy());
    fireEvent.press(getByTestId("face-30"));
    await settleDb();
    fireEvent.press(getByTestId("faces-delete"));
    await settleDb();
    expect(alert.mock.calls.at(-1)?.[0]).toBe("Delete 1 face?");
    expect(sent).toEqual([]);
    await act(async () => confirmButton(alert).onPress?.());

    await waitFor(() => expect(sent).toEqual([{ url: "/deletefaces", body: { face_ids: [30] } }]));
    expect(useToastStore.getState().toasts.map((toast) => toast.message)).toContain("1 face deleted");
  });

  it("restores deleted faces from the Deleted tab", async () => {
    const sent: Sent[] = [];
    const { getByTestId, queryByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, server(sent));

    fireEvent.press(getByTestId("faces-tab-deleted"));
    await settleDb();
    await waitFor(() => expect(getByTestId("face-50")).toBeTruthy());
    fireEvent.press(getByTestId("face-50"));
    await settleDb();
    expect(queryByTestId("faces-delete")).toBeNull();
    fireEvent.press(getByTestId("faces-restore"));
    await settleDb();

    await waitFor(() => expect(sent).toEqual([{ url: "/restore-faces/", body: { face_ids: [50] } }]));
  });

  it("reviews the suggestions one at a time and undoes the last answer", async () => {
    const sent: Sent[] = [];
    const { getByTestId, queryByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, server(sent));

    await waitFor(() => expect(getByTestId("faces-review-start")).toBeTruthy());
    fireEvent.press(getByTestId("faces-review-start"));
    await settleDb();
    expect(getByTestId("face-review-question")).toHaveTextContent("Is this Alice?");
    expect(getByTestId("face-review-position")).toHaveTextContent("1 of 1");

    fireEvent.press(getByTestId("face-review-confirm"));
    await settleDb();
    await waitFor(() => expect(getByTestId("face-review-done")).toBeTruthy());
    await waitFor(() => expect(getByTestId("face-review-undo").props.accessibilityState).toHaveProperty("disabled", false));

    fireEvent.press(getByTestId("face-review-undo"));
    await settleDb();
    await waitFor(() => expect(getByTestId("face-review-face-10")).toBeTruthy());
    expect(sent).toEqual([
      { url: "/labelfaces", body: { face_ids: [10], person_name: "Alice" } },
      { url: "/restore-face-labels/", body: { faces: PREVIOUS, labelled_as: 3 } },
    ]);

    fireEvent.press(getByTestId("face-review-skip"));
    await settleDb();
    fireEvent.press(getByTestId("face-review-finish"));
    await settleDb();
    await waitFor(() => expect(queryByTestId("face-review")).toBeNull());
  });

  it("keeps the review's close button below the status bar", async () => {
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, server());

    await waitFor(() => expect(getByTestId("faces-review-start")).toBeTruthy());
    fireEvent.press(getByTestId("faces-review-start"));
    await settleDb();
    expect(getByTestId("face-review")).toHaveStyle({ paddingTop: 47 + 16, paddingBottom: 34 + 16 });
  });

  it("ends the review when the reviewed person leaves the list instead of moving on to someone else", async () => {
    const review = reviewServer([10]);
    const { getByTestId, queryByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, review.client);
    await startReview(getByTestId);

    review.live.groups = [BOB];
    fireEvent.press(getByTestId("face-review-confirm"));
    await settleDb();
    await waitFor(() => expect(review.live.groupFetches).toBeGreaterThan(1));
    await waitFor(() => expect(getByTestId("faces-person-4")).toBeTruthy());
    await settleDb();

    expect(getByTestId("face-review-finish")).toBeTruthy();
    expect(queryByTestId("face-review-face-41")).toBeNull();
    expect(review.labelled).toEqual([{ face_ids: [10], person_name: "Alice" }]);
  });

  it("answers a face once when its button is pressed twice", async () => {
    const review = reviewServer([10, 11]);
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, review.client);
    await startReview(getByTestId);

    const confirm = getByTestId("face-review-confirm");
    act(() => {
      fireEvent.press(confirm);
      fireEvent.press(confirm);
    });
    await settleDb();

    expect(getByTestId("face-review-position")).toHaveTextContent("2 of 2");
    expect(getByTestId("face-review-face-11")).toBeTruthy();
    await waitFor(() => expect(review.labelled).toEqual([{ face_ids: [10], person_name: "Alice" }]));
  });

  it("undoes the newest answer even when an older one finishes later", async () => {
    const review = reviewServer([10, 11]);
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, review.client);
    await startReview(getByTestId);

    review.holdNext();
    fireEvent.press(getByTestId("face-review-confirm"));
    await settleDb();
    fireEvent.press(getByTestId("face-review-confirm"));
    await settleDb();
    await waitFor(() => expect(review.labelled).toHaveLength(2));
    await act(async () => review.release());
    await settleDb();
    await waitFor(() => expect(useToastStore.getState().toasts.filter((toast) => toast.message === "Assigned to Alice")).toHaveLength(2));

    await waitFor(() => expect(getByTestId("face-review-undo").props.accessibilityState).toHaveProperty("disabled", false));
    fireEvent.press(getByTestId("face-review-undo"));
    await settleDb();

    await waitFor(() => expect(review.restored).toEqual([{ faces: previousOf(11), labelled_as: 3 }]));
    await waitFor(() => expect(getByTestId("face-review-face-11")).toBeTruthy());
  });

  it("shows an offline state when disconnected", async () => {
    globalThis.__mockNetworkConnected = false;
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, server());
    await waitFor(() => expect(getByTestId("faces-offline")).toBeTruthy());
  });
});
