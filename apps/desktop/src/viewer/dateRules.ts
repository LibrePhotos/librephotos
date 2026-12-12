import type { DateRuleOutcome } from "@librephotos/api-client/core";
import { formatLocale, t } from "../i18n";

export function wallClockText(iso: string): string {
  const date = new Date(iso.slice(0, 19));
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(formatLocale(), { dateStyle: "medium", timeStyle: "medium" });
}

export function utcOffsetText(minutes: number): string {
  const sign = minutes < 0 ? "-" : "+";
  const total = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function ruleName(outcome: Pick<DateRuleOutcome, "name">, index: number): string {
  return outcome.name || t("daterules.test_unnamed", { position: index + 1 });
}
