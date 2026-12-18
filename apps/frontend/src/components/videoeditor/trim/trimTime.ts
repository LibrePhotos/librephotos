import { formatLength } from "../timeline/format";

export function formatKeep(seconds: number): string {
  const tenths = Math.max(0, Math.round(seconds * 10));
  return [formatLength(Math.floor(tenths / 10)), tenths % 10].join(".");
}

export function parseTimecode(text: string): number | null {
  const parts = text.trim().split(":");
  if (parts.length === 0 || parts.length > 3) return null;
  let total = 0;
  for (const part of parts) {
    if (!/^\d+(\.\d+)?$/.test(part)) return null;
    total = total * 60 + Number(part);
  }
  return Number.isFinite(total) ? total : null;
}

export function rulerStep(duration: number, width: number): number {
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
  const pixelsPerSecond = width / Math.max(duration, 0.001);
  return steps.find(step => step * pixelsPerSecond >= 72) ?? 3600;
}

export function rulerText(time: number, step: number): string {
  if (step >= 1) return formatLength(time);
  return formatKeep(time);
}
