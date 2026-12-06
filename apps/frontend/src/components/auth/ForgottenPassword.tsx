import { Anchor, Stack, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useOpenOwnWindowMutation } from "../../api_client/auth";
import { ChangePasswordLink } from "./ChangePasswordLink";
import { OwnWindowAnswer } from "./OwnWindowAnswer";

export type ForgottenPasswordPlace = "here" | "other_device" | "server";

type Props = Readonly<{ place: ForgottenPasswordPlace }>;

function NewPasswordHere() {
  const { t } = useTranslation();
  const open = useOpenOwnWindowMutation();
  return (
    <Stack gap="xs">
      <Text size="sm" ta="center">
        {t("ownwindow.forgotten")}{" "}
        <Anchor
          component="button"
          type="button"
          inherit
          disabled={open.isPending}
          onClick={() => open.mutate("password")}
        >
          {t("ownwindow.forgotten_here")}
        </Anchor>
      </Text>
      <OwnWindowAnswer open={open} />
    </Stack>
  );
}

export function ForgottenPassword({ place }: Props) {
  const { t } = useTranslation();
  if (place === "here") return <NewPasswordHere />;
  return (
    <Text size="sm" ta="center" c="dimmed">
      {t("ownwindow.forgotten")}{" "}
      {place === "other_device" ? (
        t("ownwindow.forgotten_other_device")
      ) : (
        <>
          {t("ownwindow.forgotten_server")} <ChangePasswordLink />
        </>
      )}
    </Text>
  );
}
