import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { OnlinePhotoGrid } from "@/components/OnlinePhotoGrid";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { ScreenHeader } from "@/components/ScreenHeader";
import { TextPromptModal } from "@/components/TextPromptModal";
import { useGridSelection } from "@/features/selection/useGridSelection";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { goBackOr } from "@/lib/navigation";
import { flattenGroupedPhotos } from "@/lib/pigPhoto";
import { useTheme } from "@/theme";
import { useUserPlaceMutations, useUserPlacePhotos, useUserPlaces } from "./useUserPlaces";

type Step = "menu" | "rename" | null;

const SHEET_SWAP_MS = 300;

export function YourPlaceScreen({ id }: { id: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const selection = useGridSelection();
  const photos = useUserPlacePhotos(id);
  const places = useUserPlaces();
  const place = places.data?.find((candidate) => candidate.id === id);
  const { rename, remove } = useUserPlaceMutations();
  const [step, setStep] = useState<Step>(null);
  const items = useMemo(() => flattenGroupedPhotos(photos.data?.grouped_photos), [photos.data]);
  const name = place?.name ?? photos.data?.name ?? "";

  const swapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (swapTimer.current !== null) clearTimeout(swapTimer.current);
    },
    []
  );

  const swapTo = (next: Step | (() => void)) => {
    setStep(null);
    if (swapTimer.current !== null) clearTimeout(swapTimer.current);
    swapTimer.current = setTimeout(() => {
      swapTimer.current = null;
      if (typeof next === "function") next();
      else setStep(next);
    }, SHEET_SWAP_MS);
  };

  const confirmDelete = () =>
    Alert.alert(t("places.deleteTitle", { name }), t("places.deleteMessage", { count: place?.photo_count ?? 0 }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("places.delete"),
        style: "destructive",
        onPress: () => remove.mutate(id, { onSuccess: () => goBackOr(router, "/albums/places/all") }),
      },
    ]);

  const offline = isOnline ? {} : { disabled: true, hint: t("offline.needsConnection") };
  const menu: SheetOption[] = [
    { key: "rename", icon: "edit", label: t("places.rename"), onPress: () => swapTo("rename"), testID: "your-place-rename", ...offline },
    {
      key: "delete",
      icon: "trash",
      label: t("places.delete"),
      destructive: true,
      onPress: () => swapTo(confirmDelete),
      testID: "your-place-delete",
      ...offline,
    },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={name}
        fallback="/albums/places/all"
        testID="your-place-title"
        right={
          <View style={{ flexDirection: "row" }}>
            {place ? (
              <Pressable
                testID="your-place-map"
                accessibilityRole="button"
                accessibilityLabel={t("places.showOnMap")}
                onPress={() =>
                  router.push({
                    pathname: "/albums/places/map",
                    params: { lat: String(place.center_lat), lon: String(place.center_lon) },
                  })
                }
                hitSlop={8}
                style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="places" size={22} color={theme.text} />
              </Pressable>
            ) : null}
            <Pressable
              testID="your-place-menu"
              accessibilityRole="button"
              accessibilityLabel={t("places.menu")}
              onPress={() => setStep("menu")}
              hitSlop={8}
              style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="more" size={22} color={theme.text} />
            </Pressable>
          </View>
        }
      />
      {place ? (
        <Text testID="your-place-subtitle" style={{ color: theme.muted, paddingHorizontal: 16, paddingBottom: 8 }}>
          {t("places.subtitle", { count: place.photo_count, radius: place.radius_m })}
        </Text>
      ) : null}
      <View style={{ flex: 1 }}>
        <OnlinePhotoGrid
          testID="your-place-grid"
          items={items}
          isLoading={photos.isLoading}
          isError={photos.isError}
          offlineMessage={t("places.yourPlacesOffline")}
          emptyMessage={t("places.empty")}
          selection={selection}
        />
      </View>
      {selection.overlay}
      <OptionSheet visible={step === "menu"} title={name} options={menu} onClose={() => setStep(null)} testID="your-place-sheet" />
      <TextPromptModal
        visible={step === "rename"}
        title={t("places.rename")}
        initialValue={name}
        submitLabel={t("mutations.rename")}
        testID="your-place-rename-prompt"
        onSubmit={(value) => {
          setStep(null);
          const next = value.trim();
          if (next && next !== name) rename.mutate({ id, name: next });
        }}
        onCancel={() => setStep(null)}
      />
    </SafeAreaView>
  );
}
