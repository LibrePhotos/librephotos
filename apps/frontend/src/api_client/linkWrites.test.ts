import { ApiError } from "@librephotos/api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAVE_TIMEOUT_MS } from "../util/settleWithin";
import { LinkClosedError, LinkWriteDroppedError, linkWrites } from "./linkWrites";

type Sent = { name: string; answer: () => Promise<void>; refuse: () => Promise<void> };

const settled = () => vi.advanceTimersByTimeAsync(0);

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
    void linkWrites.change(`${link}`, request("7 days"));
    const second = linkWrites.change(`${link}`, request("30 days"));
    await settled();
    expect(names()).toEqual(["7 days"]);

    await answer(0);
    await answer(1);
    expect(await second).toBe("30 days");
  });

  it("closes at once, drops what waits, and closes again after the change still on its way", async () => {
    void linkWrites.change(`${link}`, request("7 days"));
    const waiting = linkWrites.change(`${link}`, request("30 days"));
    const dropped = expect(waiting).rejects.toThrow(LinkWriteDroppedError);
    await settled();

    const closed = linkWrites.close(`${link}`, request("revoke"));
    const late = linkWrites.change(`${link}`, request("90 days"));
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
    void linkWrites.change(`${link}`, request("7 days"));
    await settled();
    const closed = linkWrites.close(`${link}`, request("revoke"));
    await sent[1]?.refuse();
    await answer(0);
    await answer(2);

    expect(await closed).toBe("revoke");
  });

  it("stops waiting for a change that never answers, and closes after it all the same", async () => {
    void linkWrites.change(`${link}`, request("7 days"));
    await settled();
    const closed = linkWrites.close(`${link}`, request("revoke"));
    await answer(1);
    await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS);
    expect(await closed).toBe("revoke");

    await answer(0);
    expect(names()).toEqual(["7 days", "revoke", "revoke"]);
  });

  it("says the link was closed somewhere else when the server refuses the change", async () => {
    const refused = new ApiError(409, "/photo/share", "conflict", {
      errors: [{ field: null, message: "The link was revoked; nothing was changed.", code: "link_closed" }],
    });
    const change = linkWrites.change(`${link}`, () => Promise.reject(refused));

    await expect(change).rejects.toThrow(LinkClosedError);
  });

  it("passes on any other refusal", async () => {
    const taken = new ApiError(409, "/useralbum/makepublic", "conflict", {
      errors: [{ field: "slug", message: "taken", code: "slug_taken" }],
    });
    const change = linkWrites.change(`${link}`, () => Promise.reject(taken));

    await expect(change).rejects.toBe(taken);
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
