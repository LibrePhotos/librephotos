import { beforeEach, describe, expect, it, vi } from "vitest";
import { serverEntry } from "./source";

const fake = vi.hoisted(() => ({
  user: 3 as number | null,
  asked: 0,
  listeners: [] as (() => void)[],
}));

vi.mock("../server/session", () => ({
  onSessionChange: (listener: () => void) => {
    fake.listeners.push(listener);
    return () => undefined;
  },
  serverUrl: () => "http://h:8000",
  signedInUser: () => fake.user,
}));
vi.mock("../lib/infoCache", () => ({ errorText: (e: unknown) => (e instanceof Error ? e.message : String(e)) }));
vi.mock("../server/errors", () => ({ serverCall: <T,>(call: () => Promise<T>) => call() }));
vi.mock("../edits/serverSync", () => ({ clientFor: () => ({}) }));
vi.mock("@librephotos/api-client/core", async importOriginal => ({
  ...(await importOriginal<typeof import("@librephotos/api-client/core")>()),
  endpoints: {
    fetchPhotoDetails: async () => {
      fake.asked++;
      if (fake.user !== 3) throw new Error("the signed-in account changed");
      return { owner: { id: 4 }, in_trashcan: false };
    },
  },
}));

const { forgetServerPhotos, peekServerPhoto, watchServerPhoto } = await import("./serverPhoto");

const entry = serverEntry({ imageHash: `${"a".repeat(32)}3`, video: false, date: null }, { server: "http://h:8000", userId: 3 });

const settled = () => new Promise(resolve => setTimeout(resolve, 0));
const switchAccount = (user: number | null) => {
  fake.user = user;
  for (const listener of fake.listeners) listener();
};

beforeEach(() => {
  fake.user = 3;
  fake.asked = 0;
  forgetServerPhotos();
});

describe("server photos on screen", () => {
  it("are read again after an account switch, so the viewer shows an answer instead of loading for good", async () => {
    const unwatch = watchServerPhoto(entry);
    await settled();
    expect(peekServerPhoto(entry).status).toBe("ready");
    expect(fake.asked).toBe(1);

    switchAccount(4);
    await settled();
    expect(fake.asked).toBe(2);
    expect(peekServerPhoto(entry)).toEqual({ status: "error", error: "the signed-in account changed" });

    switchAccount(3);
    await settled();
    expect(peekServerPhoto(entry).status).toBe("ready");
    unwatch();
  });

  it("are not read again once nothing shows them", async () => {
    const unwatch = watchServerPhoto(entry);
    await settled();
    unwatch();
    switchAccount(4);
    await settled();
    expect(fake.asked).toBe(1);
  });
});
