import { SAVE_TIMEOUT_MS, settleWithin } from "../util/settleWithin";

const lines = new Map<string, Promise<unknown>>();

export function inTurn<T>(line: string, send: () => Promise<T>): Promise<T> {
  const turn: Promise<unknown> = lines.get(line) ?? Promise.resolve();
  const sent = turn.then(() => ({ answer: send() }));
  lines.set(
    line,
    sent.then(({ answer }) => settleWithin(answer, SAVE_TIMEOUT_MS, undefined))
  );
  return sent.then(({ answer }) => answer);
}
