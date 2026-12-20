import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useBook } from "../editor/EditorContext";
import { SelectionToolbar } from "../toolbar/SelectionToolbar";
import { useBookView } from "./BookViewContext";
import classes from "./Workspace.module.css";

const GAP = 12;
const TOUCH_GAP = 30;
const EDGE = 8;

export function floatingSpot(
  selection: Readonly<{ left: number; top: number; right: number; bottom: number }>,
  bar: Readonly<{ width: number; height: number }>,
  area: Readonly<{ width: number; height: number }>,
  gap = GAP
): Readonly<{ x: number; y: number }> {
  const half = bar.width / 2;
  const centre = (selection.left + selection.right) / 2;
  const x = Math.min(Math.max(centre, EDGE + half), Math.max(EDGE + half, area.width - EDGE - half));
  const below = selection.bottom + gap;
  const above = selection.top - gap - bar.height;
  const y = below + bar.height <= area.height - EDGE ? below : Math.max(EDGE, above);
  return { x, y: Math.min(y, Math.max(EDGE, area.height - EDGE - bar.height)) };
}

export function FloatingToolbar(): ReactNode {
  const editor = useBook();
  const gap = useBookView().layout === "phone" ? TOUCH_GAP : GAP;
  const bar = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const { selection, document } = editor;
  const shown = selection.items.length > 0 && selection.editing === null;
  useLayoutEffect(() => {
    const element = bar.current;
    const area = element?.parentElement;
    if (!shown || element === null || area === null || area === undefined) return;
    const place = () => {
      const selected = [...area.querySelectorAll("[data-selected]")].map(node => node.getBoundingClientRect());
      if (selected.length === 0) return;
      const frame = area.getBoundingClientRect();
      const box = {
        left: Math.min(...selected.map(rect => rect.left)) - frame.left,
        top: Math.min(...selected.map(rect => rect.top)) - frame.top,
        right: Math.max(...selected.map(rect => rect.right)) - frame.left,
        bottom: Math.max(...selected.map(rect => rect.bottom)) - frame.top,
      };
      const size = element.getBoundingClientRect();
      const spotInView = floatingSpot(box, size, { width: area.clientWidth, height: area.clientHeight }, gap);
      const next = { x: spotInView.x + area.scrollLeft, y: spotInView.y + area.scrollTop };
      setSpot(current => (current?.x === next.x && current.y === next.y ? current : next));
    };
    place();
    area.addEventListener("scroll", place);
    return () => area.removeEventListener("scroll", place);
  }, [shown, selection, document, gap]);
  if (!shown) return null;
  const style: CSSProperties = spot === null ? { visibility: "hidden" } : { left: spot.x, top: spot.y };
  return (
    <div ref={bar} className={classes.floating} style={style} data-floating>
      <SelectionToolbar compact />
    </div>
  );
}
