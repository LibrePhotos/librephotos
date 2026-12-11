import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { endpoints } from "@librephotos/api-client";
import { signInClient } from "@/lib/apiClient";
import { normalizeServerUrl } from "@/stores/settings";
import { useTheme } from "@/theme";

export function ForgotPassword({ server }: { server: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const reset = useMutation({
    mutationFn: (address: string) => endpoints.requestPasswordReset(signInClient(normalizeServerUrl(server)), address),
  });
  const canSend = server.trim().length > 0 && email.includes("@") && !reset.isPending;

  if (!open) {
    return (
      <Pressable testID="login-forgot" accessibilityRole="button" onPress={() => setOpen(true)} hitSlop={8} style={{ alignSelf: "center", paddingVertical: 4 }}>
        <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("login.forgot")}</Text>
      </Pressable>
    );
  }

  return (
    <View testID="login-forgot-panel" style={{ gap: 10, backgroundColor: theme.card, borderRadius: 16, padding: 16 }}>
      <Text style={{ color: theme.text, fontWeight: "600" }}>{t("login.forgot")}</Text>
        <TextInput
          testID="login-forgot-email"
          value={email}
          onChangeText={setEmail}
          placeholder={t("login.email")}
          placeholderTextColor={theme.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          style={{ borderWidth: 1, borderColor: theme.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: theme.text, backgroundColor: theme.background }}
        />
        <Pressable
          testID="login-forgot-send"
          accessibilityRole="button"
          disabled={!canSend}
          onPress={() => reset.mutate(email.trim())}
          style={{ alignItems: "center", paddingVertical: 12, borderRadius: 10, backgroundColor: canSend ? theme.brand : theme.background }}
        >
          {reset.isPending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: canSend ? "#fff" : theme.muted, fontWeight: "600" }}>{t("login.sendLink")}</Text>
          )}
        </Pressable>
      {reset.isSuccess ? (
        <Text testID="login-forgot-sent" style={{ color: theme.text, fontSize: 13 }}>
          {t("login.linkSent")}
        </Text>
      ) : null}
      {reset.isError ? (
        <View style={{ gap: 4 }}>
          <Text testID="login-forgot-error" style={{ color: theme.danger, fontSize: 13 }}>
            {t("login.linkFailed")}
          </Text>
          <Text testID="login-forgot-hint" style={{ color: theme.muted, fontSize: 12 }}>
            {t("login.adminHint")}
          </Text>
        </View>
      ) : null}
      <Pressable testID="login-forgot-close" accessibilityRole="button" onPress={() => setOpen(false)} hitSlop={8} style={{ alignSelf: "center", paddingVertical: 4 }}>
        <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("login.backToSignIn")}</Text>
      </Pressable>
    </View>
  );
}
