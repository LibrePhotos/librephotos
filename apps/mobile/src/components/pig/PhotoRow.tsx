import { View } from "react-native";
import { useMappingHelper } from "@shopify/flash-list";
import { PhotoTile, type GridItem } from "@/components/PhotoTile";
import { GRID_GAP, type JustifiedRow } from "./justify";

export type TileProps = {
  serverAddress: string;
  headers: Record<string, string>;
  onPress?: (item: GridItem) => void;
  onLongPress?: (item: GridItem) => void;
  selectionActive: boolean;
  isSelected?: (key: string) => boolean;
  favoriteMinRating?: number | null;
};

export function PhotoRow({ photos, tileProps }: { photos: JustifiedRow<GridItem>; tileProps: TileProps }) {
  const { getMappingKey } = useMappingHelper();
  const { isSelected, ...shared } = tileProps;
  return (
    <View style={{ flexDirection: "row", gap: GRID_GAP, height: photos.height, marginBottom: GRID_GAP }}>
      {photos.tiles.map(({ item, width }, index) => (
        <PhotoTile
          key={getMappingKey(item.key, index)}
          item={item}
          width={width}
          height={photos.height}
          selected={isSelected?.(item.key) ?? false}
          {...shared}
        />
      ))}
    </View>
  );
}
