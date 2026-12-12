import { NO_LOCAL_SUGGESTIONS, type LocalSearchSuggestions } from "@librephotos/local-db";
import { useCallback, useEffect, useMemo, useState } from "react";
import { librarySuggestions } from "./api";
import { NO_LISTS, localSuggestionGroups, serverSuggestions, withSearchFor, type SuggestionGroup } from "./searchSuggestions";
import { serverImage, suggestionLists, type LoadedLists } from "./serverSearch";

export const SUGGEST_DEBOUNCE_MS = 120;

export type Suggestions = { groups: SuggestionGroup[]; loading: boolean; failed: boolean; retry(): void };

export function useServerLists(account: string | null, wanted: boolean): { loaded: LoadedLists | null; retry(): void } {
  const [loaded, setLoaded] = useState<LoadedLists | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (account === null || !wanted) return;
    const pending = suggestionLists();
    if (pending === null) return;
    let live = true;
    pending.then(
      result => {
        if (live && result.account === account) setLoaded(result);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [account, wanted, attempt]);
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  const current = loaded !== null && loaded.account === account ? loaded : null;
  return { loaded: current, retry };
}

export function useSearchSuggestions(query: string, open: boolean, account: string | null): Suggestions {
  const { loaded, retry } = useServerLists(account, open);
  const [local, setLocal] = useState<{ query: string; found: LocalSearchSuggestions } | null>(null);
  const q = query.trim();
  useEffect(() => {
    if (!open || account !== null || q === "") return;
    let live = true;
    const timer = window.setTimeout(() => {
      librarySuggestions(q).then(
        found => {
          if (live) setLocal({ query: q, found });
        },
        () => {
          if (live) setLocal({ query: q, found: NO_LOCAL_SUGGESTIONS });
        },
      );
    }, SUGGEST_DEBOUNCE_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [q, open, account]);
  return useMemo(() => {
    if (account !== null) {
      const groups = q === "" ? [] : serverSuggestions(q, loaded?.lists ?? NO_LISTS, serverImage);
      return { groups: withSearchFor(q, groups, true), loading: loaded === null, failed: loaded?.failed ?? false, retry };
    }
    const found = local !== null && local.query === q ? local.found : NO_LOCAL_SUGGESTIONS;
    return { groups: withSearchFor(q, localSuggestionGroups(found), false), loading: q !== "" && local?.query !== q, failed: false, retry };
  }, [account, q, loaded, local, retry]);
}
