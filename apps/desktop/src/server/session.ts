import {
  ApiError,
  createApiClient,
  decodeJwtClaims,
  decodeJwtExp,
  endpoints,
  userIdFromAccessToken,
  type ApiClient,
  type LoginResponse,
  type RotatedTokens,
  type TokenSupplier,
} from "@librephotos/api-client/core";
import { invoke } from "@tauri-apps/api/core";
import { inTauri } from "../ipc";
import { NotSignedIn, serverCall } from "./errors";
import { newVerifier, randomToken, SsoCancelled, ssoErrorText, type SsoAnswer, type SsoFlow } from "./sso";
import { nativeFetch } from "./transport";

type Session = {
  url: string | null;
  username: string | null;
  userId: number | null;
  access: string | null;
  refresh: string | null;
};

type Saved = { url: string | null; username: string | null; userId: number | null; refresh: string | null };

const EXPIRED = "Your sign-in expired. Sign in again.";
const REFRESH_AHEAD_MS = 60_000;
const RETRY_FIRST_MS = 5_000;
const RETRY_MAX_MS = 5 * 60_000;

let session: Session = { url: null, username: null, userId: null, access: null, refresh: null };
const listeners = new Set<() => void>();
let refreshTimer = 0;
let retryMs = RETRY_FIRST_MS;
let rotatedAway = new Set<string>();
let signInTurn = 0;

function changed(): void {
  for (const listener of listeners) listener();
}

export function onSessionChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function serverUrl(): string | null {
  return session.url;
}

export function signedInUser(): number | null {
  return session.refresh ? session.userId : null;
}

export function accessToken(): string | null {
  return session.access;
}

export function isSignedIn(): boolean {
  return session.refresh !== null && session.userId !== null && session.url !== null;
}

function setAccess(token: string | null): void {
  session.access = token;
  retryMs = RETRY_FIRST_MS;
  if (inTauri) void invoke("server_set_access", { token }).catch(() => undefined);
  window.clearTimeout(refreshTimer);
  const exp = token ? decodeJwtExp(token) : null;
  if (exp !== null) {
    refreshTimer = window.setTimeout(() => void refreshNow(), Math.max(5_000, exp * 1000 - Date.now() - REFRESH_AHEAD_MS));
  }
  changed();
}

function forget(reason: string | null): void {
  const had = session.refresh !== null;
  session = { ...session, userId: null, access: null, refresh: null };
  rotatedAway = new Set();
  window.clearTimeout(refreshTimer);
  if (inTauri && had) void invoke("server_signed_out", { reason }).catch(() => undefined);
  changed();
}

export const sessionTokens: TokenSupplier = {
  getAccessToken: () => session.access,
  getRefreshToken: () => session.refresh,
  setAccessToken: token => setAccess(token),
  setAccessTokenFor: (refresh, token) => {
    if (session.refresh !== refresh) return false;
    setAccess(token);
    return true;
  },
  setTokensFor: (sent, pair) => storeRotated(sent, pair),
  renewedFrom: (sent, stored) => stored === session.refresh && rotatedAway.has(sent),
  clearTokens: () => forget(EXPIRED),
};

async function storeRotated(sent: string, pair: RotatedTokens): Promise<boolean> {
  if (session.refresh !== sent) return false;
  const kept = inTauri
    ? await invoke<boolean>("server_rotated", { rotated: { sent, refresh: pair.refresh, access: pair.access } }).catch(
        () => false,
      )
    : true;
  if (!kept || session.refresh !== sent) return false;
  rotatedAway.add(sent);
  session = { ...session, refresh: pair.refresh };
  setAccess(pair.access);
  return true;
}

export const client: ApiClient = createApiClient({
  baseUrl: () => {
    if (!session.url) throw new NotSignedIn();
    return session.url;
  },
  tokens: sessionTokens,
  fetch: nativeFetch,
});

async function refreshNow(): Promise<void> {
  const refresh = session.refresh;
  if (!refresh) return;
  const outcome = client.refreshSession ? await client.refreshSession().catch(() => "unavailable" as const) : "unavailable";
  if (outcome === "token" || outcome === "superseded" || session.refresh !== refresh) return;
  if (outcome === "signedOut") {
    forget(EXPIRED);
    return;
  }
  window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => void refreshNow(), retryMs);
  retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
}

