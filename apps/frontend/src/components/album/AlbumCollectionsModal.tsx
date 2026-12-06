import { Button, Checkbox, Divider, Group, Modal, ScrollArea, Stack, Text } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import {
  useCreateAlbumCollectionMutation,
  useFetchAlbumCollectionsQuery,
  useRefreshUserAlbumCollections,
  useSetUserAlbumCollectionsMutation,
} from "../../api_client/albums/hooks";
import { ICON_SIZE } from "../../uiConstants";
import { ErrorState } from "../common/ErrorState";
import { PageLoader } from "../common/PageLoader";
import { useListFailure } from "../common/useListFailure";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { AlbumCollectionNameForm } from "./AlbumCollectionNameForm";
import { useChecklistSave } from "./useChecklistSave";

type Props = Readonly<{
  opened: boolean;
  onClose: () => void;
  albumId: number | string;
  albumTitle: string;
  /** The album's collections when the dialog opens (its card, or the album page). */
  collectionIds: readonly number[];
}>;

function Checklist({ albumId, collectionIds, onClose }: Omit<Props, "opened" | "albumTitle">) {
  const { t } = useTranslation();
  const collectionsQuery = useFetchAlbumCollectionsQuery();
  const listFailure = useListFailure(collectionsQuery);
  const setCollections = useSetUserAlbumCollectionsMutation();
  const refreshCollections = useRefreshUserAlbumCollections(albumId);
  const createCollection = useCreateAlbumCollectionMutation({ reportsErrors: true });
  const { checked, toggle, add } = useChecklistSave(
    collectionIds,
    ids => setCollections.mutateAsync({ albumId, collectionIds: ids }),
    refreshCollections
  );
  const collections = collectionsQuery.data ?? [];

  const createAndFile = async (name: string) => {
    const created = await createCollection.mutateAsync(name);
    add(created.id);
  };

  if (listFailure) return <ErrorState failure={listFailure} compact />;
  if (collectionsQuery.isLoading) return <PageLoader />;

  return (
    <Stack gap="sm">
      {collections.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t("albumcollections.none")}
        </Text>
      ) : (
        <ScrollArea.Autosize mah={320} type="auto">
          <Stack gap="xs" role="group" aria-label={t("albumcollections.title")}>
            {collections.map(collection => (
              <Checkbox
                key={collection.id}
                label={collection.name}
                checked={checked.includes(collection.id)}
                onChange={() => toggle(collection.id)}
              />
            ))}
          </Stack>
        </ScrollArea.Autosize>
      )}
      <Divider />
      <AlbumCollectionNameForm
        existingNames={collections.map(collection => collection.name)}
        label={t("albumcollections.new")}
        submitLabel={t("albumcollections.add")}
        submitIcon={<IconPlus size={ICON_SIZE.inline} />}
        pending={createCollection.isPending}
        onSubmit={createAndFile}
        autoFocus={collections.length === 0}
      />
      <Text size="xs" c="dimmed">
        {t("albumcollections.savedastyoutick")}
      </Text>
      <Group justify="flex-end">
        <Button onClick={onClose}>{t("albumcollections.done")}</Button>
      </Group>
    </Stack>
  );
}

/** Which of the user's collections hold one album (#1009): a checklist saved on every tick. */
export function AlbumCollectionsModal({ opened, onClose, albumTitle, ...props }: Props) {
  const { t } = useTranslation();
  return (
    <Modal
      size={DIALOG_SIZE.md}
      opened={opened}
      onClose={onClose}
      title={t("albumcollections.dialogtitle", { title: albumTitle })}
    >
      <Checklist onClose={onClose} {...props} />
    </Modal>
  );
}
