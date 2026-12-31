import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  createApiClient,
  forUser,
  isNetworkFailure,
  retryAfterMs,
  runningJobId,
  serverFieldErrors,
} from "../transport";
import type { TokenSupplier } from "../transport";
import { defined } from "./defined";

/** A non-expiring JWT (exp far in the future) so the proactive refresh path is skipped. */
const FUTURE_JWT =
  "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ exp: 9999999999, user_id: 1 })).toString("base64url") + ".sig";
/** An already-expired JWT (exp in the past) to trigger proactive refresh. */
const EXPIRED_JWT =
  "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ exp: 1, user_id: 1 })).toString("base64url") + ".sig";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function refusedRefresh(message: string, status = 401): Response {
  return jsonResponse({ errors: [{ field: "detail", message, code: "token_not_valid" }] }, status);
}

/** Build a fetch-compatible mock from a (url, init) handler. */
function mockFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init));
}

function makeTokens() {
  const store: { access: string | null; refresh: string | null } = { access: FUTURE_JWT, refresh: "refresh-1" };
  const tokens: TokenSupplier = {
    getAccessToken: vi.fn(() => store.access),
    getRefreshToken: vi.fn(() => store.refresh),
    setAccessToken: vi.fn((t: string) => {
      store.access = t;
    }),
    clearTokens: vi.fn(() => {
      store.access = null;
      store.refresh = null;
    }),
  };
  return { tokens, store };
}

describe("createApiClient transport", () => {
  beforeEach(() => vi.clearAllMocks());

  it("prefixes baseUrl with /api and attaches the bearer token", async () => {
    const fetchMock = mockFetch(async () => jsonResponse({ ok: true }));
    const { tokens } = makeTokens();
    const client = createApiClient({ baseUrl: "https://demo.example.com/", tokens, fetch: fetchMock });

    const data = await client.get<{ ok: boolean }>("/user/1/");

    expect(data).toEqual({ ok: true });
    const [url, init] = defined(fetchMock.mock.calls[0]);
    expect(url).toBe("https://demo.example.com/api/user/1/");
    expect(new Headers(defined(init).headers).get("Authorization")).toBe(`Bearer ${FUTURE_JWT}`);
  });

  it("JSON-encodes object bodies and sets Content-Type", async () => {
    const fetchMock = mockFetch(async () => jsonResponse({ id: 9 }));
    const { tokens } = makeTokens();
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });

    await client.post("/albums/user/", { title: "Trip" });

    const [, init] = defined(fetchMock.mock.calls[0]);
    expect(defined(init).body).toBe(JSON.stringify({ title: "Trip" }));
    expect(new Headers(defined(init).headers).get("Content-Type")).toBe("application/json");
  });

  it("refreshes proactively when the access token is about to expire", async () => {
    const { tokens, store } = makeTokens();
    store.access = EXPIRED_JWT;
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/")) return jsonResponse({ access: FUTURE_JWT });
      return jsonResponse({ ok: true });
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });

    await client.get("/photos/recentlyadded/");

    expect(tokens.setAccessToken).toHaveBeenCalledWith(FUTURE_JWT);
    const dataCall = fetchMock.mock.calls.find(([u]) => String(u).includes("/photos/recentlyadded/"));
    expect(new Headers(dataCall?.[1]?.headers).get("Authorization")).toBe(`Bearer ${FUTURE_JWT}`);
  });

  it("reactively refreshes + retries once on a 401", async () => {
    const { tokens } = makeTokens();
    let calls = 0;
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/")) return jsonResponse({ access: FUTURE_JWT });
      calls += 1;
      return calls === 1 ? jsonResponse({ detail: "expired" }, 401) : jsonResponse({ ok: true });
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });

    const data = await client.get<{ ok: boolean }>("/user/1/");
    expect(data).toEqual({ ok: true });
    expect(tokens.setAccessToken).toHaveBeenCalledWith(FUTURE_JWT);
  });

  it("clears tokens and fires onAuthError when refresh fails on a 401", async () => {
    const { tokens } = makeTokens();
    const onAuthError = vi.fn<() => void>();
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/")) return refusedRefresh("bad");
      return jsonResponse({ detail: "expired" }, 401);
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock, onAuthError });

    await expect(client.get("/user/1/")).rejects.toBeInstanceOf(ApiError);
    expect(tokens.clearTokens).toHaveBeenCalled();
    expect(onAuthError).toHaveBeenCalled();
  });

  it("supports a function baseUrl (runtime server URL change)", async () => {
    let base = "https://one.example.com";
    const fetchMock = mockFetch(async () => jsonResponse({ ok: true }));
    const { tokens } = makeTokens();
    const client = createApiClient({ baseUrl: () => base, tokens, fetch: fetchMock });

    await client.get("/x");
    base = "https://two.example.com";
    await client.get("/x");

    expect(defined(fetchMock.mock.calls[0])[0]).toBe("https://one.example.com/api/x");
    expect(defined(fetchMock.mock.calls[1])[0]).toBe("https://two.example.com/api/x");
  });
});

function jwtExpiringAt(exp: number): string {
  return "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ exp, user_id: 1 })).toString("base64url") + ".sig";
}

