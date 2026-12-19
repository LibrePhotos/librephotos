import { Button, Stack, Text, Title, UnstyledButton } from "@mantine/core";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import React, { useId, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFormatLocale } from "../../hooks/useFormatLocale";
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
  const { t } = useTranslation();
  const locale = useFormatLocale();
  if (labels.length === 0) return null;
  return (
    <Text size="sm" fw={500} c="bright" component="span" display="block">
      {t("usersettings.changed", { settings: listWords(labels, locale) })}
    </Text>
  );
}

function Advanced({ sections, about, changed, children }: AdvancedPart) {
  const { t } = useTranslation();
  const partId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const { opened, toggle } = useAdvancedPart(sections);
  const hide = () => {
    toggle();
    toggleRef.current?.focus();
  };
  return (
    <>
      <UnstyledButton
        ref={toggleRef}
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
            {about}
          </Text>
          <ChangedSettings labels={changed} />
        </span>
      </UnstyledButton>
      {opened && (
        <div id={partId} className={classes.advanced}>
          {children}
          <Button
            variant="default"
            className={classes.hide}
            leftSection={<IconChevronUp size={ICON_SIZE.inline} />}
            onClick={hide}
          >
            {t("usersettings.hideadvanced")}
          </Button>
        </div>
      )}
    </>
  );
}

export function SettingsArea({ id, title, children, advanced }: Props) {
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
        {advanced && <Advanced {...advanced} />}
      </SettingsCard>
    </SettingsSection>
  );
}
