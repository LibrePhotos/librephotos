import type { TFunction } from "i18next";
import { formatExposureValue } from "../../util/exifFormat";
import type { RangeField } from "./searchFilterRanges";

type FormatContext = Readonly<{ t: TFunction; language: string }>;

function numberFormat(language: string) {
  try {
    return new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  } catch {
    // An unknown language tag
    return new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
  }
}

/** One end of a range as people read it: "3,200", "f/1.4", "23 mm". */
export function formatRangeValue(field: RangeField, value: number, ctx: FormatContext): string {
  const number = numberFormat(ctx.language).format(value);
  switch (field.unit) {
    case "plain":
      return number;
    case "fnumber":
      return ctx.t("searchfilter.unit.fnumber", { value: number });
    case "mm":
      return ctx.t("searchfilter.unit.mm", { value: number });
    case "seconds":
      return ctx.t("searchfilter.unit.seconds", { value: formatExposureValue(value, ctx.language) });
  }
}

export function formatRangeEnds(
  field: RangeField,
  low: number,
  high: number,
  ctx: FormatContext
): Readonly<{ low: string; high: string }> {
  if (field.unit !== "seconds")
    return { low: formatRangeValue(field, low, ctx), high: formatRangeValue(field, high, ctx) };
  return { low: formatExposureValue(low, ctx.language), high: formatExposureValue(high, ctx.language) };
}
