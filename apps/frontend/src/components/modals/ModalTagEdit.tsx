import { Media } from "@librephotos/api-client";
import { Badge, Button, Divider, Group, Modal, Pill, Stack, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetchTagsQuery, useTagPhotosByNameMutation } from "../../api_client/tags/hooks";
import { notification } from "../../service/notifications";
import { SHEET_QUERY } from "../../theme/menuTheme";
import { pickedPhotos, selectAllOf, selectedCount } from "../photolist/photoListSelection";
import type { PhotoRef, Selected } from "../photolist/photoListSelection";
import { selectionLabel } from "../photolist/selectionLabel";
import { TagPicker } from "../tags/TagPicker";
import { pickerList, pickerTags, type PickerTag } from "../tags/tagPickerRules";
import type { TagPick } from "../tags/useTagPicker";
import { Tile } from "../Tile";
import { DIALOG_SIZE, DIALOG_Z_INDEX } from "./dialogSize";
import classes from "./ModalTagEdit.module.css";
import { modalTitleStyles } from "./modalTitleStyles";

/** How many thumbnails of the selection to show before falling back to a count. */
const MAX_PREVIEW_TILES = 12;

type Props = Readonly<{
  isOpen: boolean;
  onRequestClose: () => void;
  selection: Selected<PhotoRef>;
}>;

const pickedName = (pick: TagPick) => (pick.kind === "create" ? pick.name : pick.entry.tag.name);

function leftoverName(entries: readonly PickerTag[], chosen: readonly string[], typed: string): string | undefined {
  const list = pickerList(entries, typed, { taken: chosen, creates: true });
  const row = list.best === null ? undefined : list.rows[list.best];
  if (!row) return undefined;
  return row.kind === "create" ? row.name : row.entry.tag.name;
}

export function ModalTagEdit(props: Props) {
  const { isOpen, onRequestClose, selection } = props;
  const { t } = useTranslation();
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [pendingTag, setPendingTag] = useState("");

  const { data: allTags } = useFetchTagsQuery();
  const { mutateAsync: tagPhotos, isPending } = useTagPhotosByNameMutation();

  const selectedImages = pickedPhotos(selection);
  const photoCount = selectedCount(selection);

  const isPhone = useMediaQuery(SHEET_QUERY) === true;
  const entries = useMemo(() => pickerTags(allTags ?? [], "name"), [allTags]);
  const typedName = leftoverName(entries, draftTags, pendingTag);
  const names = typedName === undefined ? draftTags : [...draftTags, typedName];

  function close() {
    onRequestClose();
    setDraftTags([]);
    setPendingTag("");
  }

  async function handleSubmit() {
    if (names.length === 0) {
      return;
    }

    try {
      await tagPhotos({
        names,
        photos: selection.kind === "all" ? undefined : selectedImages.map(image => image.id),
        selectAll: selectAllOf(selection),
        photoCount,
      });
    } catch {
      notification.requestFailed(t("modaltag.title"), t("modaltag.savefailed"));
      return;
    }

    close();
  }

  return (
    <Modal
      size={DIALOG_SIZE.md}
      styles={modalTitleStyles}
      zIndex={DIALOG_Z_INDEX}
      opened={isOpen}
      title={t("modaltag.title")}
      onClose={close}
    >
      <Stack>
        <Text c="dimmed">{t("modaltag.selectedcount", { count: photoCount })}</Text>

        {selection.kind === "all" ? (
          <Badge size="lg" variant="light">
            {selectionLabel(t, selection)}
          </Badge>
        ) : (
          <Group gap="xs">
            {selectedImages.slice(0, MAX_PREVIEW_TILES).map(image => (
              <Tile
                key={`tagsel-${image.id}`}
                className={classes.tile}
                height={40}
                width={40}
                image_hash={image.image_hash}
                video={image.type === Media.VIDEO}
              />
            ))}
            {selectedImages.length > MAX_PREVIEW_TILES && (
              <Text size="sm" c="dimmed">
                {t("modaltag.andmore", { count: selectedImages.length - MAX_PREVIEW_TILES })}
              </Text>
            )}
          </Group>
        )}

        <Divider />

        <TagPicker
          data-autofocus={isPhone ? undefined : true}
          label={t("modaltag.label")}
          description={t("modaltag.hintshort")}
          placeholder={t("modaltag.placeholder")}
          entries={entries}
          taken={draftTags}
          creates
          inline
          splitsPaste
          typed={pendingTag}
          onTypedChange={setPendingTag}
          onPick={pick => setDraftTags(current => [...current, pickedName(pick)])}
          onBackspaceEmpty={() => setDraftTags(current => current.slice(0, -1))}
          onSubmitEmpty={() => {
            if (draftTags.length > 0) void handleSubmit();
          }}
          pills={draftTags.map(name => (
            <Pill
              key={name}
              withRemoveButton
              onRemove={() => setDraftTags(current => current.filter(other => other !== name))}
              removeButtonProps={{
                tabIndex: 0,
                "aria-hidden": undefined,
                "aria-label": t("lightbox.sidebar.removeTag", { name }),
              }}
            >
              {name}
            </Pill>
          ))}
        />

        <Group justify="flex-end">
          <Button variant="light" onClick={close} disabled={isPending}>
            {t("cancel")}
          </Button>
          <Button onClick={handleSubmit} loading={isPending} disabled={names.length === 0 || photoCount === 0}>
            {t("modaltag.add")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
