import type { User } from "@librephotos/api-client";
import { Anchor, Button, Group, Stack, Text, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard } from "../settings/SettingsCard";
import { useCanUpload } from "../upload/useCanUpload";

const ANDROID_APP = "https://play.google.com/store/apps/details?id=com.savvasdalkitsis.uhuruphotos";

type Props = Readonly<{ address: string; user: User }>;

function AndroidApp({ address }: Readonly<{ address: string }>) {
  const { t } = useTranslation();
  return (
    <Stack gap="xs" align="flex-start">
      <Title order={3} size="h5">
        {t("devices.backup_android")}
      </Title>
      <Text size="sm">{t("devices.backup_android_text", { address })}</Text>
      <Button component="a" href={ANDROID_APP} target="_blank" rel="noopener noreferrer" variant="light">
        {t("devices.backup_android_get")}
      </Button>
    </Stack>
  );
}

function Iphone() {
  const { t } = useTranslation();
  return (
    <Stack gap="xs">
      <Title order={3} size="h5">
        {t("devices.backup_iphone")}
      </Title>
      <Text size="sm">{t("devices.backup_iphone_text")}</Text>
    </Stack>
  );
}

function CannotUpload({ user }: Readonly<{ user: User }>) {
  const { t } = useTranslation();
  const off = useCanUpload() === "off";
  return (
    <Group gap="xs">
      <Text>{off ? t("devices.backup_off") : t("toasts.scan_directory_required")}</Text>
      {user.is_superuser ? (
        <Anchor component={Link} to="/admin">
          {t("topmenu.adminarea")}
        </Anchor>
      ) : null}
    </Group>
  );
}

export function PhoneBackupCard({ address, user }: Props) {
  const { t } = useTranslation();
  const ready = useCanUpload() === "ready";
  return (
    <SettingsCard>
      <Stack gap="lg">
        <Title order={2} size="h4">
          {t("devices.backup_title")}
        </Title>
        {ready ? (
          <>
            <AndroidApp address={address} />
            <Iphone />
          </>
        ) : (
          <CannotUpload user={user} />
        )}
      </Stack>
    </SettingsCard>
  );
}
