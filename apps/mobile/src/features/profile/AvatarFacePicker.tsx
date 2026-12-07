import { useMemo } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { mediaHeaders, usePeopleAlbumsQuery } from "@librephotos/api-client";
import { faceImageUrl } from "@/features/faces/faceImage";
import { useAccessToken } from "@/hooks/use-access-token";
import { serverAddress } from "@/lib/apiClient";
import { useTheme } from "@/theme";

export type PickedFace = { url: string; name: string };

export function AvatarFacePicker({
  visible,
  onPick,
  onClose,
}: {
  visible: boolean;
  onPick: (face: PickedFace) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const people = usePeopleAlbumsQuery();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const base = serverAddress();
  const faces = useMemo(
    () =>
      (people.data ?? []).flatMap((person) => {
        const url = faceImageUrl(base, { face_url: person.face_url, image: null });
        return url ? [{ id: person.id, name: person.name, url }] : [];
      }),
    [people.data, base]
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" }}>
        <View testID="avatar-face-picker" style={{ backgroundColor: theme.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, maxHeight: "80%" }}>
          <Text style={{ color: theme.text, fontWeight: "700", fontSize: 17 }}>{t("profileEdit.facePickerTitle")}</Text>
          <Text style={{ color: theme.muted, fontSize: 13, marginTop: 4, marginBottom: 12 }}>{t("profileEdit.facePickerHint")}</Text>
          {people.isLoading ? (
            <ActivityIndicator color={theme.brand} style={{ padding: 24 }} />
          ) : people.isError ? (
            <Text testID="avatar-face-picker-error" style={{ color: theme.muted, padding: 24, textAlign: "center" }}>
              {t("common.offlineHint")}
            </Text>
          ) : (
            <FlatList
              data={faces}
              numColumns={3}
              keyExtractor={(face) => String(face.id)}
              columnWrapperStyle={{ gap: 12 }}
              contentContainerStyle={{ gap: 12 }}
              ListEmptyComponent={
                <Text testID="avatar-face-picker-empty" style={{ color: theme.muted, padding: 24, textAlign: "center" }}>
                  {t("profileEdit.facePickerEmpty")}
                </Text>
              }
              renderItem={({ item }) => (
                <Pressable
                  testID={`avatar-face-${item.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={t("profileEdit.facePickerPick", { name: item.name })}
                  onPress={() => onPick({ url: item.url, name: item.name })}
                  style={{ flex: 1 / 3, alignItems: "center" }}
                >
                  <Image source={{ uri: item.url, headers }} style={{ width: 88, height: 88, borderRadius: 44 }} contentFit="cover" />
                  <Text numberOfLines={1} style={{ color: theme.text, fontSize: 12, marginTop: 4 }}>
                    {item.name}
                  </Text>
                </Pressable>
              )}
            />
          )}
          <Pressable testID="avatar-face-picker-cancel" onPress={onClose} style={{ paddingVertical: 14, alignItems: "center" }}>
            <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("common.cancel")}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
