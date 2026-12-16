import type { BulkPhotoQuery } from "@librephotos/api-client";
import { IconMapPinOff as MapPinOff } from "@tabler/icons-react";
import { createFileRoute } from "@tanstack/react-router";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useFetchPhotosWithoutLocationPages } from "../../api_client/photos/hooks/useFetchPhotosWithoutLocationPages";
import { useListFailure } from "../../components/common/useListFailure";
import type { EmptyStateConfig } from "../../components/photolist/PhotoListView";
import { PhotoListView } from "../../components/photolist/PhotoListView";
import { validatePhotoSearch } from "../../components/photolist/photoSearch";
import { usePagedPhotoList, useRequestedPages } from "../../components/photolist/usePagedPhotoList";

// The page loads 100 photos at a time, so select all names the whole set for the server.
// The list shows stacked photos too, not only each stack's primary photo.
const NO_LOCATION_QUERY: BulkPhotoQuery = { no_location: true, show_all_stack_photos: true };

export const Route = createFileRoute("/_protected/nolocation")({
  component: NoLocationPhotosView,
  validateSearch: validatePhotoSearch,
});

function NoLocationPhotosView() {
  const { t } = useTranslation();
  const requested = useRequestedPages();
  const photoPages = useFetchPhotosWithoutLocationPages(requested.pages);
  const { photosFlat, loadVisiblePage, firstPage } = usePagedPhotoList(requested, photoPages);
  const listFailure = useListFailure(firstPage);

  const emptyStateConfig: EmptyStateConfig = useMemo(
    () => ({
      icon: <MapPinOff size={40} />,
      title: t("emptystate.nolocation.title"),
      description: t("emptystate.nolocation.description"),
    }),
    [t]
  );

  return (
    <PhotoListView
      title={t("photos.nolocation")}
      loading={firstPage.data === undefined && !firstPage.isError}
      photoset={photosFlat}
      idx2hash={photosFlat}
      numberOfItems={photosFlat.length}
      updateItems={loadVisiblePage}
      selectable
      photosetQuery={NO_LOCATION_QUERY}
      emptyStateConfig={emptyStateConfig}
      error={listFailure}
    />
  );
}
