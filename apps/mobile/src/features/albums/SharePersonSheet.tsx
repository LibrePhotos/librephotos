import { useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useUserListQuery } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { useTheme } from "@/theme";
import { toggledId } from "./albumCollections";
import { sharingChoice, usePersonSharingQuery, useSetPersonSharing, type PersonSharingChoice } from "./personShare";

export function SharePersonSheet({ personId, name, onClose }: { personId: number; name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isOnline = useOnlineStatus();
  const selfId = useAuthStore((s) => s.userId);
  const sharingQuery = usePersonSharingQuery(personId, true);
  const users = useUserListQuery();
  const [draft, setDraft] = useState<PersonSharingChoice | null>(null);
  const latest = useRef<PersonSharingChoice | null>(null);
  const save = useSetPersonSharing(personId, () => {
    latest.current = null;
    setDraft(null);
  });
  const offlineHint = t("offline.needsConnection");

  const stored = sharingQuery.data ? sharingChoice(sharingQuery.data) : null;
  const shown = draft ?? stored;

  const change = (update: (current: PersonSharingChoice) => PersonSharingChoice) => {
    const current = latest.current ?? stored;
    if (!current) return;
    const next = update(current);
    latest.current = next;
    setDraft(next);
    save.mutate(next);
  };

  const others = (users.data ?? []).filter((user) => user.id !== selfId);
  const disabled = !isOnline || shown === null;
  const hint = isOnline ? undefined : offlineHint;

  const userOptions: SheetOption[] = others.map((user) => ({
    key: `user-${user.id}`,
    testID: `share-person-user-${user.id}`,
    icon: "person",
    label: `${user.first_name ?? ""} ${user.last_name ?? ""}`.trim() || user.username,
    selected: shown?.recipient_ids.includes(user.id) ?? false,
    disabled,
    hint,
    onPress: () => change((current) => ({ ...current, recipient_ids: toggledId(current.recipient_ids, user.id) })),
  }));

  const seeOptions: SheetOption[] = [
    {
      key: "location",
      testID: "share-person-location",
      icon: "location",
      label: t("personShare.location"),
      selected: shown?.share_location ?? false,
      disabled,
      hint: hint ?? t("personShare.whatTheySee"),
      onPress: () => change((current) => ({ ...current, share_location: !current.share_location })),
    },
    {
      key: "other-people",
      testID: "share-person-other-people",
      icon: "people",
      label: t("personShare.otherPeople"),
      selected: shown?.share_other_people ?? false,
      disabled,
      hint: hint ?? t("personShare.whatTheySee"),
      onPress: () => change((current) => ({ ...current, share_other_people: !current.share_other_people })),
    },
  ];

  return (
    <OptionSheet
      visible
      title={t("personShare.title", { name })}
      options={shown ? [...userOptions, ...seeOptions] : []}
      onClose={onClose}
      closeLabel={t("common.done")}
      testID="share-person"
    >
      <View style={{ gap: 8, paddingBottom: 8 }}>
        {!isOnline ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name="offline" size={14} color={theme.muted} />
            <Text testID="share-person-offline" style={{ color: theme.muted, fontSize: 13, flex: 1 }}>
              {offlineHint}
            </Text>
          </View>
        ) : null}
        <Text style={{ color: theme.muted, fontSize: 13 }}>{t("personShare.intro", { name })}</Text>
        {sharingQuery.isError ? (
          <Text testID="share-person-error" style={{ color: theme.muted, fontSize: 13 }}>
            {t("personShare.loadFailed")}
          </Text>
        ) : sharingQuery.isLoading ? (
          <ActivityIndicator testID="share-person-loading" color={theme.muted} />
        ) : users.data !== undefined && others.length === 0 ? (
          <Text testID="share-person-no-users" style={{ color: theme.muted, fontSize: 13 }}>
            {t("sharing.noUsers")}
          </Text>
        ) : null}
        <Text style={{ color: theme.muted, fontSize: 12 }}>{t("personShare.never")}</Text>
      </View>
    </OptionSheet>
  );
}
