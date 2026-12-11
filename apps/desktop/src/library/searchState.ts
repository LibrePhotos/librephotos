import type { LibraryFile } from "./api";
import { filtersKey, hasSearchFilters, needsServer, type SearchFilters, type SearchSort } from "./searchModel";
import type { ServerHit } from "./serverHit";
import type { Collection } from "./searchSuggestions";

export type SearchRequest = {
  words: string;
  filters: SearchFilters;
  sort: SearchSort;
  collection: Collection | null;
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
};

export type SearchAction =
  | { type: "reset"; gen: number; account: string | null }
  | { type: "start"; gen: number; account: string | null; localOn: boolean; serverOn: boolean }
  | { type: "local"; gen: number; files: LibraryFile[] }
  | { type: "server"; gen: number; fromServer: LibraryFile[]; serverOnly: ServerHit[] }
  | { type: "serverFailed"; gen: number; error: string };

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
      };
    }
    case "local":
      if (action.gen !== state.gen) return state;
      return { ...state, local: action.files, localBusy: false };
    case "server":
      if (action.gen !== state.gen) return state;
      return { ...state, fromServer: action.fromServer, serverOnly: action.serverOnly, serverBusy: false };
    case "serverFailed":
      if (action.gen !== state.gen) return state;
      return { ...state, fromServer: [], serverOnly: [], serverBusy: false, serverError: action.error };
  }
}

export const isSearchActive = (r: SearchRequest): boolean =>
  r.collection !== null || r.words.trim() !== "" || hasSearchFilters(r.filters);

export function requestKey(r: SearchRequest): string {
  const collection = r.collection ? `${r.collection.kind}:${r.collection.id}` : "";
  return JSON.stringify([r.words.trim(), filtersKey(r.filters), r.sort, collection, r.account]);
}

export const searchesLocally = (r: SearchRequest): boolean => r.collection === null && !needsServer(r.filters);
