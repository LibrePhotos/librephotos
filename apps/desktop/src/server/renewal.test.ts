import { afterEach, describe, expect, it, vi } from "vitest";

const DAY = 24 * 60 * 60;
const now = Math.floor(Date.now() / 1000);

function jwt(claims: Record<string, number | string>): string {
  return `e30.${btoa(JSON.stringify(claims)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")}.sig`;
}

const DUE = jwt({ user_id: 3, iat: now - 6 * DAY, exp: now + DAY, n: "due" });
const RENEWED = jwt({ user_id: 3, iat: now, exp: now + 7 * DAY, n: "renewed" });
const ACCESS = jwt({ user_id: 3, exp: now + 300 });

const fake = vi.hoisted(() => ({
  calls: [] as { command: string; args: unknown }[],
  sent: [] as unknown[],
  rotatedKept: true,
}));

vi.mock("../ipc", () => ({ inTauri: true }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string, args: unknown) => {
    fake.calls.push({ command, args });
    if (command === "server_session") return { url: "http://h:8000", username: "ana", userId: 3, refresh: DUE };
    if (command === "server_rotated") return fake.rotatedKept;
    return undefined;
  },
}));
vi.mock("./transport", () => ({
  nativeFetch: async (input: RequestInfo | URL, init?: RequestInit) => {
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    fake.sent.push({ url: String(input), body });
    if (String(input).endsWith("/auth/token/blacklist/")) return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ access: ACCESS, refresh: RENEWED }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  },
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("renewing the desktop sign-in", () => {
  it("rotates a due refresh token at start, hands it to the keychain and logs out with it", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    const { accessToken, loadSession, sessionTokens, signOut } = await import("./session");
    await loadSession();

    expect(fake.sent[0]).toEqual({ url: "http://h:8000/api/auth/token/refresh/", body: { refresh: DUE, rotate: true } });
    expect(fake.calls.find(c => c.command === "server_rotated")?.args).toEqual({
      rotated: { sent: DUE, refresh: RENEWED, access: ACCESS },
    });
    expect(sessionTokens.getRefreshToken()).toBe(RENEWED);
    expect(accessToken()).toBe(ACCESS);
    expect(sessionTokens.renewedFrom?.(DUE, RENEWED)).toBe(true);
    expect(sessionTokens.renewedFrom?.(RENEWED, DUE)).toBe(false);

    await signOut();
    expect(fake.sent.at(-1)).toEqual({ url: "http://h:8000/api/auth/token/blacklist/", body: { refresh: RENEWED } });
    expect(fake.calls.at(-1)?.command).toBe("server_signed_out");
    expect(sessionTokens.getRefreshToken()).toBeNull();
    expect(sessionTokens.renewedFrom?.(DUE, RENEWED)).toBe(false);
  }, 30_000);
});
