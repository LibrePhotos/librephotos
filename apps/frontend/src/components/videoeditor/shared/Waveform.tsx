import cx from "clsx";
import { useEffect, useRef, type CSSProperties } from "react";
import { resamplePeaks } from "./peaksLayout";
import { sizeCanvas } from "./useCanvas";
import classes from "./Waveform.module.css";

export type WaveformProps = Readonly<{
  peaks: Float32Array | null;
  from?: number;
  to?: number;
  width: number;
  height: number;
  gain?: number;
  left?: number;
  className?: string;
}>;

const COLUMN = 2;

export function Waveform({ peaks, from = 0, to = 1, width, height, gain = 1, left = 0, className }: WaveformProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (element === null) return;
    const context = sizeCanvas(element, width, height);
    if (context === null || peaks === null) return;
    const columns = Math.max(1, Math.floor(width / COLUMN));
    const values = resamplePeaks(peaks, from, to, columns);
    context.fillStyle = getComputedStyle(element).color;
    const middle = height / 2;
    for (let column = 0; column < columns; column++) {
      const value = Math.min(1, (values[column] ?? 0) * gain);
      const bar = Math.max(1, value * (height - 2));
      context.fillRect(column * COLUMN, middle - bar / 2, COLUMN - 0.5, bar);
    }
  }, [peaks, from, to, width, height, gain]);
  const position: CSSProperties = { left, width, height };
  return (
    <canvas ref={canvas} className={cx(classes.wave, className)} aria-hidden width={1} height={1} style={position} />
  );
}
