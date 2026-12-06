import { createApiClient, type ApiClient } from "@librephotos/api-client";
import { limited } from "@/lib/requests";
import { useSettingsStore } from "@/stores/settings";
import { useAuthStore } from "@/stores/auth";
import { lastFailureEndedSession, sessionTokens, storedTokens } from "@/lib/tokenStorage";

/**
 * The single app-wide ApiClient. The base URL is read live from the settings
 * store (self-hosted server URL can change), tokens come from secure-store, and
 * an unrecoverable auth failure flips the auth store to "unauthenticated" so the
 * router bounces to the login screen. Mobile uses the Authorization header only
 * (no cookies), so `useCredentials` stays false.
 */
/**
 * Never return an empty base URL. A relative request in Expo Go resolves
 * against the Metro dev server, which answers unknown paths with its own HTML
 * error page — so a missing server URL surfaced as a flood of "API error: 500"
 * that never reached LibrePhotos. Failing loudly here turns a misleading server
 * error into an accurate client one.
 */
function requireBaseUrl(): string {
  const url = useSettingsStore.getState().serverUrl;
  if (!url) throw new Error("No LibrePhotos server configured — sign in again to set the server URL.");
  return url;
}

export const apiClient: ApiClient = createApiClient({
  baseUrl: requireBaseUrl,
  tokens: sessionTokens,
  fetch: (input, init) => limited(init?.signal, (signal) => globalThis.fetch(input, { ...init, signal })),
  useCredentials: false,
  onAuthError: () => {
    if (lastFailureEndedSession()) useAuthStore.getState().onLoggedOut();
  },
});

export const RENEWAL_TIMEOUT_MS = 60_000;

async function fetchWithin(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("The password change took too long.")), RENEWAL_TIMEOUT_MS);
  try {
    return await globalThis.fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const renewalClient: ApiClient = createApiClient({
  baseUrl: requireBaseUrl,
  tokens: storedTokens,
  fetch: fetchWithin,
  useCredentials: false,
  onAuthError: () => {},
});

export function renewalApiClient(): ApiClient {
  return renewalClient;
}

export function signInClient(serverUrl: string): ApiClient {
  return createApiClient({
    baseUrl: serverUrl,
    tokens: {
      getAccessToken: () => null,
      getRefreshToken: () => null,
      setAccessToken() {},
      clearTokens() {},
    },
    useCredentials: false,
  });
}

/** Current bare server origin (no `/api`), for building media URLs. */
export function serverAddress(): string {
  return useSettingsStore.getState().serverUrl ?? "";
}
