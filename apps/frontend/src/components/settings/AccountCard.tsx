import type { User } from "@librephotos/api-client";
import { Anchor, Input, Text } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { PhotoFolderRow } from "./PhotoFolderRow";
import { SETTINGS_SECTIONS } from "./sectionIds";
import { SettingsArea } from "./SettingsArea";

type Props = Readonly<{ user: User }>;

export function AccountCard({ user }: Props) {
  const { t } = useTranslation();
  return (
    <SettingsArea id={SETTINGS_SECTIONS.account} title={t("usersettings.account.title")}>
      <Text size="sm">
        {t("usersettings.account.profile")}{" "}
        <Anchor component={Link} to="/profile" size="sm">
          {t("usersettings.account.openprofile")}
        </Anchor>
      </Text>
      {user.is_superuser ? (
        <PhotoFolderRow user={user} />
      ) : (
        <Input.Wrapper label={t("directorypicker.photofolder")} labelElement="div">
          <Text size="sm">
            {t(user.scan_directory ? "usersettings.account.folderfromadmin" : "usersettings.account.nofolderfromadmin")}
          </Text>
        </Input.Wrapper>
      )}
    </SettingsArea>
  );
}
