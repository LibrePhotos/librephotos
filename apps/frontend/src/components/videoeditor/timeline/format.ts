import { MOVIE_FPS } from "@librephotos/api-client";

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

export function timecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const frames = Math.floor(safe * MOVIE_FPS + 1e-6);
  const whole = Math.floor(frames / MOVIE_FPS);
  const hundredths = Math.floor(((frames % MOVIE_FPS) / MOVIE_FPS) * 100);
  const minutes = Math.floor(whole / 60);
  const hours = Math.floor(minutes / 60);
  const head = hours > 0 ? `${hours}:${pad(minutes % 60)}` : pad(minutes);
  return `${head}:${pad(whole % 60)}.${pad(hundredths)}`;
}

export function shortTime(seconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const minutes = Math.floor(safe / 60);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}:${pad(minutes % 60)}:${pad(safe % 60)}` : `${minutes}:${pad(safe % 60)}`;
}

export function rulerLabel(seconds: number, step: number): string {
  const whole = Math.round(seconds);
  if (step >= 1 || Math.abs(seconds - whole) < 1e-6) return shortTime(whole);
  const base = Math.floor(seconds + 1e-6);
  return `${shortTime(base)}:${pad(Math.round((seconds - base) * MOVIE_FPS))}`;
}

export function seconds(value: number): string {
  return `${(Math.round(value * 10) / 10).toFixed(1)} s`;
}

export function formatPosition(seconds: number): string {
  const centis = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 100));
  const minutes = Math.floor(centis / 6000);
  const rest = (centis % 6000) / 100;
  return `${minutes}:${rest.toFixed(2).padStart(5, "0")}`;
}

export function formatLength(seconds: number): string {
  return shortTime(seconds);
}
