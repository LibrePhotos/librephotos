import { PhotoLabelsMode } from "@librephotos/api-client";
import { Input, SegmentedControl } from "@mantine/core";
import React, { useId } from "react";
import { useTranslation } from "react-i18next";

type Props = Readonly<{
  mode: PhotoLabelsMode | undefined;
  onChange: (patch: { photo_labels: PhotoLabelsMode }) => void;
}>;

export function PhotoLabelsField({ mode, onChange }: Props) {
  const { t } = useTranslation();
  const labelId = useId();
  return (
    <Input.Wrapper
      label={t("usersettings.photos.labels")}
      description={t("usersettings.photos.labelshint")}
      labelElement="div"
      labelProps={{ id: labelId }}
    >
      <SegmentedControl<PhotoLabelsMode>
        mt="xs"
        aria-labelledby={labelId}
        value={mode ?? "auto"}
        onChange={value => onChange({ photo_labels: value })}
        data={PhotoLabelsMode.options.map(option => ({
          value: option,
          label: t(`usersettings.photos.labelsoptions.${option}`),
        }))}
      />
    </Input.Wrapper>
  );
}
