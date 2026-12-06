import { Stack, Text, Title, UnstyledButton } from "@mantine/core";
import { IconChevronDown } from "@tabler/icons-react";
import React, { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { listWords } from "../../util/listWords";
import classes from "./SettingsArea.module.css";
import { SettingsCard } from "./SettingsCard";
import { SectionLink, SettingsSection } from "./SettingsSection";
import { useAdvancedPart } from "./useAdvancedPart";

type AdvancedPart = Readonly<{
  sections: readonly string[];
  about: string;
  changed: readonly string[];
  children: ReactNode;
}>;

type Props = Readonly<{
  id: string;
  title: string;
  children: ReactNode;
  advanced?: AdvancedPart;
}>;

function ChangedSettings({ labels }: Readonly<{ labels: readonly string[] }>) {
  const { t, i18n } = useTranslation();
  if (labels.length === 0) return null;
  return (
    <Text size="sm" fw={500} c="bright" component="span" display="block">
      {t("usersettings.changed", { settings: listWords(labels, i18n.language) })}
    </Text>
  );
}

export function SettingsArea({ id, title, children, advanced }: Props) {
  const { t } = useTranslation();
  const partId = useId();
  const { opened, toggle } = useAdvancedPart(advanced?.sections ?? []);
  return (
    <SettingsSection id={id}>
      <SettingsCard>
        <Title order={4} mb="md">
          {title}
          <SectionLink />
        </Title>
        <Stack gap="md" align="flex-start">
          {children}
        </Stack>
        {advanced && (
          <UnstyledButton
            className={classes.toggle}
            onClick={toggle}
            aria-expanded={opened}
            aria-controls={opened ? partId : undefined}
          >
            <IconChevronDown size={ICON_SIZE.inline} className={classes.chevron} data-open={opened || undefined} />
            <span>
              <Text size="sm" fw={600} component="span" display="block">
                {t("usersettings.advanced")}
              </Text>
              <Text size="sm" c="dimmed" component="span" display="block">
                {advanced.about}
              </Text>
              <ChangedSettings labels={advanced.changed} />
            </span>
          </UnstyledButton>
        )}
      </SettingsCard>
      {advanced && opened && <Stack id={partId}>{advanced.children}</Stack>}
    </SettingsSection>
  );
}
