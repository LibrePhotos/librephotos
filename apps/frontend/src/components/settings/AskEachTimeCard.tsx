import type { User } from "@librephotos/api-client";
import { Stack, Switch, Title } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useAskEachTimeMutation, useOwnComputerQuery } from "../../api_client/auth";
import { refusalOf } from "../../api_client/ownerCheck";
import { OwnerCheckStatus } from "../auth/OwnerCheckStatus";
import { AskingText } from "../setup/AskingText";
import { useInstallation } from "../setup/useInstallation";
import { SettingsCard } from "./SettingsCard";

type Props = Readonly<{ user: Pick<User, "has_password"> }>;

export function AskEachTimeCard({ user }: Props) {
  const { t } = useTranslation();
  const { kind, isThisComputer } = useInstallation();
  const { data: own } = useOwnComputerQuery({ enabled: isThisComputer && user.has_password === false });
  const save = useAskEachTimeMutation();
  if (own?.entry !== "window") return null;
  return (
    <SettingsCard>
      <Title order={4} mb="sm">
        {t("settings.asking_title")}
      </Title>
      <Stack gap="sm">
        <AskingText />
        <Switch
          label={kind === "macos" ? t("setup.want_asking_macos") : t("setup.want_asking_windows")}
          checked={save.isPending ? save.variables : own.asks}
          disabled={save.isPending}
          onChange={event => save.mutate(event.currentTarget.checked)}
        />
        <OwnerCheckStatus isAsking={save.isPending} refusal={refusalOf(save.error)} namesCommand={own.asks} />
      </Stack>
    </SettingsCard>
  );
}
