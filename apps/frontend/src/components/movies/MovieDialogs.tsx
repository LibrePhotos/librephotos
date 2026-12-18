import { useDeleteMovieMutation, type MovieSummary } from "@librephotos/api-client";
import { Button, Group, Modal, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import React from "react";
import { useTranslation } from "react-i18next";
import { MutationErrorAlert } from "../common/MutationErrorAlert";
import { ConfirmModal } from "../modals/ConfirmModal";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { useRenameMovieMutation } from "./movieMutations";

const TITLE_MAX = 200;

type DialogProps = Readonly<{ movie: MovieSummary | null; onClose: () => void }>;

function RenameForm({ movie, onClose }: Readonly<{ movie: MovieSummary; onClose: () => void }>) {
  const { t } = useTranslation();
  const rename = useRenameMovieMutation();
  const form = useForm({
    initialValues: { title: movie.title },
    transformValues: ({ title }) => ({ title: title.trim() }),
  });
  const trimmed = form.values.title.trim();
  const valid = trimmed.length > 0 && trimmed.length <= TITLE_MAX;
  return (
    <form
      onSubmit={form.onSubmit(({ title }) => {
        if (title.length === 0 || title.length > TITLE_MAX) return;
        rename.mutate({ movieId: movie.id, title }, { onSuccess: onClose });
      })}
    >
      <Stack>
        <TextInput
          data-autofocus
          label={t("movies.name")}
          maxLength={TITLE_MAX}
          {...form.getInputProps("title")}
          onFocus={event => event.currentTarget.select()}
        />
        {rename.isError && <MutationErrorAlert title={t("movies.renameFailed")} error={rename.error} />}
        <Group justify="flex-end">
          <Button variant="light" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={!valid || trimmed === movie.title} loading={rename.isPending}>
            {t("rename")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function RenameMovieModal({ movie, onClose }: DialogProps) {
  const { t } = useTranslation();
  return (
    <Modal size={DIALOG_SIZE.sm} opened={movie !== null} onClose={onClose} title={t("movies.rename")}>
      {movie && <RenameForm key={movie.id} movie={movie} onClose={onClose} />}
    </Modal>
  );
}

export function DeleteMovieModal({ movie, onClose }: DialogProps) {
  const { t } = useTranslation();
  const remove = useDeleteMovieMutation();
  return (
    <ConfirmModal
      opened={movie !== null}
      onClose={onClose}
      onConfirm={() => {
        if (movie) remove.mutate(movie.id, { onSuccess: onClose });
      }}
      title={t("movies.deleteDialog.title")}
      message={t("movies.deleteDialog.message", { title: movie?.title ?? "" })}
      confirmLabel={t("movies.delete")}
      loading={remove.isPending}
    />
  );
}
