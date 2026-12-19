import { beforeEach, describe, expect, it, vi } from "vitest";
import { serverEntry } from "./source";

const fake = vi.hoisted(() => ({
  server: "http://h:8000" as string | null,
  user: 3 as number | null,
  answer: { updated_hashes: [] as string[], not_updated_hashes: [] as string[] },
  asked: [] as { hashes: string[]; deleted: boolean }[],
}));

vi.mock("../server/session", () => ({
  onSessionChange: () => () => undefined,
  serverUrl: () => fake.server,
  signedInUser: () => fake.user,
}));
vi.mock("../lib/infoCache", () => ({ errorText: (e: unknown) => String(e) }));
vi.mock("../edits/serverSync", () => ({ clientFor: () => ({}) }));
vi.mock("../server/errors", () => ({ serverCall: <T,>(call: () => Promise<T>) => call() }));
vi.mock("@librephotos/api-client/core", async importOriginal => ({
  ...(await importOriginal<typeof import("@librephotos/api-client/core")>()),
  endpoints: {
    setPhotosDeleted: async (_api: unknown, hashes: string[], deleted: boolean) => {
      fake.asked.push({ hashes, deleted });
      return fake.answer;
    },
    fetchPhotoDetails: async () => {
      throw new Error("offline");
    },
  },
}));

const { canTrashOnServer, setServerTrashed } = await import("./serverTrash");

const hash = `${"a".repeat(32)}3`;
const entry = serverEntry({ imageHash: hash, video: false, date: null }, { server: "http://h:8000", userId: 3 });

const facts = (owner: number, inTrash: boolean) => ({ owner: { id: owner }, in_trashcan: inTrash });

beforeEach(() => {
  fake.server = "http://h:8000";
  fake.user = 3;
  fake.answer = { updated_hashes: [], not_updated_hashes: [] };
  fake.asked = [];
});

describe("moving a server photo to the trash", () => {
  it("counts as done only when the server names the photo among the updated ones", async () => {
    fake.answer = { updated_hashes: [hash], not_updated_hashes: [] };
    expect(await setServerTrashed(entry, true)).toBe(true);
    fake.answer = { updated_hashes: [], not_updated_hashes: [hash] };
    expect(await setServerTrashed(entry, false)).toBe(false);
    expect(fake.asked).toEqual([
      { hashes: [hash], deleted: true },
      { hashes: [hash], deleted: false },
    ]);
  });

  it("is offered only for the signed-in owner's photo that is not in the trash yet", () => {
    expect(canTrashOnServer(entry, facts(3, false))).toBe(true);
    expect(canTrashOnServer(entry, facts(4, false))).toBe(false);
    expect(canTrashOnServer(entry, facts(3, true))).toBe(false);
    expect(canTrashOnServer(entry, null)).toBe(false);
    fake.user = 4;
    expect(canTrashOnServer(entry, facts(3, false))).toBe(false);
  });
});
