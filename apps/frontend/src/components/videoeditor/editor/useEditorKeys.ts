import { useEffect, useRef } from "react";
import { useEditor, useTimelineView } from "./EditorContext";
import { keyBelongsToControl, releaseFocus, typing } from "./keyTargets";
import type { EditorActions } from "./useEditorActions";

export function useEditorKeys(actions: EditorActions, enabled: boolean) {
  const editor = useEditor();
  const view = useTimelineView();
  const latest = useRef({ editor, view, actions });
  useEffect(() => {
    latest.current = { editor, view, actions };
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || typing(event.target) || event.altKey) return;
      if (keyBelongsToControl(event)) return;
      const { editor: current, view: zoom, actions: act } = latest.current;
      const command = event.ctrlKey || event.metaKey;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const run = (action: () => void) => {
        event.preventDefault();
        releaseFocus(event.target);
        action();
      };
      if (command) {
        if (key === "z") return run(event.shiftKey ? current.commands.redo : current.commands.undo);
        if (key === "y") return run(current.commands.redo);
        if (key === "b") return run(act.split);
        if (key === "d") return run(act.duplicate);
        if (key === "t") return run(act.title);
        if (key === "=" || key === "+") return run(() => zoom.setPps(zoom.pps * 1.5));
        if (key === "-") return run(() => zoom.setPps(zoom.pps / 1.5));
        return;
      }
      const engine = current.engine;
      switch (key) {
        case " ":
          return run(act.toggle);
        case "k":
          return run(() => engine.pause());
        case "l":
          return run(() => {
            current.skimming.release();
            engine.play();
          });
        case "j":
          return run(() => act.seek(Math.max(0, engine.time.get() - 1)));
        case "ArrowLeft":
          return run(() => act.step(event.shiftKey ? -10 : -1));
        case "ArrowRight":
          return run(() => act.step(event.shiftKey ? 10 : 1));
        case "ArrowUp":
          return run(() => act.jump(-1));
        case "ArrowDown":
          return run(() => act.jump(1));
        case "Home":
          return run(() => act.seek(0));
        case "End":
          return run(() => act.seek(current.timeline.total));
        case "b":
          return run(act.split);
        case "i":
          return run(() => act.trim("start"));
        case "o":
          return run(() => act.trim("end"));
        case "Delete":
        case "Backspace":
          return run(act.remove);
        case "n":
          return run(zoom.toggleSnapping);
        case "+":
        case "=":
          return run(() => zoom.setPps(zoom.pps * 1.5));
        case "-":
          return run(() => zoom.setPps(zoom.pps / 1.5));
        case "z":
          if (event.shiftKey) return run(zoom.fit);
          return;
        case "Escape":
          return run(act.deselect);
        default:
      }
    };
    const onClick = (event: MouseEvent) => {
      if (event.detail > 0) releaseFocus(event.target, true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onClick);
    };
  }, [enabled]);
}
