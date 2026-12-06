import type { TFunction } from "i18next";
import { isUnknownGroup } from "./facesTab";

export function unnamedPersonName(t: TFunction, clusterName: string): string {
  const number = /\d+$/.exec(clusterName)?.[0];
  return number === undefined ? clusterName : t("facesdashboard.unnamedperson", { number: Number(number) });
}

export function groupName(t: TFunction, group: Readonly<{ name: string; kind?: string }>): string {
  if (isUnknownGroup(group)) return t("settings.unknown");
  return group.kind === "CLUSTER" || group.kind === "UNKNOWN" ? unnamedPersonName(t, group.name) : group.name;
}
