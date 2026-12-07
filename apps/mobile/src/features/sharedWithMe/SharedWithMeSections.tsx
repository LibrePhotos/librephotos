import { useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { albumKeys, endpoints, mediaHeaders, useApiClient } from "@librephotos/api-client";
import { useAccessToken } from "@/hooks/use-access-token";
import { serverAddress } from "@/lib/apiClient";
import { isServerUrl, serverLinkUrl, stillThumbnailUrl, userDisplayName } from "@/lib/sharing";
import { useTheme } from "@/theme";

const CARD = 96;

export type SharedGroupRoute = { kind: "people" | "places" | "things"; id: string; title: string };

type Card = SharedGroupRoute & { cover: string | null; subtitle: string; round: boolean };

function coverSource(cover: string, headers: Record<string, string>) {
  return isServerUrl(serverAddress(), cover) ? { uri: cover, headers } : { uri: cover };
}

export function useSharedGroupsQuery(kind: "places" | "things", enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.sharedWithMeGroups(kind),
    queryFn: () => endpoints.fetchSharedGroupsWithMe(client, kind),
    enabled,
  });
}

export function useSharedPeopleQuery(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.sharedWithMeGroups("people"),
    queryFn: () => endpoints.fetchSharedPeopleWithMe(client),
    enabled,
  });
}

function GroupRow({ title, cards, testID }: { title: string; cards: Card[]; testID: string }) {
  const theme = useTheme();
  const router = useRouter();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  if (cards.length === 0) return null;
  return (
    <View testID={testID} style={{ paddingBottom: 8 }}>
      <Text style={{ paddingHorizontal: 16, paddingVertical: 6, color: theme.muted, fontWeight: "600", fontSize: 13 }}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}>
        {cards.map((card) => (
          <Pressable
            key={`${card.kind}-${card.id}`}
            testID={`shared-${card.kind}-${card.id}`}
            accessibilityRole="button"
            accessibilityLabel={card.title}
            onPress={() =>
              router.push({
                pathname: "/sharing/group",
                params: { kind: card.kind, id: card.id, title: card.title },
              })
            }
            style={{ width: CARD }}
          >
            <Image
              testID={`shared-${card.kind}-${card.id}-cover`}
              style={{ width: CARD, height: CARD, borderRadius: card.round ? CARD / 2 : 10, backgroundColor: theme.card }}
              source={card.cover ? coverSource(card.cover, headers) : undefined}
              contentFit="cover"
            />
            <Text numberOfLines={1} style={{ color: theme.text, fontSize: 12, marginTop: 4 }}>
              {card.title}
            </Text>
            <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 11 }}>
              {card.subtitle}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export function SharedWithMeSections({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation();
  const base = serverAddress();
  const people = useSharedPeopleQuery(enabled);
  const places = useSharedGroupsQuery("places", enabled);
  const things = useSharedGroupsQuery("things", enabled);

  const personCards: Card[] = (people.data ?? []).map((person) => ({
    kind: "people",
    id: String(person.id),
    title: person.name,
    subtitle: userDisplayName(person.owner),
    cover: person.face_url ? serverLinkUrl(base, person.face_url) : null,
    round: true,
  }));
  const groupCards = (kind: "places" | "things", groups: typeof places.data): Card[] =>
    (groups ?? []).map((group) => ({
      kind,
      id: group.title,
      title: group.title,
      subtitle: t("sharing.photoCount", { count: group.photo_count }),
      cover: group.cover_photos[0] ? stillThumbnailUrl(base, group.cover_photos[0].image_hash, group.cover_photos[0].video) : null,
      round: false,
    }));

  return (
    <View>
      <GroupRow testID="shared-people" title={t("sharing.people")} cards={personCards} />
      <GroupRow testID="shared-places" title={t("sharing.places")} cards={groupCards("places", places.data)} />
      <GroupRow testID="shared-things" title={t("sharing.things")} cards={groupCards("things", things.data)} />
    </View>
  );
}
