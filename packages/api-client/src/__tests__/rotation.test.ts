import { describe, expect, it, vi } from "vitest";
import { createApiClient, endpoints, renewalDue } from "..";
import type { RotatedTokens, TokenSupplier } from "../transport";

const DAY = 24 * 60 * 60;

function jwt(claims: Record<string, number | string>): string {
  return `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
}

function refreshToken(name: string, iat: number, exp: number): string {
  return jwt({ name, iat, exp, user_id: 1 });
}

const now = Math.floor(Date.now() / 1000);
const FRESH_ACCESS = jwt({ exp: now + 300, user_id: 1, n: "fresh" });
const DUE = refreshToken("due", now - 6 * DAY, now + DAY);
const YOUNG = refreshToken("young", now - DAY, now + 6 * DAY);
const RENEWED = refreshToken("renewed", now, now + 7 * DAY);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

type Store = { access: string | null; refresh: string | null; rotatedAway: Set<string> };

function rotatingTokens(refresh: string, access: string | null = jwt({ exp: 1, user_id: 1 })) {
  const store: Store = { access, refresh, rotatedAway: new Set() };
  const tokens: TokenSupplier = {
    getAccessToken: () => store.access,
    getRefreshToken: () => store.refresh,
    setAccessToken: token => {
      store.access = token;
    },
    setAccessTokenFor: (sent, token) => {
      if (store.refresh !== sent) return false;
      store.access = token;
      return true;
    },
    setTokensFor: vi.fn((sent: string, pair: RotatedTokens) => {
      if (store.refresh !== sent) return false;
      store.rotatedAway.add(sent);
      store.refresh = pair.refresh;
      store.access = pair.access;
      return true;
    }),
    renewedFrom: (sent, stored) => stored === store.refresh && store.rotatedAway.has(sent),
    clearTokens: () => {
      store.access = null;
      store.refresh = null;
    },
  };
  return { tokens, store };
}

type Sent = { url: string; body: unknown; auth: string | null };

function server(answer: (sent: Sent) => Response | Promise<Response>) {
  const sent: Sent[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const request = { url: String(input), body, auth: new Headers(init?.headers).get("Authorization") };
    sent.push(request);
    return answer(request);
  });
  return { fetch, sent };
}

const refreshes = (sent: Sent[]) => sent.filter(s => s.url.endsWith("/auth/token/refresh/"));

describe("renewalDue", () => {
  it("is due when less than a third of the lifetime is left", () => {
    expect(renewalDue(DUE)).toBe(true);
    expect(renewalDue(YOUNG)).toBe(false);
    expect(renewalDue(jwt({ exp: now + DAY }))).toBe(false);
    expect(renewalDue("not a token")).toBe(false);
  });
});

describe("refresh-token rotation", () => {
  it("asks to rotate a due token and stores the new pair in one write", async () => {
    const { tokens, store } = rotatingTokens(DUE);
    const { fetch, sent } = server(() => json({ access: FRESH_ACCESS, refresh: RENEWED }));
    const client = createApiClient({ baseUrl: "https://h", tokens, fetch });

    expect(await client.refreshSession?.()).toBe("token");

    expect(refreshes(sent).map(s => s.body)).toEqual([{ refresh: DUE, rotate: true }]);
    expect(tokens.setTokensFor).toHaveBeenCalledWith(DUE, { access: FRESH_ACCESS, refresh: RENEWED });
    expect(store.refresh).toBe(RENEWED);
    expect(store.access).toBe(FRESH_ACCESS);
  });

  it("does not ask to rotate a young token, nor without a supplier that stores pairs", async () => {
    const young = rotatingTokens(YOUNG);
    const first = server(() => json({ access: FRESH_ACCESS }));
    await createApiClient({ baseUrl: "https://h", tokens: young.tokens, fetch: first.fetch }).refreshSession?.();
    expect(refreshes(first.sent).map(s => s.body)).toEqual([{ refresh: YOUNG }]);

    const { setTokensFor: _, ...plain } = rotatingTokens(DUE).tokens;
    const second = server(() => json({ access: FRESH_ACCESS }));
    await createApiClient({ baseUrl: "https://h", tokens: plain, fetch: second.fetch }).refreshSession?.();
    expect(refreshes(second.sent).map(s => s.body)).toEqual([{ refresh: DUE }]);
  });

  it("keeps the token when a server that does not rotate answers only an access token", async () => {
    const { tokens, store } = rotatingTokens(DUE);
    const { fetch } = server(() => json({ access: FRESH_ACCESS }));

    expect(await createApiClient({ baseUrl: "https://h", tokens, fetch }).refreshSession?.()).toBe("token");

    expect(store.refresh).toBe(DUE);
    expect(store.access).toBe(FRESH_ACCESS);
    expect(tokens.setTokensFor).not.toHaveBeenCalled();
  });

  it("rotates once for two requests that refresh at the same time", async () => {
    const { tokens, store } = rotatingTokens(DUE);
    let release: () => void = () => undefined;
    const held = new Promise<void>(resolve => {
      release = resolve;
    });
    const { fetch, sent } = server(async request => {
      if (request.url.endsWith("/auth/token/refresh/")) {
        await held;
        return json({ access: FRESH_ACCESS, refresh: RENEWED });
      }
      return json({ ok: request.auth });
    });
    const client = createApiClient({ baseUrl: "https://h", tokens, fetch });

    const both = Promise.all([client.get("/a/"), client.get("/b/")]);
    release();
    expect(await both).toEqual([{ ok: `Bearer ${FRESH_ACCESS}` }, { ok: `Bearer ${FRESH_ACCESS}` }]);

    expect(refreshes(sent)).toHaveLength(1);
    expect(store.refresh).toBe(RENEWED);
  });

  it("goes on with the renewed token when its plain refresh is refused because a rotation won", async () => {
    const { tokens, store } = rotatingTokens(DUE, jwt({ exp: 1, user_id: 1 }));
    const { setTokensFor: _, ...plain } = tokens;
    const { fetch, sent } = server(request => {
      if (request.url.endsWith("/auth/token/refresh/")) {
        store.rotatedAway.add(DUE);
        store.refresh = RENEWED;
        store.access = FRESH_ACCESS;
        return json({ errors: [{ field: "detail", message: "Token is blacklisted", code: "token_not_valid" }] }, 401);
      }
      return json({ ok: request.auth });
    });
    const client = createApiClient({ baseUrl: "https://h", tokens: plain, fetch });

    expect(await client.get("/a/")).toEqual({ ok: `Bearer ${FRESH_ACCESS}` });

    expect(refreshes(sent)).toHaveLength(1);
    expect(store.refresh).toBe(RENEWED);
  });

  it("answers the renewed session when a plain refresh loses to a rotation", async () => {
    const { tokens, store } = rotatingTokens(DUE, jwt({ exp: 1, user_id: 1 }));
    const { setTokensFor: _, ...plain } = tokens;
    const { fetch } = server(() => {
      store.rotatedAway.add(DUE);
      store.refresh = RENEWED;
      store.access = FRESH_ACCESS;
      return json({ errors: [{ field: "detail", message: "Token is blacklisted", code: "token_not_valid" }] }, 401);
    });
    const client = createApiClient({ baseUrl: "https://h", tokens: plain, fetch });

    expect(await client.refreshSession?.()).toBe("token");
    expect(store.refresh).toBe(RENEWED);
  });

  it("goes on with the renewed token when a request of the old one finds it rotated", async () => {
    const { tokens, store } = rotatingTokens(DUE, FRESH_ACCESS);
    const stale = jwt({ exp: now + 300, user_id: 1, n: "stale" });
    store.access = stale;
    const { fetch, sent } = server(request => {
      if (request.url.endsWith("/a/") && request.auth === `Bearer ${stale}`) {
        store.rotatedAway.add(DUE);
        store.refresh = RENEWED;
        store.access = FRESH_ACCESS;
        return json({}, 401);
      }
      return json({ ok: request.auth });
    });
    const client = createApiClient({ baseUrl: "https://h", tokens, fetch });

    expect(await client.get("/a/")).toEqual({ ok: `Bearer ${FRESH_ACCESS}` });

    expect(refreshes(sent)).toHaveLength(0);
    expect(store.refresh).toBe(RENEWED);
  });

  it("revokes a renewed token that arrives after the sign-out, and logs out with the renewed one", async () => {
    const { tokens, store } = rotatingTokens(DUE);
    const { fetch, sent } = server(request =>
      request.url.endsWith("/auth/token/refresh/") ? json({ access: FRESH_ACCESS, refresh: RENEWED }) : json({})
    );
    const client = createApiClient({ baseUrl: "https://h", tokens, fetch });

    await client.refreshSession?.();
    await endpoints.logout(client, store.refresh ?? undefined);
    expect(sent[sent.length - 1]).toMatchObject({
      url: "https://h/api/auth/token/blacklist/",
      body: { refresh: RENEWED },
    });

    const late = rotatingTokens(DUE);
    const lateServer = server(async request => {
      if (request.url.endsWith("/auth/token/refresh/")) {
        late.store.refresh = null;
        return json({ access: FRESH_ACCESS, refresh: RENEWED });
      }
      return json({});
    });
    const lateClient = createApiClient({ baseUrl: "https://h", tokens: late.tokens, fetch: lateServer.fetch });
    expect(await lateClient.refreshSession?.()).toBe("signedOut");
    await vi.waitFor(() =>
      expect(lateServer.sent[lateServer.sent.length - 1]).toMatchObject({
        url: "https://h/api/auth/token/blacklist/",
        body: { refresh: RENEWED },
      })
    );
    expect(late.store.refresh).toBeNull();
  });

  it("never logs out a replayed answer that is already the stored token", async () => {
    const { tokens, store } = rotatingTokens(DUE);
    const { fetch, sent } = server(request => {
      if (request.url.endsWith("/auth/token/refresh/")) {
        store.rotatedAway.add(DUE);
        store.refresh = RENEWED;
        store.access = FRESH_ACCESS;
        return json({ access: FRESH_ACCESS, refresh: RENEWED });
      }
      return json({});
    });

    expect(await createApiClient({ baseUrl: "https://h", tokens, fetch }).refreshSession?.()).toBe("token");

    await new Promise(resolve => setTimeout(resolve, 10));
    expect(sent.filter(s => s.url.endsWith("/auth/token/blacklist/"))).toEqual([]);
    expect(store.refresh).toBe(RENEWED);
  });

  it("reports a refused refresh without clearing the tokens", async () => {
    const { tokens, store } = rotatingTokens(DUE);
    const { fetch } = server(() =>
      json({ errors: [{ field: "detail", message: "no", code: "token_not_valid" }] }, 401)
    );

    expect(await createApiClient({ baseUrl: "https://h", tokens, fetch }).refreshSession?.()).toBe("signedOut");
    expect(store.refresh).toBe(DUE);
  });
});
