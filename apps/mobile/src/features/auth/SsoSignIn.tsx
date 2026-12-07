import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { authKeys, endpoints } from "@librephotos/api-client";
import { useDebounced } from "@/hooks/use-debounced";
import { signInClient } from "@/lib/apiClient";
import { normalizeServerUrl } from "@/stores/settings";
import { useTheme } from "@/theme";
import { signInWithSso, ssoErrorKey, type SsoResult } from "./sso";

const DANGER = "#dc2626";

type Problem = Exclude<SsoResult, { kind: "signedIn" }>;

type Props = {
  server: string;
  onSignedIn: (access: string, refresh: string, serverUrl: string) => Promise<void>;
};

export function SsoSignIn({ server, onSignedIn }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const typed = server.trim();
  const serverUrl = useDebounced(typed === "" ? "" : normalizeServerUrl(typed), 500);
  const config = useQuery({
    queryKey: [...authKeys.ssoConfig(), serverUrl],
    queryFn: () => endpoints.fetchSsoConfig(signInClient(serverUrl)),
    enabled: serverUrl !== "",
    retry: false,
    staleTime: 60_000,
  });
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  if (!config.data?.enabled || config.data.providers.length === 0) return null;
  const { providers, label } = config.data;

  async function start(providerId: string) {
    setPendingId(providerId);
    setProblem(null);
    try {
      const result = await signInWithSso(serverUrl, providerId);
      if (result.kind === "signedIn") await onSignedIn(result.access, result.refresh, result.serverUrl);
      else setProblem(result);
    } catch {
      setProblem({ kind: "refused", reason: "not_authenticated" });
    } finally {
      setPendingId(null);
    }
  }

  return (
    <View testID="sso-sign-in" style={{ gap: 10, marginTop: 8 }}>
      <Text style={{ color: theme.muted, textAlign: "center" }}>{t("login.sso.divider")}</Text>
      {providers.map((provider) => (
        <Pressable
          key={provider.id}
          testID={`sso-provider-${provider.id}`}
          accessibilityRole="button"
          disabled={pendingId !== null}
          onPress={() => void start(provider.id)}
          style={{
            borderWidth: 1,
            borderColor: theme.brand,
            borderRadius: 10,
            paddingVertical: 14,
            alignItems: "center",
            opacity: pendingId !== null && pendingId !== provider.id ? 0.5 : 1,
          }}
        >
          {pendingId === provider.id ? (
            <ActivityIndicator color={theme.brand} />
          ) : (
            <Text style={{ color: theme.brand, fontWeight: "600" }}>
              {providers.length > 1 ? provider.name : label || t("login.sso.button")}
            </Text>
          )}
        </Pressable>
      ))}
      {problem?.kind === "refused" ? (
        <View testID="sso-error" style={{ gap: 2 }}>
          <Text style={{ color: DANGER, fontWeight: "600" }}>{t("login.sso.errorTitle")}</Text>
          <Text style={{ color: DANGER }}>{t(ssoErrorKey(problem.reason))}</Text>
        </View>
      ) : null}
      {problem?.kind === "cancelled" ? (
        <Text testID="sso-cancelled" style={{ color: theme.muted, fontSize: 13 }}>
          {t("login.sso.cancelled", { address: problem.returnUrl })}
        </Text>
      ) : null}
    </View>
  );
}
