import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { localDataAccount, logoutPending, markLogoutPending } from "@librephotos/local-db";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { resumeStoredSession } from "@/features/auth/session";

const mockSecure = new Map<string, string>();
const mockSecureRefused = new Set<string>();
const mockForgotten: string[] = [];
const mockFiles = { fail: false };
const mockDb: { current: TestDb | null } = { current: null };
const mockStates: (string | undefined)[][] = [];
const mockNoteState = () =>
  void mockStates.push(["serverUrl", "access", "refresh"].map((key) => mockSecure.get(`librephotos.${key}`)));

jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockSecure.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    if (mockSecureRefused.has(key)) throw new Error("keychain locked");
    mockSecure.set(key, value);
    mockNoteState();
  },
  deleteItemAsync: async (key: string) => {
    mockSecure.delete(key);
    mockNoteState();
  },
}));
jest.mock("expo-image", () => ({
  Image: {
    clearDiskCache: async () => void mockForgotten.push("image disk cache"),
    clearMemoryCache: async () => void mockForgotten.push("image memory cache"),
  },
}));
jest.mock("@/sync/thumb-prefetch", () => ({
  deleteThumbFiles: async () => {
    mockForgotten.push("thumb files");
    if (mockFiles.fail) throw new Error("file system busy");
  },
}));
jest.mock("@/db/client", () => ({
  openDb: async () => {
    if (!mockDb.current) throw new Error("no test database");
    return { db: mockDb.current.db };
  },
}));

