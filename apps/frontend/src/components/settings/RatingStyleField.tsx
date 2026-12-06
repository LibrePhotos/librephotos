import { RatingMode } from "@librephotos/api-client";
import { Input, SegmentedControl } from "@mantine/core";
import React, { useId } from "react";
import { useTranslation } from "react-i18next";
import type { UserSettingsCardProps } from "./userSettingsCard";

export function RatingStyleField({ user, onChange }: UserSettingsCardProps) {
  const { t } = useTranslation();
  const labelId = useId();
  return (
    <Input.Wrapper
      label={t("usersettings.photos.rating")}
      description={t(`usersettings.photos.ratinghint.${user.rating_mode}`, { stars: user.favorite_min_rating })}
      labelElement="div"
      labelProps={{ id: labelId }}
    >
      <SegmentedControl<RatingMode>
        mt="xs"
        aria-labelledby={labelId}
        value={user.rating_mode}
        onChange={value => onChange({ rating_mode: value })}
        data={RatingMode.options.map(mode => ({ value: mode, label: t(`settings.ratingstyleoptions.${mode}`) }))}
      />
    </Input.Wrapper>
  );
}
