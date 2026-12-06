import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { apiClient } from "@/lib/apiClient";
import { useSettingsStore } from "@/stores/settings";
import { runSync } from "../run";
import { runBackgroundPass } from "./tasks";

const mockSecure = new Map<string, string>();
const mockDb: { current: TestDb | null } = { current: null };

jest.mock("expo-task-manager", () => ({ defineTask: () => undefined, isTaskRegisteredAsync: async () => false }));
jest.mock("expo-background-task", () => ({
  BackgroundTaskResult: { Success: 1, Failed: 2 },
  BackgroundTaskStatus: { Restricted: 1 },
}));
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockSecure.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockSecure.set(key, value),
  deleteItemAsync: async (key: string) => void mockSecure.delete(key),
}));
jest.mock("expo-image", () => ({ Image: { clearDiskCache: async () => true, clearMemoryCache: async () => true } }));
jest.mock("@/lib/preferencesStorage", () => ({ preferencesStorage: { getSync: () => null, set: async () => undefined } }));
jest.mock("@/sync/thumb-prefetch", () => ({ deleteThumbFiles: async () => undefined }));
jest.mock("@/db/client", () => ({
  openDb: async () => {
    if (!mockDb.current) throw new Error("no test database");
    return { db: mockDb.current.db, executor: mockDb.current.executor };
  },
}));
jest.mock("../run", () => ({ runSync: jest.fn(async () => null) }));

function token(claims: object): string {
  return `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
}

describe("the background pass in a process the app was never opened in", () => {
  let t: TestDb;
  const asked: string[] = [];
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    t = createTestDb();
    mockDb.current = t;
    mockSecure.clear();
    mockSecure.set("librephotos.access", token({ user_id: 7, exp: 4_000_000_000 }));
    mockSecure.set("librephotos.refresh", token({ user_id: 7, exp: 4_000_000_000 }));
    mockSecure.set("librephotos.serverUrl", "https://a.example");
    useSettingsStore.setState({ serverUrl: null });
    asked.length = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    mockDb.current = null;
    t.close();
  });

  it("knows the server before it sends anything", async () => {
    jest.mocked(runSync).mockImplementationOnce(async () => {
      await apiClient.get("/sync/counts/");
      return null;
    });

    await runBackgroundPass();

    expect(asked).toEqual(["https://a.example/api/sync/counts/"]);
  });

  it("sends nothing while another server is being signed in to", async () => {
    jest.mocked(runSync).mockClear();
    useSettingsStore.getState().setServerUrl("https://b.example");

    await runBackgroundPass();

    expect(runSync).not.toHaveBeenCalled();
  });
});
