import { useCallback, useEffect, useRef, type CSSProperties } from "react";
import { sizeCanvas } from "../shared/useCanvas";
import { rulerLabel } from "./format";
import { rulerStep } from "./geometry";
import classes from "./Timeline.module.css";

export type RulerProps = Readonly<{
  pps: number;
  origin: number;
  total: number;
  width: number;
  height: number;
  scrollLeft: () => number;
  subscribe: (redraw: () => void) => () => void;
}>;

export function Ruler({ pps, origin, total, width, height, scrollLeft, subscribe }: RulerProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useCallback(() => {
    const element = canvas.current;
    if (element === null || width <= 0) return;
    const context = sizeCanvas(element, width, height);
    if (context === null) return;
    const style = getComputedStyle(element);
    const { major, minor } = rulerStep(pps);
    const left = scrollLeft();
    const from = Math.max(0, Math.floor((left - origin) / pps / minor) * minor);
    const to = Math.min(total + major, (left + width - origin) / pps + minor);
    context.font = `500 11px ${style.fontFamily}`;
    context.textBaseline = "top";
    const count = Math.round((to - from) / minor);
    for (let step = 0; step <= count; step++) {
      const time = from + step * minor;
      const x = Math.round(origin + time * pps - left) + 0.5;
      const isMajor = Math.abs(time / major - Math.round(time / major)) < 1e-6;
      context.fillStyle = style.borderColor;
      context.fillRect(x, isMajor ? height - 9 : height - 5, 1, isMajor ? 9 : 5);
      if (isMajor) {
        context.fillStyle = style.color;
        context.fillText(rulerLabel(time, major), x + 4, 4);
      }
    }
  }, [pps, origin, total, width, height, scrollLeft]);
  useEffect(() => {
    draw();
    return subscribe(draw);
  }, [draw, subscribe]);
  const size: CSSProperties = { width, height };
  return <canvas ref={canvas} className={classes.ruler} style={size} aria-hidden width={1} height={1} />;
}
