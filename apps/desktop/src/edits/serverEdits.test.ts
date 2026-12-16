import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerEntry } from "../viewer/source";

const fake = vi.hoisted(() => ({
  sent: [] as { hash: string; field: string; value: unknown }[],
  failField: null as string | null,
  refreshes: 0,
  refreshOk: true,
  onRefresh: null as (() => void) | null,
  gate: null as Promise<void> | null,
}));

vi.mock("./serverSync", () => ({
  clientFor: () => ({}),
  keywordChange: (before: readonly string[], after: readonly string[]) => ({
    add: after.filter(k => !before.includes(k)),
    remove: before.filter(k => !after.includes(k)),
  }),
  sendField: async (_api: unknown, hash: string, field: string, value: unknown) => {
    if (fake.gate) await fake.gate;
    if (field === fake.failField) throw new Error("refused");
    fake.sent.push({ hash, field, value });
  },
}));
vi.mock("../viewer/serverPhoto", () => ({
  serverKeyOf: (f: ServerEntry) => `${f.server.server}|${f.server.userId}|${f.server.imageHash}`,
  loadServerPhoto: async () => {
    fake.refreshes++;
    fake.onRefresh?.();
    return fake.refreshOk;
  },
  useServerPhoto: () => ({ status: "off" }),
}));
vi.mock("./photoEdits", () => ({
  applyEdit: <T extends { rating: number }>(v: T) => v,
  favoriteEdit: () => ({}),
  favoriteMinRating: async () => 4,
}));
vi.mock("../lib/infoCache", () => ({ errorText: (e: unknown) => (e instanceof Error ? e.message : String(e)) }));

const { saveServerEdit, serverValueOf, peekOverlay } = await import("./serverEdits");

function entry(hash: string): ServerEntry {
  return {
    path: `http://h/media/photos/${hash}`,
    name: "Photo on LibrePhotos",
    size: 0,
    modifiedMs: 0,
    kind: "image",
    server: { imageHash: hash, server: "http://h", userId: 3, thumb: "", screen: "", full: "" },
  };
}

beforeEach(() => {
  fake.sent = [];
  fake.failField = null;
  fake.refreshes = 0;
  fake.refreshOk = true;
  fake.onRefresh = null;
  fake.gate = null;
});

describe("an edit of a photo on the server", () => {
  it("is sent for that photo, then the details are read again and the shown edit goes", async () => {
    const file = entry("p1");
    const done = saveServerEdit(file, { rating: 5, caption: "Sea" }, [], () => undefined);
    expect(peekOverlay(file)).toEqual({ rating: 5, caption: "Sea" });
    expect(await done).toBe(true);
    expect(fake.sent).toEqual([
      { hash: "p1", field: "rating", value: 5 },
      { hash: "p1", field: "caption", value: "Sea" },
    ]);
    expect(fake.refreshes).toBe(1);
    expect(peekOverlay(file)).toEqual({});
  });

  it("sends a favorite as a favorite, so the server keeps the rating to go back to", async () => {
    const file = entry("p5");
    const done = saveServerEdit(file, { favorite: false, rating: 0 }, [], () => undefined);
    expect(peekOverlay(file).rating).toBe(0);
    await done;
    expect(fake.sent).toEqual([{ hash: "p5", field: "favorite", value: false }]);
    expect(peekOverlay(file)).toEqual({});
  });

  it("takes back only the field the server refused and says why", async () => {
    const file = entry("p2");
    fake.failField = "caption";
    const errors: string[] = [];
    fake.refreshOk = false;
    expect(await saveServerEdit(file, { rating: 2 }, [], m => errors.push(m))).toBe(true);
    expect(await saveServerEdit(file, { caption: "No" }, [], m => errors.push(m))).toBe(false);
    expect(errors).toEqual(["refused"]);
    expect(peekOverlay(file)).toEqual({ rating: 2 });
  });

  it("keeps showing a newer edit made while the details were being read again", async () => {
    const file = entry("p3");
    let second: Promise<boolean> | null = null;
    fake.onRefresh = () => {
      fake.onRefresh = null;
      second = saveServerEdit(file, { rating: 1 }, [], () => undefined);
    };
    await saveServerEdit(file, { rating: 4 }, [], () => undefined);
    expect(peekOverlay(file)).toEqual({ rating: 1 });
    expect(second).not.toBeNull();
    await second;
    expect(peekOverlay(file)).toEqual({});
    expect(fake.sent.map(s => s.value)).toEqual([4, 1]);
  });

  it("sends tags as what was added and removed", async () => {
    const file = entry("p4");
    await saveServerEdit(file, { keywords: ["beach", "sun"] }, ["beach", "old"], () => undefined);
    expect(fake.sent).toEqual([{ hash: "p4", field: "keywords", value: { add: ["sun"], remove: ["old"] } }]);
  });

  it("never shows one photo's edit on another", async () => {
    const a = entry("pa");
    const b = entry("pb");
    let open: () => void = () => undefined;
    fake.gate = new Promise(resolve => {
      open = resolve;
    });
    const pending = saveServerEdit(a, { rating: 3 }, [], () => undefined);
    expect(peekOverlay(a)).toEqual({ rating: 3 });
    expect(peekOverlay(b)).toEqual({});
    open();
    await pending;
  });
});

describe("the editable value of a server photo", () => {
  it("comes from its rating, own caption, tags and date", () => {
    const photo = {
      rating: 4,
      captions_json: { user_caption: "Lisbon", im2txt: "a street" },
      exif_timestamp: "2023-06-01T18:30:00+01:00",
    };
    const value = serverValueOf(photo, [{ name: "trip" }], 4);
    expect(value).toEqual({ rating: 4, favorite: true, favoriteMin: 4, caption: "Lisbon", keywords: ["trip"], takenAt: "2023-06-01T18:30:00" });
    expect(serverValueOf({ rating: 9, captions_json: null, exif_timestamp: null }, null, 4)).toEqual({
      rating: 5,
      favorite: true,
      favoriteMin: 4,
      caption: "",
      keywords: [],
      takenAt: null,
    });
  });
});
