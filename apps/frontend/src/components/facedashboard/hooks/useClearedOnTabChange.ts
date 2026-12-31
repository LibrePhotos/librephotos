import { useEffect, useRef } from "react";
import type { FacesTab } from "../facesTab";

export function useClearedOnTabChange(tab: FacesTab, clear: () => void) {
  const previous = useRef(tab);
  useEffect(() => {
    if (previous.current === tab) return;
    previous.current = tab;
    clear();
  }, [tab, clear]);
}
