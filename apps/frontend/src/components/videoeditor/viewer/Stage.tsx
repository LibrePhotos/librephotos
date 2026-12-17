import { MOVIE_FRAME_SIZES } from "@librephotos/api-client";
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { titlesAt } from "../document/timeline";
import { useEditor } from "../editor/EditorContext";
import { sizeCanvas } from "../shared/useCanvas";
import { drawTitle } from "../titles/drawTitle";
import classes from "./Viewer.module.css";

function useBoxSize(target: RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = target.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [target]);
  return size;
}

export function Stage({ className }: Readonly<{ className?: string }>) {
  const editor = useEditor();
  const { engine, document, timeline } = editor;
  const area = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const size = useBoxSize(area);
  const [frameWidth, frameHeight] = MOVIE_FRAME_SIZES[document.aspect];
  const scale = Math.min(size.width / frameWidth, size.height / frameHeight);
  const width = Math.max(0, Math.floor(frameWidth * scale));
  const height = Math.max(0, Math.floor(frameHeight * scale));

  useEffect(() => {
    const element = box.current;
    if (element === null) return;
    engine.attach(element);
    return () => engine.detach();
  }, [engine]);

  useEffect(() => {
    const canvas = overlay.current;
    if (canvas === null || width === 0) return;
    let shown: string | null = null;
    const draw = () => {
      const spans = titlesAt(timeline, engine.time.get());
      const key = spans.map(span => span.titleId).join("|");
      if (key === shown) return;
      shown = key;
      const context = sizeCanvas(canvas, width, height);
      if (context === null) return;
      for (const span of spans) {
        const title = document.titles.find(other => other.id === span.titleId);
        if (title !== undefined) drawTitle(context, title, { width, height });
      }
    };
    draw();
    return engine.time.subscribe(draw);
  }, [engine, timeline, document.titles, width, height]);

  const boxStyle: CSSProperties = { width, height };
  return (
    <div ref={area} className={className ?? classes.stageArea}>
      <div ref={box} className={classes.stage} style={boxStyle}>
        <canvas ref={overlay} className={classes.overlay} width={1} height={1} aria-hidden />
      </div>
    </div>
  );
}