function token(claims: object): string {
  return `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
}

async function refuseLogoutMarker(t: TestDb): Promise<void> {
  await t.db.run(
    sql.raw(
      "CREATE TRIGGER refuse_logout_marker BEFORE INSERT ON app_meta WHEN NEW.key = 'logout_pending' BEGIN SELECT RAISE(ABORT, 'disk full'); END"
    )
  );
}

async function outboxRows(t: TestDb): Promise<number> {
  return (await t.db.get<{ n: number }>(sql`SELECT COUNT(*) AS n FROM outbox`)).n;
}

describe("the mobile session against the local data", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    mockDb.current = t;
    mockSecure.clear();
    mockSecureRefused.clear();
    mockForgotten.length = 0;
    mockFiles.fail = false;
    useSettingsStore.getState().setServerUrl("https://a.example");
    await useAuthStore.getState().onLoggedIn(token({ user_id: 7 }), "refresh-7");
    await t.db.run(sql`INSERT INTO outbox (created_at, kind, payload) VALUES (1, 'favorite', '{}')`);
  });
  afterEach(() => {
    mockDb.current = null;
    t.close();
  });

  it("signs in only for this account's data", async () => {
    expect(await localDataAccount(t.db)).toBe("7@https://a.example");
    expect(mockSecure.get("librephotos.refresh")).toBe("refresh-7");
    expect(useAuthStore.getState()).toMatchObject({ status: "authenticated", userId: 7 });
  });

  it("never stores one server's tokens next to another's address, whenever the sign-in is cut off", async () => {
    const old = token({ user_id: 7 });
    const next = token({ user_id: 8 });
    mockStates.length = 0;

    await useAuthStore.getState().onLoggedIn(next, "refresh-8", "https://b.example");

    const owners: Record<string, string> = {
      [old]: "https://a.example",
      "refresh-7": "https://a.example",
      [next]: "https://b.example",
      "refresh-8": "https://b.example",
    };
    const mixed = mockStates.filter(([url, ...tokens]) => tokens.some((stored) => stored !== undefined && owners[stored] !== url));
    expect(mixed).toEqual([]);
    expect(mockStates.at(-1)).toEqual(["https://b.example", next, "refresh-8"]);
    expect(useSettingsStore.getState().serverUrl).toBe("https://b.example");
  });

  it.each(["serverUrl", "access", "refresh"])(
    "leaves no session behind when a sign-in on another server cannot store its %s",
    async (key) => {
      mockSecureRefused.add(`librephotos.${key}`);

      await expect(
        useAuthStore.getState().onLoggedIn(token({ user_id: 8 }), "refresh-8", "https://b.example")
      ).rejects.toThrow("keychain locked");

      expect(mockSecure.has("librephotos.refresh")).toBe(false);
      expect(await resumeStoredSession(t.db)).toBe("signedOut");
    }
  );

  it("keeps the address in use when the stored one is read late", async () => {
    useSettingsStore.setState({ serverUrl: null });
    const hydrating = useSettingsStore.getState().hydrateServerUrl();
    useSettingsStore.getState().setServerUrl("https://b.example");

    expect(await hydrating).toBe("https://b.example");
    expect(useSettingsStore.getState().serverUrl).toBe("https://b.example");
  });

  it("logs out on the phone, tokens and data, when the server cannot be told", async () => {
    mockForgotten.length = 0;

    const result = await useAuthStore.getState().logOut(async () => false);

    expect(result).toEqual({ told: false, finished: "done" });
    expect(useAuthStore.getState().notice).toBe("serverNotTold");
    expect(await outboxRows(t)).toBe(0);
    expect(mockSecure.has("librephotos.refresh")).toBe(false);
    expect(mockSecure.has("librephotos.access")).toBe(false);
    expect(mockForgotten).toEqual(["thumb files", "image disk cache", "image memory cache"]);
    expect(useAuthStore.getState().status).toBe("unauthenticated");
  });

  it("finishes a logout killed before the wipe on the next start", async () => {
    await markLogoutPending(t.db);

    expect(await resumeStoredSession(t.db)).toBe("loggedOut");
    expect(await outboxRows(t)).toBe(0);
    expect(mockSecure.has("librephotos.refresh")).toBe(false);
  });

  it("keeps the data when the server ends a session nobody logged out of", async () => {
    useAuthStore.getState().onLoggedOut();
    await useAuthStore.getState().onLoggedIn(token({ user_id: 7 }), "refresh-7b");

    expect(await outboxRows(t)).toBe(1);
  });

  it("signs out, tries every cache, and keeps the logout pending when a file cannot be deleted", async () => {
    mockForgotten.length = 0;
    mockFiles.fail = true;

    const result = await useAuthStore.getState().logOut(async () => true);

    expect(result).toEqual({ told: true, finished: "retrying" });
    expect(mockForgotten).toEqual(["thumb files", "image disk cache", "image memory cache"]);
    expect(await outboxRows(t)).toBe(0);
    expect(await logoutPending(t.db)).toBe(true);
    expect(useAuthStore.getState()).toMatchObject({ status: "unauthenticated", notice: "dataNotRemoved" });
  });

  it("tells the server with the refresh token it had, while the logout is kept in the keychain", async () => {
    await refuseLogoutMarker(t);
    const seen: { refresh: string | null; pending: boolean }[] = [];

    const result = await useAuthStore.getState().logOut(async (refresh) => {
      seen.push({ refresh, pending: mockSecure.has("librephotos.logoutPending") || (await logoutPending(t.db)) });
      return true;
    });

    expect(seen).toEqual([{ refresh: "refresh-7", pending: true }]);
    expect(result).toEqual({ told: true, finished: "done" });
    expect(mockSecure.has("librephotos.logoutPending")).toBe(false);
  });

  it("finishes a logout recorded only in the keychain on the next start", async () => {
    mockSecure.set("librephotos.logoutPending", "refresh-7");

    expect(await resumeStoredSession(t.db)).toBe("loggedOut");
    expect(await outboxRows(t)).toBe(0);
    expect(mockSecure.has("librephotos.refresh")).toBe(false);
    expect(mockSecure.has("librephotos.logoutPending")).toBe(false);
  });

  it("signs out and wipes before it tells the server when neither marker can be written", async () => {
    await refuseLogoutMarker(t);
    mockSecureRefused.add("librephotos.logoutPending");
    const seen: { refresh: string | null; stored: boolean; outbox: number }[] = [];

    const result = await useAuthStore.getState().logOut(async (refresh) => {
      seen.push({ refresh, stored: mockSecure.has("librephotos.refresh"), outbox: await outboxRows(t) });
      return true;
    });

    expect(seen).toEqual([{ refresh: "refresh-7", stored: false, outbox: 0 }]);
    expect(result).toEqual({ told: true, finished: "done" });
    expect(useAuthStore.getState().notice).toBeNull();
  });

  it("does not promise a retry when no marker could be kept", async () => {
    await refuseLogoutMarker(t);
    mockSecureRefused.add("librephotos.logoutPending");
    mockFiles.fail = true;

    const result = await useAuthStore.getState().logOut(async () => true);

    expect(result.finished).toBe("stranded");
    expect(useAuthStore.getState()).toMatchObject({ status: "unauthenticated", notice: "dataLeftBehind" });
  });

  it("blacklists the refresh token of a logout it finishes at the next start, and says when it could not", async () => {
    mockSecure.set("librephotos.logoutPending", "refresh-7");
    mockSecure.delete("librephotos.refresh");
    mockSecure.delete("librephotos.access");
    const told: (string | null)[] = [];

    const resumed = await resumeStoredSession(t.db, async (refresh) => {
      told.push(refresh);
      return false;
    });

    expect(resumed).toBe("loggedOutNotTold");
    expect(told).toEqual(["refresh-7"]);
    expect(await outboxRows(t)).toBe(0);
    expect(mockSecure.has("librephotos.logoutPending")).toBe(false);
  });

  it("drops a keychain marker that an earlier sign-in left behind, and keeps the session", async () => {
    mockSecure.set("librephotos.logoutPending", "refresh-of-an-older-session");

    expect(await resumeStoredSession(t.db)).toBe("entered");
    expect(await outboxRows(t)).toBe(1);
    expect(mockSecure.has("librephotos.logoutPending")).toBe(false);
  });

  it("clears the tokens before the database marker is written", async () => {
    const tokensAtMarker: boolean[] = [];
    t.sqlite.function("observe_marker", () => {
      tokensAtMarker.push(mockSecure.has("librephotos.refresh"));
      return 0;
    });
    t.sqlite.exec(
      "CREATE TRIGGER observe_logout_marker BEFORE INSERT ON app_meta WHEN NEW.key = 'logout_pending' BEGIN SELECT observe_marker(); END"
    );

    await useAuthStore.getState().logOut(async () => true);

    expect(tokensAtMarker[0]).toBe(false);
  });
});
