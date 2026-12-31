import type { PhotoCategory } from "@librephotos/api-client";
import { ActionIcon, Group, Menu } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconDotsVertical as DotsVertical,
  IconDownload as Download,
  IconShare as Share,
  IconTrash as Trash,
} from "@tabler/icons-react";
import { useLocation } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { useRemovePhotoFromUserAlbumMutation } from "../../api_client/albums/hooks";
import { useDownloadPhotosMutation } from "../../api_client/jobs";
import { shareMediaUrl } from "../../api_client/media/mediaUrl";
import {
  useMarkPhotosDeletedMutation,
  useSetPhotosCategoryMutation,
  useSetPhotosPublicMutation,
} from "../../api_client/photos/hooks";
import { useAuth } from "../../hooks/useAuth";
import { notification } from "../../service/notifications";
import { ICON_SIZE, TOOLBAR_ACTION_SIZE } from "../../uiConstants";
import { copyToClipboard } from "../../util/util";
import { PersonRemovePhotosModal } from "../album/PersonRemovePhotosModal";
import { DisabledReason } from "../common/DisabledReason";
import { ModalDownloadOptions } from "../modals/ModalDownloadOptions";
import { SelectionNewMovieItem } from "../movies/SelectionNewMovieItem";
import { useSelectionNewPhotoBook } from "../photobooks/SelectionNewPhotoBook";
import { shareReach } from "../sharing/shareReach";
import { useShowsSharing } from "../sharing/useShowsSharing";
import { RemoveFromTagButton, RemoveFromTagIcon } from "../tags/RemoveFromTagButton";
import { TagSelectionItems } from "../tags/TagSelectionItems";
import { useRemoveFromTag } from "../tags/useRemoveFromTag";
import { AddToMenu } from "./AddToMenu";
import { albumPageKind, AlbumSelectionActions, type AlbumPageKind } from "./AlbumSelectionActions";
import { SelectionFileItems } from "./FileActionItems";
import { hasSelection, pickedPhotos, selectedCount, toPhotoSelection } from "./photoListSelection";
import type { Selected } from "./photoListSelection";
import { RemoveFromAlbumButton } from "./RemoveFromAlbumMenuItem";
import { SelectionEditDialogs } from "./SelectionEditDialogs";
import { SelectionEditItems, SelectionMarkAsItems } from "./SelectionEditItems";
import { selectionLabel } from "./selectionLabel";
import { SelectionLabelItems } from "./SelectionLabelItems";
import { SelectionQuickActions } from "./SelectionQuickActions";
import { SelectionRatingItems } from "./SelectionRatingItems";
import { pairFor, SelectionPublicItems, SelectionVisibilityItems, type Pair } from "./SelectionVisibilityItems";
import { StackSelectionActions } from "./StackSelectionActions";
import { useSelectionEditDialogs } from "./useSelectionEditDialogs";

/** The albums whose cover the selection can set. */
export type AlbumCoverType = AlbumPageKind;

type Props = {
  selected: Selected;
  /** An action was sent: select mode ends. */
  onDone: () => void;
  onSharePhotos: () => void;
  setAlbumCover: (actionType: AlbumCoverType) => void;
  onShareAlbum: () => void;
  onAddToAlbum: () => void;
  onAddTags: () => void;
  title: string;
  albumID?: number | string;
  ownerUsername?: string;
  albumLocked?: boolean;
};

type TagRemoval = ReturnType<typeof useRemoveFromTag>;

function TagPageSelectionActions(props: Readonly<Props>) {
  const tagRemoval = useRemoveFromTag({
    tagId: props.albumID,
    name: props.title,
    selected: props.selected,
    onDone: props.onDone,
  });
  return <SelectionActionsBody {...props} tagRemoval={tagRemoval} />;
}

export function SelectionActions(props: Readonly<Props>) {
  const location = useLocation();
  const onTagPage = location.pathname.startsWith("/album/tags/") && props.albumID !== undefined;
  return onTagPage ? <TagPageSelectionActions {...props} /> : <SelectionActionsBody {...props} />;
}

