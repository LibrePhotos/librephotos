import { useWindowDimensions, View } from "react-native";
import { Skeleton } from "./Skeleton";
import { GRID_GAP, tileSize } from "./PhotoTile";

const COLUMNS = 3;
const TILES = Array.from({ length: 15 }, (_, i) => i);

export function GridSkeleton({ testID = "grid-skeleton" }: { testID?: string }) {
  const size = tileSize(useWindowDimensions().width, COLUMNS);
  return (
    <View testID={testID} style={{ flexDirection: "row", flexWrap: "wrap", gap: GRID_GAP }}>
      {TILES.map((i) => (
        <Skeleton key={i} width={size} height={size} radius={0} />
      ))}
    </View>
  );
}
