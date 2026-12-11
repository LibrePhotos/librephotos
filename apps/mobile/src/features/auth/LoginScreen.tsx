import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { endpoints, type LoginPost } from "@librephotos/api-client";
import { signInClient } from "@/lib/apiClient";
import { useAuthStore } from "@/stores/auth";
import { normalizeServerUrl, useSettingsStore } from "@/stores/settings";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/theme";
import { ForgotPassword } from "./ForgotPassword";
import { SsoSignIn } from "./SsoSignIn";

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
    } catch {
      setError(t("login.failed"));
    }
  }

  async function signedInWithSso(access: string, refresh: string, serverUrl: string) {
    await onLoggedIn(access, refresh, serverUrl);
    void queryClient.invalidateQueries();
    onSuccess?.();
  }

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
      <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 24, gap: 14 }}>
        <Text testID="login-title" style={{ fontSize: 28, fontWeight: "700", color: theme.text, marginBottom: 8 }}>
          {t("login.title")}
        </Text>

        <Text style={{ color: theme.muted, fontSize: 13 }}>{t("login.serverUrl")}</Text>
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

        <Text style={{ color: theme.muted, fontSize: 13 }}>{t("login.username")}</Text>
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

        <Text style={{ color: theme.muted, fontSize: 13 }}>{t("login.password")}</Text>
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
          <Text testID="login-error" style={{ color: "#dc2626" }}>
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
      </View>
    </SafeAreaView>
  );
}
