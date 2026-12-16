import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { ApiError, mediaHeaders, useApiClient, useUserSelfDetailsQuery, type User } from "@librephotos/api-client";
import { avatarSource } from "@/features/account/AccountButton";
import { Icon } from "@/components/Icon";
import { ScreenHeader } from "@/components/ScreenHeader";
import { CARD_RADIUS } from "@/components/Card";
import { Toggle } from "@/components/Toggle";
import { TextPromptModal } from "@/components/TextPromptModal";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { AvatarFacePicker, type PickedFace } from "./AvatarFacePicker";
import { uploadFaceAsAvatar } from "./avatarUpload";
import { useSaveUser } from "./useSaveUser";

const PROFILE_KEYS = ["first_name", "last_name", "email", "public_sharing"] as const;

type ProfileFields = Pick<User, (typeof PROFILE_KEYS)[number]>;

const AVATAR_SIZE = 96;

function fieldsOf(user: User): ProfileFields {
  return { first_name: user.first_name, last_name: user.last_name, email: user.email, public_sharing: user.public_sharing };
}

export function EditProfileScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const userId = useAuthStore((s) => s.userId);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  const isOnline = useOnlineStatus();
  const pushToast = useToastStore((s) => s.push);
  const save = useSaveUser();
  const client = useApiClient();
  const token = useAccessToken();
  const headers = useMemo(() => mediaHeaders(token), [token]);

  const [edits, setEdits] = useState<Partial<ProfileFields>>({});
  const [saving, setSaving] = useState(false);
  const [askingPassword, setAskingPassword] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [picked, setPicked] = useState<PickedFace | null>(null);
  const [uploading, setUploading] = useState(false);

  const stored = user.data;

  if (!stored) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
        <ScreenHeader title={t("profileEdit.title")} fallback="/profile" testID="profile-edit" />
        <ActivityIndicator color={theme.brand} style={{ padding: 32 }} />
      </SafeAreaView>
    );
  }

  const fields: ProfileFields = { ...fieldsOf(stored), ...edits };
  const edited = PROFILE_KEYS.some((key) => fields[key] !== stored[key]);
  const emailChanged = fields.email !== stored.email;
  const needsCurrentPassword = emailChanged && stored.has_password !== false;
  const canSave = edited && !saving && isOnline;

  const submit = async (currentPassword?: string) => {
    setSaving(true);
    try {
      await save(currentPassword ? { ...fields, current_password: currentPassword } : { ...fields });
      setEdits({});
      pushToast({ level: "info", message: t("settings.saved") });
    } catch (error) {
      const reason = error instanceof ApiError ? error.serverCode : null;
      const message =
        reason === "current_password_incorrect" || reason === "current_password_required"
          ? t("profileEdit.passwordRefused")
          : reason === "reauthentication_required"
            ? t("profileEdit.signInAgain")
            : t("settings.saveError");
      pushToast({ level: "error", message });
    } finally {
      setSaving(false);
    }
  };

  const onSave = () => {
    if (needsCurrentPassword) setAskingPassword(true);
    else void submit();
  };

  const uploadAvatar = async () => {
    if (!picked || userId == null) return;
    setUploading(true);
    try {
      await uploadFaceAsAvatar(client, picked.url, userId);
      await user.refetch();
      setPicked(null);
      pushToast({ level: "info", message: t("profileEdit.avatarSaved") });
    } catch {
      pushToast({ level: "error", message: t("profileEdit.avatarError") });
    } finally {
      setUploading(false);
    }
  };

  const avatarUri = picked?.url ?? avatarSource(serverAddress(), stored.avatar_url);
  const initial = (fields.first_name || stored.username).slice(0, 1).toUpperCase();
  const inputStyle = {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: theme.text,
    backgroundColor: theme.background,
  } as const;
  const set = (patch: Partial<ProfileFields>) => setEdits({ ...edits, ...patch });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={t("profileEdit.title")}
        fallback="/profile"
        testID="profile-edit"
        right={
          <Pressable
            testID="profile-save"
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            disabled={!canSave}
            onPress={onSave}
            hitSlop={8}
            style={{ minWidth: 64, minHeight: 40, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" }}
          >
            {saving ? (
              <ActivityIndicator color={theme.brand} />
            ) : (
              <Text style={{ color: canSave ? theme.brand : theme.muted, fontWeight: "700", fontSize: 16 }}>{t("common.save")}</Text>
            )}
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }} keyboardShouldPersistTaps="handled">
        {!isOnline ? (
          <Text testID="profile-edit-offline" style={{ color: theme.muted, fontSize: 13 }}>
            {t("profileEdit.offline")}
          </Text>
        ) : null}

        <View style={{ backgroundColor: theme.card, borderRadius: CARD_RADIUS, padding: 16, flexDirection: "row", alignItems: "center", gap: 16 }}>
          <Pressable
            testID="avatar-button"
            accessibilityRole="button"
            accessibilityLabel={t("profileEdit.chooseFromFace")}
            disabled={!isOnline || picked != null}
            onPress={() => setPickerOpen(true)}
          >
          <View
            style={{
              width: AVATAR_SIZE,
              height: AVATAR_SIZE,
              borderRadius: AVATAR_SIZE / 2,
              backgroundColor: theme.brand,
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            {avatarUri ? (
              <Image testID="profile-avatar" source={{ uri: avatarUri, headers }} style={{ width: AVATAR_SIZE, height: AVATAR_SIZE }} contentFit="cover" />
            ) : (
              <Text style={{ color: "#fff", fontSize: 32, fontWeight: "700" }}>{initial}</Text>
            )}
          </View>
          <View
            style={{
              position: "absolute",
              right: -2,
              bottom: -2,
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: theme.background,
              borderColor: theme.border,
              borderWidth: 1,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="camera" size={16} color={theme.text} />
          </View>
          </Pressable>
          <View style={{ flex: 1, gap: 8 }}>
            {picked ? (
              <>
                <Text style={{ color: theme.muted, fontSize: 12 }}>{t("profileEdit.avatarUnsaved", { name: picked.name })}</Text>
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <Pressable testID="avatar-upload" disabled={uploading || !isOnline} onPress={() => void uploadAvatar()} style={{ opacity: uploading || !isOnline ? 0.5 : 1 }}>
                    <Text style={{ color: theme.brand, fontWeight: "700" }}>{uploading ? t("profileEdit.uploading") : t("profileEdit.upload")}</Text>
                  </Pressable>
                  <Pressable testID="avatar-cancel" disabled={uploading} onPress={() => setPicked(null)}>
                    <Text style={{ color: theme.muted, fontWeight: "600" }}>{t("common.cancel")}</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <Pressable
                testID="avatar-choose-face"
                accessibilityRole="button"
                disabled={!isOnline}
                onPress={() => setPickerOpen(true)}
                style={{ alignSelf: "flex-start", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.background, opacity: isOnline ? 1 : 0.5 }}
              >
                <Text style={{ color: theme.brand, fontWeight: "700" }}>{t("profileEdit.changePhoto")}</Text>
              </Pressable>
            )}
          </View>
        </View>

        <View style={{ backgroundColor: theme.card, borderRadius: CARD_RADIUS, padding: 16, gap: 8 }}>
          <Text style={{ color: theme.text, fontSize: 14, fontWeight: "500" }}>{t("profileEdit.firstName")}</Text>
          <TextInput testID="profile-first-name" value={fields.first_name} onChangeText={(first_name) => set({ first_name })} placeholder={t("profileEdit.firstName")} placeholderTextColor={theme.muted} style={inputStyle} />
          <Text style={{ color: theme.text, fontSize: 14, fontWeight: "500" }}>{t("profileEdit.lastName")}</Text>
          <TextInput testID="profile-last-name" value={fields.last_name} onChangeText={(last_name) => set({ last_name })} placeholder={t("profileEdit.lastName")} placeholderTextColor={theme.muted} style={inputStyle} />
          <Text style={{ color: theme.text, fontSize: 14, fontWeight: "500" }}>{t("profileEdit.email")}</Text>
          <TextInput
            testID="profile-email"
            value={fields.email}
            onChangeText={(email) => set({ email })}
            placeholder={t("profileEdit.email")}
            placeholderTextColor={theme.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            style={inputStyle}
          />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 8 }}>
            <Text style={{ color: theme.text, flex: 1 }}>{t("profileEdit.publicSharing")}</Text>
            <Toggle
              testID="profile-public-sharing"
              accessibilityLabel={t("profileEdit.publicSharing")}
              value={fields.public_sharing}
              onValueChange={(public_sharing) => set({ public_sharing })}
            />
          </View>
        </View>

      </ScrollView>

      <AvatarFacePicker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(face) => {
          setPickerOpen(false);
          setPicked(face);
        }}
      />

      <TextPromptModal
        visible={askingPassword}
        title={t("profile.currentPassword")}
        placeholder={t("profile.currentPassword")}
        submitLabel={t("common.save")}
        secure
        testID="profile-current-password"
        onSubmit={(value) => {
          setAskingPassword(false);
          void submit(value);
        }}
        onCancel={() => setAskingPassword(false)}
      />
    </SafeAreaView>
  );
}
