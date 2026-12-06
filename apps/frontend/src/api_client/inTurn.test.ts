import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAVE_TIMEOUT_MS } from "../util/settleWithin";
import { inTurn } from "./inTurn";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const never = () => new Promise<never>(() => {});

describe("inTurn", () => {
  it("sends a request once the one before it in its line has answered, refused or not", async () => {
    const second = vi.fn(() => Promise.resolve("second"));
    const third = vi.fn(() => Promise.resolve("third"));
    let refuse: (error: Error) => void = () => {};
    const first = inTurn("order", () => new Promise<never>((_resolve, reject) => void (refuse = reject)));
    const refused = expect(first).rejects.toThrow("refused");
    const answers = [inTurn("order", second), inTurn("order", third)];
    await pass(0);
    expect(second).not.toHaveBeenCalled();

    refuse(new Error("refused"));
    await refused;
    expect(await Promise.all(answers)).toEqual(["second", "third"]);
    expect(second.mock.invocationCallOrder[0]).toBeLessThan(third.mock.invocationCallOrder[0] ?? 0);
  });

  it("does not wait for another line", async () => {
    void inTurn("slow", never);
    expect(await inTurn("other", () => Promise.resolve("sent"))).toBe("sent");
  });

  it("stops waiting for a request that never answers", async () => {
    const undo = vi.fn(() => Promise.resolve());
    void inTurn("stalled", never);
    void inTurn("stalled", undo);
    await pass(SAVE_TIMEOUT_MS - 1);
    expect(undo).not.toHaveBeenCalled();

    await pass(1);
    expect(undo).toHaveBeenCalledOnce();
  });

  it("counts the wait from when the request ahead was sent, so slow answers never overlap", async () => {
    const answerIn = (ms: number) => vi.fn(() => new Promise<void>(resolve => void setTimeout(resolve, ms)));
    const [a, b, c] = [answerIn(20_000), answerIn(20_000), answerIn(20_000)];
    void inTurn("slow answers", a);
    await pass(1000);
    void inTurn("slow answers", b);
    await pass(1000);
    void inTurn("slow answers", c);

    await pass(18_000);
    expect(b).toHaveBeenCalledOnce();
    await pass(19_999);
    expect(c).not.toHaveBeenCalled();
    await pass(1);
    expect(c).toHaveBeenCalledOnce();
  });
});
