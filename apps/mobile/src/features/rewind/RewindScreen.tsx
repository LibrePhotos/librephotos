import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { endpoints, mediaHeaders, statsKeys, useApiClient, useUserSelfDetailsQuery, type Rewind } from "@librephotos/api-client";
import { StoryFrame } from "@/components/StoryFrame";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { goBackOr } from "@/lib/navigation";
import { useAuthStore } from "@/stores/auth";
import { rewindSeasonYear, rewindStillUnseen } from "./rewindSeason";
import { RewindSlide, SLIDE_COLORS } from "./RewindSlides";
import { rewindSlides } from "./slidePlan";
import { yearlySaving } from "./cloudPrices";
import { markRewindOpen } from "./rewindOpen";
import { useMarkRewindSeen } from "./useMarkRewindSeen";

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

export function RewindScreen({ today = new Date() }: { today?: Date }) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ year?: string }>();
  const year = parseYear(params.year) ?? rewindSeasonYear(today);
  const inSeason = rewindToMarkSeen(year, today);
  const online = useOnlineStatus();
  const query = useRewindQuery(year);
  const userId = useAuthStore((s) => s.userId);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  const markSeen = useMarkRewindSeen();
  const close = useCallback(() => goBackOr(router, "/photos"), [router]);

  useEffect(() => {
    markRewindOpen(true);
    return () => markRewindOpen(false);
  }, []);

  const unseen = inSeason && query.data !== undefined && rewindStillUnseen(user.data, year);
  const seenUserId = user.data?.id;
  const { mutate } = markSeen;
  useEffect(() => {
    if (unseen && seenUserId !== undefined && year !== null) mutate({ userId: seenUserId, year });
  }, [unseen, seenUserId, year, mutate]);

  if (query.data) return <RewindStory rewind={query.data} onClose={close} />;

  const waiting = online && year !== null && query.isPending;
  const message = !online ? t("common.offlineHint") : t("common.error");
  return (
    <View testID="rewind-empty" style={{ flex: 1, backgroundColor: "#0b4f8a", alignItems: "center", justifyContent: "center", padding: 32 }}>
      {waiting ? <ActivityIndicator color="#ffffff" /> : <Text style={{ color: "#ffffff", textAlign: "center" }}>{message}</Text>}
      <Pressable testID="rewind-empty-close" accessibilityRole="button" onPress={close} hitSlop={8} style={{ marginTop: 24 }}>
        <Text style={{ color: "#ffffff", fontWeight: "700" }}>{t("common.close")}</Text>
      </Pressable>
    </View>
  );
}
