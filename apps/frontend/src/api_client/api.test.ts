/**
 * apiClient turns a failed response into an ApiError. Only `serverMessage`
 * is safe to show a user, so it must stay null whenever the backend did not
 * actually send a readable message. See issue #492.
 */
import { endpoints } from "@librephotos/api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "../util/defined.test-utils";
import { apiClient, ApiError } from "./api";

vi.mock("../service/notifications", () => ({
  notification: new Proxy({}, { get: () => () => {} }),
}));
// The full page loads the session ends with (jsdom cannot navigate).
const pageLoads = vi.hoisted(() => [] as string[]);
vi.mock("./pageLoad", () => ({ loadPage: (url: string) => pageLoads.push(url) }));

function stubResponse(status: number, body: string | null, contentType = "application/json") {
  const response = new Response(body, {
    status,
    statusText: status === 400 ? "Bad Request" : "Error",
    headers: body === null ? {} : { "Content-Type": contentType },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(response))
  );
}

async function expectApiError(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw new Error(`expected an ApiError, got ${String(error)}`, { cause: error });
  }
  throw new Error("expected the request to reject");
}

describe("apiClient error handling", () => {
  beforeEach(() => {
    // jsdom defaults to about:blank, and handleError reads window.location.pathname
    window.history.pushState({}, "", "/settings");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses the first message from a DRF errors body", async () => {
    stubResponse(
      400,
      JSON.stringify({
        errors: [
          { field: "scan_directory", message: "Scan directory does not exist" },
          { field: "auth", message: "a long DEBUG help paragraph that is not for users" },
        ],
      })
    );

    const error = await expectApiError(apiClient.get("/manage/user/1/"));

    expect(error.status).toBe(400);
    expect(error.serverMessage).toBe("Scan directory does not exist");
    expect(error.message).toBe("Scan directory does not exist");
  });

  it("falls back to the detail field", async () => {
    stubResponse(403, JSON.stringify({ detail: "You do not have permission." }));

    const error = await expectApiError(apiClient.get("/manage/user/1/"));

    expect(error.status).toBe(403);
    expect(error.serverMessage).toBe("You do not have permission.");
  });

  it("leaves serverMessage null for an empty body", async () => {
    stubResponse(400, null);

    const error = await expectApiError(apiClient.get("/manage/user/1/"));

    expect(error.status).toBe(400);
    expect(error.serverMessage).toBeNull();
    expect(error.message).toBe("API error: 400 Bad Request");
  });

  it("leaves serverMessage null for a non-JSON body", async () => {
    stubResponse(502, "<html>Bad Gateway</html>", "text/html");

    const error = await expectApiError(apiClient.get("/manage/user/1/"));

    expect(error.status).toBe(502);
    expect(error.serverMessage).toBeNull();
  });

  it("reports a 500 without a server message, so callers do not show its internal string", async () => {
    stubResponse(500, JSON.stringify({ errors: [{ field: "detail", message: "boom" }] }));

    const error = await expectApiError(apiClient.get("/manage/user/1/"));

    expect(error.status).toBe(500);
    expect(error.serverMessage).toBeNull();
  });
});

function fakeJwt(expSecondsFromNow: number): string {
  const encode = (value: Record<string, string | number>) =>
    btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  const exp = Math.floor(Date.now() / 1000) + expSecondsFromNow;
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ exp })}.signature`;
}

function setCookie(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/`;
}

function clearCookies() {
  document.cookie.split(";").forEach(cookie => {
    const name = cookie.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  });
}

type FetchCall = { url: string; init: RequestInit };
type Route = (call: FetchCall) => Response | Promise<Response>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/**
 * Stub fetch, routing by the first matching URL predicate; anything unmatched
 * gets a 200 JSON body. Returns the recorded calls.
 */
function stubFetch(routes: Array<[(url: string) => boolean, Route]> = []) {
  const calls: FetchCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const call = { url: String(url), init };
      calls.push(call);
      const match = routes.find(([matches]) => matches(call.url));
      return match ? match[1](call) : json({ ok: true });
    })
  );
  return calls;
}

