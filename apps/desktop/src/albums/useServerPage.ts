import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { clientFor } from "../edits/serverSync";
import { onSessionChange, serverUrl, signedInUser } from "../server/session";
import type { ServerAccount } from "../viewer/source";
import { accountKeyOf, Cancelled, PageLoader, ResultCache, type Load, type LoaderDeps, type PageState } from "./pageLoader";

export function currentAccount(): ServerAccount | null {
  const server = serverUrl();
  const userId = signedInUser();
  return server === null || userId === null ? null : { server, userId };
}

const currentAccountKey = () => accountKeyOf(currentAccount());

const deps: LoaderDeps = { account: currentAccount, clientFor };

const caches = new Set<{ forget(): void }>();
let lastAccount = currentAccountKey();
onSessionChange(() => {
  const now = currentAccountKey();
  if (now === lastAccount) return;
  lastAccount = now;
  for (const cache of caches) cache.forget();
});

export function pageCache<T>(limit?: number, weigh?: (value: T) => number): ResultCache<T> {
  const cache = new ResultCache<T>(limit, weigh);
  caches.add(cache);
  return cache;
}

export function useAccountKey(): string | null {
  return useSyncExternalStore(onSessionChange, currentAccountKey);
}

const SIGNED_OUT: PageState<never> = { status: "signed-out" };
const noSubscribe = () => () => undefined;
const signedOut = () => SIGNED_OUT;

export function useServerPage<T>(
  key: string | null,
  load: Load<T>,
  cache: ResultCache<T>,
): [PageState<T>, () => void, () => Promise<T>] {
  const account = useAccountKey();
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const loader = useMemo(
    () => (key === null || account === null ? null : new PageLoader<T>(key, (...args) => loadRef.current(...args), deps, cache)),
    [key, account, attempt, cache],
  );
  useEffect(() => {
    if (!loader) return undefined;
    loader.start();
    return () => loader.stop();
  }, [loader]);
  const state = useSyncExternalStore<PageState<T>>(loader?.subscribe ?? noSubscribe, loader?.snapshot ?? signedOut);
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  const keep = useCallback(() => loader?.keep() ?? Promise.reject(new Cancelled()), [loader]);
  return [state, retry, keep];
}
