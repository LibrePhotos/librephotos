import { useCallback, useEffect, useState } from "react";
import {
  clearRecentSearches,
  readRecentSearches,
  recordRecentSearch,
  subscribeToRecentSearches,
} from "../util/recentSearches";

const NONE: string[] = [];

export function useRecentSearches(userId: string | undefined) {
  const read = useCallback(() => (userId === undefined ? NONE : readRecentSearches(userId)), [userId]);
  const [stored, setStored] = useState(() => ({ read, searches: read() }));
  let { searches } = stored;
  if (stored.read !== read) {
    searches = read();
    setStored({ read, searches });
  }
  useEffect(() => subscribeToRecentSearches(() => setStored({ read, searches: read() })), [read]);
  return {
    searches,
    record: (term: string) => {
      if (userId !== undefined) recordRecentSearch(userId, term);
    },
    clear: () => {
      if (userId !== undefined) clearRecentSearches(userId);
    },
  };
}
