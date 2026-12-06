import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { modalTitleStyles } from "../modals/modalTitleStyles";
import { PhotoFolderPicker } from "./PhotoFolderPicker";
import { usePhotoFolder } from "./usePhotoFolder";

type Props = Readonly<{
  opened: boolean;
  onClose: () => void;
  isReplacing?: boolean;
}>;

function PhotoFolderForm({ onClose, isReplacing }: Omit<Props, "opened">) {
  const { t } = useTranslation();
  const photoFolder = usePhotoFolder(onClose);
  return (
    <Stack gap="md">
      <Text size="sm">{t("setup.folder_text")}</Text>
      {isReplacing && <Text size="sm">{t("usersettings.account.otherfolderkeeps")}</Text>}
      <PhotoFolderPicker photoFolder={photoFolder} />
      <Group justify="flex-end">
        <Button variant="light" onClick={onClose}>
          {t("cancel")}
        </Button>
        <Button onClick={photoFolder.save} disabled={!photoFolder.canSave} loading={photoFolder.isBusy}>
          {t("setup.folder_read")}
        </Button>
      </Group>
    </Stack>
  );
}

export function PhotoFolderModal({ opened, onClose, isReplacing = false }: Props) {
  const { t } = useTranslation();
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("setup.folder_title")}
      size={DIALOG_SIZE.lg}
      styles={modalTitleStyles}
    >
      <PhotoFolderForm onClose={onClose} isReplacing={isReplacing} />
    </Modal>
  );
}
