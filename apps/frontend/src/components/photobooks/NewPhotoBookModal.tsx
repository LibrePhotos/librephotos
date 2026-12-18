import { Modal } from "@mantine/core";
import { useNavigate } from "@tanstack/react-router";
import React, { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { PageLoader } from "../common/PageLoader";
import type { BookSource } from "./bookSources";
import classes from "./NewPhotoBook.module.css";

const NewPhotoBookContent = lazy(async () => ({
  default: (await import("./NewPhotoBookContent")).NewPhotoBookContent,
}));

type Props = Readonly<{ opened: boolean; onClose: () => void; source: BookSource | null }>;

export function NewPhotoBookModal({ opened, onClose, source }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("photoBooks.new")}
      size={720}
      classNames={{ title: classes.modalTitle }}
    >
      {opened && (
        <Suspense fallback={<PageLoader />}>
          <NewPhotoBookContent
            source={source}
            onCancel={onClose}
            onCreated={bookId => {
              onClose();
              void navigate({ to: "/photo-books/$id", params: { id: bookId } });
            }}
          />
        </Suspense>
      )}
    </Modal>
  );
}
