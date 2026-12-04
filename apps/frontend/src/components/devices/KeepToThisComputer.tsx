import { Button, Group, Stack, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useSaveOtherDevicesMutation } from "../../api_client/auth";
import { SettingsCard } from "../settings/SettingsCard";

export function KeepToThisComputer() {
  const { t } = useTranslation();
  const save = useSaveOtherDevicesMutation();
  return (
    <SettingsCard>
      <Stack>
        <Text>{t("devices.close_text")}</Text>
        <Text>{t("devices.close_before")}</Text>
        <Group>
          <Button variant="default" loading={save.isPending} onClick={() => save.mutate({ allow: false })}>
            {t("devices.close")}
          </Button>
        </Group>
      </Stack>
    </SettingsCard>
  );
}