const endsWith = (suffix: string) => (url: string) => url.endsWith(suffix);

/** Resolve after a macrotask so concurrent callers all reach the refresh before it settles. */
const later = <T>(value: T) =>
  new Promise<T>(resolve => {
    setTimeout(() => resolve(value), 10);
  });

async function freshClient() {
  // The API client keeps module-level state (in-flight refresh, logout guard).
  vi.resetModules();
  return import("./api");
}

describe("apiClient token refresh", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/settings");
    clearCookies();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearCookies();
  });

  it("shares one refresh between concurrent requests with an expired token", async () => {
    const { apiClient: client } = await freshClient();
    setCookie("access", fakeJwt(-60));
    setCookie("refresh", "refresh-token");
    const newAccess = fakeJwt(300);
    const calls = stubFetch([[endsWith("/auth/token/refresh/"), () => later(json({ access: newAccess }))]]);

    await Promise.all(Array.from({ length: 5 }, (_, i) => client.get(`/photos/${i}/`)));

    expect(calls.filter(call => call.url.endsWith("/auth/token/refresh/"))).toHaveLength(1);
    const photoCalls = calls.filter(call => call.url.includes("/photos/"));
    expect(photoCalls).toHaveLength(5);
    photoCalls.forEach(call => {
      expect(new Headers(call.init.headers).get("Authorization")).toBe(`Bearer ${newAccess}`);
    });
  });

  it("shares one refresh between concurrent requests that get a 401", async () => {
    const { apiClient: client } = await freshClient();
    setCookie("access", fakeJwt(300));
    setCookie("refresh", "refresh-token");
    const newAccess = fakeJwt(600);
    // The first attempt of every photo request is rejected, the retry succeeds.
    const rejected = new Set<string>();
    const calls = stubFetch([
      [endsWith("/auth/token/refresh/"), () => later(json({ access: newAccess }))],
      [
        url => url.includes("/photos/") && !rejected.has(url),
        ({ url }) => {
          rejected.add(url);
          return json({ detail: "expired" }, 401);
        },
      ],
    ]);

    await Promise.all(Array.from({ length: 5 }, (_, i) => client.get(`/photos/${i}/`)));

    expect(calls.filter(call => call.url.endsWith("/auth/token/refresh/"))).toHaveLength(1);
    const photoCalls = calls.filter(call => call.url.includes("/photos/"));
    expect(photoCalls).toHaveLength(10);
    photoCalls.slice(5).forEach(call => {
      expect(new Headers(call.init.headers).get("Authorization")).toBe(`Bearer ${newAccess}`);
    });
  });

  it("refreshes again once the previous refresh has settled", async () => {
    const { apiClient: client } = await freshClient();
    setCookie("access", fakeJwt(-60));
    setCookie("refresh", "refresh-token");
    // The refreshed token is itself already expired, so the next wave refreshes again.
    const calls = stubFetch([[endsWith("/auth/token/refresh/"), () => later(json({ access: fakeJwt(-30) }))]]);

    await Promise.all([client.get("/a/"), client.get("/b/")]);
    await Promise.all([client.get("/c/"), client.get("/d/")]);

    expect(calls.filter(call => call.url.endsWith("/auth/token/refresh/"))).toHaveLength(2);
  });

  it("logs out only once when concurrent requests fail authentication", async () => {
    const { apiClient: client, ApiError: FreshApiError } = await freshClient();
    setCookie("access", fakeJwt(300));
    setCookie("refresh", "refresh-token");
    const calls = stubFetch([
      [
        endsWith("/auth/token/refresh/"),
        () => later(json({ errors: [{ field: "detail", message: "invalid", code: "token_not_valid" }] }, 401)),
      ],
      [endsWith("/auth/token/blacklist/"), () => later(json({}))],
      [url => url.includes("/photos/"), () => json({ detail: "expired" }, 401)],
    ]);

    const results = await Promise.allSettled(Array.from({ length: 5 }, (_, i) => client.get(`/photos/${i}/`)));

    results.forEach(result => {
      expect(result.status).toBe("rejected");
      const reason: unknown = result.status === "rejected" ? result.reason : undefined;
      expect(reason).toBeInstanceOf(FreshApiError);
      expect(reason instanceof FreshApiError ? reason.status : undefined).toBe(401);
    });
    expect(calls.filter(call => call.url.endsWith("/auth/token/refresh/"))).toHaveLength(1);
    expect(calls.filter(call => call.url.endsWith("/auth/token/blacklist/"))).toHaveLength(1);
  });

  it("loads the login page once, to say the session ran out and come back here", async () => {
    pageLoads.length = 0;
    const { apiClient: client } = await freshClient();
    window.history.pushState({}, "", "/settings?tab=jobs");
    setCookie("access", fakeJwt(300));
    setCookie("refresh", "refresh-token");
    stubFetch([
      [
        endsWith("/auth/token/refresh/"),
        () => later(json({ errors: [{ field: "detail", message: "invalid", code: "token_not_valid" }] }, 401)),
      ],
      [url => url.includes("/photos/"), () => json({ detail: "expired" }, 401)],
    ]);

    await Promise.allSettled(Array.from({ length: 3 }, (_, i) => client.get(`/photos/${i}/`)));

    expect(pageLoads).toEqual(["/login?session=expired&redirect=%2Fsettings%3Ftab%3Djobs"]);
    expect(document.cookie).not.toContain("refresh-token");
  });

  it("drops a stale token once on the login page, however many requests fail", async () => {
    pageLoads.length = 0;
    const { apiClient: client } = await freshClient();
    window.history.pushState({}, "", "/login");
    setCookie("refresh", "stale-refresh-token");
    const calls = stubFetch([
      [
        endsWith("/auth/token/refresh/"),
        () => later(json({ errors: [{ field: "detail", message: "invalid", code: "token_not_valid" }] }, 401)),
      ],
      [endsWith("/auth/token/blacklist/"), () => later(json({}))],
      [url => url.includes("/sitesettings/"), () => json({ detail: "expired" }, 401)],
    ]);

    await Promise.allSettled(Array.from({ length: 3 }, () => client.get("/sitesettings/")));

    expect(calls.filter(call => call.url.endsWith("/auth/token/blacklist/"))).toHaveLength(1);
    expect(pageLoads).toEqual([]);
  });

  it("logs out on the server even when no refresh token is left", async () => {
    // The server clears the HttpOnly jwt cookie, which this script cannot.
    const { apiClient: client } = await freshClient();
    setCookie("access", fakeJwt(300));
    const calls = stubFetch([
      [endsWith("/auth/token/blacklist/"), () => json({ errors: [] }, 400)],
      [url => url.includes("/photos/"), () => json({ detail: "expired" }, 401)],
    ]);

    await expect(client.get("/photos/1/")).rejects.toMatchObject({ status: 401 });

    const logouts = calls.filter(call => call.url.endsWith("/auth/token/blacklist/"));
    expect(logouts).toHaveLength(1);
    expect(defined(logouts[0], "the logout").init.credentials).toBe("include");
    expect(defined(logouts[0], "the logout").init.body).toBe("{}");
  });

  it("ends no session when a sign-in without one is rejected", async () => {
    const { apiClient: client } = await freshClient();
    window.history.pushState({}, "", "/login");
    const calls = stubFetch([[endsWith("/auth/token/obtain/"), () => json({ detail: "No active account" }, 401)]]);

    await expect(client.post("/auth/token/obtain/", { username: "u", password: "p" })).rejects.toMatchObject({
      status: 401,
    });

    expect(calls.filter(call => call.url.endsWith("/auth/token/blacklist/"))).toHaveLength(0);
  });

  it("does not try to refresh when a login attempt is rejected", async () => {
    const { apiClient: client } = await freshClient();
    window.history.pushState({}, "", "/login");
    setCookie("refresh", "stale-refresh-token");
    const calls = stubFetch([
      [endsWith("/auth/token/obtain/"), () => json({ detail: "No active account" }, 401)],
      [endsWith("/auth/token/blacklist/"), () => json({})],
    ]);

    await expect(client.post("/auth/token/obtain/", { username: "u", password: "p" })).rejects.toMatchObject({
      status: 401,
    });

    expect(calls.filter(call => call.url.endsWith("/auth/token/refresh/"))).toHaveLength(0);
  });
});

