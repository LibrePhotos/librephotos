import { z } from "zod";
import { ForeignAnswerError } from "../util/parse";
import { decodeJwtExp, isExpiryClose, renewalDue, userIdFromAccessToken } from "./jwt";
import type { ApiClient, ApiClientConfig, RefreshOutcome, RequestOptions, ResponseType, TokenSupplier } from "./types";

/**
 * Thrown for any non-ok HTTP response so callers/hooks can branch on status.
 *
 * `message` is an internal English string. Only `serverMessage` may be shown to
 * a user, and it is only set when the backend actually sent a readable error.
 * `serverCode` is the backend's machine-readable reason (`weak_password`,
 * `model_downloading`, ...): branch on it or on `status`, never on message text.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly endpoint: string;
  readonly body: unknown;
  readonly serverMessage: string | null;
  readonly serverCode: string | null;
  readonly sessionEnded: boolean;
  readonly retryAfterMs: number | null;

  constructor(
    status: number,
    endpoint: string,
    message: string,
    body?: unknown,
    serverMessage: string | null = null,
    sessionEnded = false,
    retryAfterMs: number | null = null
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.endpoint = endpoint;
    this.body = body;
    this.serverMessage = serverMessage;
    this.serverCode = extractServerCode(body);
    this.sessionEnded = sessionEnded;
    this.retryAfterMs = retryAfterMs;
  }
}

export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (header === null || header.trim() === "") return null;
  const value = header.trim();
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isFinite(ms) ? Math.max(0, ms) : null;
}

const networkFailures = new WeakSet<object>();

export function markNetworkFailure(error: unknown): unknown {
  if (typeof error === "object" && error !== null) networkFailures.add(error);
  return error;
}

export function isNetworkFailure(error: unknown): boolean {
  return typeof error === "object" && error !== null && networkFailures.has(error);
}

/** The entries of the backend's error envelope, `{"errors": [...]}`. */
function errorEntries(body: unknown): unknown[] {
  if (!body || typeof body !== "object" || !("errors" in body)) return [];
  const errors: unknown = body.errors;
  return Array.isArray(errors) ? errors : [];
}

function isErrorEntry(entry: unknown): boolean {
  return typeof entry === "object" && entry !== null && "message" in entry && typeof entry.message === "string";
}

export function isServerErrorList(body: unknown): boolean {
  const entries = errorEntries(body);
  return entries.length > 0 && entries.every(isErrorEntry);
}

/**
 * Pull a human readable message out of a DRF error body: the first
 * `errors[].message` (the backend's custom exception handler; in DEBUG it
 * appends a long auth help paragraph as a later entry, which is not for
 * users), else a string `detail`. Null when there is none.
 */
export function extractServerMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const detail = "detail" in body ? body.detail : undefined;
  for (const error of errorEntries(body)) {
    const message = typeof error === "object" && error !== null && "message" in error ? error.message : undefined;
    if (typeof message === "string" && message) return message;
  }
  return typeof detail === "string" && detail ? detail : null;
}

/**
 * The `code` of the first entry of a DRF error body (`{"errors": [{"field",
 * "message", "code"}]}`, see apps/backend/api/views/exception_handler.py).
 * Null when the body has none.
 */
export function extractServerCode(body: unknown): string | null {
  const [first] = errorEntries(body);
  const code = typeof first === "object" && first !== null && "code" in first ? first.code : undefined;
  return typeof code === "string" && code ? code : null;
}

/**
 * The id of the job that made a job trigger fail because it is already queued
 * or running (a 409 with code `job_already_running`, whose entry carries the
 * job's `job_id`), so the caller can follow that job instead of reporting an
 * error. Null for any other failure.
 */
export function runningJobId(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.serverCode !== "job_already_running") return null;
  const [first] = errorEntries(error.body);
  const jobId = typeof first === "object" && first !== null && "job_id" in first ? first.job_id : undefined;
  return typeof jobId === "string" && jobId ? jobId : null;
}

/** One entry of a 400: the request field at fault and why. */
const ServerFieldError = z.object({ field: z.string(), message: z.string() });
export type ServerFieldError = z.infer<typeof ServerFieldError>;

