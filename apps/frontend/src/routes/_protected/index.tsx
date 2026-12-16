import { Photoset } from "@librephotos/api-client";
import { IconFilterOff as FilterOff, IconPhoto as Photo } from "@tabler/icons-react";
import { createFileRoute } from "@tanstack/react-router";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useDateAlbumDayPages, useFetchDateAlbumsQuery } from "../../api_client/albums/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks";
import { useListFailure } from "../../components/common/useListFailure";
import { TimelineLibrariesNote } from "../../components/libraryShare/TimelineLibrariesNote";
import { MemoriesStrip } from "../../components/memories/MemoriesStrip";
import { PhotoListView } from "../../components/photolist/PhotoListView";
import type { EmptyStateConfig } from "../../components/photolist/PhotoListView";
import { validatePhotoSearch } from "../../components/photolist/photoSearch";
import {
  hidesFromTimeline,
  SHOW_EVERYTHING,
  timelineFilterToBulkQuery,
} from "../../components/photolist/timelineFilter";
import { useGroupedPhotos } from "../../components/photolist/useGroupedPhotos";
import { useHasNoScanDirectory } from "../../components/photolist/useScanEmptyStateAction";
import { useTimelineFilter } from "../../components/photolist/useTimelineFilter";
import { useWatchedEmptyText } from "../../components/photolist/useWatchedEmptyText";
import { PreparationNotice } from "../../components/preparation/PreparationNotice";
import { useTimelinePreparation } from "../../components/preparation/useTimelinePreparation";
import { useOptionalUploadProcessing } from "../../components/upload";
import { importCounts } from "../../components/upload/uploadProcessing";

export const Route = createFileRoute("/_protected/")({
  component: TimestampPhotos,
  validateSearch: validatePhotoSearch,
});

function TimestampPhotos() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUserSelfDetailsQuery();
  // Uploads still being imported (#2739): the photos are on their way, like a running scan's.
  const openImports = useOptionalUploadProcessing()?.openImports;
  // Only an admin can set a user's scan folder, so "Go to Library" would be a
  // dead end; point at what others shared instead.
  const hasNoScanDirectory = useHasNoScanDirectory();
  const watched = useWatchedEmptyText("photos");
  const { filter, ready: filterReady, change, libraryEmpty, failure: filterFailure, showsLabels } = useTimelineFilter();

  // Waits for the saved default: fetching before it loaded would show (and
  // cache) the unfiltered library for a moment.
  const photosQuery = useFetchDateAlbumsQuery(
    // With the libraries others share with me and I show in my timeline (#2731).
    { photosetType: Photoset.NONE, timelineFilter: filter, withLibraries: true },
    { skip: !filterReady }
  );
  const { data: photosGroupedByDate, isLoading, refetch, isRefetching } = photosQuery;
  const listFailure = useListFailure(photosQuery);

  const { groups, photosFlat } = useGroupedPhotos(photosGroupedByDate);

  // Pig reports the date groups on screen; their placeholder tiles name the
  // pages of those days still to load. Pages are keyed by the filter, so after
  // it changes a day of the old list is not requested again under the new one.
  const getAlbums = useDateAlbumDayPages(
    { photosetType: Photoset.NONE, timelineFilter: filter, withLibraries: true },
    { skip: !filterReady }
  );

  const hidesPhotos = hidesFromTimeline(filter) && !libraryEmpty;
  const { preparing, firstScan, isChecking } = useTimelinePreparation({
    isShown: groups.length === 0 && !hidesPhotos,
    isRefreshing: isRefetching,
  });

  const emptyStateConfig: EmptyStateConfig = useMemo(() => {
    if (preparing !== undefined) return preparing;

    if (openImports && openImports.length > 0) {
      const { ready, total } = importCounts(openImports);
      return {
        icon: <Photo size={40} />,
        title: t("emptystate.importing.title"),
        description: t("emptystate.importing.description"),
        actionLabel: t("emptystate.scanning.refreshButton"),
        onAction: () => refetch(),
        progress: { current: ready, target: total },
      };
    }

    if (hidesPhotos) {
      return {
        icon: <FilterOff size={40} />,
        title: t("timelinefilter.empty.title"),
        description: t("timelinefilter.empty.hint"),
        actionLabel: t("timelinefilter.empty.action"),
        onAction: () => change(() => SHOW_EVERYTHING),
      };
    }

    if (hasNoScanDirectory) {
      return {
        icon: <Photo size={40} />,
        title: t("emptystate.photos.title"),
        description: t("emptystate.photos.noscandirectory"),
        actionLabel: t("sidemenu.sharedwithyou"),
        actionLink: "/sharing/withme/albums",
      };
    }

    return {
      icon: <Photo size={40} />,
      title: t("emptystate.photos.title"),
      description: watched ?? t("emptystate.photos.description"),
      actionLabel: t("emptystate.goToLibrary"),
      actionLink: "/library",
    };
  }, [t, preparing, openImports, refetch, hidesPhotos, change, hasNoScanDirectory, watched]);

  // Select-all carries the filter on screen, so "select all, then delete"
  // never reaches the screenshots or documents the timeline hides.
  const photosetQuery = useMemo(() => timelineFilterToBulkQuery(filter), [filter]);

  const subHeader = useMemo(
    () =>
      firstScan === null ? undefined : (
        <PreparationNotice title={t("preparation.reading.title")} description={firstScan} />
      ),
    [firstScan, t]
  );
  // Whose libraries the timeline shows besides mine (#2731), beside the title.
  const librariesNote = useMemo(() => <TimelineLibrariesNote />, []);

  const timelineShows = useMemo(
    () => (filterReady ? { filter, onChange: change, showsLabels } : undefined),
    [filterReady, filter, change, showsLabels]
  );

  const showMemories = user !== undefined && user.show_memories_in_timeline !== false;
  const memoriesStrip = useMemo(() => (showMemories ? <MemoriesStrip /> : undefined), [showMemories]);

  return (
    <PhotoListView
      title={t("photos.photos")}
      loading={isLoading || isChecking || (!filterReady && !filterFailure)}
      photoset={groups}
      idx2hash={photosFlat}
      updateGroups={getAlbums}
      selectable
      emptyStateConfig={emptyStateConfig}
      error={listFailure ?? filterFailure}
      photosetQuery={photosetQuery}
      additionalSubHeader={subHeader}
      titleBadge={librariesNote}
      timelineShows={timelineShows}
      banner={memoriesStrip}
    />
  );
}
