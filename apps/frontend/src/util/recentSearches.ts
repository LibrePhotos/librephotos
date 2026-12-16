import { z } from "zod";
import { readStored, STORAGE_KEYS, subscribeStored, writeStored } from "./storage";

const RECENT_SEARCHES_LIMIT = 5;

const StoredSearches = z.record(z.string(), z.array(z.string()).catch([]));
type StoredSearches = z.infer<typeof StoredSearches>;

const readAll = (): StoredSearches => readStored(STORAGE_KEYS.recentSearches, StoredSearches, {});

export const readRecentSearches = (userId: string): string[] =>
  (readAll()[userId] ?? []).slice(0, RECENT_SEARCHES_LIMIT);

export const subscribeToRecentSearches = (listener: () => void) =>
  subscribeStored(STORAGE_KEYS.recentSearches, listener);

const sameSearch = (a: string, b: string): boolean => a.toLocaleLowerCase() === b.toLocaleLowerCase();

export function recordRecentSearch(userId: string, term: string): void {
  const earlier = readRecentSearches(userId).filter(other => !sameSearch(other, term));
  writeStored(STORAGE_KEYS.recentSearches, {
    ...readAll(),
    [userId]: [term, ...earlier].slice(0, RECENT_SEARCHES_LIMIT),
  });
}

export function clearRecentSearches(userId: string): void {
  const { [userId]: _cleared, ...others } = readAll();
  writeStored(STORAGE_KEYS.recentSearches, others);
}
