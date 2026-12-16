import { useMemo } from "react";
import { useWindowDimensions, View } from "react-native";
import { Skeleton } from "./Skeleton";
import { GRID_GAP, justifyRows } from "./pig/justify";

const SHAPES = [1.5, 0.75, 1.33, 1.5, 1.5, 0.75, 0.75, 1.5, 1.78, 1.33, 1.5, 0.67, 1, 1.5, 1.33].map((aspectRatio) => ({ aspectRatio }));

export function GridSkeleton({ testID = "grid-skeleton" }: { testID?: string }) {
  const { width } = useWindowDimensions();
  const rows = useMemo(() => justifyRows(SHAPES, width), [width]);
  return (
    <View testID={testID} style={{ gap: GRID_GAP }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: GRID_GAP }}>
          {row.tiles.map((tile, i) => (
            <Skeleton key={i} width={tile.width} height={row.height} radius={0} />
          ))}
        </View>
      ))}
    </View>
  );
}
