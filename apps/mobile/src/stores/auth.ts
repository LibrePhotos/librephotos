import { create } from "zustand";
import { decodeJwtExp } from "@librephotos/api-client";
import { tokenStorage } from "@/lib/tokenStorage";
import { useSettingsStore } from "@/stores/settings";
import { endSession, sessionEndedByServer, startSession, userIdOf, type TellServer } from "@/features/auth/session";
import type { LogoutResult } from "@/sync/account";

export type AuthStatus = "unknown" | "authenticated" | "unauthenticated";

export type SignOutNotice = "serverNotTold" | "dataNotRemoved" | "dataLeftBehind" | "dataNotChecked";

export class SignInOvertakenError extends Error {
  constructor() {
    super("a logout started while this sign-in was being set up");
    this.name = "SignInOvertakenError";
  }
}

function noticeOf({ told, finished }: LogoutResult): SignOutNotice | null {
  if (finished === "retrying") return "dataNotRemoved";
  if (finished === "stranded") return "dataLeftBehind";
  return told ? null : "serverNotTold";
}

/**
 * Auth session state. The tokens themselves live in secure-store (see
 * tokenStorage); this store only tracks the derived status + current user id so
 * the router can gate screens synchronously. `bootstrap()` runs once at startup
 * to hydrate status from secure-store.
 */
type AuthState = {
  status: AuthStatus;
  userId: number | null;
  notice: SignOutNotice | null;
  bootstrap: () => Promise<void>;
  onLoggedIn: (access: string, refresh: string) => Promise<void>;
  onLoggedOut: () => void;
  onLoggedOutLocally: (notice?: SignOutNotice | null) => void;
  logOut: (tellServer: TellServer) => Promise<LogoutResult>;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  status: "unknown",
  userId: null,
  notice: null,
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
    if (!(await startSession(serverUrl, access, refresh))) {
      set({ status: "unauthenticated", userId: null });
      throw new SignInOvertakenError();
    }
    decodeJwtExp(access);
    set({ status: "authenticated", userId: userIdOf(access, refresh), notice: null });
  },
  onLoggedOut() {
    if (get().status === "unauthenticated") return;
    void sessionEndedByServer();
    set({ status: "unauthenticated", userId: null });
  },
  onLoggedOutLocally(notice = null) {
    set({ status: "unauthenticated", userId: null, notice });
  },
  async logOut(tellServer) {
    let result: LogoutResult = { told: false, finished: "stranded" };
    try {
      result = await endSession(tellServer);
      return result;
    } finally {
      set({ status: "unauthenticated", userId: null, notice: noticeOf(result) });
    }
  },
}));