function deferredResponse() {
  let resolve: (response: Response) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<Response>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

function authOf(init: RequestInit | undefined): string | null {
  return new Headers(init?.headers).get("Authorization");
}

describe("createApiClient refresh across a session change", () => {
  beforeEach(() => vi.clearAllMocks());

  function clientWithPendingRefresh(onAuthError = vi.fn<() => void>()) {
    const { tokens, store } = makeTokens();
    const refreshReply = deferredResponse();
    const sent: (string | null)[] = [];
    const fetchMock = mockFetch(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/token/refresh/")) return refreshReply.promise;
      sent.push(authOf(init));
      return sent.length === 1 ? jsonResponse({ detail: "expired" }, 401) : jsonResponse({ ok: true });
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock, onAuthError });
    return { client, tokens, store, refreshReply, sent, onAuthError };
  }

  it("stores nothing and sends nothing more when the tokens are cleared while the refresh is in flight", async () => {
    const { client, tokens, store, refreshReply, sent, onAuthError } = clientWithPendingRefresh();
    const request = client.post("/photosedit/favorite/", { image_hashes: ["x"] });
    await settle();

    store.access = null;
    store.refresh = null;
    refreshReply.resolve(jsonResponse({ access: "minted-before-logout" }));

    await expect(request).rejects.toMatchObject({ status: 401 });
    expect(tokens.setAccessToken).not.toHaveBeenCalled();
    expect(store.access).toBeNull();
    expect(sent).toEqual([`Bearer ${FUTURE_JWT}`]);
    expect(onAuthError).toHaveBeenCalled();
  });

  it("leaves another session's tokens alone when they replaced the refresh token mid-flight", async () => {
    const { client, tokens, store, refreshReply, sent, onAuthError } = clientWithPendingRefresh();
    const request = client.get("/sync/photos/");
    await settle();

    store.access = "access-of-the-next-account";
    store.refresh = "refresh-of-the-next-account";
    refreshReply.resolve(jsonResponse({ access: "access-of-the-old-account" }));

    await expect(request).rejects.toMatchObject({ status: 401 });
    expect(tokens.setAccessToken).not.toHaveBeenCalled();
    expect(tokens.clearTokens).not.toHaveBeenCalled();
    expect(onAuthError).not.toHaveBeenCalled();
    expect(store).toEqual({ access: "access-of-the-next-account", refresh: "refresh-of-the-next-account" });
    expect(sent).toEqual([`Bearer ${FUTURE_JWT}`]);
  });

  it("does not send a request whose proactive refresh another session superseded", async () => {
    const { tokens, store } = makeTokens();
    store.access = EXPIRED_JWT;
    const refreshReply = deferredResponse();
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/")) return refreshReply.promise;
      return jsonResponse({ ok: true });
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });
    const request = client.get("/photos/recentlyadded/");
    await settle();

    store.refresh = "refresh-of-the-next-account";
    refreshReply.resolve(jsonResponse({ access: FUTURE_JWT }));

    await expect(request).rejects.toMatchObject({ status: 401 });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "https://demo.example.com/api/auth/token/refresh/",
    ]);
    expect(tokens.setAccessToken).not.toHaveBeenCalled();
  });

  it("does not start a refresh for a 401 that arrives after the tokens were cleared", async () => {
    const { tokens, store } = makeTokens();
    const onAuthError = vi.fn<() => void>();
    const reply = deferredResponse();
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/")) return jsonResponse({ access: "minted-after-logout" });
      return reply.promise;
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock, onAuthError });
    const request = client.get("/photos/1/");
    await settle();

    store.access = null;
    store.refresh = null;
    reply.resolve(jsonResponse({ detail: "expired" }, 401));

    await expect(request).rejects.toMatchObject({ status: 401 });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(["https://demo.example.com/api/photos/1/"]);
    expect(onAuthError).toHaveBeenCalled();
  });

  it("starts no refresh when the tokens are cleared between the 401 check and the refresh's own check", async () => {
    const { tokens, store } = makeTokens();
    const onAuthError = vi.fn<() => void>();
    let reads = 0;
    vi.mocked(tokens.getRefreshToken).mockImplementation(() => {
      reads += 1;
      const stored = store.refresh;
      if (reads === 2) {
        store.access = null;
        store.refresh = null;
      }
      return stored;
    });
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/")) return jsonResponse({ access: "minted-after-logout" });
      return jsonResponse({ detail: "expired" }, 401);
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock, onAuthError });

    await expect(client.get("/photos/1/")).rejects.toMatchObject({ status: 401 });

    expect(reads).toBeGreaterThanOrEqual(3);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(["https://demo.example.com/api/photos/1/"]);
    expect(tokens.setAccessToken).not.toHaveBeenCalled();
    expect(store).toEqual({ access: null, refresh: null });
  });

  it("does not sign the next account out when an old refresh call answers 401", async () => {
    const { tokens, store } = makeTokens();
    const onAuthError = vi.fn<() => void>();
    const refreshReply = deferredResponse();
    const fetchMock = mockFetch(async () => refreshReply.promise);
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock, onAuthError });
    const oldRefresh = client.post("/auth/token/refresh/", { refresh: "refresh-1" });
    await settle();

    store.access = "access-of-the-next-account";
    store.refresh = "refresh-of-the-next-account";
    refreshReply.resolve(refusedRefresh("Token is blacklisted"));

    await expect(oldRefresh).rejects.toMatchObject({ status: 401 });
    expect(tokens.clearTokens).not.toHaveBeenCalled();
    expect(onAuthError).not.toHaveBeenCalled();
    expect(store.refresh).toBe("refresh-of-the-next-account");
  });

  it("never retries a request of the old session with the next account's token", async () => {
    const { tokens, store } = makeTokens();
    const onAuthError = vi.fn<() => void>();
    const reply = deferredResponse();
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/")) return jsonResponse({ access: "minted-for-the-next-account" });
      return reply.promise;
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock, onAuthError });
    const request = client.get("/sync/photos/");
    await settle();

    store.access = "access-of-the-next-account";
    store.refresh = "refresh-of-the-next-account";
    reply.resolve(jsonResponse({ detail: "expired" }, 401));

    await expect(request).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(tokens.clearTokens).not.toHaveBeenCalled();
    expect(onAuthError).not.toHaveBeenCalled();
  });

  it("never lets a request of the next session share the old session's refresh", async () => {
    const { tokens, store } = makeTokens();
    const onAuthError = vi.fn<() => void>();
    const oldRefresh = deferredResponse();
    const sentRefreshTokens: unknown[] = [];
    const fetchMock = mockFetch(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/token/refresh/")) {
        const body: unknown = JSON.parse(String(init?.body));
        const refresh = typeof body === "object" && body !== null && "refresh" in body ? body.refresh : null;
        sentRefreshTokens.push(refresh);
        return refresh === "refresh-1" ? oldRefresh.promise : jsonResponse({ access: "access-of-the-next-account" });
      }
      return authOf(init) === "Bearer access-of-the-next-account"
        ? jsonResponse({ ok: true })
        : jsonResponse({ detail: "expired" }, 401);
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock, onAuthError });
    const oldRequest = client.get("/sync/photos/");
    await settle();

    store.access = "expired-access-of-the-next-account";
    store.refresh = "refresh-of-the-next-account";
    const nextRequest = client.get("/photos/recentlyadded/");
    await settle();
    oldRefresh.resolve(refusedRefresh("Token is blacklisted"));

    await expect(nextRequest).resolves.toEqual({ ok: true });
    await expect(oldRequest).rejects.toMatchObject({ status: 401 });
    expect(sentRefreshTokens).toEqual(["refresh-1", "refresh-of-the-next-account"]);
    expect(tokens.clearTokens).not.toHaveBeenCalled();
    expect(onAuthError).not.toHaveBeenCalled();
    expect(store.refresh).toBe("refresh-of-the-next-account");
  });

  it("prefers the supplier's own check-and-set, so nothing can run between the check and the write", async () => {
    const { tokens, store } = makeTokens();
    const setAccessTokenFor = vi.fn((refresh: string, token: string) => {
      if (store.refresh !== refresh) return false;
      store.access = token;
      return true;
    });
    const refreshReply = deferredResponse();
    let calls = 0;
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/")) return refreshReply.promise;
      calls += 1;
      return calls === 1 ? jsonResponse({ detail: "expired" }, 401) : jsonResponse({ ok: true });
    });
    const client = createApiClient({
      baseUrl: "https://demo.example.com",
      tokens: { ...tokens, setAccessTokenFor },
      fetch: fetchMock,
    });
    const request = client.get("/user/1/");
    await settle();
    refreshReply.resolve(jsonResponse({ access: "fresh" }));

    await expect(request).resolves.toEqual({ ok: true });
    expect(setAccessTokenFor).toHaveBeenCalledWith("refresh-1", "fresh");
    expect(tokens.setAccessToken).not.toHaveBeenCalled();
  });

  it("still stores the answer and retries when the refresh token did not change", async () => {
    const { client, tokens, refreshReply, sent } = clientWithPendingRefresh();
    const request = client.get("/user/1/");
    await settle();

    refreshReply.resolve(jsonResponse({ access: "fresh" }));

    await expect(request).resolves.toEqual({ ok: true });
    expect(tokens.setAccessToken).toHaveBeenCalledWith("fresh");
    expect(sent).toEqual([`Bearer ${FUTURE_JWT}`, "Bearer fresh"]);
  });
});

