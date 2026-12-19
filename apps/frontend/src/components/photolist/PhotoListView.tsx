import type {
  BulkPhotoQuery,
  DatePhotosGroup,
  MediaType,
  PhotoOrder,
  PigPhoto,
  SearchSort,
  TrashSnapshot,
  User,
} from "@librephotos/api-client";
import { Box, RemoveScroll } from "@mantine/core";
import { useViewportSize } from "@mantine/hooks";
import { useLocation } from "@tanstack/react-router";
import React, { useEffect, useMemo, useRef } from "react";
import { useAccessToken } from "../../api_client/auth/hooks";
import { mediaUrl } from "../../api_client/media/mediaUrl";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks";
import { PAGE_GUTTER_PX, TOP_MENU_HEIGHT } from "../../uiConstants";
import { formatDateForPhotoGroups, isDatedGroup, type GroupNote } from "../../util/util";
import { whenIdle } from "../common/lazyWithPreload";
import type { ListFailure } from "../common/useListFailure";
import { useDemoSite } from "../demo/useDemoSite";
import { lightbox as lightboxChunk } from "../lightbox/LazyLightbox";
import Pig from "../react-pig";
import type { PigHandle, PigVisibleGroup } from "../react-pig";
import { ScrollScrubber } from "../scrollscrubber/ScrollScrubber";
import { SCROLL_SCRUBBER_TARGET } from "../scrollscrubber/scrollScrubberTarget";
import { ScrollerType } from "../scrollscrubber/scrollScrubberTypes";
import { BottomLeftOverlay } from "./BottomLeftOverlay";
import { BottomRightOverlay } from "./BottomRightOverlay";
import { DefaultHeader, type CollectionHeader, type SizeCap } from "./DefaultHeader";
import { FileSizeMarksContext } from "./fileSizeMarks";
import { MediaTypeHint } from "./MediaTypeHint";
import { PhotoListDialogs } from "./PhotoListDialogs";
import { PhotoListFallback } from "./PhotoListFallback";
import { selectedOf } from "./photoListSelection";
import { PhotoListSelectionBar } from "./PhotoListSelectionBar";
import { PhotoListToolbar } from "./PhotoListToolbar";
import classes from "./PhotoListView.module.css";
import { isSizeSort } from "./photoSort";
import type { TimelineShowsSection } from "./TimelineShowsSection";
import { TopRightOverlay } from "./TopRightOverlay";
import { usePhotoListAlbumCover } from "./usePhotoListAlbumCover";
import { usePhotoListClick } from "./usePhotoListClick";
import { usePhotoListDialogs } from "./usePhotoListDialogs";
import { usePhotoListLightbox } from "./usePhotoListLightbox";
import { usePhotoListPreferences } from "./usePhotoListPreferences";
import { usePhotoListScrollScrubber } from "./usePhotoListScrollScrubber";
import { usePhotoListSelection } from "./usePhotoListSelection";
import { usePhotoListSelectMode } from "./usePhotoListSelectMode";
import { usePhotoListSlideshow } from "./usePhotoListSlideshow";
import { usePhotoListThrottledUpdates } from "./usePhotoListThrottledUpdates";

const TIMELINE_SCROLL_WIDTH = 0;

// Pig calls updateGroups/updateItems unconditionally; a module-level no-op keeps
// the prop identity stable when the caller did not pass one.
const noop = () => {};

const scrollToY = (y: number) => {
  window.scrollTo(0, y);
};

// Date views pass the groups as `photoset` and the flat list as `idx2hash`;
// flat views pass the one list as both.
const isDateGroupList = (photoset: DatePhotosGroup[] | PigPhoto[]): photoset is DatePhotosGroup[] =>
  photoset.every(entry => "items" in entry);

// Pig passes a tile's `image_hash`. One size: the ThumbHash stands in while it loads, so the 250px
// squares older releases made for small tiles are not asked for.
const getTileUrl = (imageHash: string, _pxHeight: number, poster = false) =>
  poster ? mediaUrl.squarePoster(imageHash) : mediaUrl.squareThumbnail(imageHash);

