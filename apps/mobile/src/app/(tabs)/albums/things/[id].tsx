import { useLocalSearchParams } from "expo-router";
import { NamedAlbumsListScreen } from "@/features/albums/NamedAlbumsListScreen";
import { OnlineAlbumDetailScreen } from "@/features/albums/OnlineAlbumDetailScreen";

/** Things: `all` shows the mirrored list, a numeric id shows the online grid. */
export default function ThingsAlbumRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (id === "all" || id === undefined) {
    return <NamedAlbumsListScreen kind="thing" />;
  }
  return <OnlineAlbumDetailScreen kind="thing" id={id} />;
}