describe("createApiClient refresh cancelled by a logout", () => {
  beforeEach(() => vi.clearAllMocks());

  function clientWithStuckRefresh() {
    const { tokens, store } = makeTokens();
    const onAuthError = vi.fn<() => void>();
    const refreshReply = deferredResponse();
    const signals: (AbortSignal | null | undefined)[] = [];
    const fetchMock = mockFetch(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/token/refresh/")) {
        signals.push(init?.signal);
        return refreshReply.promise;
      }
      return jsonResponse({ detail: "expired" }, 401);
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock, onAuthError });
    return { client, tokens, store, refreshReply, signals, onAuthError, fetchMock };
  }

  it("settles at once, even with a fetch that ignores the signal, and stores nothing that answers later", async () => {
    const { client, tokens, store, refreshReply, signals, onAuthError, fetchMock } = clientWithStuckRefresh();
    const request = client.post("/photosedit/favorite/", { image_hashes: ["x"] });
    await settle();
    expect(signals).toHaveLength(1);

    await client.cancelRefreshes?.();
    refreshReply.resolve(jsonResponse({ access: "minted-too-late" }));

    await expect(request).rejects.toThrow("cancelled");
    expect(defined(signals[0]).aborted).toBe(true);
    await settle();
    expect(tokens.setAccessToken).not.toHaveBeenCalled();
    expect(tokens.clearTokens).not.toHaveBeenCalled();
    expect(onAuthError).not.toHaveBeenCalled();
    expect(store.refresh).toBe("refresh-1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("leaves no refresh in flight after a cancel, whatever its fetch does later", async () => {
    const { client, refreshReply } = clientWithStuckRefresh();
    const first = client.get("/photos/1/").catch((error: unknown) => error);
    await settle();
    await client.cancelRefreshes?.();
    await first;
    refreshReply.resolve(jsonResponse({ access: FUTURE_JWT }));

    await expect(client.refreshSettled?.()).resolves.toBeUndefined();
  });
});

