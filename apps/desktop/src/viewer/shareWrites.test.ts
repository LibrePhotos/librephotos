import { ApiError } from "@librephotos/api-client/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAVE_TIMEOUT_MS } from "../lib/settleWithin";
import { ShareLinkClosed, ShareWriteDropped, shareWrites } from "./shareWrites";

type Pending = { action: string; resolve(value: string): void; reject(error: unknown): void };

function fakeServer() {
  const sent: Pending[] = [];
  const send = (action: string) => () =>
    new Promise<string>((resolve, reject) => {
      sent.push({ action, resolve, reject });
    });
  const at = (i: number): Pending => {
    const pending = sent[i];
    if (!pending) throw new Error(`nothing was sent as write ${i}`);
    return pending;
  };
  return { sent, send, at };
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe("shareWrites", () => {
  it("sends one write at a time and skips a change a newer one replaced", async () => {
    const { sent, send, at } = fakeServer();
    const open = shareWrites.open("a", send("enable"));
    const seven = shareWrites.change("a", "expiry", send("7 days"));
    const never = shareWrites.change("a", "expiry", send("never"));
    await tick();
    expect(sent.map(s => s.action)).toEqual(["enable"]);
    at(0).resolve("open");
    await expect(open).resolves.toBe("open");
    await expect(seven).rejects.toBeInstanceOf(ShareWriteDropped);
    await tick();
    expect(sent.map(s => s.action)).toEqual(["enable", "never"]);
    at(1).resolve("never");
    await expect(never).resolves.toBe("never");
  });

  it("keeps a queued replace when the expiry changes after it", async () => {
    const { sent, send, at } = fakeServer();
    const open = shareWrites.open("e", send("enable"));
    const rotate = shareWrites.change("e", "rotate", send("rotate"));
    const never = shareWrites.change("e", "expiry", send("never"));
    await tick();
    at(0).resolve("open");
    await expect(open).resolves.toBe("open");
    await tick();
    at(1).resolve("rotated");
    await expect(rotate).resolves.toBe("rotated");
    await tick();
    at(2).resolve("never");
    await expect(never).resolves.toBe("never");
    expect(sent.map(s => s.action)).toEqual(["enable", "rotate", "never"]);
  });

  it("drops queued changes on revoke and revokes again after a change in flight", async () => {
    const { sent, send, at } = fakeServer();
    const seven = shareWrites.change("b", "expiry", send("7 days"));
    await tick();
    const thirty = shareWrites.change("b", "expiry", send("30 days"));
    const revoke = shareWrites.close("b", send("disable"));
    expect(sent.map(s => s.action)).toEqual(["7 days", "disable"]);
    at(1).resolve("off");
    at(0).resolve("seven");
    await expect(seven).resolves.toBe("seven");
    await tick();
    await tick();
    expect(sent.map(s => s.action)).toEqual(["7 days", "disable", "disable"]);
    at(2).resolve("off again");
    await expect(revoke).resolves.toBe("off again");
    await expect(thirty).rejects.toBeInstanceOf(ShareWriteDropped);
    expect(sent).toHaveLength(3);
  });

  it("refuses a change while a revoke is under way", async () => {
    const { send, at } = fakeServer();
    const revoke = shareWrites.close("c", send("disable"));
    await expect(shareWrites.change("c", "expiry", send("7 days"))).rejects.toBeInstanceOf(ShareWriteDropped);
    at(0).resolve("off");
    await expect(revoke).resolves.toBe("off");
  });

  describe("a write the server never answers", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("holds the next write for at most the save timeout", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      const { sent, send, at } = fakeServer();
      void shareWrites.open("f", send("enable"));
      const later = shareWrites.change("f", "expiry", send("7 days"));
      await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS - 1);
      expect(sent.map(s => s.action)).toEqual(["enable"]);
      await vi.advanceTimersByTimeAsync(1);
      expect(sent.map(s => s.action)).toEqual(["enable", "7 days"]);
      at(1).resolve("seven");
      await expect(later).resolves.toBe("seven");
    });

    it("answers a revoke with its first answer when an older write stalls", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      const { sent, send, at } = fakeServer();
      void shareWrites.change("g", "expiry", send("7 days"));
      await vi.advanceTimersByTimeAsync(0);
      const revoke = shareWrites.close("g", send("disable"));
      at(1).resolve("off");
      await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS);
      await expect(revoke).resolves.toBe("off");
      expect(sent.map(s => s.action)).toEqual(["7 days", "disable"]);
    });
  });

  it("tells a link revoked somewhere else apart from other failures", async () => {
    const closed = new ApiError(409, "/photo/share", "conflict", { errors: [{ code: "link_closed" }] });
    await expect(shareWrites.change("d", "expiry", () => Promise.reject(closed))).rejects.toBeInstanceOf(ShareLinkClosed);
    const other = new ApiError(500, "/photo/share", "boom");
    await expect(shareWrites.change("d", "expiry", () => Promise.reject(other))).rejects.toBe(other);
  });
});
