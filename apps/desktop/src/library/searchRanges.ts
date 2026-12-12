import type { SearchFilters as ServerSearchFilters } from "@librephotos/api-client/core";
import type { LocalSearchRange, LocalSearchRangeKey } from "@librephotos/local-db";
import { formatLocale, t } from "../i18n";

export type SearchRange = LocalSearchRange;
export type SearchRangeId = LocalSearchRangeKey;

type RangePreset = Readonly<{ min?: number; max?: number }>;

export type RangeField = Readonly<{
  id: SearchRangeId;
  min: "iso_min" | "aperture_min" | "focal_min" | "focal35_min" | "shutter_min";
  max: "iso_max" | "aperture_max" | "focal_max" | "focal35_max" | "shutter_max";
  label: "searchfilter.range.iso" | "searchfilter.range.aperture" | "searchfilter.range.focal" | "searchfilter.range.focal35" | "searchfilter.range.shutter";
  unit: "plain" | "fnumber" | "mm" | "seconds";
  integer: boolean;
  example: string;
  presets: readonly RangePreset[];
}>;

export const RANGE_FIELDS: readonly RangeField[] = [
  {
    id: "iso",
    min: "iso_min",
    max: "iso_max",
    label: "searchfilter.range.iso",
    unit: "plain",
    integer: true,
    example: "400",
    presets: [{ max: 400 }, { min: 400, max: 1600 }, { min: 1600, max: 6400 }, { min: 6400 }],
  },
  { id: "aperture", min: "aperture_min", max: "aperture_max", label: "searchfilter.range.aperture", unit: "fnumber", integer: false, example: "2.8", presets: [] },
  { id: "focal", min: "focal_min", max: "focal_max", label: "searchfilter.range.focal", unit: "mm", integer: false, example: "35", presets: [] },
  {
    id: "focal35",
    min: "focal35_min",
    max: "focal35_max",
    label: "searchfilter.range.focal35",
    unit: "mm",
    integer: true,
    example: "50",
    presets: [{ max: 24 }, { min: 24, max: 70 }, { min: 70 }],
  },
  {
    id: "shutter",
    min: "shutter_min",
    max: "shutter_max",
    label: "searchfilter.range.shutter",
    unit: "seconds",
    integer: false,
    example: "1/250",
    presets: [{ max: 1 / 500 }, { min: 1 / 500, max: 1 / 60 }, { min: 1 / 60, max: 1 }, { min: 1 }],
  },
];

export const rangeError = (): string => t("searchfilter.rangeerror");
export const exposureTimeError = (): string => t("searchfilter.exposuretimeerror");

const formatters = new Map<string, Intl.NumberFormat>();

function numberFormat(locale: string | undefined, digits: number): Intl.NumberFormat {
  const tag = locale ?? formatLocale();
  const key = `${tag}|${digits}`;
  let format = formatters.get(key);
  if (!format) {
    try {
      format = new Intl.NumberFormat(tag, { maximumFractionDigits: digits });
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

const GROUPED_WHOLE = /^\d{1,3}(?:[,. '  ]\d{3})+$/;
const F_NUMBER_PREFIX = /^[fƒ]\s*\/?\s*/i;
const MM_SUFFIX = /\s*mm$/i;

export function parseRangeNumber(text: string, integer: boolean): number | undefined | null {
  const trimmed = text.trim();
  const value = integer && GROUPED_WHOLE.test(trimmed) ? trimmed.replace(/\D/g, "") : trimmed.replaceAll(",", ".");
  if (value === "") return undefined;
  const pattern = integer ? /^\d+$/ : /^\d+(?:\.\d+)?$|^\.\d+$/;
  if (!pattern.test(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function parseRangeEnd(field: RangeField, text: string): number | undefined | null {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  switch (field.unit) {
    case "seconds":
      return parseExposureTime(trimmed) ?? null;
    case "fnumber":
      return parseRangeNumber(trimmed.replace(F_NUMBER_PREFIX, ""), field.integer);
    case "mm":
      return parseRangeNumber(trimmed.replace(MM_SUFFIX, ""), field.integer);
    case "plain":
      return parseRangeNumber(trimmed, field.integer);
  }
}

export const rangeInputError = (field: RangeField): string =>
  field.unit === "seconds" ? exposureTimeError() : t("searchFilters.numberLike", { example: field.example });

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
    return t(speed ? "searchfilter.preset.betweenseconds" : "searchfilter.preset.between", ends);
  }
  if (min !== undefined) return t(speed ? "searchfilter.preset.longer" : "searchfilter.preset.atleast", { low: formatRangeValue(field, min, locale) });
  const high = formatRangeValue(field, max ?? 0, locale);
  return t(speed ? "searchfilter.preset.faster" : "searchfilter.preset.upto", { high });
}

export function rangeChipLabel(field: RangeField, range: SearchRange, locale?: string): string | null {
  const { min, max } = range;
  const name = t(field.label);
  const speed = field.unit === "seconds";
  if (min !== undefined && min === max) return t("searchfilter.chip.equals", { name, value: formatRangeValue(field, min, locale) });
  if (min !== undefined && max !== undefined) {
    const ends = rangeEnds(field, min, max, locale);
    return t(speed ? "searchfilter.chip.betweenseconds" : "searchfilter.chip.between", { name, ...ends });
  }
  if (min !== undefined) return t(speed ? "searchfilter.chip.longer" : "searchfilter.chip.atleast", { name, low: formatRangeValue(field, min, locale) });
  if (max !== undefined) {
    const high = formatRangeValue(field, max, locale);
    return t(speed ? "searchfilter.chip.faster" : "searchfilter.chip.atmost", { name, high });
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
