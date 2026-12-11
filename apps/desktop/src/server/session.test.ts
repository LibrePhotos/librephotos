import { afterEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({ offline: true, asked: 0 }));

function jwtFor(userId: number): string {
  const claims = btoa(JSON.stringify({ user_id: userId, exp: 4_102_444_800 })).replace(/=+$/, "");
  return `e30.${claims}.sig`;
}

vi.mock("../ipc", () => ({ inTauri: true }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string) =>
    command === "server_session" ? { url: "http://h:8000", username: "ana", userId: 3, refresh: "refresh-of-ana" } : undefined,
}));
vi.mock("./transport", () => ({
  nativeFetch: async () => {
    fake.asked++;
    if (fake.offline) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify({ access: jwtFor(3) }), { status: 200, headers: { "content-type": "application/json" } });
  },
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the desktop session", () => {
  it("tries the refresh again, later each time, after waking up without a network", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    const { accessToken, loadSession } = await import("./session");
    await loadSession();
    expect(accessToken()).toBeNull();
    expect(fake.asked).toBe(1);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(fake.asked).toBe(2);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fake.asked).toBe(2);

    fake.offline = false;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fake.asked).toBe(3);
    expect(accessToken()).toBe(jwtFor(3));
  }, 30_000);
});