function SelectionActionsBody(props: Readonly<Props & { tagRemoval?: TagRemoval }>) {
  const { t } = useTranslation();
  const location = useLocation();
  const { userId } = useAuth();
  const showsSharing = useShowsSharing();
  const removePhotosFromAlbum = useRemovePhotoFromUserAlbumMutation();
  const setPhotosPublic = useSetPhotosPublicMutation();
  const setPhotosDeleted = useMarkPhotosDeletedMutation();
  const setPhotosCategory = useSetPhotosCategoryMutation();
  const downloadPhotoArchive = useDownloadPhotosMutation();

  const {
    selected,
    onDone: resetSelection,
    onSharePhotos,
    onShareAlbum,
    title,
    setAlbumCover,
    albumID,
    onAddToAlbum,
    onAddTags,
    albumLocked = false,
  } = props;

  const selectAllMode = selected.kind === "all";
  // The photos picked one by one: none after Select all
  const selectedItems = pickedPhotos(selected);
  const getImageHashes = () => selectedItems.map(i => i.image_hash);
  const photoSelection = () => toPhotoSelection(selected);

  // The menus' headings say what they act on, in the selection bar's words
  const selection = selectionLabel(t, selected);

  // Why the photo actions are off (#2608): they say so, and stay in the menu's arrow-key order.
  const noSelection = !hasSelection(selected) && t("selectionactions.selectphotosfirst");

  // Fix the media category of the selection; pinned as set by the user, so
  // rescans and Classify Media keep it.
  const markAs = (category: PhotoCategory) => {
    setPhotosCategory.mutate({ ...photoSelection(), category });
    resetSelection();
  };

  // Making photos public copies their absolute links (shareMediaUrl: the origin plus the subpath, no
  // ".jpg": the same link serves videos too). After Select all there are no hashes to copy.
  const setPublic = (isPublic: boolean) => {
    setPhotosPublic.mutate({ ...photoSelection(), val_public: isPublic });
    const links = isPublic && !selectAllMode ? getImageHashes().map(hash => shareMediaUrl.photo(hash)) : [];
    if (links[0] !== undefined) {
      copyToClipboard(links.join("\n"));
      const reach = shareReach(links[0]);
      if (reach !== "anywhere") notification.copiedLinkReach(reach, links.length);
    }
    resetSelection();
  };

  // Archive or Unarchive: one of them when every selected tile says whether it is archived. After
  // Select all only the Archive page's are known to be.
  const onArchivePage = location.pathname.startsWith("/archived");
  let archivePair: Pair = pairFor(selectedItems.map(item => item.archived));
  if (selectAllMode) archivePair = onArchivePage ? "off" : "both";

  // Download modal state
  const [isDownloadModalOpen, { open: openDownloadModal, close: closeDownloadModal }] = useDisclosure(false);
  const [isRemoveFromPersonOpen, { open: openRemoveFromPerson, close: closeRemoveFromPerson }] = useDisclosure(false);
  const editDialogs = useSelectionEditDialogs();
  const newPhotoBook = useSelectionNewPhotoBook(selected);
  const albumPage = albumPageKind(location.pathname);
  const { tagRemoval } = props;
  const removeFromAlbum = () => {
    removePhotosFromAlbum.mutate({
      id: `${albumID ?? ""}`,
      title,
      photos: getImageHashes(),
      photoIds: selectedItems.map(item => item.id),
    });
    resetSelection();
  };
  let pageAction: React.ReactNode;
  if (tagRemoval) pageAction = <RemoveFromTagButton disabledReason={noSelection} onRemove={tagRemoval.onRemove} />;
  else if (albumPage === "useralbum") {
    pageAction = (
      <RemoveFromAlbumButton
        hasSelection={hasSelection(selected)}
        selectAllMode={selectAllMode}
        albumLocked={albumLocked}
        onRemove={removeFromAlbum}
      />
    );
  }

  // After Select all an upper bound: the excluded photos may include some the query no longer matches
  const downloadPhotoCount = selectedCount(selected);

  const handleDownloadConfirm = (options: { includeStackedPhotos: boolean }) => {
    downloadPhotoArchive.mutate({ ...photoSelection(), userId, includeStackedPhotos: options.includeStackedPhotos });
    resetSelection();
  };

  return (
    <Group gap={4} wrap="nowrap">
      <ModalDownloadOptions
        isOpen={isDownloadModalOpen}
        photoCount={downloadPhotoCount}
        onRequestClose={() => closeDownloadModal()}
        onConfirm={handleDownloadConfirm}
      />
      <SelectionEditDialogs
        dialogs={editDialogs}
        selection={photoSelection}
        onDone={resetSelection}
        pathname={location.pathname}
      />
      {albumPage === "person" && (
        <PersonRemovePhotosModal
          opened={isRemoveFromPersonOpen}
          onClose={closeRemoveFromPerson}
          personId={`${albumID ?? ""}`}
          personName={title}
          photoIds={selectedItems.map(i => i.id)}
          onRemoved={resetSelection}
        />
      )}
      <SelectionQuickActions
        disabledReason={noSelection}
        selection={photoSelection}
        onShare={showsSharing ? onSharePhotos : undefined}
        onDownload={openDownloadModal}
        onAddTags={onAddTags}
        pageAction={pageAction}
        onDone={resetSelection}
      />
      {tagRemoval && (
        <>
          <RemoveFromTagIcon disabledReason={noSelection} onRemove={tagRemoval.onRemove} />
          {tagRemoval.dialog}
        </>
      )}
      <AddToMenu
        reason={noSelection}
        selection={selection}
        onAddToAlbum={onAddToAlbum}
        onAddTags={onAddTags}
        newMovie={<SelectionNewMovieItem selected={selected} />}
        newPhotoBook={newPhotoBook.item}
      />
      {newPhotoBook.dialog}

      {/* Wide enough for the one-line notes under Hide and Archive; its right edge on the bar's. */}
      <Menu width={260} position="bottom-end" offset={{ mainAxis: 14, alignmentAxis: -24 }}>
        <Menu.Target>
          <ActionIcon
            variant="subtle"
            color="gray"
            size={TOOLBAR_ACTION_SIZE}
            aria-label={t("selectionactions.photoactions")}
          >
            <DotsVertical size={ICON_SIZE.toolbar} />
          </ActionIcon>
        </Menu.Target>

        <Menu.Dropdown>
          <Menu.Label>
            {t("selectionactions.labelwithselection", { label: t("selectionactions.photoactions"), selection })}
          </Menu.Label>

          {tagRemoval && <TagSelectionItems disabledReason={noSelection} onRemove={tagRemoval.onRemove} />}

          <SelectionRatingItems
            disabledReason={noSelection}
            selectAllMode={selectAllMode}
            selectedItems={selectedItems}
            selection={photoSelection}
            onDone={resetSelection}
          />
          <SelectionLabelItems disabledReason={noSelection} selection={photoSelection} onDone={resetSelection} />
          <SelectionVisibilityItems
            disabledReason={noSelection}
            selection={photoSelection}
            hide={location.pathname.startsWith("/hidden") ? "off" : "on"}
            archive={archivePair}
            onDone={resetSelection}
          />

          <Menu.Divider />

          <SelectionEditItems
            disabledReason={noSelection}
            onSetLocation={editDialogs.location.open}
            onChangeDateTime={editDialogs.dateTime.open}
            onMoveToFolder={editDialogs.move.open}
            onRenameFiles={editDialogs.rename.open}
            onSetRights={editDialogs.rights.open}
          />
          <SelectionMarkAsItems disabledReason={noSelection} onMarkAs={markAs} />

          <Menu.Divider />

          <DisabledReason reason={noSelection} position="left">
            <Menu.Item leftSection={<Download size={ICON_SIZE.menu} />} onClick={() => openDownloadModal()}>
              {t("selectionactions.download")}
            </Menu.Item>
          </DisabledReason>
          {showsSharing && (
            <>
              <DisabledReason reason={noSelection} position="left">
                <Menu.Item leftSection={<Share size={ICON_SIZE.menu} />} onClick={onSharePhotos}>
                  {t("selectionactions.sharing")}
                </Menu.Item>
              </DisabledReason>
              <SelectionPublicItems disabledReason={noSelection} onSetPublic={setPublic} />
            </>
          )}

          <StackSelectionActions
            selectedItems={selectedItems}
            selectAllMode={selectAllMode}
            imageHashes={getImageHashes()}
            onDone={resetSelection}
          />

          {albumPage && (
            <AlbumSelectionActions
              kind={albumPage}
              selectedCount={selectedItems.length}
              selectAllMode={selectAllMode}
              albumLocked={albumLocked}
              onSetCover={() => {
                setAlbumCover(albumPage);
                resetSelection();
              }}
              onShareAlbum={showsSharing ? onShareAlbum : undefined}
              onRemoveFromAlbum={removeFromAlbum}
              onRemoveFromPerson={openRemoveFromPerson}
            />
          )}

          <Menu.Divider />

          <SelectionFileItems
            selectedItems={selectedItems}
            selectAllMode={selectAllMode}
            userId={userId}
            disabledReason={noSelection}
            onDone={resetSelection}
          />

          {/* Destructive, so last, red and set apart, as in every menu. */}
          <DisabledReason reason={noSelection} position="left">
            <Menu.Item
              color="red"
              leftSection={<Trash size={ICON_SIZE.menu} />}
              onClick={() => {
                setPhotosDeleted.mutate({ ...photoSelection(), deleted: true });
                resetSelection();
              }}
            >
              {t("selectionactions.deleted")}
            </Menu.Item>
          </DisabledReason>
        </Menu.Dropdown>
      </Menu>
    </Group>
  );
}
