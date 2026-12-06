import { Anchor } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { DOCUMENTATION_LINK } from "../../uiConstants";

const CHANGE_PASSWORD_DOCS = "/docs/user-guide/managing-users#change-admin-password";

export function ChangePasswordLink() {
  const { t } = useTranslation();
  return (
    <Anchor inherit href={DOCUMENTATION_LINK + CHANGE_PASSWORD_DOCS} target="_blank" rel="noreferrer">
      {t("ownwindow.forgotten_server_link")}
    </Anchor>
  );
}
