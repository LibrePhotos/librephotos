import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { Toggle as BrandSwitch } from "@/components/Toggle";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { endpoints, useApiClient, userKeys } from "@librephotos/api-client";
import { NO_TIMELINE_FILTER, type TimelineFilter } from "@librephotos/local-db";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { useTheme, type ThemeColors } from "@/theme";
import { sameFilter, toServerDefault } from "./timelineFilter";
import { useDensityStore } from "./density";

const MEDIA: readonly TimelineFilter["media"][] = ["all", "photos", "videos"];
/** One label per entry of DENSITIES, in order. */
const DENSITY_LABELS = ["timelineFilter.density.large", "timelineFilter.density.days", "timelineFilter.density.months", "timelineFilter.density.years"] as const;

/**
 * The timeline filter, as a sheet from the bottom: what to show (all, photos,
 * videos), favorites only, and whether to hide screenshots and documents. It
 * applies at once and works offline; "Save as default" stores it on the user,
 * the same default the web timeline uses.
 */
export function TimelineFilterSheet({
  visible,
  filter,
  savedDefault,
  onChange,
  onClose,
}: {
  visible: boolean;
  filter: TimelineFilter;
  savedDefault: TimelineFilter;
  onChange: (filter: TimelineFilter) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.userId);
  const online = useOnlineStatus();
  const pushToast = useToastStore((s) => s.push);
  const [saving, setSaving] = useState(false);
  const isDefault = sameFilter(filter, savedDefault);
  const densityLevel = useDensityStore((s) => s.level);
  const setDensityLevel = useDensityStore((s) => s.setLevel);

  const saveDefault = async () => {
    if (userId == null) return;
    setSaving(true);
    try {
      const user = await endpoints.updateUserPartial(client, userId, {
        default_timeline_filter: toServerDefault(filter),
      });
      queryClient.setQueryData(userKeys.selfDetail(userId), user);
      pushToast({ level: "info", message: t("timelineFilter.saved") });
    } catch {
      pushToast({ level: "error", message: t("settings.saveError") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable testID="timeline-filter-backdrop" onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)" }} />
      <View
        testID="timeline-filter-sheet"
        style={{
          backgroundColor: theme.background,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          paddingHorizontal: 20,
          paddingTop: 10,
          paddingBottom: insets.bottom + 16,
          gap: 14,
        }}
      >
        <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: theme.border }} />
        <Text style={{ color: theme.text, fontSize: 18, fontWeight: "700" }}>{t("timelineFilter.title")}</Text>

        <Segmented
          testID="timeline-filter-media"
          options={MEDIA.map((media) => ({ key: media, label: t(`timelineFilter.media.${media}`) }))}
          selected={filter.media}
          onSelect={(media) => onChange({ ...filter, media })}
          theme={theme}
        />

        <Toggle
          testID="timeline-filter-favorites"
          label={t("timelineFilter.favorites")}
          value={filter.favorites}
          onChange={(favorites) => onChange({ ...filter, favorites })}
          theme={theme}
        />
        <Toggle
          testID="timeline-filter-screenshots"
          label={t("timelineFilter.hideScreenshots")}
          value={filter.hideScreenshots}
          onChange={(hideScreenshots) => onChange({ ...filter, hideScreenshots })}
          theme={theme}
        />
        <Toggle
          testID="timeline-filter-documents"
          label={t("timelineFilter.hideDocuments")}
          value={filter.hideDocuments}
          onChange={(hideDocuments) => onChange({ ...filter, hideDocuments })}
          theme={theme}
        />

        {/* The pinch gesture's levels, reachable without two fingers. */}
        <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600", marginTop: 2 }}>{t("timelineFilter.grid")}</Text>
        <Segmented
          testID="timeline-density"
          options={DENSITY_LABELS.map((label, level) => ({ key: String(level), label: t(label) }))}
          selected={String(densityLevel)}
          onSelect={(level) => setDensityLevel(Number(level))}
          theme={theme}
        />
        <Text style={{ color: theme.muted, fontSize: 12, marginTop: -6 }}>{t("timelineFilter.pinchHint")}</Text>

        <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
          <Pressable
            testID="timeline-filter-reset"
            onPress={() => onChange(NO_TIMELINE_FILTER)}
            style={{ flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: "center", backgroundColor: theme.card }}
          >
            <Text style={{ color: theme.text, fontWeight: "600" }}>{t("timelineFilter.reset")}</Text>
          </Pressable>
          <Pressable
            testID="timeline-filter-save-default"
            onPress={() => void saveDefault()}
            disabled={isDefault || saving || !online}
            style={{
              flex: 1,
              paddingVertical: 12,
              borderRadius: 12,
              alignItems: "center",
              backgroundColor: isDefault || !online ? theme.card : theme.brand,
            }}
          >
            <Text style={{ color: isDefault || !online ? theme.muted : "#fff", fontWeight: "600" }}>
              {isDefault ? t("timelineFilter.isDefault") : t("timelineFilter.saveDefault")}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function Toggle({
  label,
  value,
  onChange,
  theme,
  testID,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  theme: ThemeColors;
  testID: string;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Text style={{ color: theme.text, fontSize: 15 }}>{label}</Text>
      <BrandSwitch testID={testID} value={value} onValueChange={onChange} />
    </View>
  );
}

function Segmented<K extends string>({
  options,
  selected,
  onSelect,
  theme,
  testID,
}: {
  options: readonly { key: K; label: string }[];
  selected: K;
  onSelect: (key: K) => void;
  theme: ThemeColors;
  testID: string;
}) {
  return (
    <View style={{ flexDirection: "row", backgroundColor: theme.card, borderRadius: 12, padding: 4 }}>
      {options.map((option) => {
        const active = option.key === selected;
        return (
          <Pressable
            key={option.key}
            testID={`${testID}-${option.key}`}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(option.key)}
            style={{ flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: "center", backgroundColor: active ? theme.background : "transparent" }}
          >
            <Text style={{ color: active ? theme.text : theme.muted, fontWeight: active ? "700" : "500" }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
