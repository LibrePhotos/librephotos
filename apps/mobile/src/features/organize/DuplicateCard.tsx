import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  bigThumbnailUrl,
  duplicateKeys,
  endpoints,
  useApiClient,
  type DuplicateDetail,
  type DuplicatePhoto,
} from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { formatBytes, formatFullDate } from "@/lib/format";
import { useTheme, type ThemeColors } from "@/theme";
import { fileName, initialKeep } from "./duplicateChoice";
import type { ResolveRequest } from "./useDuplicateActions";

export type DuplicateCardProps = {
  groupId: string;
  width: number;
  serverAddress: string;
  headers: Record<string, string>;
  busy: boolean;
  onResolve: (request: ResolveRequest) => void;
  onDismiss: (groupId: string) => void;
  onRevert: (groupId: string) => void;
  onSkip: () => void;
  onOpenPhoto: (imageHash: string) => void;
};

export function DuplicateCard(props: DuplicateCardProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const query = useQuery({
    queryKey: duplicateKeys.detail(props.groupId),
    queryFn: () => endpoints.fetchDuplicate(client, props.groupId),
  });
  const group = query.data;
  const [picked, setKeep] = useState<string | null>(null);
  const keep = group ? (picked && group.photos.some((photo) => photo.id === picked) ? picked : initialKeep(group)) : null;
  const resolve = () => {
    if (group && keep) props.onResolve({ id: group.id, keepPhotoId: keep, shownPhotoIds: group.photos.map((photo) => photo.id) });
  };

  if (!group) {
    return (
      <View testID={`duplicate-card-${props.groupId}`} style={{ width: props.width, flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
        {query.isError ? (
          <Text style={{ color: theme.muted }}>{t("duplicates.loadFailed")}</Text>
        ) : (
          <ActivityIndicator color={theme.brand} />
        )}
      </View>
    );
  }

  const tileWidth = Math.floor((props.width - 32 - 12) / 2);
  const off = props.busy || keep === null;

  return (
    <View testID={`duplicate-card-${props.groupId}`} style={{ width: props.width, flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
        <GroupSummary group={group} theme={theme} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {group.photos.map((photo) => (
            <PhotoChoice
              key={photo.id}
              photo={photo}
              width={tileWidth}
              chosen={keep === photo.id}
              reviewed={group.review_status === "resolved"}
              serverAddress={props.serverAddress}
              headers={props.headers}
              onChoose={() => setKeep(photo.id)}
              onOpen={() => props.onOpenPhoto(photo.image_hash)}
              theme={theme}
            />
          ))}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8, borderTopWidth: 1, borderTopColor: theme.border }}>
        {group.review_status === "resolved" ? (
          <>
            <CardButton testID="duplicate-revert" label={t("duplicates.undo")} onPress={() => props.onRevert(group.id)} disabled={props.busy} primary theme={theme} />
            <CardButton testID="duplicate-resolve" label={t("duplicates.keepInstead")} onPress={resolve} disabled={off || group.photos.some((p) => p.id === keep && p.is_kept === true)} theme={theme} />
          </>
        ) : (
          <>
            <CardButton testID="duplicate-resolve" label={t("duplicates.keep")} onPress={resolve} disabled={off} primary theme={theme} />
            <View style={{ flexDirection: "row", gap: 8 }}>
              {group.review_status === "pending" ? (
                <CardButton testID="duplicate-dismiss" label={t("duplicates.notDuplicates")} onPress={() => props.onDismiss(group.id)} disabled={props.busy} theme={theme} />
              ) : null}
              <CardButton testID="duplicate-skip" label={t("duplicates.skip")} onPress={props.onSkip} disabled={props.busy} theme={theme} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

function GroupSummary({ group, theme }: { group: DuplicateDetail; theme: ThemeColors }) {
  const { t } = useTranslation();
  const facts = [
    t("duplicates.photoCount", { count: group.photo_count }),
    group.similarity_score ? t("duplicates.similar", { percent: Math.round(group.similarity_score * 100) }) : null,
    group.review_status === "pending" && group.potential_savings > 0
      ? t("duplicates.savings", { size: formatBytes(group.potential_savings) })
      : null,
  ].filter((fact) => fact !== null);
  return (
    <View style={{ gap: 4, paddingTop: 4 }}>
      <Text testID="duplicate-type" style={{ color: theme.text, fontWeight: "700", fontSize: 17 }}>
        {t(`duplicates.type.${group.duplicate_type}`)}
      </Text>
      <Text style={{ color: theme.muted, fontSize: 13 }}>{facts.join(" · ")}</Text>
    </View>
  );
}

function PhotoChoice({
  photo,
  width,
  chosen,
  reviewed,
  serverAddress,
  headers,
  onChoose,
  onOpen,
  theme,
}: {
  photo: DuplicatePhoto;
  width: number;
  chosen: boolean;
  reviewed: boolean;
  serverAddress: string;
  headers: Record<string, string>;
  onChoose: () => void;
  onOpen: () => void;
  theme: ThemeColors;
}) {
  const { t, i18n } = useTranslation();
  const name = fileName(photo.file_path);
  const lines = [
    photo.width && photo.height ? `${photo.width} × ${photo.height}` : null,
    formatBytes(photo.size),
    formatFullDate(photo.exif_timestamp, { locale: i18n.language }) || null,
    photo.camera,
  ].filter((line) => line !== null && line !== "");
  return (
    <Pressable
      testID={`duplicate-photo-${photo.id}`}
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      accessibilityLabel={t("duplicates.keepThis", { name: name ?? photo.image_hash })}
      onPress={onChoose}
      style={{
        width,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: chosen ? theme.brand : theme.border,
        backgroundColor: theme.card,
        overflow: "hidden",
      }}
    >
      <View>
        <Image
          source={{ uri: bigThumbnailUrl(serverAddress, photo.image_hash), headers }}
          style={{ width: width - 4, height: width - 4, backgroundColor: "#000" }}
          contentFit="contain"
          cachePolicy="disk"
        />
        {chosen ? (
          <View style={{ position: "absolute", top: 6, left: 6, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: theme.brand, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Icon name="check" size={12} color="#fff" />
            <Text style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}>
              {reviewed && photo.is_kept === true ? t("duplicates.kept") : t("duplicates.keepBadge")}
            </Text>
          </View>
        ) : null}
        <Pressable
          testID={`duplicate-open-${photo.id}`}
          accessibilityRole="button"
          accessibilityLabel={t("duplicates.open")}
          onPress={onOpen}
          hitSlop={8}
          style={{ position: "absolute", top: 6, right: 6, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 14, padding: 5 }}
        >
          <Icon name="expand" size={14} color="#fff" />
        </Pressable>
      </View>
      <View style={{ padding: 8, gap: 2 }}>
        {lines.map((line, index) => (
          <Text key={`${index}-${line}`} style={{ color: theme.text, fontSize: 12 }}>
            {line}
          </Text>
        ))}
        {photo.file_path ? (
          <Text selectable numberOfLines={3} style={{ color: theme.muted, fontSize: 11 }}>
            {photo.file_path}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function CardButton({
  label,
  onPress,
  disabled,
  primary = false,
  theme,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
  primary?: boolean;
  theme: ThemeColors;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={{
        flex: primary ? undefined : 1,
        alignItems: "center",
        paddingVertical: 12,
        borderRadius: 10,
        backgroundColor: primary ? theme.brand : theme.card,
        borderWidth: primary ? 0 : 1,
        borderColor: theme.border,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text style={{ color: primary ? "#fff" : theme.text, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}
