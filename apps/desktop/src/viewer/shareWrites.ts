import { ApiError } from "@librephotos/api-client/core";
import { SAVE_TIMEOUT_MS, settleWithin } from "../lib/settleWithin";

export class ShareWriteDropped extends Error {
  constructor() {
    super("a newer change or a revoke replaced this one before it was sent");
    this.name = "ShareWriteDropped";
  }
}

export class ShareLinkClosed extends Error {
  constructor() {
    super("Nothing was changed: this link was turned off in another window or on another device.");
    this.name = "ShareLinkClosed";
  }
}

type Line = { turn: Promise<unknown>; unanswered: Set<Promise<unknown>>; closings: number; closing: number; latest: Map<string, number> };

const lines = new Map<string, Line>();

function lineOf(key: string): Line {
  const known = lines.get(key) ?? { turn: Promise.resolve(), unanswered: new Set(), closings: 0, closing: 0, latest: new Map() };
  lines.set(key, known);
  return known;
}

function track<T>(line: Line, answer: Promise<T>): Promise<T> {
  line.unanswered.add(answer);
  const forget = () => void line.unanswered.delete(answer);
  answer.then(forget, forget);
  return answer;
}

function closedElsewhere(error: unknown): never {
  if (error instanceof ApiError && error.status === 409 && error.serverCode === "link_closed") throw new ShareLinkClosed();
  throw error;
}

function inLine<T>(line: Line, write: () => Promise<T>): Promise<T> {
  const { closings } = line;
  const written = line.turn.then(() => {
    if (line.closings !== closings) throw new ShareWriteDropped();
    return write();
  });
  line.turn = settleWithin(
    written.catch(() => undefined),
    SAVE_TIMEOUT_MS,
    undefined,
  );
  return written;
}

export const shareWrites = {
  open<T>(key: string, send: () => Promise<T>): Promise<T> {
    const line = lineOf(key);
    return inLine(line, () => track(line, send()));
  },

  change<T>(key: string, kind: string, sendIfOpen: () => Promise<T>): Promise<T> {
    const line = lineOf(key);
    if (line.closing > 0) return Promise.reject(new ShareWriteDropped());
    const turn = (line.latest.get(kind) ?? 0) + 1;
    line.latest.set(kind, turn);
    return inLine(line, () => {
      if (turn !== line.latest.get(kind)) throw new ShareWriteDropped();
      return track(line, sendIfOpen()).catch(closedElsewhere);
    });
  },

  async close<T>(key: string, send: () => Promise<T>): Promise<T> {
    const line = lineOf(key);
    const before = [...line.unanswered];
    line.closings += 1;
    line.closing += 1;
    const now = track(line, send());
    const last = before.length === 0 ? now : Promise.allSettled([now, ...before]).then(() => track(line, send()));
    const done = last.finally(() => {
      line.closing -= 1;
    });
    line.turn = settleWithin(
      done.catch(() => undefined),
      SAVE_TIMEOUT_MS,
      undefined,
    );
    if (before.length === 0) return done;
    const answer = done.then(
      value => () => value,
      (error: unknown) => () => {
        throw error;
      },
    );
    const answered = await settleWithin<(() => T) | undefined>(answer, SAVE_TIMEOUT_MS, undefined);
    return answered ? answered() : now;
  },
};
