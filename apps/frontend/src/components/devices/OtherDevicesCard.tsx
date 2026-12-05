import { Button, Group, Text, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard } from "../settings/SettingsCard";
import { SectionLink } from "../settings/SettingsSection";

export function OtherDevicesCard() {
  const { t } = useTranslation();
  return (
    <SettingsCard>
      <Group justify="space-between" gap="md">
        <div>
          <Title order={4}>
            {t("devices.title")}
            <SectionLink />
          </Title>
          <Text size="sm" c="dimmed">
            {t("devices.card_text")}
          </Text>
        </div>
        <Button component={Link} to="/devices" variant="light">
          {t("devices.card_open")}
        </Button>
      </Group>
    </SettingsCard>
  );
}
