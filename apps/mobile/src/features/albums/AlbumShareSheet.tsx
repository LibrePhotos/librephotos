import { useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Toggle } from "@/components/Toggle";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError, endpoints, useApiClient, type UserAlbum } from "@librephotos/api-client";
import { LinkRow } from "@/components/LinkRow";
import { serverAddress } from "@/lib/apiClient";
import { expiryCaption, isLinkClosed } from "@/features/links/PhotoLinkControls";
import { isLinkExpired, normalizeSlug, ownsAlbum, publicAlbumUrl, SLUG_PATTERN } from "@/lib/sharing";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { AlbumMembersSection } from "./AlbumMembersSection";
import { useAlbumShareQuery, useInvalidateAlbumSharing } from "./albumShareQueries";

type SlugErrorKey = "sharing.linkClosedElsewhere" | "sharing.urlTaken" | "sharing.customUrlError" | "sharing.saveLinkError";

function slugError(error: unknown): SlugErrorKey {
  if (isLinkClosed(error)) return "sharing.linkClosedElsewhere";
  if (error instanceof ApiError && error.status === 409) return "sharing.urlTaken";
  if (error instanceof ApiError && error.status === 400) return "sharing.customUrlError";
  return "sharing.saveLinkError";
}

function PublicLinkSection({ album }: { album: UserAlbum }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const pushToast = useToastStore((s) => s.push);
  const invalidate = useInvalidateAlbumSharing(album.id);
  const isPublic = album.public === true;
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const slug = draft ?? album.public_slug ?? "";

  const toggle = useMutation({
    mutationFn: (makePublic: boolean) => endpoints.setUserAlbumPublic(client, { albumId: album.id, isPublic: makePublic }),
    onSuccess: invalidate,
    onError: () => pushToast({ level: "error", message: t("sharing.shareError") }),
  });

  const saveSlug = useMutation({
    mutationFn: (value: string) =>
      endpoints.setUserAlbumPublic(client, { albumId: album.id, isPublic: true, slug: value, onlyIfOpen: true }),
    onSuccess: () => {
      setError(null);
      setDraft(null);
      pushToast({ level: "info", message: t("albumShare.linkSaved") });
      invalidate();
    },
    onError: (err) => {
      setError(t(slugError(err)));
      if (isLinkClosed(err)) invalidate();
    },
  });

  const confirmOff = () =>
    Alert.alert(t("albumShare.turnOffTitle"), t("albumShare.turnOffMessage"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("albumShare.turnOffConfirm"), style: "destructive", onPress: () => toggle.mutate(false) },
    ]);

  const typed = normalizeSlug(slug);
  const slugChanged = typed !== (album.public_slug ?? "");
  const slugValid = SLUG_PATTERN.test(typed);

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{t("albumShare.publicLink")}</Text>
          <Text style={{ color: theme.muted, fontSize: 12 }}>{t("albumShare.publicLinkDesc")}</Text>
        </View>
        <Toggle
          testID="album-public-switch"
          accessibilityLabel={t("albumShare.publicLink")}
          value={isPublic}
          disabled={toggle.isPending}
          onValueChange={(on) => (on ? toggle.mutate(true) : confirmOff())}
        />
      </View>
      {isPublic && album.public_slug ? (
        <>
          <LinkRow
            testID="album-public-link"
            url={publicAlbumUrl(serverAddress(), album.public_slug)}
            caption={album.public_expires_at ? expiryCaption(t, album.public_expires_at, i18n.language) : null}
            captionWarning={isLinkExpired(album.public_expires_at)}
          />
          <Text style={{ color: theme.muted, fontSize: 12 }}>{t("albumShare.ownPhotosOnly")}</Text>
          <Text style={{ color: theme.text, fontWeight: "600", marginTop: 4 }}>{t("albumShare.customLink")}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <TextInput
              testID="album-slug-input"
              value={slug}
              onChangeText={(value) => {
                setDraft(value);
                setError(null);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder={t("albumShare.customLinkPlaceholder")}
              placeholderTextColor={theme.muted}
              style={{ flex: 1, color: theme.text, backgroundColor: theme.background, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 }}
            />
            <Pressable
              testID="album-slug-save"
              accessibilityRole="button"
              disabled={!slugChanged || !slugValid || saveSlug.isPending}
              onPress={() => saveSlug.mutate(typed)}
              style={{ paddingVertical: 8, paddingHorizontal: 12, opacity: !slugChanged || !slugValid ? 0.5 : 1 }}
            >
              <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("common.save")}</Text>
            </Pressable>
          </View>
          {slugChanged && !slugValid ? (
            <Text testID="album-slug-hint" style={{ color: theme.muted, fontSize: 12 }}>
              {t("sharing.customUrlError")}
            </Text>
          ) : null}
          {error ? (
            <Text testID="album-slug-error" style={{ color: "#dc2626", fontSize: 12 }}>
              {error}
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

export function AlbumShareSheet({
  albumId,
  title,
  visible,
  onClose,
}: {
  albumId: number;
  title: string;
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const userId = useAuthStore((s) => s.userId);
  const query = useAlbumShareQuery(albumId, visible);
  const album = query.data;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top", "bottom"]}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontWeight: "700", fontSize: 17 }}>{t("albumShare.title")}</Text>
            <Text style={{ color: theme.muted, fontSize: 13 }} numberOfLines={1}>
              {title}
            </Text>
          </View>
          <Pressable testID="album-share-done" accessibilityRole="button" onPress={onClose} hitSlop={8}>
            <Text style={{ color: theme.brand, fontWeight: "700" }}>{t("common.done")}</Text>
          </Pressable>
        </View>
        {album ? (
          <ScrollView testID="album-share-sheet" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 24 }}>
            {ownsAlbum(album, userId) ? (
              <>
                <View style={{ backgroundColor: theme.card, borderRadius: 12, padding: 14 }}>
                  <PublicLinkSection album={album} />
                </View>
                <AlbumMembersSection album={album} />
              </>
            ) : (
              <Text testID="album-share-not-owner" style={{ color: theme.muted, textAlign: "center" }}>
                {t("albumShare.notOwner")}
              </Text>
            )}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
            {query.isError ? (
              <Text testID="album-share-error" style={{ color: theme.muted, textAlign: "center" }}>
                {t("albumShare.loadFailed")}
              </Text>
            ) : (
              <ActivityIndicator color={theme.brand} />
            )}
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}
