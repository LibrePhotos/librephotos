import { Alert, type AlertButton } from "react-native";
import { fireEvent, waitFor } from "@testing-library/react-native";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { NameSuggestion } from "@librephotos/api-client";
import { FaceTaggingScreen } from "./FaceTaggingScreen";
import { jsonResponse, makeMockClient, renderWithDb, settleDb } from "@/test/test-utils";
import { useToastStore } from "@/stores/toasts";
import { defined } from "@/test/defined";

const ANNA = { id: 1, username: "anna", first_name: "Anna", last_name: "Keller" };
const ALICE = { id: 3, name: "Alice", kind: "USER", face_count: 1 };
const GERDA: NameSuggestion = { id: 40, name: "Gerda", from: ANNA, face_count: 6, existing_person: null };
const PREVIOUS = [
  { id: 60, person: null, cluster_person: null, classification_person: null },
  { id: 61, person: null, cluster_person: null, classification_person: null },
];

type Sent = { url: string; body: unknown };

function face(id: number) {
  return { id, face_url: `/media/faces/${id}.jpg`, person: null };
}

function server(options: { card?: NameSuggestion; taken?: boolean } = {}) {
  const sent: Sent[] = [];
  const reads: string[] = [];
  const card = options.card ?? GERDA;
  let taken = options.taken ?? false;
  const client = makeMockClient(async (url, init) => {
    const path = url.replace(/^https:\/\/test\.local(\/api)?/, "");
    if ((init?.method ?? "GET") === "POST") {
      const body: unknown = JSON.parse(String(init?.body));
      sent.push({ url: path, body });
      if (path.endsWith("/accept/")) {
        if (taken) {
          taken = false;
          const errors = [{ field: "name", message: "taken", code: "name_taken", existing_person: { id: 7, name: "Gerda" } }];
          return jsonResponse({ errors }, 409);
        }
        return jsonResponse({ person: { id: 9, name: "Gerda" }, face_ids: [60, 61], previous: PREVIOUS });
      }
      if (path.endsWith("/reject/")) return jsonResponse({ face_ids: [60] });
      if (path.endsWith("/restore/")) return jsonResponse({ face_ids: [60] });
      if (path.endsWith("/restore-face-labels/")) return jsonResponse({ restored_ids: [60, 61], write_error: null });
      return jsonResponse({}, 404);
    }
    reads.push(path);
    if (path.startsWith("/faces/name-suggestions/")) return jsonResponse({ results: [card] });
    if (path.startsWith("/faces/review-count/")) return jsonResponse({ suggested: 7 });
    if (path.startsWith("/faces/incomplete/")) return jsonResponse([ALICE]);
    if (path.startsWith("/faces/?")) {
      const ids = path.includes("suggested_name=40") ? [60, 61] : [10];
      return jsonResponse({ count: ids.length, next: null, previous: null, results: ids.map(face) });
    }
    return jsonResponse({}, 404);
  });
  return { client, sent, reads };
}

function pressAlertButton(alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>, text: string) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  defined(defined(buttons.find((button) => button.text === text), text).onPress, `${text} action`)();
}

describe("names someone shares, on the phone", () => {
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

  it("shows the card first and counts its faces with the suggestions", async () => {
    const { client, reads } = server();
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, client);

    await waitFor(() => expect(getByTestId("face-60")).toBeTruthy());
    expect(getByTestId("faces-shared-40")).toHaveTextContent("Gerda? · 6");
    expect(getByTestId("shared-name-source")).toHaveTextContent("6 faces · Anna");
    expect(reads.find((path) => path.startsWith("/faces/review-count/"))).toContain("shared_names=true");
    expect(reads.find((path) => path.startsWith("/faces/incomplete/"))).toContain("shared_names=true");

    fireEvent.press(getByTestId("faces-person-3"));
    await settleDb();
    await waitFor(() => expect(getByTestId("face-10")).toBeTruthy());
    expect(reads.find((path) => path.includes("person=3"))).toContain("shared_names=true");
  });

  it("says Yes with the name it shows, and Undo gives the faces back", async () => {
    const { client, sent } = server();
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, client);

    await waitFor(() => expect(getByTestId("face-60")).toBeTruthy());
    fireEvent.press(getByTestId("shared-name-yes"));
    await settleDb();

    await waitFor(() => expect(getByTestId("shared-name-outcome")).toHaveTextContent("Gerda · 2 faces", { exact: false }));
    expect(sent[0]).toEqual({
      url: "/faces/name-suggestions/40/accept/",
      body: { face_ids: [60, 61], name: "Gerda", analysis_method: "clustering", min_confidence: 0.7 },
    });

    fireEvent.press(getByTestId("shared-name-undo"));
    await settleDb();
    await waitFor(() =>
      expect(sent[1]).toEqual({ url: "/restore-face-labels/", body: { faces: PREVIOUS, labelled_as: 9 } })
    );
  });

  it("asks before it names the faces after a person the user already has", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { client, sent } = server({ card: { ...GERDA, existing_person: { id: 7, name: "Gerda" } } });
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, client);

    await waitFor(() => expect(getByTestId("face-60")).toBeTruthy());
    fireEvent.press(getByTestId("shared-name-yes"));
    expect(alert.mock.calls.at(-1)?.[0]).toBe("You already have someone called Gerda");
    expect(sent).toEqual([]);

    pressAlertButton(alert, "Same person");
    await settleDb();
    await waitFor(() => expect(sent[0]?.body).toMatchObject({ face_ids: [60, 61], person_id: 7 }));
  });

  it("asks when the server finds the name taken meanwhile", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { client, sent } = server({ taken: true });
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, client);

    await waitFor(() => expect(getByTestId("face-60")).toBeTruthy());
    fireEvent.press(getByTestId("shared-name-yes"));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(sent[0]?.body).toMatchObject({ name: "Gerda" });

    pressAlertButton(alert, "Same person");
    await settleDb();
    await waitFor(() => expect(sent[1]?.body).toMatchObject({ person_id: 7 }));
  });

  it("says No to one face and takes it back", async () => {
    const { client, sent } = server();
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, client);

    await waitFor(() => expect(getByTestId("face-reject-60")).toBeTruthy());
    fireEvent.press(getByTestId("face-reject-60"));
    await settleDb();
    await waitFor(() => expect(getByTestId("shared-name-outcome")).toHaveTextContent("Not Gerda · 1 face", { exact: false }));
    expect(sent[0]).toEqual({
      url: "/faces/name-suggestions/40/reject/",
      body: { face_ids: [60], analysis_method: "clustering", min_confidence: 0.7 },
    });

    fireEvent.press(getByTestId("shared-name-undo"));
    await settleDb();
    await waitFor(() => expect(sent[1]).toEqual({ url: "/faces/name-suggestions/40/restore/", body: { face_ids: [60] } }));
  });

  it("names the faces of a card with another name", async () => {
    const { client, sent } = server();
    const { getByTestId } = await renderWithDb(<FaceTaggingScreen />, t.db, client);

    await waitFor(() => expect(getByTestId("face-60")).toBeTruthy());
    fireEvent.press(getByTestId("shared-name-rename"));
    await settleDb();
    fireEvent.changeText(getByTestId("assign-name-input"), "Oma");
    await settleDb();
    fireEvent.press(getByTestId("assign-name-create"));
    await settleDb();

    await waitFor(() => expect(sent[0]?.body).toMatchObject({ face_ids: [60, 61], name: "Oma" }));
  });
});