describe("apiClient refresh across a logout", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/settings");
    clearCookies();
    pageLoads.length = 0;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearCookies();
  });

  it("never writes the access cookie back or resends a request once the logout cleared the cookies", async () => {
    const { apiClient: client } = await freshClient();
    const { clearAuthCookies, getAuthCookie, hasLiveSession } = await import("./authCookies");
    const { beginLogout, redirectToLogin } = await import("./session");
    setCookie("access", fakeJwt(300));
    setCookie("refresh", "refresh-before-logout");
    let answerRefresh: (response: Response) => void = () => undefined;
    let favorites = 0;
    const calls = stubFetch([
      [endsWith("/auth/token/refresh/"), () => new Promise<Response>(resolve => (answerRefresh = resolve))],
      [endsWith("/auth/token/blacklist/"), () => json({})],
      [
        endsWith("/photosedit/favorite/"),
        () => {
          favorites += 1;
          return favorites === 1 ? json({ detail: "expired" }, 401) : json({ ok: true });
        },
      ],
    ]);

    const favorite = client.post("/photosedit/favorite/", { image_hashes: ["x"], favorite: true });
    await later(undefined);
    const refresh = getAuthCookie("refresh");
    beginLogout();
    clearAuthCookies();
    const logout = endpoints.logout(client, refresh);
    await later(undefined);
    expect(calls.filter(call => call.url.endsWith("/auth/token/blacklist/"))).toHaveLength(0);
    answerRefresh(json({ access: fakeJwt(600) }));
    await logout;
    redirectToLogin();

    await expect(favorite).rejects.toMatchObject({ status: 401 });
    expect(calls.map(call => call.url).filter(url => url.includes("/auth/token/"))).toEqual([
      "/api/auth/token/refresh/",
      "/api/auth/token/blacklist/",
    ]);
    expect(getAuthCookie("access")).toBeUndefined();
    expect(hasLiveSession()).toBe(false);
    expect(calls.filter(call => call.url.endsWith("/photosedit/favorite/"))).toHaveLength(1);
    expect(pageLoads).toEqual(["/login"]);
  });

  it("cancels a refresh still running when the logout stops waiting, before it tells the server", async () => {
    const { apiClient: client } = await freshClient();
    const { clearAuthCookies, getAuthCookie } = await import("./authCookies");
    const { beginLogout } = await import("./session");
    setCookie("access", fakeJwt(300));
    setCookie("refresh", "refresh-before-logout");
    let answerRefresh: (response: Response) => void = () => undefined;
    let refreshSignal: AbortSignal | null | undefined;
    let cancelledBeforeBlacklist: boolean | null = null;
    const calls = stubFetch([
      [
        endsWith("/auth/token/refresh/"),
        call => {
          refreshSignal = call.init.signal;
          return new Promise<Response>(resolve => (answerRefresh = resolve));
        },
      ],
      [
        endsWith("/auth/token/blacklist/"),
        () => {
          cancelledBeforeBlacklist = refreshSignal?.aborted ?? null;
          return json({});
        },
      ],
      [endsWith("/photosedit/favorite/"), () => json({ detail: "expired" }, 401)],
    ]);

    const favorite = client.post("/photosedit/favorite/", { image_hashes: ["x"], favorite: true });
    await later(undefined);
    const refresh = getAuthCookie("refresh");
    beginLogout();
    clearAuthCookies();
    await endpoints.logout(client, refresh, 20);
    answerRefresh(json({ access: fakeJwt(600) }));

    await expect(favorite).rejects.toThrow("cancelled");
    expect(cancelledBeforeBlacklist).toBe(true);
    expect(getAuthCookie("access")).toBeUndefined();
    expect(calls.filter(call => call.url.endsWith("/photosedit/favorite/"))).toHaveLength(1);
  });

  it("starts no refresh for a 401 that arrives after the logout cleared the cookies", async () => {
    const { apiClient: client } = await freshClient();
    const { clearAuthCookies, getAuthCookie } = await import("./authCookies");
    const { beginLogout } = await import("./session");
    setCookie("access", fakeJwt(300));
    setCookie("refresh", "refresh-before-logout");
    let answerPhotos: (response: Response) => void = () => undefined;
    const calls = stubFetch([
      [endsWith("/auth/token/blacklist/"), () => json({})],
      [url => url.includes("/photos/"), () => new Promise<Response>(resolve => (answerPhotos = resolve))],
    ]);

    const photos = client.get("/photos/1/");
    await later(undefined);
    const refresh = getAuthCookie("refresh");
    beginLogout();
    clearAuthCookies();
    await endpoints.logout(client, refresh);
    answerPhotos(json({ detail: "expired" }, 401));

    await expect(photos).rejects.toMatchObject({ status: 401 });
    expect(calls.map(call => call.url)).toEqual(["/api/photos/1/", "/api/auth/token/blacklist/"]);
  });

  it("keeps the session when the refresh cannot reach the server", async () => {
    const { apiClient: client } = await freshClient();
    setCookie("access", fakeJwt(300));
    setCookie("refresh", "refresh-token");
    stubFetch([
      [endsWith("/auth/token/refresh/"), () => json({}, 502)],
      [url => url.includes("/photos/"), () => json({ detail: "expired" }, 401)],
    ]);

    await expect(client.get("/photos/1/")).rejects.toMatchObject({ status: 502 });

    expect(document.cookie).toContain("refresh=refresh-token");
    expect(pageLoads).toEqual([]);
  });
});

