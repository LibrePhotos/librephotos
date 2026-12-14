import { Group } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { HeaderActionsMenu } from "./HeaderActionsMenu";
import { MediaTypeSelector } from "./MediaTypeSelector";
import { PhotoListDisplayOptions } from "./PhotoListDisplayOptions";
import { SelectModeButton } from "./SelectModeButton";
import type { TimelineShowsSection } from "./TimelineShowsSection";
import type { usePhotoListPreferences } from "./usePhotoListPreferences";
import { ViewOptionsContext } from "./viewOptionsContext";

type Props = Readonly<{
  /** The page's own controls (PhotoListView's `headerActions`): after the media type. */
  headerActions?: React.ReactNode;
  /** The page's ⋯ (PhotoListView's `headerMenu`, a HeaderActionsMenu), always last. */
  headerMenu?: React.ReactNode;
  /**
   * The list's own controls can show: the photos are loaded and the view is not read-only
   * (`isPublic`). headerActions show either way.
   */
  listControls: boolean;
  hasPhotos: boolean;
  /** The page filters by media type (PhotoListView's `mediaType` is set). */
  mediaFilter: boolean;
  preferences: ReturnType<typeof usePhotoListPreferences>;
  /** On a list of days: they follow the user's photo order, or always read oldest first (events). */
  photoOrder?: "setting" | "events";
  timelineShows?: React.ComponentProps<typeof TimelineShowsSection>;
  /** The Select button (#2240), on a list whose photos can be selected. */
  selectMode?: React.ComponentProps<typeof SelectModeButton>;
}>;

function DisplayOptions({
  preferences,
  photoOrder,
  timelineShows,
}: Readonly<Pick<Props, "preferences" | "photoOrder" | "timelineShows">>) {
  return (
    <PhotoListDisplayOptions
      localImageScale={preferences.localImageScale}
      localTextAlignment={preferences.localTextAlignment}
      localHeaderSize={preferences.localHeaderSize}
      localScrubberStyle={preferences.localScrubberStyle}
      onThumbnailSizeChange={preferences.handleThumbnailSizeChange}
      onTextAlignmentChange={preferences.handleTextAlignmentChange}
      onHeaderSizeChange={preferences.handleHeaderSizeChange}
      onScrubberStyleChange={preferences.handleScrubberStyleChange}
      timelineShows={timelineShows}
      photoOrder={
        photoOrder && {
          order: preferences.photoOrder,
          onChange: preferences.handlePhotoOrderChange,
          eventOrder: photoOrder === "events",
        }
      }
    />
  );
}

/**
 * The right-hand side of a photo list's header, in the order every page header keeps: the
 * media-type dropdown, the page's own controls, Select, then the ⋯ holding the
 * page's actions and "View options…" (the display options, so there is no second "adjust" icon).
 *
 * The timeline's view options stay while the list reloads: what it shows is picked there, and the
 * open menu must not close under the pointer. The other controls wait for the
 * photos, and are not offered on a read-only view, where headerActions are all there is (leaving
 * an album shared with you).
 */
export function PhotoListToolbar({
  headerActions,
  headerMenu,
  listControls,
  hasPhotos,
  mediaFilter,
  preferences,
  photoOrder,
  timelineShows,
  selectMode,
}: Props) {
  const { t } = useTranslation();
  const withPhotos = listControls && hasPhotos;

  const viewOptions = withPhotos || timelineShows !== undefined;

  if (!headerActions && !headerMenu && !viewOptions && !(listControls && mediaFilter)) return null;

  return (
    <Group gap={4} wrap="nowrap">
      {/* The media-type filter stays visible even when the current
          filter yields no photos, so the user is never trapped. */}
      {listControls && mediaFilter && <MediaTypeSelector />}
      {headerActions}
      {withPhotos && selectMode && <SelectModeButton {...selectMode} />}
      <ViewOptionsContext
        value={
          viewOptions ? (
            <DisplayOptions preferences={preferences} photoOrder={photoOrder} timelineShows={timelineShows} />
          ) : null
        }
      >
        {headerMenu ?? <HeaderActionsMenu label={t("photodisplay.more")} />}
      </ViewOptionsContext>
    </Group>
  );
}
