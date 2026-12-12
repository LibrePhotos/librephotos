import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { Toggle } from "@/components/Toggle";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  endpoints,
  useApiClient,
  type AlbumMemberCeiling,
  type UserAlbum,
} from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { UserPickerSheet } from "@/components/UserPickerSheet";
import { useDb } from "@/db/provider";
import { albumMembers, contributedCount, userDisplayName, type AlbumMemberRow, type MemberRole } from "@/lib/sharing";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";
import { useTheme } from "@/theme";
import { useInvalidateAlbumSharing } from "./albumShareQueries";

type CeilingField = keyof AlbumMemberCeiling;

const CEILING_FIELDS: { field: CeilingField; label: string }[] = [
  { field: "members_share_location", label: "albumShare.fieldLocation" },
  { field: "members_share_faces", label: "albumShare.fieldFaces" },
  { field: "members_share_camera_info", label: "albumShare.fieldCamera" },
  { field: "members_share_captions", label: "albumShare.fieldCaptions" },
  { field: "members_share_originals", label: "albumShare.fieldOriginals" },
  { field: "comments_enabled", label: "albumShare.allowComments" },
];

type RoleChange = { userId: number; name: string; role: MemberRole };

function roleLabel(role: MemberRole): "albumShare.canView" | "albumShare.canAdd" | "albumShare.noAccess" {
  if (role === "viewer") return "albumShare.canView";
  if (role === "contributor") return "albumShare.canAdd";
  return "albumShare.noAccess";
}

export function AlbumMembersSection({ album }: { album: UserAlbum }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const db = useDb();
  const selfId = useAuthStore((s) => s.userId);
  const pushToast = useToastStore((s) => s.push);
  const invalidate = useInvalidateAlbumSharing(album.id);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<AlbumMemberRow | null>(null);
  const members = albumMembers(album);

  const share = useMutation({
    mutationFn: (change: RoleChange) =>
      endpoints.setUserAlbumShared(
        client,
        album.id,
        change.userId,
        change.role !== "none",
        change.role === "none" ? undefined : change.role
      ),
    onSuccess: () => {
      invalidate();
      if (selfId != null) void runSync(db, { userId: selfId, reason: "manual" });
    },
    onError: () => pushToast({ level: "error", message: t("sharing.shareError") }),
  });

  const addPerson = useMutation({
    mutationFn: (userId: number) => endpoints.setUserAlbumShared(client, album.id, userId, true),
    onSuccess: () => {
      invalidate();
      if (selfId != null) void runSync(db, { userId: selfId, reason: "manual" });
    },
    onError: () => pushToast({ level: "error", message: t("sharing.shareError") }),
  });

  const ceiling = useMutation({
    mutationFn: (change: AlbumMemberCeiling) => endpoints.setAlbumMemberCeiling(client, album.id, change),
    onSuccess: invalidate,
    onError: () => pushToast({ level: "error", message: t("sharing.shareError") }),
  });

  const requestRole = (change: RoleChange) => {
    setEditing(null);
    const count = contributedCount(album, change.userId);
    if (count > 0 && change.role !== "contributor") {
      Alert.alert(
        t("albumShare.dropContributorTitle", { name: change.name }),
        t("albumShare.dropContributorMessage", { count, name: change.name }),
        [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("albumShare.dropContributorConfirm"), style: "destructive", onPress: () => share.mutate(change) },
        ]
      );
      return;
    }
    share.mutate(change);
  };

  const editOptions = (row: AlbumMemberRow): SheetOption[] => {
    const name = userDisplayName(row.user);
    const pick = (role: MemberRole) => () => requestRole({ userId: row.user.id, name, role });
    return [
      { key: "viewer", label: t("albumShare.canView"), selected: row.role === "viewer", onPress: pick("viewer") },
      { key: "contributor", label: t("albumShare.canAdd"), selected: row.role === "contributor", onPress: pick("contributor") },
      { key: "remove", icon: "trash", label: t("albumShare.removeMember"), destructive: true, onPress: pick("none") },
    ];
  };

  return (
    <View style={{ gap: 24 }}>
      <View style={{ backgroundColor: theme.card, borderRadius: 12, padding: 14, gap: 4 }}>
        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{t("albumShare.people")}</Text>
        <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6 }}>{t("albumShare.peopleDesc")}</Text>
        {members.length === 0 ? (
          <Text testID="album-members-empty" style={{ color: theme.muted, paddingVertical: 8 }}>
            {t("albumShare.noMembers")}
          </Text>
        ) : (
          members.map((row) => (
            <Pressable
              key={row.user.id}
              testID={`album-member-${row.user.id}`}
              accessibilityRole="button"
              onPress={() => setEditing(row)}
              style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomColor: theme.border, borderBottomWidth: 1 }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.text }}>{userDisplayName(row.user)}</Text>
                {row.role === "contributor" && row.photoCount > 0 ? (
                  <Text style={{ color: theme.muted, fontSize: 12 }}>
                    {t("albumShare.addedPhotos", { count: row.photoCount })}
                  </Text>
                ) : null}
              </View>
              <Text style={{ color: theme.muted, marginRight: 6 }}>{t(roleLabel(row.role))}</Text>
              <Icon name="expand" size={16} color={theme.muted} />
            </Pressable>
          ))
        )}
        <Pressable
          testID="album-add-member"
          accessibilityRole="button"
          onPress={() => setPicking(true)}
          style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12 }}
        >
          <Icon name="person" size={18} color={theme.brand} />
          <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("albumShare.addPeople")}</Text>
        </Pressable>
      </View>

      <View style={{ backgroundColor: theme.card, borderRadius: 12, padding: 14, gap: 4 }}>
        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{t("albumShare.membersSee")}</Text>
        <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6 }}>{t("albumShare.membersSeeDesc")}</Text>
        {CEILING_FIELDS.map(({ field, label }) => (
          <View key={field} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 6 }}>
            <Text style={{ color: theme.text, flex: 1 }}>{t(label)}</Text>
            <Toggle
              testID={`album-ceiling-${field}`}
              accessibilityLabel={t(label)}
              value={album[field] ?? true}
              onValueChange={(on) => ceiling.mutate({ [field]: on })}
            />
          </View>
        ))}
      </View>

      <OptionSheet
        visible={editing != null}
        title={editing ? userDisplayName(editing.user) : ""}
        options={editing ? editOptions(editing) : []}
        onClose={() => setEditing(null)}
        testID="album-member-sheet"
      />
      <UserPickerSheet
        visible={picking}
        title={t("albumShare.addPeople")}
        onPick={(user) => {
          setPicking(false);
          if (members.some((row) => row.user.id === user.id)) return;
          addPerson.mutate(user.id);
        }}
        onCancel={() => setPicking(false)}
      />
    </View>
  );
}
