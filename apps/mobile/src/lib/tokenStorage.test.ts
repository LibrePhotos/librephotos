import { tokenStorage } from "@/lib/tokenStorage";

const mockStore = new Map<string, string>();
const mockHeld = new Map<string, Promise<void>>();

jest.mock("expo-secure-store", () => {
  const pass = async (op: string, key: string) => {
    await Promise.resolve();
    await mockHeld.get(`${op}:${key}`);
  };
  return {
    getItemAsync: async (key: string) => {
      await pass("get", key);
      return mockStore.get(key) ?? null;
    },
    setItemAsync: async (key: string, value: string) => {
      await pass("set", key);
      mockStore.set(key, value);
    },
    deleteItemAsync: async (key: string) => {
      await pass("delete", key);
      mockStore.delete(key);
    },
  };
});

function hold(op: string, key: string): () => void {
  let release: () => void = () => undefined;
  mockHeld.set(`${op}:${key}`, new Promise<void>((resolve) => (release = resolve)));
  return () => {
    mockHeld.delete(`${op}:${key}`);
    release();
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

describe("tokenStorage keeps a token write in one piece", () => {
  beforeEach(async () => {
    mockStore.clear();
    mockHeld.clear();
    await tokenStorage.setTokens("access-A", "refresh-A");
  });

  it("does not store the old account's refreshed token between the two writes of a sign-in", async () => {
    const release = hold("set", "librephotos.refresh");
    const signIn = tokenStorage.setTokens("access-B", "refresh-B");
    await settle();

    const stored = tokenStorage.setAccessTokenFor("refresh-A", "access-A-refreshed");
    await settle();
    release();

    await signIn;
    expect(await stored).toBe(false);
    expect(mockStore.get("librephotos.access")).toBe("access-B");
    expect(mockStore.get("librephotos.refresh")).toBe("refresh-B");
  });

  it("does not store a refreshed token between the two deletes of a logout", async () => {
    const release = hold("delete", "librephotos.access");
    const logout = tokenStorage.clearTokens();
    await settle();

    const stored = tokenStorage.setAccessTokenFor("refresh-A", "access-A-refreshed");
    await settle();
    release();

    await logout;
    expect(await stored).toBe(false);
    expect(mockStore.size).toBe(0);
  });

  it("stores the token while the refresh token is unchanged", async () => {
    expect(await tokenStorage.setAccessTokenFor("refresh-A", "access-A-refreshed")).toBe(true);
    expect(await tokenStorage.getAccessToken()).toBe("access-A-refreshed");
  });
});
