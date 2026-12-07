import { useLocalSearchParams } from "expo-router";
import { NamedAlbumsListScreen } from "@/features/albums/NamedAlbumsListScreen";
import { OnlineAlbumDetailScreen } from "@/features/albums/OnlineAlbumDetailScreen";

/** Places: `all` shows the mirrored list, a numeric id shows the online grid. */
export default function PlacesAlbumRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (id === "all" || id === undefined) {
    return <NamedAlbumsListScreen kind="place" />;
  }
  return <OnlineAlbumDetailScreen kind="place" id={id} />;
}
