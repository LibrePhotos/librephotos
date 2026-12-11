import { fireEvent, waitFor } from "@testing-library/react-native";
import { ProfileScreen, shortHost } from "./ProfileScreen";
import { renderWithDb, makeMockClient, jsonResponse, mockRouter } from "@/test/test-utils";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { claimNextJob, enqueueJob, failJob } from "@/sync/jobs/queue";
import { MAX_JOB_ATTEMPTS } from "@/sync/jobs/types";
import { defined } from "@/test/defined";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";

function client(isSuperuser: boolean) {
  return makeMockClient(async (url) => {
    if (url.includes("/user/1/")) return jsonResponse({ ...SELF_USER, is_superuser: isSuperuser });
    return jsonResponse({}, 404);
  });
}

describe("ProfileScreen", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    useAuthStore.setState({ userId: 1 });
    useSettingsStore.setState({ serverUrl: "https://demo.local" });
  });
  afterEach(() => t.close());

  it("renders identity, stats, and navigation rows", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p1", imageHash: "h1" })]);
    const { getByTestId } = await renderWithDb(<ProfileScreen />, t.db, client(false));

    await waitFor(() => {
      expect(getByTestId("profile-username")).toBeTruthy();
      expect(getByTestId("stats-card")).toBeTruthy();
      expect(getByTestId("profile-settings-link")).toBeTruthy();
      expect(getByTestId("profile-faces-link")).toBeTruthy();
    });
  });

  it("opens the library for every user and the profile editor from the header", async () => {
    const { getByTestId } = await renderWithDb(<ProfileScreen />, t.db, client(false));
    await waitFor(() => expect(getByTestId("profile-library-link")).toBeTruthy());
    fireEvent.press(getByTestId("profile-library-link"));
    expect(mockRouter().push).toHaveBeenCalledWith("/profile/library");
    fireEvent.press(getByTestId("profile-edit-link"));
    expect(mockRouter().push).toHaveBeenCalledWith("/profile/edit");
  });

  it("shows placeholders instead of zeros until the stats are read, and opens people from People", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p1", imageHash: "h1" })]);
    const { getByTestId, queryByTestId } = await renderWithDb(<ProfileScreen />, t.db, client(false));
    await waitFor(() => expect(queryByTestId("stat-photos-loading")).toBeNull());
    expect(getByTestId("stat-photos")).toHaveTextContent("1Photos");
    fireEvent.press(getByTestId("stat-people"));
    expect(mockRouter().push).toHaveBeenCalledWith("/albums/people/all");
  });

  it("lists sync only when something failed, counting each kind of problem once", async () => {
    const { getByTestId, queryByTestId } = await renderWithDb(<ProfileScreen />, t.db, client(false));
    await waitFor(() => expect(getByTestId("profile-about-link")).toBeTruthy());
    expect(queryByTestId("sync-status-link")).toBeNull();
    for (const page of [1, 2]) {
      await enqueueJob(t.db, { kind: "remote_delta", payload: { entity: "photo", page } });
      const job = defined(await claimNextJob(t.db, 1_000));
      await failJob(t.db, { id: job.id, attempts: MAX_JOB_ATTEMPTS }, "Network request failed", 1_000);
    }
    const again = await renderWithDb(<ProfileScreen />, t.db, client(false));
    await waitFor(() => expect(again.getByTestId("sync-status-link")).toHaveTextContent("Sync1"));
  });

  it("opens what's new from the account screen", async () => {
    const { getByTestId } = await renderWithDb(<ProfileScreen />, t.db, client(false));
    fireEvent.press(getByTestId("profile-whats-new-link"));
    await waitFor(() => expect(getByTestId("whats-new")).toBeTruthy());
    fireEvent.press(getByTestId("whats-new-close"));
  });
});

describe("shortHost", () => {
  it("drops the scheme and a default port", () => {
    expect(shortHost("https://photos.example.org")).toBe("photos.example.org");
    expect(shortHost("https://photos.example.org:443/")).toBe("photos.example.org");
    expect(shortHost("http://10.0.2.2:8000")).toBe("10.0.2.2:8000");
    expect(shortHost("http://nas.local:80")).toBe("nas.local");
  });
});
