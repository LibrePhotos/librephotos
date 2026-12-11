import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter, type Href } from "expo-router";
import { useReactiveQuery } from "@/db/provider";
import { useAuthStore } from "@/stores/auth";
import { EMPTY_LIBRARY_STATS, libraryStats } from "@librephotos/local-db";
import { CARD_RADIUS } from "@/components/Card";
import { Skeleton } from "@/components/Skeleton";
import { libraryHref } from "@/features/photos/libraryViews";
import { useTheme } from "@/theme";

export function StatsCard() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const userId = useAuthStore((s) => s.userId);
  const { data: stats, loading } = useReactiveQuery(["library-stats", userId], (db) => libraryStats(db, userId), EMPTY_LIBRARY_STATS);

  const cells: { key: keyof typeof stats; label: string; href: Href }[] = [
    { key: "photos", label: t("stats.photos"), href: "/photos" },
    { key: "videos", label: t("stats.videos"), href: libraryHref("videos") },
    { key: "people", label: t("stats.people"), href: "/albums/people/all" },
    { key: "albums", label: t("stats.albums"), href: "/albums" },
    { key: "places", label: t("stats.places"), href: "/albums/places/map" },
    { key: "favorites", label: t("stats.favorites"), href: libraryHref("favorites") },
  ];

  return (
    <View testID="stats-card" style={{ backgroundColor: theme.card, borderRadius: CARD_RADIUS, padding: 16 }}>
      <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16, marginBottom: 8 }}>{t("stats.title")}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {cells.map((c) => (
          <Pressable
            key={c.key}
            testID={`stat-${c.key}`}
            accessibilityRole="button"
            accessibilityLabel={loading ? c.label : `${stats[c.key]} ${c.label}`}
            onPress={() => router.push(c.href)}
            android_ripple={{ color: theme.border }}
            style={{ width: "33%", paddingVertical: 8 }}
          >
            {loading ? (
              <Skeleton testID={`stat-${c.key}-loading`} width={36} height={22} radius={6} style={{ marginVertical: 4, backgroundColor: theme.border }} />
            ) : (
              <Text style={{ color: theme.text, fontSize: 22, fontWeight: "700" }}>{stats[c.key]}</Text>
            )}
            <Text style={{ color: theme.muted, fontSize: 12 }}>{c.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
