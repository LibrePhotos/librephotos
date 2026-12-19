import { fireEvent, waitFor } from "@testing-library/react-native";
import { sql } from "drizzle-orm";
import { SettingsScreen } from "./SettingsScreen";
import { AdvancedSettingsScreen } from "./AdvancedSettingsScreen";
import { renderWithDb, makeMockClient, jsonResponse, mockRouter, settleDb } from "@/test/test-utils";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import { tokenStorage } from "@/lib/tokenStorage";
import { getMemoriesNotifPrefs, setMemoriesNotifPrefs } from "@librephotos/local-db";
import { rescheduleMemoriesReminders } from "@/features/memories/reminders";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";
import type { ApiClient } from "@librephotos/api-client";

// Avoid pulling the expo-native sync chain (and real network) into the test.
jest.mock("@/sync/run", () => ({ runSync: jest.fn<void, unknown[]>() }));
jest.mock("@/features/memories/reminders", () => ({
  rescheduleMemoriesReminders: jest.fn(async () => true),
}));
let mockRenewalClient: ApiClient | undefined;
jest.mock("@/lib/apiClient", () => ({
  ...jest.requireActual<typeof import("@/lib/apiClient")>("@/lib/apiClient"),
  renewalApiClient: () => mockRenewalClient,
}));

function client(onPatch?: (body: unknown) => void, signInStatus = 200, user: object = {}) {
  return makeMockClient(async (url, init) => {
    if (url.includes("/user/1/") && init?.method === "PATCH") {
      onPatch?.(JSON.parse(String(init.body)));
      return jsonResponse({ ...SELF_USER, ...user, favorite_min_rating: 2 });
    }
    if (url.includes("/user/1/")) return jsonResponse({ ...SELF_USER, ...user, favorite_min_rating: 4 });
    if (url.includes("/auth/token/obtain/")) return jsonResponse({ access: "new-access", refresh: "new-refresh" }, signInStatus);
    return jsonResponse({}, 404);
  });
}

