import * as SecureStore from "expo-secure-store";
import { ApiError, endpoints, isNetworkFailure } from "@librephotos/api-client";
import { apiClient, RENEWAL_TIMEOUT_MS, renewalApiClient } from "@/lib/apiClient";
import { REQUEST_LIMIT_MS } from "@/lib/requests";
import {
  holdSessionWhile,
  isSessionHeld,
  isSessionRenewing,
  SESSION_HOLD_TIMEOUT_MS,
  waitForSession,
} from "@/lib/sessionGate";
import { sessionTokens, tokenStorage } from "@/lib/tokenStorage";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { jsonResponse } from "@/test/test-utils";

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

type Route = (url: string, init?: RequestInit) => Promise<Response>;

function serve(route: Route): void {
  globalThis.fetch = jest.fn((input: RequestInfo | URL, init?: RequestInit) => route(String(input), init));
}

function refreshTokenSent(init?: RequestInit): unknown {
  const body: unknown = JSON.parse(String(init?.body));
  return typeof body === "object" && body !== null && "refresh" in body ? body.refresh : undefined;
}

function authorization(init?: RequestInit): string | null {
  return new Headers(init?.headers).get("Authorization");
}

async function settle(): Promise<void> {
  for (let round = 0; round < 10; round += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

const storedRefresh = () => SecureStore.getItemAsync("librephotos.refresh");
const storedAccess = () => SecureStore.getItemAsync("librephotos.access");
const realFetch = globalThis.fetch;

beforeEach(async () => {
  useSettingsStore.setState({ serverUrl: "https://photos.test" });
  await tokenStorage.setTokens("old-access", "old-refresh");
  useAuthStore.setState({ status: "authenticated", userId: 1 });
});

afterEach(() => {
  globalThis.fetch = realFetch;
  jest.useRealTimers();
});

describe("holdSessionWhile", () => {
  it("makes other requests wait for the new tokens", async () => {
    let read: Promise<string | null> = Promise.resolve(null);
    await holdSessionWhile(async () => {
      read = Promise.resolve(sessionTokens.getAccessToken());
      await tokenStorage.setTokens("new-access", "new-refresh");
    });

    expect(await read).toBe("new-access");
  });

  it("keeps the session held until the last of two overlapping holds ends", async () => {
    const first = deferred<void>();
    const second = deferred<void>();
    const firstHold = holdSessionWhile(() => first.promise);
    const secondHold = holdSessionWhile(() => second.promise);
    let released = false;
    void waitForSession().then(() => {
      released = true;
    });

    first.resolve();
    await firstHold;
    await Promise.resolve();
    expect(isSessionHeld()).toBe(true);
    expect(released).toBe(false);

    second.resolve();
    await secondHold;
    await Promise.resolve();
    expect(isSessionHeld()).toBe(false);
    expect(released).toBe(true);
  });

  it("lets requests go on when the held work stalls", async () => {
    jest.useFakeTimers();
    void holdSessionWhile(() => new Promise<void>(() => {}));
    let released = false;
    void waitForSession().then(() => {
      released = true;
    });

    jest.advanceTimersByTime(SESSION_HOLD_TIMEOUT_MS);
    await Promise.resolve();

    expect(isSessionHeld()).toBe(false);
    expect(released).toBe(true);
  });
});

describe("a logout during a hold", () => {
  it("releases the hold and clears the tokens for real", async () => {
    const work = deferred<void>();
    let abandoned = false;
    const held = holdSessionWhile(async (hold) => {
      await work.promise;
      abandoned = hold.abandoned;
    });

    await tokenStorage.logOutTokens();
    await waitForSession();

    expect(isSessionHeld()).toBe(false);
    expect(await storedRefresh()).toBeNull();
    expect(await storedAccess()).toBeNull();
    work.resolve();
    await held;
    expect(abandoned).toBe(true);
  });

  it("can read the stored tokens without waiting for the hold", async () => {
    const work = deferred<void>();
    const held = holdSessionWhile(() => work.promise);

    expect(await tokenStorage.getRefreshToken()).toBe("old-refresh");
    expect(await tokenStorage.getAccessToken()).toBe("old-access");

    work.resolve();
    await held;
  });

  it("forgets tokens a sign-in was storing when the logout came", async () => {
    const storing = tokenStorage.setTokens("new-access", "new-refresh");
    await tokenStorage.logOutTokens();
    await storing;

    expect(await storedRefresh()).toBeNull();
    expect(await storedAccess()).toBeNull();
  });

  it("leaves later holds working", async () => {
    const before = deferred<void>();
    const overtaken = holdSessionWhile(() => before.promise);
    await tokenStorage.logOutTokens();
    const after = deferred<void>();
    const later = holdSessionWhile(() => after.promise);

    before.resolve();
    await overtaken;
    expect(isSessionHeld()).toBe(true);

    after.resolve();
    await later;
    expect(isSessionHeld()).toBe(false);
  });
});

describe("a password change whose request never answers", () => {
  it("gives up after the renewal timeout, so the change stops counting as running", async () => {
    jest.useFakeTimers();
    globalThis.fetch = jest.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        })
    );

    const changing = holdSessionWhile(() =>
      endpoints.updateUserPartial(renewalApiClient(), 1, { password: "new-secret-1" })
    );
    const settled = changing.then(
      () => "answered",
      () => "gave up"
    );
    await jest.advanceTimersByTimeAsync(RENEWAL_TIMEOUT_MS - 1);
    expect(isSessionRenewing()).toBe(true);
    await jest.advanceTimersByTimeAsync(1);

    expect(await settled).toBe("gave up");
    expect(isSessionRenewing()).toBe(false);
  });
});

