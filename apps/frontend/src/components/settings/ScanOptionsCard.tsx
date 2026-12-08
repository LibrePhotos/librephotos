import { Flex, Group, Radio, Title } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { SettingsPart } from "./SettingsPart";
import { SectionLink } from "./SettingsSection";
import type { UserSettingsCardProps } from "./userSettingsCard";

export function ScanOptionsCard({ user, onChange }: UserSettingsCardProps) {
  const { t } = useTranslation();

  return (
    <SettingsPart>
      <Title order={5} mb={16}>
        {t("usersettings.recognition.thingsandsearch")}
        <SectionLink />
      </Title>
      <Flex align="flex-start" direction="column" gap="md">
        <Radio.Group
          label={t("usersettings.recognition.things")}
          description={t("usersettings.recognition.thingshint")}
          value={user.confidence?.toString() || "0"}
          onChange={value => onChange({ confidence: parseFloat(value) || 0 })}
        >
          <Group mt="xs">
            <Radio value="0.5" label={t("usersettings.recognition.thingschoices.sure")} />
            <Radio value="0.1" label={t("usersettings.recognition.thingschoices.standard")} />
            <Radio value="0.05" label={t("usersettings.recognition.thingschoices.more")} />
            <Radio value="0" label={t("usersettings.recognition.thingschoices.all")} />
          </Group>
        </Radio.Group>
        <Radio.Group
          label={t("usersettings.recognition.lookalikes")}
          description={t("usersettings.recognition.lookalikeshint")}
          value={user.semantic_search_topk?.toString()}
          onChange={value => onChange({ semantic_search_topk: parseInt(value, 10) || 0 })}
        >
          <Group mt="xs">
            {[100, 50, 10].map(most => (
              <Radio
                key={most}
                value={most.toString()}
                label={t("usersettings.recognition.lookalikeschoices.upto", { number: most })}
              />
            ))}
            <Radio value="0" label={t("usersettings.recognition.lookalikeschoices.none")} />
          </Group>
        </Radio.Group>
      </Flex>
    </SettingsPart>
  );
}
