import { Switch } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useDesktopAppQuery, useStartWithComputerMutation } from "../../api_client/server";

export function StartWithComputerSetting() {
  const { t } = useTranslation();
  const { data: app } = useDesktopAppQuery({ enabled: true, fresh: true });
  const { mutate, isPending } = useStartWithComputerMutation();
  const on = app?.starts_with_computer ?? null;
  if (on === null) return null;
  return (
    <Switch
      label={t("desktopapp.start.setting")}
      description={t("desktopapp.start.text")}
      checked={on}
      disabled={isPending}
      onChange={() => mutate(!on)}
    />
  );
}