describe("apiClient session end", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/settings");
    clearCookies();
    pageLoads.length = 0;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearCookies();
  });

  it("loads the login page once for a session however many of its requests fail", async () => {
    const { apiClient: client } = await freshClient();
    stubFetch([
      [
        endsWith("/auth/token/refresh/"),
        () => json({ errors: [{ field: "detail", message: "expired", code: "token_not_valid" }] }, 401),
      ],
      [url => url.includes("/jobs/"), () => json({ detail: "expired" }, 401)],
    ]);
    setCookie("access", "first-session");
    setCookie("refresh", "first-refresh");

    await expect(client.get("/jobs/worker/")).rejects.toMatchObject({ status: 401 });
    await expect(client.get("/jobs/worker/")).rejects.toMatchObject({ status: 401 });

    expect(pageLoads).toHaveLength(1);
  });

  it("sends a session signed in after a login page load that did not happen to the login page when it ends", async () => {
    const { apiClient: client } = await freshClient();
    stubFetch([
      [
        endsWith("/auth/token/refresh/"),
        () => json({ errors: [{ field: "detail", message: "expired", code: "token_not_valid" }] }, 401),
      ],
      [url => url.includes("/jobs/"), () => json({ detail: "expired" }, 401)],
    ]);
    setCookie("access", "first-session");
    setCookie("refresh", "first-refresh");
    await expect(client.get("/jobs/worker/")).rejects.toMatchObject({ status: 401 });
    expect(pageLoads).toHaveLength(1);

    setCookie("access", "second-session");
    setCookie("refresh", "second-refresh");
    await expect(client.get("/jobs/worker/")).rejects.toMatchObject({ status: 401 });

    expect(pageLoads).toHaveLength(2);
  });

  it("ends a session signed in after a login page load that did not happen when another tab logs it out", async () => {
    const { apiClient: client } = await freshClient();
    const { clearAuthCookies } = await import("./authCookies");
    let jobs = 0;
    stubFetch([
      [
        endsWith("/auth/token/refresh/"),
        () => json({ errors: [{ field: "detail", message: "expired", code: "token_not_valid" }] }, 401),
      ],
      [
        url => url.includes("/jobs/"),
        () => {
          jobs += 1;
          if (jobs === 2) clearAuthCookies();
          return json({ detail: "expired" }, 401);
        },
      ],
    ]);
    setCookie("access", "first-session");
    setCookie("refresh", "first-refresh");
    await expect(client.get("/jobs/worker/")).rejects.toMatchObject({ status: 401 });

    setCookie("access", "second-session");
    setCookie("refresh", "second-refresh");
    await expect(client.get("/jobs/worker/")).rejects.toMatchObject({ status: 401 });

    expect(pageLoads).toHaveLength(2);
  });

  it("sends a session signed in after a logout whose login page load did not happen to the login page when it ends", async () => {
    const { apiClient: client } = await freshClient();
    const { beginLogout, redirectToLogin } = await import("./session");
    const { clearAuthCookies } = await import("./authCookies");
    stubFetch([
      [
        endsWith("/auth/token/refresh/"),
        () => json({ errors: [{ field: "detail", message: "expired", code: "token_not_valid" }] }, 401),
      ],
      [url => url.includes("/jobs/"), () => json({ detail: "expired" }, 401)],
    ]);
    setCookie("access", "first-session");
    setCookie("refresh", "first-refresh");
    beginLogout();
    clearAuthCookies();
    redirectToLogin();

    setCookie("access", "second-session");
    setCookie("refresh", "second-refresh");
    await expect(client.get("/jobs/worker/")).rejects.toMatchObject({ status: 401 });

    expect(pageLoads).toEqual(["/login", expect.stringMatching(/^\/login\?session=expired/)]);
  });
});

