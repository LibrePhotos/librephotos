import { useMemo } from "react";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { OnlinePhotoGrid } from "@/components/OnlinePhotoGrid";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { pigPhotoToItem } from "@/lib/pigPhoto";
import { useTheme } from "@/theme";
import { sharerName } from "./SharedPeopleGrid";
import { useSharedPeopleWithMeQuery, useSharedPersonPhotosQuery } from "./personShare";

export function SharedPersonScreen({ id }: { id: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isOnline = useOnlineStatus();
  const people = useSharedPeopleWithMeQuery(isOnline);
  const photos = useSharedPersonPhotosQuery(id);
  const person = people.data?.find((entry) => entry.id === id);
  const items = useMemo(() => (photos.data ?? []).map(pigPhotoToItem), [photos.data]);
  const title = person
    ? t("personShare.sharedPersonTitle", { name: person.name, owner: sharerName(person.owner) })
    : t("person.fallbackTitle");

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={title} fallback="/albums/people/all" testID="shared-person-title" />
      <View style={{ flex: 1 }}>
        <OnlinePhotoGrid
          testID="shared-person-grid"
          items={items}
          isLoading={photos.isLoading}
          isError={photos.isError}
          offlineMessage={t("person.offline")}
          emptyMessage={t("person.empty")}
        />
      </View>
    </SafeAreaView>
  );
}
