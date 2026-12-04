import { Anchor, Stack, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useOpenOwnWindowMutation } from "../../api_client/auth";
import { DOCUMENTATION_LINK } from "../../uiConstants";
import { OwnWindowAnswer } from "./OwnWindowAnswer";

const CHANGE_PASSWORD_DOCS = "/docs/user-guide/managing-users#change-admin-password";

export type ForgottenPasswordPlace = "here" | "other_device" | "server";

type Props = Readonly<{ place: ForgottenPasswordPlace }>;

function NewPasswordHere() {
  const { t } = useTranslation();
  const open = useOpenOwnWindowMutation();
  return (
    <Stack gap="xs">
      <Text size="sm" ta="center">
        {t("ownwindow.forgotten")}{" "}
        <Anchor component="button" type="button" inherit onClick={() => open.mutate("password")}>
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
          {t("ownwindow.forgotten_server")}{" "}
          <Anchor inherit href={DOCUMENTATION_LINK + CHANGE_PASSWORD_DOCS} target="_blank" rel="noreferrer">
            {t("ownwindow.forgotten_server_link")}
          </Anchor>
        </>
      )}
    </Text>
  );
}
