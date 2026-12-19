import { useState } from "react";
import { Alert, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { PersonGroup } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { useSheetSwap } from "@/components/sheetSwap";
import { TextPromptModal } from "@/components/TextPromptModal";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { groupNameTaken, usePersonGroupMutations, usePersonGroupsQuery } from "./personGroups";

type Step =
  | { kind: "list" }
  | { kind: "row"; group: PersonGroup }
  | { kind: "new" }
  | { kind: "rename"; group: PersonGroup }
  | null;

export function ManagePersonGroupsSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isOnline = useOnlineStatus();
  const pushToast = useToastStore((s) => s.push);
  const groupsQuery = usePersonGroupsQuery();
  const { create, rename, remove } = usePersonGroupMutations();
  const [step, setStep] = useState<Step>({ kind: "list" });
  const swap = useSheetSwap();
  const groups = groupsQuery.data ?? [];
  const offlineHint = t("offline.needsConnection");

  const then = (next: Step | (() => void)) => () => {
    setStep(null);
    swap(() => (typeof next === "function" ? next() : setStep(next)));
  };
  const backToList = then({ kind: "list" });

  const refuseTaken = (name: string, except?: number) => {
    if (!groupNameTaken(groups, name, except)) return false;
    pushToast({ level: "error", message: t("personGroups.alreadyExists", { name }) });
    return true;
  };

  const confirmDelete = (group: PersonGroup) =>
    Alert.alert(
      t("personGroups.deleteTitle", { name: group.name }),
      t("personGroups.deleteMessage", { name: group.name }),
      [
        { text: t("common.cancel"), style: "cancel", onPress: () => setStep({ kind: "list" }) },
        {
          text: t("personGroups.deleteConfirm"),
          style: "destructive",
          onPress: () => {
            remove.mutate({ id: group.id, name: group.name });
            setStep({ kind: "list" });
          },
        },
      ]
    );

  const listOptions: SheetOption[] = [
    ...groups.map((group): SheetOption => {
      const count = t("personGroups.personCount", { count: group.person_count });
      return {
        key: `group-${group.id}`,
        icon: "people",
        label: group.name,
        hint: isOnline ? count : `${count} · ${offlineHint}`,
        disabled: !isOnline,
        onPress: then({ kind: "row", group }),
      };
    }),
    {
      key: "new",
      icon: "add",
      label: t("personGroups.new"),
      disabled: !isOnline || groupsQuery.data === undefined,
      hint: isOnline ? undefined : offlineHint,
      onPress: then({ kind: "new" }),
    },
  ];

  const row = step?.kind === "row" ? step.group : null;
  const rowOptions: SheetOption[] = row
    ? [
        { key: "rename", icon: "edit", label: t("personGroups.rename"), onPress: then({ kind: "rename", group: row }) },
        {
          key: "delete",
          icon: "trash",
          label: t("personGroups.delete"),
          destructive: true,
          onPress: then(() => confirmDelete(row)),
        },
      ]
    : [];

  const renaming = step?.kind === "rename" ? step.group : null;

  return (
    <>
      <OptionSheet
        visible={step?.kind === "list"}
        title={t("personGroups.manage")}
        options={listOptions}
        onClose={onClose}
        closeLabel={t("common.done")}
        testID="manage-person-groups"
      >
        <View style={{ gap: 8, paddingBottom: 8 }}>
          {!isOnline ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="offline" size={14} color={theme.muted} />
              <Text testID="manage-person-groups-offline" style={{ color: theme.muted, fontSize: 13, flex: 1 }}>
                {offlineHint}
              </Text>
            </View>
          ) : null}
          {groupsQuery.isError ? (
            <Text testID="manage-person-groups-error" style={{ color: theme.muted, fontSize: 13 }}>
              {t("personGroups.loadFailed")}
            </Text>
          ) : groupsQuery.data !== undefined && groups.length === 0 ? (
            <Text testID="manage-person-groups-none" style={{ color: theme.muted, fontSize: 13 }}>
              {t("personGroups.none")}
            </Text>
          ) : null}
          <Text style={{ color: theme.muted, fontSize: 12 }}>{t("personGroups.manageHint")}</Text>
        </View>
      </OptionSheet>
      <OptionSheet
        visible={row !== null}
        title={row?.name ?? ""}
        options={rowOptions}
        onClose={backToList}
        testID="person-group-row"
      />
      <TextPromptModal
        visible={step?.kind === "new"}
        title={t("personGroups.new")}
        placeholder={t("personGroups.name")}
        submitLabel={t("personGroups.create")}
        testID="person-group-new-prompt"
        onSubmit={(name) => {
          setStep(null);
          if (name && !refuseTaken(name)) create.mutate(name);
          backToList();
        }}
        onCancel={backToList}
      />
      <TextPromptModal
        visible={renaming !== null}
        title={t("personGroups.renameTitle", { name: renaming?.name ?? "" })}
        placeholder={t("personGroups.name")}
        initialValue={renaming?.name ?? ""}
        submitLabel={t("personGroups.rename")}
        testID="person-group-rename-prompt"
        onSubmit={(newName) => {
          setStep(null);
          if (renaming && newName && newName !== renaming.name && !refuseTaken(newName, renaming.id)) {
            rename.mutate({ id: renaming.id, name: renaming.name, newName });
          }
          backToList();
        }}
        onCancel={backToList}
      />
    </>
  );
}
