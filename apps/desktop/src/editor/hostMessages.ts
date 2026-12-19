import type { Notify } from "../chrome/Overlays";

let tell: Notify | null = null;

export function showEditorMessagesWith(notify: Notify): () => void {
  tell = notify;
  return () => {
    if (tell === notify) tell = null;
  };
}

export const notification = {
  success: (text: string): void => tell?.(text),
  warning: (text: string): void => tell?.(text, "error"),
  error: (text: string): void => tell?.(text, "error"),
};

export function escapeTargetsDialog(target: EventTarget | null, viewDialog: Element | null): boolean {
  if (!(target instanceof Element)) return true;
  if (target.getAttribute("data-mantine-stop-propagation") === "true") return false;
  const dialog = target.closest('[role="dialog"]');
  return !dialog || dialog === viewDialog;
}
