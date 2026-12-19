import { useEffect } from "react";
import type { Drafts } from "./drafts";

export function useDraftsUnload(drafts: Drafts, settle: () => void): void {
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!drafts.dirty()) return;
      event.preventDefault();
      settle();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [drafts, settle]);
}
