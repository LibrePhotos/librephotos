import { SAVE_TIMEOUT_MS, settleWithin } from "../util/settleWithin";

const lines = new Map<string, Promise<unknown>>();

export function inTurn<T>(line: string, send: () => Promise<T>): Promise<T> {
  const ahead: Promise<unknown> = lines.get(line) ?? Promise.resolve();
  const sent = settleWithin(ahead, SAVE_TIMEOUT_MS, undefined).then(send);
  lines.set(line, sent);
  return sent;
}
