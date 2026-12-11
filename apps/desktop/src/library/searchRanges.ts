import type { SearchFilters as ServerSearchFilters } from "@librephotos/api-client/core";
import type { LocalSearchRange, LocalSearchRangeKey } from "@librephotos/local-db";

export type SearchRange = LocalSearchRange;
export type SearchRangeId = LocalSearchRangeKey;

type RangePreset = Readonly<{ min?: number; max?: number }>;

export type RangeField = Readonly<{
  id: SearchRangeId;
  min: "iso_min" | "aperture_min" | "focal_min" | "focal35_min" | "shutter_min";
  max: "iso_max" | "aperture_max" | "focal_max" | "focal35_max" | "shutter_max";
  label: string;
  unit: "plain" | "fnumber" | "mm" | "seconds";
  integer: boolean;
  presets: readonly RangePreset[];
}>;

export const RANGE_FIELDS: readonly RangeField[] = [
  {
    id: "iso",
    min: "iso_min",
    max: "iso_max",
    label: "ISO",
    unit: "plain",
    integer: true,
    presets: [{ max: 400 }, { min: 400, max: 1600 }, { min: 1600, max: 6400 }, { min: 6400 }],
  },
  { id: "aperture", min: "aperture_min", max: "aperture_max", label: "Aperture", unit: "fnumber", integer: false, presets: [] },
  { id: "focal", min: "focal_min", max: "focal_max", label: "Focal length", unit: "mm", integer: false, presets: [] },
  {
    id: "focal35",
    min: "focal35_min",
    max: "focal35_max",
    label: "35 mm equivalent",
    unit: "mm",
    integer: true,
    presets: [{ max: 24 }, { min: 24, max: 70 }, { min: 70 }],
  },
  {
    id: "shutter",
    min: "shutter_min",
    max: "shutter_max",
    label: "Shutter speed",
    unit: "seconds",
    integer: false,
    presets: [{ max: 1 / 500 }, { min: 1 / 500, max: 1 / 60 }, { min: 1 / 60, max: 1 }, { min: 1 }],
  },
];

export const RANGE_ERROR = "Lower than the lowest value";
export const EXPOSURE_TIME_ERROR = "A time like 1/250 or 2 s";

const formatters = new Map<string, Intl.NumberFormat>();

function numberFormat(locale: string | undefined, digits: number): Intl.NumberFormat {
  const key = `${locale ?? ""}|${digits}`;
  let format = formatters.get(key);
  if (!format) {
    try {
      format = new Intl.NumberFormat(locale, { maximumFractionDigits: digits });
    } catch {
      format = new Intl.NumberFormat("en", { maximumFractionDigits: digits });
    }
    formatters.set(key, format);
  }
  return format;
}

export function formatExposureValue(seconds: number, locale?: string): string {
  if (seconds <= 0.25001) return `1/${Math.round(1 / seconds)}`;
  return numberFormat(locale, 1).format(seconds);
}

export function formatExposureTime(seconds: number, locale?: string): string {
  const value = formatExposureValue(seconds, locale);
  return seconds <= 0.25001 ? value : `${value} s`;
}

const EXPOSURE_FRACTION = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/;
const EXPOSURE_SECONDS = /^\d+(?:\.\d+)?$/;

export function parseExposureTime(text: string): number | undefined {
  const value = text
    .trim()
    .replace(/\s*(?:s|sec|″|")$/i, "")
    .replaceAll(",", ".");
  const fraction = EXPOSURE_FRACTION.exec(value);
  const seconds = fraction ? Number(fraction[1]) / Number(fraction[2]) : EXPOSURE_SECONDS.test(value) ? Number(value) : Number.NaN;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

export function parseRangeNumber(text: string, integer: boolean): number | undefined | null {
  const value = text.trim().replaceAll(",", ".");
  if (value === "") return undefined;
  const pattern = integer ? /^\d+$/ : /^\d+(?:\.\d+)?$|^\.\d+$/;
  if (!pattern.test(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function formatRangeValue(field: RangeField, value: number, locale?: string): string {
  const number = numberFormat(locale, 2).format(value);
  switch (field.unit) {
    case "plain":
      return number;
    case "fnumber":
      return `f/${number}`;
    case "mm":
      return `${number} mm`;
    case "seconds":
      return `${formatExposureValue(value, locale)} s`;
  }
}

function rangeEnds(field: RangeField, low: number, high: number, locale?: string): { low: string; high: string } {
  if (field.unit !== "seconds") return { low: formatRangeValue(field, low, locale), high: formatRangeValue(field, high, locale) };
  return { low: formatExposureValue(low, locale), high: formatExposureValue(high, locale) };
}

export function presetLabel(field: RangeField, preset: RangePreset, locale?: string): string {
  const speed = field.unit === "seconds";
  const { min, max } = preset;
  if (min !== undefined && max !== undefined) {
    const ends = rangeEnds(field, min, max, locale);
    return speed ? `${ends.low}–${ends.high} s` : `${ends.low} to ${ends.high}`;
  }
  if (min !== undefined) return `${formatRangeValue(field, min, locale)} ${speed ? "or longer" : "or more"}`;
  const high = formatRangeValue(field, max ?? 0, locale);
  return speed ? `${high} or faster` : `Up to ${high}`;
}

export function rangeChipLabel(field: RangeField, range: SearchRange, locale?: string): string | null {
  const { min, max } = range;
  const name = field.label;
  const speed = field.unit === "seconds";
  if (min !== undefined && min === max) return `${name} ${formatRangeValue(field, min, locale)}`;
  if (min !== undefined && max !== undefined) {
    const ends = rangeEnds(field, min, max, locale);
    return speed ? `${name} ${ends.low}–${ends.high} s` : `${name} ${ends.low} to ${ends.high}`;
  }
  if (min !== undefined) return `${name} ${formatRangeValue(field, min, locale)} ${speed ? "or longer" : "or more"}`;
  if (max !== undefined) {
    const high = formatRangeValue(field, max, locale);
    return speed ? `${name} ${high} or faster` : `${name} up to ${high}`;
  }
  return null;
}

export const isRangeSet = (range: SearchRange | undefined): range is SearchRange =>
  range !== undefined && (range.min !== undefined || range.max !== undefined);

export function rangeOf(min: number | undefined, max: number | undefined): SearchRange | undefined {
  if (min === undefined && max === undefined) return undefined;
  return { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
}

export function serverRangesOf(ranges: Partial<Record<SearchRangeId, SearchRange>>): ServerSearchFilters {
  const out: ServerSearchFilters = {};
  for (const field of RANGE_FIELDS) {
    const range = ranges[field.id];
    if (!isRangeSet(range)) continue;
    out[field.min] = range.min;
    out[field.max] = range.max;
  }
  return out;
}
