import { Box, Group, RemoveScroll, Stack } from "@mantine/core";
import { useDebouncedCallback, useDisclosure, useMergedRef } from "@mantine/hooks";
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
import { FACE_KEYS_HINT_ID } from "./FaceComponent";
import { isFoldable } from "./faceGridRows";
import type { FacesTabLists } from "./facesCounters";
import { FacesEmptyState } from "./FacesEmptyState";
import type { FacesTab } from "./facesTab";
import toolbarClasses from "./FacesToolbar.module.css";
import { HeaderButtons } from "./HeaderButtons";
import { useCollapsedPersons } from "./hooks/useCollapsedPersons";
import { useFaceActions } from "./hooks/useFaceActions";
import { useFaceAnswers } from "./hooks/useFaceAnswers";
import { useFaceDataFetching } from "./hooks/useFaceDataFetching";
import type { FaceGroupPage } from "./hooks/useFaceDataFetching";
import { useFaceSelection } from "./hooks/useFaceSelection";
import { useSelectedFaceActions } from "./hooks/useSelectedFaceActions";
import { useSelectionToolbar } from "./hooks/useSelectionToolbar";
import { useTabScrollPositions } from "./hooks/useTabScrollPositions";
import { useTabScrollRequest } from "./hooks/useTabScrollRequest";
import { useVirtualizedGrid } from "./hooks/useVirtualizedGrid";
import type { FaceSelection, GridCell } from "./hooks/useVirtualizedGrid";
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

  const {
    lists,
    fetchingLabeledFacesList,
    fetchingInferredFacesList,
    fetchingDeletedFacesList,
    facesOf,
    requestViewerPages,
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

  // Confirm, Not this person, Label as… and Delete on one face (#599)
  const faceActions = useFaceActions();
  const { clearPending } = faceActions;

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
  const faceSelection = useFaceSelection(gridUtils.getFacesInRange, selectionScope);
  const { selectedFaces, handleCellClick, clearSelection, setSelectedFaces, dropFaces } = faceSelection;
  const selectionActions = useSelectedFaceActions(selectedFaces, dropFaces, faceActions);

  // Initialize the virtualized grid
  // Only pass scrollTo for programmatic scrolling (tab switches), not tabPositions
  // The Grid manages its own scroll position during user scrolling
  const virtualGrid = useVirtualizedGrid(
    activeTab,
    lists,
    handleCellClick,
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

  const gridBox = useRef<HTMLDivElement>(null);
  const gridRef = useMergedRef(ref, gridBox);
  const answers = useFaceAnswers({
    tab: activeTab,
    method: analysisMethod,
    scope: selectionScope,
    groups: lists[activeTab],
    rows: virtualGrid.getCellContentsForTab(activeTab),
    container: gridBox,
    scrollToFace: virtualGrid.scrollToFace,
    faceActions,
    selectedFaces,
    dropFaces,
    selectionVersion: faceSelection.selectionVersion,
    addToSelection: faceSelection.addToSelection,
    selection: selectionActions,
    requestPages: requestViewerPages,
    facesOf,
  });
  const { lightbox } = answers;
  const selectionToolbar = useSelectionToolbar({
    tab: activeTab,
    selectedFaces,
    plan: answers.plan,
    single: answers.single,
    confirm: answers.confirmSelection,
    clear: clearSelection,
    name: () => {
      setLabelTarget(null);
      openModalPersonEdit();
    },
    selection: selectionActions,
  });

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
    <RemoveScroll enabled={lightbox.shownId !== null}>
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
            selection={selectionToolbar(false)}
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
            containerRef={gridRef}
            gridRef={virtualGrid.gridRef}
            gridHeight={virtualGrid.gridHeight}
            getCellContentsForTab={virtualGrid.getCellContentsForTab}
            getScrollPositions={virtualGrid.getScrollPositions}
            handleScrubberScroll={virtualGrid.handleScrubberScroll}
            onSectionRendered={virtualGrid.onSectionRendered}
            scrollPosition={virtualGrid.scrollPosition}
            onScroll={virtualGrid.onScroll}
            handleCellClick={virtualGrid.handleCellClick}
            handleShowClick={answers.showClick}
            selectMode={virtualGrid.selectMode}
            selectedFaces={virtualGrid.selectedFaces}
            setSelectedFaces={virtualGrid.setSelectedFaces}
            activeTab={activeTab}
            layout={virtualGrid.layout}
            onToggleCollapse={handleToggleCollapse}
            faceActions={answers.actions}
            onKey={answers.onKey}
            groupLoads={answers.groupLoads}
            pendingFaceIds={faceActions.pendingFaceIds}
            showScrubber={personOrder === "name"}
            onNameGroup={nameGroup}
          />
        )}
        {selectionToolbar(true)}
        <span id={FACE_KEYS_HINT_ID} hidden>
          {t("facesdashboard.keyshint")}
        </span>
        <ModalPersonEdit
          isOpen={modalPersonEditOpen}
          onRequestClose={closeModalPersonEdit}
          selectedFaces={labelTarget ?? selectedFaces}
          onPersonChosen={personName => selectionActions.label(labelTarget ?? selectedFaces, personName)}
        />
        <FaceActionDialogs state={faceActions} />
        {lightbox.shownId !== null && (
          <Lightbox
            isPublic={false}
            idx2hash={lightbox.items}
            selectedImage={lightbox.shownId}
            extrasOf={lightbox.extrasOf}
            onChangedIndex={lightbox.onChangedIndex}
            onCloseRequest={lightbox.close}
            onImageChange={lightbox.onImageChange}
          />
        )}
      </Stack>
    </RemoveScroll>
  );
}
