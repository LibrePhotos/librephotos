import type { LocalMapPoint } from "@librephotos/local-db";
import { useEffect, useState } from "react";
import { builtClusters, clusterPoints, clusterPointsInSlices, type Cluster } from "./clusters";

const BUILD_AT_ONCE_BELOW = 5000;

export type ShownClusters = { points: readonly LocalMapPoint[]; clusters: readonly Cluster[] };

export function useClusters(points: readonly LocalMapPoint[], zoom: number): ShownClusters | null {
  const ready = points.length < BUILD_AT_ONCE_BELOW ? clusterPoints(points, zoom) : builtClusters(points, zoom);
  const [shown, setShown] = useState<ShownClusters | null>(null);
  if (ready !== null && shown?.clusters !== ready) setShown({ points, clusters: ready });
  useEffect(() => {
    if (builtClusters(points, zoom) !== null) return;
    let stopped = false;
    void clusterPointsInSlices(points, zoom, () => stopped).then(clusters => {
      if (clusters !== null && !stopped) setShown({ points, clusters });
    });
    return () => {
      stopped = true;
    };
  }, [points, zoom]);
  return ready !== null ? { points, clusters: ready } : shown;
}
