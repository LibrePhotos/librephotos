import { useEffect, useReducer, useRef } from "react";
import { errorText } from "../lib/infoCache";
import { libraryByHashes, librarySearch, type LibraryFile } from "./api";
import { filterRejection, localFilterOf } from "./searchModel";
import { NO_SEARCH, isSearchActive, requestKey, searchReducer, searchesLocally, searchesServer, type SearchRequest, type SearchState } from "./searchState";
import { searchServer } from "./serverApi";
import type { ServerHit } from "./serverHit";
import { openedResultHits } from "./serverSearch";

export const LOCAL_DEBOUNCE_MS = 120;
export const SERVER_DEBOUNCE_MS = 350;

async function serverAnswer(r: SearchRequest): Promise<{ fromServer: LibraryFile[]; serverOnly: ServerHit[] }> {
  const hits = r.opened ? await openedResultHits(r.opened) : await searchServer(r.words.trim(), r.filters, r.sort);
  const matches = await libraryByHashes(hits.map(h => h.imageHash));
  const mapped = new Set(matches.map(m => m.hash));
  return { fromServer: matches.map(m => m.file).filter(f => f.inLibrary && !f.hidden && f.trashedMs === null), serverOnly: hits.filter(h => !mapped.has(h.imageHash)) };
}

export function useLibrarySearch(request: SearchRequest): SearchState {
  const [state, dispatch] = useReducer(searchReducer, NO_SEARCH);
  const gen = useRef(0);
  const latest = useRef(request);
  latest.current = request;
  const key = requestKey(request);
  useEffect(() => {
    const r = latest.current;
    const mine = ++gen.current;
    if (!isSearchActive(r)) {
      dispatch({ type: "reset", gen: mine, account: r.account });
      return;
    }
    const localOn = searchesLocally(r);
    const serverOn = searchesServer(r);
    dispatch({ type: "start", gen: mine, account: r.account, localOn, serverOn });
    const local = localOn
      ? window.setTimeout(() => {
          const wordsFirst = (files: LibraryFile[]) => dispatch({ type: "local", gen: mine, files, more: true });
          librarySearch(r.words.trim(), { filter: localFilterOf(r.filters), order: r.sort }, wordsFirst).then(
            files => dispatch({ type: "local", gen: mine, files }),
            () => dispatch({ type: "local", gen: mine, files: [] }),
          );
        }, LOCAL_DEBOUNCE_MS)
      : 0;
    const server = serverOn
      ? window.setTimeout(() => {
          serverAnswer(r).then(
            answer => dispatch({ type: "server", gen: mine, ...answer }),
            (err: unknown) => dispatch({ type: "serverFailed", gen: mine, error: errorText(err), rejection: filterRejection(err) }),
          );
        }, SERVER_DEBOUNCE_MS)
      : 0;
    return () => {
      window.clearTimeout(local);
      window.clearTimeout(server);
    };
  }, [key]);
  return state;
}
