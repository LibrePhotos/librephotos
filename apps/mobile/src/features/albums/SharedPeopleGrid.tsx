import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { mediaHeaders, type SharedPerson, type SimpleUser } from "@librephotos/api-client";
import { faceImageUrl } from "@/features/faces/faceImage";
import { useAccessToken } from "@/hooks/use-access-token";
import { serverAddress } from "@/lib/apiClient";
import { useTheme } from "@/theme";

export function sharerName(owner: SimpleUser): string {
  return `${owner.first_name} ${owner.last_name}`.trim() || owner.username;
}

export function SharedPeopleGrid({
  people,
  size,
  header,
}: {
  people: readonly SharedPerson[];
  size: number;
  header: React.ReactElement | null;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const base = serverAddress();

  return (
    <FlashList
      testID="shared-people-list"
      data={people}
      numColumns={3}
      keyExtractor={(person) => String(person.id)}
      contentContainerStyle={{ padding: 12 }}
      ListHeaderComponent={
        <View>
          {header}
          <Text style={{ color: theme.muted, fontSize: 12, paddingHorizontal: 6, paddingBottom: 8 }}>{t("personShare.sharedHint")}</Text>
        </View>
      }
      renderItem={({ item }) => {
        const url = faceImageUrl(base, { face_url: item.face_url, image: null });
        const owner = t("sharing.sharedBy", { name: sharerName(item.owner) });
        return (
          <Pressable
            testID={`shared-person-${item.id}`}
            accessibilityLabel={`${item.name}, ${owner}`}
            onPress={() => router.push(`/albums/people/shared/${item.id}`)}
            style={{ width: size, alignItems: "center", margin: 6 }}
          >
            <Image
              style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.card }}
              source={url ? { uri: url, headers } : undefined}
              contentFit="cover"
              cachePolicy="disk"
            />
            <Text numberOfLines={1} style={{ color: theme.text, marginTop: 6, fontSize: 12 }}>
              {item.name}
            </Text>
            <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 11 }}>
              {owner}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}