// The pages that load their own date groups read the visible ones in the shape Pig reports.
export type { GroupedImageItem, PigHandle, PigVisibleGroup } from "../react-pig";

export type EmptyStateConfig = {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  actionLink?: string;
  onAction?: () => void;
  actionLoading?: boolean;
  progress?: {
    current: number;
    target: number;
    label?: string;
  };
  /** Framed as a place to drop files on (an empty album, #612). */
  dropZone?: boolean;
};

type Props = Readonly<{
  title: string;
  loading: boolean;
  photoset: DatePhotosGroup[] | PigPhoto[];
  idx2hash: PigPhoto[];
  selectable: boolean;
  isPublic?: boolean;
  publicAlbumSlug?: string;
  numberOfItems?: number;
  // Pig reports the groups (date views) or tiles (flat views) on screen, so
  // the caller can load the pages their placeholders stand for.
  updateGroups?: (visibleGroups: PigVisibleGroup<PigPhoto>[]) => void;
  updateItems?: (visibleItems: PigPhoto[]) => void;
  date?: string;
  dayHeaderPrefix?: string;
  // A dimmed note beside each dated group's heading, from its day: a person's age (#2751).
  // Keep it stable (useCallback): a new function lays the grid out again.
  groupNote?: GroupNote;
  // Replaces the default header (title, counts, display menu) in the sticky bar above the grid;
  // null leaves the bar out, for a list under its page's own header (the shared photo pages).
  header?: React.ReactNode;
  // 2 for a list under its page's own header that keeps the default header for its selection
  // bar (the Photos tab of the public links page): the list's title becomes an h2, so the page
  // keeps one h1. Looks the same.
  titleOrder?: 1 | 2;
  additionalSubHeader?: React.ReactNode;
  // After the title, inside the heading: a user album's "Locked" badge.
  titleBadge?: React.ReactNode;
  /** Before the title and its subtitle in the header, e.g. a person's face. */
  titleLeading?: React.ReactNode;
  albumID?: string;
  ownerUsername?: string;
  albumLocked?: boolean;
  /** A contributor in an album shared with them (#464): selects to take out their own photos. */
  contributor?: boolean;
  emptyStateConfig?: EmptyStateConfig;
  // The photo list's request failed before any photos arrived (`useListFailure`):
  // shown instead of the empty state, which would claim the library is empty.
  error?: ListFailure;
  // Query params for server-side select all
  photosetQuery?: BulkPhotoQuery;
  trashSnapshot?: TrashSnapshot | null;
  // When set, an All/Photos/Videos filter is shown in the header. The value is
  // the current selection (from the route's `?media` param) — passing it keeps
  // the memoized grid re-rendering when the filter changes.
  mediaType?: MediaType;
  countsVideos?: boolean;
  timelineShows?: React.ComponentProps<typeof TimelineShowsSection>;
  // Extra controls for the header's right-hand toolbar, before the display
  // options (the main timeline's Filter button). Shown even when the view is
  // empty, so a filter that matches nothing can always be changed back, and on
  // a view that is otherwise read-only (`isPublic`): leaving a shared album.
  headerActions?: React.ReactNode;
  /** The page's ⋮ menu: always after Select in the toolbar, so it sits in one place on every page. */
  headerMenu?: React.ReactNode;
  // Under the title row, full width, also while the view loads or is empty: the search page's
  // active filter chips, so a filter that matches nothing can be removed where it shows.
  filterBar?: React.ReactNode;
  // Scrolls away above the grid, unlike the sticky header (the timeline's memories).
  banner?: React.ReactNode;
  // Opens the lightbox on the first photo, playing, once the photos are there (a public album's
  // `?slideshow=1`, #1457); onSlideshowClose runs when the viewer closes that slideshow.
  slideshow?: boolean;
  onSlideshowClose?: () => void;
  // An event's days, which always read oldest first: the display menu shows the order fixed (#2712).
  eventOrder?: boolean;
  // An album, event, place or thing: the larger title and one "dates · N photos" meta line.
  collection?: CollectionHeader;
  sort?: SearchSort;
  sortTotal?: number;
}>;