describe("a token refresh that never answers", () => {
  it("gives up at the request limit, so later requests do not wait for it", async () => {
    jest.useFakeTimers();
    let silent = true;
    serve(async (url) => {
      if (url.endsWith("/auth/token/refresh/")) {
        if (silent) return await new Promise<Response>(() => undefined);
        return jsonResponse({ access: "newer-access" });
      }
      return silent ? jsonResponse({ errors: [{ field: "detail", message: "refused", code: "token_not_valid" }] }, 401) : jsonResponse({ ok: true });
    });
    const first = apiClient.get("/photos/").catch((error: unknown) => error);

    await jest.advanceTimersByTimeAsync(REQUEST_LIMIT_MS);
    silent = false;

    expect(isNetworkFailure(await first)).toBe(true);
    expect(await apiClient.get("/photos/")).toEqual({ ok: true });
    expect(useAuthStore.getState().status).toBe("authenticated");
  });
});

describe("a clear that is not a logout", () => {
  it("leaves a password change's hold alone", async () => {
    const change = deferred<void>();
    const changing = holdSessionWhile(() => change.promise);

    await tokenStorage.clearTokens();

    expect(isSessionHeld()).toBe(true);
    expect(await storedRefresh()).toBeNull();
    change.resolve();
    await changing;
    expect(isSessionHeld()).toBe(false);
  });
});

describe("storing a refreshed access token", () => {
  it("stores it only for the refresh token still stored", async () => {
    await tokenStorage.setTokens("new-access", "new-refresh");

    expect(await sessionTokens.setAccessTokenFor("old-refresh", "stale-access")).toBe(false);
    expect(await sessionTokens.setAccessTokenFor("new-refresh", "fresh-access")).toBe(true);
    expect(await storedAccess()).toBe("fresh-access");
  });
});

