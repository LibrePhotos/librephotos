import type { Installation } from "@librephotos/api-client";
import { Text, type TextProps } from "@mantine/core";
import type { TFunction } from "i18next";
import React from "react";
import { useTranslation } from "react-i18next";
import type { OwnerCheckRefusal } from "../../api_client/ownerCheck";
import { useInstallation } from "../setup/useInstallation";
import { ChangePasswordLink } from "./ChangePasswordLink";

type Props = Readonly<{
  isAsking: boolean;
  refusal: OwnerCheckRefusal | null;
  namesCommand?: boolean;
}> &
  TextProps;

type Texts = Readonly<{ asking: string; command: string } & Record<OwnerCheckRefusal, string>>;

const systemOf = (kind: Installation) => (kind === "macos" || kind === "linux" ? kind : "windows");

const textsFor = (t: TFunction, kind: Installation): Texts => ({
  asking: t(`ownwindow.asking_${systemOf(kind)}`),
  command: t(`ownwindow.command_${systemOf(kind)}`),
  cancelled: t("ownwindow.cancelled"),
  busy: t("ownwindow.busy"),
  unavailable: t(`ownwindow.unavailable_${systemOf(kind)}`),
});

export function OwnerCheckStatus({ isAsking, refusal, namesCommand = false, ...rest }: Props) {
  const { t } = useTranslation();
  const texts = textsFor(t, useInstallation().kind);
  if (!isAsking && refusal === null) return null;
  return (
    <Text size="sm" role="status" {...rest}>
      {isAsking || refusal === null ? texts.asking : texts[refusal]}
      {!isAsking && namesCommand && refusal !== "busy" && (
        <>
          {" "}
          {refusal === "cancelled" ? t("ownwindow.cancelled_command") : texts.command} <ChangePasswordLink />
        </>
      )}
    </Text>
  );
}