// An admin's empty timeline before a scan directory is set: DefaultHeader shows the setup
// welcome, so the empty state stays out (two messages otherwise).
function isFirstTimeSetupView(
  isLoading: boolean,
  pathname: string,
  auth: ReturnType<typeof useAccessToken>["data"],
  userSelfDetails: Pick<User, "scan_directory"> | undefined
): boolean {
  if (isLoading || pathname !== "/" || !auth?.access?.is_admin) return false;
  return !userSelfDetails?.scan_directory;
}

/** Whether the list can be selected: not a read-only view, except a contributor's album (#464). */
function canSelectPhotos(isPublic: boolean, contributor: boolean | undefined): boolean {
  return !isPublic || contributor === true;
}

/** Days follow the user's photo order (#2712), an event's always read oldest first; a flat list has none. */
function listPhotoOrder(isDateView: boolean, eventOrder: boolean | undefined): "setting" | "events" | undefined {
  if (!isDateView) return undefined;
  return eventOrder === true ? "events" : "setting";
}

/** The count line says "Oldest first" where the user's order puts the days that way. */
function showsOldestFirst(listOrder: "setting" | "events" | undefined, userOrder: PhotoOrder): boolean {
  return listOrder === "setting" && userOrder === "oldest";
}

function pageOrSettingOldestFirst(
  listOrder: "setting" | "events" | undefined,
  userOrder: PhotoOrder,
  sort: SearchSort | undefined,
  isDateView: boolean
): boolean {
  if (sort === undefined) return showsOldestFirst(listOrder, userOrder);
  return isDateView && sort === "oldest";
}

function sizeSortCap(sort: SearchSort | undefined, shown: number, total: number | undefined): SizeCap | undefined {
  if (sort === undefined || !isSizeSort(sort) || total === undefined || total <= shown) return undefined;
  return { sort, shown, total };
}

function selectAllScope(
  listed: number,
  total: number | undefined,
  query: BulkPhotoQuery | undefined
): { total: number; query: BulkPhotoQuery | undefined } {
  if (total !== undefined && total > listed) return { total, query: undefined };
  return { total: listed, query };
}

/** Still loading: the parent's data, or (outside public pages) who is looking. */
function isListLoading(loading: boolean, isPublic: boolean, userDetailsLoading: boolean): boolean {
  return loading || (!isPublic && userDetailsLoading);
}

