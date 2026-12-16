import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { UserPlace } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/theme";
import type { LatLon } from "./mapGeometry";
import { RADIUS_STEPS, saveErrorMessage, useUserPlaceMutations, useUserPlacePreview } from "./useUserPlaces";

export type PlaceDraft = { center: LatLon; radiusM: number };

export function nextRadius(current: number, direction: 1 | -1): number {
  if (direction > 0) return RADIUS_STEPS.find((step) => step > current) ?? current;
  return [...RADIUS_STEPS].reverse().find((step) => step < current) ?? current;
}

export function nameTaken(name: string, places: readonly UserPlace[]): boolean {
  const wanted = name.trim().toLocaleLowerCase();
  return places.some((place) => place.name.trim().toLocaleLowerCase() === wanted);
}

export function NewPlacePanel({
  draft,
  places,
  isOnline,
  onRadiusChange,
  onClose,
}: {
  draft: PlaceDraft;
  places: readonly UserPlace[];
  isOnline: boolean;
  onRadiusChange: (radiusM: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { create } = useUserPlaceMutations();
  const preview = useUserPlacePreview({ lat: draft.center.lat, lon: draft.center.lon, radiusM: draft.radiusM });
  const trimmed = name.trim();
  const taken = trimmed !== "" && nameTaken(trimmed, places);
  const canSave = isOnline && trimmed !== "" && !taken && !create.isPending;

  const save = () => {
    if (!canSave) return;
    setError(null);
    create.mutate(
      {
        name: trimmed,
        icon: "pin",
        center_lat: draft.center.lat,
        center_lon: draft.center.lon,
        radius_m: draft.radiusM,
        use_in_titles: true,
      },
      {
        onSuccess: onClose,
        onError: (failure) => setError(saveErrorMessage(failure, t("places.createFailed"))),
      }
    );
  };

  const stepButton = (direction: 1 | -1) => (
    <Pressable
      testID={`new-place-radius-${direction > 0 ? "up" : "down"}`}
      accessibilityRole="button"
      accessibilityLabel={direction > 0 ? t("places.radiusBigger") : t("places.radiusSmaller")}
      onPress={() => onRadiusChange(nextRadius(draft.radiusM, direction))}
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: theme.border,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={direction > 0 ? "zoomIn" : "zoomOut"} size={20} color={theme.text} />
    </Pressable>
  );

  return (
    <View
      testID="new-place-panel"
      style={{
        position: "absolute",
        left: 12,
        right: 12,
        bottom: 12,
        padding: 14,
        borderRadius: 14,
        backgroundColor: theme.background,
        borderWidth: 1,
        borderColor: theme.border,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ flex: 1, color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("places.newTitle")}</Text>
        <Pressable
          testID="new-place-cancel"
          accessibilityRole="button"
          accessibilityLabel={t("common.cancel")}
          onPress={onClose}
          hitSlop={8}
        >
          <Icon name="close" size={20} color={theme.muted} />
        </Pressable>
      </View>
      <TextInput
        testID="new-place-name"
        value={name}
        onChangeText={setName}
        placeholder={t("places.namePlaceholder")}
        placeholderTextColor={theme.muted}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
        style={{
          borderWidth: 1,
          borderColor: theme.border,
          borderRadius: 10,
          paddingHorizontal: 12,
          paddingVertical: 8,
          color: theme.text,
        }}
      />
      {taken ? (
        <Text testID="new-place-taken" style={{ color: "#d9480f", fontSize: 12 }}>
          {t("places.nameTaken", { name: trimmed })}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Text style={{ color: theme.text, fontWeight: "600" }}>{t("places.radius")}</Text>
        {stepButton(-1)}
        <Text testID="new-place-radius" style={{ color: theme.text, minWidth: 64, textAlign: "center" }}>
          {t("places.metres", { count: draft.radiusM })}
        </Text>
        {stepButton(1)}
      </View>
      <Text testID="new-place-preview" style={{ color: theme.muted, fontSize: 12 }}>
        {!isOnline
          ? t("offline.needsConnection")
          : preview.data
            ? t("places.previewCount", { count: preview.data.photo_count })
            : t("places.hint")}
      </Text>
      {error ? (
        <Text testID="new-place-error" style={{ color: "#d9480f", fontSize: 12 }}>
          {error}
        </Text>
      ) : null}
      <Pressable
        testID="new-place-save"
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSave }}
        disabled={!canSave}
        onPress={save}
        style={{
          backgroundColor: theme.brand,
          opacity: canSave ? 1 : 0.5,
          borderRadius: 10,
          paddingVertical: 10,
          alignItems: "center",
        }}
      >
        {create.isPending ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={{ color: "#fff", fontWeight: "700" }}>{t("places.save")}</Text>
        )}
      </Pressable>
    </View>
  );
}
