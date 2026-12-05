import { Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useInstallation } from "./useInstallation";

export function AskingText() {
  const { t } = useTranslation();
  const { kind } = useInstallation();
  return (
    <>
      <Text size="sm">{kind === "macos" ? t("setup.asking_macos") : t("setup.asking_windows")}</Text>
      <Text size="sm">{t("setup.asking_limits")}</Text>
    </>
  );
}
