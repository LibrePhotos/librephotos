import React from "react";
import { useTranslation } from "react-i18next";
import { ConfirmModal } from "../modals/ConfirmModal";

type Props = Readonly<{
  opened: boolean;
  onClose: () => void;
  onConfirm: () => void;
  name: string;
  hasInside: boolean;
}>;

export function TagDeleteModal({ opened, onClose, onConfirm, name, hasInside }: Props) {
  const { t } = useTranslation();
  return (
    <ConfirmModal
      opened={opened}
      onClose={onClose}
      onConfirm={() => {
        onConfirm();
        onClose();
      }}
      title={t("tagalbum.deletequestion", { name })}
      message={t(hasInside ? "tagalbum.deletewithinside" : "tagalbum.deletekeepsphotos")}
      confirmLabel={t("tagalbum.deletetag")}
    />
  );
}
