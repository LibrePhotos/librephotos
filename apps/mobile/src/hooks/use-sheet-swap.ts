import { useCallback, useEffect, useRef } from "react";

export const SHEET_SWAP_MS = 300;

export function useSheetSwap(): (next: () => void) => void {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    },
    []
  );
  return useCallback((next: () => void) => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      next();
    }, SHEET_SWAP_MS);
  }, []);
}
