import { useMemo } from "react";
import { useWindowDimensions } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { mediaHeaders } from "@librephotos/api-client";
import { getMetaNumber, META_FAVORITE_MIN_RATING } from "@librephotos/local-db";
import { useReactiveQuery } from "@/db/provider";
import { noteScroll } from "@/sync/activity";
import type { GridItem } from "./PhotoTile";
import { justifyRows } from "./pig/justify";
import { PhotoRow, type TileProps } from "./pig/PhotoRow";

export type { GridItem } from "./PhotoTile";

type Props = {
  items: GridItem[];
  serverAddress: string;
  accessToken: string | null;
  onPressItem?: (item: GridItem) => void;
  onLongPressItem?: (item: GridItem) => void;
  onEndReached?: () => void;
  ListEmptyComponent?: React.ComponentType | React.ReactElement | null;
  ListHeaderComponent?: React.ComponentType | React.ReactElement | null;
  /** Multi-select mode: renders selection marks + routes taps to toggle. */
  selectionActive?: boolean;
  isSelected?: (key: string) => boolean;
  testID?: string;
};

export function MirrorGrid({
  items,
  serverAddress,
  accessToken,
  onPressItem,
  onLongPressItem,
  onEndReached,
  ListEmptyComponent,
  ListHeaderComponent,
  selectionActive = false,
  isSelected,
  testID = "mirror-grid",
}: Props) {
  const { width } = useWindowDimensions();
  const rows = useMemo(() => justifyRows(items, width), [items, width]);
  const headers = useMemo(() => mediaHeaders(accessToken), [accessToken]);
  const { data: favoriteMinRating } = useReactiveQuery(
    ["favorite-min-rating"],
    (db) => getMetaNumber(db, META_FAVORITE_MIN_RATING),
    null,
    { tables: ["app_meta"] },
  );

  const tileProps: TileProps = {
    serverAddress,
    headers,
    onPress: onPressItem,
    onLongPress: onLongPressItem,
    selectionActive,
    isSelected,
    favoriteMinRating,
  };

  return (
    <FlashList
      testID={testID}
      data={rows}
      keyExtractor={(row) => row.tiles[0].item.key}
      // Same back-off signal as the timeline: scrolling any photo grid tells the
      // sync queue to get out of the way (see sync/activity).
      onScroll={() => noteScroll()}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      extraData={`${selectionActive}-${favoriteMinRating}`}
      ListEmptyComponent={ListEmptyComponent}
      ListHeaderComponent={ListHeaderComponent}
      renderItem={({ item: row }) => <PhotoRow photos={row} tileProps={tileProps} />}
    />
  );
}
