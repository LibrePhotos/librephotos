import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import LOGO from "../../../assets/images/logo.png";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, endpoints, type LoginPost } from "@librephotos/api-client";
import { signInClient } from "@/lib/apiClient";
import { useAuthStore } from "@/stores/auth";
import { normalizeServerUrl, useSettingsStore } from "@/stores/settings";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/theme";
import { ForgotPassword } from "./ForgotPassword";
import { SsoSignIn } from "./SsoSignIn";

export function signInError(error: unknown): "login.wrongCredentials" | "login.notLibrePhotos" | "login.unreachable" {
  if (!(error instanceof ApiError)) return "login.unreachable";
  if (error.status === 400 || error.status === 401 || error.status === 403) return "login.wrongCredentials";
  if (error.status === 404 || error.status === 405) return "login.notLibrePhotos";
  return "login.unreachable";
}

export function LoginScreen({ onSuccess }: { onSuccess?: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const onLoggedIn = useAuthStore((s) => s.onLoggedIn);
  const notice = useAuthStore((s) => s.notice);

  const storedServer = useSettingsStore((s) => s.serverUrl);
  const [server, setServer] = useState(storedServer ?? "");
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const login = useMutation({
    mutationFn: ({ serverUrl, ...credentials }: LoginPost & { serverUrl: string }) =>
      endpoints.login(signInClient(serverUrl), credentials),
    onSuccess: () => void queryClient.invalidateQueries(),
  });

  const canSubmit = server.trim().length > 0 && username.length > 0 && password.length > 0 && !login.isPending;

  async function handleSubmit() {
    setError(null);
    if (server.trim().length === 0) {
      setError(t("login.missingServer"));
      return;
    }
    const serverUrl = normalizeServerUrl(server);
    try {
      const data = await login.mutateAsync({ serverUrl, username, password });
      await onLoggedIn(data.access, data.refresh, serverUrl);
      onSuccess?.();
    } catch (failure) {
      setError(t(signInError(failure)));
    }
  }

  async function signedInWithSso(access: string, refresh: string, serverUrl: string) {
    await onLoggedIn(access, refresh, serverUrl);
    void queryClient.invalidateQueries();
    onSuccess?.();
  }

  const labelStyle = { color: theme.text, fontSize: 14, fontWeight: "500", marginBottom: -6 } as const;
  const inputStyle = {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: theme.text,
    backgroundColor: theme.card,
  } as const;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        testID="login-scroll"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingVertical: 32, gap: 14 }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, marginBottom: 12 }}>
          <Image testID="login-logo" source={LOGO} style={{ width: 40, height: 40 }} tintColor={theme.text} contentFit="contain" />
          <Text style={{ fontSize: 24, fontWeight: "700", color: theme.text }}>LibrePhotos</Text>
        </View>
        <Text testID="login-title" style={{ fontSize: 22, fontWeight: "700", color: theme.text, textAlign: "center", marginBottom: 4 }}>
          {t("login.title")}
        </Text>

        <Text style={labelStyle}>{t("login.serverUrl")}</Text>
        <TextInput
          testID="login-server"
          value={server}
          onChangeText={setServer}
          placeholder={t("login.serverUrlPlaceholder")}
          placeholderTextColor={theme.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={inputStyle}
        />

        <Text style={labelStyle}>{t("login.username")}</Text>
        <TextInput
          testID="login-username"
          value={username}
          onChangeText={setUsername}
          autoComplete="username"
          textContentType="username"
          autoCapitalize="none"
          autoCorrect={false}
          style={inputStyle}
        />

        <Text style={labelStyle}>{t("login.password")}</Text>
        <View style={{ justifyContent: "center" }}>
          <TextInput
            testID="login-password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={() => {
              if (canSubmit) void handleSubmit();
            }}
            autoCapitalize="none"
            autoCorrect={false}
            style={[inputStyle, { paddingRight: 48 }]}
          />
          <Pressable
            testID="login-password-toggle"
            accessibilityRole="button"
            accessibilityLabel={showPassword ? t("login.hidePassword") : t("login.showPassword")}
            onPress={() => setShowPassword((v) => !v)}
            hitSlop={8}
            style={{ position: "absolute", right: 12, padding: 4 }}
          >
            <Icon name={showPassword ? "hide" : "unhide"} size={20} color={theme.muted} />
          </Pressable>
        </View>

        {notice && !error ? (
          <Text testID="login-notice" style={{ color: theme.muted }}>
            {t(`login.${notice}`)}
          </Text>
        ) : null}

        {error ? (
          <Text testID="login-error" style={{ color: theme.danger }}>
            {error}
          </Text>
        ) : null}

        <Pressable
          testID="login-submit"
          disabled={!canSubmit}
          onPress={handleSubmit}
          style={{
            backgroundColor: canSubmit || login.isPending ? theme.brand : theme.card,
            borderRadius: 10,
            paddingVertical: 14,
            alignItems: "center",
            marginTop: 8,
          }}
        >
          {login.isPending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: canSubmit ? "#fff" : theme.muted, fontWeight: "600" }}>{t("login.submit")}</Text>
          )}
        </Pressable>

        <ForgotPassword server={server} />

        <SsoSignIn server={server} onSignedIn={signedInWithSso} />
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
