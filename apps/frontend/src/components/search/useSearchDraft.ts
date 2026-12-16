import { useRouterState } from "@tanstack/react-router";
import { useCallback, useReducer, useRef } from "react";

export type DraftState = Readonly<{ text: string; term: string; awaited: number }>;

export type DraftAction =
  | Readonly<{ type: "type"; text: string }>
  | Readonly<{ type: "leave"; turn: number }>
  | Readonly<{ type: "arrive"; term: string; turn: number }>;

const NO_TURN = 0;

const isOwn = (state: DraftState, turn: number): boolean => turn !== NO_TURN && turn === state.awaited;

export function draftReducer(state: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case "type":
      return { ...state, text: action.text };
    case "leave":
      return { ...state, awaited: action.turn };
    case "arrive": {
      const { term, turn } = action;
      const kept = isOwn(state, turn) || term === state.term;
      return { text: kept ? state.text : term, term, awaited: NO_TURN };
    }
  }
}

export function shownSearchTerm(pathname: string): string {
  const term = /^\/search\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (term === undefined) return "";
  try {
    return decodeURIComponent(term);
  } catch {
    return term;
  }
}

const firstTurn = () => Math.floor(performance.timeOrigin);

export function useSearchDraft() {
  const pathname = useRouterState({ select: state => state.location.pathname });
  const turn = useRouterState({ select: state => state.location.state.searchTurn ?? NO_TURN });
  const term = shownSearchTerm(pathname);
  const [stored, dispatch] = useReducer(draftReducer, term, start => ({ text: start, term: start, awaited: NO_TURN }));
  const lastTurn = useRef(NO_TURN);
  let state = stored;
  if (term !== stored.term || isOwn(stored, turn)) {
    const arrive: DraftAction = { type: "arrive", term, turn };
    state = draftReducer(stored, arrive);
    dispatch(arrive);
  }
  const type = useCallback((text: string) => dispatch({ type: "type", text }), []);
  const ownTurn = useCallback(() => {
    lastTurn.current = Math.max(lastTurn.current, firstTurn()) + 1;
    dispatch({ type: "leave", turn: lastTurn.current });
    return { searchTurn: lastTurn.current };
  }, []);
  return { text: state.text, term, type, ownTurn };
}
