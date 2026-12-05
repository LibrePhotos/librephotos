import type { MantineColorScheme } from "@mantine/core";
import { Input, SegmentedControl, useMantineColorScheme } from "@mantine/core";
import React, { useId } from "react";
import { useTranslation } from "react-i18next";

export function ColorSchemeField() {
  const { t } = useTranslation();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const labelId = useId();
  return (
    <Input.Wrapper
      label={t("usersettings.look.scheme")}
      description={t("usersettings.look.schemehint")}
      labelElement="div"
      labelProps={{ id: labelId }}
    >
      <SegmentedControl<MantineColorScheme>
        mt="xs"
        aria-labelledby={labelId}
        value={colorScheme}
        onChange={setColorScheme}
        data={[
          { value: "light", label: t("settings.colorscheme.light") },
          { value: "dark", label: t("settings.colorscheme.dark") },
          { value: "auto", label: t("usersettings.look.schemeauto") },
        ]}
      />
    </Input.Wrapper>
  );
}
