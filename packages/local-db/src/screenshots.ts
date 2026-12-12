export type ScreenshotFacts = {
  path: string;
  cameraModel?: string | null;
  aperture?: number | null;
  iso?: number | null;
  focalLength?: number | null;
  latitude?: number | null;
  longitude?: number | null;
};

const SCREENSHOT_PREFIXES = [
  "screenshot",
  "screen shot",
  "bildschirmfoto",
  "captura de pantalla",
  "capture d'ecran",
  "capture d'écran",
  "снимок экрана",
  "スクリーンショット",
] as const;

const SEPARATORS = /[\\/]+/;
const LETTER = /^\p{L}$/u;

function normalize(text: string): string {
  return text.toLowerCase().replaceAll("’", "'").replaceAll("_", " ").replaceAll("-", " ");
}

function matchesScreenshotPrefix(name: string): boolean {
  const normalized = normalize(name);
  return SCREENSHOT_PREFIXES.some((prefix) => {
    if (!normalized.startsWith(prefix)) return false;
    const next = [...normalized.slice(prefix.length)][0];
    return next === undefined || !LETTER.test(next);
  });
}

function inScreenshotsFolder(parts: readonly string[]): boolean {
  return parts.slice(0, -1).some((part) => part.toLowerCase() === "screenshots");
}

function isPng(name: string): boolean {
  const dot = name.lastIndexOf(".");
  return dot > 0 && name.slice(dot).toLowerCase() === ".png";
}

function hasCameraMetadata(f: ScreenshotFacts): boolean {
  return Boolean(f.cameraModel || f.aperture || f.iso || f.focalLength);
}

export function isScreenshot(f: ScreenshotFacts): boolean {
  if (f.path === "") return false;
  const parts = f.path.split(SEPARATORS);
  const name = parts[parts.length - 1] ?? "";
  if (matchesScreenshotPrefix(name) || inScreenshotsFolder(parts)) return true;
  if (!isPng(name)) return false;
  if (hasCameraMetadata(f)) return false;
  return f.latitude == null && f.longitude == null;
}
