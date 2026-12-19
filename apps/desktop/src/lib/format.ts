import { formatLocale, t } from "../i18n";

const formatters = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>();

function dateFormatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${formatLocale()}|date|${JSON.stringify(options)}`;
  const cached = formatters.get(key);
  if (cached instanceof Intl.DateTimeFormat) return cached;
  const made = new Intl.DateTimeFormat(formatLocale(), options);
  formatters.set(key, made);
  return made;
}

function numberFormatter(digits: number): Intl.NumberFormat {
  const key = `${formatLocale()}|number|${digits}`;
  const cached = formatters.get(key);
  if (cached instanceof Intl.NumberFormat) return cached;
  const made = new Intl.NumberFormat(formatLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  formatters.set(key, made);
  return made;
}

export function formatNumber(value: number, digits = 0): string {
  return numberFormatter(digits).format(value);
}

export function formatDate(date: Date, options: Intl.DateTimeFormatOptions): string {
  return dateFormatter(options).format(date);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return t("format.bytes", { count: bytes });
  const units = ["format.kilobytes", "format.megabytes", "format.gigabytes", "format.terabytes"] as const;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return t(units[unit] ?? "format.terabytes", { size: formatNumber(value, value < 10 ? 2 : value < 100 ? 1 : 0) });
}

const FULL: Intl.DateTimeFormatOptions = { dateStyle: "full", timeStyle: "short" };

export function formatTaken(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : formatDate(date, FULL);
}

export function formatModified(ms: number): string {
  return formatDate(new Date(ms), FULL);
}

export function formatMegapixels(w: number, h: number): string {
  return `${formatNumber((w * h) / 1_000_000, 1)} MP`;
}

const CODEC_NAMES = new Map([
  ["h264", "H.264"],
  ["hevc", "HEVC"],
  ["av1", "AV1"],
  ["mpeg4", "MPEG-4"],
  ["mpeg2video", "MPEG-2"],
  ["prores", "ProRes"],
  ["mjpeg", "Motion JPEG"],
]);

export function formatVideoCodec(codec: string | null | undefined): string | null {
  const name = codec?.trim().toLowerCase();
  return name ? (CODEC_NAMES.get(name) ?? name.toUpperCase()) : null;
}

export function formatCoordinate(value: number, positive: string, negative: string): string {
  return `${Math.abs(value).toFixed(5)}° ${value >= 0 ? positive : negative}`;
}

export function folderOf(path: string): string {
  const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return cut > 0 ? path.slice(0, cut) : path;
}

export function cameraName(make: string | null, model: string | null): string | null {
  if (!make) return model;
  if (!model) return make;
  const firstWord = make.split(/\s+/)[0] ?? make;
  return model.toLowerCase().startsWith(firstWord.toLowerCase()) ? model : `${make} ${model}`;
}

const MEDIUM_DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
const WEEKDAY_TIME: Intl.DateTimeFormatOptions = { weekday: "long", hour: "numeric", minute: "2-digit" };
const SHORT_DATE: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", year: "numeric" };

function parseLocal(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateParts(value: string | number): { date: string; detail: string } {
  const date = typeof value === "number" ? new Date(value) : parseLocal(value);
  if (!date) return { date: String(value), detail: "" };
  return { date: formatDate(date, MEDIUM_DATE), detail: formatDate(date, WEEKDAY_TIME) };
}

export function formatShortDate(iso: string): string {
  const date = parseLocal(iso);
  return date ? formatDate(date, SHORT_DATE) : iso;
}

export function formatLatLon(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

export function baseName(path: string): string {
  const trimmed = path.replace(/[\/]+$/, "");
  const cut = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/"));
  return cut >= 0 ? trimmed.slice(cut + 1) || trimmed : trimmed;
}

export function pathParts(path: string): string[] {
  return path.split(/(?<=[\\/])/);
}
