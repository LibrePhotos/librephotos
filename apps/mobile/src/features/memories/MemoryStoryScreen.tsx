import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { bigThumbnailUrl, Media, mediaHeaders, useUserSelfDetailsQuery, videoUrl } from "@librephotos/api-client";
import { StoryFrame } from "@/components/StoryFrame";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { goBackOr } from "@/lib/navigation";
import { useAuthStore } from "@/stores/auth";
import { memoryText } from "./memoryLabels";
import { storyPaused, storyProgress, type StoryKind } from "./storyPlayback";
import { StoryStill, StoryVideo } from "./StoryMedia";
import { storyItems, useMemoriesQuery, type StoryItem } from "./useServerMemories";
import { useStoryPlayback } from "./useStoryPlayback";

const DEFAULT_SECONDS = 5;

export function MemoryStory({
  items: opened,
  photoMs,
  onClose,
}: {
  items: readonly StoryItem[];
  photoMs: number;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const token = useAccessToken();
  const base = serverAddress();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const [items] = useState(opened);
  const kinds = useMemo<StoryKind[]>(
    () => items.map((item) => (item.photo.type === Media.VIDEO ? "video" : "photo")),
    [items]
  );
  const { state, dispatch } = useStoryPlayback(kinds, photoMs);
  const current = items[state.index];
  const finished = state.finished || current === undefined;

  useEffect(() => {
    if (finished) onClose();
  }, [finished, onClose]);

  const play = state.play;
  const onPosition = useCallback(
    (ms: number, duration: number) => dispatch({ type: "position", play, ms, duration }),
    [dispatch, play]
  );
  const onEnded = useCallback(() => dispatch({ type: "ended", play }), [dispatch, play]);
  const onFailed = useCallback(() => dispatch({ type: "failed", play }), [dispatch, play]);

  if (!current) return null;
  const { title, details } = memoryText(current.memory, (count) => t("memories.yearsAgo", { count }), i18n.language);
  const hash = current.photo.image_hash;

  return (
    <StoryFrame
      testID="memory-story"
      count={items.length}
      index={state.index}
      progress={storyProgress(state)}
      onPrevious={() => dispatch({ type: "previous" })}
      onNext={() => dispatch({ type: "next" })}
      onHold={(held) => dispatch({ type: "hold", held })}
      onClose={onClose}
      header={
        <View>
          <Text testID="memory-story-title" style={{ color: "#ffffff", fontSize: 18, fontWeight: "800" }}>
            {title}
          </Text>
          {details ? <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "600" }}>{details}</Text> : null}
        </View>
      }
    >
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        {state.still ? (
          <StoryStill key={`still-${state.play}`} testID={`memory-story-photo-${hash}`} uri={bigThumbnailUrl(base, hash)} headers={headers} />
        ) : (
          <StoryVideo
            key={`video-${state.play}`}
            testID={`memory-story-video-${hash}`}
            uri={videoUrl(base, hash)}
            headers={headers}
            paused={storyPaused(state)}
            onPosition={onPosition}
            onEnded={onEnded}
            onFailed={onFailed}
          />
        )}
      </View>
    </StoryFrame>
  );
}

export function MemoryStoryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const online = useOnlineStatus();
  const query = useMemoriesQuery(online);
  const userId = useAuthStore((s) => s.userId);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  const photoMs = (user.data?.slideshow_interval ?? DEFAULT_SECONDS) * 1000;
  const items = useMemo(() => (query.data ? storyItems(query.data.results, id ?? "all") : []), [query.data, id]);
  const close = useCallback(() => goBackOr(router, "/photos"), [router]);

  const intervalPending = online && userId !== null && user.isPending;
  if (items.length > 0 && !intervalPending) return <MemoryStory items={items} photoMs={photoMs} onClose={close} />;

  const waiting = online && (query.isPending || intervalPending);
  return (
    <View testID="memory-story-empty" style={{ flex: 1, backgroundColor: "#000000", alignItems: "center", justifyContent: "center", padding: 32 }}>
      {waiting ? (
        <ActivityIndicator color="#ffffff" />
      ) : (
        <Text style={{ color: "#ffffff", textAlign: "center" }}>{online ? t("memories.gone") : t("common.offlineHint")}</Text>
      )}
      <Pressable testID="memory-story-empty-close" accessibilityRole="button" onPress={close} hitSlop={8} style={{ marginTop: 24 }}>
        <Text style={{ color: "#ffffff", fontWeight: "700" }}>{t("common.close")}</Text>
      </Pressable>
    </View>
  );
}
