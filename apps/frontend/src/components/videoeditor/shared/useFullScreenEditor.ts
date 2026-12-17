import { useEffect } from "react";
import { FULL_SCREEN_EDITOR } from "../../shortcuts/fullScreenEditor";

const appElement = () => document.getElementById("root");

export function useFullScreenEditor(appRoot: () => HTMLElement | null = appElement) {
  useEffect(() => {
    const app = appRoot();
    app?.setAttribute("inert", "");
    document.body.setAttribute(FULL_SCREEN_EDITOR, "");
    return () => {
      app?.removeAttribute("inert");
      document.body.removeAttribute(FULL_SCREEN_EDITOR);
    };
  }, [appRoot]);
}
