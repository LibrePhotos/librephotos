import type { OpenedWindow } from "@librephotos/api-client";
import { Text } from "@mantine/core";
import type { TFunction } from "i18next";
import React from "react";
import { useTranslation } from "react-i18next";
import type { useOpenOwnWindowMutation } from "../../api_client/auth";
import { useInstallation } from "../setup/useInstallation";
import { ChangePasswordLink } from "./ChangePasswordLink";

type Props = Readonly<{ open: ReturnType<typeof useOpenOwnWindowMutation> }>;

function textFor(t: TFunction, answer: OpenedWindow["answer"], isMac: boolean): string {
  switch (answer) {
    case "opened":
      return t("ownwindow.opened");
    case "cancelled":
      return t("ownwindow.cancelled");
    case "busy":
      return t("ownwindow.busy");
    case "unavailable":
      return isMac ? t("ownwindow.unavailable_macos") : t("ownwindow.unavailable_windows");
    case "not_opened":
      return t("ownwindow.not_opened");
  }
}

export function OwnWindowAnswer({ open }: Props) {
  const { t } = useTranslation();
  const isMac = useInstallation().kind === "macos";
  const isAsking = open.isPending && open.variables === "password";
  if (open.isIdle || (open.isPending && !isAsking)) return null;
  return (
    <Text size="sm" ta="center" role="status">
      {isAsking
        ? t(isMac ? "ownwindow.asking_macos" : "ownwindow.asking_windows")
        : textFor(t, open.data?.answer ?? "not_opened", isMac)}
      {(open.data?.answer === "unavailable" || open.data?.answer === "cancelled") && (
        <>
          {" "}
          <ChangePasswordLink />
        </>
      )}
    </Text>
  );
}
