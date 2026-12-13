import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gaveUp = vi.hoisted(() => [] as string[]);
vi.mock("../ipc", () => ({ giveUpEditedPicture: (url: string) => gaveUp.push(url) }));
const { load } = await import("./imageCache");

class NeverDecoded {
  src = "";
  decoding = "";
  decode = () => new Promise<void>(() => undefined);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Image", NeverDecoded);
  gaveUp.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("an edited picture nobody waits for", () => {
  it("is taken back from the renderer", () => {
    const view = new AbortController();
    void load("lp://image?path=a&edit=1", view.signal).catch(() => undefined);
    view.abort();
    vi.runAllTimers();
    expect(gaveUp).toEqual(["lp://image?path=a&edit=1"]);
  });

  it("is kept when it is wanted again at once", () => {
    const view = new AbortController();
    void load("lp://image?path=b&edit=1", view.signal).catch(() => undefined);
    view.abort();
    void load("lp://image?path=b&edit=1").catch(() => undefined);
    vi.runAllTimers();
    expect(gaveUp).toEqual([]);
  });

  it("leaves pictures of originals alone", () => {
    const view = new AbortController();
    void load("lp://image?path=c", view.signal).catch(() => undefined);
    view.abort();
    vi.runAllTimers();
    expect(gaveUp).toEqual([]);
  });
});
