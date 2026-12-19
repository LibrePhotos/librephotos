import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { endpoints, mediaHeaders, statsKeys, useApiClient, useUserSelfDetailsQuery, type Rewind } from "@librephotos/api-client";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StoryFrame } from "@/components/StoryFrame";
import { Icon } from "@/components/Icon";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { goBackOr } from "@/lib/navigation";
import { useAuthStore } from "@/stores/auth";
import { rewindSeasonYear, rewindStillUnseen, rewindWorthShowing } from "./rewindSeason";
import { RewindSlide, SLIDE_COLORS } from "./RewindSlides";
import { rewindSlides } from "./slidePlan";
import { yearlySaving } from "./cloudPrices";
import { markRewindOpen } from "./rewindOpen";
import { useMarkRewindSeen } from "./useMarkRewindSeen";

const LOOK_BACK_YEARS = 15;
const LOOK_BACK_BATCH = 5;

export function useRewindQuery(year: number | null) {
  const client = useApiClient();
  return useQuery({
    queryKey: statsKeys.rewind(year ?? 0),
    queryFn: () => {
      if (year === null) throw new Error("No Rewind year to load");
      return endpoints.fetchRewind(client, year);
    },
    enabled: year !== null,
  });
}

function useLatestRewindQuery(startYear: number, enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: [...statsKeys.rewind(startYear), "latest"],
    queryFn: async () => {
      let first: Rewind | null = null;
      for (let offset = 0; offset < LOOK_BACK_YEARS; offset += LOOK_BACK_BATCH) {
        const years = Array.from({ length: LOOK_BACK_BATCH }, (_, i) => startYear - offset - i);
        const batch = await Promise.all(years.map((year) => endpoints.fetchRewind(client, year)));
        first ??= batch[0] ?? null;
        const found = batch.find((rewind) => rewindWorthShowing(rewind));
        if (found) return found;
      }
      return first;
    },
    enabled,
  });
}

function useLibraryBytes(): number {
  const client = useApiClient();
  const stats = useQuery({ queryKey: statsKeys.counts(), queryFn: () => endpoints.fetchCountStats(client) });
  return stats.data?.library_bytes ?? 0;
}

function RewindStory({ rewind, onClose }: { rewind: Rewind; onClose: () => void }) {
  const token = useAccessToken();
  const saving = yearlySaving(useLibraryBytes());
  const media = useMemo(() => ({ base: serverAddress(), headers: mediaHeaders(token) }), [token]);
  const slides = useMemo(() => rewindSlides(rewind), [rewind]);
  const [index, setIndex] = useState(0);
  const last = slides.length - 1;
  const slide = slides[Math.min(index, last)] ?? "end";
  const colors = SLIDE_COLORS[slide];

  return (
    <StoryFrame
      testID="rewind"
      count={slides.length}
      index={index}
      progress={1}
      background={colors.background}
      foreground={colors.text}
      onPrevious={() => setIndex((current) => Math.max(0, current - 1))}
      onNext={() => (index >= last ? onClose() : setIndex(index + 1))}
      onClose={onClose}
    >
      <RewindSlide slide={slide} rewind={rewind} media={media} saving={saving} />
    </StoryFrame>
  );
}

function parseYear(value: string | undefined): number | null {
  const year = Number(value);
  return Number.isInteger(year) && year > 1900 ? year : null;
}

export function rewindToMarkSeen(year: number | null, today: Date): year is number {
  return year !== null && year === rewindSeasonYear(today);
}

export function rewindYearOpenedOn(today: Date): number {
  return today.getMonth() === 0 ? today.getFullYear() - 1 : today.getFullYear();
}

export function RewindScreen({ today = new Date() }: { today?: Date }) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ year?: string }>();
  const asked = parseYear(params.year);
  const seasonYear = rewindSeasonYear(today);
  const browsing = asked === null && seasonYear === null;
  const year = asked ?? seasonYear ?? rewindYearOpenedOn(today);
  const inSeason = rewindToMarkSeen(year, today);
  const online = useOnlineStatus();
  const exact = useRewindQuery(browsing ? null : year);
  const latest = useLatestRewindQuery(year, browsing);
  const query = browsing ? latest : exact;
  const userId = useAuthStore((s) => s.userId);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  const markSeen = useMarkRewindSeen();
  const close = useCallback(() => goBackOr(router, "/photos"), [router]);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    markRewindOpen(true);
    return () => markRewindOpen(false);
  }, []);

  const data = query.data ?? undefined;
  const worth = rewindWorthShowing(data);

  const unseen = inSeason && data !== undefined && rewindStillUnseen(user.data, year);
  const seenUserId = user.data?.id;
  const { mutate } = markSeen;
  useEffect(() => {
    if (unseen && seenUserId !== undefined) mutate({ userId: seenUserId, year });
  }, [unseen, seenUserId, year, mutate]);

  if (data && (worth || !browsing)) return <RewindStory rewind={data} onClose={close} />;

  const waiting = online && query.isPending;
  const title = !online ? t("common.offlineHint") : query.isError ? t("common.error") : t("rewind.notEnough", { year });
  return (
    <View testID="rewind-empty" style={{ flex: 1, backgroundColor: "#0b4f8a", alignItems: "center", justifyContent: "center", padding: 32 }}>
      <StatusBar style="light" />
      {waiting ? (
        <>
          <Pressable
            testID="rewind-loading-close"
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
            onPress={close}
            hitSlop={12}
            style={{ position: "absolute", top: insets.top + 16, right: 16, padding: 8 }}
          >
            <Icon name="close" size={28} color="#ffffff" />
          </Pressable>
          <ActivityIndicator testID="rewind-loading" size="large" color="#ffffff" />
          <Text style={{ color: "#ffffff", fontSize: 18, fontWeight: "600", marginTop: 16 }}>{t("rewind.menuHint")}</Text>
        </>
      ) : (
        <>
          <Icon name={query.isError || !online ? "alert" : "sparkle"} size={64} color="#ffffff" />
          <Text style={{ color: "#ffffff", textAlign: "center", fontSize: 20, fontWeight: "600", marginTop: 16 }}>{title}</Text>
          <View style={{ flexDirection: "row", gap: 12, marginTop: 28 }}>
            {query.isError && online ? (
              <Pressable
                testID="rewind-retry"
                accessibilityRole="button"
                onPress={() => void query.refetch()}
                style={{ paddingHorizontal: 22, paddingVertical: 12, borderRadius: 24, backgroundColor: "#ffffff" }}
              >
                <Text style={{ color: "#0b4f8a", fontWeight: "700" }}>{t("common.retry")}</Text>
              </Pressable>
            ) : null}
            <Pressable
              testID="rewind-empty-close"
              accessibilityRole="button"
              onPress={close}
              style={{ paddingHorizontal: 22, paddingVertical: 12, borderRadius: 24, borderWidth: 1, borderColor: "rgba(255,255,255,0.6)" }}
            >
              <Text style={{ color: "#ffffff", fontWeight: "700" }}>{t("common.close")}</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}