function anonymousClient(base: string): ApiClient {
  return createApiClient({
    baseUrl: base,
    tokens: { getAccessToken: () => null, getRefreshToken: () => null, setAccessToken: () => {}, clearTokens: () => {} },
    fetch: nativeFetch,
  });
}

let loaded: Promise<void> | null = null;

export function loadSession(): Promise<void> {
  loaded ??= (async () => {
    if (!inTauri) return;
    const saved = await invoke<Saved>("server_session");
    session = { ...saved, access: null };
    changed();
    if (saved.refresh) await refreshNow();
  })();
  return loaded;
}

let committing: Promise<unknown> = Promise.resolve();

async function commitSignIn(base: string, username: string, userId: number, pair: LoginResponse, turn: number): Promise<boolean> {
  if (turn !== signInTurn) return false;
  await invoke("server_signed_in", { signIn: { url: base, username, userId, refresh: pair.refresh, access: pair.access } });
  if (turn !== signInTurn) {
    await invoke("server_signed_out", { reason: null }).catch(() => undefined);
    return false;
  }
  session = { url: base, username, userId, access: null, refresh: pair.refresh };
  rotatedAway = new Set();
  setAccess(pair.access);
  return true;
}

async function finishSignIn(base: string, username: string, pair: LoginResponse, turn: number): Promise<void> {
  const userId = userIdFromAccessToken(pair.access);
  if (userId === null) throw new Error("the server's sign-in token has no user id");
  const committed = committing.then(() => commitSignIn(base, username, userId, pair, turn));
  committing = committed.catch(() => undefined);
  if (await committed) return;
  await endpoints.logout(anonymousClient(base), pair.refresh).catch(() => undefined);
  throw new SsoCancelled();
}

export async function prepareSignIn(url: string): Promise<string> {
  if (!inTauri) throw new Error("only in the desktop app");
  await loadSession();
  return invoke<string>("server_prepare_sign_in", { url });
}

export async function ssoProviders(url: string): Promise<{ base: string; label: string; providers: { id: string; name: string }[] }> {
  if (!inTauri) throw new Error("only in the desktop app");
  const base = await invoke<string>("server_probe", { url });
  const config = await serverCall(() => endpoints.fetchSsoConfig(anonymousClient(base)));
  return { base, label: config.label, providers: config.enabled ? config.providers : [] };
}

export async function signInWithSso(url: string, providerId: string): Promise<void> {
  const turn = ++signInTurn;
  const base = await prepareSignIn(url);
  const { verifier, challenge } = await newVerifier();
  const state = randomToken(24);
  const flow = await invoke<SsoFlow>("server_sso_begin", { url: base });
  const redirect = `${flow.redirectUri}?state=${state}`;
  const start = `${base}/api${endpoints.mobileSsoStartPath(providerId, redirect, challenge)}`;
  const answer = await invoke<SsoAnswer>("server_sso_wait", { url: base, flow: flow.flow, start, state });
  if (answer.kind === "cancelled" || turn !== signInTurn) throw new SsoCancelled();
  if (answer.kind === "refused") throw new Error(ssoErrorText(answer.reason));
  const pair = await serverCall(() =>
    endpoints.exchangeMobileSsoCode(anonymousClient(base), { code: answer.code, code_verifier: verifier, renewable: true }),
  );
  const name = decodeJwtClaims(pair.access)?.name;
  await finishSignIn(base, typeof name === "string" && name !== "" ? name : "", pair, turn);
}

export function cancelSso(): void {
  signInTurn++;
  if (inTauri) void invoke("server_sso_cancel").catch(() => undefined);
}

export async function signIn(url: string, username: string, password: string): Promise<void> {
  const turn = ++signInTurn;
  if (inTauri) void invoke("server_sso_cancel").catch(() => undefined);
  const base = await prepareSignIn(url);
  let pair;
  try {
    pair = await serverCall(() => endpoints.login(anonymousClient(base), { username, password, renewable: true }));
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) throw new Error("Wrong username or password");
    if (err instanceof ApiError && err.status === 404) throw new Error(`${base} doesn't look like a LibrePhotos server`);
    throw err;
  }
  await finishSignIn(base, username, pair, turn);
}

export async function signOut(): Promise<void> {
  signInTurn++;
  const { refresh, url } = session;
  forget(null);
  if (refresh && url) await serverCall(() => endpoints.logout(client, refresh)).catch(() => undefined);
}
