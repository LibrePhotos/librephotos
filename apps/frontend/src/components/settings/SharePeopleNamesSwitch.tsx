import { Switch } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import type { UserSettingsCardProps } from "./userSettingsCard";

export function SharePeopleNamesSwitch({ user, onChange }: UserSettingsCardProps) {
  const { t } = useTranslation();
  return (
    <Switch
      label={t("settings.sharepeoplenames")}
      description={t("usersettings.sharing.nameshint")}
      checked={user.share_people_names ?? false}
      onChange={event => onChange({ share_people_names: event.currentTarget.checked })}
    />
  );
}
