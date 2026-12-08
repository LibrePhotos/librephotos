import { ApiError } from "@librephotos/api-client";
import { SAVE_TIMEOUT_MS, settleWithin } from "../util/settleWithin";

type Link = { turn: Promise<unknown>; unanswered: Set<Promise<unknown>>; closings: number; closing: number };

const links = new Map<string, Link>();

export class LinkWriteDroppedError extends Error {
  constructor() {
    super("The link was closed before this change was sent");
    this.name = "LinkWriteDroppedError";
  }
}

export class LinkClosedError extends Error {
  constructor() {
    super("The link was closed somewhere else");
    this.name = "LinkClosedError";
  }
}

function refusedAsClosed(error: unknown): never {
  if (error instanceof ApiError && error.status === 409 && error.serverCode === "link_closed")
    throw new LinkClosedError();
  throw error;
}

function linkNamed(name: string): Link {
  const known = links.get(name) ?? { turn: Promise.resolve(), unanswered: new Set(), closings: 0, closing: 0 };
  links.set(name, known);
  return known;
}

function sendTo<T>(link: Link, send: () => Promise<T>): Promise<T> {
  const answer = send();
  link.unanswered.add(answer);
  const forget = () => void link.unanswered.delete(answer);
  answer.then(forget, forget);
  return answer;
}

function inLine<T>(link: Link, write: () => Promise<T>): Promise<T> {
  const { closings } = link;
  const written = link.turn.then(() => {
    if (link.closings !== closings) throw new LinkWriteDroppedError();
    return write();
  });
  link.turn = settleWithin(
    written.catch(() => undefined),
    SAVE_TIMEOUT_MS,
    undefined
  );
  return written;
}

export const linkWrites = {
  open<T>(name: string, send: () => Promise<T>): Promise<T> {
    const link = linkNamed(name);
    return inLine(link, () => sendTo(link, send));
  },

  async change<T>(name: string, sendIfOpen: () => Promise<T>): Promise<T> {
    const link = linkNamed(name);
    if (link.closing > 0) throw new LinkWriteDroppedError();
    return inLine(link, () => sendTo(link, sendIfOpen).catch(refusedAsClosed));
  },

  async close<T>(name: string, send: () => Promise<T>): Promise<T> {
    const link = linkNamed(name);
    const before = [...link.unanswered];
    link.closings += 1;
    link.closing += 1;
    const now = send();
    const last = before.length === 0 ? now : Promise.allSettled([now, ...before]).then(send);
    const done = last.finally(() => {
      link.closing -= 1;
    });
    link.turn = settleWithin(
      done.catch(() => undefined),
      SAVE_TIMEOUT_MS,
      undefined
    );
    if (before.length === 0) return done;
    const answer = done.then(
      value => () => value,
      (error: unknown) => () => {
        throw error;
      }
    );
    const answered = await settleWithin<(() => T) | undefined>(answer, SAVE_TIMEOUT_MS, undefined);
    return answered ? answered() : now;
  },
};