function PhotoListViewComponent({
  title,
  loading,
  photoset,
  idx2hash,
  selectable: selectableList,
  isPublic = false,
  publicAlbumSlug,
  numberOfItems = 0,
  updateGroups,
  updateItems,
  date,
  dayHeaderPrefix,
  groupNote,
  header,
  titleOrder,
  additionalSubHeader,
  titleBadge,
  titleLeading,
  albumID,
  ownerUsername,
  albumLocked = false,
  contributor,
  emptyStateConfig,
  error,
  photosetQuery,
  trashSnapshot,
  mediaType,
  countsVideos = false,
  headerActions,
  headerMenu,
  timelineShows,
  filterBar,
  banner,
  slideshow = false,
  onSlideshowClose,
  eventOrder,
  collection,
  sort,
  sortTotal,
}: Props) {
  const { height } = useViewportSize();
  const pigRef = useRef<PigHandle<PigPhoto>>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  // The sticky header the grid scrolls under: the scroll scrubber starts below it.
  const headerRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  // Skip user details query on public pages
  const { data: userSelfDetails, isLoading: userDetailsLoading } = useCurrentUserSelfDetailsQuery(isPublic);
  const { data: auth } = useAccessToken();

  // Combined loading state - wait for both parent loading and user details (skip on public pages)
  const isLoading = isListLoading(loading, isPublic, userDetailsLoading);
  const { dataForScrollIndicator, gridHeight } = usePhotoListScrollScrubber(isLoading, pigRef);

  const isFirstTimeSetup = isFirstTimeSetupView(isLoading, location.pathname, auth, userSelfDetails);

  const preferences = usePhotoListPreferences(userSelfDetails);
  const { localImageScale, localTextAlignment, localHeaderSize, localScrubberStyle } = preferences;

  const lightbox = usePhotoListLightbox(idx2hash, pigRef, gridRef, { ready: !isLoading, isPublic });
  const slideshowState = usePhotoListSlideshow(idx2hash, lightbox, { slideshow, ready: !isLoading, onSlideshowClose });

  const isDateView = photoset !== idx2hash;
  const photoOrder = sort === undefined ? listPhotoOrder(isDateView, eventOrder) : undefined;
  // Pig re-lays-out the whole grid whenever `imageData` changes identity, so
  // only re-format the date groups when the photoset itself changes.
  const photos = useMemo(
    () => (isDateView && isDateGroupList(photoset) ? formatDateForPhotoGroups(photoset, groupNote) : photoset),
    [isDateView, photoset, groupNote]
  );

  const numDatedDays = useMemo(
    () => (isDateView && isDateGroupList(photoset) ? photoset.filter(isDatedGroup).length : undefined),
    [isDateView, photoset]
  );

  const idx2hashRef = useRef(idx2hash);

  useEffect(() => {
    idx2hashRef.current = idx2hash;
  }, [idx2hash]);

  // The lightbox is a chunk of its own: fetched once the grid has settled, so a click opens it at once.
  useEffect(() => whenIdle(lightboxChunk.prefetch), []);

  const { throttledUpdateGroups, throttledUpdateItems } = usePhotoListThrottledUpdates(updateGroups, updateItems);
  const viewOnly = useDemoSite() !== null;
  const selectable = selectableList && !viewOnly;
  const { total: totalCount, query: selectAllQuery } = selectAllScope(
    numberOfItems || idx2hash.length,
    sortTotal,
    photosetQuery
  );

  const { selection, readSelection, dispatch, handleSelection, handleSelections, pigSelectedItems } =
    usePhotoListSelection(idx2hash, mediaType, selectAllQuery, !isLoading);
  const dialogs = usePhotoListDialogs({ isPublic, readSelection, hotkeyEnabled: !lightbox.lightboxOpen });
  const setAlbumCover = usePhotoListAlbumCover(albumID, selection.kind === "some" ? selection.items : []);
  const selectMode = usePhotoListSelectMode(selection, dispatch, !lightbox.lightboxOpen);

  const handleClick = usePhotoListClick({
    idx2hashRef,
    selectable,
    readSelection,
    handleSelection,
    handleSelections,
    currentImageIndexRef: lightbox.currentImageIndexRef,
    showLightbox: lightbox.showLightbox,
  });

  // Use live prop length so UI reflects data availability immediately on load
  const getNumPhotos = () => idx2hash.length;
  // Read-only views select nothing, except a contributor's album, where they remove their own.
  const canSelect = !viewOnly && canSelectPhotos(isPublic, contributor);
  const isUserAlbum = location.pathname.startsWith("/album/user/");
  // While selecting, the selection bar takes the header's place (Google Photos, Immich): the
  // title and toolbar come back when select mode ends.
  const showsSelectionBar = !isLoading && canSelect && getNumPhotos() > 0 && selectMode.selecting;

  return (
    <RemoveScroll enabled={lightbox.lightboxOpen}>
      {header !== null && (
        <Box className={classes.header} ref={headerRef}>
          {header ??
            (showsSelectionBar ? null : (
              // One PageHeader on every page: title and count on the left, the toolbar on the
              // right, centred on them (on a phone too, where it stays on the title's row).
              <DefaultHeader
                loading={isLoading}
                numPhotosetItems={photos.length || 0}
                numDatedDays={numDatedDays}
                numPhotos={getNumPhotos()}
                title={title}
                titleBadge={titleBadge}
                titleLeading={titleLeading}
                dayHeaderPrefix={dayHeaderPrefix}
                date={date}
                additionalSubHeader={additionalSubHeader}
                sizeCap={sizeSortCap(sort, getNumPhotos(), sortTotal)}
                hasEmptyState={!!emptyStateConfig && !isFirstTimeSetup}
                isPublic={isPublic}
                countsVideos={countsVideos || mediaType === "videos" || location.pathname.startsWith("/videos")}
                titleOrder={titleOrder}
                filterHint={mediaType === undefined ? undefined : <MediaTypeHint />}
                oldestFirst={pageOrSettingOldestFirst(photoOrder, preferences.photoOrder, sort, isDateView)}
                collection={collection}
                actions={
                  isFirstTimeSetup ? undefined : (
                    <PhotoListToolbar
                      headerActions={headerActions}
                      headerMenu={headerMenu}
                      listControls={!isLoading && canSelect}
                      hasPhotos={getNumPhotos() > 0}
                      mediaFilter={mediaType !== undefined}
                      preferences={preferences}
                      photoOrder={photoOrder}
                      timelineShows={timelineShows}
                      selectMode={
                        selectable
                          ? {
                              selecting: selectMode.selecting,
                              onToggle: selectMode.toggle,
                              ref: selectMode.selectButtonRef,
                            }
                          : undefined
                      }
                    />
                  )
                }
              />
            ))}
          {header === undefined && !showsSelectionBar && filterBar}
          {showsSelectionBar && (
            <PhotoListSelectionBar
              selection={selection}
              idx2hash={idx2hash}
              dispatch={dispatch}
              photosetQuery={selectAllQuery}
              trashSnapshot={trashSnapshot ?? null}
              totalCount={totalCount}
              albumID={albumID}
              ownerUsername={ownerUsername}
              albumLocked={albumLocked}
              contributor={contributor === true}
              title={title}
              setAlbumCover={setAlbumCover}
              dialogs={dialogs}
              onClose={selectMode.exit}
              closeRef={selectMode.closeButtonRef}
            />
          )}
        </Box>
      )}
      {/* Out of the way while selecting (the Memories strip): the bar sits over the grid only */}
      {selectMode.selecting ? null : banner}
      {!isLoading && photos.length > 0 ? (
        <ScrollScrubber
          scrollPositions={dataForScrollIndicator}
          scrollToY={scrollToY}
          targetHeight={gridHeight.current}
          type={ScrollerType.enum.date}
          variant={localScrubberStyle}
          stickyHeader={headerRef}
        >
          <Box px={PAGE_GUTTER_PX} py={10} ref={gridRef} data-selecting={selectMode.selecting}>
            <FileSizeMarksContext value={sort !== undefined && isSizeSort(sort)}>
              <Pig<PigPhoto>
                ref={pigRef}
                className={SCROLL_SCRUBBER_TARGET}
                imageData={photos}
                selectable={selectable}
                selectedItems={pigSelectedItems}
                handleSelection={handleSelection}
                handleClick={handleClick}
                scaleOfImages={localImageScale}
                groupByDate={isDateView}
                getUrl={getTileUrl}
                toprightoverlay={TopRightOverlay}
                bottomleftoverlay={BottomLeftOverlay}
                bottomrightoverlay={BottomRightOverlay}
                numberOfItems={numberOfItems}
                updateItems={updateItems ? throttledUpdateItems : noop}
                updateGroups={updateGroups ? throttledUpdateGroups : noop}
                bgColor="inherit"
                textAlignment={localTextAlignment}
                headerSize={localHeaderSize}
              />
            </FileSizeMarksContext>
          </Box>
        </ScrollScrubber>
      ) : (
        <PhotoListFallback
          isLoading={isLoading}
          error={error}
          emptyStateConfig={emptyStateConfig}
          isFirstTimeSetup={isFirstTimeSetup}
        />
      )}

      <div
        style={{
          position: "fixed",
          right: 0,
          height: height - TOP_MENU_HEIGHT,
          width: TIMELINE_SCROLL_WIDTH,
        }}
      />

      <PhotoListDialogs
        dialogs={dialogs}
        lightbox={lightbox}
        slideshow={slideshowState}
        publicAlbumSlug={publicAlbumSlug}
        isPublic={isPublic}
        isUserAlbum={isUserAlbum}
        albumID={albumID}
        idx2hash={idx2hash}
        title={title}
        selected={selectedOf(selection, totalCount)}
        onSelectionDone={selectMode.exit}
      />
    </RemoveScroll>
  );
}

// Default shallow comparison: a custom comparator that only looked at a few
// props silently dropped changes to title, photoset, header, emptyStateConfig,
// updateGroups, etc. Callers should pass stable (memoised) props.
export const PhotoListView = React.memo(PhotoListViewComponent);
