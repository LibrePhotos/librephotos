import * as SecureStore from "expo-secure-store";
import type { TokenSupplier } from "@librephotos/api-client";
import type { PendingFlag } from "@/sync/account";
import { abandonSessionHolds, holdSessionWhile, isSessionRenewing, waitForSession } from "@/lib/sessionGate";

/**
 * JWT storage backed by expo-secure-store (Keychain / Keystore), NOT
 * AsyncStorage — tokens are secrets. Implements the api-client TokenSupplier so
 * the transport can read/refresh/clear tokens without knowing about Expo.
 */
const ACCESS_KEY = "librephotos.access";
const REFRESH_KEY = "librephotos.refresh";
const SERVER_KEY = "librephotos.serverUrl";
const LOGOUT_PENDING_KEY = "librephotos.logoutPending";
const NO_REFRESH = "none";

/**
 * The server URL is persisted next to the tokens because the two only mean
 * anything together: a token identifies you *to a particular server*. Keeping
 * the URL in memory only meant that after a reload the app restored its tokens,
 * considered itself signed in, and then issued every request against an empty
 * base URL — which resolves relative to the Metro dev server in Expo Go and
 * comes back as a stream of HTTP 500s that never reach LibrePhotos at all.
 */
export const serverStorage = {
  get: () => SecureStore.getItemAsync(SERVER_KEY),
  async set(url: string) {
    await SecureStore.setItemAsync(SERVER_KEY, url);
  },
  async clear() {
    await SecureStore.deleteItemAsync(SERVER_KEY);
  },
};

let tokenWrites: Promise<unknown> = Promise.resolve();

function oneAtATime<T>(step: () => Promise<T>): Promise<T> {
  const run = tokenWrites.then(step);
  tokenWrites = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

const accessTokenListeners = new Set<() => void>();

export function subscribeAccessToken(listener: () => void): () => void {
  accessTokenListeners.add(listener);
  return () => {
    accessTokenListeners.delete(listener);
  };
}

function writeAccessToken<T>(step: () => Promise<T>): Promise<T> {
  return oneAtATime(async () => {
    try {
      return await step();
    } finally {
      for (const listener of [...accessTokenListeners]) listener();
    }
  });
}

function forgetTokens(): Promise<void> {
  return writeAccessToken(async () => {
    await SecureStore.deleteItemAsync(REFRESH_KEY);
    await SecureStore.deleteItemAsync(ACCESS_KEY);
  });
}

export const tokenStorage: TokenSupplier & {
  setTokens(access: string, refresh: string, moveToServer?: () => Promise<void>): Promise<void>;
  setAccessTokenFor(refresh: string, token: string): Promise<boolean>;
  logOutTokens(): Promise<void>;
} = {
  getAccessToken: () => oneAtATime(() => SecureStore.getItemAsync(ACCESS_KEY)),
  getRefreshToken: () => oneAtATime(() => SecureStore.getItemAsync(REFRESH_KEY)),
  setAccessToken: (token: string) => writeAccessToken(() => SecureStore.setItemAsync(ACCESS_KEY, token)),
  setAccessTokenFor: (refresh: string, token: string) =>
    writeAccessToken(async () => {
      if ((await SecureStore.getItemAsync(REFRESH_KEY)) !== refresh) return false;
      await SecureStore.setItemAsync(ACCESS_KEY, token);
      return true;
    }),
  setTokens: (access: string, refresh: string, moveToServer?: () => Promise<void>) =>
    holdSessionWhile((hold) =>
      writeAccessToken(async () => {
        await SecureStore.deleteItemAsync(REFRESH_KEY);
        await SecureStore.deleteItemAsync(ACCESS_KEY);
        await moveToServer?.();
        await SecureStore.setItemAsync(ACCESS_KEY, access);
        await SecureStore.setItemAsync(REFRESH_KEY, refresh);
        if (!hold.abandoned) return;
        await SecureStore.deleteItemAsync(REFRESH_KEY);
        await SecureStore.deleteItemAsync(ACCESS_KEY);
      })
    ),
  clearTokens: forgetTokens,
  logOutTokens: () => {
    abandonSessionHolds();
    return forgetTokens();
  },
};

let failureEndedSession = false;

export const sessionTokens: TokenSupplier & Required<Pick<TokenSupplier, "setAccessTokenFor">> = {
  async getAccessToken() {
    await waitForSession();
    return tokenStorage.getAccessToken();
  },
  async getRefreshToken() {
    await waitForSession();
    return tokenStorage.getRefreshToken();
  },
  setAccessToken: (token: string) => tokenStorage.setAccessToken(token),
  setAccessTokenFor: (refresh: string, token: string) => tokenStorage.setAccessTokenFor(refresh, token),
  async clearTokens() {
    failureEndedSession = !isSessionRenewing();
    if (failureEndedSession) await forgetTokens();
  },
};

export function lastFailureEndedSession(): boolean {
  return failureEndedSession;
}

export const storedTokens: TokenSupplier & Required<Pick<TokenSupplier, "setAccessTokenFor">> = {
  getAccessToken: () => tokenStorage.getAccessToken(),
  getRefreshToken: () => tokenStorage.getRefreshToken(),
  setAccessToken: (token: string) => tokenStorage.setAccessToken(token),
  setAccessTokenFor: (refresh: string, token: string) => tokenStorage.setAccessTokenFor(refresh, token),
  clearTokens() {},
};

export const logoutFlag: PendingFlag = {
  set: () =>
    oneAtATime(async () => {
      const refresh = await SecureStore.getItemAsync(REFRESH_KEY);
      await SecureStore.setItemAsync(LOGOUT_PENDING_KEY, refresh ?? NO_REFRESH);
    }),
  clear: () => oneAtATime(() => SecureStore.deleteItemAsync(LOGOUT_PENDING_KEY)),
  isPending: () =>
    oneAtATime(async () => {
      const marked = await SecureStore.getItemAsync(LOGOUT_PENDING_KEY);
      if (marked === null) return false;
      const stored = await SecureStore.getItemAsync(REFRESH_KEY);
      if (stored === null || stored === marked) return true;
      await SecureStore.deleteItemAsync(LOGOUT_PENDING_KEY).catch(() => undefined);
      return false;
    }),
};

export function pendingLogoutRefresh(): Promise<string | null> {
  return oneAtATime(async () => {
    const marked = await SecureStore.getItemAsync(LOGOUT_PENDING_KEY);
    return marked === null || marked === NO_REFRESH ? null : marked;
  });
}
