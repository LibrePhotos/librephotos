import { Anchor, Text } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { FACES_SEARCH_DEFAULTS } from "../facedashboard/facesTab";
import { CaptionContextCard } from "./CaptionContextCard";
import { FaceOptionsCard } from "./FaceOptionsCard";
import { ScanOptionsCard } from "./ScanOptionsCard";
import { SETTINGS_SECTIONS } from "./sectionIds";
import { SettingsArea } from "./SettingsArea";
import { SettingsSection } from "./SettingsSection";
import type { UserSettingsCardProps } from "./userSettingsCard";

const ADVANCED = [SETTINGS_SECTIONS.scan, SETTINGS_SECTIONS.faces, SETTINGS_SECTIONS.captions];

type Props = UserSettingsCardProps & { changed: readonly string[] };

export function RecognitionArea({ changed, ...cardProps }: Props) {
  const { t } = useTranslation();
  return (
    <SettingsArea
      id={SETTINGS_SECTIONS.recognition}
      title={t("usersettings.recognition.title")}
      advanced={{
        sections: ADVANCED,
        about: t("usersettings.recognition.about"),
        changed,
        children: (
          <>
            <SettingsSection id={SETTINGS_SECTIONS.scan}>
              <ScanOptionsCard {...cardProps} />
            </SettingsSection>
            <SettingsSection id={SETTINGS_SECTIONS.faces}>
              <FaceOptionsCard {...cardProps} />
            </SettingsSection>
            <SettingsSection id={SETTINGS_SECTIONS.captions}>
              <CaptionContextCard {...cardProps} />
            </SettingsSection>
          </>
        ),
      }}
    >
      <Text size="sm">
        {t("usersettings.recognition.text")}{" "}
        <Anchor size="sm" renderRoot={props => <Link {...props} to="/faces" search={FACES_SEARCH_DEFAULTS} />}>
          {t("usersettings.recognition.namepeople")}
        </Anchor>
      </Text>
    </SettingsArea>
  );
}
