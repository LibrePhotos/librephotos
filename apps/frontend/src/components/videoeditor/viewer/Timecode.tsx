import { useEffect, useRef } from "react";
import { useEditor } from "../editor/EditorContext";
import { formatPosition } from "../timeline/format";

export function Timecode({ className }: Readonly<{ className?: string }>) {
  const { engine } = useEditor();
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = () => {
      if (text.current !== null) text.current.textContent = formatPosition(engine.time.get());
    };
    show();
    return engine.time.subscribe(show);
  }, [engine]);
  return <span ref={text} className={className} aria-live="off" />;
}