describe("createApiClient 401 and the end of the session", () => {
  beforeEach(() => vi.clearAllMocks());

  it("marks a 401 whose refresh was refused as the end of the session", async () => {
    const { tokens } = makeTokens();
    const fetchMock = mockFetch(async (url: string) =>
      url.endsWith("/auth/token/refresh/") ? refusedRefresh("blacklisted") : jsonResponse({}, 401)
    );
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });

    await expect(client.get("/photos/1/")).rejects.toMatchObject({ status: 401, sessionEnded: true });
  });

  it("marks a 401 that arrives after the tokens were cleared as the end of the session", async () => {
    const { tokens, store } = makeTokens();
    store.refresh = null;
    const client = createApiClient({
      baseUrl: "https://demo.example.com",
      tokens,
      fetch: mockFetch(async () => jsonResponse({}, 401)),
    });

    await expect(client.get("/photos/1/")).rejects.toMatchObject({ status: 401, sessionEnded: true });
  });

  it("does not mark a 401 that a freshly refreshed token got too", async () => {
    const { tokens } = makeTokens();
    const fetchMock = mockFetch(async (url: string) =>
      url.endsWith("/auth/token/refresh/") ? jsonResponse({ access: FUTURE_JWT }) : jsonResponse({}, 401)
    );
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });

    await expect(client.get("/photos/1/")).rejects.toMatchObject({ status: 401, sessionEnded: false });
  });

  it("marks a request whose proactive refresh another session superseded", async () => {
    const { tokens, store } = makeTokens();
    store.access = EXPIRED_JWT;
    const fetchMock = mockFetch(async () => {
      store.refresh = "refresh-of-the-next-account";
      return jsonResponse({ access: FUTURE_JWT });
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });

    await expect(client.get("/photos/1/")).rejects.toMatchObject({ status: 401, sessionEnded: true });
  });
});

describe("createApiClient requests that need no session", () => {
  beforeEach(() => vi.clearAllMocks());

  const endpoints = [
    "/auth/token/obtain/",
    "/auth/password/reset/",
    "/auth/password/reset/confirm/",
    "/auth/sso/config/",
    "/firsttimesetup/",
  ];

  it.each(endpoints)("sends %s without the stored token", async endpoint => {
    const { tokens } = makeTokens();
    const fetchMock = mockFetch(async () => jsonResponse({}));
    const client = createApiClient({ baseUrl: "https://b.example", tokens, fetch: fetchMock });

    await client.post(endpoint, {});

    expect(new Headers(defined(fetchMock.mock.lastCall)[1]?.headers).has("Authorization")).toBe(false);
  });

  it.each(endpoints)("does not refresh a stored session for %s, before it or after its 401", async endpoint => {
    const { tokens, store } = makeTokens();
    store.access = EXPIRED_JWT;
    const fetchMock = mockFetch(async () => jsonResponse({}, 401));
    const client = createApiClient({ baseUrl: "https://b.example", tokens, fetch: fetchMock });

    await expect(client.post(endpoint, {})).rejects.toMatchObject({ status: 401, sessionEnded: false });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([`https://b.example/api${endpoint}`]);
    expect(tokens.clearTokens).not.toHaveBeenCalled();
  });
});

describe("createApiClient 401 after another request's refresh", () => {
  beforeEach(() => vi.clearAllMocks());

  it("retries with the access token a finished refresh stored, without refreshing the same token again", async () => {
    const { tokens } = makeTokens();
    const answers = new Map<string, (response: Response) => void>();
    let refreshes = 0;
    const fetchMock = mockFetch((url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/token/refresh/")) {
        refreshes += 1;
        return Promise.resolve(jsonResponse({ access: `fresh-${refreshes}` }));
      }
      if (new Headers(init?.headers).get("Authorization") !== `Bearer ${FUTURE_JWT}`) {
        return Promise.resolve(jsonResponse({ ok: true }));
      }
      return new Promise<Response>(resolve => answers.set(url, resolve));
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });

    const first = client.get("/jobs/worker/");
    const second = client.get("/photos/days/");
    await vi.waitFor(() => expect(answers.size).toBe(2));
    defined(answers.get("https://demo.example.com/api/jobs/worker/"))(jsonResponse({}, 401));
    await expect(first).resolves.toEqual({ ok: true });
    defined(answers.get("https://demo.example.com/api/photos/days/"))(jsonResponse({}, 401));

    await expect(second).resolves.toEqual({ ok: true });
    expect(refreshes).toBe(1);
    const retry = defined(fetchMock.mock.calls[fetchMock.mock.calls.length - 1]);
    expect(retry[0]).toBe("https://demo.example.com/api/photos/days/");
    expect(new Headers(defined(retry[1]).headers).get("Authorization")).toBe("Bearer fresh-1");
  });

  it("does not retry with another session's access token stored between the session check and its read", async () => {
    const { tokens, store } = makeTokens();
    let accessReads = 0;
    tokens.getAccessToken = vi.fn(() => {
      accessReads += 1;
      if (accessReads === 2) {
        store.refresh = "refresh-of-the-next-account";
        store.access = "access-of-the-next-account";
      }
      return store.access;
    });
    const onUnauthorized = vi.fn<(endpoint: string, response: Response, session: string | null) => void>();
    const fetchMock = mockFetch(async () => jsonResponse({}, 401));
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock, onUnauthorized });

    await expect(client.get("/photos/1/")).rejects.toMatchObject({ status: 401, sessionEnded: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const authorizations = fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get("Authorization"));
    expect(authorizations).toEqual([`Bearer ${FUTURE_JWT}`]);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("refreshes when the access token is still the one the refused request was sent with", async () => {
    const { tokens } = makeTokens();
    let refreshes = 0;
    const fetchMock = mockFetch(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/token/refresh/")) {
        refreshes += 1;
        return jsonResponse({ access: "fresh" });
      }
      return new Headers(init?.headers).get("Authorization") === "Bearer fresh"
        ? jsonResponse({ ok: true })
        : jsonResponse({}, 401);
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });

    await expect(client.get("/photos/1/")).resolves.toEqual({ ok: true });
    expect(refreshes).toBe(1);
  });
});

