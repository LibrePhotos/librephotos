import { Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import type { useOpenOwnWindowMutation } from "../../api_client/auth";

type Props = Readonly<{ open: ReturnType<typeof useOpenOwnWindowMutation> }>;

export function OwnWindowAnswer({ open }: Props) {
  const { t } = useTranslation();
  if (open.isIdle || open.isPending) return null;
  return (
    <Text size="sm" ta="center" role="status">
      {open.data?.opened ? t("ownwindow.opened") : t("ownwindow.not_opened")}
    </Text>
  );
}
