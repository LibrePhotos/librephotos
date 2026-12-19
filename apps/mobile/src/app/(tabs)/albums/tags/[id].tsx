import { useLocalSearchParams } from "expo-router";
import { NamedAlbumsListScreen } from "@/features/albums/NamedAlbumsListScreen";
import { OnlineAlbumDetailScreen } from "@/features/albums/OnlineAlbumDetailScreen";

/** Tags: `all` shows the mirrored list, a numeric id shows the online grid. */
export default function TagsAlbumRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (id === "all" || id === undefined) {
    return <NamedAlbumsListScreen kind="tag" />;
  }
  return <OnlineAlbumDetailScreen kind="tag" id={id} />;
}