describe("createApiClient refresh that cannot reach the server", () => {
  beforeEach(() => vi.clearAllMocks());

  function clientWhoseRefresh(answer: () => Promise<Response>) {
    const { tokens, store } = makeTokens();
    const onAuthError = vi.fn<() => void>();
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/")) return answer();
      return jsonResponse({ detail: "expired" }, 401);
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock, onAuthError });
    return { client, tokens, store, onAuthError };
  }

  it.each([
    [502, 502],
    [503, 503],
    [429, 429],
    [403, 503],
    [404, 503],
  ])("keeps the session and rejects with a retryable %i as %i", async (status, surfaced) => {
    const { client, tokens, store, onAuthError } = clientWhoseRefresh(async () => jsonResponse({}, status));

    await expect(client.get("/user/1/")).rejects.toMatchObject({ status: surfaced, endpoint: "/user/1/" });
    expect(tokens.clearTokens).not.toHaveBeenCalled();
    expect(onAuthError).not.toHaveBeenCalled();
    expect(store.refresh).toBe("refresh-1");
  });

  it("keeps the session on a dropped connection and rejects with the network error", async () => {
    const offline = new TypeError("Network request failed");
    const { client, tokens, store, onAuthError } = clientWhoseRefresh(async () => Promise.reject(offline));

    await expect(client.get("/user/1/")).rejects.toBe(offline);
    expect(tokens.clearTokens).not.toHaveBeenCalled();
    expect(onAuthError).not.toHaveBeenCalled();
    expect(store.refresh).toBe("refresh-1");
  });

  it("keeps the session when the refresh answers without a token", async () => {
    const { client, tokens, onAuthError } = clientWhoseRefresh(async () => jsonResponse({}));

    await expect(client.get("/user/1/")).rejects.toThrow("without a token");
    expect(tokens.clearTokens).not.toHaveBeenCalled();
    expect(onAuthError).not.toHaveBeenCalled();
  });

  it.each([400, 401])("signs out when the refresh endpoint answers %i", async status => {
    const { client, tokens, onAuthError } = clientWhoseRefresh(async () => refusedRefresh("no", status));

    await expect(client.get("/user/1/")).rejects.toMatchObject({ status: 401 });
    expect(tokens.clearTokens).toHaveBeenCalled();
    expect(onAuthError).toHaveBeenCalled();
  });

  it.each([
    [
      "a captive portal's page",
      401,
      () =>
        new Response("<html>Sign in to the hotel Wi-Fi</html>", {
          status: 401,
          headers: { "content-type": "text/html" },
        }),
    ],
    [
      "a proxy's page",
      400,
      () => new Response("<html>400 Bad Request</html>", { status: 400, headers: { "content-type": "text/html" } }),
    ],
    ["a proxy's JSON", 401, () => jsonResponse({ detail: "Unauthorized" }, 401)],
    ["an empty answer", 400, () => new Response("", { status: 400 })],
  ])("keeps the session when %s answers the refresh with %i (#3277)", async (_name, _status, answer) => {
    const { client, tokens, store, onAuthError } = clientWhoseRefresh(async () => answer());

    await expect(client.get("/user/1/")).rejects.toMatchObject({ status: 503 });
    expect(tokens.clearTokens).not.toHaveBeenCalled();
    expect(onAuthError).not.toHaveBeenCalled();
    expect(store.refresh).toBe("refresh-1");
  });

  it("ends the session once the refresh has failed, without a break, for longer than the token had left", async () => {
    vi.useFakeTimers({ toFake: ["Date", "performance"] });
    try {
      const start = Date.now();
      const { client, tokens, store, onAuthError } = clientWhoseRefresh(async () => jsonResponse({}, 500));
      store.refresh = jwtExpiringAt(Math.floor(start / 1000) + 60);

      await expect(client.get("/user/1/")).rejects.toMatchObject({ status: 500 });
      vi.setSystemTime(start + 2 * 3600_000);
      await expect(client.get("/user/1/")).rejects.toMatchObject({ status: 500 });
      expect(tokens.clearTokens).not.toHaveBeenCalled();

      vi.advanceTimersByTime(30_000);
      await expect(client.get("/user/1/")).rejects.toMatchObject({ status: 500 });
      expect(tokens.clearTokens).not.toHaveBeenCalled();

      vi.advanceTimersByTime(31_000);
      await expect(client.get("/user/1/")).rejects.toMatchObject({ status: 401 });
      expect(tokens.clearTokens).toHaveBeenCalled();
      expect(onAuthError).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("never ends the session on one failure, even when the client clock says the token expired", async () => {
    const { client, tokens, store } = clientWhoseRefresh(async () => jsonResponse({}, 500));
    store.refresh = jwtExpiringAt(Math.floor(Date.now() / 1000) - 3600);

    await expect(client.get("/user/1/")).rejects.toMatchObject({ status: 500 });
    expect(tokens.clearTokens).not.toHaveBeenCalled();
  });

  it("refreshes once per request: a 401 after a failed proactive refresh reuses its answer", async () => {
    const { tokens, store } = makeTokens();
    store.access = EXPIRED_JWT;
    let refreshes = 0;
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/")) {
        refreshes += 1;
        return jsonResponse({}, 503);
      }
      return jsonResponse({ detail: "expired" }, 401);
    });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });

    await expect(client.get("/user/1/")).rejects.toMatchObject({ status: 503 });
    expect(refreshes).toBe(1);
    expect(tokens.clearTokens).not.toHaveBeenCalled();
  });
});

