import type { User } from "@librephotos/api-client";
import { Anchor, Group, List, Stack, Text, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ADMIN_SECTIONS } from "../settings/sectionIds";
import { SettingsCard } from "../settings/SettingsCard";
import { useInstallation } from "../setup/useInstallation";
import { QrCode } from "../sharing/QrCode";
import { qrSquares } from "../sharing/qrMatrix";
import { signInNames } from "./signInNames";

const QR_SIZE = 200;

type Props = Readonly<{ address: string | null; user: User; needsPassword: boolean; isOwnComputer?: boolean }>;

function AddressCode({ address }: Readonly<{ address: string }>) {
  const { t } = useTranslation();
  const squares = useMemo(() => qrSquares(address), [address]);
  return (
    <QrCode squares={squares} label={t("devices.qr_label")} size={squares.side * Math.floor(QR_SIZE / squares.side)} />
  );
}

function FirewallTrouble() {
  const { t } = useTranslation();
  const { kind } = useInstallation();
  if (kind === "macos") return <List.Item>{t("devices.trouble_macos")}</List.Item>;
  if (kind === "linux") {
    return <List.Item>{t("devices.trouble_linux", { port: window.location.port })}</List.Item>;
  }
  return (
    <>
      <List.Item>{t("devices.trouble_windows_private")}</List.Item>
      <List.Item>{t("devices.trouble_windows_firewall")}</List.Item>
    </>
  );
}

export function Trouble() {
  const { t } = useTranslation();
  return (
    <SettingsCard>
      <Stack gap="sm">
        <Title order={2} size="h4">
          {t("devices.trouble_title")}
        </Title>
        <List type="ordered" spacing="xs">
          <List.Item>{t("devices.trouble_wifi")}</List.Item>
          <FirewallTrouble />
        </List>
      </Stack>
    </SettingsCard>
  );
}

export function ConnectCard({ address, user, needsPassword, isOwnComputer = false }: Props) {
  const { t } = useTranslation();
  if (address === null) {
    return (
      <SettingsCard>
        <Text>{t("devices.no_address")}</Text>
      </SettingsCard>
    );
  }
  return (
    <SettingsCard>
      <Group align="flex-start" gap="xl">
        <Stack gap="sm" flex="1 1 280px">
          <Title order={2} size="h4">
            {isOwnComputer ? t("devices.connect_title") : t("devices.server_title")}
          </Title>
          <List type="ordered" spacing="xs">
            {isOwnComputer ? <List.Item>{t("devices.connect_wifi")}</List.Item> : null}
            <List.Item>
              {t("devices.connect_scan")} <Text fw={600}>{address}</Text>
            </List.Item>
            <List.Item>
              {needsPassword
                ? t("devices.connect_sign_in_without")
                : t("devices.connect_sign_in", { names: signInNames(t, user) })}
            </List.Item>
          </List>
          {isOwnComputer ? (
            <Text size="sm" c="dimmed">
              {t("devices.connect_running")}
            </Text>
          ) : null}
          {user.is_superuser ? (
            <Anchor component={Link} to="/admin" hash={ADMIN_SECTIONS.users} size="sm">
              {t("devices.family")}
            </Anchor>
          ) : null}
        </Stack>
        <AddressCode address={address} />
      </Group>
    </SettingsCard>
  );
}
