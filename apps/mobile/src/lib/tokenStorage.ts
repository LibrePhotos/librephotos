import * as SecureStore from "expo-secure-store";
import type { TokenSupplier } from "@librephotos/api-client";
import type { PendingFlag } from "@/sync/account";

/**
 * JWT storage backed by expo-secure-store (Keychain / Keystore), NOT
 * AsyncStorage — tokens are secrets. Implements the api-client TokenSupplier so
 * the transport can read/refresh/clear tokens without knowing about Expo.
 */
const ACCESS_KEY = "librephotos.access";
const REFRESH_KEY = "librephotos.refresh";
const SERVER_KEY = "librephotos.serverUrl";
const LOGOUT_PENDING_KEY = "librephotos.logoutPending";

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

export const tokenStorage: TokenSupplier & {
  setTokens(access: string, refresh: string): Promise<void>;
  setAccessTokenFor(refresh: string, token: string): Promise<boolean>;
} = {
  getAccessToken: () => oneAtATime(() => SecureStore.getItemAsync(ACCESS_KEY)),
  getRefreshToken: () => oneAtATime(() => SecureStore.getItemAsync(REFRESH_KEY)),
  setAccessToken: (token: string) => oneAtATime(() => SecureStore.setItemAsync(ACCESS_KEY, token)),
  setAccessTokenFor: (refresh: string, token: string) =>
    oneAtATime(async () => {
      if ((await SecureStore.getItemAsync(REFRESH_KEY)) !== refresh) return false;
      await SecureStore.setItemAsync(ACCESS_KEY, token);
      return true;
    }),
  setTokens: (access: string, refresh: string) =>
    oneAtATime(async () => {
      await SecureStore.setItemAsync(ACCESS_KEY, access);
      await SecureStore.setItemAsync(REFRESH_KEY, refresh);
    }),
  clearTokens: () =>
    oneAtATime(async () => {
      await SecureStore.deleteItemAsync(REFRESH_KEY);
      await SecureStore.deleteItemAsync(ACCESS_KEY);
    }),
};

export const logoutFlag: PendingFlag = {
  set: () => SecureStore.setItemAsync(LOGOUT_PENDING_KEY, "1"),
  clear: () => SecureStore.deleteItemAsync(LOGOUT_PENDING_KEY),
  isSet: async () => (await SecureStore.getItemAsync(LOGOUT_PENDING_KEY)) !== null,
};