describe("SettingsScreen", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    useSettingsStore.setState({ theme: "system", locale: "en", thumbCapBytes: 2 * 1024 * 1024 * 1024 });
    globalThis.__mockNetworkConnected = true;
  });
  afterEach(() => t.close());

  it("switches the theme preference", async () => {
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client());
    fireEvent.press(getByTestId("theme-dark"));
    await settleDb();
    expect(useSettingsStore.getState().theme).toBe("dark");
  });

  it("lists only the languages the app has a translation for", async () => {
    const { getByTestId, queryByTestId } = await renderWithDb(<SettingsScreen />, t.db, client());
    fireEvent.press(getByTestId("settings-language"));
    await settleDb();
    await waitFor(() => expect(getByTestId("language-en")).toBeTruthy());
    expect(getByTestId("language-de")).toBeTruthy();
    expect(getByTestId("language-fr")).toBeTruthy();
    expect(queryByTestId("language-it")).toBeNull();
    expect(getByTestId("language-note")).toBeTruthy();
    fireEvent.press(getByTestId("language-de"));
    await settleDb();
    expect(useSettingsStore.getState().locale).toBe("de");
    fireEvent.press(getByTestId("settings-language"));
    await settleDb();
    fireEvent.press(getByTestId("language-en"));
    await settleDb();
    expect(useSettingsStore.getState().locale).toBe("en");
  });

  it("saves the rating style, search and sharing preferences on the server", async () => {
    const patches: unknown[] = [];
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client((body) => patches.push(body)));
    await waitFor(() => expect(getByTestId("rating-style-stars")).toBeTruthy());
    fireEvent.press(getByTestId("rating-style-stars"));
    await waitFor(() => expect(patches).toEqual([{ rating_mode: "stars" }]));
    await waitFor(() => expect(getByTestId("toggle-share-people-names")).not.toBeDisabled());
    fireEvent(getByTestId("toggle-share-people-names"), "valueChange", true);
    await waitFor(() => expect(patches).toContainEqual({ share_people_names: true }));
  });

  it("opens the advanced preferences and the sync details from their rows", async () => {
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client());
    await waitFor(() => expect(getByTestId("settings-advanced")).toBeTruthy());
    fireEvent.press(getByTestId("settings-advanced"));
    expect(mockRouter().push).toHaveBeenCalledWith("/profile/advanced");
    fireEvent.press(getByTestId("settings-sync"));
    expect(mockRouter().push).toHaveBeenCalledWith("/profile/sync");
  });

  it("saves the slideshow time on the server from its sheet", async () => {
    const patches: unknown[] = [];
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client((body) => patches.push(body)));
    await waitFor(() => expect(getByTestId("slideshow-interval-value")).toHaveTextContent("5 s"));
    fireEvent.press(getByTestId("slideshow-interval"));
    fireEvent.press(getByTestId("slideshow-interval-10"));
    await waitFor(() => expect(patches).toEqual([{ slideshow_interval: 10 }]));
  });

  it("offers the what's new switch when the server remembers it", async () => {
    const patches: unknown[] = [];
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client((body) => patches.push(body), 200, { show_whats_new: true }));
    await waitFor(() => expect(getByTestId("toggle-show-whats-new")).toBeTruthy());
    fireEvent(getByTestId("toggle-show-whats-new"), "valueChange", false);
    await waitFor(() => expect(patches).toEqual([{ show_whats_new: false }]));
  });

  it("saves the memories strip switch, the same setting as on the web", async () => {
    const patches: unknown[] = [];
    const { getByTestId } = await renderWithDb(
      <SettingsScreen />,
      t.db,
      client((body) => patches.push(body), 200, { show_memories_in_timeline: true })
    );
    await waitFor(() => expect(getByTestId("toggle-show-memories-in-timeline")).toHaveProp("value", true));
    fireEvent(getByTestId("toggle-show-memories-in-timeline"), "valueChange", false);
    expect(getByTestId("toggle-show-memories-in-timeline")).toHaveProp("value", false);
    await waitFor(() => expect(patches).toEqual([{ show_memories_in_timeline: false }]));
  });

  it("sets the thumb cache cap and clears the cache", async () => {
    await t.db.run(
      sql`INSERT INTO thumb_cache (photo_id, file_path, size_bytes, last_used) VALUES ('p', '/x', 1000, 1)`
    );
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client());
    fireEvent.press(getByTestId("cap-5"));
    await settleDb();
    expect(useSettingsStore.getState().thumbCapBytes).toBe(5 * 1024 * 1024 * 1024);

    fireEvent.press(getByTestId("clear-cache"));

    await settleDb();
    const row = await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM thumb_cache`);
    expect(row.c).toBe(0);
  });

  it("opens the backup screen from one row that says whether backup is on", async () => {
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client());
    await waitFor(() => expect(getByTestId("settings-backup")).toHaveTextContent("BackupOff"));
    fireEvent.press(getByTestId("settings-backup"));
    expect(mockRouter().push).toHaveBeenCalledWith("/profile/backup");
  });

  it("shows the favorite threshold only for star ratings", async () => {
    const { getByTestId, queryByTestId } = await renderWithDb(<SettingsScreen />, t.db, client(undefined, 200, { rating_mode: "favorite" }));
    await waitFor(() => expect(getByTestId("rating-style-favorite")).toBeTruthy());
    expect(queryByTestId("fav-rating-2")).toBeNull();
  });

  it("patches favorite_min_rating on the server", async () => {
    let body: unknown;
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client((b) => (body = b), 200, { rating_mode: "stars" }));
    await waitFor(() => expect(getByTestId("fav-rating-2")).toBeTruthy());
    fireEvent.press(getByTestId("fav-rating-2"));
    await settleDb();
    await waitFor(() => expect(body).toEqual({ favorite_min_rating: 2 }));
  });

  it("keeps the password change in an Account card, as the web does", async () => {
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client());
    const card = getByTestId("settings-account");
    expect(card).toHaveTextContent(/^Account/);
    expect(card).toHaveTextContent(/Change password/);
  });

  it("changes the password with the current one and signs in again with the new one", async () => {
    let body: unknown;
    const onLoggedIn = jest.fn<Promise<void>, [string, string]>(async () => {});
    useAuthStore.setState({ onLoggedIn });
    const api = client((b) => (body = b));
    mockRenewalClient = api;
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, api);
    fireEvent.press(getByTestId("change-password"));
    await settleDb();
    fireEvent.changeText(getByTestId("current-password-prompt-input"), "oldsecret");
    fireEvent.press(getByTestId("current-password-prompt-submit"));
    await settleDb();
    fireEvent.changeText(getByTestId("password-prompt-input"), "newsecret");
    await settleDb();
    fireEvent.press(getByTestId("password-prompt-submit"));
    await settleDb();
    await waitFor(() => expect(body).toEqual({ password: "newsecret", current_password: "oldsecret" }));
    await waitFor(() => expect(onLoggedIn).toHaveBeenCalledWith("new-access", "new-refresh"));
  });

  it("asks to sign in again when the new sign-in fails after the password changed", async () => {
    const onLoggedOut = jest.fn<void, []>();
    useAuthStore.setState({ onLoggedOut });
    const api = client(undefined, 401);
    mockRenewalClient = api;
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, api);
    fireEvent.press(getByTestId("change-password"));
    await settleDb();
    fireEvent.changeText(getByTestId("current-password-prompt-input"), "oldsecret");
    fireEvent.press(getByTestId("current-password-prompt-submit"));
    await settleDb();
    fireEvent.changeText(getByTestId("password-prompt-input"), "newsecret");
    fireEvent.press(getByTestId("password-prompt-submit"));
    await settleDb();
    await waitFor(() => expect(onLoggedOut).toHaveBeenCalled());
    expect(useToastStore.getState().toasts.map((toast) => toast.message)).toContain(
      "Password changed, please sign in again"
    );
  });

  it("does not sign in again when a logout came during the password change", async () => {
    const onLoggedIn = jest.fn<Promise<void>, [string, string]>(async () => {});
    useAuthStore.setState({ onLoggedIn });
    await tokenStorage.setTokens("old-access", "old-refresh");
    let answerSignIn: (response: Response) => void = () => {};
    const signInAnswered = new Promise<Response>((resolve) => {
      answerSignIn = resolve;
    });
    let signInSent: () => void = () => {};
    const signInStarted = new Promise<void>((resolve) => {
      signInSent = resolve;
    });
    const api = makeMockClient(async (url, init) => {
      if (url.includes("/user/1/") && init?.method === "PATCH") return jsonResponse(SELF_USER);
      if (url.includes("/user/1/")) return jsonResponse(SELF_USER);
      if (url.includes("/auth/token/obtain/")) {
        signInSent();
        return signInAnswered;
      }
      return jsonResponse({}, 404);
    });
    mockRenewalClient = api;
    const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, api);
    fireEvent.press(getByTestId("change-password"));
    await settleDb();
    fireEvent.changeText(getByTestId("current-password-prompt-input"), "oldsecret");
    fireEvent.press(getByTestId("current-password-prompt-submit"));
    await settleDb();
    fireEvent.changeText(getByTestId("password-prompt-input"), "newsecret");
    fireEvent.press(getByTestId("password-prompt-submit"));
    await signInStarted;

    await tokenStorage.logOutTokens();
    answerSignIn(jsonResponse({ access: "new-access", refresh: "new-refresh" }));
    await settleDb();

    expect(onLoggedIn).not.toHaveBeenCalled();
    expect(await tokenStorage.getRefreshToken()).toBeNull();
  });

  describe("memories reminder (#2746)", () => {
    beforeEach(() => jest.mocked(rescheduleMemoriesReminders).mockClear());

    it("turning it on plans the reminders, asking for the permission", async () => {
      const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client());
      fireEvent(getByTestId("toggle-memories-notif"), "valueChange", true);
      await settleDb();
      await waitFor(() =>
        expect(rescheduleMemoriesReminders).toHaveBeenCalledWith(t.db, { requestPermission: true })
      );
      expect((await getMemoriesNotifPrefs(t.db)).enabled).toBe(true);
    });

    it("turns it back off when the permission is refused", async () => {
      jest.mocked(rescheduleMemoriesReminders).mockResolvedValueOnce(false);
      const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client());
      fireEvent(getByTestId("toggle-memories-notif"), "valueChange", true);
      await settleDb();
      await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
      expect((await getMemoriesNotifPrefs(t.db)).enabled).toBe(false);
    });

    it("plans again for a new time and a new language", async () => {
      await setMemoriesNotifPrefs(t.db, { enabled: true });
      const { getByTestId } = await renderWithDb(<SettingsScreen />, t.db, client());
      fireEvent.press(getByTestId("memories-notif-time"));
      await settleDb();
      fireEvent.changeText(getByTestId("reminder-time-prompt-input"), "18:30");
      await settleDb();
      fireEvent.press(getByTestId("reminder-time-prompt-submit"));
      await settleDb();
      await waitFor(() => expect(rescheduleMemoriesReminders).toHaveBeenCalledWith(t.db));
      expect(await getMemoriesNotifPrefs(t.db)).toMatchObject({ hour: 18, minute: 30 });

      jest.mocked(rescheduleMemoriesReminders).mockClear();
      fireEvent.press(getByTestId("settings-language"));
      await settleDb();
      await waitFor(() => expect(getByTestId("language-en")).toBeTruthy());
      fireEvent.press(getByTestId("language-en"));
      await settleDb();
      await waitFor(() => expect(rescheduleMemoriesReminders).toHaveBeenCalledWith(t.db));
    });
  });
});

describe("AdvancedSettingsScreen", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    useAuthStore.setState({ userId: 1 });
    useToastStore.setState({ toasts: [] });
    globalThis.__mockNetworkConnected = true;
  });
  afterEach(() => t.close());

  it("saves things, visual matches and duplicates from value rows", async () => {
    const patches: unknown[] = [];
    const { getByTestId } = await renderWithDb(<AdvancedSettingsScreen />, t.db, client((body) => patches.push(body)));
    await waitFor(() => expect(getByTestId("semantic-topk")).not.toBeDisabled());
    fireEvent.press(getByTestId("semantic-topk"));
    fireEvent.press(getByTestId("semantic-topk-50"));
    await waitFor(() => expect(patches).toContainEqual({ semantic_search_topk: 50 }));
    await waitFor(() => expect(getByTestId("things-confidence")).not.toBeDisabled());
    fireEvent.press(getByTestId("things-confidence"));
    fireEvent.press(getByTestId("things-confidence-0.1"));
    await waitFor(() => expect(patches).toContainEqual({ confidence: 0.1 }));
    await waitFor(() => expect(getByTestId("duplicate-sensitivity")).not.toBeDisabled());
    fireEvent.press(getByTestId("duplicate-sensitivity"));
    fireEvent.press(getByTestId("duplicate-sensitivity-loose"));
    await waitFor(() => expect(patches).toContainEqual({ duplicate_sensitivity: "loose" }));
  });
});