describe("createApiClient errors", () => {
  const client = (response: Response, extra: Partial<Parameters<typeof createApiClient>[0]> = {}) =>
    createApiClient({
      baseUrl: "https://demo.example.com",
      tokens: makeTokens().tokens,
      fetch: mockFetch(async () => response.clone()),
      ...extra,
    });

  async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    const error = await promise.then(
      () => {
        throw new Error("expected the request to reject");
      },
      (e: unknown) => e
    );
    if (!(error instanceof ApiError)) throw new Error(`expected an ApiError, got ${String(error)}`);
    return error;
  }

  it("takes serverMessage from the first DRF errors[] message", async () => {
    const response = jsonResponse(
      { errors: [{ field: "scan_directory", message: "Scan directory does not exist" }, { message: "DEBUG help" }] },
      400
    );
    const error = await rejection(client(response).get("/manage/user/1/"));
    expect(error.status).toBe(400);
    expect(error.endpoint).toBe("/manage/user/1/");
    expect(error.serverMessage).toBe("Scan directory does not exist");
    expect(error.message).toBe("API error: 400 ");
  });

  it("takes serverCode from the first errors[] entry", async () => {
    const response = jsonResponse(
      {
        errors: [
          { field: "detail", message: "The captioning model is being downloaded.", code: "model_downloading" },
          { field: "auth", message: "DEBUG help", code: "authentication_help" },
        ],
      },
      503
    );
    const error = await rejection(client(response).post("/photosedit/generateim2txt/"));
    expect(error.status).toBe(503);
    expect(error.serverCode).toBe("model_downloading");
    expect(error.serverMessage).toBe("The captioning model is being downloaded.");
  });

  it("keeps serverCode for a 500, whose message is hidden", async () => {
    const error = await rejection(
      client(jsonResponse({ errors: [{ field: "detail", message: "boom", code: "job_start_failed" }] }, 500)).post(
        "/trainfaces/"
      )
    );
    expect(error.serverMessage).toBeNull();
    expect(error.serverCode).toBe("job_start_failed");
  });

  it("reads Retry-After as seconds or as a date, and leaves it null when absent or unreadable", async () => {
    const after = (value: string) =>
      rejection(client(new Response(null, { status: 503, headers: { "retry-after": value } })).get("/x/"));
    expect((await after("120")).retryAfterMs).toBe(120_000);
    expect((await after("soon")).retryAfterMs).toBeNull();
    expect((await rejection(client(new Response(null, { status: 503 })).get("/x/"))).retryAfterMs).toBeNull();
    expect(retryAfterMs("Wed, 21 Oct 2015 07:28:30 GMT", Date.parse("Wed, 21 Oct 2015 07:28:00 GMT"))).toBe(30_000);
    expect(retryAfterMs("Wed, 21 Oct 2015 07:28:00 GMT", Date.parse("Wed, 21 Oct 2015 07:29:00 GMT"))).toBe(0);
    expect(retryAfterMs("9".repeat(400))).toBeNull();
    expect(retryAfterMs("Infinity")).toBeNull();
  });

  it("marks a request that got no answer as a network failure, and nothing else", async () => {
    const offline = createApiClient({
      baseUrl: "https://demo.example.com",
      tokens: makeTokens().tokens,
      fetch: mockFetch(async () => {
        throw new TypeError("Network request failed");
      }),
    });
    const failure: unknown = await offline.get("/x/").catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(TypeError);
    expect(isNetworkFailure(failure)).toBe(true);
    expect(isNetworkFailure(new TypeError("Network request failed"))).toBe(false);
    expect(isNetworkFailure(await rejection(client(new Response(null, { status: 503 })).get("/x/")))).toBe(false);
  });

  it("leaves serverCode null without an errors[] code", async () => {
    expect((await rejection(client(jsonResponse({ detail: "No permission." }, 403)).get("/x/"))).serverCode).toBeNull();
    expect(
      (await rejection(client(jsonResponse({ errors: [{ field: "x", message: "y" }] }, 400)).get("/x/"))).serverCode
    ).toBeNull();
    expect((await rejection(client(new Response(null, { status: 400 })).get("/x/"))).serverCode).toBeNull();
  });

  it("reads the running job's id from a job_already_running 409", async () => {
    const body = {
      errors: [
        { field: "detail", message: "Scan Photos is already running.", code: "job_already_running", job_id: "j-1" },
      ],
    };
    expect(runningJobId(await rejection(client(jsonResponse(body, 409)).post("/scanphotos/")))).toBe("j-1");
    // Any other failure, or no error at all, has none.
    const conflict = { errors: [{ field: "detail", message: "x", code: "conflict", job_id: "j-1" }] };
    expect(runningJobId(await rejection(client(jsonResponse(conflict, 409)).post("/x/")))).toBeNull();
    expect(runningJobId(new Error("network"))).toBeNull();
  });

  it("lists the fields a 400 refused", async () => {
    const body = {
      errors: [
        { field: "date_pattern", message: "Needs the year.", code: "invalid_date_rule" },
        { field: "condition_path", message: "Must be plain text.", code: "invalid_date_rule" },
        { message: "no field" },
        "junk",
      ],
    };
    expect(serverFieldErrors(await rejection(client(jsonResponse(body, 400)).post("/x/")))).toEqual([
      { field: "date_pattern", message: "Needs the year." },
      { field: "condition_path", message: "Must be plain text." },
    ]);
    // Only a 400 has field errors.
    expect(serverFieldErrors(await rejection(client(jsonResponse(body, 409)).post("/x/")))).toEqual([]);
    expect(serverFieldErrors(new Error("network"))).toEqual([]);
  });

  it("falls back to a string detail", async () => {
    const error = await rejection(client(jsonResponse({ detail: "No permission." }, 403)).get("/x/"));
    expect(error.serverMessage).toBe("No permission.");
    expect(error.body).toEqual({ detail: "No permission." });
  });

  it("leaves serverMessage null for an empty or non-JSON body", async () => {
    const empty = await rejection(client(new Response(null, { status: 400 })).get("/x/"));
    expect(empty.serverMessage).toBeNull();
    const html = await rejection(
      client(new Response("<html>Bad Gateway</html>", { status: 502, headers: { "content-type": "text/html" } })).get(
        "/x/"
      )
    );
    expect(html.serverMessage).toBeNull();
  });

  it("never reports a server message for a 500, and hands onServerError a readable response", async () => {
    const onServerError = vi.fn(async (_endpoint: string, response: Response): Promise<unknown> => response.json());
    const error = await rejection(
      client(jsonResponse({ errors: [{ message: "boom" }] }, 500), { onServerError }).get("/x/")
    );
    expect(error.serverMessage).toBeNull();
    expect(onServerError).toHaveBeenCalledWith("/x/", expect.any(Response), "GET");
    await expect(defined(onServerError.mock.results[0]).value).resolves.toEqual({ errors: [{ message: "boom" }] });
  });

  it("lets onUnauthorized replace the default 401 handling, for the login endpoint too", async () => {
    const { tokens } = makeTokens();
    const onAuthError = vi.fn<() => void>();
    const seen: unknown[] = [];
    const onUnauthorized = vi.fn(async (endpoint: string, response: Response) => {
      seen.push([endpoint, await response.json()]);
    });
    const fetchMock = mockFetch(async () => jsonResponse({ detail: "No active account" }, 401));
    const api = createApiClient({
      baseUrl: "https://demo.example.com",
      tokens,
      fetch: fetchMock,
      onAuthError,
      onUnauthorized,
    });

    const error = await rejection(api.post("/auth/token/obtain/", { username: "u", password: "p" }));

    expect(error.status).toBe(401);
    expect(seen).toEqual([["/auth/token/obtain/", { detail: "No active account" }]]);
    expect(tokens.clearTokens).not.toHaveBeenCalled();
    expect(onAuthError).not.toHaveBeenCalled();
  });

  it("hands onUnauthorized the refresh token the refused request was sent with", async () => {
    const { tokens, store } = makeTokens();
    const onUnauthorized = vi.fn<(endpoint: string, response: Response, session: string | null) => void>();
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/")) return refusedRefresh("blacklisted");
      store.refresh = null;
      return jsonResponse({}, 401);
    });
    const api = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock, onUnauthorized });

    await rejection(api.get("/photos/1/"));

    expect(onUnauthorized).toHaveBeenCalledExactlyOnceWith("/photos/1/", expect.any(Response), "refresh-1");
  });

  it("rejects with the error onUnauthorized throws", async () => {
    const boom = new Error("logged out");
    const api = client(jsonResponse({}, 401), {
      onUnauthorized: () => {
        throw boom;
      },
    });
    await expect(api.get("/auth/token/obtain/")).rejects.toBe(boom);
  });
});

