import { Box, Group, RemoveScroll, Stack } from "@mantine/core";
import { useCallbackRef, useDebouncedCallback, useDisclosure } from "@mantine/hooks";
import { getRouteApi } from "@tanstack/react-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PAGE_GUTTER_PX, TOP_MENU_HEIGHT } from "../../uiConstants";
import { usePersonGroupFilter } from "../album/usePersonGroupFilter";
import { Lightbox } from "../lightbox";
import { ModalPersonEdit } from "../modals/ModalPersonEdit";
import { PageHeader } from "../PageHeader";
import { useContentBoxSize } from "../virtual/useContentBoxSize";
import { FaceActionDialogs } from "./FaceActionDialogs";
import { isFoldable } from "./faceGridRows";
import type { FacesTabLists } from "./facesCounters";
import { FacesEmptyState } from "./FacesEmptyState";
import type { FacesTab } from "./facesTab";
import toolbarClasses from "./FacesToolbar.module.css";
import { faceVideoStart, withFaceVideoStart } from "./faceVideoStart";
import type { FaceVideoStart } from "./faceVideoStart";
import { HeaderButtons } from "./HeaderButtons";
import { useCollapsedPersons } from "./hooks/useCollapsedPersons";
import { useFaceActions } from "./hooks/useFaceActions";
import { useFaceDataFetching } from "./hooks/useFaceDataFetching";
import type { FaceGroupPage } from "./hooks/useFaceDataFetching";
import { useFaceSelection } from "./hooks/useFaceSelection";
import { useSelectedFaceActions } from "./hooks/useSelectedFaceActions";
import { useTabScrollPositions } from "./hooks/useTabScrollPositions";
import { useTabScrollRequest } from "./hooks/useTabScrollRequest";
import { useVirtualizedGrid } from "./hooks/useVirtualizedGrid";
import type { FaceCell, FaceSelection, GridCell } from "./hooks/useVirtualizedGrid";
import { NamingGuide, useNamingGuide } from "./NamingGuide";
import { TabComponent } from "./TabComponent";
import { VirtualizedGridComponent } from "./VirtualizedGridComponent";

const routeApi = getRouteApi("/_protected/faces");

/** The name of the person the page is narrowed to ("" until a list holding them loads), if any. */
function personFilterName(lists: FacesTabLists, person: number | undefined): string | undefined {
  if (person === undefined) return undefined;
  return [...lists.labeled, ...lists.inferred, ...lists.deleted].find(group => group.id === person)?.name ?? "";
}

