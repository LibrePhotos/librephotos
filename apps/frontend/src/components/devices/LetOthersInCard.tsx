import type { User } from "@librephotos/api-client";
import { Alert, Button, Group, List, PasswordInput, Stack, Text, Title } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import React from "react";
import { useTranslation } from "react-i18next";
import { useOwnComputerQuery, useSaveOtherDevicesMutation } from "../../api_client/auth";
import { refusalOf } from "../../api_client/ownerCheck";
import { OwnerCheckStatus } from "../auth/OwnerCheckStatus";
import { SettingsCard } from "../settings/SettingsCard";
import { useInstallation } from "../setup/useInstallation";
import { makeLetOthersInSchema } from "./LetOthersInCard.schema";
import { signInNames } from "./signInNames";

type Props = Readonly<{ needsPassword: boolean; user: User }>;

export function LetOthersInCard({ needsPassword, user }: Props) {
  const { t } = useTranslation();
  const { kind } = useInstallation();
  const save = useSaveOtherDevicesMutation();
  const { data: own } = useOwnComputerQuery({ enabled: needsPassword });
  const form = useForm({
    initialValues: { password: "" },
    validate: schemaResolver(makeLetOthersInSchema(t, needsPassword), { sync: true }),
  });
  const couldNotOpen = save.data?.state === "this_computer";

  return (
    <SettingsCard
      component="form"
      onSubmit={form.onSubmit(({ password }) =>
        save.mutate(needsPassword ? { allow: true, password } : { allow: true })
      )}
    >
      <Stack>
        <Text>{t("devices.now_here")}</Text>
        <Title order={2} size="h4">
          {t("devices.switch_title")}
        </Title>
        <List spacing="xs">
          <List.Item>{t("devices.change_reach")}</List.Item>
          <List.Item>{t("devices.change_password")}</List.Item>
          <List.Item>{t("devices.change_stay")}</List.Item>
        </List>
        <Text>
          {signInNames(t, user)} {needsPassword ? null : t("devices.has_password")}
        </Text>
        {needsPassword ? (
          <PasswordInput
            maw={360}
            label={t("setup.password_label")}
            description={t("devices.password_description")}
            name="password"
            autoComplete="new-password"
            {...form.getInputProps("password")}
          />
        ) : null}
        {kind === "linux" ? null : (
          <Text size="sm">{kind === "macos" ? t("devices.ask_macos") : t("devices.ask_windows")}</Text>
        )}
        <Text size="sm" c="dimmed">
          {t("devices.home_only")}
        </Text>
        <OwnerCheckStatus
          isAsking={save.isPending && own?.asks === true}
          refusal={refusalOf(save.error)}
          namesCommand
        />
        {couldNotOpen ? (
          <Alert color="red" variant="light" role="alert">
            {t("devices.cannot_open")} {save.variables?.password === undefined ? null : t("devices.password_saved")}
          </Alert>
        ) : null}
        <Group>
          <Button type="submit" loading={save.isPending}>
            {t("devices.allow")}
          </Button>
        </Group>
      </Stack>
    </SettingsCard>
  );
}
