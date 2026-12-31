import { z } from "zod";
import { readStored, STORAGE_KEYS, subscribeStored, writeStored } from "../../util/storage";

const KEPT_NAMES = 500;
const KEPT_ACCOUNTS = 10;

const SeenNames = z.object({ userId: z.number(), names: z.number().array() }).array();

const readAll = () => readStored(STORAGE_KEYS.suggestedNamesSeen, SeenNames, []);

export const seenNamesOf = (userId: number | undefined): readonly number[] =>
  readAll().find(entry => entry.userId === userId)?.names ?? [];

export const subscribeSeenNames = (listener: () => void) => subscribeStored(STORAGE_KEYS.suggestedNamesSeen, listener);

export function markNamesSeen(userId: number, shown: readonly number[]): void {
  const before = seenNamesOf(userId);
  if (shown.every(id => before.includes(id))) return;
  const names = [...new Set([...shown, ...before])].slice(0, Math.max(KEPT_NAMES, shown.length));
  const others = readAll().filter(entry => entry.userId !== userId);
  writeStored(STORAGE_KEYS.suggestedNamesSeen, [{ userId, names }, ...others].slice(0, KEPT_ACCOUNTS));
}
