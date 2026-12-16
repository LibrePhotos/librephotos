import { useCallback, useEffect, useRef } from "react";

export const SHEET_SWAP_MS = 300;

export function useSheetSwap(): (run: () => void) => void {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = useCallback(() => {
    if (timer.current === null) return;
    clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  return useCallback(
    (run: () => void) => {
      cancel();
      timer.current = setTimeout(() => {
        timer.current = null;
        run();
      }, SHEET_SWAP_MS);
    },
    [cancel]
  );
}
