import type { EditorLeaveGuard } from "@librephotos/photo-editor/shell/editorHost";
import { useCallback, useEffect, useRef, useState } from "react";
import { onWindowClose } from "../platform";

type Leaving = (then: () => void) => void;

let openEditor: Leaving | null = null;

export function leaveEditor(then: () => void): void {
  if (openEditor) openEditor(then);
  else then();
}

const isReloadKey = (e: KeyboardEvent): boolean =>
  e.key === "F5" || (e.key.toLowerCase() === "r" && (e.ctrlKey || e.metaKey) && !e.altKey);

const keepPage = (e: KeyboardEvent): void => {
  if (isReloadKey(e)) e.preventDefault();
};

const askBeforeUnload = (e: BeforeUnloadEvent): void => e.preventDefault();

function listening<K extends "keydown" | "beforeunload">(type: K, handler: (e: WindowEventMap[K]) => void): () => void {
  window.addEventListener(type, handler, true);
  return () => window.removeEventListener(type, handler, true);
}

const nothing = (): void => undefined;

export function useEditorLeaveGuard(dirty: boolean, onClose: () => void): EditorLeaveGuard {
  const dirtyNow = useRef(dirty);
  useEffect(() => {
    dirtyNow.current = dirty;
  });
  const [asking, setAsking] = useState(false);
  const after = useRef<() => void>(nothing);

  const leave = useCallback(() => {
    setAsking(false);
    const then = after.current;
    after.current = nothing;
    onClose();
    then();
  }, [onClose]);

  const request = useCallback(
    (then: () => void) => {
      after.current = then;
      if (dirtyNow.current) setAsking(true);
      else leave();
    },
    [leave],
  );

  useEffect(() => {
    openEditor = request;
    return () => {
      if (openEditor === request) openEditor = null;
    };
  }, [request]);

  useEffect(() => (dirty ? onWindowClose(close => request(close)) : undefined), [dirty, request]);
  useEffect(() => listening("keydown", keepPage), []);
  useEffect(() => (dirty ? listening("beforeunload", askBeforeUnload) : undefined), [dirty]);

  const requestClose = useCallback(() => request(nothing), [request]);
  const stay = useCallback(() => {
    after.current = nothing;
    setAsking(false);
  }, []);

  return { question: asking ? ("close" as const) : null, requestClose, leave, stay };
}
