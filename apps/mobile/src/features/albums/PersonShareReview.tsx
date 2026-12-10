import { useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { imageHashOf, mediaHeaders, squareThumbnailUrl } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { useTheme } from "@/theme";
import { usePersonSharingPendingQuery, usePersonSharingQuery, useReviewPersonSharing, waitingForReview } from "./personShare";

export function PersonShareReviewBanner({ personId, name }: { personId: number; name: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isOnline = useOnlineStatus();
  const sharing = usePersonSharingQuery(personId, isOnline);
  const [reviewing, setReviewing] = useState(false);
  const waiting = waitingForReview(sharing.data);
  if (waiting === 0) return null;
  return (
    <>
      <View
        testID="person-share-review-banner"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          marginHorizontal: 16,
          marginBottom: 12,
          padding: 12,
          borderRadius: 12,
          backgroundColor: theme.card,
          borderWidth: 1,
          borderColor: theme.border,
        }}
      >
        <Icon name="sharing" size={20} color={theme.brand} />
        <Text style={{ color: theme.text, flex: 1, fontSize: 13 }}>{t("personShare.pendingBanner", { count: waiting, name })}</Text>
        <Pressable
          testID="person-share-review-open"
          accessibilityRole="button"
          disabled={!isOnline}
          onPress={() => setReviewing(true)}
          hitSlop={8}
        >
          <Text style={{ color: isOnline ? theme.brand : theme.muted, fontWeight: "600" }}>{t("personShare.review")}</Text>
        </Pressable>
      </View>
      {reviewing ? <PersonShareReviewSheet personId={personId} name={name} onClose={() => setReviewing(false)} /> : null}
    </>
  );
}

function PersonShareReviewSheet({ personId, name, onClose }: { personId: number; name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const base = serverAddress();
  const { width } = useWindowDimensions();
  const size = Math.floor((width - 32 - 16) / 3);
  const page = usePersonSharingPendingQuery(personId, true);
  const review = useReviewPersonSharing(personId);
  const [keptBack, setKeptBack] = useState<ReadonlySet<string>>(new Set());
  const photos = page.data?.results ?? [];
  const shared = photos.filter((photo) => !keptBack.has(photo.id));

  const toggle = (id: string) =>
    setKeptBack((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = () =>
    review.mutate(
      { approve: shared.map((photo) => photo.id), decline: [...keptBack] },
      { onSuccess: onClose }
    );

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }}>
        <Pressable
          testID="person-share-review"
          onPress={() => {}}
          style={{ backgroundColor: theme.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: 28, maxHeight: "85%", gap: 8 }}
        >
          <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("personShare.reviewTitle", { name })}</Text>
          <Text style={{ color: theme.muted, fontSize: 13 }}>{t("personShare.reviewIntro", { name })}</Text>
          {page.isLoading ? <ActivityIndicator color={theme.muted} /> : null}
          {page.isError ? (
            <Text testID="person-share-review-error" style={{ color: theme.muted, fontSize: 13 }}>
              {t("personShare.loadFailed")}
            </Text>
          ) : null}
          <ScrollView contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {photos.map((photo) => {
              const ticked = !keptBack.has(photo.id);
              return (
                <Pressable
                  key={photo.id}
                  testID={`person-share-review-photo-${photo.id}`}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: ticked }}
                  accessibilityLabel={photo.date ?? t("personShare.photoNoDate")}
                  onPress={() => toggle(photo.id)}
                  style={{ width: size, height: size, borderRadius: 8, overflow: "hidden", opacity: ticked ? 1 : 0.45 }}
                >
                  <Image
                    style={{ width: size, height: size, backgroundColor: theme.background }}
                    source={{ uri: squareThumbnailUrl(base, imageHashOf(photo)), headers }}
                    contentFit="cover"
                    cachePolicy="disk"
                  />
                  <View
                    style={{
                      position: "absolute",
                      top: 6,
                      right: 6,
                      width: 24,
                      height: 24,
                      borderRadius: 12,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: ticked ? theme.brand : theme.card,
                      borderWidth: 1,
                      borderColor: ticked ? theme.brand : theme.border,
                    }}
                  >
                    {ticked ? <Icon name="check" size={16} color="#fff" /> : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
          {page.data && page.data.count > photos.length ? (
            <Text style={{ color: theme.muted, fontSize: 12 }}>
              {t("personShare.moreLater", { count: page.data.count - photos.length })}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 20, paddingTop: 8 }}>
            <Pressable testID="person-share-review-cancel" onPress={onClose} hitSlop={8}>
              <Text style={{ color: theme.muted, fontWeight: "600" }}>{t("common.cancel")}</Text>
            </Pressable>
            <Pressable
              testID="person-share-review-submit"
              accessibilityRole="button"
              disabled={!page.data || review.isPending}
              onPress={submit}
              style={{ backgroundColor: theme.brand, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, opacity: page.data ? 1 : 0.6 }}
            >
              <Text style={{ color: "#fff", fontWeight: "600" }}>{t("personShare.shareTicked", { count: shared.length })}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
