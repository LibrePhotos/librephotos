import { useId, useState } from "react";
import { useT } from "../i18n";
import { Button } from "../ui/Button";
import { TextInput } from "../ui/Inputs";
import { formatExposureTime, parseRangeEnd, presetLabel, rangeError, rangeInputError, rangeOf, type RangeField, type SearchRange } from "./searchRanges";

type End = "low" | "high";

const asText = (field: RangeField, value: number | undefined): string =>
  value === undefined ? "" : field.unit === "seconds" ? formatExposureTime(value) : String(value);

export function RangeFilter({ field, range, onChange }: { field: RangeField; range: SearchRange | undefined; onChange(range: SearchRange | undefined): void }) {
  const t = useT();
  const low = range?.min;
  const high = range?.max;
  const [shown, setShown] = useState({ low, high });
  const [draft, setDraft] = useState({ low: asText(field, low), high: asText(field, high) });
  const [error, setError] = useState<string | null>(null);
  const labelId = useId();
  if (shown.low !== low || shown.high !== high) {
    const next = { low: shown.low === low ? draft.low : asText(field, low), high: shown.high === high ? draft.high : asText(field, high) };
    setShown({ low, high });
    setDraft(next);
    if (next.low === asText(field, low) && next.high === asText(field, high)) setError(null);
  }
  const current = (key: End) => (key === "low" ? low : high);
  const valueOf = (key: End) => (draft[key] === asText(field, current(key)) ? current(key) : parseRangeEnd(field, draft[key]));
  const apply = () => {
    const nextLow = valueOf("low");
    const nextHigh = valueOf("high");
    if (nextLow === null || nextHigh === null) {
      setError(rangeInputError(field));
      return;
    }
    if (nextLow !== undefined && nextHigh !== undefined && nextLow > nextHigh) {
      setError(rangeError());
      return;
    }
    setError(null);
    if (nextLow !== low || nextHigh !== high) onChange(rangeOf(nextLow, nextHigh));
  };
  const end = (key: End) => (key === "low" ? t("searchfilter.min") : t("searchfilter.max"));
  const input = (key: End) => ({
    label: end(key),
    value: draft[key],
    placeholder: end(key),
    inputMode: field.unit === "seconds" ? ("text" as const) : field.integer ? ("numeric" as const) : ("decimal" as const),
    "aria-label": t("searchFilters.rangeEnd", { field: t(field.label), end: end(key) }),
    error: key === "high" ? error : null,
    onChange: (e: { target: { value: string } }) => setDraft(d => ({ ...d, [key]: e.target.value })),
    onBlur: apply,
    onKeyDown: (e: { key: string }) => {
      if (e.key === "Enter") apply();
    },
    "data-testid": `search-filter-${field.id}-${key === "low" ? "min" : "max"}`,
  });
  return (
    <div className="search-range">
      <div id={labelId} className="search-range-label">
        {t(field.label)}
      </div>
      <div className="search-dates search-hidden-label">
        <TextInput {...input("low")} />
        <TextInput {...input("high")} />
      </div>
      {field.presets.length > 0 && (
        <div className="search-presets" role="group" aria-labelledby={labelId}>
          {field.presets.map(preset => {
            const checked = preset.min === low && preset.max === high;
            return (
              <Button
                key={`${preset.min}-${preset.max}`}
                variant={checked ? "light" : "default"}
                size="compact"
                aria-pressed={checked}
                onClick={() => onChange(checked ? undefined : rangeOf(preset.min, preset.max))}
              >
                {presetLabel(field, preset)}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}
