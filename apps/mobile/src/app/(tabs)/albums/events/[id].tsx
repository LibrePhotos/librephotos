import { useTranslation } from "react-i18next";
import { useLocalSearchParams } from "expo-router";
import { AlbumDetailScreen } from "@/features/albums/AlbumDetailScreen";
import { EventsListScreen } from "@/features/albums/EventsListScreen";
import { autoAlbumPhotos } from "@librephotos/local-db";

/** Events (auto albums): `all` shows the list, a numeric id shows one event. */
export default function EventsAlbumRoute() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (id === "all" || id === undefined) {
    return <EventsListScreen />;
  }
  const albumId = Number(id);
  return (
    <AlbumDetailScreen
      title={t("albumDetail.fallbackEvent")}
      queryKey={["album-photos", "auto", albumId]}
      query={(db) => autoAlbumPhotos(db, albumId)}
      album={{ id: albumId, kind: "auto" }}
    />
  );
}