describe("the app's api client around a password change", () => {
  it("keeps the new session when a request is refused during the hold", async () => {
    const photosAnswer = deferred<Response>();
    const refreshesSent: unknown[] = [];
    serve(async (url, init) => {
      if (url.endsWith("/auth/token/refresh/")) {
        refreshesSent.push(refreshTokenSent(init));
        return refreshTokenSent(init) === "new-refresh"
          ? jsonResponse({ access: "newer-access" })
          : jsonResponse({ errors: [{ field: "detail", message: "refused", code: "token_not_valid" }] }, 401);
      }
      if (authorization(init) === "Bearer newer-access") return jsonResponse({ ok: true });
      return photosAnswer.promise;
    });

    const request = apiClient.get("/photos/");
    await settle();
    await holdSessionWhile(async () => {
      photosAnswer.resolve(jsonResponse({ errors: [{ field: "detail", message: "refused", code: "password_changed" }] }, 401));
      await settle();
      expect(refreshesSent).toEqual([]);
      await tokenStorage.setTokens("new-access", "new-refresh");
    });

    await expect(request).rejects.toBeInstanceOf(ApiError);
    expect(refreshesSent).toEqual([]);
    expect(await storedRefresh()).toBe("new-refresh");
    expect(useAuthStore.getState().status).toBe("authenticated");
  });

  it("keeps the new tokens when a refresh of the old session is answered after the hold", async () => {
    const refreshAnswer = deferred<Response>();
    const refreshSent = deferred<void>();
    serve(async (url) => {
      if (url.endsWith("/auth/token/refresh/")) {
        refreshSent.resolve();
        return refreshAnswer.promise;
      }
      return jsonResponse({ errors: [{ field: "detail", message: "refused", code: "password_changed" }] }, 401);
    });

    const request = apiClient.get("/photos/");
    await refreshSent.promise;
    await holdSessionWhile(() => tokenStorage.setTokens("new-access", "new-refresh"));
    refreshAnswer.resolve(jsonResponse({ errors: [{ field: "detail", message: "refused", code: "token_not_valid" }] }, 401));

    await expect(request).rejects.toBeInstanceOf(ApiError);
    expect(await storedAccess()).toBe("new-access");
    expect(await storedRefresh()).toBe("new-refresh");
    expect(useAuthStore.getState().status).toBe("authenticated");
  });

  it("does not store an access token of the old session that arrives after the hold", async () => {
    const refreshAnswer = deferred<Response>();
    const refreshSent = deferred<void>();
    serve(async (url, init) => {
      if (url.endsWith("/auth/token/refresh/")) {
        refreshSent.resolve();
        return refreshAnswer.promise;
      }
      if (authorization(init) === "Bearer old-session-access") return jsonResponse({ ok: true });
      return jsonResponse({ errors: [{ field: "detail", message: "refused", code: "password_changed" }] }, 401);
    });

    const request = apiClient.get("/photos/");
    await refreshSent.promise;
    await holdSessionWhile(() => tokenStorage.setTokens("new-access", "new-refresh"));
    refreshAnswer.resolve(jsonResponse({ access: "old-session-access" }));

    await request.catch(() => undefined);
    expect(await storedAccess()).toBe("new-access");
  });

  it("does not sign out on a 401 while a password change outlasts its hold", async () => {
    const change = deferred<void>();
    serve(async () => jsonResponse({ errors: [{ field: "detail", message: "refused", code: "token_not_valid" }] }, 401));
    const changing = holdSessionWhile(() => change.promise, 0);
    await settle();

    await expect(apiClient.get("/photos/")).rejects.toBeInstanceOf(ApiError);

    expect(isSessionHeld()).toBe(false);
    expect(await storedRefresh()).toBe("old-refresh");
    expect(useAuthStore.getState().status).toBe("authenticated");
    change.resolve();
    await changing;
  });

  it("does not sign out when the server could not answer the refresh", async () => {
    await tokenStorage.setTokens("old-access", "never-refused-refresh");
    serve(async (url) =>
      url.endsWith("/auth/token/refresh/")
        ? jsonResponse({ errors: [{ field: "detail", message: "refused", code: "unavailable" }] }, 503)
        : jsonResponse({ errors: [{ field: "detail", message: "refused", code: "password_changed" }] }, 401)
    );

    await expect(apiClient.get("/photos/")).rejects.toBeInstanceOf(ApiError);

    expect(await storedRefresh()).toBe("never-refused-refresh");
    expect(useAuthStore.getState().status).toBe("authenticated");
  });

  it("still signs out when the current session's refresh fails", async () => {
    serve(async () => jsonResponse({ errors: [{ field: "detail", message: "refused", code: "token_not_valid" }] }, 401));

    await expect(apiClient.get("/photos/")).rejects.toBeInstanceOf(ApiError);

    expect(await storedRefresh()).toBeNull();
    expect(useAuthStore.getState().status).toBe("unauthenticated");
  });
});