export function FaceDashboard() {
  // Columns are laid out in the grid's content box (the container pads it), so size them from that
  const { ref, width } = useContentBoxSize<HTMLDivElement>();
  const { t } = useTranslation();

  const search = routeApi.useSearch();
  const { tab: activeTab, method: analysisMethod, orderBy, minConfidence, personOrder } = search;
  // The people of one group only (#1126), in the Labeled and Inferred tabs
  const { groups: personGroups, groupId } = usePersonGroupFilter(search.group);

  // Tab scroll positions from localStorage
  const { tabPositions, updatePosition } = useTabScrollPositions();

  // Folded person groups from localStorage
  const { collapsedPersons, toggleCollapsed, setCollapsedForTab } = useCollapsedPersons();

  const guide = useNamingGuide();
  const toolbar = useRef<HTMLDivElement>(null);
  const closeGuide = () => {
    guide.hide();
    toolbar.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  };

  // State
  const [modalPersonEditOpen, { open: openModalPersonEdit, close: closeModalPersonEdit }] = useDisclosure(false);
  // The faces the Label faces dialog names: a cluster's ("Add a name"), or null for the selection
  const [labelTarget, setLabelTarget] = useState<FaceSelection[] | null>(null);
  const { scrollTo, onScrolled } = useTabScrollRequest(activeTab, tabPositions);
  const [groups, setGroups] = useState<FaceGroupPage[]>([]);

  // Simple lightbox state management
  const [lightboxOpen, { open: openLightbox, close: hideLightbox }] = useDisclosure(false);
  const [lightboxImageId, setLightboxImageId] = useState("");
  // Opened from a face in a later frame of a video: the video starts there (#2762).
  const [lightboxStart, setLightboxStart] = useState<FaceVideoStart | null>(null);

  const {
    lists,
    fetchingLabeledFacesList,
    fetchingInferredFacesList,
    fetchingDeletedFacesList,
    idx2hash,
    listsVersion,
  } = useFaceDataFetching(
    groups,
    activeTab,
    analysisMethod,
    orderBy,
    minConfidence,
    personOrder,
    groupId,
    search.person
  );

  const showLightbox = useCallback(
    (imageId: string, isValid: boolean) => {
      if (isValid) {
        setLightboxImageId(imageId);
        openLightbox();
      }
    },
    [openLightbox]
  );

  const closeLightbox = useCallback(() => {
    hideLightbox();
    setLightboxImageId("");
  }, [hideLightbox]);

  // Confirm, Not this person, Label as… and Delete on one face (#599)
  const faceActions = useFaceActions();
  const { clearPending } = faceActions;

  // Event handlers. One function for the dashboard's lifetime: the faces are memoized, and a new
  // handler on every list change would draw each face on screen again after every edit.
  const handleShowClick = useCallbackRef((event: React.MouseEvent, item: FaceCell) => {
    // Like idx2hash: the server never sends a face without its photo.
    const photoId = item.photo ?? "";
    const index = idx2hash.findIndex(image => image.id === photoId);
    setLightboxStart(faceVideoStart(lists[activeTab], item));
    showLightbox(photoId, index >= 0);
  });
  const lightboxItems = useMemo(() => withFaceVideoStart(idx2hash, lightboxStart), [idx2hash, lightboxStart]);

  // Debounced localStorage save - doesn't trigger re-renders, just persists position
  // A save still pending when the dashboard closes is made then (lodash's debounce made it 300 ms later).
  const debouncedSavePosition = useDebouncedCallback(
    (tab: FacesTab, pos: number) => {
      updatePosition(tab, pos);
    },
    { delay: 300, flushOnUnmount: true }
  );

  // Track scroll position in ref (no re-renders) for persistence only
  const currentScrollTop = useRef(0);

  const handleGridScroll = useCallback(
    ({ scrollTop }: { scrollTop: number }) => {
      currentScrollTop.current = scrollTop;

      onScrolled();
      // Debounced save to localStorage - no state update, no re-render
      debouncedSavePosition(activeTab, scrollTop);
    },
    [onScrolled, activeTab, debouncedSavePosition]
  );

  // Create grid utilities object that we'll use for selection logic
  const gridUtils = useMemo(() => {
    // We need to initialize with cell calculation functions
    // that will be replaced after the grid is initialized
    const utils = {
      getFlattenedCells: (): GridCell[] => [],
      getFacesInRange: (start: GridCell, end: GridCell) => {
        const allFaces = utils.getFlattenedCells();
        const startIndex = allFaces.indexOf(start);
        const endIndex = allFaces.indexOf(end);
        return allFaces.slice(Math.min(startIndex, endIndex), Math.max(startIndex, endIndex) + 1);
      },
    };
    return utils;
  }, []);

  // The tabs, filters and orders show different faces: a selection does not outlive its list
  const selectionScope = JSON.stringify([
    activeTab,
    analysisMethod,
    orderBy,
    minConfidence,
    personOrder,
    groupId,
    search.person,
  ]);
  const { selectedFaces, handleCellClick, clearSelection, setSelectedFaces, dropFaces } = useFaceSelection(
    gridUtils.getFacesInRange,
    selectionScope
  );
  const selectionActions = useSelectedFaceActions(selectedFaces, dropFaces, faceActions.track);

  // Initialize the virtualized grid
  // Only pass scrollTo for programmatic scrolling (tab switches), not tabPositions
  // The Grid manages its own scroll position during user scrolling
  const virtualGrid = useVirtualizedGrid(
    activeTab,
    lists,
    handleCellClick,
    handleShowClick,
    setGroups,
    scrollTo ?? undefined, // Only pass when we want to programmatically scroll
    handleGridScroll,
    selectedFaces.length > 0, // selectMode
    selectedFaces,
    setSelectedFaces,
    analysisMethod,
    width,
    collapsedPersons,
    listsVersion
  );

  const handleToggleCollapse = useCallback(
    (personId: number) => toggleCollapsed(activeTab, personId),
    [activeTab, toggleCollapsed]
  );

  // Give the grid utilities the grid's cells once it is initialized. getFacesInRange reads them
  // through getFlattenedCells and stays the same function: the selection's click handler is built
  // on it, and a new one on every render drew every face on screen again.
  useEffect(() => {
    gridUtils.getFlattenedCells = virtualGrid.getFlattenedCells;
  }, [gridUtils, virtualGrid.getFlattenedCells]);

  // "Add a name" on a cluster: the Label faces dialog names its faces, leaving the selection be
  const nameGroup = useCallback(
    (faces: FaceSelection[]) => {
      setLabelTarget(faces);
      openModalPersonEdit();
    },
    [openModalPersonEdit]
  );

  // The tabs show other lists: a face rejected on Labeled shows up on Unknown, and is not pending there
  const prevTabRef = useRef(activeTab);
  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      clearPending();
      prevTabRef.current = activeTab;
    }
  }, [activeTab, clearPending]);

  const handleLightboxImageChange = useCallback((imageId: string) => {
    setLightboxImageId(imageId);
  }, []);

  // Check if the current tab has any faces
  const fetchingByTab: Record<FacesTab, boolean> = {
    labeled: fetchingLabeledFacesList,
    inferred: fetchingInferredFacesList,
    unknown: fetchingInferredFacesList,
    deleted: fetchingDeletedFacesList,
  };
  const isFetching = fetchingByTab[activeTab];
  const currentTabList = lists[activeTab];
  const hasFaces = currentTabList.length > 0;
  const hasAnyFace = Object.values(lists).some(list => list.length > 0);
  const collapsedInActiveTab = collapsedPersons[activeTab];
  // Only a group with more faces than its tile shows folds
  const foldable = useMemo(() => currentTabList.filter(isFoldable), [currentTabList]);
  const allCollapsed = foldable.length > 0 && foldable.every(person => collapsedInActiveTab.has(person.id));

  const toggleAllCollapsed = useCallback(() => {
    setCollapsedForTab(activeTab, allCollapsed ? [] : foldable.map(person => person.id));
  }, [activeTab, allCollapsed, foldable, setCollapsedForTab]);

  return (
    <RemoveScroll enabled={lightboxOpen}>
      <Stack h={`calc(100vh - ${TOP_MENU_HEIGHT}px)`} gap="xs">
        <PageHeader title={t("sidemenu.facerecognition")} />
        {/* One toolbar row: the tabs, then Sort, Filter and the tools, or what to do with a selection */}
        <Group ref={toolbar} px={PAGE_GUTTER_PX} justify="space-between" gap="xs" className={toolbarClasses.toolbar}>
          <TabComponent
            fetchingLabeledFacesList={fetchingLabeledFacesList}
            fetchingInferredFacesList={fetchingInferredFacesList}
            fetchingDeletedFacesList={fetchingDeletedFacesList}
            lists={lists}
          />
          <HeaderButtons
            selectMode={selectedFaces.length > 0}
            selectedFaces={selectedFaces}
            changeSelectMode={clearSelection}
            addFaces={() => {
              if (selectedFaces.length === 0) return;
              setLabelTarget(null);
              openModalPersonEdit();
            }}
            deleteFaces={selectionActions.deleteSelected}
            notThisPerson={selectionActions.rejectSelected}
            restoreFaces={selectionActions.restoreSelected}
            allCollapsed={allCollapsed}
            toggleAllCollapsed={toggleAllCollapsed}
            canCollapse={foldable.length > 0}
            personGroups={personGroups}
            groupId={groupId}
            personFilter={personFilterName(lists, search.person)}
            showGuide={hasAnyFace ? guide.show : undefined}
          />
        </Group>
        {guide.shown && hasAnyFace && (
          <Box px={PAGE_GUTTER_PX}>
            <NamingGuide activeTab={activeTab} lists={lists} onClose={closeGuide} />
          </Box>
        )}
        {!isFetching && !hasFaces ? (
          <FacesEmptyState
            activeTab={activeTab}
            lists={lists}
            fetching={fetchingLabeledFacesList || fetchingInferredFacesList || fetchingDeletedFacesList}
          />
        ) : (
          <VirtualizedGridComponent
            containerRef={ref}
            gridRef={virtualGrid.gridRef}
            gridHeight={virtualGrid.gridHeight}
            getCellContentsForTab={virtualGrid.getCellContentsForTab}
            getScrollPositions={virtualGrid.getScrollPositions}
            handleScrubberScroll={virtualGrid.handleScrubberScroll}
            onSectionRendered={virtualGrid.onSectionRendered}
            scrollPosition={virtualGrid.scrollPosition}
            onScroll={virtualGrid.onScroll}
            handleCellClick={virtualGrid.handleCellClick}
            handleShowClick={virtualGrid.handleShowClick}
            selectMode={virtualGrid.selectMode}
            selectedFaces={virtualGrid.selectedFaces}
            setSelectedFaces={virtualGrid.setSelectedFaces}
            activeTab={activeTab}
            layout={virtualGrid.layout}
            onToggleCollapse={handleToggleCollapse}
            faceActions={faceActions.actions}
            pendingFaceIds={faceActions.pendingFaceIds}
            showScrubber={personOrder === "name"}
            onNameGroup={nameGroup}
          />
        )}
        <ModalPersonEdit
          isOpen={modalPersonEditOpen}
          onRequestClose={closeModalPersonEdit}
          selectedFaces={labelTarget ?? selectedFaces}
          onPersonChosen={personName => selectionActions.label(labelTarget ?? selectedFaces, personName)}
        />
        <FaceActionDialogs state={faceActions} />
        {lightboxOpen && (
          <Lightbox
            isPublic={false}
            idx2hash={lightboxItems}
            selectedImage={lightboxImageId}
            onChangedIndex={() => {}}
            onCloseRequest={closeLightbox}
            onImageChange={handleLightboxImageChange}
          />
        )}
      </Stack>
    </RemoveScroll>
  );
}