/**
 * Every field the server refused in a 400, so a form can show each message next to its field. Empty
 * for any other failure, and entries without a field or message are left out.
 */
export function serverFieldErrors(error: unknown): ServerFieldError[] {
  if (!(error instanceof ApiError) || error.status !== 400) return [];
  return errorEntries(error.body).flatMap(entry => {
    const parsed = ServerFieldError.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * A successful response's body, read the way `responseType` asks: "auto" picks
 * by Content-Type (JSON, a file as a Blob, else text).
 */
async function readBody(response: Response, responseType: ResponseType, endpoint: string): Promise<unknown> {
  if (responseType === "blob") return response.blob();
  if (responseType === "text") return response.text();

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return parsedJson(await response.text(), endpoint);
  }
  if (
    contentType.includes("application/octet-stream") ||
    contentType.includes("application/zip") ||
    contentType.includes("application/x-zip-compressed")
  ) {
    return response.blob();
  }
  const text = await response.text();
  if (text.trim() !== "") throw new ForeignAnswerError(endpoint, `answered with ${contentType || "no content type"}`);
  return text;
}

function parsedJson(text: string, endpoint: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ForeignAnswerError(endpoint, "answered with JSON that does not parse");
  }
}

function isFormData(value: unknown): value is FormData {
  return typeof FormData !== "undefined" && value instanceof FormData;
}

function isBinary(value: unknown): value is Blob | ArrayBuffer | ArrayBufferView<ArrayBuffer> {
  return (
    (typeof Blob !== "undefined" && value instanceof Blob) ||
    value instanceof ArrayBuffer ||
    (ArrayBuffer.isView(value) && value.buffer instanceof ArrayBuffer)
  );
}

const REFRESH_ENDPOINT = "/auth/token/refresh/";
const LOGOUT_ENDPOINT = "/auth/token/blacklist/";

const SENT_WITHOUT_A_SESSION = new Set([
  REFRESH_ENDPOINT,
  "/auth/token/obtain/",
  "/auth/password/reset/",
  "/auth/password/reset/confirm/",
  "/auth/sso/config/",
  "/firsttimesetup/",
]);

function needsNoSession(endpoint: string): boolean {
  return SENT_WITHOUT_A_SESSION.has(endpoint.replace(/\?.*$/, ""));
}

const REFUSED_REFRESH = new Set([400, 401]);

function monotonicNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

type Refreshed =
  | { kind: "token"; access: string; refresh?: string }
  | { kind: "signedOut" }
  | { kind: "superseded" }
  | { kind: "unavailable"; status?: number; error?: unknown };

const NO_TOKEN = "the token refresh answered without a token";

function refreshUnavailable(endpoint: string, refreshed: { status?: number; error?: unknown }): Error {
  const { status } = refreshed;
  if (status !== undefined) {
    const retryable = status === 429 || status >= 500 ? status : 503;
    return new ApiError(retryable, endpoint, `API error: token refresh answered ${status}`);
  }
  return refreshed.error instanceof Error ? refreshed.error : new Error(NO_TOKEN);
}

const REFRESH_CANCELLED = "the token refresh was cancelled by a logout";

function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

function sessionChanged(endpoint: string): ApiError {
  return new ApiError(
    401,
    endpoint,
    "API error: the session changed while the token was refreshed",
    undefined,
    null,
    true
  );
}

function userMoved(endpoint: string): ApiError {
  return new ApiError(401, endpoint, "API error: the request's user is no longer signed in", undefined, null, true);
}

export function forUser(client: ApiClient, userId: number): ApiClient {
  return withRequest(client, (endpoint, options) => client.request(endpoint, { ...options, onlyForUser: userId }));
}

export function withRequest(client: ApiClient, request: ApiClient["request"]): ApiClient {
  return {
    ...client,
    request,
    get: <T>(endpoint: string) => request<T>(endpoint, { method: "GET" }),
    post: <T>(endpoint: string, data?: unknown) => request<T>(endpoint, { method: "POST", body: data }),
    patch: <T>(endpoint: string, data?: unknown) => request<T>(endpoint, { method: "PATCH", body: data }),
    delete: <T>(endpoint: string, data?: unknown) => request<T>(endpoint, { method: "DELETE", body: data }),
    getBlob: (endpoint: string) => request<Blob>(endpoint, { method: "GET", responseType: "blob" }),
  };
}

/**
 * Build the injectable, React-free fetch transport with a single-flight refresh
 * interceptor. Adapted from apps/frontend `api_client/api.ts` and the original
 * React Native app's `api_client/api.ts`, unified so both platforms share one
 * implementation:
 *
 *  - a token about to expire is refreshed BEFORE the request (proactive), and
 *  - a 401 triggers ONE reactive refresh + retry (interceptor).
 *
 * Concurrent callers share one in-flight refresh (mutex) so a token stampede
 * doesn't fire N refreshes and blacklist each other.
 */
export function createApiClient(config: ApiClientConfig): ApiClient {
  // Look the global up per call, so a fetch stubbed after the client was built
  // (tests) is still the one that runs.
  const sendFetch: typeof fetch = config.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const doFetch: typeof fetch = (input, init) =>
    sendFetch(input, init).catch((error: unknown) => {
      throw markNetworkFailure(error);
    });
  const tokens: TokenSupplier = config.tokens;

  const resolveRoot = (): string => {
    const base = typeof config.baseUrl === "function" ? config.baseUrl() : config.baseUrl;
    return `${base.replace(/\/+$/, "")}/api`;
  };

  const flights = new Map<string, { answer: Promise<Refreshed>; cancel: AbortController }>();
  let failing: { refresh: string; since: number; left: number } | null = null;

  const askForAccess = async (refresh: string, signal: AbortSignal): Promise<Refreshed> => {
    let res: Response;
    let data: unknown;
    const rotate = tokens.setTokensFor !== undefined && renewalDue(refresh);
    try {
      res = await untilAborted(
        doFetch(`${resolveRoot()}${REFRESH_ENDPOINT}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(rotate ? { refresh, rotate: true } : { refresh }),
          signal,
          ...(config.useCredentials ? { credentials: "include" } : {}),
        }),
        signal
      );
      if (REFUSED_REFRESH.has(res.status)) {
        const refusal: unknown = await untilAborted(res.json(), signal).catch(() => undefined);
        return isServerErrorList(refusal) ? { kind: "signedOut" } : { kind: "unavailable", status: res.status };
      }
      if (!res.ok) return { kind: "unavailable", status: res.status };
      data = await untilAborted(res.json(), signal);
    } catch (error) {
      return { kind: "unavailable", error };
    }
    const access = typeof data === "object" && data !== null && "access" in data ? data.access : undefined;
    const renewed = rotate && typeof data === "object" && data !== null && "refresh" in data ? data.refresh : undefined;
    if (typeof access !== "string") return { kind: "unavailable", error: new Error(NO_TOKEN) };
    return typeof renewed === "string" && renewed !== ""
      ? { kind: "token", access, refresh: renewed }
      : { kind: "token", access };
  };

  const revokeUnstored = (refresh: string): void => {
    void doFetch(`${resolveRoot()}${LOGOUT_ENDPOINT}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
      ...(config.useCredentials ? { credentials: "include" } : {}),
    }).catch(() => undefined);
  };

  const outlivedRefreshToken = (refresh: string): boolean => {
    const now = monotonicNow();
    if (failing?.refresh !== refresh) {
      const exp = decodeJwtExp(refresh);
      failing = { refresh, since: now, left: exp === null ? Infinity : Math.max(0, exp * 1000 - Date.now()) };
    }
    return now - failing.since > failing.left;
  };

  const storeIfCurrent = async (sent: string, answer: { access: string; refresh?: string }): Promise<boolean> => {
    const { access, refresh } = answer;
    if (refresh !== undefined && tokens.setTokensFor) {
      const stored = await tokens.setTokensFor(sent, { access, refresh });
      if (!stored && (await tokens.getRefreshToken()) !== refresh) revokeUnstored(refresh);
      return stored;
    }
    if (tokens.setAccessTokenFor) return await tokens.setAccessTokenFor(sent, access);
    if ((await tokens.getRefreshToken()) !== sent) return false;
    await tokens.setAccessToken(access);
    return true;
  };

  const continuedAs = async (sent: string, stored: string): Promise<Refreshed | null> => {
    if (!(await tokens.renewedFrom?.(sent, stored))) return null;
    const access = await tokens.getAccessToken();
    const exp = access ? decodeJwtExp(access) : null;
    if (access && exp !== null && !isExpiryClose(exp)) return { kind: "token", access };
    return refreshToken(stored);
  };

  const sessionNow = async (sent: string): Promise<Refreshed | null> => {
    const stored = await tokens.getRefreshToken();
    if (stored === sent) return null;
    if (!stored) return { kind: "signedOut" };
    return (await continuedAs(sent, stored)) ?? { kind: "superseded" };
  };

  const settle = async (sent: string, signal: AbortSignal): Promise<Refreshed> => {
    try {
      const ended = await sessionNow(sent);
      if (ended) return ended;
      const answer = await askForAccess(sent, signal);
      if (signal.aborted) return { kind: "unavailable", error: signal.reason };
      if (answer.kind === "unavailable") return outlivedRefreshToken(sent) ? { kind: "signedOut" } : answer;
      if (failing?.refresh === sent) failing = null;
      if (answer.kind === "signedOut") return (await sessionNow(sent)) ?? answer;
      if (answer.kind !== "token") return answer;
      if (await storeIfCurrent(sent, answer)) return { kind: "token", access: answer.access };
      return (await sessionNow(sent)) ?? { kind: "signedOut" };
    } finally {
      flights.delete(sent);
    }
  };

  const refreshToken = (sent: string | null): Promise<Refreshed> => {
    if (!sent) return Promise.resolve({ kind: "signedOut" });
    const joined = flights.get(sent);
    if (joined) return joined.answer;
    const cancel = new AbortController();
    const answer = settle(sent, cancel.signal);
    flights.set(sent, { answer, cancel });
    return answer;
  };

  const authHeader = async (
    endpoint: string,
    session: string | null
  ): Promise<{ token: string | null; refreshed?: Refreshed }> => {
    if (needsNoSession(endpoint)) return { token: null };
    const access = await tokens.getAccessToken();
    if (!access) return { token: null };
    const exp = decodeJwtExp(access);
    if (exp === null || !isExpiryClose(exp)) return { token: access };
    const refreshed = await refreshToken(session);
    if (refreshed.kind === "token") return { token: refreshed.access, refreshed };
    if (refreshed.kind === "superseded") throw sessionChanged(endpoint);
    return { token: await tokens.getAccessToken(), refreshed };
  };

  const ownedByAnotherSession = async (session: string | null): Promise<boolean> => {
    const stored = await tokens.getRefreshToken();
    return stored !== null && stored !== session;
  };

  const storedSince = async (sent: string | null, session: string): Promise<Refreshed | null> => {
    const access = await tokens.getAccessToken();
    if (!access || access === sent) return null;
    return (await tokens.getRefreshToken()) === session ? { kind: "token", access } : { kind: "superseded" };
  };

  const refreshSettled = async (): Promise<void> => {
    await Promise.all([...flights.values()].map(flight => flight.answer));
  };

  const cancelRefreshes = async (): Promise<void> => {
    const pending = [...flights.values()];
    for (const flight of pending) flight.cancel.abort(new Error(REFRESH_CANCELLED));
    await Promise.all(pending.map(flight => flight.answer));
  };

  const request = async <T>(endpoint: string, requestOptions: RequestOptions = {}): Promise<T> => {
    const { responseType = "auto", onlyForUser, ...options } = requestOptions;
    const headers = new Headers(options.headers ?? {});
    const refuseOtherUser = (bearer: string | null) => {
      if (onlyForUser !== undefined && userIdFromAccessToken(bearer) !== onlyForUser) throw userMoved(endpoint);
    };

    const session = await tokens.getRefreshToken();
    const { token, refreshed: early } = await authHeader(endpoint, session);
    refuseOtherUser(token);
    if (token) headers.set("Authorization", `Bearer ${token}`);

    const rawBody = options.body;
    let body: BodyInit | undefined;
    if (rawBody === undefined || rawBody === null) {
      body = undefined;
    } else if (isFormData(rawBody) || isBinary(rawBody)) {
      body = rawBody;
    } else if (typeof rawBody === "string") {
      body = rawBody;
      if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    } else {
      body = JSON.stringify(rawBody);
      if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    }

    const init: RequestInit = {
      ...options,
      headers,
      body,
      ...(config.useCredentials ? { credentials: "include" } : {}),
    };

    let response = await doFetch(`${resolveRoot()}${endpoint}`, init);
    let freshTokenRefused = false;

    // Reactive refresh + single retry on 401.
    const current =
      response.status === 401 && !endpoint.includes("/auth/token/") && !needsNoSession(endpoint) && session !== null
        ? await sessionNow(session)
        : undefined;
    if (session !== null && (current === null || current?.kind === "token")) {
      const renewed = current?.kind === "token" && current.access !== token ? current : null;
      const refreshed = renewed ?? early ?? (await storedSince(token, session)) ?? (await refreshToken(session));
      if (refreshed.kind === "unavailable") throw refreshUnavailable(endpoint, refreshed);
      freshTokenRefused = refreshed.kind === "token";
      if (refreshed.kind === "token" && (renewed !== null || !early)) {
        refuseOtherUser(refreshed.access);
        headers.set("Authorization", `Bearer ${refreshed.access}`);
        response = await doFetch(`${resolveRoot()}${endpoint}`, { ...init, headers });
      }
    }

    if (!response.ok) {
      let parsedBody: unknown;
      try {
        parsedBody = await response.clone().json();
      } catch {
        parsedBody = undefined;
      }
      if (response.status === 500) config.onServerError?.(endpoint, response.clone(), options.method ?? "GET");
      if (response.status === 401 && !(await ownedByAnotherSession(session))) {
        if (config.onUnauthorized) {
          await config.onUnauthorized(endpoint, response.clone(), session);
        } else if (!needsNoSession(endpoint)) {
          await tokens.clearTokens();
          config.onAuthError?.();
        }
      }
      throw new ApiError(
        response.status,
        endpoint,
        `API error: ${response.status} ${response.statusText}`,
        parsedBody,
        // A 500 is an unhandled exception; whatever its body says is not for users.
        response.status === 500 ? null : extractServerMessage(parsedBody),
        response.status === 401 &&
          !freshTokenRefused &&
          !endpoint.includes("/auth/token/") &&
          !needsNoSession(endpoint),
        retryAfterMs(response.headers.get("retry-after"))
      );
    }

    // T is the caller's claim about the endpoint, not checked here: callers
    // validate with the endpoint's schema (see util/parse.ts). Leave T out (it
    // is then unknown) unless the caller deliberately trusts the endpoint.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the one unchecked boundary, see above
    return (await readBody(response, responseType, endpoint).catch((error: unknown) => {
      throw error instanceof ForeignAnswerError ? error : markNetworkFailure(error);
    })) as T;
  };

  return {
    request,
    get: <T>(endpoint: string) => request<T>(endpoint, { method: "GET" }),
    post: <T>(endpoint: string, data?: unknown) => request<T>(endpoint, { method: "POST", body: data }),
    patch: <T>(endpoint: string, data?: unknown) => request<T>(endpoint, { method: "PATCH", body: data }),
    delete: <T>(endpoint: string, data?: unknown) => request<T>(endpoint, { method: "DELETE", body: data }),
    getBlob: (endpoint: string) => request<Blob>(endpoint, { method: "GET", responseType: "blob" }),
    resolveBaseUrl: resolveRoot,
    refreshSettled,
    cancelRefreshes,
    refreshSession: async (): Promise<RefreshOutcome> => (await refreshToken(await tokens.getRefreshToken())).kind,
  };
}
