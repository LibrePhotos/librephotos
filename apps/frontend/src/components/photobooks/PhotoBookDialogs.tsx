import { useDeletePhotoBookMutation, type PhotoBookSummary } from "@librephotos/api-client";
import { Button, Group, Modal, Stack, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import React from "react";
import { useTranslation } from "react-i18next";
import { MutationErrorAlert } from "../common/MutationErrorAlert";
import { ConfirmModal } from "../modals/ConfirmModal";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { makeBookTitleSchema, TITLE_MAX } from "./newBookForm";
import { useRenamePhotoBookMutation } from "./photoBookMutations";

type DialogProps = Readonly<{ book: PhotoBookSummary | null; onClose: () => void }>;

function RenameForm({ book, onClose }: Readonly<{ book: PhotoBookSummary; onClose: () => void }>) {
  const { t } = useTranslation();
  const rename = useRenamePhotoBookMutation();
  const form = useForm({
    initialValues: { title: book.title },
    validate: schemaResolver(makeBookTitleSchema(t), { sync: true }),
    transformValues: ({ title }) => ({ title: title.trim() }),
  });
  const unchanged = form.values.title.trim() === book.title;
  return (
    <form
      onSubmit={form.onSubmit(({ title }) => {
        rename.mutate({ bookId: book.id, title }, { onSuccess: onClose });
      })}
    >
      <Stack>
        <TextInput
          data-autofocus
          label={t("photoBooks.titleLabel")}
          maxLength={TITLE_MAX}
          {...form.getInputProps("title")}
          onFocus={event => event.currentTarget.select()}
        />
        {rename.isError && <MutationErrorAlert title={t("photoBooks.renameFailed")} error={rename.error} />}
        <Group justify="flex-end">
          <Button variant="light" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={unchanged} loading={rename.isPending}>
            {t("rename")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function RenamePhotoBookModal({ book, onClose }: DialogProps) {
  const { t } = useTranslation();
  return (
    <Modal size={DIALOG_SIZE.sm} opened={book !== null} onClose={onClose} title={t("photoBooks.rename")}>
      {book && <RenameForm key={book.id} book={book} onClose={onClose} />}
    </Modal>
  );
}

export function DeletePhotoBookModal({ book, onClose }: DialogProps) {
  const { t } = useTranslation();
  const remove = useDeletePhotoBookMutation();
  return (
    <ConfirmModal
      opened={book !== null}
      onClose={onClose}
      onConfirm={() => {
        if (book) remove.mutate(book.id, { onSuccess: onClose });
      }}
      title={t("photoBooks.deleteDialog.title")}
      message={t("photoBooks.deleteDialog.message", { title: book?.title ?? "" })}
      confirmLabel={t("photoBooks.delete")}
      loading={remove.isPending}
    />
  );
}
