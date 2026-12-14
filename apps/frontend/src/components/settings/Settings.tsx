import { userKeys, type User } from "@librephotos/api-client";
import { Stack } from "@mantine/core";
import { useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAccessToken } from "../../api_client/auth";
import { useApplyDateRules } from "../../api_client/jobs/hooks";
import { useUserSettingDefaultsQuery } from "../../api_client/settings/hooks/useUserSettingDefaultsQuery";
import { useFetchUserSelfDetailsQuery } from "../../api_client/user/hooks";
import { PageHeader } from "../PageHeader";
import { SettingsPageFrame } from "../SettingsPageFrame";
import { useShowsSharing } from "../sharing/useShowsSharing";
import { AccountCard } from "./AccountCard";
import { changedSettings } from "./changedSettings";
import { InterfaceCard } from "./InterfaceCard";
import { PhotosArea } from "./PhotosArea";
import { RecognitionArea } from "./RecognitionArea";
import { SaveChangesDialog } from "./SaveChangesDialog";
import { SETTINGS_SECTIONS } from "./sectionIds";
import { SectionNav } from "./SectionNav";
import { SharingArea } from "./SharingArea";
import { useUserSettingsDraft } from "./useUserSettingsDraft";

export function Settings() {
  const { data: auth } = useAccessToken();
  const { data: userSelfDetails } = useFetchUserSelfDetailsQuery(auth?.access?.user_id.toString() ?? "");
  const draft = useUserSettingsDraft(userSelfDetails);
  const showsSharing = useShowsSharing();
  const editedUserDetails = draft.user;
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: defaults } = useUserSettingDefaultsQuery();
  // Saved date rules only apply to new scans: offer to apply them to the library too (#437).
  const [dateRulesSaved, setDateRulesSaved] = useState(false);
  const applyDateRules = useApplyDateRules();

  useEffect(() => {
    if (auth?.access?.user_id) {
      queryClient.invalidateQueries({ queryKey: userKeys.selfDetails() });
    }
  }, [auth?.access?.user_id, queryClient]);

  if (!userSelfDetails || !editedUserDetails) {
    return null;
  }

  const edit = (patch: Partial<User>) => draft.edit(user => ({ ...user, ...patch }));
  const cardProps = { user: editedUserDetails, onChange: edit };

  const changed = changedSettings(editedUserDetails, defaults);
  const changedLabels = (area: keyof typeof changed) => changed[area].map(label => t(label));

  const sections = [
    { id: SETTINGS_SECTIONS.interface, label: t("usersettings.look.title") },
    { id: SETTINGS_SECTIONS.account, label: t("usersettings.account.title") },
    { id: SETTINGS_SECTIONS.photos, label: t("usersettings.photos.title") },
    { id: SETTINGS_SECTIONS.recognition, label: t("usersettings.recognition.title") },
    ...(showsSharing ? [{ id: SETTINGS_SECTIONS.sharing, label: t("sidemenu.sharing") }] : []),
  ];

  return (
    <SettingsPageFrame withSectionNav header={<PageHeader title={t("settings.header")} />}>
      <SectionNav sections={sections}>
        <Stack>
          <InterfaceCard {...cardProps} />
          <AccountCard user={userSelfDetails} />
          <PhotosArea
            {...cardProps}
            saved={userSelfDetails}
            changed={changedLabels("photos")}
            dateRulesOffer={{
              shown: dateRulesSaved,
              onApply: applyDateRules.start,
              onClose: () => setDateRulesSaved(false),
            }}
          />
          <RecognitionArea {...cardProps} changed={changedLabels("recognition")} />
          {showsSharing && <SharingArea {...cardProps} changed={changedLabels("sharing")} />}
        </Stack>
      </SectionNav>
      {/* A refused save keeps the edits and the prompt, so the edits can be fixed. */}
      <SaveChangesDialog
        opened={draft.pending}
        saving={draft.saving}
        onSave={() => {
          const rulesChanged = editedUserDetails.datetime_rules !== userSelfDetails.datetime_rules;
          void draft.save().then(saved => {
            if (saved && rulesChanged) setDateRulesSaved(true);
          });
        }}
        onCancel={draft.discard}
      />
    </SettingsPageFrame>
  );
}
