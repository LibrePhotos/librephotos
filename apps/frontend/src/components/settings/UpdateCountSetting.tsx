import { Switch } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useGetSettingsQuery } from "../../api_client/settings/hooks";
import { useSaveSiteSettings } from "./useSaveSiteSettings";

export function UpdateCountSetting() {
  const { t } = useTranslation();
  const { data: settings } = useGetSettingsQuery();
  const save = useSaveSiteSettings();
  if (settings?.update_check_count === undefined) return null;
  const unavailable = settings.update_check_count_locked === true || settings.update_check !== true;
  const checked = settings.update_check_count && !unavailable;
  return (
    <Switch
      label={t("sitesettings.updatecount")}
      description={t(unavailable ? "sitesettings.updatecount_unavailable" : "sitesettings.updatecount_description")}
      checked={checked}
      disabled={unavailable}
      onChange={() => save({ update_check_count: !checked })}
    />
  );
}
