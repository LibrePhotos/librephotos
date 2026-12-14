import { IconTags as Tags } from "@tabler/icons-react";
import { createFileRoute } from "@tanstack/react-router";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useFetchThingsAlbumQuery } from "../../../api_client/albums/hooks";
import { albumNotFoundState } from "../../../components/album/albumNotFound";
import { PhotoListView } from "../../../components/photolist/PhotoListView";
import { validatePhotoSearch } from "../../../components/photolist/photoSearch";
import { useThingLabel } from "../../../hooks/useThingLabel";
import { formatPhotoDaySpan } from "../../../util/dateUtils";

export const Route = createFileRoute("/_protected/album/things/$id")({
  component: AlbumThingGallery,
  validateSearch: validatePhotoSearch,
});

function AlbumThingGallery() {
  const { t } = useTranslation();
  const { id: albumID } = Route.useParams();
  const thingLabel = useThingLabel();
  const { data: groupedPhotos, isLoading: fetchingAlbumsThing, isError } = useFetchThingsAlbumQuery(albumID || "");
  // A failed background refetch also sets isError, with the album still on screen
  const notFound = isError && !groupedPhotos;
  const groups = groupedPhotos?.grouped_photos;
  const collection = useMemo(
    () => ({ dateSpan: formatPhotoDaySpan((groups ?? []).map(group => group.date)) }),
    [groups]
  );

  return (
    <PhotoListView
      title={groupedPhotos ? thingLabel(groupedPhotos.title) : notFound ? t("things") : t("loading")}
      // The days its photos span, then their count
      collection={collection}
      loading={fetchingAlbumsThing}
      emptyStateConfig={notFound ? albumNotFoundState(t, <Tags size={40} />, "/album/things") : undefined}
      photoset={groupedPhotos ? groupedPhotos.grouped_photos : []}
      idx2hash={groupedPhotos ? groupedPhotos.grouped_photos.flatMap(el => el.items) : []}
      selectable
    />
  );
}
