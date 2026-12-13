import { Button, Group, Modal, Stack, Text, type ModalProps } from "@mantine/core";
import type { ReactNode } from "react";
import { useT } from "../i18n";

export const DIALOG_SIZE = { sm: 400, md: 520, lg: 640 } as const;

const DIALOG_LAYER = 1500;

export const modalTitleStyles: ModalProps["styles"] = {
  title: { fontSize: "var(--mantine-font-size-lg)", fontWeight: 700, lineHeight: 1.35 },
  close: { width: 32, height: 32, minWidth: 32, minHeight: 32 },
};

type Props = Readonly<{
  opened: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  loading?: boolean;
}>;

export function ConfirmModal({ opened, onClose, onConfirm, title, message, confirmLabel, cancelLabel, loading = false }: Props) {
  const t = useT();
  return (
    <Modal
      size={DIALOG_SIZE.sm}
      styles={modalTitleStyles}
      zIndex={DIALOG_LAYER}
      opened={opened}
      onClose={onClose}
      title={title}
      closeOnClickOutside={!loading}
      closeOnEscape={!loading}
      withCloseButton={!loading}
    >
      <Stack gap="sm">
        <Text size="sm">{message}</Text>
        <Group justify="flex-end" gap="sm" mt="xs">
          <Button variant="light" onClick={onClose} disabled={loading} data-autofocus>
            {cancelLabel ?? t("cancel")}
          </Button>
          <Button color="red" onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
