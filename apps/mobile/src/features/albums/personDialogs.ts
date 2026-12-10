import { Alert } from "react-native";
import type { TFunction } from "i18next";
import type { PersonRow } from "@librephotos/local-db";
import type { SheetOption } from "@/components/OptionSheet";

export type PersonTarget = { id: number; name: string };

export function confirmPersonDelete(t: TFunction, name: string, onConfirm: () => void): void {
  Alert.alert(t("person.deleteTitle", { name }), t("person.deleteMessage", { name }), [
    { text: t("common.cancel"), style: "cancel" },
    { text: t("person.deleteConfirm"), style: "destructive", onPress: onConfirm },
  ]);
}

export function confirmPersonMerge(
  t: TFunction,
  source: { name: string; faceCount: number | null },
  target: PersonTarget,
  onConfirm: () => void
): void {
  const names = { source: source.name, target: target.name };
  const faces = source.faceCount ? `${t("person.mergeFaces", { count: source.faceCount, ...names })} ` : "";
  Alert.alert(t("person.mergeTitle", names), `${faces}${t("person.mergeRemoved", names)}`, [
    { text: t("common.cancel"), style: "cancel" },
    { text: t("person.mergeConfirm"), style: "destructive", onPress: onConfirm },
  ]);
}

export function mergeTargetOptions(
  t: TFunction,
  others: readonly PersonRow[],
  onPick: (target: PersonTarget) => void
): SheetOption[] {
  if (others.length === 0) {
    return [{ key: "none", testID: "person-merge-none", label: t("person.noOtherPeople"), disabled: true, onPress: () => {} }];
  }
  return others.map((p): SheetOption => {
    const target = { id: p.id, name: p.name ?? t("faces.unknown") };
    return {
      key: String(p.id),
      testID: `person-merge-${p.id}`,
      icon: "people",
      label: target.name,
      onPress: () => onPick(target),
    };
  });
}
