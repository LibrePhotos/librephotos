import { Chip, Group, NumberInput, Stack, Text } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import type { TFunction } from "i18next";
import React from "react";
import { useTranslation } from "react-i18next";
import { i18nResolvedLanguage } from "../../i18n";
import { makeRangeFilterSchema, type RangeFilterValues } from "./RangeFilter.schema";
import { formatRangeEnds, formatRangeValue } from "./searchFilterLabels";
import type { RangeField } from "./searchFilterRanges";

export type RangeFilterProps = Readonly<{
  field: RangeField;
  low: number | undefined;
  high: number | undefined;
  onChange: (low: number | undefined, high: number | undefined) => void;
}>;

const toEnd = (value: number | string): number | undefined => (typeof value === "number" ? value : undefined);

function presetLabel(field: RangeField, min: number | undefined, max: number | undefined, t: TFunction) {
  const ctx = { t, language: i18nResolvedLanguage() };
  const speed = field.unit === "seconds";
  if (min !== undefined && max !== undefined) {
    const ends = formatRangeEnds(field, min, max, ctx);
    return speed ? t("searchfilter.preset.betweenseconds", { ...ends }) : t("searchfilter.preset.between", { ...ends });
  }
  if (min !== undefined) {
    const low = formatRangeValue(field, min, ctx);
    return speed ? t("searchfilter.preset.longer", { low }) : t("searchfilter.preset.atleast", { low });
  }
  const high = formatRangeValue(field, max ?? 0, ctx);
  return speed ? t("searchfilter.preset.faster", { high }) : t("searchfilter.preset.upto", { high });
}

export function RangeFilter({ field, low, high, onChange }: RangeFilterProps) {
  const { t } = useTranslation();
  const form = useForm<RangeFilterValues>({
    initialValues: { low: low ?? "", high: high ?? "" },
    validate: schemaResolver(makeRangeFilterSchema(t), { sync: true }),
  });
  const label = t(field.labelKey);
  const labelId = `search-filter-${field.id}`;
  const shown = React.useRef({ low, high });
  React.useEffect(() => {
    const was = shown.current;
    if (was.low === low && was.high === high) return;
    shown.current = { low, high };
    const kept = form.getValues();
    const keptAsApplied =
      (was.low !== low || kept.low === (low ?? "")) && (was.high !== high || kept.high === (high ?? ""));
    if (was.low !== low) form.setFieldValue("low", low ?? "");
    if (was.high !== high) form.setFieldValue("high", high ?? "");
    if (keptAsApplied) form.clearErrors();
    else form.validate();
  }, [form, low, high]);

  const apply = () => {
    if (form.validate().hasErrors) return;
    const next = form.getValues();
    const nextLow = toEnd(next.low);
    const nextHigh = toEnd(next.high);
    if (nextLow !== low || nextHigh !== high) onChange(nextLow, nextHigh);
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Enter") apply();
  };
  const input = (key: "low" | "high") => ({
    ...form.getInputProps(key),
    "aria-label": `${label}, ${t(key === "low" ? "searchfilter.min" : "searchfilter.max")}`,
    placeholder: t(key === "low" ? "searchfilter.min" : "searchfilter.max"),
    allowDecimal: !field.integer,
    allowNegative: false,
    hideControls: true,
    size: "xs",
    onBlur: apply,
    onKeyDown,
  });

  return (
    <Stack gap={4}>
      <Text id={labelId} size="sm" fw={500}>
        {label}
      </Text>
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <NumberInput {...input("low")} flex={1} />
        <NumberInput {...input("high")} flex={1} />
      </Group>
      <RangePresets field={field} low={low} high={high} onChange={onChange} labelId={labelId} />
    </Stack>
  );
}

export function RangePresets({
  field,
  low,
  high,
  onChange,
  labelId,
}: RangeFilterProps & Readonly<{ labelId: string }>) {
  const { t } = useTranslation();
  if (field.presets.length === 0) return null;
  return (
    <Group gap={6} role="group" aria-labelledby={labelId}>
      {field.presets.map(preset => {
        const checked = preset.min === low && preset.max === high;
        return (
          <Chip
            key={`${preset.min}-${preset.max}`}
            size="xs"
            checked={checked}
            onChange={() => (checked ? onChange(undefined, undefined) : onChange(preset.min, preset.max))}
          >
            {presetLabel(field, preset.min, preset.max, t)}
          </Chip>
        );
      })}
    </Group>
  );
}
