import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { IconPower } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { modalTitleStyles } from "../modals/modalTitleStyles";

export type QuitReason = "working" | "uploading";

type Props = Readonly<{
  opened: boolean;
  onClose: () => void;
  onConfirm: () => void;
  quitting: boolean;
  reason: QuitReason;
}>;

export function QuitDesktopAppModal({ opened, onClose, onConfirm, quitting, reason }: Props) {
  const { t } = useTranslation();
  return (
    <Modal styles={modalTitleStyles} opened={opened} centered onClose={onClose} title={t("desktopapp.ask.title")}>
      <Stack>
        <Text size="sm">{t(`desktopapp.ask.${reason}`)}</Text>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={onClose} data-autofocus>
            {t("desktopapp.ask.keep")}
          </Button>
          <Button leftSection={<IconPower size={16} />} onClick={onConfirm} loading={quitting}>
            {t("desktopapp.quit")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
