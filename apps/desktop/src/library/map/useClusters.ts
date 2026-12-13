import type { LocalMapPoint } from "@librephotos/local-db";
import { useEffect, useRef, useState } from "react";
import { clusterFeed, type ClusterFeed, type ShownClusters } from "./clusterFeed";
import { builtClusters, clusterPoints } from "./clusters";

const BUILD_AT_ONCE_BELOW = 5000;

export function useClusters(points: readonly LocalMapPoint[], zoom: number): ShownClusters | null {
  const ready = points.length < BUILD_AT_ONCE_BELOW ? clusterPoints(points, zoom) : builtClusters(points, zoom);
  const [shown, setShown] = useState<ShownClusters | null>(null);
  if (ready !== null && shown?.clusters !== ready) setShown({ points, clusters: ready });
  const feed = useRef<ClusterFeed | null>(null);
  useEffect(() => {
    const own = clusterFeed(setShown);
    feed.current = own;
    return () => own.stop();
  }, []);
  useEffect(() => {
    if (builtClusters(points, zoom) === null) feed.current?.want(points, zoom);
  }, [points, zoom]);
  return ready !== null ? { points, clusters: ready } : shown;
}
