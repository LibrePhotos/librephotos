import React from "react";
import { useTranslation } from "react-i18next";
import { PublicGalleryCard } from "./PublicGalleryCard";
import { PublicSharingDefaultsCard } from "./PublicSharingDefaultsCard";
import { SETTINGS_SECTIONS } from "./sectionIds";
import { SettingsArea } from "./SettingsArea";
import { SettingsSection } from "./SettingsSection";
import { SharePeopleNamesSwitch } from "./SharePeopleNamesSwitch";
import type { UserSettingsCardProps } from "./userSettingsCard";

const ADVANCED = [SETTINGS_SECTIONS.links];

type Props = UserSettingsCardProps & { changed: readonly string[] };

export function SharingArea({ changed, ...cardProps }: Props) {
  const { t } = useTranslation();
  return (
    <>
      <SettingsArea
        id={SETTINGS_SECTIONS.sharing}
        title={t("sidemenu.sharing")}
        advanced={{
          sections: ADVANCED,
          about: t("usersettings.sharing.about"),
          changed,
          children: (
            <SettingsSection id={SETTINGS_SECTIONS.links}>
              <PublicSharingDefaultsCard {...cardProps} />
            </SettingsSection>
          ),
        }}
      >
        <SharePeopleNamesSwitch {...cardProps} />
      </SettingsArea>
      <PublicGalleryCard {...cardProps} />
    </>
  );
}
