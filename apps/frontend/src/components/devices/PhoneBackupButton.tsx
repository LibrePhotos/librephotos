import { ActionIcon, Tooltip } from "@mantine/core";
import { IconDeviceMobileUp } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { useDemoSite } from "../demo/useDemoSite";
import { useCanUpload } from "../upload/useCanUpload";

export function PhoneBackupButton() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const demo = useDemoSite();
  const uploadsOff = useCanUpload() === "off";

  if (demo || (uploadsOff && !user?.is_superuser)) return null;

  return (
    <Tooltip label={t("devices.backup_title")}>
      <ActionIcon
        component={Link}
        to="/devices"
        variant="light"
        size={36}
        radius="xl"
        aria-label={t("devices.backup_title")}
      >
        <IconDeviceMobileUp size={20} stroke={1.75} />
      </ActionIcon>
    </Tooltip>
  );
}
