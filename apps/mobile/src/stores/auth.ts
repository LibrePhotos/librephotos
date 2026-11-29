import { create } from "zustand";
import { decodeJwtExp } from "@librephotos/api-client";
import { tokenStorage } from "@/lib/tokenStorage";
import { useSettingsStore } from "@/stores/settings";
import { endSession, sessionEndedByServer, startSession, userIdOf } from "@/features/auth/session";

export type AuthStatus = "unknown" | "authenticated" | "unauthenticated";

/**
 * Auth session state. The tokens themselves live in secure-store (see
 * tokenStorage); this store only tracks the derived status + current user id so
 * the router can gate screens synchronously. `bootstrap()` runs once at startup
 * to hydrate status from secure-store.
 */
type AuthState = {
  status: AuthStatus;
  userId: number | null;
  bootstrap: () => Promise<void>;
  onLoggedIn: (access: string, refresh: string) => Promise<void>;
  onLoggedOut: () => void;
  onLoggedOutLocally: () => void;
  logOut: (tellServer: () => Promise<boolean>) => Promise<boolean>;
};

export const useAuthStore = create<AuthState>(set => ({
  status: "unknown",
  userId: null,
  async bootstrap() {
    // Restore the server URL BEFORE reporting "authenticated". Sync starts as
    // soon as the router sees that status, and a run with no base URL issues
    // relative requests that hit the Metro dev server instead of LibrePhotos.
    const serverUrl = await useSettingsStore.getState().hydrateServerUrl();
    const access = await tokenStorage.getAccessToken();
    const refresh = await tokenStorage.getRefreshToken();
    // A refresh token is enough to be "authenticated" — the transport will mint
    // a fresh access token on the first request if the current one is expired.
    // Tokens without a server to spend them on are useless, so treat a missing
    // URL as signed out and send the user back to the login screen.
    if (refresh && serverUrl) {
      set({ status: "authenticated", userId: userIdOf(access, refresh) });
    } else {
      set({ status: "unauthenticated", userId: null });
    }
  },
  async onLoggedIn(access, refresh) {
    const { serverUrl } = useSettingsStore.getState();
    await startSession(serverUrl, access, refresh);
    // Touch decodeJwtExp so an unparseable token surfaces immediately in dev.
    decodeJwtExp(access);
    set({ status: "authenticated", userId: userIdOf(access, refresh) });
  },
  onLoggedOut() {
    void sessionEndedByServer();
    set({ status: "unauthenticated", userId: null });
  },
  onLoggedOutLocally() {
    set({ status: "unauthenticated", userId: null });
  },
  async logOut(tellServer) {
    const told = await endSession(tellServer);
    set({ status: "unauthenticated", userId: null });
    return told;
  },
}));
