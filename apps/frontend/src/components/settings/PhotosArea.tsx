import type { User } from "@librephotos/api-client";
import React from "react";
import { useTranslation } from "react-i18next";
import { ApplyDateRulesOffer } from "./ApplyDateRulesOffer";
import { ConfigBurstDetection } from "./ConfigBurstDetection";
import { ConfigDateTime } from "./ConfigDateTime";
import { DuplicateDetectionCard } from "./DuplicateDetectionCard";
import { ExperimentalOptionsCard } from "./ExperimentalOptionsCard";
import { MetadataOptionsCard } from "./MetadataOptionsCard";
import { PhotoLabelsField } from "./PhotoLabelsField";
import { RatingStyleField } from "./RatingStyleField";
import { RightsDefaultCard } from "./RightsDefaultCard";
import { SETTINGS_SECTIONS } from "./sectionIds";
import { SettingsArea } from "./SettingsArea";
import { SettingsPart } from "./SettingsPart";
import { SettingsSection } from "./SettingsSection";
import type { UserSettingsCardProps } from "./userSettingsCard";

const ADVANCED = [
  SETTINGS_SECTIONS.metadata,
  SETTINGS_SECTIONS.datetime,
  SETTINGS_SECTIONS.burst,
  SETTINGS_SECTIONS.duplicates,
  SETTINGS_SECTIONS.experimental,
];

type Props = UserSettingsCardProps & {
  saved: User;
  changed: readonly string[];
  dateRulesOffer: Readonly<{ shown: boolean; onApply: () => void; onClose: () => void }>;
};

export function PhotosArea({ user, onChange, saved, changed, dateRulesOffer }: Props) {
  const { t } = useTranslation();
  const cardProps = { user, onChange };
  return (
    <SettingsArea
      id={SETTINGS_SECTIONS.photos}
      title={t("usersettings.photos.title")}
      advanced={{
        sections: ADVANCED,
        about: t("usersettings.photos.about"),
        changed,
        children: (
          <>
            <SettingsSection id={SETTINGS_SECTIONS.metadata}>
              <MetadataOptionsCard {...cardProps} saved={saved} />
              <RightsDefaultCard {...cardProps} saved={saved} />
            </SettingsSection>
            <SettingsSection id={SETTINGS_SECTIONS.datetime}>
              <SettingsPart>
                <ConfigDateTime
                  value={user.datetime_rules}
                  onChange={value => onChange({ datetime_rules: value || "[]" })}
                  notice={
                    dateRulesOffer.shown && (
                      <ApplyDateRulesOffer onApply={dateRulesOffer.onApply} onClose={dateRulesOffer.onClose} />
                    )
                  }
                />
              </SettingsPart>
            </SettingsSection>
            <SettingsSection id={SETTINGS_SECTIONS.burst}>
              <SettingsPart>
                <ConfigBurstDetection
                  value={user.burst_detection_rules}
                  onChange={value => onChange({ burst_detection_rules: value })}
                />
              </SettingsPart>
            </SettingsSection>
            <SettingsSection id={SETTINGS_SECTIONS.duplicates}>
              <DuplicateDetectionCard {...cardProps} />
            </SettingsSection>
            <SettingsSection id={SETTINGS_SECTIONS.experimental}>
              <ExperimentalOptionsCard {...cardProps} />
            </SettingsSection>
          </>
        ),
      }}
    >
      <RatingStyleField {...cardProps} />
      <PhotoLabelsField mode={cardProps.user.photo_labels} onChange={cardProps.onChange} />
    </SettingsArea>
  );
}
