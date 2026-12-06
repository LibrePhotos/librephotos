import type { DesktopApp } from "@librephotos/api-client";
import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useStartWithComputerMutation } from "../../api_client/server";
import { modalTitleStyles } from "../modals/modalTitleStyles";

type Props = Readonly<{ app: Pick<DesktopApp, "opens_with">; onAnswered: () => void }>;

export function StartWithComputerModal({ app, onAnswered }: Props) {
  const { t } = useTranslation();
  const { mutate, isPending } = useStartWithComputerMutation();
  const answer = (on: true | null) => mutate(on, { onSettled: onAnswered });
  return (
    <Modal styles={modalTitleStyles} opened centered onClose={() => answer(null)} title={t("desktopapp.start.title")}>
      <Stack>
        <Text size="sm">{t("desktopapp.start.text")}</Text>
        {app.opens_with === "applications" ? <Text size="sm">{t("desktopapp.start.dock")}</Text> : null}
        <Text size="xs" c="dimmed">
          {t("desktopapp.start.later")}
        </Text>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => answer(null)} disabled={isPending}>
            {t("desktopapp.start.no")}
          </Button>
          <Button onClick={() => answer(true)} loading={isPending} data-autofocus>
            {t("desktopapp.start.yes")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
