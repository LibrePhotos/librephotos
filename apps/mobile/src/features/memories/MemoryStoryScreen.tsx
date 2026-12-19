import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { bigThumbnailUrl, Media, mediaHeaders, useUserSelfDetailsQuery, videoUrl } from "@librephotos/api-client";
import { StoryFrame } from "@/components/StoryFrame";
import { Icon, type IconName } from "@/components/Icon";
import { photoRoute } from "@/features/viewer/route";
import { shareMedia } from "@/features/viewer/shareMedia";
import { useToastStore } from "@/stores/toasts";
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
  const router = useRouter();
  const pushToast = useToastStore((s) => s.push);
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
  const photo = current.photo;
  const share = async () => {
    dispatch({ type: "hold", held: true });
    const result = await shareMedia({ target: { kind: "remote", imageHash: hash, filename: null }, serverAddress: base, accessToken: token });
    dispatch({ type: "hold", held: false });
    if (result !== "shared") pushToast({ level: "error", message: t(result === "unavailable" ? "viewer.shareUnavailable" : "viewer.shareFailed") });
  };
  const open = () => {
    dispatch({ type: "hold", held: true });
    router.push(photoRoute({ key: hash, photoId: photo.id, imageHash: hash, type: photo.type === Media.VIDEO ? "video" : null }));
  };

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
      scrim
      footer={
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 12 }}>
          <StoryAction testID="memory-story-share" icon="share" label={t("viewer.share")} onPress={() => void share()} />
          <StoryAction testID="memory-story-open" icon="photo" label={t("memories.openPhoto")} onPress={open} />
        </View>
      }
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
          <StoryStill
            key={`still-${state.play}`}
            testID={`memory-story-photo-${hash}`}
            uri={bigThumbnailUrl(base, hash)}
            headers={headers}
            fill={photo.aspectRatio > 0 && photo.aspectRatio < 0.8}
          />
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

function StoryAction({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={6}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, height: 40, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.45)" }}
    >
      <Icon name={icon} size={18} color="#ffffff" />
      <Text style={{ color: "#ffffff", fontWeight: "600", fontSize: 14 }}>{label}</Text>
    </Pressable>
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
