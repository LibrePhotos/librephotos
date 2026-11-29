import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { localDataAccount, markLogoutPending } from "@librephotos/local-db";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { resumeStoredSession } from "@/features/auth/session";

const mockSecure = new Map<string, string>();
const mockForgotten: string[] = [];
const mockDb: { current: TestDb | null } = { current: null };

jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockSecure.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockSecure.set(key, value),
  deleteItemAsync: async (key: string) => void mockSecure.delete(key),
}));
jest.mock("expo-image", () => ({
  Image: {
    clearDiskCache: async () => void mockForgotten.push("image disk cache"),
    clearMemoryCache: async () => void mockForgotten.push("image memory cache"),
  },
}));
jest.mock("@/sync/thumb-prefetch", () => ({
  deleteThumbFiles: async () => void mockForgotten.push("thumb files"),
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

async function outboxRows(t: TestDb): Promise<number> {
  return (await t.db.get<{ n: number }>(sql`SELECT COUNT(*) AS n FROM outbox`)).n;
}

describe("the mobile session against the local data", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    mockDb.current = t;
    mockSecure.clear();
    mockForgotten.length = 0;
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

  it("logs out on the phone, tokens and data, when the server cannot be told", async () => {
    mockForgotten.length = 0;

    const told = await useAuthStore.getState().logOut(async () => false);

    expect(told).toBe(false);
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
});
