import { Select } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { LANGUAGE_OPTIONS } from "./languageOptions";

export function LanguageSelect() {
  const { t, i18n } = useTranslation();
  return (
    <Select
      label={t("settings.language")}
      description={t("usersettings.look.languagehint")}
      onChange={value => void i18n.changeLanguage(value ?? "en")}
      searchable
      allowDeselect={false}
      maxDropdownHeight={280}
      value={i18n.resolvedLanguage ?? "en"}
      data={LANGUAGE_OPTIONS.map(({ value, label }) => ({ value, label: t(label) }))}
    />
  );
}
