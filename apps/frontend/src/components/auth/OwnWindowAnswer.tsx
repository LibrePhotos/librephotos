import { Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import type { useOpenOwnWindowMutation } from "../../api_client/auth";
import { OwnerCheckStatus } from "./OwnerCheckStatus";

type Props = Readonly<{ open: ReturnType<typeof useOpenOwnWindowMutation> }>;

export function OwnWindowAnswer({ open }: Props) {
  const { t } = useTranslation();
  if (open.isIdle) return null;
  if (open.isPending) return <OwnerCheckStatus ta="center" isAsking={open.variables === "password"} refusal={null} />;
  const answer = open.data?.answer ?? "not_opened";
  if (answer !== "opened" && answer !== "not_opened") {
    return <OwnerCheckStatus ta="center" isAsking={false} refusal={answer} namesCommand />;
  }
  return (
    <Text size="sm" ta="center" role="status">
      {answer === "opened" ? t("ownwindow.opened") : t("ownwindow.not_opened")}
    </Text>
  );
}