describe("apiClient request bodies", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/settings");
    clearCookies();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("leaves Content-Type unset for FormData so the browser adds the boundary", async () => {
    const calls = stubFetch();
    const form = new FormData();
    form.append("file", new Blob(["x"]), "x.jpg");

    await apiClient.post("/upload/", form);

    expect(defined(calls[0], "the request").init.body).toBe(form);
    expect(new Headers(defined(calls[0], "the request").init.headers).has("Content-Type")).toBe(false);
  });

  it("sends a JSON Content-Type for a string body that mentions FormData", async () => {
    const calls = stubFetch();

    await apiClient.request("/photos/edit/", { method: "POST", body: JSON.stringify({ caption: "FormData" }) });

    expect(new Headers(defined(calls[0], "the request").init.headers).get("Content-Type")).toBe("application/json");
  });

  it("serializes plain objects as JSON", async () => {
    const calls = stubFetch();

    await apiClient.post("/photos/edit/", { caption: "hi" });

    expect(defined(calls[0], "the request").init.body).toBe(JSON.stringify({ caption: "hi" }));
    expect(new Headers(defined(calls[0], "the request").init.headers).get("Content-Type")).toBe("application/json");
  });
});

describe("apiClient response types", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/settings");
    clearCookies();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Node 22's undici returns its own Blob (with text(), unknown to jsdom's
  // FileReader); Node 24's builds the global one, which under jsdom is jsdom's
  // Blob and has no text(). Browsers have both, so read it either way.
  const readBlobText = (blob: Blob) =>
    typeof blob.text === "function"
      ? blob.text()
      : new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          // readAsText always leaves a string
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
          reader.onerror = () => reject(reader.error);
          reader.readAsText(blob);
        });

  it("returns a Blob when asked, whatever the content type", async () => {
    stubFetch([
      [
        endsWith("/serverlogs"),
        () => new Response("log line", { status: 200, headers: { "Content-Type": "text/plain" } }),
      ],
    ]);

    const blob = await apiClient.getBlob("/serverlogs");

    // Not toBeInstanceOf(Blob): undici's Blob and jsdom's are different classes.
    expect(typeof blob).toBe("object");
    expect(blob.type.split(";")[0]).toBe("text/plain");
    expect(await readBlobText(blob)).toBe("log line");
  });

  it("does not forward responseType to fetch", async () => {
    const calls = stubFetch();

    await apiClient.getBlob("/serverlogs");

    expect(defined(calls[0], "the request").url).toBe("/api/serverlogs");
    expect(defined(calls[0], "the request").init).not.toHaveProperty("responseType");
  });
});
