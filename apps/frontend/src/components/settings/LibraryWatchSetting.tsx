import { Alert, Stack, Switch } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { useGetSettingsQuery } from "../../api_client/settings/hooks";
import { useSiteSettingDraft } from "./useSiteSettingDraft";

export function LibraryWatchSetting() {
  const { t } = useTranslation();
  const { data: settings } = useGetSettingsQuery();
  const watch = useSiteSettingDraft(settings?.library_watch ?? false, value => ({ library_watch: value }));
  if (settings?.library_watch === undefined) return null;

  return (
    <Stack gap="xs">
      <Switch
        label={t("sitesettings.library_watch")}
        description={t("sitesettings.library_watch_description")}
        onChange={event => void watch.commit(event.currentTarget.checked)}
        checked={watch.value}
      />
      {watch.value && settings.library_watch_limited ? (
        <Alert color="orange" icon={<IconAlertTriangle />} title={t("sitesettings.library_watch_limited")}>
          {t("sitesettings.library_watch_limited_description")}
        </Alert>
      ) : null}
    </Stack>
  );
}
