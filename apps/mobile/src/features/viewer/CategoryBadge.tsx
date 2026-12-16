import { useState } from "react";
import { Pressable, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { endpoints, photoKeys, useApiClient, type Photo, type PhotoCategory } from "@librephotos/api-client";
import { Icon, type IconName } from "@/components/Icon";
import { OptionSheet } from "@/components/OptionSheet";
import { useDb } from "@/db/provider";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";
import { useTheme } from "@/theme";

const CATEGORIES: readonly { category: PhotoCategory; icon: IconName }[] = [
  { category: "photo", icon: "photo" },
  { category: "screenshot", icon: "screenshot" },
  { category: "document", icon: "document" },
];

export function photoCategory(photo: { is_screenshot?: boolean; is_document?: boolean }): PhotoCategory {
  if (photo.is_screenshot) return "screenshot";
  if (photo.is_document) return "document";
  return "photo";
}

export function CategoryBadge({ detail }: { detail: Photo | null }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const db = useDb();
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const userId = useAuthStore((s) => s.userId);
  const pushToast = useToastStore((s) => s.push);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<{ imageHash: string; category: PhotoCategory } | null>(null);

  if (!detail || userId === null || detail.owner.id !== userId) return null;
  const flaggedVideo = detail.video && (detail.is_screenshot || detail.is_document);
  if (detail.video && !flaggedVideo) return null;

  const imageHash = detail.image_hash;
  const current = picked?.imageHash === imageHash ? picked.category : photoCategory(detail);
  const choices = detail.video ? CATEGORIES.filter((c) => c.category === "photo") : CATEGORIES;

  const choose = async (category: PhotoCategory) => {
    setOpen(false);
    if (category === current) return;
    setPicked({ imageHash, category });
    try {
      await endpoints.setPhotosCategory(client, [imageHash], category);
      void queryClient.invalidateQueries({ queryKey: photoKeys.detail(imageHash) });
      void runSync(db, { userId, reason: "manual" });
    } catch {
      setPicked(null);
      pushToast({ level: "error", message: t("selection.editFailed") });
    }
  };

  const icon = CATEGORIES.find((c) => c.category === current)?.icon ?? "photo";

  return (
    <>
      <Pressable
        testID="viewer-category"
        accessibilityRole="button"
        accessibilityLabel={t("viewer.category.change")}
        accessibilityState={{ disabled: !isOnline }}
        disabled={!isOnline}
        onPress={() => setOpen(true)}
        hitSlop={6}
        style={{
          alignSelf: "flex-start",
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          borderWidth: 1,
          borderColor: theme.border,
          borderRadius: 999,
          paddingHorizontal: 10,
          paddingVertical: 4,
          opacity: isOnline ? 1 : 0.6,
        }}
      >
        <Icon name={icon} size={14} color={theme.muted} />
        <Text style={{ color: theme.muted, fontSize: 13 }}>{t("viewer.category.type")}</Text>
        <Text testID="viewer-category-label" style={{ color: theme.text, fontSize: 13 }}>
          {t(`viewer.category.${current}`)}
        </Text>
        {isOnline ? <Icon name="expand" size={12} color={theme.muted} /> : null}
      </Pressable>
      <OptionSheet
        visible={open}
        title={t("viewer.category.title")}
        onClose={() => setOpen(false)}
        testID="viewer-category-sheet"
        options={choices.map(({ category, icon: choiceIcon }) => ({
          key: category,
          testID: `viewer-category-${category}`,
          icon: choiceIcon,
          label: t(`viewer.category.${category}`),
          selected: category === current,
          onPress: () => void choose(category),
        }))}
      />
    </>
  );
}
