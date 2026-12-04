import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAVE_TIMEOUT_MS } from "../util/settleWithin";
import { LinkClosedError, LinkWriteDroppedError, linkWrites } from "./linkWrites";

type Sent = { name: string; answer: () => Promise<void>; refuse: () => Promise<void> };

const settled = () => vi.advanceTimersByTimeAsync(0);
const isOpen = async () => true;

let link = 0;
let sent: Sent[] = [];

const request = (name: string) => () =>
  new Promise<string>((resolve, reject) => {
    const finish = async (end: () => void) => {
      end();
      await settled();
    };
    sent.push({ name, answer: () => finish(() => resolve(name)), refuse: () => finish(() => reject(new Error(name))) });
  });
const names = () => sent.map(({ name }) => name);
const answer = (index: number) => sent[index]?.answer();

beforeEach(() => {
  vi.useFakeTimers();
  link += 1;
  sent = [];
});
afterEach(() => void vi.useRealTimers());

describe("linkWrites", () => {
  it("sends changes one after the other", async () => {
    void linkWrites.change(`${link}`, isOpen, request("7 days"));
    const second = linkWrites.change(`${link}`, isOpen, request("30 days"));
    await settled();
    expect(names()).toEqual(["7 days"]);

    await answer(0);
    await answer(1);
    expect(await second).toBe("30 days");
  });

  it("closes at once, drops what waits, and closes again after the change still on its way", async () => {
    void linkWrites.change(`${link}`, isOpen, request("7 days"));
    const waiting = linkWrites.change(`${link}`, isOpen, request("30 days"));
    const dropped = expect(waiting).rejects.toThrow(LinkWriteDroppedError);
    await settled();

    const closed = linkWrites.close(`${link}`, request("revoke"));
    const late = linkWrites.change(`${link}`, isOpen, request("90 days"));
    await expect(late).rejects.toThrow(LinkWriteDroppedError);
    expect(names()).toEqual(["7 days", "revoke"]);

    await answer(1);
    await answer(0);
    await dropped;
    expect(names()).toEqual(["7 days", "revoke", "revoke"]);
    await answer(2);
    expect(await closed).toBe("revoke");
  });

  it("closes once when nothing is on its way", async () => {
    const closed = linkWrites.close(`${link}`, request("revoke"));
    await answer(0);
    await closed;

    expect(names()).toEqual(["revoke"]);
  });

  it("is closed when only the last of the two requests went through", async () => {
    void linkWrites.change(`${link}`, isOpen, request("7 days"));
    await settled();
    const closed = linkWrites.close(`${link}`, request("revoke"));
    await sent[1]?.refuse();
    await answer(0);
    await answer(2);

    expect(await closed).toBe("revoke");
  });

  it("stops waiting for a change that never answers, and closes after it all the same", async () => {
    void linkWrites.change(`${link}`, isOpen, request("7 days"));
    await settled();
    const closed = linkWrites.close(`${link}`, request("revoke"));
    await answer(1);
    await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS);
    expect(await closed).toBe("revoke");

    await answer(0);
    expect(names()).toEqual(["7 days", "revoke", "revoke"]);
  });

  it("drops a change that was still asking whether the link is open when it was closed", async () => {
    let say: (open: boolean) => void = () => {};
    const asking = linkWrites.change(`${link}`, () => new Promise(resolve => void (say = resolve)), request("7 days"));
    const dropped = expect(asking).rejects.toThrow(LinkWriteDroppedError);
    await settled();
    void linkWrites.close(`${link}`, request("revoke"));
    say(true);
    await dropped;

    expect(names()).toEqual(["revoke"]);
  });

  it("does not change a link that was closed somewhere else", async () => {
    const change = linkWrites.change(`${link}`, async () => false, request("7 days"));

    await expect(change).rejects.toThrow(LinkClosedError);
    expect(names()).toEqual([]);
  });

  it("opens a link again once it is closed", async () => {
    void linkWrites.close(`${link}`, request("revoke"));
    void linkWrites.open(`${link}`, request("share"));
    await settled();
    expect(names()).toEqual(["revoke"]);

    await answer(0);
    expect(names()).toEqual(["revoke", "share"]);
  });
});
