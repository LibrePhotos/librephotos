import { beforeAll, describe, expect, it, vi } from "vitest";

const now = Math.floor(Date.now() / 1000);

function jwt(claims: Record<string, number | string>): string {
  return `e30.${btoa(JSON.stringify(claims)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")}.sig`;
}

const ACCESS = jwt({ user_id: 3, exp: now + 300, name: "ana" });
const REFRESH = jwt({ user_id: 3, iat: now, exp: now + 7 * 24 * 3600 });

const fake = vi.hoisted(() => ({
  commands: [] as string[],
  sent: [] as { path: string; body: unknown }[],
  holdSignedIn: null as Promise<void> | null,
}));

vi.mock("../ipc", () => ({ inTauri: true }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string) => {
    fake.commands.push(command);
    if (command === "server_session") return { url: null, username: null, userId: null, refresh: null };
    if (command === "server_prepare_sign_in" || command === "server_probe") return "http://h:8000";
    if (command === "server_sso_begin") return { flow: 1, redirectUri: "http://127.0.0.1:5/sso" };
    if (command === "server_sso_wait") return { kind: "code", code: "the-code" };
    if (command === "server_signed_in" && fake.holdSignedIn) await fake.holdSignedIn;
    return undefined;
  },
}));
vi.mock("./transport", () => ({
  nativeFetch: async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    fake.sent.push({ path, body });
    const answer = path.endsWith("/auth/sso/config/")
      ? { enabled: true, label: "Sign in with Keycloak", providers: [{ id: "k", name: "Keycloak", login_url: "/x" }] }
      : path.endsWith("/auth/token/blacklist/")
        ? {}
        : { access: ACCESS, refresh: REFRESH };
    return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
  },
}));

beforeAll(() => {
  vi.stubGlobal("window", globalThis);
});

describe("signing the desktop in", () => {
  it("asks for a renewable sign-in, with a password and with SSO", { timeout: 30_000 }, async () => {
    const { signIn, signInWithSso, sessionTokens } = await import("./session");
    await signIn("h:8000", "ana", "secret");
    expect(fake.sent.find(s => s.path === "/api/auth/token/obtain/")?.body).toEqual({
      username: "ana",
      password: "secret",
      renewable: true,
    });
    await signInWithSso("h:8000", "k");
    expect(fake.sent.find(s => s.path === "/api/auth/sso/mobile/token/")?.body).toMatchObject({
      code: "the-code",
      renewable: true,
    });
    expect(sessionTokens.getRefreshToken()).toBe(REFRESH);
  });

  it("looks up the SSO buttons without preparing a sign-in", { timeout: 30_000 }, async () => {
    const { ssoProviders } = await import("./session");
    fake.commands.length = 0;
    const found = await ssoProviders("h:8000");
    expect(found.providers.map(p => p.id)).toEqual(["k"]);
    expect(fake.commands).toEqual(["server_probe"]);
  });

  it("signs the app out again when the sign-in is cancelled while it is being saved", { timeout: 30_000 }, async () => {
    const { cancelSso, signInWithSso, signOut, sessionTokens } = await import("./session");
    const { SsoCancelled } = await import("./sso");
    await signOut();
    let save: () => void = () => undefined;
    fake.holdSignedIn = new Promise(resolve => {
      save = resolve;
    });
    fake.commands.length = 0;
    fake.sent.length = 0;
    const signingIn = signInWithSso("h:8000", "k");
    await vi.waitFor(() => expect(fake.commands).toContain("server_signed_in"));
    cancelSso();
    save();
    await expect(signingIn).rejects.toBeInstanceOf(SsoCancelled);
    expect(fake.commands.slice(fake.commands.indexOf("server_signed_in"))).toContain("server_signed_out");
    expect(sessionTokens.getRefreshToken()).toBeNull();
    expect(fake.sent.at(-1)).toEqual({ path: "/api/auth/token/blacklist/", body: { refresh: REFRESH } });
    fake.holdSignedIn = null;
  });
});
