import { Select, Switch } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { ColorSchemeField } from "./ColorSchemeField";
import { LanguageSelect } from "./LanguageSelect";
import { SETTINGS_SECTIONS } from "./sectionIds";
import { SettingsArea } from "./SettingsArea";
import type { UserSettingsCardProps } from "./userSettingsCard";

const SLIDESHOW_INTERVALS = [3, 5, 10, 15, 30];

export function InterfaceCard({ user, onChange }: UserSettingsCardProps) {
  const { t } = useTranslation();

  return (
    <SettingsArea id={SETTINGS_SECTIONS.interface} title={t("usersettings.look.title")}>
      <LanguageSelect />
      <ColorSchemeField />
      <Select
        label={t("usersettings.look.slideshow")}
        value={(user.slideshow_interval ?? 5).toString()}
        allowDeselect={false}
        onChange={value => onChange({ slideshow_interval: parseInt(value || "5", 10) })}
        data={SLIDESHOW_INTERVALS.map(seconds => ({
          value: seconds.toString(),
          label: t("settings.slideshowseconds", { count: seconds }),
        }))}
      />
      {user.show_whats_new === undefined ? null : (
        <Switch
          label={t("settings.showwhatsnew")}
          description={t("settings.showwhatsnewdesc")}
          checked={user.show_whats_new}
          onChange={event => onChange({ show_whats_new: event.currentTarget.checked })}
        />
      )}
      {user.show_memories_in_timeline === undefined ? null : (
        <Switch
          label={t("settings.showmemoriesintimeline")}
          description={t("settings.showmemoriesintimelinedesc")}
          checked={user.show_memories_in_timeline}
          onChange={event => onChange({ show_memories_in_timeline: event.currentTarget.checked })}
        />
      )}
    </SettingsArea>
  );
}
