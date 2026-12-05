import type { CreateUserAlbumResponse, UserAlbumInfo } from "@librephotos/api-client";
import { Button, Group, Modal, Select, Stack, Text, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import React from "react";
import { useTranslation } from "react-i18next";
import {
  useBulkDeleteUserAlbumsMutation,
  useCreateUserAlbumMutation,
  useDeleteUserAlbumMutation,
  useMergeUserAlbumsMutation,
  useRenameUserAlbumMutation,
} from "../../api_client/albums/hooks";
import { MutationErrorAlert } from "../common/MutationErrorAlert";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { makeAlbumTitleSchema, makeMergeTargetSchema } from "./UserAlbumModals.schema";

type AlbumModalProps = Readonly<{
  opened: boolean;
  onClose: () => void;
  albumId: string;
  albumTitle: string;
}>;

type RenameProps = AlbumModalProps &
  Readonly<{
    /** Titles already taken; a rename onto one of them is refused. */
    existingTitles: string[];
  }>;

function RenameForm({ onClose, albumId, albumTitle, existingTitles }: Omit<RenameProps, "opened">) {
  const { t } = useTranslation();
  // The dialog shows a failure itself and stays open for another try
  const renameUserAlbum = useRenameUserAlbumMutation({ reportsErrors: true });
  // Lives inside the modal body, which Mantine unmounts on close, so every
  // opening starts empty instead of carrying over the previous rename.
  const form = useForm({
    initialValues: { title: "" },
    validate: schemaResolver(makeAlbumTitleSchema(t, existingTitles), { sync: true }),
    validateInputOnChange: ["title"],
    transformValues: ({ title }) => ({ title: title.trim() }),
  });

  return (
    <form
      onSubmit={form.onSubmit(({ title }) => {
        renameUserAlbum.mutate({ id: albumId, title: albumTitle, newTitle: title }, { onSuccess: onClose });
      })}
    >
      <Stack>
        <TextInput
          data-autofocus
          label={albumTitle}
          placeholder={t("useralbum.albumplaceholder")}
          {...form.getInputProps("title")}
        />
        {renameUserAlbum.isError && (
          <MutationErrorAlert title={t("useralbum.renamefailed")} error={renameUserAlbum.error} />
        )}
        <Group justify="flex-end">
          <Button variant="light" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={!form.isValid()} loading={renameUserAlbum.isPending}>
            {t("rename")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/** The rename dialog of the album hub and My Albums, so both behave the same. */
export function RenameUserAlbumModal({ opened, ...props }: RenameProps) {
  const { t } = useTranslation();
  return (
    <Modal size={DIALOG_SIZE.sm} opened={opened} onClose={props.onClose} title={t("useralbum.renamealbum")}>
      <RenameForm {...props} />
    </Modal>
  );
}

type CreateProps = Readonly<{
  opened: boolean;
  onClose: () => void;
  /** Titles already taken; a new album cannot take one of them. */
  existingTitles: string[];
  /** The album is there: My Albums opens it. */
  onCreated: (album: CreateUserAlbumResponse) => void;
  /** The collection the album will go into, said in the dialog. */
  collectionName?: string;
}>;

function CreateForm({ onClose, existingTitles, onCreated, collectionName }: Omit<CreateProps, "opened">) {
  const { t } = useTranslation();
  // The dialog shows a failure itself and stays open for another try
  const createUserAlbum = useCreateUserAlbumMutation({ reportsErrors: true });
  const form = useForm({
    initialValues: { title: "" },
    validate: schemaResolver(makeAlbumTitleSchema(t, existingTitles), { sync: true }),
    validateInputOnChange: ["title"],
    transformValues: ({ title }) => ({ title: title.trim() }),
  });

  return (
    <form
      onSubmit={form.onSubmit(({ title }) => {
        createUserAlbum.mutate(
          { title, photos: [] },
          {
            onSuccess: album => {
              onClose();
              onCreated(album);
            },
          }
        );
      })}
    >
      <Stack>
        <TextInput
          data-autofocus
          label={t("useralbum.albumplaceholder")}
          description={collectionName ? t("useralbum.newalbumincollection", { name: collectionName }) : undefined}
          {...form.getInputProps("title")}
        />
        {createUserAlbum.isError && (
          <MutationErrorAlert title={t("useralbum.createfailed")} error={createUserAlbum.error} />
        )}
        <Group justify="flex-end">
          <Button variant="light" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={!form.isValid()} loading={createUserAlbum.isPending}>
            {t("useralbum.create")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/** My Albums' New album dialog (#612): an empty album, opened once it is made, to upload into. */
export function CreateUserAlbumModal({ opened, ...props }: CreateProps) {
  const { t } = useTranslation();
  return (
    <Modal size={DIALOG_SIZE.sm} opened={opened} onClose={props.onClose} title={t("useralbum.newalbumtitle")}>
      <CreateForm {...props} />
    </Modal>
  );
}

type DeleteProps = AlbumModalProps &
  Readonly<{
    /** After the album is gone: the album's own page leaves it for My Albums. */
    onDeleted?: () => void;
  }>;

export function DeleteUserAlbumModal({ opened, onClose, albumId, albumTitle, onDeleted }: DeleteProps) {
  const { t } = useTranslation();
  const deleteUserAlbum = useDeleteUserAlbumMutation({ reportsErrors: true });
  return (
    <Modal
      size={DIALOG_SIZE.sm}
      opened={opened}
      onClose={onClose}
      title={t("useralbum.deletealbumtitle", { title: albumTitle })}
    >
      <Stack>
        <Text>{t("deletealbumexplanation")}</Text>
        {deleteUserAlbum.isError && (
          <MutationErrorAlert title={t("useralbum.deletefailed")} error={deleteUserAlbum.error} />
        )}
        <Group justify="flex-end">
          <Button variant="light" onClick={onClose} data-autofocus>
            {t("cancel")}
          </Button>
          <Button
            color="red"
            loading={deleteUserAlbum.isPending}
            onClick={() =>
              deleteUserAlbum.mutate(
                { id: albumId, albumTitle },
                {
                  onSuccess: () => {
                    onClose();
                    onDeleted?.();
                  },
                }
              )
            }
          >
            {t("useralbum.deletealbum")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

type MergeUserAlbumsProps = Readonly<{
  opened: boolean;
  onClose: () => void;
  sourceIds: string[];
  albums: UserAlbumInfo[];
  onMerged: () => void;
}>;

function MergeUserAlbumsForm({ onClose, sourceIds, albums, onMerged }: Omit<MergeUserAlbumsProps, "opened">) {
  const { t } = useTranslation();
  const mergeUserAlbums = useMergeUserAlbumsMutation({ reportsErrors: true });
  const form = useForm({
    initialValues: { targetId: "" },
    validate: schemaResolver(makeMergeTargetSchema(t), { sync: true }),
    validateInputOnChange: ["targetId"],
  });
  const choices = albums
    .filter(album => !sourceIds.includes(`${album.id}`))
    .map(album => ({ value: `${album.id}`, label: album.title }));

  return (
    <form
      onSubmit={form.onSubmit(({ targetId }) => {
        mergeUserAlbums.mutate(
          { targetId, sourceIds },
          {
            onSuccess: () => {
              onClose();
              onMerged();
            },
          }
        );
      })}
    >
      <Stack>
        <Text>{t("useralbum.mergeexplanation", { count: sourceIds.length })}</Text>
        <Select
          data-autofocus
          label={t("useralbum.mergeintolabel")}
          placeholder={t("useralbum.albumplaceholder")}
          data={choices}
          searchable
          {...form.getInputProps("targetId")}
        />
        {mergeUserAlbums.isError && (
          <MutationErrorAlert title={t("useralbum.mergefailed")} error={mergeUserAlbums.error} />
        )}
        <Group justify="flex-end">
          <Button variant="light" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={!form.isValid()} loading={mergeUserAlbums.isPending}>
            {t("useralbum.merge")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function MergeUserAlbumsModal({ opened, ...props }: MergeUserAlbumsProps) {
  const { t } = useTranslation();
  return (
    <Modal size={DIALOG_SIZE.sm} opened={opened} onClose={props.onClose} title={t("useralbum.mergetitle")}>
      <MergeUserAlbumsForm {...props} />
    </Modal>
  );
}

type BulkDeleteProps = Readonly<{
  opened: boolean;
  onClose: () => void;
  ids: string[];
  onDeleted: () => void;
}>;

export function BulkDeleteUserAlbumsModal({ opened, onClose, ids, onDeleted }: BulkDeleteProps) {
  const { t } = useTranslation();
  const deleteUserAlbums = useBulkDeleteUserAlbumsMutation({ reportsErrors: true });
  return (
    <Modal
      size={DIALOG_SIZE.sm}
      opened={opened}
      onClose={onClose}
      title={t("useralbum.bulkdeletetitle", { count: ids.length })}
    >
      <Stack>
        <Text>{t("useralbum.bulkdeletemessage", { count: ids.length })}</Text>
        {deleteUserAlbums.isError && (
          <MutationErrorAlert title={t("useralbum.deletefailed")} error={deleteUserAlbums.error} />
        )}
        <Group justify="flex-end">
          <Button variant="light" onClick={onClose} data-autofocus>
            {t("cancel")}
          </Button>
          <Button
            color="red"
            loading={deleteUserAlbums.isPending}
            onClick={() =>
              deleteUserAlbums.mutate(
                { ids },
                {
                  onSuccess: () => {
                    onClose();
                    onDeleted();
                  },
                }
              )
            }
          >
            {t("delete")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
