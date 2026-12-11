import { useMemo } from "react";
import { useWindowDimensions, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { mediaHeaders } from "@librephotos/api-client";
import { getMetaNumber, META_FAVORITE_MIN_RATING } from "@librephotos/local-db";
import { useReactiveQuery } from "@/db/provider";
import { noteScroll } from "@/sync/activity";
import { PhotoTile, type GridItem } from "./PhotoTile";

export type { GridItem } from "./PhotoTile";

const NUM_COLUMNS = 3;
const GAP = 2;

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

export function columnOffset(index: number): number {
  return ((index % NUM_COLUMNS) * GAP) / NUM_COLUMNS;
}

/** A plain 3-column grid of mirror photos (filters, albums, people covers). */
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
  const size = (width - GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS;
  const headers = useMemo(() => mediaHeaders(accessToken), [accessToken]);
  const { data: favoriteMinRating } = useReactiveQuery(
    ["favorite-min-rating"],
    (db) => getMetaNumber(db, META_FAVORITE_MIN_RATING),
    null,
    { tables: ["app_meta"] },
  );

  return (
    <FlashList
      testID={testID}
      data={items}
      numColumns={NUM_COLUMNS}
      keyExtractor={(item) => item.key}
      // Same back-off signal as the timeline: scrolling any photo grid tells the
      // sync queue to get out of the way (see sync/activity).
      onScroll={() => noteScroll()}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      extraData={`${selectionActive}-${favoriteMinRating}`}
      ListEmptyComponent={ListEmptyComponent}
      ListHeaderComponent={ListHeaderComponent}
      renderItem={({ item, index }) => (
        <View style={{ marginBottom: GAP, marginLeft: columnOffset(index) }}>
          <PhotoTile
            item={item}
            size={size}
            serverAddress={serverAddress}
            headers={headers}
            onPress={onPressItem}
            onLongPress={onLongPressItem}
            selectionActive={selectionActive}
            selected={isSelected ? isSelected(item.key) : false}
            favoriteMinRating={favoriteMinRating}
          />
        </View>
      )}
    />
  );
}
