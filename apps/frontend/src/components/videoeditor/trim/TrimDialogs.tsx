import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { ConfirmModal } from "../../modals/ConfirmModal";
import { DIALOG_SIZE } from "../../modals/dialogSize";
import { modalTitleStyles } from "../../modals/modalTitleStyles";

type UnsavedProps = Readonly<{
  opened: boolean;
  onKeep: () => void;
  onDiscard: () => void;
  onSave: () => void;
  saving: boolean;
}>;

export function UnsavedTrimModal({ opened, onKeep, onDiscard, onSave, saving }: UnsavedProps) {
  const { t } = useTranslation();
  return (
    <Modal
      size={DIALOG_SIZE.sm}
      styles={modalTitleStyles}
      zIndex={1500}
      opened={opened}
      onClose={onKeep}
      title={t("editor.unsaved.title")}
      closeOnClickOutside={!saving}
      closeOnEscape={!saving}
      withCloseButton={!saving}
    >
      <Stack gap="sm">
        <Text size="sm">{t("trim.unsaved")}</Text>
        <Group justify="flex-end" gap="xs" wrap="wrap">
          <Button variant="subtle" color="red" onClick={onDiscard} disabled={saving}>
            {t("editor.unsaved.discard")}
          </Button>
          <Button variant="light" onClick={onKeep} disabled={saving} data-autofocus>
            {t("editor.unsaved.keep")}
          </Button>
          <Button onClick={onSave} loading={saving}>
            {t("editor.save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

type ConfirmProps = Readonly<{ opened: boolean; onClose: () => void; onConfirm: () => void; loading?: boolean }>;

type ConflictProps = Readonly<{ opened: boolean; onLoad: () => void; onReplace: () => void; loading: boolean }>;

export function TrimConflictModal({ opened, onLoad, onReplace, loading }: ConflictProps) {
  const { t } = useTranslation();
  return (
    <Modal
      size={DIALOG_SIZE.sm}
      styles={modalTitleStyles}
      zIndex={1500}
      opened={opened}
      onClose={() => undefined}
      title={t("trim.elsewhere.title")}
      closeOnClickOutside={false}
      closeOnEscape={false}
      withCloseButton={false}
    >
      <Stack gap="sm">
        <Text size="sm">{t("trim.elsewhere.message")}</Text>
        <Group justify="flex-end" gap="xs" wrap="wrap">
          <Button variant="default" loading={loading} onClick={onLoad} data-autofocus>
            {t("trim.elsewhere.load")}
          </Button>
          <Button disabled={loading} onClick={onReplace}>
            {t("editor.editedElsewhere.confirm")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export function RevertTrimModal({ opened, onClose, onConfirm, loading }: ConfirmProps) {
  const { t } = useTranslation();
  return (
    <ConfirmModal
      opened={opened}
      onClose={onClose}
      onConfirm={onConfirm}
      title={t("trim.revertDialog.title")}
      message={t("trim.revertDialog.message")}
      confirmLabel={t("trim.revertShort")}
      confirmColor="brand"
      loading={loading}
    />
  );
}
