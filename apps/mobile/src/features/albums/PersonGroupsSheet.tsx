import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { useSheetSwap } from "@/components/sheetSwap";
import { TextPromptModal } from "@/components/TextPromptModal";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { toggledId } from "./albumCollections";
import { groupNameTaken, usePersonGroupMutations, usePersonGroupsQuery, useSetPersonGroups } from "./personGroups";

export function PersonGroupsSheet({
  personId,
  name,
  groupIds,
  onClose,
}: {
  personId: number;
  name: string;
  groupIds: readonly number[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isOnline = useOnlineStatus();
  const pushToast = useToastStore((s) => s.push);
  const groupsQuery = usePersonGroupsQuery();
  const { create } = usePersonGroupMutations();
  const [checked, setChecked] = useState<number[]>(() => [...groupIds]);
  const latest = useRef<number[]>([...groupIds]);
  const saved = useRef<number[]>([...groupIds]);
  const [step, setStep] = useState<"list" | "new" | null>("list");
  const swap = useSheetSwap();
  const groups = groupsQuery.data ?? [];
  const offlineHint = t("offline.needsConnection");

  const save = useSetPersonGroups(
    personId,
    (ids) => {
      saved.current = ids;
    },
    () => {
      latest.current = [...saved.current];
      setChecked(latest.current);
    }
  );

  const change = (next: number[]) => {
    latest.current = next;
    setChecked(next);
    save.mutate(next);
  };

  const swapTo = (next: "list" | "new") => {
    setStep(null);
    swap(() => setStep(next));
  };

  const createAndAdd = async (groupName: string) => {
    if (groupNameTaken(groups, groupName)) {
      pushToast({ level: "error", message: t("personGroups.alreadyExists", { name: groupName }) });
      return;
    }
    const created = await create.mutateAsync(groupName).catch(() => null);
    if (created && !latest.current.includes(created.id)) change([...latest.current, created.id]);
  };

  const options: SheetOption[] = [
    ...groups.map(
      (group): SheetOption => ({
        key: `group-${group.id}`,
        icon: "people",
        label: group.name,
        selected: checked.includes(group.id),
        disabled: !isOnline,
        hint: isOnline ? undefined : offlineHint,
        onPress: () => change(toggledId(latest.current, group.id)),
      })
    ),
    {
      key: "new",
      icon: "add",
      label: t("personGroups.new"),
      disabled: !isOnline || groupsQuery.data === undefined || create.isPending,
      hint: isOnline ? undefined : offlineHint,
      onPress: () => swapTo("new"),
    },
  ];

  return (
    <>
      <OptionSheet
        visible={step === "list"}
        title={t("personGroups.dialogTitle", { name })}
        options={options}
        onClose={onClose}
        closeLabel={t("common.done")}
        testID="person-groups"
      >
        <View style={{ gap: 8, paddingBottom: 8 }}>
          {!isOnline ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="offline" size={14} color={theme.muted} />
              <Text testID="person-groups-offline" style={{ color: theme.muted, fontSize: 13, flex: 1 }}>
                {offlineHint}
              </Text>
            </View>
          ) : null}
          {groupsQuery.isError ? (
            <Text testID="person-groups-error" style={{ color: theme.muted, fontSize: 13 }}>
              {t("personGroups.loadFailed")}
            </Text>
          ) : groupsQuery.data !== undefined && groups.length === 0 ? (
            <Text testID="person-groups-none" style={{ color: theme.muted, fontSize: 13 }}>
              {t("personGroups.none")}
            </Text>
          ) : null}
          <Text style={{ color: theme.muted, fontSize: 12 }}>{t("personGroups.savedAsYouTick")}</Text>
        </View>
      </OptionSheet>
      <TextPromptModal
        visible={step === "new"}
        title={t("personGroups.new")}
        placeholder={t("personGroups.name")}
        submitLabel={t("personGroups.create")}
        testID="person-groups-new-prompt"
        onSubmit={(groupName) => {
          if (groupName) void createAndAdd(groupName);
          swapTo("list");
        }}
        onCancel={() => swapTo("list")}
      />
    </>
  );
}
