import type { LibraryFile } from "./api";
import { filtersKey, hasSearchFilters, localOnly, needsServer, type SearchFilters, type SearchSort } from "./searchModel";
import type { ServerHit } from "./serverHit";
import type { OpenedResult } from "./searchSuggestions";

export type SearchRequest = {
  words: string;
  filters: SearchFilters;
  sort: SearchSort;
  opened: OpenedResult | null;
  account: string | null;
};

export type SearchState = {
  gen: number;
  account: string | null;
  local: LibraryFile[] | null;
  fromServer: LibraryFile[];
  serverOnly: ServerHit[];
  localBusy: boolean;
  serverBusy: boolean;
  serverError: string | null;
  serverRejection: string | null;
};

export const NO_SEARCH: SearchState = {
  gen: 0,
  account: null,
  local: null,
  fromServer: [],
  serverOnly: [],
  localBusy: false,
  serverBusy: false,
  serverError: null,
  serverRejection: null,
};

export type SearchAction =
  | { type: "reset"; gen: number; account: string | null }
  | { type: "start"; gen: number; account: string | null; localOn: boolean; serverOn: boolean }
  | { type: "local"; gen: number; files: LibraryFile[]; more?: boolean }
  | { type: "server"; gen: number; fromServer: LibraryFile[]; serverOnly: ServerHit[] }
  | { type: "serverFailed"; gen: number; error: string; rejection: string | null };

export function searchReducer(state: SearchState, action: SearchAction): SearchState {
  switch (action.type) {
    case "reset":
      return { ...NO_SEARCH, gen: action.gen, account: action.account };
    case "start": {
      const keepServer = action.serverOn && action.account === state.account;
      return {
        gen: action.gen,
        account: action.account,
        local: action.localOn ? state.local : [],
        fromServer: keepServer ? state.fromServer : [],
        serverOnly: keepServer ? state.serverOnly : [],
        localBusy: action.localOn,
        serverBusy: action.serverOn,
        serverError: null,
        serverRejection: null,
      };
    }
    case "local":
      if (action.gen !== state.gen) return state;
      return { ...state, local: action.files, localBusy: action.more === true };
    case "server":
      if (action.gen !== state.gen) return state;
      return { ...state, fromServer: action.fromServer, serverOnly: action.serverOnly, serverBusy: false };
    case "serverFailed":
      if (action.gen !== state.gen) return state;
      return { ...state, fromServer: [], serverOnly: [], serverBusy: false, serverError: action.error, serverRejection: action.rejection };
  }
}

export const isSearchActive = (r: SearchRequest): boolean =>
  r.opened !== null || r.words.trim() !== "" || hasSearchFilters(r.filters);

export function requestKey(r: SearchRequest): string {
  const opened = r.opened ? `${r.opened.kind}:${r.opened.id}` : "";
  return JSON.stringify([r.words.trim(), filtersKey(r.filters), r.sort, opened, r.account]);
}

export const searchesLocally = (r: SearchRequest): boolean => r.opened === null && !needsServer(r.filters);

export const searchesServer = (r: SearchRequest): boolean => r.account !== null && !localOnly(r.filters);