describe("createApiClient bodies and response types", () => {
  function harness(response: () => Response = () => jsonResponse({ ok: true })) {
    const fetchMock = mockFetch(async () => response());
    const api = createApiClient({ baseUrl: "", tokens: makeTokens().tokens, fetch: fetchMock });
    return { api, fetchMock };
  }

  it("sends a JSON Content-Type for a string body", async () => {
    const { api, fetchMock } = harness();
    await api.request("/photos/edit/", { method: "POST", body: JSON.stringify({ caption: "FormData" }) });
    const [, init] = defined(fetchMock.mock.calls[0]);
    expect(defined(init).body).toBe(JSON.stringify({ caption: "FormData" }));
    expect(new Headers(defined(init).headers).get("Content-Type")).toBe("application/json");
  });

  it("keeps an explicit Content-Type for a string body", async () => {
    const { api, fetchMock } = harness();
    await api.request("/x/", { method: "POST", body: "a=b", headers: { "Content-Type": "text/plain" } });
    expect(new Headers(defined(defined(fetchMock.mock.calls[0])[1]).headers).get("Content-Type")).toBe("text/plain");
  });

  it("leaves Content-Type unset for FormData so the runtime adds the boundary", async () => {
    const { api, fetchMock } = harness();
    const form = new FormData();
    form.append("file", new Blob(["x"]), "x.jpg");
    await api.post("/upload/", form);
    const [, init] = defined(fetchMock.mock.calls[0]);
    expect(defined(init).body).toBe(form);
    expect(new Headers(defined(init).headers).has("Content-Type")).toBe(false);
  });

  it("returns a Blob from getBlob whatever the Content-Type, without forwarding responseType", async () => {
    const { api, fetchMock } = harness(
      () => new Response("log line", { status: 200, headers: { "content-type": "text/plain" } })
    );
    const blob = await api.getBlob("/serverlogs");
    expect(blob.type.split(";")[0]).toBe("text/plain");
    expect(await blob.text()).toBe("log line");
    const [url, init] = defined(fetchMock.mock.calls[0]);
    expect(url).toBe("/api/serverlogs");
    expect(init).not.toHaveProperty("responseType");
  });

  it("returns text when asked, even for a JSON response", async () => {
    const { api } = harness();
    await expect(api.request("/x/", { responseType: "text" })).resolves.toBe(JSON.stringify({ ok: true }));
  });

  it("uses the global fetch at call time when none is injected", async () => {
    const api = createApiClient({ baseUrl: "https://demo.example.com", tokens: makeTokens().tokens });
    const stub = mockFetch(async () => jsonResponse({ late: true }));
    vi.stubGlobal("fetch", stub);
    try {
      await expect(api.get("/x/")).resolves.toEqual({ late: true });
      expect(stub).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

function jwtFor(claims: { exp: number; user_id: number | string }): string {
  return "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".sig";
}

describe("forUser", () => {
  beforeEach(() => vi.clearAllMocks());

  const guarded = (tokens: TokenSupplier, fetchMock: typeof fetch) =>
    forUser(createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock }), 1);

  it("sends while the bearer token is the user's", async () => {
    const fetchMock = mockFetch(async () => jsonResponse({ ok: true }));
    const { tokens } = makeTokens();

    await guarded(tokens, fetchMock).post("/upload/complete/", { upload_id: "u1" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = defined(fetchMock.mock.calls[0]);
    expect(defined(init).method).toBe("POST");
    expect(new Headers(defined(init).headers).get("Authorization")).toBe(`Bearer ${FUTURE_JWT}`);
    expect(Object.keys(defined(init))).not.toContain("onlyForUser");
  });

  it("keeps sending after the same user's session was renewed, with the new token", async () => {
    const fetchMock = mockFetch(async () => jsonResponse({ ok: true }));
    const { tokens, store } = makeTokens();
    const renewed = jwtFor({ exp: 9999999998, user_id: "1" });
    store.refresh = "refresh-after-password-change";
    store.access = renewed;

    await guarded(tokens, fetchMock).request("/upload/", { method: "POST", body: "chunk" });

    const [, init] = defined(fetchMock.mock.calls[0]);
    expect(new Headers(defined(init).headers).get("Authorization")).toBe(`Bearer ${renewed}`);
  });

  it("sends nothing once another user's token is stored", async () => {
    const fetchMock = mockFetch(async () => jsonResponse({ ok: true }));
    const { tokens, store } = makeTokens();
    store.refresh = "refresh-bob";
    store.access = jwtFor({ exp: 9999999999, user_id: 2 });

    const error = await guarded(tokens, fetchMock)
      .get("/exists/abc7")
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 401, sessionEnded: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(tokens.clearTokens).not.toHaveBeenCalled();
  });

  it("sends nothing once the user signed out", async () => {
    const fetchMock = mockFetch(async () => jsonResponse({ ok: true }));
    const { tokens, store } = makeTokens();
    store.refresh = null;
    store.access = null;

    await expect(guarded(tokens, fetchMock).get("/exists/abc7")).rejects.toMatchObject({ sessionEnded: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not send with a refreshed token of another user", async () => {
    const { tokens, store } = makeTokens();
    store.access = EXPIRED_JWT;
    const fetchMock = mockFetch(async (url: string) => {
      if (url.endsWith("/auth/token/refresh/"))
        return jsonResponse({ access: jwtFor({ exp: 9999999999, user_id: 2 }) });
      return jsonResponse({ ok: true });
    });

    await expect(guarded(tokens, fetchMock).get("/exists/abc7")).rejects.toMatchObject({ sessionEnded: true });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "https://demo.example.com/api/auth/token/refresh/",
    ]);
  });

  it("reads each token once per request, guarded or not", async () => {
    const fetchMock = mockFetch(async () => jsonResponse({ ok: true }));
    const { tokens } = makeTokens();
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });

    await client.get("/user/1/");
    expect(tokens.getRefreshToken).toHaveBeenCalledTimes(1);
    expect(tokens.getAccessToken).toHaveBeenCalledTimes(1);

    await forUser(client, 1).get("/user/1/");
    expect(tokens.getRefreshToken).toHaveBeenCalledTimes(2);
    expect(tokens.getAccessToken).toHaveBeenCalledTimes(2);
  });

  it("leaves requests outside it unguarded", async () => {
    const fetchMock = mockFetch(async () => jsonResponse({ ok: true }));
    const { tokens, store } = makeTokens();
    store.access = jwtFor({ exp: 9999999999, user_id: 2 });
    const client = createApiClient({ baseUrl: "https://demo.example.com", tokens, fetch: fetchMock });

    await client.get("/user/1/");

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
