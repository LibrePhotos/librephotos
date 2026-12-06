import { userIdFromAccessToken } from "@librephotos/api-client";
import { forgetOpenKey } from "../util/storage";
import { clearAuthCookies, getAuthCookie } from "./authCookies";
import { loadPage, reloadPage } from "./pageLoad";

const PUBLIC_URL = import.meta.env.VITE_PUBLIC_URL || import.meta.env.PUBLIC_URL || "";

/** The login page's `?session=` value after a session that ran out: it says so in a toast there. */
export const SESSION_EXPIRED = "expired";

let ended: { refresh: string | undefined } | null = null;

function sessionEnding(session: string | null | undefined): boolean {
  return ended !== null && (!session || session === ended.refresh);
}

const boundaryListeners = new Set<() => void>();

export function onSessionBoundary(listener: () => void): () => void {
  boundaryListeners.add(listener);
  return () => boundaryListeners.delete(listener);
}

function crossSessionBoundary(): void {
  boundaryListeners.forEach(listener => listener());
}

const SESSION_CHANNEL = "librephotos-session";

let channel: BroadcastChannel | null = null;

function sessionChannel(): BroadcastChannel | null {
  if (!channel && typeof BroadcastChannel !== "undefined") channel = new BroadcastChannel(SESSION_CHANNEL);
  return channel;
}

type SessionMessage = { user: number | null; loggedOut?: boolean };

function isSessionMessage(data: unknown): data is SessionMessage {
  if (typeof data !== "object" || data === null || !("user" in data)) return false;
  if ("loggedOut" in data && typeof data.loggedOut !== "boolean") return false;
  return data.user === null || typeof data.user === "number";
}

let shownUser: number | null = null;

function tellOtherTabs(message: SessionMessage): void {
  shownUser = message.user;
  sessionChannel()?.postMessage(message);
}

export function currentUser(): number | null {
  return userIdFromAccessToken(getAuthCookie("refresh") ?? null);
}

export function sessionChangedElsewhere({ user, loggedOut = false }: SessionMessage): void {
  if (loggedOut) forgetOpenKey();
  if (user === shownUser) return;
  shownUser = user;
  crossSessionBoundary();
  reloadPage();
}

export function followOtherTabs(): () => void {
  shownUser = currentUser();
  const listening = sessionChannel();
  if (!listening) return () => {};
  const onMessage = (event: MessageEvent<unknown>) => {
    if (isSessionMessage(event.data)) sessionChangedElsewhere(event.data);
  };
  listening.addEventListener("message", onMessage);
  return () => listening.removeEventListener("message", onMessage);
}

function endSession(session: string | null | undefined, loggedOut: boolean): void {
  if (sessionEnding(session)) return;
  ended = { refresh: session ?? undefined };
  crossSessionBoundary();
  tellOtherTabs({ user: null, loggedOut });
}

export function beginSession(refresh: string): void {
  crossSessionBoundary();
  tellOtherTabs({ user: userIdFromAccessToken(refresh) });
}

/**
 * Logs out on the server: it blacklists the refresh token, if there still is one, and clears the
 * HttpOnly jwt cookie, which this script cannot delete. api.ts sends it.
 */
type LogOutOnServer = (refreshToken: string | undefined) => Promise<void>;

export function beginLogout(): void {
  endSession(getAuthCookie("refresh"), true);
}

/** Log out was asked for, and the server told: load the login page. */
export function redirectToLogin(): void {
  endSession(getAuthCookie("refresh"), true);
  loadPage(`${PUBLIC_URL}/login`);
}

/**
 * A 401 the transport could not fix with a token refresh, in the signed-in app: the session ran
 * out. Once per page, however many requests fail: log out on the server, drop the cookies and load
 * the login page, which says why and returns to this page after the sign-in. A toast shown here
 * would be gone with the page.
 */
export async function expireSession(logOutOnServer: LogOutOnServer, session: string | null): Promise<void> {
  if (sessionEnding(session)) return;
  endSession(session ?? getAuthCookie("refresh"), false);
  const refreshToken = getAuthCookie("refresh");
  clearAuthCookies();
  await logOutOnServer(refreshToken);
  const { pathname, search } = window.location;
  const query = new URLSearchParams({ session: SESSION_EXPIRED, redirect: pathname + search });
  loadPage(`${PUBLIC_URL}/login?${query.toString()}`);
}

/**
 * A refused sign-in or sign-up on the login or sign-up page ends no session; a stale token left
 * from an earlier one is dropped, and the cookies go first, so a second 401 finds nothing to drop.
 */
export async function dropStaleSession(logOutOnServer: LogOutOnServer): Promise<void> {
  const refreshToken = getAuthCookie("refresh");
  if (!refreshToken) return;
  clearAuthCookies();
  await logOutOnServer(refreshToken);
}
